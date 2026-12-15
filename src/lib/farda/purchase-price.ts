/**
 * The price an item gets after a purchase, or null when its price stays as it is.
 * A purchase at another price moves the item's price to what was paid, unless the user ticked
 * "keep the item's price". An item priced in dollars follows the dollar rate, so a toman price paid for it
 * is only recorded in the purchase and never replaces the dollar price.
 */
export function priceAfterPurchase(args: {
  /** The price in use now (toman per purchase unit). */
  current: number;
  /** The price paid per purchase unit, before any discount. */
  paid: number;
  keep: boolean;
  usdPriced: boolean;
}): number | null {
  const { current, paid, keep, usdPriced } = args;
  if (keep || usdPriced) return null;
  if (!Number.isFinite(paid) || paid <= 0 || paid === current) return null;
  return paid;
}
