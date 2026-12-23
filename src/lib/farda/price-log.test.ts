import assert from "node:assert/strict";
import { test } from "node:test";
import { addPriceLogEntry, cleanPriceLog, priceHistoryOf, removePriceLogEntry, type PriceLogEntry } from "./price-log.ts";

const entry = (over: Partial<PriceLogEntry> = {}): PriceLogEntry => ({
  id: "a",
  itemId: "milk",
  day: "2026-11-15",
  price: 150_000,
  at: 1,
  ...over,
});

test("entries are sanitized", () => {
  const log = cleanPriceLog([
    entry({ note: "  فروشگاه X  " }),
    entry(), // same id
    entry({ id: "b", price: 0 }),
    entry({ id: "c", day: "x" }),
    entry({ id: "d", usd: 1.239, price: 200_000 }),
    "junk",
  ]);
  assert.deepEqual(log.map((e) => e.id), ["a", "d"]);
  assert.equal(log[0].note, "فروشگاه X");
  assert.equal(log[1].usd, 1.24);
  assert.deepEqual(cleanPriceLog(undefined), []);
});

test("history is newest first and one item keeps at most 100 entries", () => {
  let log: PriceLogEntry[] = [];
  for (let i = 0; i < 105; i++) log = addPriceLogEntry(log, entry({ id: `m${i}`, at: i }));
  log = addPriceLogEntry(log, entry({ id: "e", itemId: "eggs", day: "2026-11-16" }));
  assert.equal(priceHistoryOf(log, "milk").length, 100);
  assert.equal(priceHistoryOf(log, "milk")[0].id, "m104");
  assert.equal(priceHistoryOf(log, "eggs").length, 1);
  assert.equal(removePriceLogEntry(log, "e").length, 100);
});
