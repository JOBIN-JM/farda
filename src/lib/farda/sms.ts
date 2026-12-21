import { monthDays, type DayKey } from "./calendar.ts";

/**
 * Reads bank messages the user copied (the app cannot read the phone's messages itself).
 * Only the amount, day, time, bank and the way it was paid are taken from a message; the text is never kept.
 */

/** The most messages read at once. */
export const SMS_LIMIT = 10;
/** More text than this is cut: it cannot be a handful of bank messages. */
export const MAX_SMS_TEXT = 20_000;

export type SmsKind = "spend" | "deposit" | "unknown";
export type SmsUnit = "rial" | "toman";

export type ParsedSms = {
  /** Identifies the message (day, time, amount) so the same one is not imported twice. No message text. */
  key: string;
  kind: SmsKind;
  /** The amount as written in the message. */
  amount: number;
  /** The currency the message names, or null when it names none. */
  unit: SmsUnit | null;
  /** The day in the message (Persian date turned into a day key), or null when there is none. */
  day: DayKey | null;
  time: string | null;
  /** The bank's name in Persian when it is a known one, else as written. */
  bank: string | null;
  method: string | null;
};

const ARABIC_LETTERS: Record<string, string> = { ي: "ی", ى: "ی", ك: "ک", ۀ: "ه", ة: "ه" };

/** One spelling for everything the matching has to see: Persian letters, Latin digits, plain separators. */
function normalize(raw: string): string {
  return raw
    .replace(/\r/g, "")
    .replace(/\u200c/g, " ")
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .replace(/[يىكۀة]/g, (letter) => ARABIC_LETTERS[letter])
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[٬،]/g, ",")
    .replace(/：/g, ":")
    .replace(/\*/g, "");
}

const AMOUNT_KEY = /(?:mablagh|mablag|amount|مبلغ)\s*:?\s*([+-]?)\s*(\d[\d,.]*)\s*(irr|irt|rials?|toman|ریال|تومان)?/i;
const AMOUNT_CURRENCY = /(?<![\d,.])()(\d[\d,.]*)\s*(irr|irt|rials?|toman|ریال|تومان)/i;
const BANK_HEADER = /^(?:bank|بانک)\s/i;
const FIRST_FIELD = /^(?:tarikh|تاریخ|کارت\s*:|card\s*:)/i;
/** Chat exports put "[13-Dec-26 11:54 AM] Name:" in front of the first line. */
const CHAT_PREFIX = /^\[[^\]\n]*\]\s*[^:\n]{0,40}:\s*/;

const hasAmount = (line: string) => AMOUNT_KEY.test(line) || AMOUNT_CURRENCY.test(line);

/** The text cut into one block per message. */
export function splitMessages(text: string): string[] {
  const lines = normalize(text)
    .split("\n")
    .map((line) => line.replace(CHAT_PREFIX, "").trim());
  const blocks: string[][] = [];
  let current: string[] = [];
  const flush = () => {
    if (current.length > 0) blocks.push(current);
    current = [];
  };
  for (const line of lines) {
    const started = current.some(hasAmount);
    if (line === "") {
      if (started) flush();
      continue;
    }
    if (started && (BANK_HEADER.test(line) || FIRST_FIELD.test(line))) flush();
    current.push(line);
  }
  flush();
  return blocks.map((block) => block.join("\n"));
}

function readNumber(raw: string): number | null {
  let text = raw.replace(/,/g, "");
  if (/^\d{1,3}(\.\d{3})+$/.test(raw)) text = raw.replace(/\./g, "");
  const value = Number(text.replace(/\.$/, ""));
  return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
}

const SPEND_WORDS = /bardasht|kharid|pardakht|enteqal|enteghal|withdraw|purchase|payment|debit|برداشت|خرید|پرداخت|انتقال|کسر/i;
const DEPOSIT_WORDS = /variz|deposit|credit|واریز|دریافت|سپرده|برگشت|بازگشت/i;

const BANKS: Record<string, string> = {
  tejarat: "تجارت",
  melli: "ملی",
  mellat: "ملت",
  saderat: "صادرات",
  sepah: "سپه",
  keshavarzi: "کشاورزی",
  maskan: "مسکن",
  pasargad: "پاسارگاد",
  parsian: "پارسیان",
  saman: "سامان",
  refah: "رفاه",
  shahr: "شهر",
  ayandeh: "آینده",
  day: "دی",
  sina: "سینا",
};
const METHODS: Record<string, string> = { pos: "پوز", atm: "خودپرداز", internet: "اینترنت", mobile: "موبایل", shetab: "شتاب" };

/** A Persian date (year, month, day) as a day key, or null when that day does not exist. */
export function jalaliToDayKey(year: number, month: number, day: number): DayKey | null {
  const days = monthDays(year, month);
  return Number.isInteger(day) && day >= 1 && day <= days.length ? days[day - 1] : null;
}

function readDate(text: string): { day: DayKey | null; rest: string } {
  const match = /(?<!\d)(1[34]\d\d)\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{1,2})(?!\d)/.exec(text);
  if (!match) return { day: null, rest: text };
  return {
    day: jalaliToDayKey(Number(match[1]), Number(match[2]), Number(match[3])),
    rest: text.replace(match[0], " "),
  };
}

/** One message block, or null when it has no amount. */
export function parseMessage(block: string): ParsedSms | null {
  const text = normalize(block);
  const match = AMOUNT_KEY.exec(text) ?? AMOUNT_CURRENCY.exec(text);
  if (!match) return null;
  const amount = readNumber(match[2]);
  if (amount === null) return null;
  const currency = (match[3] ?? "").toLowerCase();
  const unit: SmsUnit | null = /^(irr|rials?|ریال)$/.test(currency) ? "rial" : /^(irt|toman|تومان)$/.test(currency) ? "toman" : null;

  const spend = SPEND_WORDS.test(text) || match[1] === "-";
  const deposit = DEPOSIT_WORDS.test(text) || match[1] === "+";
  const kind: SmsKind = spend && !deposit ? "spend" : deposit && !spend ? "deposit" : "unknown";

  const { day, rest } = readDate(text);
  const clock = /(?<!\d)(\d{1,2}):([0-5]\d)(?!\d)/.exec(rest);
  const time = clock && Number(clock[1]) < 24 ? `${clock[1].padStart(2, "0")}:${clock[2]}` : null;

  const bankMatch = /(?:bank|بانک)\s+([A-Za-z\u0600-\u06ff]+)/i.exec(text);
  const bank = bankMatch ? (BANKS[bankMatch[1].toLowerCase()] ?? bankMatch[1]) : null;
  const persianMethod = /نوع تراکنش\s*:\s*([^\n]+)/.exec(text)?.[1];
  const latinMethod = /az tarighe\s*:\s*([^\n]+)/i.exec(text)?.[1];
  const rawMethod = (persianMethod ?? latinMethod)?.trim();
  const method = rawMethod ? (METHODS[rawMethod.toLowerCase()] ?? rawMethod) : null;

  return { key: `${day ?? "?"}|${time ?? "?"}|${amount}|${unit ?? "?"}`, kind, amount, unit, day, time, bank, method };
}

export type SmsReading = {
  messages: ParsedSms[];
  /** Messages found beyond the limit; they were left out. */
  extra: number;
  /** Blocks of text with no amount in them. */
  ignored: number;
  /** The text was longer than allowed and was cut. */
  tooLong: boolean;
};

/** Everything in the pasted text, at most `limit` messages, the same message only once. */
export function readSms(raw: string, limit = SMS_LIMIT): SmsReading {
  const tooLong = raw.length > MAX_SMS_TEXT;
  const blocks = splitMessages(tooLong ? raw.slice(0, MAX_SMS_TEXT) : raw);
  const messages: ParsedSms[] = [];
  const seen = new Set<string>();
  let ignored = 0;
  let extra = 0;
  for (const block of blocks) {
    const parsed = parseMessage(block);
    if (!parsed) {
      ignored += 1;
      continue;
    }
    if (seen.has(parsed.key)) continue;
    seen.add(parsed.key);
    if (messages.length < limit) messages.push(parsed);
    else extra += 1;
  }
  return { messages, extra, ignored, tooLong };
}

/** The amount in toman. A message that names no currency is read in `assumed` (rial: bank messages are). */
export function tomanOf(message: Pick<ParsedSms, "amount" | "unit">, assumed: SmsUnit = "rial"): number {
  return (message.unit ?? assumed) === "rial" ? Math.round(message.amount / 10) : message.amount;
}

/** The day to put the expense on: the message's own day, or `today` when it has none or it is in the future. */
export function expenseDayOf(message: Pick<ParsedSms, "day">, today: DayKey): { day: DayKey; assumed: boolean } {
  return message.day !== null && message.day <= today ? { day: message.day, assumed: false } : { day: today, assumed: true };
}

/** A short note for the expense: "پیامک · تجارت · پوز · ۱۸:۲۵". */
export function smsNote(message: Pick<ParsedSms, "bank" | "method" | "time">): string {
  return ["پیامک", message.bank, message.method, message.time].filter(Boolean).join(" · ").slice(0, 80);
}

export const MAX_SMS_SEEN = 300;

/** Valid, unique message keys; only the newest are kept. */
export function cleanSmsSeen(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const keys = raw.filter((key): key is string => typeof key === "string" && key.length > 0 && key.length <= 64);
  return [...new Set(keys)].slice(-MAX_SMS_SEEN);
}
