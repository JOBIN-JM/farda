import { useMemo } from "react";
import type { DayKey } from "./calendar.ts";
import { priceOf } from "./catalog.ts";
import { routineOn, routineTotal } from "./routine.ts";
import { useEffectiveOverrides, usePlan, useVisibleItems } from "./store.ts";

/** The scheduled items used today and what they cost. This money is already inside the month's basket. */
export function useTodayRoutine(today: DayKey) {
  const schedules = usePlan((s) => s.schedules);
  const items = useVisibleItems();
  const overrides = useEffectiveOverrides();
  const feedPrices = usePlan((s) => s.feed?.prices);
  return useMemo(() => {
    const lines = routineOn(items, schedules, today, (item) => priceOf(item, overrides, feedPrices));
    return { lines, total: routineTotal(lines) };
  }, [items, schedules, today, overrides, feedPrices]);
}
