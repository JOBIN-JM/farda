import type { Expense } from "./budget.ts";
import { monthKeyOf } from "./calendar.ts";
import { priceOf, type CatalogItem, type PriceMap, type PriceOverrides } from "./catalog.ts";

/** One line of a month's basket as it was priced that month. */
export type MonthItem = {
  id: string;
  /** Saved with the line, so a deleted custom item still reads right in an old month. */
  name: string;
  unit: string;
  /** Purchase units bought that month (can be a fraction). */
  qty: number;
  /** Price of one purchase unit that month (toman). */
  price: number;
};

/** Snapshot of a month's basket and confirmed savings, frozen once the month is over. */
export type MonthRecord = {
  /** What the month's basket costs: real payments plus the planned part not bought yet. */
  basket: number;
  saved: number;
  /** What the basket held and at what prices. Missing for months saved before this was recorded. */
  items?: MonthItem[];
  /** The plain plan of the month, before any purchase. Only saved for months that have purchases. */
  planned?: number;
  /** Real money paid for purchases that month, after discounts. Only saved for months that have purchases. */
  paid?: number;
  /** Discounts received that month. Only saved for months that have purchases. */
  discounts?: number;
};

const MAX_MONTH_ITEMS = 200;

/** The basket lines of one month: every visible item with a quantity, at the price used that month. */
export function snapshotItems(
  monthly: Record<string, number>,
  overrides: PriceOverrides,
  base: PriceMap | undefined,
  items: readonly CatalogItem[],
): MonthItem[] {
  const lines: MonthItem[] = [];
  for (const item of items) {
    const qty = monthly[item.id] ?? 0;
    if (!(qty > 0) || !Number.isFinite(qty)) continue;
    lines.push({ id: item.id, name: item.name, unit: item.unit, qty, price: priceOf(item, overrides, base) });
  }
  return lines;
}

/** Keep only well-formed lines from saved data. Returns undefined when there is nothing usable. */
export function sanitizeMonthItems(raw: unknown): MonthItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const lines: MonthItem[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (lines.length >= MAX_MONTH_ITEMS) break;
    if (!entry || typeof entry !== "object") continue;
    const { id, name, unit, qty, price } = entry as Record<string, unknown>;
    if (typeof id !== "string" || id === "" || id.length > 64 || seen.has(id)) continue;
    if (typeof qty !== "number" || !Number.isFinite(qty) || qty <= 0) continue;
    if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) continue;
    seen.add(id);
    lines.push({
      id,
      name: typeof name === "string" && name.trim() ? name.trim().slice(0, 60) : id,
      unit: typeof unit === "string" ? unit.trim().slice(0, 30) : "",
      qty,
      price,
    });
  }
  return lines.length > 0 ? lines : undefined;
}

/** Cost of one line (toman, rounded). */
export function lineTotal(line: Pick<MonthItem, "qty" | "price">): number {
  return Math.round(line.qty * line.price);
}

/** Same lines, same quantities, same prices. */
export function sameItems(a: readonly MonthItem[] | undefined, b: readonly MonthItem[] | undefined): boolean {
  if (!a?.length && !b?.length) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((x, i) => {
    const y = b[i];
    return x.id === y.id && x.name === y.name && x.unit === y.unit && x.qty === y.qty && x.price === y.price;
  });
}

export type MonthRow = {
  /** Persian month, "1405-08". */
  key: string;
  /** Null for a month that only has logged spending and no basket snapshot. */
  basket: number | null;
  saved: number;
  /** Set for months that have logged purchases. */
  planned?: number;
  paid?: number;
  discounts?: number;
  /** Spending logged day by day, outside the basket. */
  extras: number;
  total: number;
};

/**
 * One row per month that has a snapshot or logged spending, newest first.
 * Spending is summed straight from the daily log, so it is always current.
 */
export function monthRows(
  history: Record<string, MonthRecord>,
  expenses: readonly Pick<Expense, "day" | "amount">[] = [],
): MonthRow[] {
  const extrasByMonth = new Map<string, number>();
  const monthOfDay = new Map<string, string>();
  for (const expense of expenses) {
    let key = monthOfDay.get(expense.day);
    if (key === undefined) {
      key = monthKeyOf(expense.day);
      monthOfDay.set(expense.day, key);
    }
    extrasByMonth.set(key, (extrasByMonth.get(key) ?? 0) + expense.amount);
  }

  const keys = new Set([...Object.keys(history), ...extrasByMonth.keys()]);
  // "YYYY-MM" keys sort chronologically as strings.
  return [...keys]
    .sort()
    .reverse()
    .map((key) => {
      const record = history[key];
      const extras = extrasByMonth.get(key) ?? 0;
      const basket = record ? record.basket : null;
      const saved = record?.saved ?? 0;
      return {
        key,
        basket,
        saved,
        ...(record?.paid !== undefined ? { planned: record.planned, paid: record.paid, discounts: record.discounts } : {}),
        extras,
        total: (basket ?? 0) + saved + extras,
      };
    });
}

export function averageSpend(rows: MonthRow[]): number {
  if (rows.length === 0) return 0;
  return Math.round(rows.reduce((sum, row) => sum + row.total, 0) / rows.length);
}
