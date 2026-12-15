import assert from "node:assert/strict";
import { test } from "node:test";
import { priceAfterPurchase } from "./purchase-price.ts";

const base = { current: 140_000, paid: 150_000, keep: false, usdPriced: false };

test("a purchase at a new price moves the item's price", () => {
  assert.equal(priceAfterPurchase(base), 150_000);
  assert.equal(priceAfterPurchase({ ...base, paid: 120_000 }), 120_000, "down as well as up");
});

test("the same price changes nothing", () => {
  assert.equal(priceAfterPurchase({ ...base, paid: 140_000 }), null);
});

test("'keep the item's price' wins", () => {
  assert.equal(priceAfterPurchase({ ...base, keep: true }), null);
});

test("an item priced in dollars keeps following the dollar rate", () => {
  assert.equal(priceAfterPurchase({ ...base, usdPriced: true }), null);
});

test("a bad price never changes the item", () => {
  assert.equal(priceAfterPurchase({ ...base, paid: 0 }), null);
  assert.equal(priceAfterPurchase({ ...base, paid: Number.NaN }), null);
});
