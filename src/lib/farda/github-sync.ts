import { decryptText, encryptText } from "./backup-crypto.ts";
import type { Remote } from "./github-remote.ts";
import type { SyncData } from "./sync-data.ts";
import { makeSyncDocument, readSyncDocument } from "./sync-file.ts";
import { fingerprintOf, mergeSyncData } from "./sync-merge.ts";
import type { SyncMeta } from "./sync-meta.ts";

export type FirstMode = "replace" | "merge";

export type SyncRun =
  /** The cloud already has a file and this device never took part: the person says whether to adopt it or mix. */
  | { status: "needs-choice"; remoteSavedAt: number }
  | {
      status: "ok";
      /** What this device should now hold (and what the cloud holds). */
      data: SyncData;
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
 * version), and write it back when the merge holds something the cloud lacks. Does not touch the device itself:
 * the caller applies `data` and stores the new meta, so this stays testable and has no side effects but `remote.put`.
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
    let remoteData: SyncData | null = null;

    if (file) {
      const opened = await decryptText(file.text, password);
      if (!opened.ok) return { status: "failed", reason: opened.reason };
      const doc = readSyncDocument(opened.text);
      if (!doc) return { status: "failed", reason: "format" };
      remoteData = doc.data;
      const localNewer = meta.modifiedAt > doc.modifiedAt;
      if (meta.base === null) {
        if (!firstMode) return { status: "needs-choice", remoteSavedAt: doc.savedAt };
        merged = firstMode === "replace" ? doc.data : mergeSyncData(null, local, doc.data, localNewer);
      } else {
        merged = mergeSyncData(meta.base, local, doc.data, localNewer);
      }
    }

    const changedLocal = fingerprintOf(merged) !== fingerprintOf(local);
    const needsPush = remoteData === null || fingerprintOf(merged) !== fingerprintOf(remoteData);
    const modifiedAt = changedLocal ? now : meta.modifiedAt;

    if (!needsPush) return { status: "ok", data: merged, changedLocal, pushed: false, modifiedAt };

    const doc = makeSyncDocument({ data: merged, modifiedAt, deviceId: meta.deviceId, now });
    const sealed = await encryptText(JSON.stringify(doc), password, iterations);
    const result = await remote.put(sealed, file?.sha ?? null);
    if (result.ok) return { status: "ok", data: merged, changedLocal, pushed: true, modifiedAt };
    // Another device wrote in between: read again and merge again.
  }
  return { status: "failed", reason: "conflict" };
}
