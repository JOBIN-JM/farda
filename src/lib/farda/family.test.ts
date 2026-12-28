import assert from "node:assert/strict";
import { test } from "node:test";
import { CATALOG } from "./catalog.ts";
import { monthDaysOfKey } from "./calendar.ts";
import { cleanFamilyMembers, familyMonthlyQty, familyRemainingQty, familyUsageOn, householdRemainingQty, type FamilyMember } from "./family.ts";
import type { Schedule } from "./schedule.ts";

const daily: Schedule = { recurrence: { kind: "weekdays", days: [0, 1, 2, 3, 4, 5, 6] }, qty: 250 };
const profiles: FamilyMember[] = [
  { id: "one", name: "نفر اول", schedules: { milk: daily, eggs: { recurrence: { kind: "monthly", dayOfMonth: 1 }, qty: 2 } } },
  { id: "two", name: "نفر دوم", schedules: { milk: { ...daily, qty: 500 } } },
];

test("family profiles are cleaned and only keep valid portion schedules", () => {
  const cleaned = cleanFamilyMembers([
    ...profiles,
    { id: "one", name: "تکراری", schedules: {} },
    { id: "bad", name: "   ", schedules: {} },
    { id: "service", name: "عضو", schedules: { "net-50": daily, milk: "bad" } },
  ], CATALOG);
  assert.deepEqual(cleaned.map((member) => member.id), ["one", "two", "service"]);
  assert.deepEqual(cleaned[2].schedules, {});
});

test("monthly family need sums members and converts consumption portions to purchase units", () => {
  const days = monthDaysOfKey("1405-09");
  const totals = familyMonthlyQty(profiles, days, CATALOG);
  assert.equal(totals.milk, (days.length * 750) / 1000);
  assert.equal(totals.eggs, 2 / 30);
});

test("remaining need includes today and later occurrences only", () => {
  const days = monthDaysOfKey("1405-09");
  const from = days[10];
  const totals = familyRemainingQty(profiles, days, from, CATALOG);
  assert.equal(totals.milk, ((days.length - 10) * 750) / 1000);
});

test("daily family use is combined in consumption units", () => {
  const days = monthDaysOfKey("1405-09");
  assert.equal(familyUsageOn(profiles, "milk", days[0]), 750);
  assert.equal(familyUsageOn(profiles, "eggs", days[0]), 2);
  assert.equal(familyUsageOn(profiles, "eggs", days[1]), 0);
});

test("household remaining need combines the base plan, family profiles and future one-off uses", () => {
  const days = monthDaysOfKey("1405-09");
  const from = days[10];
  const totals = householdRemainingQty({
    members: profiles,
    fixedQty: { milk: 1 },
    schedules: {},
    oneOffs: [{ day: days[11], itemId: "milk", qty: 500 }],
    monthDays: days,
    from,
    items: CATALOG,
  });
  assert.equal(totals.milk, ((days.length - 10) * 750) / 1000 + (days.length - 10) / days.length + 0.5);
});
