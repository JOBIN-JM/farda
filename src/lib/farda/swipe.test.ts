import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SWIPE_MIN_PX, swipeTarget } from "./swipe.ts";

describe("swipeTarget", () => {
  it("finger to the left goes to the next tab, to the right goes back", () => {
    assert.equal(swipeTarget(1, 5, -80, 5), 2);
    assert.equal(swipeTarget(1, 5, 80, -5), 0);
  });

  it("does not wrap around at either end", () => {
    assert.equal(swipeTarget(4, 5, -80, 0), null);
    assert.equal(swipeTarget(0, 5, 80, 0), null);
  });

  it("ignores short moves and taps", () => {
    assert.equal(swipeTarget(2, 5, -(SWIPE_MIN_PX - 1), 0), null);
    assert.equal(swipeTarget(2, 5, 0, 0), null);
  });

  it("ignores mostly vertical moves", () => {
    assert.equal(swipeTarget(2, 5, -60, 60), null);
    assert.equal(swipeTarget(2, 5, -60, 39), 3);
  });

  it("ignores non-finite input", () => {
    assert.equal(swipeTarget(2, 5, Number.NaN, 0), null);
  });
});
