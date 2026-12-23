import type { DayKey } from "./calendar.ts";

/** Spending per day and the month's total and daily average, for display only. */
export function calendarSummary(
  expenses: readonly { day: DayKey; amount: number }[],
  days: readonly DayKey[],
  today: DayKey,
) {
  const perDay = new Map<DayKey, number>();
  for (const { day, amount } of expenses) {
    if (days.includes(day)) perDay.set(day, (perDay.get(day) ?? 0) + amount);
  }
  const total = [...perDay.values()].reduce((sum, amount) => sum + amount, 0);
  const max = Math.max(0, ...perDay.values());
  // A day with nothing logged counts as zero; days that have not come yet do not count.
  const elapsed = days.filter((day) => day <= today);
  const spentSoFar = elapsed.reduce((sum, day) => sum + (perDay.get(day) ?? 0), 0);
  const average = elapsed.length > 0 ? Math.round(spentSoFar / elapsed.length) : null;
  return { perDay, total, max, average };
}
