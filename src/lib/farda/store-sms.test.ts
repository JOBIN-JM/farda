import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { usePlan } from "./store.ts";

const state = () => usePlan.getState();

beforeEach(() => usePlan.getState().reset());

test("handled messages are remembered by key, once each", () => {
  state().markSmsSeen(["2026-12-11|18:25|1380000|rial", "2026-12-12|18:24|2040000|rial"]);
  state().markSmsSeen(["2026-12-11|18:25|1380000|rial"]);
  assert.deepEqual(state().smsSeen, ["2026-12-11|18:25|1380000|rial", "2026-12-12|18:24|2040000|rial"]);
});

test("only the newest 300 are kept, and nothing is added for an empty list", () => {
  state().markSmsSeen(Array.from({ length: 320 }, (_, i) => `k${i}`));
  assert.equal(state().smsSeen.length, 300);
  assert.equal(state().smsSeen[299], "k319");
  const before = state().smsSeen;
  state().markSmsSeen([]);
  assert.equal(state().smsSeen, before);
});

test("reset forgets them", () => {
  state().markSmsSeen(["a"]);
  state().reset();
  assert.deepEqual(state().smsSeen, []);
});
