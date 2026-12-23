import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { moneyHint, parseMoney, typedNumber } from "./money-input.ts";

describe("price typed with a unit", () => {
  it("multiplies a plain number by the chosen unit", () => {
    assert.equal(parseMoney("900", "thousand"), 900_000);
    assert.equal(parseMoney("۹۰۰", "thousand"), 900_000);
    assert.equal(parseMoney("35", "thousand"), 35_000);
    assert.equal(parseMoney("1.5", "million"), 1_500_000);
    assert.equal(parseMoney("۱٫۵", "million"), 1_500_000);
    assert.equal(parseMoney("1", "million"), 1_000_000);
    assert.equal(parseMoney("0.5", "thousand"), 500);
    assert.equal(parseMoney("950", "toman"), 950);
    assert.equal(parseMoney("35,000", "toman"), 35_000);
  });

  it("lets a typed word win over the chosen unit", () => {
    assert.equal(parseMoney("۹۰۰ هزار", "thousand"), 900_000);
    assert.equal(parseMoney("۹۰۰ هزار", "toman"), 900_000);
    assert.equal(parseMoney("۲ میلیون", "million"), 2_000_000);
  });

  it("returns 0 for nothing usable", () => {
    for (const unit of ["toman", "thousand", "million"] as const) {
      assert.equal(parseMoney("", unit), 0);
      assert.equal(parseMoney("abc", unit), 0);
    }
    assert.equal(typedNumber("۱۲٫۵ دلار"), 12.5);
    assert.equal(typedNumber("x"), 0);
  });

  it("suggests the likelier unit but never decides by itself", () => {
    assert.equal(moneyHint("900", "toman", 900)?.switchTo, "thousand");
    assert.equal(moneyHint("35000", "toman", 35_000), null);
    assert.equal(moneyHint("900", "thousand", 900_000), null);
    assert.equal(moneyHint("35000", "thousand", 35_000_000)?.switchTo, "toman");
    assert.equal(moneyHint("1500", "million", 1_500_000_000)?.switchTo, "toman");
    assert.equal(moneyHint("۹۰۰ هزار", "toman", 900_000), null);
    assert.equal(moneyHint("5", "usd", 0), null);
    assert.equal(moneyHint("", "toman", 0), null);
  });
});
