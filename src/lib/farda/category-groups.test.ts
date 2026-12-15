import assert from "node:assert/strict";
import { test } from "node:test";
import { activeGroup, groupItems } from "./category-groups.ts";
import { CATALOG, type CatalogItem } from "./catalog.ts";

test("items are grouped by category in the catalog's order", () => {
  const groups = groupItems(CATALOG);
  assert.deepEqual(groups.map((g) => g.id), ["dairy", "protein", "staple", "service"]);
  assert.equal(groups[0].items.length, 4);
  assert.equal(groups.reduce((sum, g) => sum + g.items.length, 0), CATALOG.length);
});

test("custom items join their own category and empty categories are dropped", () => {
  const honey: CatalogItem = { id: "custom-1", name: "عسل", category: "staple", unit: "شیشه", price: 300_000, defaultQty: 0 };
  const groups = groupItems([CATALOG[0], honey]);
  assert.deepEqual(groups.map((g) => g.id), ["dairy", "staple"]);
  assert.deepEqual(groups[1].items.map((i) => i.id), ["custom-1"]);
  assert.deepEqual(groupItems([]), []);
});

test("the active section follows the scroll position", () => {
  const sections = [
    { id: "dairy" as const, top: 0 },
    { id: "protein" as const, top: 200 },
    { id: "staple" as const, top: 500 },
  ];
  assert.equal(activeGroup(sections, 0), "dairy");
  assert.equal(activeGroup(sections, 150), "dairy");
  assert.equal(activeGroup(sections, 195), "protein", "within the slack, the next section counts");
  assert.equal(activeGroup(sections, 499), "staple");
  assert.equal(activeGroup(sections, 9999), "staple");
  assert.equal(activeGroup([], 10), undefined);
});
