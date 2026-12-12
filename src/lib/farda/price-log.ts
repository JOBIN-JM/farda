import { MAX_ITEM_PRICE } from "./catalog.ts";
import { isDayKey, type DayKey } from "./calendar.ts";
import { cleanUsdAmount } from "./usd.ts";

/** One "price seen" entry (mode «ثبت قیمت»): a price for an item on a day, with an optional note such as the shop. */
export type PriceLogEntry = {
  id: string;
  itemId: string;
  day: DayKey;
  /** Toman per purchase unit. */
  price: number;
  /** Set when the price was typed in dollars; `price` is then the toman value at that moment. */
  usd?: number;
  note?: string;
  at: number;
};

export const MAX_PRICE_LOG = 2000;
export const MAX_PRICE_LOG_PER_ITEM = 100;
export const MAX_PRICE_NOTE_LENGTH = 60;

export function cleanPriceLogEntry(raw: unknown): PriceLogEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const { id, itemId, day, price, usd, note, at } = raw as Record<string, unknown>;
  if (typeof id !== "string" || id.length === 0 || id.length > 64) return null;
  if (typeof itemId !== "string" || itemId.length === 0 || itemId.length > 64) return null;
  if (!isDayKey(day)) return null;
  if (typeof price !== "number" || !Number.isInteger(price) || price < 1 || price > MAX_ITEM_PRICE) return null;
  const entry: PriceLogEntry = {
    id,
    itemId,
    day,
    price,
    at: typeof at === "number" && Number.isFinite(at) && at >= 0 ? at : 0,
  };
  const dollars = cleanUsdAmount(usd);
  if (dollars !== null) entry.usd = dollars;
  if (typeof note === "string" && note.trim()) entry.note = note.trim().slice(0, MAX_PRICE_NOTE_LENGTH);
  return entry;
}

/** Valid, unique entries in time order. Each item keeps its latest 100 and the whole log its latest 2000. */
export function cleanPriceLog(raw: unknown): PriceLogEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const entries: PriceLogEntry[] = [];
  for (const value of raw) {
    const entry = cleanPriceLogEntry(value);
    if (!entry || seen.has(entry.id)) continue;
    seen.add(entry.id);
    entries.push(entry);
  }
  entries.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.at - b.at));
  const count = new Map<string, number>();
  const kept: PriceLogEntry[] = [];
  for (let i = entries.length - 1; i >= 0; i--) {
    const used = count.get(entries[i].itemId) ?? 0;
    if (used >= MAX_PRICE_LOG_PER_ITEM) continue;
    count.set(entries[i].itemId, used + 1);
    kept.push(entries[i]);
  }
  return kept.reverse().slice(-MAX_PRICE_LOG);
}

export function addPriceLogEntry(log: readonly PriceLogEntry[], entry: PriceLogEntry): PriceLogEntry[] {
  return cleanPriceLog([...log, entry]);
}

export function removePriceLogEntry(log: readonly PriceLogEntry[], id: string): PriceLogEntry[] {
  return log.filter((entry) => entry.id !== id);
}

/** The price history of one item, newest first. */
export function priceHistoryOf(log: readonly PriceLogEntry[], itemId: string): PriceLogEntry[] {
  return log
    .filter((entry) => entry.itemId === itemId)
    .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : b.at - a.at));
}
