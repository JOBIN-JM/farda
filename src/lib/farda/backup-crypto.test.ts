import assert from "node:assert/strict";
import { test } from "node:test";
import { decryptText, encryptText, fromBase64, toBase64 } from "./backup-crypto.ts";
import { makeSyncDocument, readSyncDocument, MAX_DOCUMENT_CHARS } from "./sync-file.ts";

// A low iteration count keeps the tests quick; the real default is much higher.
const FAST = 1000;

test("text sealed with a password opens with the same password", async () => {
  const sealed = await encryptText("لیست خرید ۱۴۰۵ — milk", "correct horse battery", FAST);
  const opened = await decryptText(sealed, "correct horse battery");
  assert.deepEqual(opened, { ok: true, text: "لیست خرید ۱۴۰۵ — milk" });
});

test("a Persian password works, and the sealed file does not show the text", async () => {
  const sealed = await encryptText("secret list", "رمز-خیلی-محرمانه", FAST);
  assert.equal(sealed.includes("secret"), false);
  assert.equal((await decryptText(sealed, "رمز-خیلی-محرمانه")).ok, true);
});

test("a wrong password does not open it", async () => {
  const sealed = await encryptText("secret list", "right password", FAST);
  assert.deepEqual(await decryptText(sealed, "wrong password"), { ok: false, reason: "password" });
  assert.deepEqual(await decryptText(sealed, ""), { ok: false, reason: "password" });
});

test("a changed file does not open: the seal detects it", async () => {
  const file = JSON.parse(await encryptText("secret list", "right password", FAST));
  const bytes = fromBase64(file.data);
  bytes[0] ^= 1;
  file.data = toBase64(bytes);
  assert.deepEqual(await decryptText(JSON.stringify(file), "right password"), { ok: false, reason: "password" });
});

test("two sealings of the same text differ (new salt and IV each time)", async () => {
  const [a, b] = await Promise.all([encryptText("same", "same password", FAST), encryptText("same", "same password", FAST)]);
  assert.notEqual(a, b);
  assert.notEqual(JSON.parse(a).salt, JSON.parse(b).salt);
});

test("things that are not a backup are refused without trying a password", async () => {
  assert.deepEqual(await decryptText("not json", "x"), { ok: false, reason: "format" });
  assert.deepEqual(await decryptText("{}", "x"), { ok: false, reason: "format" });
  assert.deepEqual(await decryptText('{"format":"farda-backup","version":2}', "x"), { ok: false, reason: "format" });
  const file = JSON.parse(await encryptText("x", "password1", FAST));
  assert.deepEqual(await decryptText(JSON.stringify({ ...file, iterations: 999_999_999 }), "password1"), { ok: false, reason: "limits" });
  assert.deepEqual(await decryptText(JSON.stringify({ ...file, iterations: 5 }), "password1"), { ok: false, reason: "limits" });
});

test("base64 round-trips every byte", () => {
  const all = Uint8Array.from({ length: 256 }, (_, i) => i);
  assert.deepEqual([...fromBase64(toBase64(all))], [...all]);
  const big = new Uint8Array(100_000).fill(7);
  assert.equal(fromBase64(toBase64(big)).length, 100_000);
});

test("a sync document round-trips through text, and bad ones are refused", () => {
  const doc = makeSyncDocument({ data: { budget: 1 } as never, modifiedAt: 5, deviceId: "d1", now: 9 });
  const back = readSyncDocument(JSON.stringify(doc))!;
  assert.deepEqual([back.savedAt, back.modifiedAt, back.deviceId], [9, 5, "d1"]);
  assert.equal(readSyncDocument("junk"), null);
  assert.equal(readSyncDocument('{"format":"other","version":1,"data":{}}'), null);
  assert.equal(readSyncDocument('{"format":"farda-sync","version":1,"data":[]}'), null);
  assert.equal(readSyncDocument("x".repeat(MAX_DOCUMENT_CHARS + 1)), null);
});

test("a cut or scrambled file is called damaged, not a wrong password", async () => {
  const file = JSON.parse(await encryptText("secret list", "right password", FAST));
  const damaged = async (patch: Record<string, unknown>) => decryptText(JSON.stringify({ ...file, ...patch }), "right password");
  assert.deepEqual(await damaged({ data: file.data.slice(0, 8) }), { ok: false, reason: "damaged" });
  assert.deepEqual(await damaged({ data: "***not base64***" }), { ok: false, reason: "damaged" });
  assert.deepEqual(await damaged({ salt: file.salt.slice(0, 8) }), { ok: false, reason: "damaged" });
  assert.deepEqual(await damaged({ iv: "" }), { ok: false, reason: "damaged" });
  assert.deepEqual(await decryptText("x".repeat(16_000_001), "right password"), { ok: false, reason: "damaged" });
});

test("the intact file still opens, and a wrong password is still a wrong password", async () => {
  const sealed = await encryptText("secret list", "right password", FAST);
  assert.equal((await decryptText(sealed, "right password")).ok, true);
  assert.deepEqual(await decryptText(sealed, "wrong password"), { ok: false, reason: "password" });
});
