import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { addDays, todayKey } from "./calendar.ts";
import { usePlan } from "./store.ts";
import { flowsFor, stockAt } from "./stock.ts";
import { resolveItems } from "./items.ts";

const state = () => usePlan.getState();
const flowOf = (id: string) => {
  const s = state();
  const items = resolveItems(s.customItems, s.itemEdits);
  return flowsFor({ items, schedules: s.schedules, fixedQty: s.qty, counts: s.stockCounts, purchases: s.purchases }).find(
    (f) => f.item.id === id,
  )!;
};

beforeEach(() => usePlan.getState().reset());

test("setStock saves a count dated today", () => {
  state().setStock("eggs", 12);
  assert.equal(state().stockCounts.eggs.base, 12);
  assert.equal(state().stockCounts.eggs.day, todayKey());
  state().setStock("eggs", 0);
  assert.equal(state().stockCounts.eggs.base, 0);
});

test("setStock refuses services, unknown items and bad numbers", () => {
  state().setStock("net-50", 1);
  state().setStock("ghost", 1);
  state().setStock("eggs", -3);
  state().setStock("eggs", Number.NaN);
  assert.deepEqual(state().stockCounts, {});
});

test("stock follows the schedule from the count, and a skipped day gives it back", () => {
  const today = todayKey();
  state().setSchedule("milk", { recurrence: { kind: "weekdays", days: [0, 1, 2, 3, 4, 5, 6] }, qty: 250 });
  state().setStock("milk", 1000);
  const tomorrow = addDays(today, 1);
  assert.equal(stockAt(flowOf("milk"), today), 1000);
  assert.equal(stockAt(flowOf("milk"), tomorrow), 750);
  const schedule = state().schedules.milk;
  state().setSchedule("milk", { ...schedule, skips: [tomorrow] });
  assert.equal(stockAt(flowOf("milk"), tomorrow), 1000);
});

test("a purchase made after the count adds to it", () => {
  state().setStock("eggs", 10);
  state().addPurchase({ itemId: "eggs", day: todayKey(), qty: 1, unit: "purchase", price: 550_000 });
  assert.equal(stockAt(flowOf("eggs"), todayKey()), 40);
});

test("removing a custom item drops its count; reset clears counts", () => {
  const id = state().addCustomItem({ name: "عسل", category: "staple", unit: "شیشه", price: 300_000 })!;
  state().setStock(id, 2);
  assert.equal(state().stockCounts[id].base, 2);
  state().removeCustomItem(id);
  assert.equal(id in state().stockCounts, false);
  state().setStock("eggs", 5);
  state().reset();
  assert.deepEqual(state().stockCounts, {});
});
