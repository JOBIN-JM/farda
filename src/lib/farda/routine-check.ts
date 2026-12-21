import type { DayKey } from "./calendar.ts";
import type { CatalogItem } from "./catalog.ts";
import { splitDayUse, type DayUseRow } from "./day-plan.ts";
import { paidOf, type Purchase } from "./purchases.ts";
import type { Schedule } from "./schedule.ts";

/** What the evening reminder asks about the repeat-schedule items on one day. */
export type RoutineCheck = {
  /** Scheduled items used that day. Each can be marked "not used". */
  used: DayUseRow[];
  /** Scheduled items the user already took out of that day. Each can be put back. */
  skipped: DayUseRow[];
  /** Every item that has a repeat schedule, whether or not it is used that day: these can be bought any day. */
  scheduled: CatalogItem[];
};

export function routineCheck(
  items: readonly CatalogItem[],
  schedules: Record<string, Schedule>,
  monthDays: readonly DayKey[],
  day: DayKey,
): RoutineCheck {
  const { planned, others } = splitDayUse(items, schedules, monthDays, day);
  return {
    used: planned,
    skipped: others.filter((row) => row.skipped),
    scheduled: items.filter((item) => item.portion && schedules[item.id]),
  };
}

export type DayPurchase = { units: number; paid: number; count: number };

/** What was already logged as bought on `day`, per item. */
export function purchasesOfDay(purchases: readonly Purchase[], day: DayKey): Map<string, DayPurchase> {
  const map = new Map<string, DayPurchase>();
  for (const purchase of purchases) {
    if (purchase.day !== day) continue;
    const entry = map.get(purchase.itemId) ?? { units: 0, paid: 0, count: 0 };
    entry.units += purchase.units;
    entry.paid += paidOf(purchase);
    entry.count += 1;
    map.set(purchase.itemId, entry);
  }
  return map;
}
