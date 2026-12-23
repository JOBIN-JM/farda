import assert from "node:assert/strict";
import { test } from "node:test";
import { CATALOG } from "./catalog.ts";
import { buildPurchase } from "./purchases.ts";
import { boughtDraft, convertQty, stockRows, toStockBase } from "./stock-view.ts";
import { flowsFor, stockAt } from "./stock.ts";
import { suggestRange } from "./weekly.ts";

const item = (id: string) => CATALOG.find((i) => i.id === id)!;

test("only items that matter are listed, with stock in both units", () => {
  const flows = flowsFor({
    items: CATALOG,
    schedules: {},
    fixedQty: {},
    counts: { eggs: { base: 15, day: "2026-11-18", at: 1 }, lamb: { base: 0, day: "2026-11-18", at: 1 } },
    purchases: [],
  });
  const rows = stockRows(flows, { milk: 8 }, "2026-11-18");
  const ids = rows.map((r) => r.item.id);
  assert.deepEqual(ids.sort(), ["eggs", "lamb", "milk"]);
  const eggs = rows.find((r) => r.item.id === "eggs")!;
  assert.equal(eggs.base, 15);
  assert.equal(eggs.units, 0.5);
  assert.equal(eggs.counted, true);
  assert.equal(rows.find((r) => r.item.id === "milk")!.counted, false);
});

test("a typed amount becomes stock units in either unit", () => {
  assert.equal(toStockBase(item("eggs"), 1.5, "purchase"), 45);
  assert.equal(toStockBase(item("eggs"), 12, "portion"), 12);
  assert.equal(toStockBase(item("eggs"), 0, "purchase"), 0);
  assert.equal(toStockBase(item("eggs"), -1, "purchase"), null);
  assert.equal(toStockBase(item("eggs"), Number.NaN, "purchase"), null);
  assert.equal(toStockBase({}, 3, "portion"), null);
  assert.equal(toStockBase({}, 3, "purchase"), 3);
});

test("the 'I bought it' draft is a valid purchase of the suggested amount", () => {
  const flows = flowsFor({
    items: CATALOG,
    schedules: { eggs: { recurrence: { kind: "weekdays", days: [0, 1, 2, 3, 4, 5, 6] }, qty: 2 } },
    fixedQty: {},
    counts: { eggs: { base: 10, day: "2026-11-20", at: 1 } },
    purchases: [],
  });
  const [line] = suggestRange(flows, "2026-11-21", "2026-11-27");
  assert.equal(line.id, "eggs");
  const draft = boughtDraft(line, 550_000, "2026-11-20");
  const purchase = buildPurchase(item("eggs"), draft, "x", 5)!;
  assert.equal(purchase.units, line.buyUnits);
  assert.equal(purchase.base, 30);
  // After buying, nothing is missing any more.
  const after = flowsFor({
    items: CATALOG,
    schedules: { eggs: { recurrence: { kind: "weekdays", days: [0, 1, 2, 3, 4, 5, 6] }, qty: 2 } },
    fixedQty: {},
    counts: { eggs: { base: 10, day: "2026-11-20", at: 1 } },
    purchases: [purchase],
  });
  assert.deepEqual(suggestRange(after, "2026-11-21", "2026-11-27"), []);
});

test("a typed amount keeps its meaning when the unit is switched", () => {
  assert.equal(convertQty(item("eggs"), 12, "portion", "purchase"), 0.4);
  assert.equal(convertQty(item("eggs"), 0.5, "purchase", "portion"), 15);
  assert.equal(convertQty(item("eggs"), 7, "purchase", "purchase"), 7);
  assert.equal(convertQty({}, 7, "purchase", "portion"), 7, "no consumption unit: nothing to convert");
});

test("a purchase logged at the same instant as the count still counts", () => {
  const eggs = item("eggs");
  const p = buildPurchase(eggs, { itemId: "eggs", day: "2026-11-14", qty: 1, unit: "purchase", price: 550_000 }, "p", 1000)!;
  const flow = { usage: () => 0, count: { base: 10, day: "2026-11-14", at: 1000 }, purchases: [p] };
  assert.equal(stockAt(flow, "2026-11-14"), 40);
  assert.equal(stockAt(flow, "2026-11-12"), 10, "estimate before the count takes the purchase away again");
  const earlier = { ...flow, purchases: [{ ...p, at: 999 }] };
  assert.equal(stockAt(earlier, "2026-11-14"), 10, "logged before the count: already inside the counted number");
});
