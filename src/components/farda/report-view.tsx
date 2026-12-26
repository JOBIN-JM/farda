import { CalendarDays, ReceiptText, ShoppingBasket, Target } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  Cell,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { INFLATION_PRESETS, basketTotal, categoryTotals } from "@/lib/farda/catalog";
import {
  PERSIAN_MONTHS,
  formatCompact,
  formatDecimal,
  formatPercent,
  formatToman,
  monthLabelFromKey,
  persianMonthKey,
} from "@/lib/farda/format";
import { averageSpend, lineTotal, monthRows } from "@/lib/farda/history";
import { futurePrice, savingsPlan } from "@/lib/farda/money";
import { useEffectiveOverrides, useMonthlyQty, usePlan, useVisibleItems } from "@/lib/farda/store";
import { Card, Delta, Stat, EmptyState } from "./ui";

const HORIZONS = [6, 12, 18] as const;
/** Chart ranges in months; 0 means every month. */
const RANGES = [
  { months: 6, label: "۶ ماه" },
  { months: 12, label: "۱۲ ماه" },
  { months: 0, label: "همه" },
] as const;

const SERIES = [
  { key: "basket", label: "سبد", color: "var(--color-primary)" },
  { key: "extras", label: "خرج روزانه", color: "var(--color-muted)" },
  { key: "saved", label: "کنارگذاشت", color: "var(--color-primary-soft)" },
] as const;

function shortMonthName(key: string): string {
  return PERSIAN_MONTHS[Number(key.split("-")[1]) - 1] ?? key;
}

export function ReportView() {
  const monthly = useMonthlyQty();
  const items = useVisibleItems();
  const priceOverrides = useEffectiveOverrides();
  const feedPrices = usePlan((s) => s.feed?.prices);
  const history = usePlan((s) => s.history);
  const expenses = usePlan((s) => s.expenses);
  const budget = usePlan((s) => s.budget);
  const goals = usePlan((s) => s.goals);
  const householdInflation = usePlan((s) => s.householdInflation);
  const setHouseholdInflation = usePlan((s) => s.setHouseholdInflation);
  const reset = usePlan((s) => s.reset);
  const [confirmReset, setConfirmReset] = useState(false);
  const [currentMonth, setCurrentMonth] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [openMonth, setOpenMonth] = useState<string | null>(null);
  const [range, setRange] = useState<number>(6);
  const [selectedBar, setSelectedBar] = useState<string | null>(null);
  useEffect(() => {
    setCurrentMonth(persianMonthKey());
    setMounted(true);
    setReduceMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  const basket = basketTotal(monthly, priceOverrides, feedPrices, items);
  const categories = categoryTotals(monthly, priceOverrides, feedPrices, items);
  const rows = monthRows(history, expenses);
  const average = averageSpend(rows);
  // `rows` is newest first. In this right-to-left app the oldest month sits at the right, so the
  // chart (drawn left to right) keeps newest first and the eye reads it right to left.
  const chart = useMemo(
    () =>
      rows.slice(0, range || rows.length).map((row) => ({
        key: row.key,
        label: shortMonthName(row.key),
        basket: row.basket ?? 0,
        extras: row.extras,
        saved: row.saved,
      })),
    [rows, range],
  );
  const thisMonth = rows.find((row) => row.key === currentMonth);
  const previous = rows.find((row) => currentMonth !== null && row.key < currentMonth);
  const change = thisMonth && previous ? thisMonth.total - previous.total : null;
  const picked = chart.find((row) => row.key === selectedBar) ?? chart[0];
  const detailRows = rows.filter((row) => (history[row.key]?.items?.length ?? 0) > 0);
  const maxCategory = Math.max(...categories.map((item) => item.total), 1);
  const save = goals.reduce(
    (sum, goal) =>
      sum + savingsPlan(goal.price, goal.annualInflation, goal.months, goal.depositAnnual).monthly,
    0,
  );

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-xl font-extrabold">گزارش</h2>
        <p className="mt-1 text-sm leading-6 text-muted">
          خرج امروز یک طرف، فشاری که تورم به ماه‌های بعد می‌آورد طرف دیگر.
        </p>
      </div>

      <Card>
        <div className="grid grid-cols-3 gap-2 [&_.text-figure]:text-title">
          <Stat label="خرج این ماه" value={thisMonth ? formatCompact(thisMonth.total) : "—"} />
          <Stat label="میانگین ماهانه" value={rows.length > 0 ? formatCompact(average) : "—"} />
          <Stat
            label="نسبت به ماه قبل"
            value={
              change === null ? (
                "—"
              ) : (
                <Delta value={change}>{formatCompact(Math.abs(change))}</Delta>
              )
            }
          />
        </div>
      </Card>

      {mounted && chart.length > 0 ? (
        <Card>
          <h3 className="text-sm font-bold">نمودار خرج ماه‌به‌ماه</h3>
          <p className="mt-1 text-xs text-muted">از راست، ماه‌های قدیمی‌تر. به چپ، ماه جاری.</p>
          <div
            className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-bg p-1"
            role="group"
            aria-label="بازه نمودار"
          >
            {RANGES.map((option) => (
              <button
                key={option.months}
                type="button"
                aria-pressed={range === option.months}
                onClick={() => setRange(option.months)}
                className={`min-h-11 rounded-lg text-sm font-bold ${range === option.months ? "bg-surface text-primary shadow-sm" : "text-muted"}`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="mt-3 overflow-x-auto" dir="ltr">
            <div className="h-52 w-full" style={{ minWidth: chart.length * 32 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chart}
                  margin={{ top: 24, right: 16, left: 16, bottom: 0 }}
                  onClick={(state) => {
                    if (typeof state?.activeLabel === "string") setSelectedBar(state.activeLabel);
                  }}
                >
                  <defs>
                    <linearGradient id="bar-basket" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="var(--color-primary)" />
                      <stop offset="1" stopColor="var(--color-primary)" stopOpacity={0.75} />
                    </linearGradient>
                  </defs>
                  <XAxis
                    dataKey="key"
                    tickFormatter={shortMonthName}
                    tick={{ fill: "var(--color-muted)", fontSize: 11 }}
                    axisLine={{ stroke: "var(--color-line)" }}
                    tickLine={false}
                    interval={range === 6 ? 0 : "preserveStartEnd"}
                  />
                  <YAxis hide />
                  <Tooltip
                    cursor={{ fill: "var(--color-bg)" }}
                    formatter={(value, name) => [formatToman(Number(value ?? 0)), String(name)]}
                    labelFormatter={(key) =>
                      typeof key === "string" ? monthLabelFromKey(key) : ""
                    }
                    contentStyle={{
                      background: "var(--color-surface)",
                      border: "1px solid var(--color-line)",
                      borderRadius: "var(--radius-card)",
                      boxShadow: "var(--shadow-card)",
                      fontSize: 12,
                      direction: "rtl",
                    }}
                  />
                  {SERIES.map((series) => (
                    <Bar
                      key={series.key}
                      dataKey={series.key}
                      name={series.label}
                      stackId="month"
                      fill={series.key === "basket" ? "url(#bar-basket)" : series.color}
                      stroke={series.key === "saved" ? "var(--color-primary)" : undefined}
                      strokeWidth={series.key === "saved" ? 1 : 0}
                      radius={[6, 6, 0, 0]}
                      maxBarSize={56}
                      isAnimationActive={!reduceMotion}
                    >
                      {chart.map((row) => (
                        <Cell key={row.key} fillOpacity={row.key === picked?.key ? 1 : 0.45} />
                      ))}
                    </Bar>
                  ))}
                  {picked ? (
                    <ReferenceDot
                      x={picked.key}
                      y={picked.basket + picked.extras + picked.saved}
                      r={0}
                      ifOverflow="extendDomain"
                      label={{
                        value: formatCompact(picked.basket + picked.extras + picked.saved),
                        position: "top",
                        fill: "var(--color-ink)",
                        fontSize: 11,
                      }}
                    />
                  ) : null}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            {SERIES.map((series) => (
              <li key={series.key} className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="inline-block h-2.5 w-2.5 rounded-sm"
                  style={{
                    background: series.color,
                    border: series.key === "saved" ? "1px solid var(--color-primary)" : undefined,
                  }}
                />
                {series.label}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card>
        <h3 className="text-sm font-bold">خرج ماه‌به‌ماه</h3>
        <p className="mt-1 text-xs leading-5 text-muted">
          جمع سبد، خرج‌هایی که روزبه‌روز ثبت کردی و مبلغی که کنار گذاشتی. ماه جاری با هر تغییر
          به‌روز می‌شود و وقتی ماه تمام شد ثابت می‌ماند.
        </p>
        {rows.length === 0 ? (
          <EmptyState icon={<CalendarDays className="size-6" />} text="هنوز ماهی ثبت نشده." />
        ) : (
          <div className="mt-3">
            <div className="sticky top-16 z-[1] flex justify-between border-b border-line bg-surface py-2 text-label font-bold text-muted">
              <span>ماه</span>
              <span>جمع خرج</span>
            </div>
            <ul>
              {rows.map((row) => (
                <li
                  key={row.key}
                  className="flex items-start justify-between gap-3 border-b border-line py-3 last:border-b-0"
                >
                  <div className="min-w-0 text-sm">
                    <span className="font-bold">{monthLabelFromKey(row.key)}</span>
                    {row.key === currentMonth ? (
                      <span className="mr-2 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold text-primary">
                        جاری
                      </span>
                    ) : null}
                    <span className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted tabular-nums">
                      {row.basket !== null ? <span>سبد {formatCompact(row.basket)}</span> : null}
                      {row.paid !== undefined ? (
                        <span>خرید واقعی {formatCompact(row.paid)}</span>
                      ) : null}
                      {row.discounts ? <span>تخفیف {formatCompact(row.discounts)}</span> : null}
                      {row.planned !== undefined ? (
                        <span>برنامه {formatCompact(row.planned)}</span>
                      ) : null}
                      {row.extras > 0 ? <span>خرج روزانه {formatCompact(row.extras)}</span> : null}
                      <span>
                        {row.saved > 0
                          ? `کنارگذاشت ${formatCompact(row.saved)}`
                          : "کنارگذاشت ثبت نشده"}
                      </span>
                    </span>
                  </div>
                  <span className="shrink-0 font-extrabold tabular-nums">
                    {formatCompact(row.total)}
                  </span>
                </li>
              ))}
            </ul>
            {rows.length > 1 ? (
              <p className="flex justify-between border-t border-line py-3 text-sm font-bold text-muted">
                <span>میانگین ماهانه</span>
                <span className="tabular-nums">{formatCompact(average)}</span>
              </p>
            ) : null}
          </div>
        )}
      </Card>

      <Card>
        <h3 className="text-sm font-bold">خلاصه خرید هر ماه</h3>
        <p className="mt-1 text-xs leading-5 text-muted">
          اقلام سبد هر ماه با قیمتی که همان ماه به‌کار رفت. از این به بعد ثبت می‌شود؛ ماه‌های قبلی
          فقط جمع دارند.
        </p>
        {detailRows.length === 0 ? (
          <EmptyState
            icon={<ReceiptText className="size-6" />}
            text="هنوز ماهی با جزئیات سبد ثبت نشده."
          />
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {detailRows.map((row) => {
              const lines = history[row.key]?.items ?? [];
              const open = (openMonth ?? detailRows[0].key) === row.key;
              const panelId = `month-lines-${row.key}`;
              return (
                <li key={row.key} className="rounded-xl bg-bg">
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={panelId}
                    onClick={() => setOpenMonth(open ? "" : row.key)}
                    className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-right"
                  >
                    <span className="text-sm font-bold">
                      {monthLabelFromKey(row.key)}
                      {row.key === currentMonth ? (
                        <span className="mr-2 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold text-primary">
                          جاری
                        </span>
                      ) : null}
                      <span className="mt-0.5 block text-xs font-normal text-muted">
                        {lines.length.toLocaleString("fa-IR")} قلم
                      </span>
                    </span>
                    <span className="text-sm font-extrabold tabular-nums">
                      {formatCompact(row.basket ?? 0)}
                      <span aria-hidden="true" className="mr-2 text-muted">
                        {open ? "▴" : "▾"}
                      </span>
                    </span>
                  </button>
                  {open ? (
                    <ul id={panelId} className="border-t border-line px-3 pb-2">
                      {lines.map((line) => (
                        <li
                          key={line.id}
                          className="flex items-start justify-between gap-3 py-2 text-sm"
                        >
                          <div className="min-w-0">
                            <p className="font-bold">{line.name}</p>
                            <p className="mt-0.5 text-xs text-muted tabular-nums">
                              {formatDecimal(line.qty, 2)} {line.unit} × {formatToman(line.price)}
                            </p>
                          </div>
                          <p className="shrink-0 font-bold tabular-nums">
                            {formatCompact(lineTotal(line))}
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <h2 className="mt-2 text-title font-extrabold">سبد و آینده</h2>

      <Card>
        <h3 className="text-sm font-bold">سبد به تفکیک</h3>
        {categories.length === 0 ? (
          <EmptyState
            icon={<ShoppingBasket className="size-6" />}
            text="هنوز مقداری برای سبد نگذاشتی."
          />
        ) : (
          <ul className="mt-4 flex flex-col gap-3">
            {categories.map((category) => (
              <li key={category.id}>
                <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-bold">{category.label}</span>
                  <span className="tabular-nums text-muted">{formatToman(category.total)}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-line">
                  <div
                    className="h-full rounded-full bg-ink"
                    style={{ width: `${(category.total / maxCategory) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-sm tabular-nums">
          جمع سبد {formatCompact(basket)}
          {budget > 0 ? ` · ${formatPercent((basket / budget) * 100)} بودجه` : ""}
        </p>
      </Card>

      <Card>
        <h3 className="text-sm font-bold">تورم روی همین سبد</h3>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {INFLATION_PRESETS.map((preset) => {
            const active = householdInflation === preset.rate;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setHouseholdInflation(preset.rate)}
                className={`min-h-11 rounded-xl px-3 text-sm font-bold ${
                  active ? "bg-primary text-on-primary" : "bg-bg text-ink"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
        <ul className="mt-4 flex flex-col gap-2">
          {HORIZONS.map((months) => {
            const future = futurePrice(basket, householdInflation, months);
            const extra = Math.max(0, future - basket);
            return (
              <li
                key={months}
                className="flex items-center justify-between gap-3 rounded-xl bg-bg px-3 py-3"
              >
                <div>
                  <p className="text-sm font-bold">{months.toLocaleString("fa-IR")} ماه بعد</p>
                  <p className="mt-1 text-xs text-muted tabular-nums">
                    {formatCompact(extra)} گران‌تر از امروز
                  </p>
                </div>
                <p className="text-base font-extrabold tabular-nums">{formatCompact(future)}</p>
              </li>
            );
          })}
        </ul>
      </Card>

      <Card>
        <h3 className="text-sm font-bold">پس‌انداز هدف‌ها</h3>
        {goals.length === 0 ? (
          <EmptyState icon={<Target className="size-6" />} text="هدفی تعریف نشده." />
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {goals.map((goal) => {
              const plan = savingsPlan(
                goal.price,
                goal.annualInflation,
                goal.months,
                goal.depositAnnual,
              );
              const share = budget > 0 ? (plan.monthly / budget) * 100 : 0;
              return (
                <li key={goal.id} className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-bold">{goal.name || "بدون نام"}</p>
                    <p className="mt-1 text-xs leading-5 text-muted">
                      {goal.months.toLocaleString("fa-IR")} ماه · تورم{" "}
                      {formatPercent(goal.annualInflation)} · روز خرید {formatCompact(plan.future)}
                    </p>
                  </div>
                  <div className="text-left">
                    <p className="font-extrabold tabular-nums text-primary">
                      {formatCompact(plan.monthly)}
                    </p>
                    <p className="mt-1 text-xs text-muted tabular-nums">
                      {formatPercent(share)} بودجه
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-4 border-t border-line pt-3 text-sm tabular-nums">
          جمع قسط‌ها {formatCompact(save)}
          {budget > 0 ? ` · با سبد روی هم ${formatCompact(basket + save)}` : ""}
        </p>
      </Card>

      <button
        type="button"
        className={`min-h-11 text-sm font-bold ${
          confirmReset ? "rounded-xl bg-danger px-4 text-on-danger" : "text-danger"
        }`}
        onClick={() => {
          if (!confirmReset) {
            setConfirmReset(true);
            return;
          }
          reset();
          setConfirmReset(false);
        }}
      >
        {confirmReset ? "بله، برنامه به حالت اول برگردد" : "بازنشانی برنامه"}
      </button>
    </div>
  );
}
