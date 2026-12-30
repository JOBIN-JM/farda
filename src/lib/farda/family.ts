import { monthKeyOf, monthDaysOfKey, isDayKey, type DayKey } from "./calendar.ts";
import type { CatalogItem } from "./catalog.ts";
import { cleanSchedule, monthlyCount, qtyOn, scheduledDays, type Schedule } from "./schedule.ts";

export type FamilyMember = {
  id: string;
  name: string;
  schedules: Record<string, Schedule>;
};

const MAX_MEMBERS = 30;
const MAX_NAME = 40;

/** Validate persisted family profiles and keep schedules only for consumable items. */
export function cleanFamilyMembers(raw: unknown, items: readonly CatalogItem[]): FamilyMember[] {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set(items.filter((item) => item.portion).map((item) => item.id));
  const ids = new Set<string>();
  const result: FamilyMember[] = [];
  for (const value of raw) {
    if (!value || typeof value !== "object" || result.length >= MAX_MEMBERS) continue;
    const member = value as Record<string, unknown>;
    if (typeof member.id !== "string" || !/^[\w-]{1,80}$/.test(member.id) || ids.has(member.id)) continue;
    if (typeof member.name !== "string") continue;
    const name = member.name.trim().slice(0, MAX_NAME);
    if (!name) continue;
    const schedules: Record<string, Schedule> = {};
    if (member.schedules && typeof member.schedules === "object" && !Array.isArray(member.schedules)) {
      for (const [itemId, value] of Object.entries(member.schedules as Record<string, unknown>)) {
        if (!allowed.has(itemId)) continue;
        const schedule = cleanSchedule(value);
        if (schedule) schedules[itemId] = schedule;
      }
    }
    ids.add(member.id);
    result.push({ id: member.id, name, schedules });
  }
  return result;
}

/** Aggregate every member's monthly need, converted to each item's purchase unit. */
export function familyMonthlyQty(
  members: readonly FamilyMember[],
  monthDays: DayKey[],
  items: readonly CatalogItem[],
): Record<string, number> {
  const portions = new Map(items.filter((item) => item.portion).map((item) => [item.id, item.portion!.perUnit]));
  const totals: Record<string, number> = {};
  for (const member of members) {
    for (const [itemId, schedule] of Object.entries(member.schedules)) {
      const perUnit = portions.get(itemId);
      if (!perUnit) continue;
      totals[itemId] = (totals[itemId] ?? 0) + monthlyCount(schedule, monthDays) / perUnit;
    }
  }
  return totals;
}

/** Cached daily family usage by item and month, in consumption units. */
export function createFamilyUsage(members: readonly FamilyMember[]): (itemId: string, day: DayKey) => number {
  const cache = new Map<string, Map<string, Map<DayKey, number>>>();
  return (itemId, day) => {
    if (!isDayKey(day)) return 0;
    const monthKey = monthKeyOf(day);
    let byMonth = cache.get(itemId);
    if (!byMonth) {
      byMonth = new Map();
      cache.set(itemId, byMonth);
    }
    let usage = byMonth.get(monthKey);
    if (!usage) {
      usage = new Map();
      const days = monthDaysOfKey(monthKey);
      for (const member of members) {
        const schedule = member.schedules[itemId];
        if (!schedule) continue;
        for (const scheduledDay of scheduledDays(schedule, days)) {
          usage.set(scheduledDay, (usage.get(scheduledDay) ?? 0) + qtyOn(schedule, scheduledDay));
        }
      }
      byMonth.set(monthKey, usage);
    }
    return usage.get(day) ?? 0;
  };
}

/** Combined daily consumption for one item across all family profiles, in consumption units. */
export function familyUsageOn(members: readonly FamilyMember[], itemId: string, day: DayKey): number {
  return createFamilyUsage(members)(itemId, day);
}

/** Remaining family consumption from `from` through the end of the month, in purchase units. */
export function familyRemainingQty(
  members: readonly FamilyMember[],
  monthDays: DayKey[],
  from: DayKey,
  items: readonly CatalogItem[],
): Record<string, number> {
  const portions = new Map(items.filter((item) => item.portion).map((item) => [item.id, item.portion!.perUnit]));
  const totals: Record<string, number> = {};
  for (const member of members) {
    for (const [itemId, schedule] of Object.entries(member.schedules)) {
      const perUnit = portions.get(itemId);
      if (!perUnit) continue;
      const remainingDays = scheduledDays(schedule, monthDays).filter((day) => day >= from);
      const amount = remainingDays.reduce((sum, day) => sum + qtyOn(schedule, day), 0) / perUnit;
      totals[itemId] = (totals[itemId] ?? 0) + amount;
    }
  }
  return totals;
}

/** Remaining household need: existing home plan + all family profiles + one-off uses. */
export function householdRemainingQty(args: {
  members: readonly FamilyMember[];
  fixedQty: Record<string, number>;
  schedules: Record<string, Schedule>;
  oneOffs: readonly { day: DayKey; itemId: string; qty: number }[];
  monthDays: DayKey[];
  from: DayKey;
  items: readonly CatalogItem[];
}): Record<string, number> {
  const { members, fixedQty, schedules, oneOffs, monthDays, from, items } = args;
  const totals = familyRemainingQty(members, monthDays, from, items);
  const remainingDays = monthDays.filter((day) => day >= from).length;
  const portions = new Map(items.filter((item) => item.portion).map((item) => [item.id, item.portion!.perUnit]));
  for (const item of items) {
    const perUnit = portions.get(item.id);
    if (!perUnit) continue;
    const schedule = schedules[item.id];
    const baseNeed = schedule
      ? scheduledDays(schedule, monthDays).filter((day) => day >= from).reduce((sum, day) => sum + qtyOn(schedule, day), 0) / perUnit
      : (fixedQty[item.id] ?? 0) * (monthDays.length ? remainingDays / monthDays.length : 0);
    if (baseNeed > 0) totals[item.id] = (totals[item.id] ?? 0) + baseNeed;
  }
  for (const use of oneOffs) {
    const perUnit = portions.get(use.itemId);
    if (perUnit && use.day >= from && monthDays.includes(use.day)) totals[use.itemId] = (totals[use.itemId] ?? 0) + use.qty / perUnit;
  }
  return totals;
}
