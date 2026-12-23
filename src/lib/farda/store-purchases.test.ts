import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { usePlan } from "./store.ts";
import type { PurchaseDraft } from "./purchases.ts";

const draft = (over: Partial<PurchaseDraft> = {}): PurchaseDraft => ({
  itemId: "milk",
  day: "2026-11-15",
  qty: 2,
  unit: "purchase",
  price: 140_000,
  ...over,
});
const state = () => usePlan.getState();

beforeEach(() => usePlan.getState().reset());

test("a purchase at the same price is logged and changes no price", () => {
  const id = state().addPurchase(draft());
  assert.ok(id);
  assert.equal(state().purchases.length, 1);
  assert.deepEqual(state().priceOverrides, {});
  assert.equal(state().priceLog.length, 0);
});

test("a purchase at a new price moves the item's price and writes the price history", () => {
  state().addPurchase(draft({ price: 150_000, note: "فروشگاه X" }));
  assert.equal(state().priceOverrides.milk, 150_000);
  assert.equal(state().priceLog.length, 1);
  assert.equal(state().priceLog[0].price, 150_000);
  assert.equal(state().priceLog[0].note, "فروشگاه X");
});

test("keepItemPrice leaves the price alone", () => {
  state().addPurchase(draft({ price: 150_000 }), { keepItemPrice: true });
  assert.equal(state().purchases[0].price, 150_000);
  assert.deepEqual(state().priceOverrides, {});
});

test("a discount never changes the price", () => {
  state().addPurchase(draft({ discount: { kind: "percent", value: 20 } }));
  assert.deepEqual(state().priceOverrides, {});
  assert.equal(state().purchases[0].discount, 56_000);
});

test("an item priced in dollars keeps its dollar price", () => {
  state().setUsdRate(100_000);
  state().setUsdPrice("milk", 1.5); // 150,000 toman
  state().addPurchase(draft({ price: 160_000 }));
  assert.equal(state().usdPrices.milk, 1.5);
  assert.equal(state().purchases[0].price, 160_000);
});

test("invalid purchases are refused and change nothing", () => {
  assert.equal(state().addPurchase(draft({ qty: 0 })), null);
  assert.equal(state().addPurchase(draft({ itemId: "ghost" })), null);
  assert.equal(state().addPurchase(draft({ discount: { kind: "amount", value: 999_999_999 } })), null);
  assert.equal(state().purchases.length, 0);
});

test("editing a purchase never touches the item's price; deleting does not undo a price change", () => {
  const id = state().addPurchase(draft({ price: 150_000 }))!;
  assert.equal(state().updatePurchase(id, draft({ qty: 3, price: 170_000 })), true);
  assert.equal(state().purchases[0].units, 3);
  assert.equal(state().priceOverrides.milk, 150_000);
  assert.equal(state().updatePurchase(id, draft({ qty: -1 })), false);
  assert.equal(state().updatePurchase("nope", draft()), false);
  state().removePurchase(id);
  assert.equal(state().purchases.length, 0);
  assert.equal(state().priceOverrides.milk, 150_000);
});

test("recordPrice sets the price and keeps a history with a note", () => {
  state().recordPrice("eggs", { price: 600_000, note: "بازار" });
  state().recordPrice("eggs", { price: 580_000 });
  assert.equal(state().priceOverrides.eggs, 580_000);
  assert.equal(state().priceLog.length, 2);
  state().recordPrice("eggs", { price: 0 });
  state().recordPrice("ghost", { price: 5 });
  assert.equal(state().priceLog.length, 2);
});

test("recordPrice in dollars logs the toman value at the current rate", () => {
  state().setUsdRate(100_000);
  state().recordPrice("tea", { usd: 4 });
  assert.equal(state().usdPrices.tea, 4);
  assert.equal(state().priceLog[0].price, 400_000);
  assert.equal(state().priceLog[0].usd, 4);
});

test("reset clears purchases and price history", () => {
  state().addPurchase(draft({ price: 150_000 }));
  state().reset();
  assert.equal(state().purchases.length, 0);
  assert.equal(state().priceLog.length, 0);
});
