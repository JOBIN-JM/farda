import { CalendarCheck, CalendarPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import {
  WEEKDAY_LETTERS,
  monthDaysOfKey,
  monthKeyOf,
  shiftMonthKey,
  todayKey,
  weekdayOf,
  type DayKey,
} from "@/lib/farda/calendar";
import {
  formatCompact,
  formatDayLabel,
  formatDecimal,
  formatNumber,
  monthLabelFromKey,
  parseDecimal,
} from "@/lib/farda/format";
import { monthBudgets } from "@/lib/farda/budget";
import { priceOf, type CatalogItem } from "@/lib/farda/catalog";
import { groupItems } from "@/lib/farda/category-groups";
import { buildOneOff, type OneOffUse } from "@/lib/farda/one-off";
import { calendarSummary } from "@/lib/farda/calendar-summary";
import { splitDayUse } from "@/lib/farda/day-plan";
import type { FamilyMember } from "@/lib/farda/family";
import { qtyOn, scheduledDays, toggleDay, type Schedule } from "@/lib/farda/schedule";
import { useEffectiveOverrides, useMonthPool, usePlan, useVisibleItems } from "@/lib/farda/store";
import { DayBudgetCard } from "./day-budget-card";
import { CATEGORY_COLORS } from "./item-picker";
import { Card, Stat, EmptyState } from "./ui";

const MAX_DOTS = 3;

/** An amount used on one day for an item that has no repeat schedule. */
function OneOffForm({
  item,
  day,
  price,
  onSave,
  onCancel,
}: {
  item: CatalogItem;
  day: DayKey;
  price: number;
  onSave: (qty: number) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState("");
  const portion = item.portion;
  const parsed: number | null = parseDecimal(text);
  const qty = text.trim() === "" || parsed === null ? Number.NaN : parsed;
  const use = buildOneOff(item, { day, qty }, "preview");
  if (!portion) return null;
  const units = use ? use.qty / portion.perUnit : 0;
  const inputId = `oneoff-${item.id}`;
  return (
    <form
      className="mt-2 flex flex-col gap-2 rounded-xl bg-bg p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (use) onSave(use.qty);
      }}
    >
      <label htmlFor={inputId} className="text-sm text-muted">
        چقدر مصرف کردی؟
      </label>
      <span className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 focus-within:border-primary">
        <input
          id={inputId}
          autoFocus
          inputMode="decimal"
          placeholder="۰"
          className="min-h-11 w-full min-w-0 bg-transparent py-2 text-base text-ink tabular-nums outline-none"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <span className="shrink-0 text-sm text-muted">{portion.label}</span>
      </span>
      <p className="text-xs leading-5 text-muted tabular-nums" aria-live="polite">
        {use
          ? `حدود ${formatDecimal(units, 2)} ${item.unit} ≈ ${formatCompact(Math.round(units * price))}. فقط برای همین روز ثبت می‌شود و به نیاز این ماه اضافه می‌شود.`
          : `مقدار را به ${portion.label} وارد کن.`}
      </p>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!use}
          className="min-h-11 flex-1 rounded-xl bg-primary text-sm font-bold text-on-primary disabled:opacity-40"
        >
          ثبت مصرف
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-11 rounded-xl border border-line bg-surface px-4 text-sm font-bold"
        >
          انصراف
        </button>
      </div>
    </form>
  );
}

/**
 * What is used on one day. Only what is planned for that day (scheduled items and amounts already logged for it)
 * is listed. Everything else sits behind "did you use something else?", split by category: a scheduled item
 * can be added for this day, any other item gets an amount.
 */
function PlannedUseCard({
  items,
  schedules,
  days,
  selected,
  oneOffs,
  familyMembers,
  priceFor,
  onToggle,
  onAddOneOff,
  onRemoveOneOff,
  onOpenBasket,
}: {
  items: CatalogItem[];
  schedules: Record<string, Schedule>;
  days: DayKey[];
  selected: DayKey;
  oneOffs: OneOffUse[];
  familyMembers: FamilyMember[];
  priceFor: (item: CatalogItem) => number;
  onToggle: (id: string, schedule: Schedule) => void;
  onAddOneOff: (itemId: string, qty: number) => void;
  onRemoveOneOff: (id: string) => void;
  onOpenBasket: () => void;
}) {
  const [showOthers, setShowOthers] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const day = splitDayUse(items, schedules, days, selected, oneOffs);
  const { planned, others, unscheduled } = day;
  const hasSchedules = planned.length > 0 || others.length > 0;
  const nothingPlanned = planned.length === 0 && day.oneOffs.length === 0;
  const itemById = new Map(items.map((item) => [item.id, item]));
  const companionUses = familyMembers
    .map((member) => ({
      member,
      rows: Object.entries(member.schedules)
        .flatMap(([itemId, schedule]) => {
          const item = itemById.get(itemId);
          if (!item?.portion || !scheduledDays(schedule, days).includes(selected)) return [];
          return [{ item, qty: qtyOn(schedule, selected) }];
        }),
    }))
    .filter((entry) => entry.rows.length > 0);
  const otherById = new Map(others.map((row) => [row.item.id, row]));
  const groups = groupItems([...others.map((row) => row.item), ...unscheduled]);
  const optionCount = others.length + unscheduled.length;
  const dot = (item: CatalogItem) => (
    <span
      aria-hidden="true"
      className="size-2 shrink-0 rounded-full"
      style={{ backgroundColor: CATEGORY_COLORS[item.category].solid }}
    />
  );
  const cost = (item: CatalogItem, qty: number) =>
    item.portion ? (
      <span className="ms-auto shrink-0 text-sm font-bold tabular-nums">
        {formatCompact(Math.round((qty / item.portion.perUnit) * priceFor(item)))}
      </span>
    ) : null;

  return (
    <Card>
      <h3 className="text-sm font-bold">مصرف برنامه‌ریزی‌شده {formatDayLabel(selected)}</h3>

      {!hasSchedules ? (
        <EmptyState
          icon={<CalendarPlus className="size-6" />}
          text="هنوز برای هیچ جنسی برنامه تکرار نگذاشتی. مثلاً بگو تخم‌مرغ شنبه، یکشنبه و چهارشنبه مصرف می‌شود تا اینجا روز به روز ببینی چه چیزی قرار است مصرف شود."
          action={
            <button
              type="button"
              onClick={onOpenBasket}
              className="min-h-11 rounded-xl bg-primary px-4 text-sm font-bold text-on-primary"
            >
              رفتن به سبد
            </button>
          }
        />
      ) : nothingPlanned ? (
        <EmptyState
          icon={<CalendarCheck className="size-6" />}
          text="برای این روز مصرف برنامه‌ریزی‌شده‌ای نداری."
        />
      ) : null}

      {!nothingPlanned ? (
        <ul className="mt-2 flex flex-col">
          {planned.map((row) => (
            <li
              key={row.item.id}
              className="flex items-center justify-between gap-3 border-b border-line py-2 last:border-b-0"
            >
              {dot(row.item)}
              <div className="min-w-0 flex-1">
                <p className="min-w-0 break-words text-sm font-bold">{row.item.name}</p>
                <p className="text-xs text-muted tabular-nums">
                  {formatNumber(row.qty)} {row.item.portion?.label}
                  {row.extra ? " · یک‌باره" : ""}
                </p>
              </div>
              {cost(row.item, row.qty)}
              <button
                type="button"
                onClick={() => onToggle(row.item.id, row.schedule)}
                className="min-h-11 shrink-0 rounded-xl border border-line bg-bg px-3 text-xs font-bold"
              >
                این روز نباشد
              </button>
            </li>
          ))}
          {day.oneOffs.map(({ use, item }) => (
            <li
              key={use.id}
              className="flex items-center justify-between gap-3 border-b border-line py-2 last:border-b-0"
            >
              {dot(item)}
              <div className="min-w-0 flex-1">
                <p className="min-w-0 break-words text-sm font-bold">{item.name}</p>
                <p className="text-xs text-muted tabular-nums">
                  {formatNumber(use.qty)} {item.portion?.label} · یک‌باره
                </p>
              </div>
              {cost(item, use.qty)}
              <button
                type="button"
                onClick={() => onRemoveOneOff(use.id)}
                className="min-h-11 shrink-0 rounded-xl border border-line bg-bg px-3 text-xs font-bold"
              >
                این روز نباشد
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {optionCount > 0 ? (
        <div className="mt-2 border-t border-line pt-2">
          <button
            type="button"
            aria-expanded={showOthers}
            onClick={() => setShowOthers((open) => !open)}
            className="flex min-h-11 w-full items-center justify-between gap-3 text-start text-sm font-bold text-primary"
          >
            <span>
              مورد دیگری هم مصرف کردی؟{" "}
              <span className="tabular-nums">({formatNumber(optionCount)})</span>
            </span>
            <ChevronDown
              className={`size-5 shrink-0 transition-transform ${showOthers ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>
          {showOthers ? (
            <div className="flex flex-col gap-3">
              <p className="text-xs leading-5 text-muted">
                اگر این روز چیز دیگری هم مصرف کردی، اضافه‌اش کن. فقط همین روز عوض می‌شود.
              </p>
              {groups.map((group) => {
                const colors = CATEGORY_COLORS[group.id];
                return (
                  <section key={group.id}>
                    <h4
                      className="flex items-center gap-2 text-xs font-bold"
                      style={{ color: colors.solid }}
                    >
                      <span
                        aria-hidden="true"
                        className="size-2 rounded-full"
                        style={{ backgroundColor: colors.solid }}
                      />
                      {group.label}
                    </h4>
                    <ul className="mt-1 flex flex-col">
                      {group.items.map((item) => {
                        const row = otherById.get(item.id);
                        return (
                          <li key={item.id} className="border-b border-line py-2 last:border-b-0">
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <p className="min-w-0 break-words text-sm font-bold text-muted">
                                  {item.name}
                                </p>
                                <p className="text-xs text-muted tabular-nums">
                                  {row
                                    ? `${row.skipped ? "برای این روز حذف شده · " : ""}${formatNumber(row.qty)} ${item.portion?.label}`
                                    : "برنامه تکرار ندارد"}
                                </p>
                              </div>
                              <button
                                type="button"
                                aria-expanded={row ? undefined : addingId === item.id}
                                onClick={() =>
                                  row
                                    ? onToggle(item.id, row.schedule)
                                    : setAddingId(addingId === item.id ? null : item.id)
                                }
                                className="min-h-11 shrink-0 rounded-xl border border-primary px-3 text-xs font-bold text-primary"
                              >
                                {row?.skipped ? "برگردان" : "این را هم اضافه کن"}
                              </button>
                            </div>
                            {!row && addingId === item.id ? (
                              <OneOffForm
                                item={item}
                                day={selected}
                                price={priceFor(item)}
                                onSave={(qty) => {
                                  onAddOneOff(item.id, qty);
                                  setAddingId(null);
                                }}
                                onCancel={() => setAddingId(null)}
                              />
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}

      {hasSchedules || optionCount > 0 ? (
        <p className="mt-2 text-xs leading-5 text-muted">
          تغییر یک روز فقط همان روز را عوض می‌کند و جمع سبد این ماه را به‌روز می‌کند.
        </p>
      ) : null}

      {familyMembers.length > 0 ? (
        <div className="mt-3 border-t border-line pt-3">
          <h4 className="text-xs font-bold text-muted">برنامه همراهان در این روز</h4>
          {companionUses.length > 0 ? (
            <ul className="mt-2 flex flex-col gap-2">
              {companionUses.map(({ member, rows }) => (
                <li key={member.id} className="rounded-xl bg-bg px-3 py-2">
                  <p className="text-xs font-bold text-primary">{member.name}</p>
                  <ul className="mt-1 flex flex-col gap-1">
                    {rows.map(({ item, qty }) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-2 text-xs tabular-nums"
                      >
                        <span className="min-w-0 break-words font-bold text-ink">{item.name}</span>
                        <span className="shrink-0 text-muted">
                          {formatNumber(qty)} {item.portion?.label}
                        </span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1.5 text-xs leading-5 text-muted">
              همراهان برای این روز مصرف برنامه‌ریزی‌شده‌ای ندارند.
            </p>
          )}
        </div>
      ) : null}
    </Card>
  );
}

/** Month view of what is planned to be consumed each day, with per-day skip / add. */
export function CalendarView({ onOpenBasket }: { onOpenBasket: () => void }) {
  const schedules = usePlan((s) => s.schedules);
  const allItems = useVisibleItems();
  const setSchedule = usePlan((s) => s.setSchedule);
  const expenses = usePlan((s) => s.expenses);
  const addExpense = usePlan((s) => s.addExpense);
  const updateExpense = usePlan((s) => s.updateExpense);
  const removeExpense = usePlan((s) => s.removeExpense);
  const oneOffs = usePlan((s) => s.oneOffs);
  const addOneOff = usePlan((s) => s.addOneOff);
  const removeOneOff = usePlan((s) => s.removeOneOff);
  const overrides = useEffectiveOverrides();
  const feedPrices = usePlan((s) => s.feed?.prices);
  const familyMembers = usePlan((s) => s.familyMembers);
  const { left: pool } = useMonthPool();
  const [today] = useState(() => todayKey());
  const [monthKey, setMonthKey] = useState(() => monthKeyOf(today));
  const [picked, setPicked] = useState<DayKey>(today);
  const [detailsOpen, setDetailsOpen] = useState(true);

  const days = useMemo(() => monthDaysOfKey(monthKey), [monthKey]);
  const selected = days.includes(picked) ? picked : days[0];

  const monthOneOffs = useMemo(
    () => oneOffs.filter((use) => use.day >= days[0] && use.day <= days[days.length - 1]),
    [oneOffs, days],
  );

  // For each day, how many items are consumed on it: scheduled ones and amounts logged for that day.
  const perDay = useMemo(() => {
    const map = new Map<DayKey, number>();
    for (const item of allItems) {
      const schedule = schedules[item.id];
      if (!schedule || !item.portion) continue;
      for (const day of scheduledDays(schedule, days)) map.set(day, (map.get(day) ?? 0) + 1);
    }
    for (const use of monthOneOffs) map.set(use.day, (map.get(use.day) ?? 0) + 1);
    return map;
  }, [schedules, allItems, days, monthOneOffs]);

  // Day keys are ISO strings, so a plain string comparison finds this month's expenses.
  const monthExpenses = useMemo(
    () =>
      expenses.filter((expense) => expense.day >= days[0] && expense.day <= days[days.length - 1]),
    [expenses, days],
  );
  const isCurrentMonth = monthKey === monthKeyOf(today);
  const budgets = useMemo(
    () => (isCurrentMonth ? monthBudgets(pool, days, monthExpenses) : null),
    [isCurrentMonth, pool, days, monthExpenses],
  );
  const spentDays = useMemo(
    () => new Set(monthExpenses.map((expense) => expense.day)),
    [monthExpenses],
  );

  const summary = calendarSummary(monthExpenses, days, today);

  function goToMonth(delta: number) {
    const next = shiftMonthKey(monthKey, delta);
    const nextDays = monthDaysOfKey(next);
    setMonthKey(next);
    setPicked(nextDays.includes(today) ? today : nextDays[0]);
    setDetailsOpen(true);
  }

  function goToToday() {
    setMonthKey(monthKeyOf(today));
    setPicked(today);
    setDetailsOpen(true);
  }

  return (
    <div className="flex flex-col gap-4 pb-16">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label="ماه قبل"
          onClick={() => goToMonth(-1)}
          className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface"
        >
          <ChevronRight className="size-5" aria-hidden="true" />
        </button>
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-xl font-extrabold" aria-live="polite">
            {monthLabelFromKey(monthKey)}
          </h2>
          {!isCurrentMonth ? (
            <button
              type="button"
              onClick={goToToday}
              className="min-h-9 shrink-0 rounded-full border border-primary/40 bg-primary-soft px-3 text-xs font-bold text-primary"
            >
              امروز
            </button>
          ) : null}
        </div>
        <button
          type="button"
          aria-label="ماه بعد"
          onClick={() => goToMonth(1)}
          className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface"
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </button>
      </div>

      <Card>
        <div className="grid grid-cols-2 gap-3">
          <Stat label="جمع خرج ماه" value={formatCompact(summary.total)} />
          <Stat
            label="میانگین روزانه"
            value={summary.average === null ? "—" : formatCompact(summary.average)}
          />
        </div>
      </Card>

      <div>
        <div
          className="mb-1 grid grid-cols-7 gap-1 text-center text-xs font-bold text-muted"
          aria-hidden="true"
        >
          {WEEKDAY_LETTERS.map((letter) => (
            <span key={letter}>{letter}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: weekdayOf(days[0]) }, (_, i) => (
            <span key={`blank-${i}`} aria-hidden="true" />
          ))}
          {days.map((day, index) => {
            const count = perDay.get(day) ?? 0;
            const hasSpending = spentDays.has(day);
            const overspent = (budgets?.[index].overspent ?? 0) > 0;
            const isSelected = day === selected;
            const isToday = day === today;
            return (
              <button
                key={day}
                type="button"
                aria-pressed={isSelected && detailsOpen}
                aria-label={`${formatDayLabel(day)}${isToday ? "، امروز" : ""}، ${
                  count > 0 ? `${formatNumber(count)} مورد مصرف` : "بدون مصرف برنامه‌ریزی‌شده"
                }${hasSpending ? (overspent ? "، خرج بیشتر از بودجه" : "، خرج ثبت شده") : ""}`}
                onClick={() => {
                  if (day === selected) {
                    setDetailsOpen((open) => !open);
                  } else {
                    setPicked(day);
                    setDetailsOpen(true);
                  }
                }}
                className={`${isToday ? "ring-2 ring-primary ring-offset-1 ring-offset-bg" : ""} flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl border text-sm font-bold tabular-nums transition-colors ${
                  isSelected && detailsOpen
                    ? "border-primary bg-primary text-on-primary"
                    : isSelected
                      ? "border-primary bg-primary-soft text-primary"
                      : isToday
                        ? "border-primary bg-surface text-primary"
                        : "border-line bg-surface text-ink"
                }`}
              >
                {formatNumber(index + 1)}
                <span className="flex h-1.5 items-center gap-0.5" aria-hidden="true">
                  {Array.from({ length: Math.min(count, MAX_DOTS) }, (_, i) => (
                    <span key={i} className="size-1.5 rounded-full bg-current opacity-70" />
                  ))}
                </span>
                {/* The bar's length follows the day's spending, relative to the month's highest. */}
                <span className="flex h-1 w-6 justify-center" aria-hidden="true">
                  {hasSpending ? (
                    <span
                      className={`h-full rounded-full ${overspent && !(isSelected && detailsOpen) ? "bg-danger" : "bg-current"}`}
                      style={{
                        width: `${30 + 70 * ((summary.perDay.get(day) ?? 0) / (summary.max || 1))}%`,
                      }}
                    />
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {detailsOpen ? (
        <>
      <DayBudgetCard
        key={`budget-${selected}`}
        day={selected}
        today={today}
        budget={budgets ? budgets[days.indexOf(selected)] : null}
        expenses={monthExpenses.filter((expense) => expense.day === selected)}
        onAdd={(amount, note) => addExpense({ day: selected, amount, note })}
        onUpdate={(id, amount, note, day) => updateExpense(id, { amount, note, day })}
        onRemove={removeExpense}
      />

      <PlannedUseCard
        key={`planned-${selected}`}
        items={allItems}
        schedules={schedules}
        days={days}
        selected={selected}
        oneOffs={monthOneOffs}
        familyMembers={familyMembers}
        priceFor={(item) => priceOf(item, overrides, feedPrices)}
        onToggle={(id, schedule) => setSchedule(id, toggleDay(schedule, selected, days))}
        onAddOneOff={(itemId, qty) => addOneOff({ itemId, day: selected, qty })}
        onRemoveOneOff={removeOneOff}
        onOpenBasket={onOpenBasket}
      />
        </>
      ) : (
        <p className="text-center text-xs leading-5 text-muted">
          برای دیدن جزئیات {formatDayLabel(selected)} دوباره روی همان روز بزن، یا روز دیگری را انتخاب کن.
        </p>
      )}
    </div>
  );
}
