import { addDays, dayDiff, isDayKey, monthDaysOfKey, monthKeyOf, type DayKey } from "./calendar.ts";
import type { CatalogItem } from "./catalog.ts";
import { perUnitOf, round6, type Purchase } from "./purchases.ts";
import { qtyOn, scheduledDays, type Schedule } from "./schedule.ts";

/**
 * Home stock is never stored day by day. It is worked out from a stock count (the last time the user said
 * "I have this much") plus purchases, minus the use the schedule predicts, day by day up to the day asked.
 * Skipping a scheduled day therefore gives that day's amount back.
 *
 * Stock units: the consumption unit (ml, g, eggs) or the purchase unit when the item has none.
 */

/**
 * Amount on hand at the END of `day` (counted by hand). A purchase of that day counts on top of it when it was
 * logged at or after `at`; one logged earlier is already in the number the user counted.
 */
export type StockCount = { base: number; day: DayKey; at: number };

/** Stock units used on a day. */
export type Usage = (day: DayKey) => number;

/** Everything needed to follow one item's stock. `purchases` are this item's only. */
export type ItemFlow = {
  item: CatalogItem;
  usage: Usage;
  count?: StockCount;
  purchases: readonly Purchase[];
};

/** Longest stretch walked day by day. A count older than this is treated as used up. */
export const MAX_STOCK_DAYS = 730;
const MAX_STOCK = 100_000_000_000;

/** Services and subscriptions are not kept at home. */
export const tracksStock = (item: Pick<CatalogItem, "category">) => item.category !== "service";

export function cleanStockCount(raw: unknown): StockCount | null {
  if (!raw || typeof raw !== "object") return null;
  const { base, day, at } = raw as Record<string, unknown>;
  if (typeof base !== "number" || !Number.isFinite(base) || base < 0 || base > MAX_STOCK) return null;
  if (!isDayKey(day)) return null;
  return { base: round6(base), day, at: typeof at === "number" && Number.isFinite(at) && at >= 0 ? at : 0 };
}

/** Known item ids only (any item, hidden or not). */
export function cleanStockCounts(raw: unknown, items: readonly Pick<CatalogItem, "id">[]): Record<string, StockCount> {
  const clean: Record<string, StockCount> = {};
  if (!raw || typeof raw !== "object") return clean;
  for (const item of items) {
    const count = cleanStockCount((raw as Record<string, unknown>)[item.id]);
    if (count) clean[item.id] = count;
  }
  return clean;
}

/**
 * How much of an item is used on a day.
 * - With a schedule: the scheduled amount on the days it occurs (skips and extras included).
 * - Without one: the fixed monthly quantity (purchase units) spread evenly over the days of that month.
 */
export function makeUsage(options: { schedule?: Schedule; fixedUnits?: number; perUnit: number }): Usage {
  const { schedule, fixedUnits = 0, perUnit } = options;
  const perMonth = new Map<string, Map<DayKey, number>>();
  const monthLength = new Map<string, number>();
  const monthOf = (day: DayKey) => {
    const key = monthKeyOf(day);
    let days = perMonth.get(key);
    if (!days) {
      const monthDays = monthDaysOfKey(key);
      monthLength.set(key, monthDays.length);
      days = new Map(schedule ? scheduledDays(schedule, monthDays).map((d) => [d, qtyOn(schedule, d)] as const) : []);
      perMonth.set(key, days);
    }
    return { key, days };
  };
  if (schedule) return (day) => monthOf(day).days.get(day) ?? 0;
  if (!(fixedUnits > 0)) return () => 0;
  return (day) => {
    const { key } = monthOf(day);
    return (fixedUnits * perUnit) / (monthLength.get(key) || 30);
  };
}

/** The flows of every item that is kept at home. */
export function flowsFor(args: {
  items: readonly CatalogItem[];
  schedules: Record<string, Schedule>;
  /** Fixed monthly quantity in purchase units, for items without a schedule. */
  fixedQty: Record<string, number>;
  counts: Record<string, StockCount>;
  purchases: readonly Purchase[];
}): ItemFlow[] {
  const byItem = new Map<string, Purchase[]>();
  for (const purchase of args.purchases) {
    const list = byItem.get(purchase.itemId);
    if (list) list.push(purchase);
    else byItem.set(purchase.itemId, [purchase]);
  }
  return args.items.filter(tracksStock).map((item) => ({
    item,
    usage: makeUsage({ schedule: args.schedules[item.id], fixedUnits: args.fixedQty[item.id], perUnit: perUnitOf(item) }),
    count: args.counts[item.id],
    purchases: byItem.get(item.id) ?? [],
  }));
}

/**
 * Stock at the END of `day`, never below zero. A day before the count is an estimate, worked backwards.
 * Without a count, stock starts at zero the day before the first purchase.
 */
export function stockAt(flow: Pick<ItemFlow, "count" | "usage" | "purchases">, day: DayKey): number {
  const { count, usage, purchases } = flow;
  let anchor: StockCount;
  if (count) {
    anchor = count;
  } else {
    if (purchases.length === 0) return 0;
    const first = purchases.reduce((min, p) => (p.day < min ? p.day : min), purchases[0].day);
    anchor = { base: 0, day: addDays(first, -1), at: Number.NEGATIVE_INFINITY };
    if (day < anchor.day) return 0;
  }

  if (day >= anchor.day) {
    let { base, day: from, at } = anchor;
    if (dayDiff(day, from) > MAX_STOCK_DAYS) {
      from = addDays(day, -MAX_STOCK_DAYS);
      base = 0;
      at = Number.NEGATIVE_INFINITY;
    }
    const bought = new Map<DayKey, number>();
    for (const p of purchases) {
      const counts = p.day > from ? p.day <= day : p.day === from && p.at >= at;
      if (counts) bought.set(p.day, (bought.get(p.day) ?? 0) + p.base);
    }
    let stock = base + (bought.get(from) ?? 0);
    for (let d = addDays(from, 1); d <= day; d = addDays(d, 1)) {
      stock = Math.max(0, stock + (bought.get(d) ?? 0) - usage(d));
    }
    return round6(stock);
  }

  // Before the count: take away what was bought and add back what was used since `day`.
  const low = dayDiff(anchor.day, day) > MAX_STOCK_DAYS ? addDays(anchor.day, -MAX_STOCK_DAYS) : day;
  let stock = anchor.base;
  for (const p of purchases) {
    if (p.day > low && p.day <= anchor.day && !(p.day === anchor.day && p.at >= anchor.at)) stock -= p.base;
  }
  for (let d = addDays(low, 1); d <= anchor.day; d = addDays(d, 1)) stock += usage(d);
  return round6(Math.max(0, stock));
}

/** Use between two days, both included. */
export function usageBetween(usage: Usage, from: DayKey, to: DayKey): number {
  let sum = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) sum += usage(d);
  return round6(sum);
}
