import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { CATALOG } from "./catalog.ts";
import { averageSpend, lineTotal, monthRows, sameItems, sanitizeMonthItems, snapshotItems } from "./history.ts";

const spend = (day: string, amount: number) => ({ day, amount });

describe("monthly report rows", () => {
  it("lists snapshot months newest first with basket + savings", () => {
    const rows = monthRows({
      "1405-07": { basket: 10, saved: 5 },
      "1405-08": { basket: 20, saved: 0 },
      "1404-12": { basket: 1, saved: 1 },
    });
    assert.deepEqual(
      rows.map((r) => [r.key, r.basket, r.saved, r.extras, r.total]),
      [
        ["1405-08", 20, 0, 0, 20],
        ["1405-07", 10, 5, 0, 15],
        ["1404-12", 1, 1, 0, 2],
      ],
    );
  });

  it("adds daily spending to the month it falls in", () => {
    const rows = monthRows({ "1405-08": { basket: 1_000, saved: 200 } }, [
      spend("2026-10-23", 50), // 1 Aban
      spend("2026-11-14", 30), // 23 Aban
      spend("2026-11-14", 20),
    ]);
    assert.deepEqual(rows, [{ key: "1405-08", basket: 1_000, saved: 200, extras: 100, total: 1_300 }]);
  });

  it("splits months exactly at the Persian month boundary", () => {
    const rows = monthRows({}, [spend("2026-10-22", 7), spend("2026-10-23", 9)]);
    assert.deepEqual(
      rows.map((r) => [r.key, r.extras]),
      [
        ["1405-08", 9],
        ["1405-07", 7],
      ],
    );
  });

  it("shows a month with only logged spending, without inventing a basket", () => {
    const rows = monthRows({ "1405-08": { basket: 500, saved: 0 } }, [spend("2026-10-15", 40)]);
    assert.deepEqual(
      rows.map((r) => [r.key, r.basket, r.total]),
      [
        ["1405-08", 500, 500],
        ["1405-07", null, 40],
      ],
    );
  });

  it("is empty with no data and averages the monthly totals", () => {
    assert.deepEqual(monthRows({}), []);
    const rows = monthRows({ "1405-07": { basket: 10, saved: 0 }, "1405-08": { basket: 20, saved: 0 } }, [
      spend("2026-11-14", 10),
    ]);
    assert.equal(averageSpend(rows), 20);
    assert.equal(averageSpend([]), 0);
  });
});

describe("month basket lines", () => {
  const milk = CATALOG.find((i) => i.id === "milk")!;
  const eggs = CATALOG.find((i) => i.id === "eggs")!;
  const tea = CATALOG.find((i) => i.id === "tea")!;

  it("keeps only items with a quantity, priced edit > feed > catalog", () => {
    const lines = snapshotItems({ milk: 2, eggs: 0.5, tea: 0 }, { milk: 150_000 }, { eggs: 600_000, milk: 1 }, [milk, eggs, tea]);
    assert.deepEqual(
      lines.map((l) => [l.id, l.qty, l.price]),
      [
        ["milk", 2, 150_000],
        ["eggs", 0.5, 600_000],
      ],
    );
    assert.equal(lines[0].name, milk.name);
    assert.equal(lines[0].unit, milk.unit);
    assert.equal(lineTotal(lines[1]), 300_000);
  });

  it("falls back to the catalog price when there is no edit or feed", () => {
    assert.equal(snapshotItems({ tea: 1 }, {}, undefined, [tea])[0].price, tea.price);
  });

  it("sanitizes saved lines: drops bad ones, duplicates and non-arrays", () => {
    assert.equal(sanitizeMonthItems(undefined), undefined);
    assert.equal(sanitizeMonthItems("x"), undefined);
    assert.equal(sanitizeMonthItems([{ id: "a", qty: 0, price: 5 }]), undefined);
    const clean = sanitizeMonthItems([
      { id: "milk", name: " شیر ", unit: "لیتر", qty: 2, price: 100 },
      { id: "milk", name: "dup", unit: "", qty: 1, price: 1 },
      { id: "x", name: 5, unit: 3, qty: 1.5, price: 10 },
      { id: "bad", name: "n", unit: "u", qty: Number.NaN, price: 10 },
      { id: "neg", name: "n", unit: "u", qty: 1, price: -1 },
      null,
      7,
    ])!;
    assert.deepEqual(clean, [
      { id: "milk", name: "شیر", unit: "لیتر", qty: 2, price: 100 },
      { id: "x", name: "x", unit: "", qty: 1.5, price: 10 },
    ]);
  });

  it("compares lines by value", () => {
    const a = [{ id: "m", name: "n", unit: "u", qty: 1, price: 2 }];
    assert.equal(sameItems(a, [{ ...a[0] }]), true);
    assert.equal(sameItems(a, [{ ...a[0], price: 3 }]), false);
    assert.equal(sameItems(undefined, []), true);
    assert.equal(sameItems(undefined, a), false);
  });
});
