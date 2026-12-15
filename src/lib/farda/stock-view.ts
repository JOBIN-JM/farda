import type { DayKey } from "./calendar.ts";
import type { CatalogItem } from "./catalog.ts";
import { perUnitOf, round6, type PurchaseDraft, type PurchaseUnit } from "./purchases.ts";
import { stockAt, type ItemFlow } from "./stock.ts";
import type { WeeklyLine } from "./weekly.ts";

export type StockRow = {
  item: CatalogItem;
  /** Stock on hand at the end of today, stock units. */
  base: number;
  /** The same in purchase units. */
  units: number;
  /** The user has counted this item by hand at least once. */
  counted: boolean;
};

/** Items worth listing at home: something in stock, counted by hand, or part of this month's plan. */
export function stockRows(flows: readonly ItemFlow[], monthly: Record<string, number>, today: DayKey): StockRow[] {
  const rows: StockRow[] = [];
  for (const flow of flows) {
    const base = stockAt(flow, today);
    const counted = flow.count !== undefined;
    if (base > 0 || counted || (monthly[flow.item.id] ?? 0) > 0) {
      rows.push({ item: flow.item, base, units: round6(base / perUnitOf(flow.item)), counted });
    }
  }
  return rows;
}

/** An amount typed in the purchase unit or the consumption unit, as stock units. Zero is allowed ("none left"). */
export function toStockBase(item: Pick<CatalogItem, "portion">, qty: number, unit: PurchaseUnit): number | null {
  if (typeof qty !== "number" || !Number.isFinite(qty) || qty < 0) return null;
  if (unit === "portion") return item.portion ? round6(qty) : null;
  return round6(qty * perUnitOf(item));
}

/** The same typed amount in the other unit (12 eggs ↔ 0.4 tray). Items without a consumption unit are unchanged. */
export function convertQty(item: Pick<CatalogItem, "portion">, qty: number, from: PurchaseUnit, to: PurchaseUnit): number {
  if (from === to || !item.portion) return qty;
  return round6(from === "portion" ? qty / item.portion.perUnit : qty * item.portion.perUnit);
}

/** The purchase the "I bought it" button logs: the suggested number of purchase units, today, at the price in use. */
export function boughtDraft(line: Pick<WeeklyLine, "id" | "buyUnits">, price: number, today: DayKey): PurchaseDraft {
  return { itemId: line.id, day: today, qty: line.buyUnits, unit: "purchase", price };
}
