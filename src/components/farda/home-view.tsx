import { ShoppingBasket, Target, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  formatCompact,
  formatNumber,
  formatPercent,
  formatToman,
  persianMonthKey,
  persianMonthLabel,
} from "@/lib/farda/format";
import { createFamilyUsage } from "@/lib/farda/family";
import { futurePrice, savingsPlan } from "@/lib/farda/money";
import { oneOffsOn } from "@/lib/farda/one-off";
import { flowsFor } from "@/lib/farda/stock";
import { useMonthPool, usePlan, useVisibleItems } from "@/lib/farda/store";
import { weekSuggestion } from "@/lib/farda/weekly";
import { weekdayOf, type DayKey } from "@/lib/farda/calendar";
import { todayKey } from "@/lib/farda/calendar";
import { TodayCard } from "./today-card";
import { Help, Sheet } from "./sheet";
import { Card, Delta, MoneyField, Skeleton, Stat, EmptyState } from "./ui";
import { useCountUp } from "./use-count-up";

export function HomeView({
  onOpenGoal,
  onOpenBasket,
  onOpenCalendar,
  onOpenFamily,
}: {
  onOpenGoal: () => void;
  onOpenBasket: () => void;
  onOpenCalendar: () => void;
  onOpenFamily: () => void;
}) {
  const { budget, basket, save, left, paid, discounts } = useMonthPool();
  const setBudget = usePlan((s) => s.setBudget);
  const goals = usePlan((s) => s.goals);
  const activeGoalId = usePlan((s) => s.activeGoalId);
  const householdInflation = usePlan((s) => s.householdInflation);
  const checkIn = usePlan((s) => s.checkIn);
  const undoCheckIn = usePlan((s) => s.undoCheckIn);
  const familyMembers = usePlan((s) => s.familyMembers);
  const items = useVisibleItems();
  const schedules = usePlan((s) => s.schedules);
  const qty = usePlan((s) => s.qty);
  const stockCounts = usePlan((s) => s.stockCounts);
  const purchases = usePlan((s) => s.purchases);
  const oneOffs = usePlan((s) => s.oneOffs);

  const [monthKey, setMonthKey] = useState<string | null>(null);
  const [monthLabel, setMonthLabel] = useState<string | null>(null);
  // Read the clock after mount: the server's date can differ from the device's.
  const [today, setToday] = useState<DayKey | null>(null);
  useEffect(() => {
    setToday(todayKey());
    setMonthKey(persianMonthKey());
    setMonthLabel(persianMonthLabel());
  }, []);

  const goal = goals.find((item) => item.id === activeGoalId) ?? goals[0];
  const plan = goal
    ? savingsPlan(goal.price, goal.annualInflation, goal.months, goal.depositAnnual)
    : null;
  const committed = basket + save;
  const over = left < 0;
  const futureBasket = futurePrice(basket, householdInflation, 12);
  const basketShare = budget > 0 ? (basket / budget) * 100 : 0;
  const futureShare = budget > 0 ? (futureBasket / budget) * 100 : 0;
  const scale = Math.max(budget, committed, 1);
  const basketWidth = (basket / scale) * 100;
  const saveWidth = (save / scale) * 100;
  const [editing, setEditing] = useState(false);
  const shownLeft = useCountUp(Math.abs(left));
  const parts = [
    { label: "سبد", color: "bg-ink", share: basketWidth, value: formatCompact(basket) },
    { label: "پس‌انداز هدف", color: "bg-primary", share: saveWidth, value: formatCompact(save) },
    {
      label: "آزاد",
      color: "bg-muted",
      share: (Math.max(0, left) / scale) * 100,
      value: over ? "—" : formatCompact(left),
    },
  ];
  const companionCount = familyMembers.length;
  const companionItemsCount = useMemo(
    () => familyMembers.reduce((sum, member) => sum + Object.keys(member.schedules).length, 0),
    [familyMembers],
  );
  const weekWhich = today && weekdayOf(today) === 6 ? "next" : "rest";
  const weekPeriodLabel = weekWhich === "next" ? "هفتهٔ بعد" : "این هفته";
  const weekBuyCount = useMemo(() => {
    if (!today) return null;
    const familyUsage = createFamilyUsage(familyMembers);
    const flows = flowsFor({ items, schedules, fixedQty: qty, counts: stockCounts, purchases }).map(
      (flow) => ({
        ...flow,
        usage: (day: DayKey) =>
          flow.usage(day) +
          familyUsage(flow.item.id, day) +
          oneOffsOn(oneOffs, day)
            .filter((use) => use.itemId === flow.item.id)
            .reduce((sum, use) => sum + use.qty, 0),
      }),
    );
    return weekSuggestion(flows, today, weekWhich).length;
  }, [today, familyMembers, items, schedules, qty, stockCounts, purchases, oneOffs, weekWhich]);

  const checked = Boolean(goal && monthKey && goal.checkInKey === monthKey);
  const progress =
    plan && goal && plan.future > 0 ? Math.min(100, (goal.saved / plan.future) * 100) : 0;

  return (
    <div className="grid grid-cols-1 gap-4 pb-16 md:grid-cols-2">
      {today ? (
        <div className="md:col-span-2">
          <TodayCard today={today} onOpenCalendar={onOpenCalendar} />
        </div>
      ) : (
        <div className="md:col-span-2">
          <Skeleton className="h-64" />
        </div>
      )}

      <Card>
        <h2 className="text-title font-bold">بودجه این ماه</h2>
        <p className={`mt-2 text-hero font-extrabold tabular-nums ${over ? "text-danger" : ""}`}>
          {formatCompact(shownLeft)}
        </p>
        <p className={`text-sm ${over ? "font-bold text-danger" : "text-muted"}`}>
          {over ? "جلو افتادی" : "می‌ماند"}
        </p>
        <div
          className="mt-4 flex h-3 overflow-hidden rounded-full bg-line"
          role="img"
          aria-label="تقسیم بودجه بین سبد، پس‌انداز و باقی‌مانده"
        >
          {parts.map((part) => (
            <div
              key={part.label}
              className={`h-full ${part.color}`}
              style={{ width: `${part.share}%` }}
            />
          ))}
        </div>
        <dl className="mt-3 grid grid-cols-3 gap-2">
          {parts.map((part) => (
            <div key={part.label}>
              <dt className="flex items-center gap-1 text-label text-muted">
                <span className={`size-2 rounded-full ${part.color}`} aria-hidden />
                {part.label}
              </dt>
              <dd className="mt-1 text-sm font-bold tabular-nums">{part.value}</dd>
              <dd className="text-label text-muted tabular-nums">
                {formatPercent(Math.round(part.share))}
              </dd>
            </div>
          ))}
        </dl>
        {paid > 0 ? (
          <Help>
            «سبد» اینجا پیش‌بینی است: تا حالا {formatCompact(paid)} خریده‌ای
            {discounts > 0 ? ` (با ${formatCompact(discounts)} تخفیف)` : ""} و باقی سبد برنامه‌ای
            حساب شده.
          </Help>
        ) : null}
        <button
          type="button"
          className="mt-3 min-h-11 w-full rounded-xl border border-line text-sm font-bold text-primary"
          onClick={() => setEditing(true)}
        >
          ویرایش بودجه
        </button>
        <Sheet open={editing} title="ویرایش بودجه" onClose={() => setEditing(false)}>
          <MoneyField
            id="budget"
            label="درآمد یا بودجه‌ای که واقعاً در اختیار داری"
            value={budget}
            onChange={setBudget}
          />
        </Sheet>
      </Card>

      {goal && plan ? (
        <section className="rounded-card bg-primary p-5 text-on-primary">
          <p className="text-sm text-on-primary/80">کنارگذاشت {monthLabel ?? "این ماه"}</p>
          <p className="mt-1 text-4xl font-extrabold leading-tight tabular-nums">
            {formatCompact(plan.monthly)}
          </p>
          <p className="mt-2 text-sm leading-6 text-on-primary/90">
            برای {goal.name}. قیمت روز خرید{" "}
            <span className="font-bold tabular-nums">{formatCompact(plan.future)}</span> است، نه{" "}
            {formatCompact(goal.price)} امروز.
          </p>
          {plan.shortfall > 0 ? (
            <p className="mt-3 text-sm leading-6 text-on-primary/85">
              اگر فقط قیمت امروز را تقسیم کنی، سرِ موعد حدود{" "}
              <span className="font-bold tabular-nums">{formatCompact(plan.shortfall)}</span> کم
              می‌آوری.
            </p>
          ) : null}
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-on-primary/25">
            <div className="h-full bg-on-primary" style={{ width: `${progress}%` }} />
          </div>
          <p className="mt-2 text-xs text-on-primary/80 tabular-nums">
            ثبت‌شده {formatCompact(goal.saved)} از {formatCompact(plan.future)}
          </p>
          <button
            type="button"
            className="mt-4 min-h-11 w-full rounded-xl bg-on-primary px-4 text-sm font-bold text-primary disabled:opacity-70"
            disabled={!monthKey}
            onClick={() => {
              if (!monthKey) return;
              if (checked) undoCheckIn(goal.id, monthKey);
              else checkIn(goal.id, monthKey);
            }}
          >
            {checked ? "برگردان ثبت این ماه" : "این ماه را کنار گذاشتم"}
          </button>
        </section>
      ) : (
        <Card>
          <h2 className="text-lg font-bold">هنوز هدفی نداری</h2>
          <EmptyState
            icon={<Target className="size-6" />}
            text="یک خرید بگذار تا به‌جای قیمت امروز، قیمت روز خرید را قسط کنیم."
            action={
              <button
                type="button"
                className="min-h-11 rounded-xl bg-primary px-4 text-sm font-bold text-on-primary"
                onClick={onOpenGoal}
              >
                تعریف هدف خرید
              </button>
            }
          />
        </Card>
      )}

      <div className="grid grid-cols-1 gap-3 md:col-span-2 md:grid-cols-2">
        <button
          type="button"
          onClick={onOpenFamily}
          className="flex min-h-14 w-full items-center gap-3 rounded-card border border-line bg-surface px-4 py-2.5 text-start transition-colors hover:border-primary/50"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <Users className="size-5" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold">همراهان</span>
            <span className="block text-xs text-muted tabular-nums">
              {companionCount === 0
                ? "هنوز همراهی ثبت نشده · موجودی مشترک"
                : `${formatNumber(companionCount)} همراه · ${
                    companionItemsCount > 0
                      ? `${formatNumber(companionItemsCount)} قلم در برنامه مشترک`
                      : "بدون برنامه مصرف"
                  }`}
            </span>
          </span>
          <span className="shrink-0 text-xs font-bold text-primary">
            {companionCount === 0 ? "افزودن" : "مدیریت"}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenBasket}
          className="flex min-h-14 w-full items-center gap-3 rounded-card border border-line bg-surface px-4 py-2.5 text-start transition-colors hover:border-primary/50"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <ShoppingBasket className="size-5" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold">موجودی و خرید هفته</span>
            <span className="block text-xs text-muted tabular-nums">
              {weekBuyCount === null
                ? "در حال بررسی..."
                : weekBuyCount > 0
                  ? `${formatNumber(weekBuyCount)} جنس برای خرید ${weekPeriodLabel}${companionCount > 0 ? " (مشترک با همراهان)" : ""}`
                  : `موجودی ${weekPeriodLabel} کافی است`}
            </span>
          </span>
          <span className="shrink-0 text-xs font-bold text-primary">مشاهده</span>
        </button>
      </div>

      <Card className="md:col-span-2">
        <h2 className="text-title font-bold">سبد همین خانه، سال بعد</h2>
        <p className="mt-1 text-label text-muted">
          با تورم رسمی {formatPercent(householdInflation)} و همین بودجه
        </p>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Stat
            label="امروز"
            value={formatCompact(basket)}
            delta={
              <span className="text-label text-muted">{formatPercent(basketShare)} بودجه</span>
            }
          />
          <Stat
            label="۱۲ ماه بعد"
            value={formatCompact(futureBasket)}
            delta={
              <span className="text-label text-muted">
                {formatPercent(futureShare)} بودجه امروز
              </span>
            }
          />
        </div>
        <div className="mt-3">
          <Delta value={Math.round(futureBasket - basket)}>
            {formatToman(Math.abs(Math.round(futureBasket - basket)))} در ماه
            {basket > 0
              ? ` (${formatPercent((Math.abs(futureBasket - basket) / basket) * 100)})`
              : ""}
          </Delta>
        </div>
      </Card>
    </div>
  );
}
