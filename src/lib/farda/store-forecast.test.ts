import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { monthKeyOf, todayKey } from "./calendar.ts";
import { monthRows } from "./history.ts";
import { usePlan } from "./store.ts";

const state = () => usePlan.getState();
const key = () => monthKeyOf(todayKey());

beforeEach(() => usePlan.getState().reset());

test("a month without purchases is recorded exactly as before", () => {
  state().recordMonth(key());
  const record = state().history[key()];
  assert.equal(typeof record.basket, "number");
  assert.equal("paid" in record, false);
  assert.equal("planned" in record, false);
  assert.equal("discounts" in record, false);
});

test("purchases turn the month's basket into the forecast and are kept in the record", () => {
  state().recordMonth(key());
  const plan = state().history[key()].basket;
  // Milk: planned 8 litres at 140,000. Buy 10 litres with 50,000 off.
  state().addPurchase({
    itemId: "milk",
    day: todayKey(),
    qty: 10,
    unit: "purchase",
    price: 140_000,
    discount: { kind: "amount", value: 50_000 },
  });
  state().recordMonth(key());
  const record = state().history[key()];
  assert.equal(record.paid, 1_350_000);
  assert.equal(record.discounts, 50_000);
  assert.equal(record.planned, plan);
  // The rest of the plan stays, milk is fully bought: forecast = plan − planned milk + what was paid.
  assert.equal(record.basket, plan - 8 * 140_000 + 1_350_000);
});

test("saving the same month twice does not change it, and the row carries the new fields", () => {
  state().addPurchase({ itemId: "milk", day: todayKey(), qty: 2, unit: "purchase", price: 140_000 });
  state().recordMonth(key());
  const first = state().history;
  state().recordMonth(key());
  assert.equal(state().history, first, "same object: nothing was rewritten");
  const [row] = monthRows(state().history, []);
  assert.equal(row.paid, 280_000);
  assert.equal(row.discounts, 0);
  assert.equal(typeof row.planned, "number");
});

test("deleting the purchase takes the month back to the plan", () => {
  state().recordMonth(key());
  const plan = state().history[key()].basket;
  const id = state().addPurchase({ itemId: "milk", day: todayKey(), qty: 10, unit: "purchase", price: 140_000 })!;
  state().recordMonth(key());
  assert.notEqual(state().history[key()].basket, plan);
  state().removePurchase(id);
  state().recordMonth(key());
  assert.equal(state().history[key()].basket, plan);
  assert.equal("paid" in state().history[key()], false);
});
