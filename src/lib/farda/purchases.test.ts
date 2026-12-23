import assert from "node:assert/strict";
import { test } from "node:test";
import { CATALOG } from "./catalog.ts";
import {
  addPurchase,
  buildPurchase,
  cleanPurchases,
  discountAmount,
  paidOf,
  removePurchase,
  updatePurchase,
  type PurchaseDraft,
} from "./purchases.ts";

const item = (id: string) => CATALOG.find((i) => i.id === id)!;
const draft = (over: Partial<PurchaseDraft> = {}): PurchaseDraft => ({
  itemId: "milk",
  day: "2026-11-15",
  qty: 1.5,
  unit: "purchase",
  price: 140_000,
  ...over,
});

test("a purchase in the purchase unit is stored in both units", () => {
  const p = buildPurchase(item("milk"), draft(), "a", 1)!;
  assert.equal(p.units, 1.5);
  assert.equal(p.base, 1500);
  assert.equal(paidOf(p), 210_000);
});

test("a purchase in the consumption unit converts to purchase units", () => {
  const p = buildPurchase(item("eggs"), draft({ itemId: "eggs", qty: 5, unit: "portion", price: 550_000 }), "a", 1)!;
  assert.equal(p.base, 5);
  assert.equal(p.units, 0.166667);
  assert.equal(paidOf(p), 91_667);
  const tray = buildPurchase(item("eggs"), draft({ itemId: "eggs", qty: 1, unit: "purchase", price: 550_000 }), "b", 1)!;
  assert.equal(tray.base, 30);
});

test("an amount discount lowers what is paid, not the price", () => {
  const p = buildPurchase(item("milk"), draft({ discount: { kind: "amount", value: 10_000 } }), "a", 1)!;
  assert.equal(p.price, 140_000);
  assert.equal(p.discount, 10_000);
  assert.equal(paidOf(p), 200_000);
});

test("a percent discount is rounded to whole toman", () => {
  const p = buildPurchase(item("milk"), draft({ discount: { kind: "percent", value: 10 } }), "a", 1)!;
  assert.equal(p.discount, 21_000);
  assert.equal(paidOf(p), 189_000);
  assert.equal(discountAmount(1000, { kind: "percent", value: 100 }), 1000);
});

test("invalid discounts and quantities are refused", () => {
  const bad = (over: Partial<PurchaseDraft>, it = "milk") => buildPurchase(item(it), draft({ itemId: it, ...over }), "a", 1);
  assert.equal(bad({ discount: { kind: "amount", value: 300_000 } }), null);
  assert.equal(bad({ discount: { kind: "amount", value: -1 } }), null);
  assert.equal(bad({ discount: { kind: "percent", value: 101 } }), null);
  assert.equal(bad({ qty: 0 }), null);
  assert.equal(bad({ qty: Number.NaN }), null);
  assert.equal(bad({ price: 0 }), null);
  assert.equal(bad({ day: "nope" }), null);
  // An item with no consumption unit cannot be bought "by portion".
  assert.equal(bad({ unit: "portion" }, "net-50"), null);
  assert.equal(buildPurchase(item("milk"), draft({ itemId: "eggs" }), "a", 1), null);
});

test("stored purchases are sanitized", () => {
  const good = buildPurchase(item("milk"), draft(), "a", 1)!;
  const later = { ...good, id: "b", day: "2026-11-10" };
  const list = cleanPurchases([
    good,
    good, // duplicate id
    later,
    { ...good, id: "c", discount: 999_999_999 }, // discount above the price
    { ...good, id: "d", day: "2026-13-40" },
    { ...good, id: "e", price: 1.5 },
    "junk",
    null,
  ]);
  assert.deepEqual(list.map((p) => p.id), ["b", "a"]); // time order
  assert.deepEqual(cleanPurchases("nope"), []);
});

test("add, update and remove", () => {
  const first = buildPurchase(item("milk"), draft(), "a", 5)!;
  let list = addPurchase([], first);
  list = updatePurchase(list, "a", item("milk"), draft({ qty: 2, discount: { kind: "amount", value: 1000 } }));
  assert.equal(list[0].units, 2);
  assert.equal(list[0].at, 5, "keeps its creation time");
  const same = updatePurchase(list, "a", item("milk"), draft({ qty: -1 }));
  assert.equal(same[0].units, 2, "an invalid edit changes nothing");
  assert.equal(updatePurchase(list, "zzz", item("milk"), draft()).length, 1);
  assert.deepEqual(removePurchase(list, "a"), []);
});
