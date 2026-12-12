import { addDays, weekdayOf, type DayKey } from "./calendar.ts";
import { perUnitOf, round6 } from "./purchases.ts";
import { stockAt, usageBetween, type ItemFlow } from "./stock.ts";

/** The Persian week that holds `day`: Saturday to Friday. */
export function weekRange(day: DayKey): { from: DayKey; to: DayKey } {
  const from = addDays(day, -weekdayOf(day));
  return { from, to: addDays(from, 6) };
}

export type WeeklyLine = {
  id: string;
  /** Use over the period, in stock units. */
  need: number;
  /** Stock on hand just before the period starts, in stock units. */
  have: number;
  /** What is missing, in stock units (ml, g, eggs). */
  buy: number;
  /** The same in purchase units, as it is (e.g. 0.4 tray). */
  buyUnitsExact: number;
  /** Purchase units to actually buy: rounded up. */
  buyUnits: number;
};

/** What to buy so that `from`…`to` is covered: need − stock on hand the day before, never below zero. */
export function suggestRange(flows: readonly ItemFlow[], from: DayKey, to: DayKey): WeeklyLine[] {
  if (from > to) return [];
  const lines: WeeklyLine[] = [];
  for (const flow of flows) {
    const need = usageBetween(flow.usage, from, to);
    if (!(need > 0)) continue;
    const have = stockAt(flow, addDays(from, -1));
    const buy = round6(Math.max(0, need - have));
    if (!(buy > 0)) continue;
    const exact = round6(buy / perUnitOf(flow.item));
    lines.push({ id: flow.item.id, need, have, buy, buyUnitsExact: exact, buyUnits: Math.ceil(exact - 1e-9) });
  }
  return lines;
}

/**
 * "rest": from tomorrow to Friday, against the stock at the end of today (empty on a Friday).
 * "next": the whole next week, against the stock projected for the end of this week.
 */
export function weekSuggestion(flows: readonly ItemFlow[], today: DayKey, which: "rest" | "next"): WeeklyLine[] {
  const week = weekRange(today);
  if (which === "rest") return suggestRange(flows, addDays(today, 1), week.to);
  const next = weekRange(addDays(week.to, 1));
  return suggestRange(flows, next.from, next.to);
}
