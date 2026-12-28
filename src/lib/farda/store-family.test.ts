import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { usePlan } from "./store.ts";
import type { Schedule } from "./schedule.ts";

const state = () => usePlan.getState();
const daily: Schedule = { recurrence: { kind: "weekdays", days: [0, 1, 2, 3, 4, 5, 6] }, qty: 200 };

beforeEach(() => state().reset());

test("family members and their schedules are stored, cleaned and persisted", () => {
  const id = state().addFamilyMember("  سارا  ")!;
  assert.ok(id);
  state().setFamilySchedule(id, "milk", daily);
  assert.deepEqual(state().familyMembers[0], { id, name: "سارا", schedules: { milk: daily } });
  const merge = usePlan.persist.getOptions().merge!;
  const restored = merge({ familyMembers: state().familyMembers }, state()) as ReturnType<typeof state>;
  assert.deepEqual(restored.familyMembers, state().familyMembers);
  const saved = usePlan.persist.getOptions().partialize!(state()) as Record<string, unknown>;
  assert.ok("familyMembers" in saved);
});

test("family actions reject empty names, services, unknown items and invalid schedules", () => {
  assert.equal(state().addFamilyMember("  "), null);
  const id = state().addFamilyMember("علی")!;
  state().setFamilySchedule(id, "net-50", daily);
  state().setFamilySchedule(id, "unknown", daily);
  state().setFamilySchedule(id, "milk", { recurrence: { kind: "every-n-days", n: 0, anchor: "bad" }, qty: -1 });
  assert.deepEqual(state().familyMembers[0].schedules, {});
});

test("removing a member or making a custom item non-consumable removes its family plans", () => {
  const id = state().addFamilyMember("مینا")!;
  const customId = state().addCustomItem({ name: "آبمیوه", category: "dairy", unit: "بطری", price: 100_000, portion: { label: "میلی‌لیتر", perUnit: 1000 } })!;
  state().setFamilySchedule(id, customId, daily);
  state().updateCustomItem(customId, { name: "اشتراک", category: "service", unit: "ماه", price: 100_000 });
  assert.equal(customId in state().familyMembers[0].schedules, false);
  state().removeFamilyMember(id);
  assert.deepEqual(state().familyMembers, []);
});
