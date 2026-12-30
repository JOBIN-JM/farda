import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeSyncData, stable, summarizeChanges } from "./sync-merge.ts";
import { pickSyncData, type SyncData } from "./sync-data.ts";
import { usePlan } from "./store.ts";

/** A small realistic starting point: the app's own defaults. */
const start = (): SyncData => {
  usePlan.getState().reset();
  return pickSyncData(usePlan.getState());
};
const expense = (id: string, amount: number, day = "2026-12-10") => ({ id, day, amount });
const purchase = (id: string, itemId = "milk") => ({ id, day: "2026-12-10", itemId, base: 1000, units: 1, price: 140_000, discount: 0, at: 1 });

test("things added on different devices all stay", () => {
  const base = start();
  const local = { ...base, expenses: [expense("a", 1000)] };
  const remote = { ...base, expenses: [expense("b", 2000)], purchases: [purchase("p1")] };
  const merged = mergeSyncData(base, local, remote, true);
  assert.deepEqual(merged.expenses.map((e) => e.id).sort(), ["a", "b"]);
  assert.equal(merged.purchases.length, 1);
});

test("a deletion on one device reaches the other when the other did not touch it", () => {
  const base = { ...start(), expenses: [expense("a", 1000), expense("b", 2000)] };
  const local = { ...base, expenses: [expense("b", 2000)] }; // deleted "a" here
  const remote = { ...base }; // unchanged
  assert.deepEqual(mergeSyncData(base, local, remote, true).expenses.map((e) => e.id), ["b"]);
  // and the other way round
  assert.deepEqual(mergeSyncData(base, remote, local, true).expenses.map((e) => e.id), ["b"]);
});

test("a deletion on one side and an edit on the other: the edit stays", () => {
  const base = { ...start(), expenses: [expense("a", 1000)] };
  const deleted = { ...base, expenses: [] };
  const edited = { ...base, expenses: [expense("a", 5000)] };
  assert.deepEqual(mergeSyncData(base, deleted, edited, true).expenses, [expense("a", 5000)]);
  assert.deepEqual(mergeSyncData(base, edited, deleted, false).expenses, [expense("a", 5000)]);
});

test("the same thing changed on both: the device changed later wins, in both directions", () => {
  const base = { ...start(), budget: 30_000_000, expenses: [expense("a", 1000)] };
  const local = { ...base, budget: 40_000_000, expenses: [expense("a", 2000)] };
  const remote = { ...base, budget: 50_000_000, expenses: [expense("a", 3000)] };
  const localWins = mergeSyncData(base, local, remote, true);
  assert.equal(localWins.budget, 40_000_000);
  assert.equal(localWins.expenses[0].amount, 2000);
  const remoteWins = mergeSyncData(base, local, remote, false);
  assert.equal(remoteWins.budget, 50_000_000);
  assert.equal(remoteWins.expenses[0].amount, 3000);
});

test("a value only one side changed is taken, whichever side that is", () => {
  const base = { ...start(), budget: 30_000_000, householdInflation: 71.4 };
  const local = { ...base, budget: 35_000_000 };
  const remote = { ...base, householdInflation: 80 };
  const merged = mergeSyncData(base, local, remote, false);
  assert.equal(merged.budget, 35_000_000, "kept even though this device is the older one");
  assert.equal(merged.householdInflation, 80);
});

test("per-item records merge key by key", () => {
  const base = start();
  const local = { ...base, qty: { ...base.qty, milk: 12 }, priceOverrides: { eggs: 600_000 } };
  const remote = { ...base, qty: { ...base.qty, rice: 5 }, priceOverrides: { tea: 800_000 } };
  const merged = mergeSyncData(base, local, remote, true);
  assert.equal(merged.qty.milk, 12);
  assert.equal(merged.qty["rice-ir"], base.qty["rice-ir"]);
  assert.deepEqual(merged.priceOverrides, { eggs: 600_000, tea: 800_000 });
});

test("sets: additions stay and removals travel", () => {
  const base = { ...start(), hiddenItems: ["lamb", "beef"], reviewedDays: ["2026-12-01"] };
  const local = { ...base, hiddenItems: ["lamb", "beef", "tea"], reviewedDays: ["2026-12-01", "2026-12-02"] };
  const remote = { ...base, hiddenItems: ["beef"], reviewedDays: ["2026-12-01", "2026-12-03"] };
  const merged = mergeSyncData(base, local, remote, true);
  assert.deepEqual([...merged.hiddenItems].sort(), ["beef", "tea"], "lamb was un-hidden on the other device, tea hidden here");
  assert.deepEqual([...merged.reviewedDays].sort(), ["2026-12-01", "2026-12-02", "2026-12-03"]);
});

test("with no shared base, everything on only one side is kept and clashes go to the newer device", () => {
  const defaults = start();
  const fresh = { ...defaults }; // a new phone: defaults, never changed
  const used = { ...defaults, budget: 45_000_000, expenses: [expense("a", 1000)], purchases: [purchase("p1")] };
  const merged = mergeSyncData(null, fresh, used, false);
  assert.equal(merged.budget, 45_000_000);
  assert.equal(merged.expenses.length, 1);
  assert.equal(merged.purchases.length, 1);
});

test("the first day the app was used is the earlier one", () => {
  const base = start();
  const merged = mergeSyncData(base, { ...base, trackingSince: "2026-12-05" }, { ...base, trackingSince: "2026-11-20" }, true);
  assert.equal(merged.trackingSince, "2026-11-20");
  assert.equal(mergeSyncData(base, { ...base, trackingSince: null }, { ...base, trackingSince: null }, true).trackingSince, null);
});

test("merging is stable: the same inputs give the same result, and merging with yourself changes nothing", () => {
  const base = { ...start(), expenses: [expense("a", 1000)], purchases: [purchase("p1")] };
  const local = { ...base, expenses: [expense("a", 1000), expense("b", 2000)] };
  const remote = { ...base, purchases: [purchase("p1"), purchase("p2")] };
  const once = mergeSyncData(base, local, remote, true);
  assert.equal(stable(once), stable(mergeSyncData(base, local, remote, true)));
  assert.equal(stable(mergeSyncData(once, once, once, true)), stable(once));
  assert.equal(stable(mergeSyncData(base, local, local, true)), stable(local));
});

test("damaged data from the other device cannot break the merge or pollute objects", () => {
  const base = start();
  const evil = JSON.parse('{"qty":{"__proto__":{"polluted":1},"milk":3},"expenses":"nope","hiddenItems":[1,"lamb"],"goals":[null,{"id":"g"}]}');
  const merged = mergeSyncData(base, base, { ...base, ...evil }, false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.equal(merged.qty.milk, 3);
  assert.equal(Object.prototype.hasOwnProperty.call(merged.qty, "__proto__"), false);
  assert.deepEqual(merged.expenses, []);
  assert.deepEqual(merged.hiddenItems.includes("lamb"), true);
});

test("a summary lists what a merge changes, part by part", () => {
  const before = { ...start(), expenses: [expense("a", 1000)] };
  const after = { ...before, expenses: [expense("a", 2000), expense("b", 3000)], budget: 40_000_000, purchases: [purchase("p1")] };
  const lines = summarizeChanges(before, after);
  const byField = Object.fromEntries(lines.map((line) => [line.field, line]));
  assert.deepEqual([byField.expenses.added, byField.expenses.changed, byField.expenses.removed], [1, 1, 0]);
  assert.equal(byField.purchases.added, 1);
  assert.equal(byField.budget.changed, 1);
  assert.equal(byField.expenses.label, "خرج‌ها");
  assert.deepEqual(summarizeChanges(before, before), []);
});

test("a fresh device that counts as newer puts its own default quantities over the file; replacing does not", () => {
  const defaults = { milk: 8, yogurt: 3 };
  const fresh = { ...start(), qty: { ...defaults } } as SyncData;
  const file = { ...start(), qty: { milk: 3, yogurt: 0 } } as SyncData;
  // merging with no shared base: the newer side wins every clash, so a touched fresh device beats the file
  assert.equal(mergeSyncData(null, fresh, file, true).qty.milk, 8);
  // the app offers "replace" for a device that never synced: the file is used as it is
  const lines = summarizeChanges(fresh, file);
  assert.equal(lines.find((line) => line.field === "qty")?.changed, 2);
});

test("family members added on different devices are both kept", () => {
  const base = start();
  const local = { ...base, familyMembers: [{ id: "local", name: "نفر محلی", schedules: {} }] };
  const remote = { ...base, familyMembers: [{ id: "remote", name: "نفر دور", schedules: {} }] };
  const merged = mergeSyncData(base, local, remote, true);
  assert.deepEqual(merged.familyMembers.map((member) => member.id).sort(), ["local", "remote"]);
});
