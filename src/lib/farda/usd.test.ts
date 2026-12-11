import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CATALOG } from "./catalog.ts";
import {
  MAX_USD_PRICE,
  cleanUsdAmount,
  cleanUsdPrices,
  cleanUsdRate,
  effectiveOverrides,
  effectiveRate,
  usdToToman,
} from "./usd.ts";

describe("dollar prices", () => {
  it("cleans amounts to two decimals and refuses nonsense", () => {
    assert.equal(cleanUsdAmount(4.999), 5);
    assert.equal(cleanUsdAmount(0.004), null);
    assert.equal(cleanUsdAmount(-1), null);
    assert.equal(cleanUsdAmount(MAX_USD_PRICE + 1), null);
    assert.equal(cleanUsdAmount("5"), null);
    assert.equal(cleanUsdAmount(Number.NaN), null);
  });

  it("cleans the rate to a whole positive number", () => {
    assert.equal(cleanUsdRate(180_000.4), 180_000);
    assert.equal(cleanUsdRate(0), null);
    assert.equal(cleanUsdRate(-5), null);
    assert.equal(cleanUsdRate(Number.POSITIVE_INFINITY), null);
    assert.equal(cleanUsdRate(null), null);
  });

  it("keeps only known items with valid amounts", () => {
    assert.deepEqual(cleanUsdPrices({ milk: 2.5, nope: 3, tea: -1, oil: "x" }, CATALOG), { milk: 2.5 });
    assert.deepEqual(cleanUsdPrices(null, CATALOG), {});
  });

  it("prefers the user's rate, then the feed's, else none", () => {
    assert.deepEqual(effectiveRate(190_000, 180_000), { rate: 190_000, source: "manual" });
    assert.deepEqual(effectiveRate(null, 180_000), { rate: 180_000, source: "feed" });
    assert.equal(effectiveRate(null, undefined), null);
    assert.equal(effectiveRate(null, 0), null);
  });

  it("turns dollars into toman at the rate", () => {
    assert.equal(usdToToman(2.5, 180_000), 450_000);
    assert.equal(usdToToman(0.000001, 1), 1);
  });

  it("converts dollar items on top of toman edits, and does nothing without a rate", () => {
    const edits = { milk: 150_000, tea: 700_000 };
    assert.deepEqual(effectiveOverrides(edits, { tea: 4 }, 180_000), { milk: 150_000, tea: 720_000 });
    assert.equal(effectiveOverrides(edits, { tea: 4 }, null), edits);
    assert.equal(effectiveOverrides(edits, {}, 180_000), edits);
  });
});
