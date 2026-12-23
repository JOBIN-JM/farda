import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { monthKeyOf, todayKey } from "./calendar.ts";
import { usePlan } from "./store.ts";

const state = () => usePlan.getState();
const key = () => monthKeyOf(todayKey());

beforeEach(() => usePlan.getState().reset());

test("a one-off use is saved and can be removed", () => {
  const id = state().addOneOff({ itemId: "cheese", day: todayKey(), qty: 200 });
  assert.ok(id);
  assert.equal(state().oneOffs.length, 1);
  state().removeOneOff(id!);
  assert.deepEqual(state().oneOffs, []);
});

test("bad input is refused", () => {
  assert.equal(state().addOneOff({ itemId: "cheese", day: todayKey(), qty: 0 }), null);
  assert.equal(state().addOneOff({ itemId: "ghost", day: todayKey(), qty: 5 }), null);
  assert.equal(state().addOneOff({ itemId: "net-50", day: todayKey(), qty: 1 }), null);
  assert.deepEqual(state().oneOffs, []);
});

test("a one-off use adds to the month's basket, once, and taking it away restores the plan", () => {
  state().recordMonth(key());
  const plan = state().history[key()].basket;
  // Lamb is not in the plan: 500 g of a 1 kg unit at 1,825,000 toman.
  const id = state().addOneOff({ itemId: "lamb", day: todayKey(), qty: 500 })!;
  state().recordMonth(key());
  assert.equal(state().history[key()].basket, plan + 912_500);
  state().removeOneOff(id);
  state().recordMonth(key());
  assert.equal(state().history[key()].basket, plan);
});

test("removing a custom item drops its one-off uses; reset clears them all", () => {
  const custom = state().addCustomItem({
    name: "عسل",
    category: "staple",
    unit: "شیشه",
    price: 300_000,
    portion: { label: "گرم", perUnit: 500 },
  })!;
  state().addOneOff({ itemId: custom, day: todayKey(), qty: 50 });
  state().addOneOff({ itemId: "cheese", day: todayKey(), qty: 100 });
  state().removeCustomItem(custom);
  assert.deepEqual(state().oneOffs.map((u) => u.itemId), ["cheese"]);
  state().reset();
  assert.deepEqual(state().oneOffs, []);
});
