import { addDays, type DayKey } from "./calendar.ts";
import { priceOf, type CatalogItem, type PriceMap, type PriceOverrides } from "./catalog.ts";
import { paidOf, perUnitOf, purchasesBetween, type Purchase } from "./purchases.ts";
import { stockAt, type ItemFlow } from "./stock.ts";

export type ForecastLine = {
  id: string;
  /** Planned for the month, purchase units. */
  planned: number;
  /** Stock at the end of the day before the month, purchase units. */
  startStock: number;
  /** Bought this month, purchase units. */
  bought: number;
  /** Still to buy at the planned price, purchase units (can be a fraction). */
  remaining: number;
  remainingCost: number;
};

export type MonthForecast = {
  /** Real money paid for this month's purchases (after discounts). */
  paid: number;
  /** Sum of the discounts of this month's purchases. */
  discounts: number;
  /** Cost of the part of the plan not bought yet, at the planned price. */
  remainingCost: number;
  /** What the month's basket is expected to cost: paid + remainingCost. */
  total: number;
  lines: ForecastLine[];
};

/**
 * "Forecast basket" of a month = real payments + the planned rest.
 * For each item: rest = max(planned − stock at month start − bought this month, 0) × price.
 * A month with no purchase and no stock gives exactly `basketTotal` of the plan.
 * Every purchase counts as money spent, even for an item that is hidden or gone.
 */
export function forecastMonth(args: {
  /** Items that count in the basket (hidden ones left out). */
  items: readonly CatalogItem[];
  /** Planned quantity of the month per item, purchase units (`useMonthlyQty`). */
  planned: Record<string, number>;
  monthDays: readonly DayKey[];
  purchases: readonly Purchase[];
  flows: readonly ItemFlow[];
  overrides?: PriceOverrides;
  feedPrices?: PriceMap;
}): MonthForecast {
  const { items, planned, monthDays, purchases, flows, overrides = {}, feedPrices } = args;
  if (monthDays.length === 0) return { paid: 0, discounts: 0, remainingCost: 0, total: 0, lines: [] };
  const first = monthDays[0];
  const last = monthDays[monthDays.length - 1];

  const inMonth = purchasesBetween(purchases, first, last);
  const paid = inMonth.reduce((sum, p) => sum + paidOf(p), 0);
  const discounts = inMonth.reduce((sum, p) => sum + p.discount, 0);
  const boughtById = new Map<string, number>();
  for (const p of inMonth) boughtById.set(p.itemId, (boughtById.get(p.itemId) ?? 0) + p.units);
  const flowById = new Map(flows.map((flow) => [flow.item.id, flow]));
  const before = addDays(first, -1);

  let cost = 0;
  const lines: ForecastLine[] = [];
  for (const item of items) {
    const plan = planned[item.id] ?? 0;
    const flow = flowById.get(item.id);
    const startStock = flow ? stockAt(flow, before) / perUnitOf(item) : 0;
    const bought = boughtById.get(item.id) ?? 0;
    const remaining = Math.max(0, plan - startStock - bought);
    const remainingCost = remaining * priceOf(item, overrides, feedPrices);
    cost += remainingCost;
    if (plan > 0 || bought > 0) lines.push({ id: item.id, planned: plan, startStock, bought, remaining, remainingCost });
  }
  const remainingCost = Math.round(cost);
  return { paid, discounts, remainingCost, total: paid + remainingCost, lines };
}
