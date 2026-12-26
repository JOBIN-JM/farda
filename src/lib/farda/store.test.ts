import { beforeEach, describe, it } from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import assert from "node:assert/strict";
import { basketTotal, categoryTotals, portionsPerUnit } from "./catalog.ts";
import { effectiveOverrides, effectiveRate } from "./usd.ts";
import { monthDaysOfKey } from "./calendar.ts";
import { monthlyQty, type Schedule } from "./schedule.ts";
import { resolveItems, visibleItems } from "./items.ts";
import { useMonthDays, usePlan } from "./store.ts";

const state = () => usePlan.getState();
const merge = (persisted: unknown) => usePlan.persist.getOptions().merge!(persisted, state()) as ReturnType<typeof state>;
const weekly: Schedule = { qty: 1, recurrence: { kind: "weekdays", days: [0, 2] } };

beforeEach(() => state().reset());

describe("month days during server rendering", () => {
  it("does not read the device-local date before the component mounts", () => {
    function Probe() {
      return createElement("span", null, JSON.stringify(useMonthDays()));
    }
    assert.equal(renderToString(createElement(Probe)), "<span>[]</span>");
  });
});

describe("hiding built-in items", () => {
  it("hides, shows and ignores custom or unknown ids", () => {
    state().hideItem("eggs");
    state().hideItem("eggs");
    state().hideItem("custom-x");
    state().hideItem("nope");
    assert.deepEqual(state().hiddenItems, ["eggs"]);
    state().showItem("eggs");
    assert.deepEqual(state().hiddenItems, []);
  });

  it("keeps quantity, schedule and price so showing again restores everything", () => {
    state().setQty("milk", 3);
    state().setPrice("milk", 123_000);
    state().setSchedule("eggs", weekly);
    const before = { qty: state().qty, schedules: state().schedules, priceOverrides: state().priceOverrides };
    state().hideItem("milk");
    state().hideItem("eggs");
    assert.deepEqual(
      { qty: state().qty, schedules: state().schedules, priceOverrides: state().priceOverrides },
      before,
    );
    state().showItem("milk");
    state().showItem("eggs");
    assert.deepEqual(
      { qty: state().qty, schedules: state().schedules, priceOverrides: state().priceOverrides },
      before,
    );
  });

  it("takes the item out of the basket total and category totals only while hidden", () => {
    state().setQty("milk", 2);
    const items = resolveItems(state().customItems, state().itemEdits);
    const days = monthDaysOfKey("1405-08");
    const monthly = () => monthlyQty(state().qty, state().schedules, days, portionsPerUnit(items));
    const total = (hidden: string[]) =>
      basketTotal(monthly(), state().priceOverrides, undefined, visibleItems(items, hidden));
    const withMilk = total([]);
    assert.ok(withMilk > 0);
    assert.equal(total(["milk"]), withMilk - basketTotal({ milk: 2 }));
    const dairy = (hidden: string[]) =>
      categoryTotals(monthly(), {}, {}, visibleItems(items, hidden)).find((c) => c.id === "dairy")?.total ?? 0;
    assert.equal(dairy(["milk"]), dairy([]) - basketTotal({ milk: 2 }));
    assert.equal(total([]), withMilk);
  });

  it("recordMonth leaves a hidden item out of the saved basket", () => {
    state().setQty("milk", 2);
    state().recordMonth("1405-08");
    const full = state().history["1405-08"].basket;
    state().hideItem("milk");
    state().recordMonth("1405-08");
    assert.equal(state().history["1405-08"].basket, full - basketTotal({ milk: 2 }));
    state().showItem("milk");
    state().recordMonth("1405-08");
    assert.equal(state().history["1405-08"].basket, full);
  });

  it("recordMonth saves the lines with the prices used, and old months without lines still load", () => {
    state().setQty("milk", 2);
    state().setPrice("milk", 150_000);
    state().recordMonth("1405-08");
    const record = state().history["1405-08"];
    const milk = record.items!.find((l) => l.id === "milk")!;
    assert.deepEqual([milk.qty, milk.price], [2, 150_000]);
    // A price change is recorded even if the quantity stays the same.
    state().setPrice("milk", 160_000);
    state().recordMonth("1405-08");
    assert.equal(state().history["1405-08"].items!.find((l) => l.id === "milk")!.price, 160_000);

    const merged = merge({
      history: {
        "1405-07": { basket: 100, saved: 5 },
        "1405-06": { basket: 50, saved: 0, items: [{ id: "milk", name: "شیر", unit: "لیتر", qty: 1, price: 50 }, { id: "bad" }] },
      },
    });
    assert.equal(merged.history["1405-07"].items, undefined);
    assert.deepEqual(merged.history["1405-06"].items, [{ id: "milk", name: "شیر", unit: "لیتر", qty: 1, price: 50 }]);
  });

  it("is persisted and cleaned on load without losing a hidden item's schedule or price", () => {
    const saved = {
      hiddenItems: ["eggs", "eggs", "bogus", "custom-x", 7],
      schedules: { eggs: weekly },
      priceOverrides: { eggs: 777_000 },
      qty: { eggs: 1 },
    };
    const merged = merge(saved);
    assert.deepEqual(merged.hiddenItems, ["eggs"]);
    assert.deepEqual(merged.schedules.eggs, weekly);
    assert.equal(merged.priceOverrides.eggs, 777_000);
    assert.deepEqual(merge({}).hiddenItems, []);
    assert.deepEqual(merge({ hiddenItems: "eggs" }).hiddenItems, []);
    const options = usePlan.persist.getOptions();
    const stored = options.partialize!(state()) as Record<string, unknown>;
    assert.ok("hiddenItems" in stored);
  });

  it("is cleared by reset but the price feed stays", () => {
    state().hideItem("eggs");
    state().applyFeed({ asOf: "2026-11-14", prices: { milk: 150_000 } } as never);
    state().reset();
    assert.deepEqual(state().hiddenItems, []);
    assert.equal(state().feed?.prices.milk, 150_000);
  });
});

describe("updateExpense with a day", () => {
  const add = (day: string, amount: number) => {
    const before = new Set(state().expenses.map((e) => e.id));
    state().addExpense({ day, amount });
    return state().expenses.find((e) => !before.has(e.id))!.id;
  };

  it("moves an expense and keeps the list sorted by day", () => {
    const a = add("2026-11-10", 100);
    add("2026-11-12", 200);
    state().updateExpense(a, { day: "2026-11-15" });
    assert.deepEqual(state().expenses.map((e) => e.day), ["2026-11-12", "2026-11-15"]);
    assert.equal(state().expenses[1].id, a);
  });

  it("rejects an invalid day and leaves the expense alone", () => {
    const a = add("2026-11-10", 100);
    state().updateExpense(a, { day: "2026-02-31" });
    state().updateExpense(a, { day: "x" });
    assert.equal(state().expenses[0].day, "2026-11-10");
  });

  it("can move an expense into another Persian month", () => {
    const a = add("2026-11-10", 100); // 1405-08
    state().updateExpense(a, { day: "2026-12-05" }); // 1405-09
    assert.equal(state().expenses[0].day, "2026-12-05");
    assert.equal(state().expenses[0].amount, 100);
  });
});

describe("dollar prices in the store", () => {
  // A reset keeps the downloaded feed, so start each test without one.
  beforeEach(() => usePlan.setState({ feed: null }));

  const feedWith = (usd?: number, asOf = "2026-12-01") => ({ asOf, prices: { milk: 140_000 }, ...(usd ? { usd } : {}) });
  const tomanOf = (id: string) => {
    const items = resolveItems(state().customItems, state().itemEdits);
    const rate = effectiveRate(state().usdRateManual, state().feed?.usd);
    return basketTotal({ [id]: 1 }, effectiveOverrides(state().priceOverrides, state().usdPrices, rate?.rate ?? null), state().feed?.prices, items);
  };

  it("a dollar price follows the feed's rate, and a typed rate wins over it", () => {
    state().applyFeed(feedWith(180_000));
    state().setUsdPrice("tea", 4);
    assert.equal(tomanOf("tea"), 720_000);
    state().setUsdRate(200_000);
    assert.equal(tomanOf("tea"), 800_000);
    state().setUsdRate(null);
    assert.equal(tomanOf("tea"), 720_000);
  });

  it("without any rate the item keeps its toman price", () => {
    state().setUsdPrice("tea", 4);
    assert.equal(tomanOf("tea"), 775_000);
  });

  it("a toman price or a reset replaces the dollar price, and the other way round", () => {
    state().setUsdPrice("tea", 4);
    state().setPrice("tea", 700_000);
    assert.equal(state().usdPrices.tea, undefined);
    assert.equal(state().priceOverrides.tea, 700_000);
    state().setUsdPrice("tea", 5);
    assert.equal(state().priceOverrides.tea, undefined);
    state().resetPrice("tea");
    assert.deepEqual(state().usdPrices, {});
  });

  it("refuses bad dollar input and unknown items", () => {
    state().setUsdPrice("tea", -3);
    state().setUsdPrice("nope", 3);
    state().setUsdRate(0);
    assert.deepEqual(state().usdPrices, {});
    assert.equal(state().usdRateManual, null);
  });

  it("keeps the last feed rate when a newer feed has none", () => {
    state().applyFeed(feedWith(180_000, "2026-12-01"));
    state().applyFeed(feedWith(undefined, "2026-12-02"));
    assert.equal(state().feed?.usd, 180_000);
    state().applyFeed(feedWith(190_000, "2026-12-03"));
    assert.equal(state().feed?.usd, 190_000);
  });

  it("removing a custom item drops its dollar price; a reset clears dollar prices but keeps the feed", () => {
    const id = state().addCustomItem({ name: "اشتراک خارجی", category: "service", unit: "ماه", price: 500_000 })!;
    state().setUsdPrice(id, 3);
    state().removeCustomItem(id);
    assert.deepEqual(state().usdPrices, {});
    state().applyFeed(feedWith(180_000));
    state().setUsdPrice("tea", 4);
    state().setUsdRate(200_000);
    state().reset();
    assert.deepEqual(state().usdPrices, {});
    assert.equal(state().usdRateManual, null);
    assert.equal(state().feed?.usd, 180_000);
  });

  it("loads saved dollar data cleaned, and old saves without it still load", () => {
    const merged = merge({ usdPrices: { tea: 4, nope: 1, oil: -2 }, usdRateManual: 185_000.6 });
    assert.deepEqual(merged.usdPrices, { tea: 4 });
    assert.equal(merged.usdRateManual, 185_001);
    const old = merge({ budget: 1 });
    assert.deepEqual(old.usdPrices, {});
    assert.equal(old.usdRateManual, null);
    assert.equal(merge({ usdRateManual: "x" }).usdRateManual, null);
  });

  it("recordMonth uses the dollar price at the current rate", () => {
    state().applyFeed(feedWith(180_000));
    for (const id of Object.keys(state().qty)) state().setQty(id, 0);
    state().setQty("tea", 1);
    state().setUsdPrice("tea", 4);
    state().recordMonth("1405-09");
    assert.equal(state().history["1405-09"].basket, 720_000);
  });
});

describe("importCustomItems", () => {
  const drafts = [
    { name: "چیپس ساده", category: "staple" as const, unit: "بسته", price: 100_000 },
    { name: "نان سوخاری", category: "staple" as const, unit: "بسته", price: 200_000 },
  ];

  it("adds items at quantity 0 so the basket total does not change", () => {
    const before = Object.values(state().qty).length;
    const result = state().importCustomItems(drafts);
    assert.deepEqual(result, { added: 2, skipped: 0 });
    assert.equal(state().customItems.length, 2);
    for (const item of state().customItems) assert.equal(state().qty[item.id], undefined);
    assert.equal(Object.values(state().qty).length, before);
  });

  it("skips names that already exist, built-in or custom, and repeats in the same list", () => {
    state().importCustomItems(drafts);
    const again = state().importCustomItems([
      ...drafts,
      { name: "شیر پاستوریزه", category: "dairy" as const, unit: "لیتر", price: 150_000 },
      { name: " چیپس  ساده ", category: "staple" as const, unit: "بسته", price: 1 },
    ]);
    assert.equal(again.added, 0);
    assert.equal(again.skipped, 4);
    assert.equal(state().customItems.length, 2);
  });

  it("stops at the 100-item limit without losing what fits", () => {
    const many = Array.from({ length: 105 }, (_, i) => ({ name: `جنس ${i}`, category: "staple" as const, unit: "عدد", price: 5_000 }));
    const result = state().importCustomItems(many);
    assert.equal(result.added, 100);
    assert.equal(result.skipped, 5);
    assert.equal(state().customItems.length, 100);
  });
});
