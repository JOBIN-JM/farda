import assert from "node:assert/strict";
import { test } from "node:test";
import { MONEY_UNITS, moneyHint, parseMoney } from "./money-input.ts";

test("the units on offer are toman, thousand, million and dollars (no rial)", () => {
  assert.deepEqual(MONEY_UNITS.map((u) => u.id), ["toman", "thousand", "million", "usd"]);
});

test("amounts are read in the chosen unit", () => {
  assert.equal(parseMoney("30000", "toman"), 30_000);
  assert.equal(parseMoney("30", "thousand"), 30_000);
  assert.equal(parseMoney("2", "million"), 2_000_000);
});

test("a small bare number in toman still gets the thousands hint", () => {
  assert.equal(moneyHint("900", "toman", 900)?.switchTo, "thousand");
});
