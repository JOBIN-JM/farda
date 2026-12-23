import assert from "node:assert/strict";
import { test } from "node:test";
import { monthDaysOfKey } from "./calendar.ts";
import { CATALOG } from "./catalog.ts";
import { splitDayUse } from "./day-plan.ts";
import { toggleDay, type Schedule } from "./schedule.ts";

const days = monthDaysOfKey("1405-08");
const daily: Schedule = { recurrence: { kind: "weekdays", days: [0, 1, 2, 3, 4, 5, 6] }, qty: 250 };
const saturdays: Schedule = { recurrence: { kind: "weekdays", days: [0] }, qty: 3 };
const ids = (rows: { item: { id: string } }[]) => rows.map((r) => r.item.id);

test("only the items used on the day are planned; the rest can be added", () => {
  const sunday = splitDayUse(CATALOG, { milk: daily, eggs: saturdays }, days, "2026-11-15");
  assert.deepEqual(ids(sunday.planned), ["milk"]);
  assert.deepEqual(ids(sunday.others), ["eggs"]);
  assert.equal(sunday.others[0].qty, 3, "what would be added");
  assert.equal(sunday.others[0].skipped, false);
  const saturday = splitDayUse(CATALOG, { milk: daily, eggs: saturdays }, days, "2026-11-14");
  assert.deepEqual(ids(saturday.planned), ["milk", "eggs"]);
  assert.deepEqual(saturday.others, []);
});

test("a skipped item moves to the others, marked as skipped, and comes back when toggled", () => {
  const skipped = toggleDay(daily, "2026-11-14", days);
  const out = splitDayUse(CATALOG, { milk: skipped }, days, "2026-11-14");
  assert.deepEqual(out.planned, []);
  assert.equal(out.others[0].skipped, true);
  const back = splitDayUse(CATALOG, { milk: toggleDay(skipped, "2026-11-14", days) }, days, "2026-11-14");
  assert.deepEqual(ids(back.planned), ["milk"]);
});

test("adding an item for a day it is not planned makes it a one-off", () => {
  const added = toggleDay(saturdays, "2026-11-16", days);
  const out = splitDayUse(CATALOG, { eggs: added }, days, "2026-11-16");
  assert.deepEqual(ids(out.planned), ["eggs"]);
  assert.equal(out.planned[0].extra, true);
  assert.deepEqual(out.others, []);
});

test("items without a consumption unit are never part of the calendar", () => {
  const none = splitDayUse(CATALOG, {}, days, "2026-11-14");
  assert.deepEqual(none.planned, []);
  assert.equal(none.unscheduled.some((i) => i.id === "net-50"), false, "no consumption unit: not part of the calendar");
  const odd = splitDayUse(CATALOG, { "net-50": daily }, days, "2026-11-14");
  assert.deepEqual(odd.planned.concat(odd.others), []);
});

test("items with no schedule are offered for a one-off use, grouped apart from the scheduled ones", () => {
  const out = splitDayUse(CATALOG, { milk: daily }, days, "2026-11-14");
  assert.equal(out.unscheduled.some((i) => i.id === "cheese"), true);
  assert.equal(out.unscheduled.some((i) => i.id === "milk"), false);
  assert.equal(out.unscheduled.some((i) => i.id === "net-50"), false);
});

test("one-off uses of the day are listed with their item", () => {
  const uses = [
    { id: "a", day: "2026-11-14", itemId: "cheese", qty: 200 },
    { id: "b", day: "2026-11-15", itemId: "cheese", qty: 100 },
  ];
  const out = splitDayUse(CATALOG, {}, days, "2026-11-14", uses);
  assert.deepEqual(out.oneOffs.map((r) => [r.use.id, r.item.id]), [["a", "cheese"]]);
});
