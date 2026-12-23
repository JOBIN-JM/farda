import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanSmsSeen, expenseDayOf, jalaliToDayKey, parseMessage, readSms, smsNote, splitMessages, tomanOf } from "./sms.ts";

const LATIN_1 = `*Bank Tejarat*
Tarikh:1405/09/20
Saat:18:25
Hesab:0251555247764
Bardasht:Mablagh 1,380,000 IRR
Az Tarighe:POS
Mandeh: IRR`;
const LATIN_2 = `*Bank Tejarat*
Tarikh:1405/09/21
Saat:18:24
Hesab:
Bardasht:Mablagh 2,040,000 IRR
Az Tarighe:POS
Mandeh: IRR`;
// Arabic letters (ي, ك) as banks really send them.
const PERSIAN = `بانک تجارت
کارت: 4552****585983
نوع تراکنش: خريد شتابي
مبلغ: 150,000 ريال
مانده: ريال
1405/04/23 - 20:02`;

test("a Latin-letter withdrawal is read: amount, day, time, bank and method", () => {
  const sms = parseMessage(LATIN_1)!;
  assert.equal(sms.kind, "spend");
  assert.equal(sms.amount, 1_380_000);
  assert.equal(sms.unit, "rial");
  assert.equal(sms.day, "2026-12-11");
  assert.equal(sms.time, "18:25");
  assert.equal(sms.bank, "تجارت");
  assert.equal(sms.method, "پوز");
  assert.equal(tomanOf(sms), 138_000);
});

test("a Persian message with Arabic letters is read", () => {
  const sms = parseMessage(PERSIAN)!;
  assert.equal(sms.kind, "spend");
  assert.equal(sms.amount, 150_000);
  assert.equal(sms.unit, "rial");
  assert.equal(sms.day, jalaliToDayKey(1405, 4, 23));
  assert.equal(sms.time, "20:02");
  assert.equal(sms.bank, "تجارت");
  assert.equal(sms.method, "خرید شتابی");
  assert.equal(tomanOf(sms), 15_000);
});

test("the card number, the account number and the balance are never taken for the amount", () => {
  assert.equal(parseMessage(LATIN_1)!.amount, 1_380_000);
  assert.equal(parseMessage(PERSIAN)!.amount, 150_000);
});

test("Persian digits and separators are understood", () => {
  const sms = parseMessage("بانک ملی\nبرداشت\nمبلغ: ۲٬۵۰۰٬۰۰۰ ریال\n۱۴۰۵/۰۹/۲۰ ۰۸:۰۵")!;
  assert.equal(sms.amount, 2_500_000);
  assert.equal(sms.time, "08:05");
  assert.equal(sms.day, "2026-12-11");
  assert.equal(sms.bank, "ملی");
});

test("a deposit is a deposit, and a message with no direction is unknown", () => {
  assert.equal(parseMessage("Bank Melli\nVariz:Mablagh 5,000,000 IRR\nTarikh:1405/09/20")!.kind, "deposit");
  assert.equal(parseMessage("بانک ملی\nواریز\nمبلغ: 5,000,000 ریال")!.kind, "deposit");
  assert.equal(parseMessage("مبلغ: 5,000 ریال")!.kind, "unknown");
  assert.equal(parseMessage("مبلغ: -5,000 ریال")!.kind, "spend");
  assert.equal(parseMessage("مبلغ: +5,000 ریال")!.kind, "deposit");
});

test("a message that names no currency has none, and is read in rial unless told otherwise", () => {
  const sms = parseMessage("برداشت\nمبلغ: 150000")!;
  assert.equal(sms.unit, null);
  assert.equal(tomanOf(sms), 15_000);
  assert.equal(tomanOf(sms, "toman"), 150_000);
  assert.equal(tomanOf({ amount: 150_000, unit: "toman" }, "rial"), 150_000, "a stated currency wins");
});

test("text with no amount gives nothing", () => {
  assert.equal(parseMessage("سلام، حالت چطوره؟"), null);
  assert.equal(parseMessage(""), null);
});

test("several pasted messages are split, with or without blank lines and chat prefixes", () => {
  const together = [LATIN_1, LATIN_2, PERSIAN].join("\n");
  assert.equal(splitMessages(together).length, 3);
  assert.equal(splitMessages([LATIN_1, "", LATIN_2].join("\n")).length, 2);
  const chat = `[13-Dec-26 11:54 AM] Mobinjm: ${LATIN_1}\n[13-Dec-26 11:54 AM] Mobinjm: ${LATIN_2}`;
  const reading = readSms(chat);
  assert.deepEqual(reading.messages.map((m) => m.amount), [1_380_000, 2_040_000]);
  assert.equal(reading.messages[0].day, "2026-12-11");
});

test("the limit is ten, extra messages are counted, and the same message counts once", () => {
  const many = Array.from({ length: 13 }, (_, i) => `بانک ملی\nبرداشت\nمبلغ: ${(i + 1) * 1000} ریال\n1405/09/20 10:${String(i).padStart(2, "0")}`).join("\n\n");
  const reading = readSms(many);
  assert.equal(reading.messages.length, 10);
  assert.equal(reading.extra, 3);
  const twice = readSms([LATIN_1, LATIN_1].join("\n\n"));
  assert.equal(twice.messages.length, 1);
  assert.equal(twice.extra, 0);
});

test("junk around a message is harmless; too much text is cut", () => {
  // Words before a message stick to it and are ignored; words after it are a block of their own and are counted.
  const reading = readSms(`سلام، برداشت کردی؟\n\n${LATIN_1}\n\nممنون`);
  assert.equal(reading.messages.length, 1);
  assert.equal(reading.messages[0].amount, 1_380_000);
  assert.equal(reading.messages[0].day, "2026-12-11");
  assert.equal(reading.ignored, 1);
  assert.equal(readSms("x".repeat(30_000)).tooLong, true);
});

test("the key does not hold the message text", () => {
  const sms = parseMessage(LATIN_1)!;
  assert.equal(sms.key, "2026-12-11|18:25|1380000|rial");
  assert.ok(!sms.key.includes("Tejarat"));
});

test("the expense goes on the message's day, or today when it has none or is in the future", () => {
  assert.deepEqual(expenseDayOf({ day: "2026-12-11" }, "2026-12-13"), { day: "2026-12-11", assumed: false });
  assert.deepEqual(expenseDayOf({ day: null }, "2026-12-13"), { day: "2026-12-13", assumed: true });
  assert.deepEqual(expenseDayOf({ day: "2026-12-20" }, "2026-12-13"), { day: "2026-12-13", assumed: true });
});

test("a Persian date that does not exist is not a day", () => {
  assert.equal(jalaliToDayKey(1405, 7, 31), null, "Mehr has 30 days");
  assert.equal(jalaliToDayKey(1405, 13, 1), null);
  assert.equal(parseMessage("برداشت\nمبلغ: 5000 ریال\n1405/07/31")!.day, null);
});

test("the note is short and in Persian", () => {
  assert.equal(smsNote({ bank: "تجارت", method: "پوز", time: "18:25" }), "پیامک · تجارت · پوز · 18:25");
  assert.equal(smsNote({ bank: null, method: null, time: null }), "پیامک");
});

test("stored keys are sanitized", () => {
  assert.deepEqual(cleanSmsSeen(["a", "a", "", 5, "b"]), ["a", "b"]);
  assert.deepEqual(cleanSmsSeen("nope"), []);
  assert.equal(cleanSmsSeen(Array.from({ length: 400 }, (_, i) => `k${i}`)).length, 300);
});
