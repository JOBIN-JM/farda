import assert from "node:assert/strict";
import { test } from "node:test";
import { calendarSummary } from "./calendar-summary.ts";

const days = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"];

test("totals per day and averages over the days that have come", () => {
  const expenses = [
    { day: "2026-12-01", amount: 100 },
    { day: "2026-12-01", amount: 50 },
    { day: "2026-12-04", amount: 90 },
    { day: "2026-11-30", amount: 999 },
  ];
  const result = calendarSummary(expenses, days, "2026-12-02");
  assert.equal(result.total, 240);
  assert.equal(result.max, 150);
  assert.equal(result.average, 75);
});

test("a month that has not started has no average", () => {
  assert.equal(calendarSummary([], days, "2026-11-01").average, null);
});
