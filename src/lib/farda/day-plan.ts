import { qtyOn, scheduledDays, type Schedule } from "./schedule.ts";
import { oneOffsOn, type OneOffUse } from "./one-off.ts";
import type { DayKey } from "./calendar.ts";
import type { CatalogItem } from "./catalog.ts";

/** One scheduled item on one day. `qty` is the amount of that day, in the consumption unit. */
export type DayUseRow = {
  item: CatalogItem;
  schedule: Schedule;
  qty: number;
  /** The day is in the item's `skips`: the rule covers it but the user took it out. */
  skipped: boolean;
  /** A one-off day added on top of the rule. */
  extra: boolean;
};

/** A one-off use on the day, with its item. */
export type OneOffRow = { use: OneOffUse; item: CatalogItem };

/**
 * Splits the items for one day (only items with a consumption unit take part):
 * - `planned`: scheduled items used that day (the rule covers it, or a one-off day was added), skips left out;
 * - `oneOffs`: amounts logged for that day for items outside any schedule;
 * - `others`: scheduled items not used that day. They can be added back for the day, or, when `skipped`, put back;
 * - `unscheduled`: items with no schedule at all. An amount can be logged for them on this day.
 */
export function splitDayUse(
  items: readonly CatalogItem[],
  schedules: Record<string, Schedule>,
  monthDays: readonly DayKey[],
  day: DayKey,
  oneOffUses: readonly OneOffUse[] = [],
): { planned: DayUseRow[]; oneOffs: OneOffRow[]; others: DayUseRow[]; unscheduled: CatalogItem[] } {
  const planned: DayUseRow[] = [];
  const others: DayUseRow[] = [];
  const unscheduled: CatalogItem[] = [];
  for (const item of items) {
    if (!item.portion) continue;
    const schedule = schedules[item.id];
    if (!schedule) {
      unscheduled.push(item);
      continue;
    }
    const occurs = scheduledDays(schedule, [...monthDays]).includes(day);
    const row: DayUseRow = {
      item,
      schedule,
      qty: qtyOn(schedule, day),
      skipped: schedule.skips?.includes(day) === true,
      extra: occurs && schedule.extras?.includes(day) === true,
    };
    (occurs ? planned : others).push(row);
  }
  const byId = new Map(items.map((item) => [item.id, item]));
  const oneOffs = oneOffsOn(oneOffUses, day).flatMap((use) => {
    const item = byId.get(use.itemId);
    return item ? [{ use, item }] : [];
  });
  return { planned, oneOffs, others, unscheduled };
}
