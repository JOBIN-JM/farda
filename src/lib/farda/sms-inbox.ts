import { todayKey } from "./calendar.ts";
import { parseMessage, type ParsedSms } from "./sms.ts";

/**
 * Picks the bank messages out of the newest messages of the phone's inbox (the Android app hands them over as
 * sender, text and time). A message counts as a bank's when
 *  - its sender is not a person's mobile number (banks write from a short code, a service number or a name), and
 *  - its text has an amount AND says what happened (a withdrawal or a deposit) or names a bank.
 * Only the amount, day, time, bank and method are kept; the text is dropped here.
 */

export type InboxRow = { address: string | null; body: string | null; date: number };

export type InboxReading = {
  /** Bank messages, newest first, the same message only once. */
  messages: ParsedSms[];
  /** Rows that are not a bank's (people, shops, codes, ads). */
  skipped: number;
};

/** A person's mobile number: 09xxxxxxxxx, +989xxxxxxxxx, 989xxxxxxxxx (Persian digits too). */
export function isPersonalNumber(address: string | null): boolean {
  if (!address) return false;
  const digits = address
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .replace(/[\s()-]/g, "");
  return /^(\+98|0098|98|0)9\d{9}$/.test(digits);
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** The bank messages among `rows`, with day and time taken from the message's own time when the text has none. */
export function readInbox(rows: readonly InboxRow[]): InboxReading {
  const found = new Map<string, ParsedSms>();
  let skipped = 0;
  const newestFirst = [...rows].sort((a, b) => b.date - a.date);
  for (const row of newestFirst) {
    const body = typeof row.body === "string" ? row.body : "";
    const parsed = body ? parseMessage(body) : null;
    const looksBank = parsed !== null && (parsed.kind !== "unknown" || parsed.bank !== null);
    if (!parsed || !looksBank || isPersonalNumber(row.address)) {
      skipped += 1;
      continue;
    }
    const when = Number.isFinite(row.date) && row.date > 0 ? new Date(row.date) : null;
    const day = parsed.day ?? (when ? todayKey(when) : null);
    const time = parsed.time ?? (when ? `${pad(when.getHours())}:${pad(when.getMinutes())}` : null);
    const message: ParsedSms = {
      ...parsed,
      day,
      time,
      key: `${day ?? "?"}|${time ?? "?"}|${parsed.amount}|${parsed.unit ?? "?"}`,
    };
    if (!found.has(message.key)) found.set(message.key, message);
  }
  return { messages: [...found.values()], skipped };
}
