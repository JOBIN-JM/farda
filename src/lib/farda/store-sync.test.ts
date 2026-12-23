import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { pickSyncData } from "./sync-data.ts";
import { mergeSyncData } from "./sync-merge.ts";
import { usePlan } from "./store.ts";

const state = () => usePlan.getState();

beforeEach(() => usePlan.getState().reset());

test("applying a copy of your own data changes nothing", () => {
  state().addExpense({ day: "2026-12-10", amount: 5000, note: "x" });
  state().addPurchase({ itemId: "milk", day: "2026-12-10", qty: 2, unit: "purchase", price: 140_000 });
  const before = pickSyncData(state());
  state().applySyncData(structuredClone(before));
  assert.deepEqual(pickSyncData(state()), before);
});

test("data from another device arrives and is merged with this one", () => {
  state().addExpense({ day: "2026-12-10", amount: 5000 });
  const mine = pickSyncData(state());
  const theirs = structuredClone(mine);
  theirs.expenses.push({ id: "from-phone", day: "2026-12-11", amount: 7000 });
  theirs.budget = 41_000_000;
  state().applySyncData(mergeSyncData(mine, mine, theirs, false));
  assert.equal(state().expenses.length, 2);
  assert.equal(state().budget, 41_000_000);
});

test("the price feed and the reminder settings are never replaced from outside", () => {
  state().applyFeed({ asOf: "2026-12-01", prices: { milk: 150_000 }, usd: 180_000 });
  state().setReminder({ enabled: false, time: "08:30" });
  const feed = state().feed;
  const reminder = state().reminder;
  const data = { ...pickSyncData(state()), feed: { asOf: "2030-01-01", prices: { milk: 1 } }, reminder: { enabled: true, time: "03:00" } };
  state().applySyncData(data as never);
  assert.deepEqual(state().feed, feed);
  assert.deepEqual(state().reminder, reminder);
});

test("hostile data is cleaned instead of breaking the app", () => {
  const evil = {
    budget: Number.NaN,
    householdInflation: -5,
    qty: JSON.parse('{"__proto__":{"x":1},"milk":"lots","eggs":-4,"rice-ir":3}'),
    goals: "not a list",
    expenses: [{ id: "x", day: "bad", amount: -5 }, { id: "ok", day: "2026-12-10", amount: 900 }],
    purchases: [{ id: "p", itemId: "milk", day: "2026-12-10", base: 1, units: 1, price: 1.5, discount: 0, at: 1 }],
    schedules: { milk: "junk" },
    hiddenItems: [1, "lamb", "ghost"],
  };
  const before = { budget: state().budget, inflation: state().householdInflation, goals: state().goals };
  state().applySyncData(evil as never);
  assert.equal(state().budget, before.budget, "a bad budget is ignored");
  assert.equal(state().householdInflation, before.inflation);
  assert.deepEqual(state().goals, before.goals);
  assert.deepEqual(state().qty, { "rice-ir": 3 });
  assert.deepEqual(state().expenses.map((e) => e.id), ["ok"]);
  assert.deepEqual(state().purchases, []);
  assert.deepEqual(state().schedules, {});
  assert.deepEqual(state().hiddenItems, ["lamb"]);
  assert.equal(({} as Record<string, unknown>).x, undefined);
});

test("a missing or non-object payload does not break anything", () => {
  const before = pickSyncData(state());
  state().applySyncData(null as never);
  state().applySyncData([] as never);
  assert.equal(state().budget, before.budget);
});
