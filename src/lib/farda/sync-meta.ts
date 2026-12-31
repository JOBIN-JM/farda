import { collectDeletions, fingerprintOf } from "./sync-merge.ts";
import { cleanTombstones, type SyncTombstones } from "./sync-file.ts";
import type { SyncConflict } from "./sync-conflict.ts";
import { pickSyncData, type SyncData } from "./sync-data.ts";
import { usePlan } from "./store.ts";

export type PendingSync = {
  /** Base used when these conflicts were detected. */
  base: SyncData | null;
  /** Merged non-conflicting data (with local values temporarily in conflicting slots). */
  merged: SyncData;
  /** Merged tombstones before conflict resolution. */
  tombstones: SyncTombstones;
  /** Remote snapshot at the time of conflict. */
  remoteData: SyncData;
  remoteTombstones: SyncTombstones;
  remoteSavedAt: number;
  remoteModifiedAt: number;
  /** Fingerprint of local data when conflicts were detected. */
  localFingerprint: string;
  conflicts: SyncConflict[];
  choices: Record<string, "local" | "remote">;
};

/**
 * What this device remembers about syncing, kept apart from the plan (so "reset the plan" never touches it).
 * - `base`: the last version shared with another device (a file made or opened here); changes are measured from it.
 * - `modifiedAt`: when the user last changed something that is synced; the later device wins a clash.
 * - `undo`: the data as it was just before the last import, so an import can be taken back.
 * - `tombstones`: deletion markers so deleted items are not resurrected by another device.
 * - `pendingSync`: unresolved conflicts waiting for the user's decision.
 */
export type SyncMeta = {
  deviceId: string;
  modifiedAt: number;
  base: SyncData | null;
  lastSyncAt: number | null;
  undo: SyncData | null;
  tombstones: SyncTombstones;
  pendingSync: PendingSync | null;
};

export const SYNC_META_KEY = "farda-sync";
/** The time of the last change lives in a key of its own: it is written on every change, and the rest is big. */
export const SYNC_MODIFIED_KEY = "farda-sync-modified";

const plainObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

export function newDeviceId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Stored meta made safe; a missing or damaged one starts fresh (with the id it had, if that was fine). */
export function cleanSyncMeta(raw: unknown, makeId: () => string = newDeviceId): SyncMeta {
  const value = plainObject(raw) ? raw : {};
  const time = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null);
  const rawPending = plainObject(value.pendingSync) ? value.pendingSync : null;
  const pendingSync =
    rawPending &&
    plainObject(rawPending.merged) &&
    plainObject(rawPending.remoteData) &&
    Array.isArray(rawPending.conflicts) &&
    rawPending.conflicts.length > 0
      ? (rawPending as unknown as PendingSync)
      : null;
  return {
    deviceId: typeof value.deviceId === "string" && value.deviceId.length > 0 && value.deviceId.length <= 64 ? value.deviceId : makeId(),
    modifiedAt: time(value.modifiedAt) ?? 0,
    base: plainObject(value.base) ? (value.base as SyncData) : null,
    lastSyncAt: time(value.lastSyncAt),
    undo: plainObject(value.undo) ? (value.undo as SyncData) : null,
    tombstones: cleanTombstones(value.tombstones),
    pendingSync,
  };
}

export function readSyncMeta(): SyncMeta {
  try {
    const stored = JSON.parse(window.localStorage.getItem(SYNC_META_KEY) ?? "null");
    const modifiedAt = Number(window.localStorage.getItem(SYNC_MODIFIED_KEY));
    return cleanSyncMeta({ ...(plainObject(stored) ? stored : {}), modifiedAt });
  } catch {
    return cleanSyncMeta(null);
  }
}

/** False when the browser would not store it (private mode, storage full). */
export function writeSyncMeta(meta: SyncMeta): boolean {
  try {
    const { modifiedAt, ...rest } = meta;
    window.localStorage.setItem(SYNC_META_KEY, JSON.stringify(rest));
    window.localStorage.setItem(SYNC_MODIFIED_KEY, String(modifiedAt));
    return true;
  } catch {
    return false;
  }
}

/** Note that the user just changed something that is synced. */
export function touchModified(now = Date.now()): void {
  try {
    window.localStorage.setItem(SYNC_MODIFIED_KEY, String(now));
  } catch {
    // Storage is blocked or full: the clash rule then has less to go on, nothing else breaks.
  }
}

/** Watch the plan and note the time & deletions of every change the user makes to synced data. Returns the cleanup. */
export function installSyncTracker(): () => void {
  let lastData = pickSyncData(usePlan.getState());
  let last = fingerprintOf(lastData);
  // Save the device id at once, so it stays the same from the first launch.
  writeSyncMeta(readSyncMeta());
  return usePlan.subscribe((state) => {
    const nextData = pickSyncData(state);
    const next = fingerprintOf(nextData);
    if (next === last) return;
    const now = Date.now();
    const meta = readSyncMeta();
    const nextTombstones = collectDeletions(lastData, nextData, now, meta.tombstones);
    lastData = nextData;
    last = next;
    writeSyncMeta({ ...meta, modifiedAt: now, tombstones: nextTombstones });
  });
}
