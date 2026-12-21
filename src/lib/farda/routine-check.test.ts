import assert from "node:assert/strict";
import { test } from "node:test";
import { monthDaysOfKey } from "./calendar.ts";
import { CATALOG } from "./catalog.ts";
import { buildPurchase } from "./purchases.ts";
import { purchasesOfDay, routineCheck } from "./routine-check.ts";
import { toggleDay, type Schedule } from "./schedule.ts";

const days = monthDaysOfKey("1405-08");
const daily: Schedule = { recurrence: { kind: "weekdays", days: [0, 1, 2, 3, 4, 5, 6] }, qty: 250 };
const saturdays: Schedule = { recurrence: { kind: "weekdays", days: [0] }, qty: 3 };
const ids = (rows: { item: { id: string } }[]) => rows.map((r) => r.item.id);

test("used, skipped and all scheduled items for a day", () => {
  const skipped = toggleDay(daily, "2026-11-15", days); // Sunday: milk taken out
  const check = routineCheck(CATALOG, { milk: skipped, eggs: saturdays }, days, "2026-11-15");
  assert.deepEqual(ids(check.used), []);
  assert.deepEqual(ids(check.skipped), ["milk"]);
  assert.deepEqual(check.scheduled.map((i) => i.id), ["milk", "eggs"], "eggs is not used on Sunday but can still be bought");
});

test("a Saturday lists what is used and nothing skipped", () => {
  const check = routineCheck(CATALOG, { milk: daily, eggs: saturdays }, days, "2026-11-14");
  assert.deepEqual(ids(check.used), ["milk", "eggs"]);
  assert.deepEqual(check.skipped, []);
});

test("items without a schedule or a consumption unit are not routine", () => {
  const check = routineCheck(CATALOG, { "net-50": daily }, days, "2026-11-14");
  assert.deepEqual(check.scheduled, []);
  assert.deepEqual(routineCheck(CATALOG, {}, days, "2026-11-14"), { used: [], skipped: [], scheduled: [] });
});

test("purchases of a day are added up per item", () => {
  const milk = CATALOG.find((i) => i.id === "milk")!;
  const buy = (id: string, day: string, qty: number, discount = 0) =>
    buildPurchase(milk, { itemId: "milk", day, qty, unit: "purchase", price: 140_000, discount: { kind: "amount", value: discount } }, id, 1)!;
  const map = purchasesOfDay([buy("a", "2026-11-14", 2, 10_000), buy("b", "2026-11-14", 1), buy("c", "2026-11-15", 5)], "2026-11-14");
  assert.deepEqual(map.get("milk"), { units: 3, paid: 410_000, count: 2 });
  assert.equal(map.size, 1);
  assert.equal(purchasesOfDay([], "2026-11-14").size, 0);
});
