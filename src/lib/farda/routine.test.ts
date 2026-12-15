import assert from "node:assert/strict";
import { test } from "node:test";
import { CATALOG } from "./catalog.ts";
import { routineOn, routineTotal, skippedOn } from "./routine.ts";
import { toggleDay, type Schedule } from "./schedule.ts";
import { monthDaysOfKey } from "./calendar.ts";

const price = (item: { id: string }) => (item.id === "milk" ? 140_000 : item.id === "eggs" ? 550_000 : 1_000);
const daily: Schedule = { recurrence: { kind: "weekdays", days: [0, 1, 2, 3, 4, 5, 6] }, qty: 250 };
const saturdayOnly: Schedule = { recurrence: { kind: "weekdays", days: [0] }, qty: 3 };

test("routine items for a day, with what they cost", () => {
  const lines = routineOn(CATALOG, { milk: daily, eggs: saturdayOnly }, "2026-11-14", price); // a Saturday
  assert.deepEqual(lines.map((l) => l.id), ["milk", "eggs"]);
  assert.equal(lines[0].cost, 35_000); // 250 ml of a 1000 ml litre at 140,000
  assert.equal(lines[1].cost, 55_000); // 3 of 30 eggs at 550,000
  assert.equal(routineTotal(lines), 90_000);
});

test("a day the schedule does not cover has no routine for that item", () => {
  const lines = routineOn(CATALOG, { milk: daily, eggs: saturdayOnly }, "2026-11-15", price); // Sunday
  assert.deepEqual(lines.map((l) => l.id), ["milk"]);
});

test("a skipped day is not in the routine, and shows up as skipped", () => {
  const days = monthDaysOfKey("1405-08");
  const skipped = toggleDay(daily, "2026-11-14", days);
  assert.deepEqual(routineOn(CATALOG, { milk: skipped }, "2026-11-14", price), []);
  const list = skippedOn(CATALOG, { milk: skipped, eggs: saturdayOnly }, "2026-11-14");
  assert.deepEqual(list.map((l) => l.id), ["milk"]);
  assert.equal(list[0].qty, 250);
  assert.deepEqual(skippedOn(CATALOG, { milk: daily }, "2026-11-14"), []);
});

test("items without a schedule or a consumption unit are never routine", () => {
  assert.deepEqual(routineOn(CATALOG, {}, "2026-11-14", price), []);
  assert.deepEqual(routineOn(CATALOG, { "net-50": daily }, "2026-11-14", price), []);
  assert.equal(routineTotal([]), 0);
});

test("an extra one-off day counts as routine", () => {
  const extra: Schedule = { ...saturdayOnly, extras: ["2026-11-16"] };
  const lines = routineOn(CATALOG, { eggs: extra }, "2026-11-16", price);
  assert.equal(lines.length, 1);
});
