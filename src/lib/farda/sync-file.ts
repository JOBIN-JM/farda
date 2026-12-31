import type { SyncData } from "./sync-data.ts";

export const SYNC_FORMAT = "farda-sync";
export const SYNC_VERSION = 1;
/** Longer than any real plan; a bigger file is refused instead of read. */
export const MAX_DOCUMENT_CHARS = 8_000_000;

/** Deletion markers (`"<field>:<idOrKey>" -> deletedAt ms`) so deleted items do not resurrect. */
export type SyncTombstones = Record<string, number>;

const MAX_TOMBSTONES = 500;
const UNSAFE_TOMBSTONE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function cleanTombstones(raw: unknown): SyncTombstones {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter(
      ([key, value]) =>
        !UNSAFE_TOMBSTONE_KEYS.has(key) &&
        key.length > 0 &&
        key.length <= 160 &&
        typeof value === "number" &&
        Number.isFinite(value) &&
        value >= 0,
    )
    .sort((a, b) => (b[1] as number) - (a[1] as number))
    .slice(0, MAX_TOMBSTONES);
  return Object.fromEntries(entries) as SyncTombstones;
}

/** What is sealed inside a backup file or sent to the cloud. */
export type SyncDocument = {
  format: typeof SYNC_FORMAT;
  version: typeof SYNC_VERSION;
  /** When it was made (ms). */
  savedAt: number;
  /** When the device it came from was last changed (ms): decides who wins when both changed the same thing. */
  modifiedAt: number;
  deviceId: string;
  data: SyncData;
  tombstones?: SyncTombstones;
};

export function makeSyncDocument(args: {
  data: SyncData;
  modifiedAt: number;
  deviceId: string;
  now?: number;
  tombstones?: SyncTombstones;
}): SyncDocument {
  const tombstones = cleanTombstones(args.tombstones);
  return {
    format: SYNC_FORMAT,
    version: SYNC_VERSION,
    savedAt: args.now ?? Date.now(),
    modifiedAt: args.modifiedAt,
    deviceId: args.deviceId,
    data: args.data,
    ...(Object.keys(tombstones).length > 0 ? { tombstones } : {}),
  };
}

/** The document in `text`, or null when it is not one (the data itself is cleaned when it is applied). */
export function readSyncDocument(text: string): SyncDocument | null {
  if (text.length > MAX_DOCUMENT_CHARS) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const doc = value as Record<string, unknown>;
  if (doc.format !== SYNC_FORMAT || doc.version !== SYNC_VERSION) return null;
  if (!doc.data || typeof doc.data !== "object" || Array.isArray(doc.data)) return null;
  const number = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : 0);
  return {
    format: SYNC_FORMAT,
    version: SYNC_VERSION,
    savedAt: number(doc.savedAt),
    modifiedAt: number(doc.modifiedAt),
    deviceId: typeof doc.deviceId === "string" ? doc.deviceId.slice(0, 64) : "",
    data: doc.data as SyncData,
    tombstones: cleanTombstones(doc.tombstones),
  };
}
