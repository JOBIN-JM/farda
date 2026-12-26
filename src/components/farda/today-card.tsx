import { useState } from "react";
import { Plus } from "lucide-react";
import type { DayKey } from "@/lib/farda/calendar";
import { formatCompact, formatDayLabel, formatPercent } from "@/lib/farda/format";
import { usePlan } from "@/lib/farda/store";
import { useTodayRoutine } from "@/lib/farda/use-today-routine";
import { useTodayBudget } from "@/lib/farda/use-today-budget";
import { BudgetNotes } from "./day-budget-card";
import { ExpenseForm } from "./expense-form";
import { SmsImport } from "./sms-import";
import { Help, Sheet } from "./sheet";
import { Card, Skeleton } from "./ui";
import { useCountUp } from "./use-count-up";

/** Home-screen card: what is left to spend today, with a quick way to log spending. */
export function TodayCard({
  today,
  onOpenCalendar,
}: {
  today: DayKey;
  onOpenCalendar: () => void;
}) {
  const addExpense = usePlan((s) => s.addExpense);
  const { budget } = useTodayBudget(today);
  const routine = useTodayRoutine(today);
  const over = budget !== null && budget.remaining < 0;
  const [adding, setAdding] = useState(false);
  const remaining = useCountUp(budget ? Math.abs(Math.round(budget.remaining)) : 0);
  const used = !budget
    ? 0
    : budget.allowance > 0
      ? Math.min(1, budget.spent / budget.allowance)
      : over
        ? 1
        : 0;
  const ring = 2 * Math.PI * 42;

  const tile = "rounded-xl border border-line bg-bg px-2 py-3 text-center";
  return (
    <>
      <Card>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-title font-bold">امروز</h2>
          <p className="text-label text-muted">{formatDayLabel(today)}</p>
        </div>

        {budget ? (
          <>
            <div className="mt-3 rounded-2xl bg-bg p-3">
              <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className={`text-sm ${over ? "font-bold text-danger" : "text-muted"}`}>
                  {over ? "بیشتر از بودجه امروز خرج شده" : "برای امروز می‌ماند"}
                </p>
                <p className={`text-hero font-extrabold tabular-nums ${over ? "text-danger" : ""}`}>
                  {formatCompact(remaining)}
                </p>
                <p className="text-label text-muted tabular-nums">
                  خرج‌شده {formatCompact(budget.spent)}
                </p>
              </div>
              <div
                className="relative size-24 shrink-0"
                role="img"
                aria-label={`${formatPercent(Math.round(used * 100))} از بودجه امروز خرج شده`}
              >
                <svg
                  viewBox="0 0 100 100"
                  className="size-full -rotate-90"
                  fill="none"
                  strokeWidth="10"
                >
                  <circle cx="50" cy="50" r="42" className="stroke-line" />
                  {used > 0 ? (
                    <circle
                      cx="50"
                      cy="50"
                      r="42"
                      strokeLinecap="round"
                      strokeDasharray={`${used * ring} ${ring}`}
                      className={over ? "stroke-danger" : "stroke-primary"}
                    />
                  ) : null}
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-sm font-bold tabular-nums">
                  {formatPercent(Math.round(used * 100))}
                </span>
              </div>
              </div>
            </div>
            <BudgetNotes budget={budget} isToday />

            <dl className="mt-3 grid grid-cols-3 gap-2">
              <div className={tile}>
                <dt className="text-label text-muted">آزادِ امروز</dt>
                <dd className="mt-1 text-sm font-extrabold tabular-nums">
                  {formatCompact(Math.round(budget.allowance))}
                </dd>
              </div>
              <div className={tile}>
                <dt className="text-label text-muted">مصرف روتین</dt>
                <dd className="mt-1 text-sm font-extrabold tabular-nums">
                  {formatCompact(routine.total)}
                </dd>
              </div>
              <div className={tile}>
                <dt className="text-label text-muted">کل امروز</dt>
                <dd className="mt-1 text-sm font-extrabold tabular-nums text-primary">
                  {formatCompact(Math.round(budget.allowance) + routine.total)}
                </dd>
              </div>
            </dl>
            <Help>
              «آزاد» پولی است که هر طور خواستی خرج می‌کنی. مصرف روتین پول اقلام برنامه‌دار امروز است
              و قبلاً در سبد ماه حساب شده؛ از «آزاد» کم نمی‌شود.
            </Help>
            {routine.lines.length > 0 ? (
              <details>
                <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold">
                  اقلام مصرف امروز
                </summary>
                <ul>
                  {routine.lines.map((line) => (
                    <li
                      key={line.id}
                      className="flex items-baseline justify-between gap-3 py-1 text-xs tabular-nums"
                    >
                      <span className="min-w-0 break-words">
                        {line.name} · {formatCompact(line.qty)} {line.label}
                      </span>
                      <span className="shrink-0 text-muted">
                        {formatCompact(Math.round(line.cost))}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </>
        ) : (
          <Skeleton className="mt-3 h-24" />
        )}

        <button
          type="button"
          className="mt-2 flex min-h-11 w-full items-center justify-center rounded-xl border border-line text-sm font-bold text-primary"
          onClick={onOpenCalendar}
        >
          ثبت برای روز دیگر یا دیدن خرج‌ها
        </button>
      </Card>

      <button
        type="button"
        onClick={() => setAdding(true)}
        className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 flex min-h-12 items-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-on-primary shadow-lg"
        style={{ insetInlineEnd: "max(1rem, calc((100vw - 56rem) / 2 + 1rem))" }}
      >
        <Plus className="size-5" />
        ثبت خرج
      </button>
      <Sheet open={adding} title="ثبت خرج" onClose={() => setAdding(false)}>
        <ExpenseForm
          onAdd={(amount, note) => {
            addExpense({ day: today, amount, note });
            setAdding(false);
          }}
        />
        <SmsImport />
      </Sheet>
    </>
  );
}
