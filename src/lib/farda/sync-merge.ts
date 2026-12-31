import { SYNC_FIELDS, type SyncData } from "./sync-data.ts";

/** The same text for the same value, whatever the order of keys. Used to compare values. */
export function stable(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "undefined";
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => entry !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stable(entry)}`).join(",")}}`;
}

const same = (a: unknown, b: unknown) => stable(a) === stable(b);

/**
 * A short text that changes when the user changes something that is synced. The month history is left out:
 * it is worked out by the app itself, so it must not count as the user changing something.
 */
export function fingerprintOf(data: SyncData): string {
  const { history: _history, ...rest } = data;
  return stable(rest);
}

/**
 * One value, three versions: `base` is what both devices last agreed on, `local` is this device now,
 * `remote` is the other device. Whoever changed it alone wins, and so does a deletion nobody contradicted.
 * If one side deleted it and the other changed it, the change stays (nothing is lost). If both changed it
 * differently, the version from the device that was changed later wins.
 */
function mergeEntry<T>(base: T | undefined, local: T | undefined, remote: T | undefined, localNewer: boolean): T | undefined {
  if (same(local, remote)) return local;
  if (same(local, base)) return remote;
  if (same(remote, base)) return local;
  if (local === undefined) return remote;
  if (remote === undefined) return local;
  return localNewer ? local : remote;
}

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function mergeMap<T>(
  base: Record<string, T>,
  local: Record<string, T>,
  remote: Record<string, T>,
  localNewer: boolean,
): Record<string, T> {
  const out: Record<string, T> = {};
  for (const key of new Set([...Object.keys(local), ...Object.keys(remote), ...Object.keys(base)])) {
    if (UNSAFE_KEYS.has(key)) continue;
    const value = mergeEntry(base[key], local[key], remote[key], localNewer);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

function mergeById<T extends { id: string }>(base: T[], local: T[], remote: T[], localNewer: boolean): T[] {
  const index = (list: T[]) => new Map(list.map((item) => [item.id, item]));
  const [b, l, r] = [index(base), index(local), index(remote)];
  const out: T[] = [];
  for (const id of new Set([...l.keys(), ...r.keys(), ...b.keys()])) {
    const value = mergeEntry(b.get(id), l.get(id), r.get(id), localNewer);
    if (value !== undefined) out.push(value);
  }
  return out;
}

/** Added on either side stays; removed on either side (compared with the base) goes. */
function mergeSet(base: string[], local: string[], remote: string[]): string[] {
  const [b, l, r] = [new Set(base), new Set(local), new Set(remote)];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of [...local, ...remote]) {
    if (seen.has(value)) continue;
    seen.add(value);
    if (!(b.has(value) && (!l.has(value) || !r.has(value)))) out.push(value);
  }
  return out;
}

const record = <T>(value: unknown): Record<string, T> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, T>) : {};
const withId = <T extends { id: string }>(value: unknown): T[] =>
  Array.isArray(value) ? value.filter((item): item is T => !!item && typeof item === "object" && typeof (item as T).id === "string") : [];
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);

/**
 * Merge two devices' data. `base` is the last version both shared (null when there is none yet: then everything
 * that is on only one side is kept, and a value both have but differently is decided by `localNewer`).
 * `localNewer` says which device was changed more recently.
 */
export function mergeSyncData(base: SyncData | null, local: SyncData, remote: SyncData, localNewer: boolean): SyncData {
  const b: Partial<SyncData> = base ?? {};
  const scalar = <K extends "budget" | "usdRateManual" | "householdInflation" | "activeGoalId">(key: K): SyncData[K] =>
    (mergeEntry(b[key], local[key], remote[key], localNewer) ?? local[key]) as SyncData[K];
  const map = <K extends "qty" | "schedules" | "itemEdits" | "priceOverrides" | "usdPrices" | "stockCounts" | "history">(key: K): SyncData[K] =>
    mergeMap(record(b[key]), record(local[key]), record(remote[key]), localNewer) as SyncData[K];
  const list = <K extends "customItems" | "goals" | "expenses" | "purchases" | "priceLog" | "oneOffs" | "familyMembers">(key: K): SyncData[K] =>
    mergeById(withId(b[key]), withId(local[key]), withId(remote[key]), localNewer) as SyncData[K];
  const set = <K extends "hiddenItems" | "smsSeen" | "reviewedDays">(key: K): SyncData[K] =>
    mergeSet(strings(b[key]), strings(local[key]), strings(remote[key])) as SyncData[K];

  // The first day the app was used on either device.
  const firstDays = [local.trackingSince, remote.trackingSince].filter((day): day is string => typeof day === "string").sort();

  return {
    budget: scalar("budget"),
    qty: map("qty"),
    schedules: map("schedules"),
    customItems: list("customItems"),
    itemEdits: map("itemEdits"),
    hiddenItems: set("hiddenItems"),
    priceOverrides: map("priceOverrides"),
    usdPrices: map("usdPrices"),
    usdRateManual: scalar("usdRateManual"),
    history: map("history"),
    expenses: list("expenses"),
    purchases: list("purchases"),
    priceLog: list("priceLog"),
    stockCounts: map("stockCounts"),
    oneOffs: list("oneOffs"),
    smsSeen: set("smsSeen"),
    reviewedDays: set("reviewedDays"),
    trackingSince: firstDays[0] ?? null,
    householdInflation: scalar("householdInflation"),
    goals: list("goals"),
    activeGoalId: scalar("activeGoalId"),
    familyMembers: list("familyMembers"),
  };
}

export type ChangeLine = { field: keyof SyncData; label: string; added: number; removed: number; changed: number };

/** What the user sees: which parts a merge changes. Internal bookkeeping is not listed. */
const LABELS: Partial<Record<keyof SyncData, string>> = {
  budget: "بودجه",
  qty: "مقدار اقلام",
  schedules: "برنامه‌های تکرار",
  customItems: "اقلام اضافه‌شده",
  itemEdits: "ویرایش اقلام",
  hiddenItems: "اقلام پنهان",
  priceOverrides: "قیمت‌های ویرایش‌شده",
  usdPrices: "قیمت‌های دلاری",
  usdRateManual: "نرخ دلار",
  history: "تاریخچهٔ ماه‌ها",
  expenses: "خرج‌ها",
  purchases: "خریدها",
  priceLog: "تاریخچهٔ قیمت",
  stockCounts: "شمارش موجودی",
  oneOffs: "مصرف‌های یک‌باره",
  householdInflation: "تورم خانه",
  goals: "هدف‌ها",
  activeGoalId: "هدف فعال",
  familyMembers: "همراهان و برنامه مصرف",
};

function countDifference(before: Map<string, unknown>, after: Map<string, unknown>) {
  let added = 0;
  let removed = 0;
  let changed = 0;
  for (const [key, value] of after) {
    if (!before.has(key)) added += 1;
    else if (!same(before.get(key), value)) changed += 1;
  }
  for (const key of before.keys()) if (!after.has(key)) removed += 1;
  return { added, removed, changed };
}

/** The difference between two versions of the data, part by part (only the parts that differ). */
export function summarizeChanges(before: SyncData, after: SyncData): ChangeLine[] {
  const lines: ChangeLine[] = [];
  for (const field of SYNC_FIELDS) {
    const label = LABELS[field];
    if (!label) continue;
    const [x, y] = [before[field], after[field]];
    let counts: { added: number; removed: number; changed: number };
    if (Array.isArray(x) || Array.isArray(y)) {
      const index = (list: unknown) => new Map(withId<{ id: string }>(list).map((item) => [item.id, item]));
      counts = countDifference(index(x), index(y));
    } else if ((x && typeof x === "object") || (y && typeof y === "object")) {
      counts = countDifference(new Map(Object.entries(record(x))), new Map(Object.entries(record(y))));
    } else {
      counts = { added: 0, removed: 0, changed: same(x, y) ? 0 : 1 };
    }
    if (counts.added + counts.removed + counts.changed > 0) lines.push({ field, label, ...counts });
  }
  return lines;
}
