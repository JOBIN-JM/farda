import { SYNC_FIELDS, type SyncData } from "./sync-data.ts";
import { cleanTombstones, type SyncTombstones } from "./sync-file.ts";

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

export type ConflictKind = "both-edited" | "local-deleted" | "remote-deleted";

export type RawSyncConflict = {
  key: string;
  field: keyof SyncData;
  entryKey?: string;
  subKey?: string;
  kind: ConflictKind;
  localValue: unknown;
  remoteValue: unknown;
};

export type ThreeWayResult = {
  data: SyncData;
  tombstones: SyncTombstones;
  conflicts: RawSyncConflict[];
};

const MAP_CONFLICT_FIELDS = [
  "qty",
  "schedules",
  "itemEdits",
  "priceOverrides",
  "usdPrices",
  "stockCounts",
] as const;

const LIST_CONFLICT_FIELDS = [
  "customItems",
  "goals",
  "expenses",
  "purchases",
  "priceLog",
  "oneOffs",
  "familyMembers",
] as const;

const SCALAR_CONFLICT_FIELDS = [
  "budget",
  "usdRateManual",
  "householdInflation",
  "activeGoalId",
] as const;

export function mergeTombstones(local: SyncTombstones, remote: SyncTombstones): SyncTombstones {
  const merged: SyncTombstones = { ...local };
  for (const [key, ts] of Object.entries(remote)) {
    if (UNSAFE_KEYS.has(key)) continue;
    merged[key] = Math.max(merged[key] ?? 0, ts);
  }
  return cleanTombstones(merged);
}

/**
 * Compare `before` and `after` to record tombstones for deleted items/keys and clear tombstones
 * for keys that exist again in `after`.
 */
export function collectDeletions(
  before: SyncData,
  after: SyncData,
  now: number,
  existing: SyncTombstones = {},
): SyncTombstones {
  const next: SyncTombstones = { ...existing };

  for (const field of MAP_CONFLICT_FIELDS) {
    const prevMap = record<unknown>(before[field]);
    const currMap = record<unknown>(after[field]);
    for (const key of Object.keys(prevMap)) {
      if (UNSAFE_KEYS.has(key)) continue;
      if (!(key in currMap)) next[`${field}:${key}`] = now;
    }
    for (const key of Object.keys(currMap)) {
      delete next[`${field}:${key}`];
    }
  }

  for (const field of LIST_CONFLICT_FIELDS) {
    const prevList = withId<{ id: string }>(before[field]);
    const currList = withId<{ id: string }>(after[field]);
    const prevIds = new Set(prevList.map((item) => item.id));
    const currIds = new Set(currList.map((item) => item.id));
    for (const id of prevIds) {
      if (!currIds.has(id)) next[`${field}:${id}`] = now;
    }
    for (const id of currIds) {
      delete next[`${field}:${id}`];
    }
    if (field === "familyMembers") {
      const prevById = new Map(prevList.map((m) => [m.id, m as { id: string; schedules?: Record<string, unknown> }]));
      const currById = new Map(currList.map((m) => [m.id, m as { id: string; schedules?: Record<string, unknown> }]));
      for (const [id, currMember] of currById) {
        const prevMember = prevById.get(id);
        if (!prevMember) continue;
        const prevSchedules = record<unknown>(prevMember.schedules);
        const currSchedules = record<unknown>(currMember.schedules);
        for (const itemId of Object.keys(prevSchedules)) {
          if (UNSAFE_KEYS.has(itemId)) continue;
          if (!(itemId in currSchedules)) next[`familySchedule:${id}:${itemId}`] = now;
        }
        for (const itemId of Object.keys(currSchedules)) {
          delete next[`familySchedule:${id}:${itemId}`];
        }
      }
    }
  }

  for (const field of ["hiddenItems", "smsSeen", "reviewedDays"] as const) {
    const prevSet = new Set(strings(before[field]));
    const currSet = new Set(strings(after[field]));
    for (const value of prevSet) {
      if (!currSet.has(value)) next[`${field}:${value}`] = now;
    }
    for (const value of currSet) {
      delete next[`${field}:${value}`];
    }
  }

  return cleanTombstones(next);
}

function conflictKind(local: unknown, remote: unknown): ConflictKind {
  if (local === undefined) return "local-deleted";
  if (remote === undefined) return "remote-deleted";
  return "both-edited";
}

function resolveEntryThreeWay<T>(args: {
  key: string;
  field: keyof SyncData;
  entryKey?: string;
  subKey?: string;
  hasBase: boolean;
  base: T | undefined;
  local: T | undefined;
  remote: T | undefined;
  tombstones: SyncTombstones;
  now: number;
  conflicts: RawSyncConflict[];
}): T | undefined {
  const { key, field, entryKey, subKey, hasBase, base, local, remote, tombstones, now, conflicts } = args;
  if (same(local, remote)) {
    if (local !== undefined) delete tombstones[key];
    return local;
  }

  if (hasBase) {
    if (same(local, base)) {
      if (remote === undefined) tombstones[key] = Math.max(tombstones[key] ?? 0, now);
      else delete tombstones[key];
      return remote;
    }
    if (same(remote, base)) {
      if (local === undefined) tombstones[key] = Math.max(tombstones[key] ?? 0, now);
      else delete tombstones[key];
      return local;
    }
    conflicts.push({
      key,
      field,
      entryKey,
      ...(subKey !== undefined ? { subKey } : {}),
      kind: conflictKind(local, remote),
      localValue: local,
      remoteValue: remote,
    });
    return local;
  }

  // No shared base yet (first sync in "merge" mode):
  // - One side has a deletion tombstone while the other still has the record -> conflict.
  // - Otherwise, an entry present on only one side is adopted without conflict.
  // - Different values on both sides -> conflict.
  const hasTombstone = tombstones[key] !== undefined;
  if (local === undefined && remote !== undefined) {
    if (hasTombstone) {
      conflicts.push({
        key,
        field,
        entryKey,
        ...(subKey !== undefined ? { subKey } : {}),
        kind: "local-deleted",
        localValue: undefined,
        remoteValue: remote,
      });
      return undefined;
    }
    return remote;
  }
  if (remote === undefined && local !== undefined) {
    if (hasTombstone) {
      conflicts.push({
        key,
        field,
        entryKey,
        ...(subKey !== undefined ? { subKey } : {}),
        kind: "remote-deleted",
        localValue: local,
        remoteValue: undefined,
      });
      return local;
    }
    return local;
  }
  conflicts.push({
    key,
    field,
    entryKey,
    ...(subKey !== undefined ? { subKey } : {}),
    kind: "both-edited",
    localValue: local,
    remoteValue: remote,
  });
  return local;
}

/**
 * Conflict-aware three-way merge with tombstone support.
 * Independent changes and clean deletions are merged automatically; true conflicts are returned
 * in `conflicts` so the user can choose which version to keep.
 */
export function mergeThreeWay(args: {
  base: SyncData | null;
  local: SyncData;
  remote: SyncData;
  localTombstones?: SyncTombstones;
  remoteTombstones?: SyncTombstones;
  localNewer: boolean;
  now: number;
}): ThreeWayResult {
  const { base, local, remote, localNewer, now } = args;
  const hasBase = base !== null;
  const b: Partial<SyncData> = base ?? {};
  const tombstones = mergeTombstones(args.localTombstones ?? {}, args.remoteTombstones ?? {});
  const conflicts: RawSyncConflict[] = [];

  const scalar = <K extends (typeof SCALAR_CONFLICT_FIELDS)[number]>(key: K): SyncData[K] => {
    const resolved = resolveEntryThreeWay({
      key,
      field: key,
      hasBase,
      base: b[key],
      local: local[key],
      remote: remote[key],
      tombstones,
      now,
      conflicts,
    });
    return (resolved === undefined ? local[key] : resolved) as SyncData[K];
  };

  const map = <K extends (typeof MAP_CONFLICT_FIELDS)[number]>(key: K): SyncData[K] => {
    const bMap = record<unknown>(b[key]);
    const lMap = record<unknown>(local[key]);
    const rMap = record<unknown>(remote[key]);
    const out: Record<string, unknown> = {};
    for (const entryKey of new Set([...Object.keys(lMap), ...Object.keys(rMap), ...Object.keys(bMap)])) {
      if (UNSAFE_KEYS.has(entryKey)) continue;
      const value = resolveEntryThreeWay({
        key: `${key}:${entryKey}`,
        field: key,
        entryKey,
        hasBase,
        base: bMap[entryKey],
        local: lMap[entryKey],
        remote: rMap[entryKey],
        tombstones,
        now,
        conflicts,
      });
      if (value !== undefined) out[entryKey] = value;
    }
    return out as SyncData[K];
  };

    const list = <K extends (typeof LIST_CONFLICT_FIELDS)[number]>(key: K): SyncData[K] => {
    const index = (items: { id: string }[]) => new Map(items.map((item) => [item.id, item]));
    const [bMap, lMap, rMap] = [index(withId(b[key])), index(withId(local[key])), index(withId(remote[key]))];
    const out: { id: string }[] = [];
    for (const id of new Set([...lMap.keys(), ...rMap.keys(), ...bMap.keys()])) {
      if (key === "familyMembers") {
        type MemberShape = { id: string; name: string; schedules: Record<string, unknown> };
        const bm = bMap.get(id) as MemberShape | undefined;
        const lm = lMap.get(id) as MemberShape | undefined;
        const rm = rMap.get(id) as MemberShape | undefined;
        if (lm && rm && !same(lm, rm)) {
          delete tombstones[`familyMembers:${id}`];
          const resolvedName =
            resolveEntryThreeWay({
              key: `familyMemberName:${id}`,
              field: "familyMembers",
              entryKey: id,
              subKey: "__name__",
              hasBase,
              base: bm?.name,
              local: lm.name,
              remote: rm.name,
              tombstones,
              now,
              conflicts,
            }) ?? lm.name;
          const bSched = record<unknown>(bm?.schedules);
          const lSched = record<unknown>(lm.schedules);
          const rSched = record<unknown>(rm.schedules);
          const mergedSchedules: Record<string, unknown> = {};
          for (const itemId of new Set([...Object.keys(lSched), ...Object.keys(rSched), ...Object.keys(bSched)])) {
            if (UNSAFE_KEYS.has(itemId)) continue;
            const sched = resolveEntryThreeWay({
              key: `familySchedule:${id}:${itemId}`,
              field: "familyMembers",
              entryKey: id,
              subKey: itemId,
              hasBase,
              base: bSched[itemId],
              local: lSched[itemId],
              remote: rSched[itemId],
              tombstones,
              now,
              conflicts,
            });
            if (sched !== undefined) mergedSchedules[itemId] = sched;
          }
          out.push({ id, name: resolvedName, schedules: mergedSchedules } as MemberShape);
          continue;
        }
      }
      const value = resolveEntryThreeWay({
        key: `${key}:${id}`,
        field: key,
        entryKey: id,
        hasBase,
        base: bMap.get(id),
        local: lMap.get(id),
        remote: rMap.get(id),
        tombstones,
        now,
        conflicts,
      });
      if (value !== undefined) out.push(value);
    }
    return out as SyncData[K];
  };

  const set = <K extends "hiddenItems" | "smsSeen" | "reviewedDays">(key: K): SyncData[K] => {
    const [bSet, lSet, rSet] = [new Set(strings(b[key])), new Set(strings(local[key])), new Set(strings(remote[key]))];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const value of [...local[key], ...remote[key]]) {
      if (seen.has(value)) continue;
      seen.add(value);
      const tKey = `${key}:${value}`;
      const removedInBase = bSet.has(value) && (!lSet.has(value) || !rSet.has(value));
      const removedByTombstone = !hasBase && tombstones[tKey] !== undefined && (!lSet.has(value) || !rSet.has(value));
      if (removedInBase || removedByTombstone) {
        tombstones[tKey] = Math.max(tombstones[tKey] ?? 0, now);
      } else {
        delete tombstones[tKey];
        out.push(value);
      }
    }
    return out as SyncData[K];
  };

  const firstDays = [local.trackingSince, remote.trackingSince]
    .filter((day): day is string => typeof day === "string")
    .sort();

  const data: SyncData = {
    budget: scalar("budget"),
    qty: map("qty"),
    schedules: map("schedules"),
    customItems: list("customItems"),
    itemEdits: map("itemEdits"),
    hiddenItems: set("hiddenItems"),
    priceOverrides: map("priceOverrides"),
    usdPrices: map("usdPrices"),
    usdRateManual: scalar("usdRateManual"),
    // Monthly history is derived by the app itself; auto-merge without surfacing user conflicts.
    history: mergeMap(record(b.history), record(local.history), record(remote.history), localNewer) as SyncData["history"],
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

  return { data, tombstones: cleanTombstones(tombstones), conflicts };
}

/** Apply user choices ("local" | "remote") onto a ThreeWayResult to produce final SyncData + tombstones. */
export function applyConflictResolutions(args: {
  data: SyncData;
  tombstones: SyncTombstones;
  conflicts: readonly RawSyncConflict[];
  choices: Record<string, "local" | "remote">;
  now: number;
}): { data: SyncData; tombstones: SyncTombstones } {
  const next = structuredClone(args.data) as Record<string, unknown>;
  const tombstones: SyncTombstones = { ...args.tombstones };

  for (const conflict of args.conflicts) {
    const side = args.choices[conflict.key] ?? "local";
    const chosen = side === "local" ? conflict.localValue : conflict.remoteValue;
    const field = conflict.field;

    if (!conflict.entryKey) {
      if (chosen !== undefined) next[field] = structuredClone(chosen);
      continue;
    }

    const current = next[field];
    if (field === "familyMembers" && conflict.subKey && Array.isArray(current)) {
      const members = current as Array<{ id: string; name: string; schedules: Record<string, unknown> }>;
      const member = members.find((entry) => entry.id === conflict.entryKey);
      if (member) {
        if (conflict.subKey === "__name__") {
          if (typeof chosen === "string") member.name = chosen;
        } else if (chosen !== undefined) {
          member.schedules[conflict.subKey] = structuredClone(chosen);
          delete tombstones[conflict.key];
        } else {
          delete member.schedules[conflict.subKey];
          tombstones[conflict.key] = args.now;
        }
      }
      continue;
    }

    if (Array.isArray(current)) {
      const list = current.filter(
        (item): item is { id: string } =>
          !!item && typeof item === "object" && (item as { id?: string }).id !== conflict.entryKey,
      );
      if (chosen !== undefined) {
        list.push(structuredClone(chosen) as { id: string });
        delete tombstones[conflict.key];
      } else {
        tombstones[conflict.key] = args.now;
      }
      next[field] = list;
    } else if (current && typeof current === "object") {
      const map = { ...(current as Record<string, unknown>) };
      if (chosen !== undefined) {
        map[conflict.entryKey] = structuredClone(chosen);
        delete tombstones[conflict.key];
      } else {
        delete map[conflict.entryKey];
        tombstones[conflict.key] = args.now;
      }
      next[field] = map;
    }
  }

  return { data: next as unknown as SyncData, tombstones: cleanTombstones(tombstones) };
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
