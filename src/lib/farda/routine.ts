import { monthDaysOfKey, monthKeyOf, type DayKey } from "./calendar.ts";
import type { CatalogItem } from "./catalog.ts";
import { qtyOn, scheduledDays, type Schedule } from "./schedule.ts";

/** One item the user uses on a day because of its repeat schedule (eggs, milk…). */
export type RoutineLine = {
  id: string;
  name: string;
  /** Amount used that day, in the consumption unit. */
  qty: number;
  /** The consumption unit ("عدد", "گرم"). */
  label: string;
  /** The same in purchase units. */
  units: number;
  /** What that amount costs at today's price (toman, not rounded). */
  cost: number;
};

/** The scheduled items used on `day`, with what each costs. A skipped day is not listed. */
export function routineOn(
  items: readonly CatalogItem[],
  schedules: Record<string, Schedule>,
  day: DayKey,
  priceOf: (item: CatalogItem) => number,
): RoutineLine[] {
  const monthDays = monthDaysOfKey(monthKeyOf(day));
  const lines: RoutineLine[] = [];
  for (const item of items) {
    const schedule = schedules[item.id];
    if (!schedule || !item.portion) continue;
    if (!scheduledDays(schedule, monthDays).includes(day)) continue;
    const qty = qtyOn(schedule, day);
    if (!(qty > 0)) continue;
    const units = qty / item.portion.perUnit;
    lines.push({ id: item.id, name: item.name, qty, label: item.portion.label, units, cost: units * priceOf(item) });
  }
  return lines;
}

/** Whole toman for the lines together. */
export function routineTotal(lines: readonly Pick<RoutineLine, "cost">[]): number {
  return Math.round(lines.reduce((sum, line) => sum + line.cost, 0));
}

export type SkippedLine = { id: string; name: string; qty: number; label: string };

/** Items the schedule would use on `day` but the user marked as not used (the day is in `skips`). */
export function skippedOn(items: readonly CatalogItem[], schedules: Record<string, Schedule>, day: DayKey): SkippedLine[] {
  const monthDays = monthDaysOfKey(monthKeyOf(day));
  const lines: SkippedLine[] = [];
  for (const item of items) {
    const schedule = schedules[item.id];
    if (!schedule || !item.portion || !schedule.skips?.includes(day)) continue;
    const withoutSkip: Schedule = { ...schedule, skips: schedule.skips.filter((entry) => entry !== day) };
    if (!scheduledDays(withoutSkip, monthDays).includes(day)) continue;
    lines.push({ id: item.id, name: item.name, qty: qtyOn(schedule, day), label: item.portion.label });
  }
  return lines;
}
