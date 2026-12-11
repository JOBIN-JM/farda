import { MAX_ITEM_PRICE } from "./catalog.ts";
import { parseToman } from "./format.ts";

/** What the number typed in a price box means. */
export type MoneyUnit = "toman" | "thousand" | "million" | "usd";

export const MONEY_UNITS: { id: MoneyUnit; label: string; factor: number }[] = [
  { id: "toman", label: "تومان", factor: 1 },
  { id: "thousand", label: "هزار تومان", factor: 1_000 },
  { id: "million", label: "میلیون تومان", factor: 1_000_000 },
  { id: "usd", label: "دلار", factor: 1 },
];

const FACTOR: Record<MoneyUnit, number> = { toman: 1, thousand: 1_000, million: 1_000_000, usd: 1 };
const AMOUNT_WORD = /میلیارد|میلیون|هزار|billion|million|thousand/i;
const DIGITS = { "۰": 0, "۱": 1, "۲": 2, "۳": 3, "۴": 4, "۵": 5, "۶": 6, "۷": 7, "۸": 8, "۹": 9 } as const;

function toLatinDigits(raw: string): string {
  return raw
    .replace(/[۰-۹]/g, (ch) => String(DIGITS[ch as keyof typeof DIGITS]))
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[٫,]/g, ".");
}

/** The number typed, with decimals ("۱.۵" or "۱٫۵"), ignoring everything that is not a digit or a point. */
export function typedNumber(raw: string): number {
  const n = Number(toLatinDigits(raw).replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

/**
 * The amount in toman for what was typed and the chosen unit. A word typed with the number
 * ("۹۰۰ هزار", "۲ میلیون") says the unit itself and wins over the chosen unit. For dollars use
 * `typedNumber`: the conversion needs the rate.
 */
export function parseMoney(raw: string, unit: Exclude<MoneyUnit, "usd">): number {
  if (AMOUNT_WORD.test(raw)) return parseToman(raw);
  if (unit === "toman") return parseToman(raw);
  return Math.round(typedNumber(raw) * FACTOR[unit]);
}

export type MoneyHint = { text: string; switchTo: Exclude<MoneyUnit, "usd"> };

/**
 * A nudge for the likeliest slip, or null. A small bare number in "toman" is probably thousands
 * ("۹۰۰" for 900 thousand); a big bare number in "thousand" or "million" probably already has its zeros.
 * It never changes anything by itself: the person taps to switch the unit.
 */
export function moneyHint(raw: string, unit: MoneyUnit, toman: number): MoneyHint | null {
  if (unit === "usd" || toman <= 0 || AMOUNT_WORD.test(raw)) return null;
  const typed = typedNumber(raw);
  if (unit === "toman" && typed > 0 && typed < 1_000) {
    return { text: "قیمت خیلی کم است. اگر هزار تومان می‌نویسی، واحد را «هزار تومان» بگذار.", switchTo: "thousand" };
  }
  if (unit === "thousand" && typed >= 10_000) {
    return { text: "با واحد هزار تومان این رقم خیلی بزرگ می‌شود. اگر با صفرها نوشتی، واحد را «تومان» بگذار.", switchTo: "toman" };
  }
  if (unit === "million" && typed >= 1_000) {
    return { text: "با واحد میلیون تومان این رقم خیلی بزرگ می‌شود. اگر با صفرها نوشتی، واحد را «تومان» بگذار.", switchTo: "toman" };
  }
  return null;
}

/** Within what an item price may be. */
export const priceInRange = (toman: number): boolean => toman > 0 && toman <= MAX_ITEM_PRICE;
