import assert from "node:assert/strict";
import { test } from "node:test";
import { CATALOG } from "./catalog.ts";
import { buildPurchase, type Purchase } from "./purchases.ts";
import { type Schedule } from "./schedule.ts";
import { cleanStockCount, cleanStockCounts, flowsFor, makeUsage, stockAt, tracksStock } from "./stock.ts";

const milk = CATALOG.find((i) => i.id === "milk")!;
const daily = (qty: number, extra: Partial<Schedule> = {}): Schedule => ({
  recurrence: { kind: "weekdays", days: [0, 1, 2, 3, 4, 5, 6] },
  qty,
  ...extra,
});
const buy = (day: string, liters: number, at: number, id = `${day}-${at}`): Purchase =>
  buildPurchase(milk, { itemId: "milk", day, qty: liters, unit: "purchase", price: 140_000 }, id, at)!;
const flow = (over: { schedule?: Schedule; fixedUnits?: number; count?: { base: number; day: string; at: number }; purchases?: Purchase[] }) => ({
  usage: makeUsage({ schedule: over.schedule, fixedUnits: over.fixedUnits, perUnit: 1000 }),
  count: over.count,
  purchases: over.purchases ?? [],
});

test("use is counted from the count forward, day by day", () => {
  const f = flow({ schedule: daily(250), count: { base: 1000, day: "2026-11-14", at: 1 } });
  assert.equal(stockAt(f, "2026-11-14"), 1000);
  assert.equal(stockAt(f, "2026-11-15"), 750);
  assert.equal(stockAt(f, "2026-11-17"), 250);
});

test("stock never goes below zero", () => {
  const f = flow({ schedule: daily(250), count: { base: 1000, day: "2026-11-14", at: 1 } });
  assert.equal(stockAt(f, "2026-11-18"), 0);
  assert.equal(stockAt(f, "2026-11-25"), 0);
});

test("a skipped day gives its amount back", () => {
  const f = flow({ schedule: daily(250, { skips: ["2026-11-15"] }), count: { base: 1000, day: "2026-11-14", at: 1 } });
  assert.equal(stockAt(f, "2026-11-15"), 1000);
  assert.equal(stockAt(f, "2026-11-16"), 750);
});

test("a purchase adds to stock", () => {
  const f = flow({
    schedule: daily(250),
    count: { base: 1000, day: "2026-11-14", at: 1 },
    purchases: [buy("2026-11-16", 1, 2)],
  });
  assert.equal(stockAt(f, "2026-11-15"), 750);
  assert.equal(stockAt(f, "2026-11-16"), 1500);
  assert.equal(stockAt(f, "2026-11-17"), 1250);
});

test("on the day of the count, only later purchases are added", () => {
  const before = buy("2026-11-14", 1, 0.5, "before");
  const after = buy("2026-11-14", 1, 2, "after");
  const count = { base: 1000, day: "2026-11-14", at: 1 };
  assert.equal(stockAt(flow({ count, purchases: [before] }), "2026-11-14"), 1000);
  assert.equal(stockAt(flow({ count, purchases: [before, after] }), "2026-11-14"), 2000);
});

test("without a count, stock starts at the first purchase", () => {
  const f = flow({ schedule: daily(250), purchases: [buy("2026-11-16", 1, 2)] });
  assert.equal(stockAt(f, "2026-11-15"), 0);
  assert.equal(stockAt(f, "2026-11-16"), 750);
  assert.equal(stockAt(flow({}), "2026-11-16"), 0);
});

test("an item without use only changes by purchases and counts", () => {
  const f = flow({ count: { base: 500, day: "2026-11-14", at: 1 }, purchases: [buy("2026-11-20", 1, 2)] });
  assert.equal(stockAt(f, "2026-11-19"), 500);
  assert.equal(stockAt(f, "2026-12-30"), 1500);
});

test("a day before the count is estimated backwards", () => {
  const f = flow({ schedule: daily(250), count: { base: 500, day: "2026-11-18", at: 1 } });
  assert.equal(stockAt(f, "2026-11-16"), 1000);
  const withBuy = flow({
    schedule: daily(250),
    count: { base: 500, day: "2026-11-18", at: 1 },
    purchases: [buy("2026-11-17", 1, 0)],
  });
  assert.equal(stockAt(withBuy, "2026-11-16"), 0); // 500 − 1000 bought + 500 used, never below zero
});

test("a schedule's quantity per weekday is used", () => {
  const usage = makeUsage({ schedule: { recurrence: { kind: "weekdays", days: [0] }, qty: 100 }, perUnit: 1000 });
  assert.equal(usage("2026-11-14"), 100); // Saturday
  assert.equal(usage("2026-11-15"), 0);
});

test("a fixed monthly quantity is spread over the days of the month", () => {
  const usage = makeUsage({ fixedUnits: 3, perUnit: 1000 });
  assert.equal(usage("2026-11-14"), 100); // Aban has 30 days: 3000 ml / 30
  assert.equal(makeUsage({ perUnit: 1000 })("2026-11-14"), 0);
});

test("flowsFor leaves services out", () => {
  assert.equal(tracksStock(CATALOG.find((i) => i.id === "net-50")!), false);
  const flows = flowsFor({ items: CATALOG, schedules: {}, fixedQty: {}, counts: {}, purchases: [buy("2026-11-16", 1, 1)] });
  assert.equal(flows.length, CATALOG.filter(tracksStock).length);
  assert.equal(flows.find((x) => x.item.id === "milk")!.purchases.length, 1);
});

test("stored stock counts are sanitized", () => {
  assert.deepEqual(cleanStockCount({ base: 12.1234567, day: "2026-11-14", at: 5 }), { base: 12.123457, day: "2026-11-14", at: 5 });
  assert.equal(cleanStockCount({ base: -1, day: "2026-11-14", at: 5 }), null);
  assert.equal(cleanStockCount({ base: 1, day: "bad", at: 5 }), null);
  const clean = cleanStockCounts({ milk: { base: 3, day: "2026-11-14", at: 1 }, ghost: { base: 3, day: "2026-11-14", at: 1 }, eggs: 7 }, CATALOG);
  assert.deepEqual(Object.keys(clean), ["milk"]);
});
