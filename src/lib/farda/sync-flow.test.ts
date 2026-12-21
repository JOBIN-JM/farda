import assert from "node:assert/strict";
import { test } from "node:test";
import { decryptText, encryptText } from "./backup-crypto.ts";
import { pickSyncData, type SyncData } from "./sync-data.ts";
import { makeSyncDocument, readSyncDocument } from "./sync-file.ts";
import { mergeSyncData } from "./sync-merge.ts";
import { usePlan } from "./store.ts";

/** One device: its own copy of the plan, and what it last shared (the base). */
type Device = { id: string; data: SyncData; base: SyncData | null; modifiedAt: number };

const expense = (id: string, amount: number) => ({ id, day: "2026-12-10", amount });

async function exportFile(device: Device, password: string): Promise<string> {
  const doc = makeSyncDocument({ data: device.data, modifiedAt: device.modifiedAt, deviceId: device.id });
  device.base = structuredClone(device.data); // what was just sealed is now the shared version
  return encryptText(JSON.stringify(doc), password, 1000);
}

async function importFile(device: Device, file: string, password: string): Promise<void> {
  const opened = await decryptText(file, password);
  assert.equal(opened.ok, true);
  const doc = readSyncDocument((opened as { text: string }).text)!;
  device.data = mergeSyncData(device.base, device.data, doc.data, device.modifiedAt > doc.modifiedAt);
  device.base = structuredClone(doc.data);
}

test("two devices pass an encrypted file back and forth: additions, edits and deletions all arrive", async () => {
  usePlan.getState().reset();
  const empty = pickSyncData(usePlan.getState());
  const laptop: Device = { id: "laptop", data: { ...empty, expenses: [expense("a", 1000), expense("b", 2000)] }, base: null, modifiedAt: 100 };
  const phone: Device = { id: "phone", data: structuredClone(empty), base: null, modifiedAt: 0 };

  // 1. The laptop sends its data; the new phone takes it.
  await importFile(phone, await exportFile(laptop, "pass-1234"), "pass-1234");
  assert.deepEqual(phone.data.expenses.map((e) => e.id), ["a", "b"]);

  // 2. On the phone: "a" is deleted, "b" is edited, "c" is added. On the laptop meanwhile: "d" is added.
  phone.data = { ...phone.data, expenses: [expense("b", 2500), expense("c", 3000)] };
  phone.modifiedAt = 200;
  laptop.data = { ...laptop.data, expenses: [...laptop.data.expenses, expense("d", 4000)] };
  laptop.modifiedAt = 150;

  // 3. The phone sends; the laptop takes it. Deletion and edit arrive and the laptop's own addition stays.
  await importFile(laptop, await exportFile(phone, "pass-1234"), "pass-1234");
  const byId = Object.fromEntries(laptop.data.expenses.map((e) => [e.id, e.amount]));
  assert.deepEqual(byId, { b: 2500, c: 3000, d: 4000 });

  // 4. And back to the phone: it receives "d", loses nothing.
  await importFile(phone, await exportFile(laptop, "pass-1234"), "pass-1234");
  assert.deepEqual(Object.fromEntries(phone.data.expenses.map((e) => [e.id, e.amount])), { b: 2500, c: 3000, d: 4000 });
});

test("opening a file twice changes nothing the second time", async () => {
  usePlan.getState().reset();
  const empty = pickSyncData(usePlan.getState());
  const laptop: Device = { id: "laptop", data: { ...empty, expenses: [expense("a", 1000)], budget: 40_000_000 }, base: null, modifiedAt: 10 };
  const phone: Device = { id: "phone", data: structuredClone(empty), base: null, modifiedAt: 0 };
  const file = await exportFile(laptop, "pass-1234");
  await importFile(phone, file, "pass-1234");
  const once = JSON.stringify(phone.data);
  await importFile(phone, file, "pass-1234");
  assert.equal(JSON.stringify(phone.data), once);
});

test("a file with the wrong password is refused and nothing changes", async () => {
  usePlan.getState().reset();
  const empty = pickSyncData(usePlan.getState());
  const laptop: Device = { id: "laptop", data: { ...empty, budget: 1 }, base: null, modifiedAt: 5 };
  const file = await exportFile(laptop, "pass-1234");
  assert.deepEqual(await decryptText(file, "pass-9999"), { ok: false, reason: "password" });
});
