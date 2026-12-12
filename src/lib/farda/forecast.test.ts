import assert from "node:assert/strict";
import { test } from "node:test";
import { monthDaysOfKey } from "./calendar.ts";
import { CATALOG, basketTotal } from "./catalog.ts";
import { forecastMonth } from "./forecast.ts";
import { buildPurchase } from "./purchases.ts";
import { flowsFor } from "./stock.ts";

const aban = monthDaysOfKey("1405-08");
const azar = monthDaysOfKey("1405-09");
const planned = { milk: 8, yogurt: 3, eggs: 2, chicken: 4, "rice-ir": 3, oil: 2, tea: 1, "net-50": 1 };
const item = (id: string) => CATALOG.find((i) => i.id === id)!;
const buy = (id: string, day: string, qty: number, price: number, discount = 0, at = 1) =>
  buildPurchase(item(id), { itemId: id, day, qty, unit: "purchase", price, discount: { kind: "amount", value: discount } }, `${id}-${day}-${at}`, at)!;
const run = (purchases: ReturnType<typeof buy>[], over = {}) => {
  const flows = flowsFor({ items: CATALOG, schedules: {}, fixedQty: planned, counts: {}, purchases });
  return forecastMonth({ items: CATALOG, planned, monthDays: aban, purchases, flows, ...over });
};

test("a month without purchases equals the plan exactly", () => {
  const f = run([]);
  assert.equal(f.paid, 0);
  assert.equal(f.discounts, 0);
  assert.equal(f.total, basketTotal(planned));
});

test("real payment replaces the planned part, discount included", () => {
  // Bought 10 L of milk for 1,400,000 with 50,000 off. The plan said 8 L.
  const f = run([buy("milk", aban[2], 10, 140_000, 50_000)]);
  assert.equal(f.paid, 1_350_000);
  assert.equal(f.discounts, 50_000);
  const rest = basketTotal({ ...planned, milk: 0 });
  assert.equal(f.remainingCost, rest);
  assert.equal(f.total, 1_350_000 + rest);
  assert.equal(f.lines.find((l) => l.id === "milk")!.remaining, 0);
});

test("buying less than planned leaves the rest in the forecast", () => {
  const f = run([buy("milk", aban[2], 3, 140_000)]);
  const milk = f.lines.find((l) => l.id === "milk")!;
  assert.equal(milk.remaining, 5);
  assert.equal(f.paid, 420_000);
  assert.equal(f.remainingCost, basketTotal({ ...planned, milk: 5 }));
});

test("buying more makes the next month need less", () => {
  const purchases = [buy("milk", aban[0], 10, 140_000)];
  const flows = flowsFor({ items: CATALOG, schedules: {}, fixedQty: planned, counts: {}, purchases });
  const next = forecastMonth({ items: CATALOG, planned, monthDays: azar, purchases, flows });
  const milk = next.lines.find((l) => l.id === "milk")!;
  assert.ok(Math.abs(milk.startStock - 2) < 1e-3, `start stock ${milk.startStock}`); // 10 L − 8 L used in Aban
  assert.ok(Math.abs(milk.remaining - 6) < 1e-3);
  assert.equal(next.paid, 0, "that purchase belongs to Aban only");
});

test("a service counts when bought, and so does an item that is hidden", () => {
  const purchases = [buy("net-50", aban[1], 1, 590_590, 90_590), buy("lamb", aban[3], 1, 1_825_000)];
  const visible = CATALOG.filter((i) => i.id !== "lamb");
  const flows = flowsFor({ items: visible, schedules: {}, fixedQty: planned, counts: {}, purchases });
  const f = forecastMonth({ items: visible, planned, monthDays: aban, purchases, flows });
  assert.equal(f.paid, 500_000 + 1_825_000);
  assert.equal(f.lines.find((l) => l.id === "net-50")!.remaining, 0);
});

test("an empty month gives zeros", () => {
  const f = forecastMonth({ items: CATALOG, planned, monthDays: [], purchases: [], flows: [] });
  assert.deepEqual(f, { paid: 0, discounts: 0, remainingCost: 0, total: 0, lines: [] });
});
