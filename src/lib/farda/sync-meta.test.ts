import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanSyncMeta } from "./sync-meta.ts";
import { fingerprintOf, mergeSyncData } from "./sync-merge.ts";
import { pickSyncData } from "./sync-data.ts";
import { usePlan } from "./store.ts";

test("missing or damaged meta starts fresh with a new device id", () => {
  for (const raw of [null, undefined, "x", 5, [], {}]) {
    const meta = cleanSyncMeta(raw, () => "new-id");
    assert.deepEqual(meta, {
      deviceId: "new-id",
      modifiedAt: 0,
      base: null,
      lastSyncAt: null,
      undo: null,
      tombstones: {},
      pendingSync: null,
    });
  }
});

test("good meta is kept, bad parts are dropped", () => {
  const base = { budget: 1 };
  const meta = cleanSyncMeta({ deviceId: "d1", modifiedAt: 50, lastSyncAt: 60, base, undo: "junk" }, () => "x");
  assert.equal(meta.deviceId, "d1");
  assert.equal(meta.modifiedAt, 50);
  assert.equal(meta.lastSyncAt, 60);
  assert.deepEqual(meta.base, base);
  assert.equal(meta.undo, null);
  assert.equal(cleanSyncMeta({ deviceId: "a".repeat(70), modifiedAt: -3, lastSyncAt: Number.NaN }, () => "x").deviceId, "x");
  assert.equal(cleanSyncMeta({ modifiedAt: -3 }, () => "x").modifiedAt, 0);
});

test("the fingerprint changes with the user's changes and not with the month history", () => {
  usePlan.getState().reset();
  const before = fingerprintOf(pickSyncData(usePlan.getState()));
  usePlan.getState().recordMonth("1405-09");
  assert.equal(fingerprintOf(pickSyncData(usePlan.getState())), before, "the history is worked out by the app");
  usePlan.getState().setBudget(44_000_000);
  assert.notEqual(fingerprintOf(pickSyncData(usePlan.getState())), before);
});

test("a synced copy of an unchanged plan merges to itself", () => {
  usePlan.getState().reset();
  const data = pickSyncData(usePlan.getState());
  const merged = mergeSyncData(data, data, structuredClone(data), true);
  assert.equal(fingerprintOf(merged), fingerprintOf(data));
});
