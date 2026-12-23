import assert from "node:assert/strict";
import { test } from "node:test";
import { monthDaysOfKey } from "./calendar.ts";
import { CATALOG, portionsPerUnit } from "./catalog.ts";
import { addOneOffsToMonthly, buildOneOff, cleanOneOffs, oneOffsOn } from "./one-off.ts";

const item = (id: string) => CATALOG.find((i) => i.id === id)!;
const days = monthDaysOfKey("1405-08");
const per = portionsPerUnit(CATALOG);

test("an item with a consumption unit can get a one-off use", () => {
  const use = buildOneOff(item("cheese"), { day: "2026-11-17", qty: 200 }, "a");
  assert.deepEqual(use, { id: "a", day: "2026-11-17", itemId: "cheese", qty: 200 });
});

test("bad amounts, bad days and items without a consumption unit are refused", () => {
  assert.equal(buildOneOff(item("cheese"), { day: "2026-11-17", qty: 0 }, "a"), null);
  assert.equal(buildOneOff(item("cheese"), { day: "2026-11-17", qty: -5 }, "a"), null);
  assert.equal(buildOneOff(item("cheese"), { day: "2026-11-17", qty: Number.NaN }, "a"), null);
  assert.equal(buildOneOff(item("cheese"), { day: "nope", qty: 5 }, "a"), null);
  assert.equal(buildOneOff(item("net-50"), { day: "2026-11-17", qty: 1 }, "a"), null);
});

test("stored uses are sanitized", () => {
  const good = { id: "a", day: "2026-11-17", itemId: "cheese", qty: 200 };
  const list = cleanOneOffs([good, good, { ...good, id: "b", day: "2026-11-10" }, { ...good, id: "c", qty: 0 }, "junk", null]);
  assert.deepEqual(list.map((u) => u.id), ["b", "a"]);
  assert.deepEqual(cleanOneOffs("nope"), []);
});

test("uses of the month are added to the month's quantity in purchase units", () => {
  const uses = [
    { id: "a", day: "2026-11-17", itemId: "cheese", qty: 200 }, // 200 g of a 400 g pack = 0.5
    { id: "b", day: "2026-11-18", itemId: "cheese", qty: 100 },
    { id: "c", day: "2027-01-05", itemId: "cheese", qty: 400 }, // another month: ignored
  ];
  const out = addOneOffsToMonthly({ cheese: 2, milk: 8 }, uses, days, per);
  assert.equal(out.cheese, 2.75);
  assert.equal(out.milk, 8);
});

test("a month without uses gives back the very same object", () => {
  const monthly = { cheese: 2 };
  assert.equal(addOneOffsToMonthly(monthly, [], days, per), monthly);
  assert.equal(addOneOffsToMonthly(monthly, [{ id: "c", day: "2027-01-05", itemId: "cheese", qty: 1 }], days, per), monthly);
});

test("an item that was not in the plan gets a quantity from its one-offs", () => {
  const out = addOneOffsToMonthly({}, [{ id: "a", day: "2026-11-17", itemId: "lamb", qty: 500 }], days, per);
  assert.equal(out.lamb, 0.5);
});

test("uses on one day", () => {
  const uses = [
    { id: "a", day: "2026-11-17", itemId: "cheese", qty: 200 },
    { id: "b", day: "2026-11-18", itemId: "cheese", qty: 100 },
  ];
  assert.deepEqual(oneOffsOn(uses, "2026-11-18").map((u) => u.id), ["b"]);
});
