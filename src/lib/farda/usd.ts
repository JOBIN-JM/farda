import { MAX_ITEM_PRICE, type CatalogItem, type PriceOverrides } from "./catalog.ts";

/** Dollar price of one purchase unit, by item id. Items listed here follow the dollar rate. */
export type UsdPrices = Record<string, number>;

export const MAX_USD_PRICE = 1_000_000;
/** Toman per dollar. Far above any real rate, so only typos are refused. */
export const MAX_USD_RATE = 100_000_000;

export type RateSource = "manual" | "feed";
export type UsdRate = { rate: number; source: RateSource };

/** A dollar amount: positive, at most two decimals. */
export function cleanUsdAmount(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  const amount = Math.round(raw * 100) / 100;
  return amount > 0 && amount <= MAX_USD_PRICE ? amount : null;
}

/** Toman per dollar: a whole, positive number. */
export function cleanUsdRate(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  const rate = Math.round(raw);
  return rate > 0 && rate <= MAX_USD_RATE ? rate : null;
}

/** Keep only known item ids with a valid dollar amount. */
export function cleanUsdPrices(raw: unknown, items: readonly CatalogItem[]): UsdPrices {
  const clean: UsdPrices = {};
  if (!raw || typeof raw !== "object") return clean;
  for (const item of items) {
    const amount = cleanUsdAmount((raw as Record<string, unknown>)[item.id]);
    if (amount !== null) clean[item.id] = amount;
  }
  return clean;
}

/** The rate the app uses: the one the user typed, else the one in the price feed, else none. */
export function effectiveRate(manual: number | null, feed: number | null | undefined): UsdRate | null {
  if (manual !== null && manual > 0) return { rate: manual, source: "manual" };
  if (typeof feed === "number" && feed > 0) return { rate: feed, source: "feed" };
  return null;
}

export function usdToToman(usd: number, rate: number): number {
  return Math.min(MAX_ITEM_PRICE, Math.max(1, Math.round(usd * rate)));
}

/**
 * Price edits as toman, with dollar-priced items converted at `rate`. Without a rate the dollar
 * prices are left out and those items keep their toman price, so the basket never turns to zero.
 */
export function effectiveOverrides(overrides: PriceOverrides, usdPrices: UsdPrices, rate: number | null): PriceOverrides {
  const ids = Object.keys(usdPrices);
  if (ids.length === 0 || rate === null || !(rate > 0)) return overrides;
  const merged: PriceOverrides = { ...overrides };
  for (const id of ids) merged[id] = usdToToman(usdPrices[id], rate);
  return merged;
}
