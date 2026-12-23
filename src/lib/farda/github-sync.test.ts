import assert from "node:assert/strict";
import { test } from "node:test";
import { decryptText } from "./backup-crypto.ts";
import type { PutResult, Remote, RemoteFile } from "./github-remote.ts";
import { runSync } from "./github-sync.ts";
import { pickSyncData, type SyncData } from "./sync-data.ts";
import { readSyncDocument } from "./sync-file.ts";
import { fingerprintOf } from "./sync-merge.ts";
import type { SyncMeta } from "./sync-meta.ts";
import { usePlan } from "./store.ts";

const PASSWORD = "pass-1234";
const FAST = 1000;

/** The shared file, in memory, with the same rules as GitHub: a write needs the version it replaces. */
function fakeCloud() {
  const state = { file: null as RemoteFile | null, version: 0, puts: 0, gets: 0, beforeNextPut: null as null | (() => void) };
  const remote: Remote = {
    async get() {
      state.gets += 1;
      return state.file ? { ...state.file } : null;
    },
    async put(text, sha): Promise<PutResult> {
      state.puts += 1;
      state.beforeNextPut?.();
      state.beforeNextPut = null;
      if ((state.file?.sha ?? null) !== sha) return { ok: false, reason: "conflict" };
      state.version += 1;
      state.file = { text, sha: `v${state.version}` };
      return { ok: true, sha: state.file.sha };
    },
  };
  return { state, remote };
}

type Device = { id: string; data: SyncData; meta: SyncMeta };

function device(id: string, data: SyncData, modifiedAt = 0): Device {
  return { id, data, meta: { deviceId: id, modifiedAt, base: null, lastSyncAt: null, undo: null } };
}

const expense = (id: string, amount: number) => ({ id, day: "2026-12-10", amount });
const empty = () => {
  usePlan.getState().reset();
  return pickSyncData(usePlan.getState());
};

/** What the app does with a result: take the data, remember it as the shared version. */
async function sync(d: Device, remote: Remote, firstMode?: "replace" | "merge", now = 1000) {
  const run = await runSync({ local: d.data, meta: d.meta, remote, password: PASSWORD, now, firstMode, iterations: FAST });
  if (run.status === "ok") {
    d.data = run.data;
    d.meta = { ...d.meta, base: structuredClone(run.data), modifiedAt: run.modifiedAt, lastSyncAt: now };
  }
  return run;
}

async function cloudData(cloud: ReturnType<typeof fakeCloud>): Promise<SyncData> {
  const opened = await decryptText(cloud.state.file!.text, PASSWORD);
  assert.equal(opened.ok, true);
  return readSyncDocument((opened as { text: string }).text)!.data;
}

test("the first device creates the file", async () => {
  const cloud = fakeCloud();
  const laptop = device("laptop", { ...empty(), expenses: [expense("a", 1000)] }, 100);
  const run = await sync(laptop, cloud.remote);
  assert.equal(run.status, "ok");
  assert.equal(run.status === "ok" && run.pushed, true);
  assert.deepEqual((await cloudData(cloud)).expenses.map((e) => e.id), ["a"]);
});

test("a new device must choose; 'replace' takes the cloud exactly, default quantities included", async () => {
  const cloud = fakeCloud();
  const base = empty();
  const laptop = device("laptop", { ...base, qty: { ...base.qty, milk: 3 }, expenses: [expense("a", 1000)] }, 100);
  await sync(laptop, cloud.remote);

  // The phone starts with defaults, and was even touched (so it would count as newer in a merge).
  const phone = device("phone", { ...empty() }, 500);
  assert.equal(phone.data.qty.milk !== 3, true);
  const asked = await sync(phone, cloud.remote);
  assert.equal(asked.status, "needs-choice");
  assert.equal(cloud.state.puts, 1, "nothing is written before the person chooses");

  const run = await sync(phone, cloud.remote, "replace");
  assert.equal(run.status === "ok" && run.changedLocal, true);
  assert.equal(run.status === "ok" && run.pushed, false);
  assert.equal(phone.data.qty.milk, 3);
  assert.deepEqual(phone.data.expenses.map((e) => e.id), ["a"]);
});

test("after that, both devices change things and everything arrives", async () => {
  const cloud = fakeCloud();
  const laptop = device("laptop", { ...empty(), expenses: [expense("a", 1000), expense("b", 2000)] }, 100);
  await sync(laptop, cloud.remote);
  const phone = device("phone", empty(), 0);
  await sync(phone, cloud.remote, "replace");

  phone.data = { ...phone.data, expenses: [expense("b", 2500), expense("c", 3000)] }; // delete a, edit b, add c
  phone.meta.modifiedAt = 200;
  laptop.data = { ...laptop.data, expenses: [...laptop.data.expenses, expense("d", 4000)] }; // add d
  laptop.meta.modifiedAt = 210;

  await sync(phone, cloud.remote, undefined, 300);
  await sync(laptop, cloud.remote, undefined, 310);
  await sync(phone, cloud.remote, undefined, 320);

  const ids = (d: Device) => d.data.expenses.map((e) => `${e.id}:${e.amount}`).sort();
  assert.deepEqual(ids(laptop), ["b:2500", "c:3000", "d:4000"]);
  assert.deepEqual(ids(phone), ids(laptop));
  assert.equal(fingerprintOf(phone.data), fingerprintOf(await cloudData(cloud)));
});

test("nothing changed: nothing is written", async () => {
  const cloud = fakeCloud();
  const laptop = device("laptop", { ...empty(), expenses: [expense("a", 1000)] }, 100);
  await sync(laptop, cloud.remote);
  const puts = cloud.state.puts;
  const run = await sync(laptop, cloud.remote);
  assert.equal(run.status === "ok" && run.pushed, false);
  assert.equal(run.status === "ok" && run.changedLocal, false);
  assert.equal(cloud.state.puts, puts);
});

test("a wrong password stops everything and writes nothing", async () => {
  const cloud = fakeCloud();
  const laptop = device("laptop", { ...empty(), expenses: [expense("a", 1000)] }, 100);
  await sync(laptop, cloud.remote);
  const puts = cloud.state.puts;
  const phone = device("phone", empty());
  const run = await runSync({ local: phone.data, meta: phone.meta, remote: cloud.remote, password: "not-the-one", now: 1, firstMode: "replace", iterations: FAST });
  assert.deepEqual(run, { status: "failed", reason: "password" });
  assert.equal(cloud.state.puts, puts);
});

test("another device writing in between is not lost: read again, merge again, write", async () => {
  const cloud = fakeCloud();
  const laptop = device("laptop", { ...empty(), expenses: [expense("a", 1000)] }, 100);
  await sync(laptop, cloud.remote);
  const phone = device("phone", empty());
  await sync(phone, cloud.remote, "replace");

  phone.data = { ...phone.data, expenses: [...phone.data.expenses, expense("p", 5)] };
  phone.meta.modifiedAt = 200;
  // While the phone is about to write, the laptop writes first.
  cloud.state.beforeNextPut = () => {
    cloud.state.file = { ...cloud.state.file!, sha: "other-device" };
  };
  const run = await sync(phone, cloud.remote, undefined, 300);
  assert.equal(run.status, "ok");
  assert.deepEqual((await cloudData(cloud)).expenses.map((e) => e.id).sort(), ["a", "p"]);
});

test("a file that keeps changing under us fails after a few tries instead of looping", async () => {
  const cloud = fakeCloud();
  const laptop = device("laptop", { ...empty(), expenses: [expense("a", 1000)] }, 100);
  await sync(laptop, cloud.remote);
  const always: Remote = {
    get: cloud.remote.get,
    put: async () => ({ ok: false, reason: "conflict" }),
  };
  laptop.data = { ...laptop.data, expenses: [expense("a", 1), expense("z", 2)] };
  const run = await runSync({ local: laptop.data, meta: laptop.meta, remote: always, password: PASSWORD, now: 2, iterations: FAST });
  assert.deepEqual(run, { status: "failed", reason: "conflict" });
});
