import { MAX_ITEM_PRICE, type CatalogItem } from "./catalog.ts";
import { isDayKey, type DayKey } from "./calendar.ts";

/**
 * A purchase the user logged. Amounts are kept in two units at once, frozen when it was logged, so a later
 * edit of the item's consumption unit cannot silently change old stock:
 * - `base`: stock unit (the consumption unit such as ml / g / eggs; the purchase unit when the item has none),
 * - `units`: purchase units (litre, tray, pack…), possibly a fraction.
 * A discount is its own field. It lowers what was paid and never the item's price.
 */
export type Purchase = {
  id: string;
  day: DayKey;
  itemId: string;
  base: number;
  units: number;
  /** Price of one purchase unit when it was bought (whole toman). */
  price: number;
  /** Whole toman taken off this purchase. */
  discount: number;
  /** Creation time (ms). Orders a purchase against a stock count made on the same day. */
  at: number;
  note?: string;
};

export type PurchaseUnit = "purchase" | "portion";
export type Discount = { kind: "amount"; value: number } | { kind: "percent"; value: number };

export type PurchaseDraft = {
  itemId: string;
  day: DayKey;
  qty: number;
  /** Which unit `qty` is in: the purchase unit ("۱ شانه") or the consumption unit ("۵ عدد"). */
  unit: PurchaseUnit;
  /** Price of one purchase unit paid this time. */
  price: number;
  discount?: Discount | null;
  note?: string;
};

export const MAX_PURCHASES = 3000;
export const MAX_PURCHASE_QTY = 1_000_000;
export const MAX_PURCHASE_NOTE_LENGTH = 80;
const MAX_BASE = 100_000_000_000;

export const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** How many stock units make one purchase unit. */
export function perUnitOf(item: Pick<CatalogItem, "portion">): number {
  return item.portion?.perUnit ?? 1;
}

/** Price × purchase units, whole toman, before any discount. */
export function grossOf(units: number, price: number): number {
  return Math.round(units * price);
}

/** What was actually paid. */
export function paidOf(purchase: Pick<Purchase, "units" | "price" | "discount">): number {
  return grossOf(purchase.units, purchase.price) - purchase.discount;
}

/** The discount in whole toman, or null when it is invalid (negative, above the price, percent over 100). */
export function discountAmount(gross: number, discount?: Discount | null): number | null {
  if (!discount) return 0;
  const { kind, value } = discount;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  if (kind === "amount") return Number.isInteger(value) && value <= gross ? value : null;
  if (kind === "percent") return value <= 100 ? Math.round((gross * value) / 100) : null;
  return null;
}

function cleanNote(note: unknown): string | undefined {
  return typeof note === "string" && note.trim() ? note.trim().slice(0, MAX_PURCHASE_NOTE_LENGTH) : undefined;
}

/** Turn what the form collected into a Purchase, or null when anything is invalid. */
export function buildPurchase(
  item: Pick<CatalogItem, "id" | "portion">,
  draft: PurchaseDraft,
  id: string,
  at: number,
): Purchase | null {
  if (draft.itemId !== item.id || !isDayKey(draft.day) || !id || id.length > 64) return null;
  const { qty, unit } = draft;
  if (typeof qty !== "number" || !Number.isFinite(qty) || qty <= 0 || qty > MAX_PURCHASE_QTY) return null;
  if (unit === "portion" && !item.portion) return null;
  if (unit !== "portion" && unit !== "purchase") return null;
  const price = Math.round(draft.price);
  if (!Number.isFinite(price) || price < 1 || price > MAX_ITEM_PRICE) return null;

  const perUnit = perUnitOf(item);
  const units = round6(unit === "purchase" ? qty : qty / perUnit);
  const base = round6(unit === "purchase" ? qty * perUnit : qty);
  if (!(units > 0) || !(base > 0)) return null;

  const discount = discountAmount(grossOf(units, price), draft.discount);
  if (discount === null) return null;
  const purchase: Purchase = { id, day: draft.day, itemId: item.id, base, units, price, discount, at };
  const note = cleanNote(draft.note);
  if (note) purchase.note = note;
  return purchase;
}

/** Validate one stored purchase. Anything impossible (discount above the price, bad day…) returns null. */
export function cleanPurchase(raw: unknown): Purchase | null {
  if (!raw || typeof raw !== "object") return null;
  const { id, day, itemId, base, units, price, discount, at, note } = raw as Record<string, unknown>;
  if (typeof id !== "string" || id.length === 0 || id.length > 64) return null;
  if (typeof itemId !== "string" || itemId.length === 0 || itemId.length > 64) return null;
  if (!isDayKey(day)) return null;
  const positive = (n: unknown, max: number): n is number =>
    typeof n === "number" && Number.isFinite(n) && n > 0 && n <= max;
  if (!positive(base, MAX_BASE) || !positive(units, MAX_PURCHASE_QTY)) return null;
  if (typeof price !== "number" || !Number.isInteger(price) || price < 1 || price > MAX_ITEM_PRICE) return null;
  if (typeof discount !== "number" || !Number.isInteger(discount) || discount < 0) return null;
  if (discount > grossOf(units, price)) return null;
  const purchase: Purchase = {
    id,
    day,
    itemId,
    base,
    units,
    price,
    discount,
    at: typeof at === "number" && Number.isFinite(at) && at >= 0 ? at : 0,
  };
  const clean = cleanNote(note);
  if (clean) purchase.note = clean;
  return purchase;
}

const byTime = (a: Purchase, b: Purchase) =>
  a.day < b.day ? -1 : a.day > b.day ? 1 : a.at - b.at;

/** Valid, unique-by-id purchases in time order; only the most recent are kept if there are too many. */
export function cleanPurchases(raw: unknown): Purchase[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const clean: Purchase[] = [];
  for (const entry of raw) {
    const purchase = cleanPurchase(entry);
    if (!purchase || seen.has(purchase.id)) continue;
    seen.add(purchase.id);
    clean.push(purchase);
  }
  return clean.sort(byTime).slice(-MAX_PURCHASES);
}

export function addPurchase(purchases: readonly Purchase[], purchase: Purchase): Purchase[] {
  return cleanPurchases([...purchases, purchase]);
}

/**
 * Rebuild one purchase from a new draft. It keeps its id and creation time. An unknown id or an invalid draft
 * returns the list unchanged. The item's price is not touched here, so undoing a purchase never undoes a price change.
 */
export function updatePurchase(
  purchases: readonly Purchase[],
  id: string,
  item: Pick<CatalogItem, "id" | "portion">,
  draft: PurchaseDraft,
): Purchase[] {
  const existing = purchases.find((purchase) => purchase.id === id);
  if (!existing) return [...purchases];
  const next = buildPurchase(item, draft, id, existing.at);
  if (!next) return [...purchases];
  return cleanPurchases(purchases.map((purchase) => (purchase.id === id ? next : purchase)));
}

export function removePurchase(purchases: readonly Purchase[], id: string): Purchase[] {
  return purchases.filter((purchase) => purchase.id !== id);
}

/** Purchases with a day from `first` to `last`, both included. */
export function purchasesBetween(purchases: readonly Purchase[], first: DayKey, last: DayKey): Purchase[] {
  return purchases.filter((purchase) => purchase.day >= first && purchase.day <= last);
}
