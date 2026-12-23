import { isDayKey, type DayKey } from "./calendar.ts";
import type { CatalogItem } from "./catalog.ts";

/**
 * Something used on one day that is not in the item's repeat schedule (200 g of cheese on Tuesday).
 * `qty` is in the item's consumption unit. It counts towards that month's need for the item, once,
 * and does not change the item's schedule or its fixed monthly quantity.
 */
export type OneOffUse = { id: string; day: DayKey; itemId: string; qty: number };

export const MAX_ONE_OFFS = 2000;
export const MAX_ONE_OFF_QTY = 99_999;

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function cleanOneOff(raw: unknown): OneOffUse | null {
  if (!raw || typeof raw !== "object") return null;
  const { id, day, itemId, qty } = raw as Record<string, unknown>;
  if (typeof id !== "string" || id.length === 0 || id.length > 64) return null;
  if (typeof itemId !== "string" || itemId.length === 0 || itemId.length > 64) return null;
  if (!isDayKey(day)) return null;
  if (typeof qty !== "number" || !Number.isFinite(qty) || qty <= 0 || qty > MAX_ONE_OFF_QTY) return null;
  return { id, day, itemId, qty: round3(qty) };
}

/** Valid, unique-by-id uses in day order; only the most recent are kept if there are too many. */
export function cleanOneOffs(raw: unknown): OneOffUse[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const uses: OneOffUse[] = [];
  for (const entry of raw) {
    const use = cleanOneOff(entry);
    if (!use || seen.has(use.id)) continue;
    seen.add(use.id);
    uses.push(use);
  }
  return uses.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)).slice(-MAX_ONE_OFFS);
}

/** What the form collected, as a OneOffUse; null for an item without a consumption unit or a bad amount. */
export function buildOneOff(
  item: Pick<CatalogItem, "id" | "portion">,
  input: { day: DayKey; qty: number },
  id: string,
): OneOffUse | null {
  if (!item.portion) return null;
  return cleanOneOff({ id, day: input.day, itemId: item.id, qty: input.qty });
}

export const oneOffsOn = (uses: readonly OneOffUse[], day: DayKey): OneOffUse[] => uses.filter((use) => use.day === day);

/**
 * The month's quantity per item (purchase units) with the one-off uses of that month added on top.
 * `portionsPerUnit` is how many consumption units make a purchase unit. Without any use in the month the
 * same object comes back, so a month without them is exactly what it was.
 */
export function addOneOffsToMonthly(
  monthly: Record<string, number>,
  uses: readonly OneOffUse[],
  monthDays: readonly DayKey[],
  portionsPerUnit: Record<string, number>,
): Record<string, number> {
  if (monthDays.length === 0) return monthly;
  const first = monthDays[0];
  const last = monthDays[monthDays.length - 1];
  let result: Record<string, number> | null = null;
  for (const use of uses) {
    const per = portionsPerUnit[use.itemId];
    if (!per || use.day < first || use.day > last) continue;
    result ??= { ...monthly };
    result[use.itemId] = (result[use.itemId] ?? 0) + use.qty / per;
  }
  return result ?? monthly;
}
