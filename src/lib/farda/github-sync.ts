import { decryptText, encryptText } from "./backup-crypto.ts";
import type { Remote } from "./github-remote.ts";
import { formatSyncConflicts, type SyncConflict } from "./sync-conflict.ts";
import type { SyncData } from "./sync-data.ts";
import { makeSyncDocument, readSyncDocument, type SyncTombstones } from "./sync-file.ts";
import { collectDeletions, fingerprintOf, mergeThreeWay, stable } from "./sync-merge.ts";
import type { SyncMeta } from "./sync-meta.ts";

export type FirstMode = "replace" | "merge";

export type SyncRun =
  /** The cloud already has a file and this device never took part: the person says whether to adopt it or mix. */
  | { status: "needs-choice"; remoteSavedAt: number }
  | {
      status: "conflicts";
      base: SyncData | null;
      merged: SyncData;
      tombstones: SyncTombstones;
      remoteData: SyncData;
      remoteTombstones: SyncTombstones;
      remoteSavedAt: number;
      remoteModifiedAt: number;
      conflicts: SyncConflict[];
    }
  | {
      status: "ok";
      /** What this device should now hold (and what the cloud holds). */
      data: SyncData;
      tombstones: SyncTombstones;
      /** The cloud had something this device lacked. */
      changedLocal: boolean;
      /** This device had something the cloud lacked, and it was written there. */
      pushed: boolean;
      /** The device's own "last changed" time to keep. */
      modifiedAt: number;
    }
  | { status: "failed"; reason: "password" | "damaged" | "format" | "limits" | "conflict" };

const ATTEMPTS = 3;

/**
 * One round of syncing with the shared file: read it, merge it with this device (three-way, from the last shared
 * version), and write it back when the merge holds something the cloud lacks. If true conflicts exist, returns
 * `status: "conflicts"` without writing to the cloud or altering local data.
 */
export async function runSync(args: {
  local: SyncData;
  meta: SyncMeta;
  remote: Remote;
  password: string;
  now: number;
  /** Only needed on a device that never synced, when the cloud already has a file. */
  firstMode?: FirstMode;
  iterations?: number;
}): Promise<SyncRun> {
  const { local, meta, remote, password, now, firstMode, iterations } = args;

  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const file = await remote.get();
    let merged = local;
    let tombstones: SyncTombstones = meta.base
      ? collectDeletions(meta.base, local, now, meta.tombstones)
      : meta.tombstones ?? {};
    let remoteData: SyncData | null = null;
    let remoteTombstones: SyncTombstones = {};

    if (file) {
      const opened = await decryptText(file.text, password);
      if (!opened.ok) return { status: "failed", reason: opened.reason };
      const doc = readSyncDocument(opened.text);
      if (!doc) return { status: "failed", reason: "format" };
      remoteData = doc.data;
      remoteTombstones = doc.tombstones ?? {};
      const localNewer = meta.modifiedAt > doc.modifiedAt;

      if (meta.base === null) {
        if (!firstMode) return { status: "needs-choice", remoteSavedAt: doc.savedAt };
        if (firstMode === "replace") {
          merged = doc.data;
          tombstones = remoteTombstones;
        } else {
          const result = mergeThreeWay({
            base: null,
            local,
            remote: doc.data,
            localTombstones: tombstones,
            remoteTombstones,
            localNewer,
            now,
          });
          if (result.conflicts.length > 0) {
            return {
              status: "conflicts",
              base: null,
              merged: result.data,
              tombstones: result.tombstones,
              remoteData: doc.data,
              remoteTombstones,
              remoteSavedAt: doc.savedAt,
              remoteModifiedAt: doc.modifiedAt,
              conflicts: formatSyncConflicts(result.conflicts, local, doc.data),
            };
          }
          merged = result.data;
          tombstones = result.tombstones;
        }
      } else {
        const result = mergeThreeWay({
          base: meta.base,
          local,
          remote: doc.data,
          localTombstones: tombstones,
          remoteTombstones,
          localNewer,
          now,
        });
        if (result.conflicts.length > 0) {
          return {
            status: "conflicts",
            base: meta.base,
            merged: result.data,
            tombstones: result.tombstones,
            remoteData: doc.data,
            remoteTombstones,
            remoteSavedAt: doc.savedAt,
            remoteModifiedAt: doc.modifiedAt,
            conflicts: formatSyncConflicts(result.conflicts, local, doc.data),
          };
        }
        merged = result.data;
        tombstones = result.tombstones;
      }
    }

    const changedLocal = fingerprintOf(merged) !== fingerprintOf(local);
    const needsPush =
      remoteData === null ||
      fingerprintOf(merged) !== fingerprintOf(remoteData) ||
      stable(tombstones) !== stable(remoteTombstones);
    const modifiedAt = changedLocal ? now : meta.modifiedAt;

    if (!needsPush) return { status: "ok", data: merged, tombstones, changedLocal, pushed: false, modifiedAt };

    const doc = makeSyncDocument({ data: merged, modifiedAt, deviceId: meta.deviceId, now, tombstones });
    const sealed = await encryptText(JSON.stringify(doc), password, iterations);
    const result = await remote.put(sealed, file?.sha ?? null);
    if (result.ok) return { status: "ok", data: merged, tombstones, changedLocal, pushed: true, modifiedAt };
    // Another device wrote in between: read again and merge again.
  }
  return { status: "failed", reason: "conflict" };
}
