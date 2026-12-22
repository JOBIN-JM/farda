import assert from "node:assert/strict";
import test from "node:test";
import { isPersonalNumber, readInbox, type InboxRow } from "./sms-inbox.ts";

const at = (h: number, m: number) => new Date(2026, 11, 20, h, m).getTime();
const bank = (body: string, date = at(18, 25), address: string | null = "3000123"): InboxRow => ({ address, body, date });

const WITHDRAWAL = "برداشت: 250,000 ریال\nبانک تجارت\nمانده: 5,000,000 ریال";

test("a person's mobile number is told apart from a bank's sender", () => {
  assert.equal(isPersonalNumber("09123456789"), true);
  assert.equal(isPersonalNumber("+989123456789"), true);
  assert.equal(isPersonalNumber("۰۹۱۲۳۴۵۶۷۸۹"), true);
  assert.equal(isPersonalNumber("3000123"), false);
  assert.equal(isPersonalNumber("+98 1000 2000"), false);
  assert.equal(isPersonalNumber("BankTejarat"), false);
  assert.equal(isPersonalNumber(null), false);
});

test("bank messages are picked out and everything else is skipped", () => {
  const rows: InboxRow[] = [
    bank(WITHDRAWAL),
    { address: "09121112233", body: "برداشت: 900,000 ریال بانک تجارت", date: at(17, 0) },
    { address: "Snapp", body: "کد ورود شما 123456", date: at(16, 0) },
    { address: "300099", body: "تخفیف ویژه تا 50 درصد", date: at(15, 0) },
    { address: "3000123", body: null, date: at(14, 0) },
  ];
  const reading = readInbox(rows);
  assert.equal(reading.messages.length, 1);
  assert.equal(reading.messages[0].amount, 250000);
  assert.equal(reading.messages[0].kind, "spend");
  assert.equal(reading.skipped, 4);
});

test("day and time come from the message's own time when the text has none", () => {
  const [message] = readInbox([bank(WITHDRAWAL, at(18, 25))]).messages;
  assert.equal(message.time, "18:25");
  assert.match(message.day ?? "", /^2026-12-20$/);
  assert.equal(message.key, `${message.day}|18:25|250000|rial`);
});

test("a date written in the text wins over the message's time", () => {
  const [message] = readInbox([bank("برداشت: 90,000 ریال\nبانک تجارت\n1405/09/20 ساعت 10:05", at(18, 25))]).messages;
  assert.equal(message.time, "10:05");
  assert.equal(message.day, "2026-12-11");
});

test("messages come newest first and the same message is counted once", () => {
  const first = bank("برداشت: 100,000 ریال بانک تجارت", at(9, 0));
  const second = bank("برداشت: 200,000 ریال بانک تجارت", at(12, 0));
  const reading = readInbox([first, second, { ...second }]);
  assert.deepEqual(
    reading.messages.map((message) => message.amount),
    [200000, 100000],
  );
});

test("a deposit is read as a deposit, and an amount with no words and no bank is not a bank message", () => {
  const reading = readInbox([bank("واریز: 1,000,000 ریال بانک تجارت", at(8, 0)), bank("مبلغ 500,000 ریال", at(7, 0))]);
  assert.equal(reading.messages.length, 1);
  assert.equal(reading.messages[0].kind, "deposit");
  assert.equal(reading.skipped, 1);
});

test("an empty inbox gives nothing", () => {
  assert.deepEqual(readInbox([]), { messages: [], skipped: 0 });
});
