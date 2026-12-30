import assert from "node:assert/strict";
import { test } from "node:test";
import { CATALOG } from "./catalog.ts";
import { createFamilyUsage, type FamilyMember } from "./family.ts";
import { flowsFor } from "./stock.ts";
import { suggestRange, weekRange, weekSuggestion } from "./weekly.ts";

const flows = (over: Partial<Parameters<typeof flowsFor>[0]>) =>
  flowsFor({ items: CATALOG, schedules: {}, fixedQty: {}, counts: {}, purchases: [], ...over });

test("the week runs Saturday to Friday", () => {
  assert.deepEqual(weekRange("2026-11-18"), { from: "2026-11-14", to: "2026-11-20" }); // a Wednesday
  assert.deepEqual(weekRange("2026-11-14"), { from: "2026-11-14", to: "2026-11-20" }); // the Saturday
  assert.deepEqual(weekRange("2026-11-20"), { from: "2026-11-14", to: "2026-11-20" }); // the Friday
});

test("a scheduled item: need − stock, rounded up to purchase units", () => {
  const f = flows({
    schedules: { eggs: { recurrence: { kind: "weekdays", days: [0, 1, 2, 3, 4, 5, 6] }, qty: 2 } },
    counts: { eggs: { base: 10, day: "2026-11-20", at: 1 } },
  });
  const [line] = weekSuggestion(f, "2026-11-18", "next").filter((l) => l.id === "eggs");
  assert.equal(line.need, 14);
  assert.equal(line.have, 10);
  assert.equal(line.buy, 4);
  assert.equal(line.buyUnitsExact, 0.133333);
  assert.equal(line.buyUnits, 1);
});

test("enough stock means nothing to buy", () => {
  const f = flows({
    fixedQty: { milk: 3 }, // 100 ml a day
    counts: { milk: { base: 5000, day: "2026-11-18", at: 1 } },
  });
  assert.deepEqual(weekSuggestion(f, "2026-11-18", "rest").filter((l) => l.id === "milk"), []);
});

test("an item without a schedule uses its monthly quantity × 7 ÷ days of the month", () => {
  const lines = suggestRange(flows({ fixedQty: { "rice-ir": 3 } }), "2026-11-14", "2026-11-20");
  const rice = lines.find((l) => l.id === "rice-ir")!;
  assert.equal(rice.need, 700); // 3000 g / 30 days × 7
  assert.equal(rice.buyUnits, 1);
});

test("on a Friday the rest of the week is empty", () => {
  const f = flows({ fixedQty: { milk: 3 } });
  assert.deepEqual(weekSuggestion(f, "2026-11-20", "rest"), []);
  assert.equal(weekSuggestion(f, "2026-11-20", "next").length > 0, true);
});

test("services never appear", () => {
  const lines = suggestRange(flows({ fixedQty: { "net-50": 1 } }), "2026-11-14", "2026-11-20");
  assert.equal(lines.some((l) => l.id === "net-50"), false);
});

test("weekly need includes the schedules of every family member", () => {
  const members: FamilyMember[] = [
    {
      id: "member-one",
      name: "نفر اول",
      schedules: {
        eggs: { recurrence: { kind: "weekdays", days: [0, 1, 2, 3, 4, 5, 6] }, qty: 2 },
      },
    },
    {
      id: "member-two",
      name: "نفر دوم",
      schedules: {
        eggs: { recurrence: { kind: "weekdays", days: [0, 1, 2, 3, 4, 5, 6] }, qty: 1 },
      },
    },
  ];
  const familyUsage = createFamilyUsage(members);
  const familyFlows = flows({}).map((flow) => ({
    ...flow,
    usage: (day: Parameters<typeof familyUsage>[1]) => familyUsage(flow.item.id, day),
  }));
  const [eggs] = suggestRange(familyFlows, "2026-11-14", "2026-11-20").filter((line) => line.id === "eggs");
  assert.equal(eggs.need, 21);
  assert.equal(eggs.buy, 21);
});
