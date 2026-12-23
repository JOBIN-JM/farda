import type { DayKey } from "@/lib/farda/calendar";
import { formatCompact, formatDayLabel } from "@/lib/farda/format";
import { usePlan } from "@/lib/farda/store";
import { useTodayRoutine } from "@/lib/farda/use-today-routine";
import { useTodayBudget } from "@/lib/farda/use-today-budget";
import { BudgetNotes } from "./day-budget-card";
import { ExpenseForm } from "./expense-form";
import { SmsImport } from "./sms-import";
import { Card } from "./ui";

/** Home-screen card: what is left to spend today, with a quick way to log spending. */
export function TodayCard({ today, onOpenCalendar }: { today: DayKey; onOpenCalendar: () => void }) {
  const addExpense = usePlan((s) => s.addExpense);
  const { budget } = useTodayBudget(today);
  const routine = useTodayRoutine(today);
  const over = budget !== null && budget.remaining < 0;

  return (
    <Card>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-base font-bold">امروز</h2>
        <p className="text-xs text-muted">{formatDayLabel(today)}</p>
      </div>

      {budget ? (
        <div className="mt-3 flex flex-col gap-1">
          <p className={`text-3xl font-extrabold leading-tight tabular-nums ${over ? "text-danger" : ""}`}>
            {formatCompact(Math.abs(Math.round(budget.remaining)))}
          </p>
          <p className={`text-sm ${over ? "font-bold text-danger" : "text-muted"}`}>
            {over ? "بیشتر از بودجه امروز خرج شده" : "برای امروز می‌ماند"}
          </p>
          <p className="text-xs text-muted tabular-nums">
            بودجه امروز {formatCompact(Math.round(budget.allowance))} · خرج‌شده {formatCompact(budget.spent)}
          </p>
          <div className="mt-2">
            <BudgetNotes budget={budget} isToday />
          </div>
        </div>
      ) : null}

      {budget ? (
        <div className="mt-4 rounded-xl bg-bg p-3">
          <dl className="grid grid-cols-3 gap-2 text-center">
            <div>
              <dt className="text-xs text-muted">آزاد</dt>
              <dd className="mt-1 text-sm font-extrabold tabular-nums">{formatCompact(Math.round(budget.allowance))}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">مصرف روتین</dt>
              <dd className="mt-1 text-sm font-extrabold tabular-nums">{formatCompact(routine.total)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">کل امروز</dt>
              <dd className="mt-1 text-sm font-extrabold tabular-nums text-primary">
                {formatCompact(Math.round(budget.allowance) + routine.total)}
              </dd>
            </div>
          </dl>
          <p className="mt-2 text-xs leading-5 text-muted">
            «آزاد» پولی است که هر طور خواستی خرج می‌کنی. مصرف روتین پول اقلام برنامه‌دار امروز است و قبلاً در سبد ماه
            حساب شده؛ از «آزاد» کم نمی‌شود.
          </p>
          {routine.lines.length > 0 ? (
            <ul className="mt-2 flex flex-col border-t border-line pt-1">
              {routine.lines.map((line) => (
                <li key={line.id} className="flex items-baseline justify-between gap-3 py-1 text-xs tabular-nums">
                  <span className="min-w-0 break-words">
                    {line.name} · {formatCompact(line.qty)} {line.label}
                  </span>
                  <span className="shrink-0 text-muted">{formatCompact(Math.round(line.cost))}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className="mt-4 border-t border-line pt-4">
        <ExpenseForm onAdd={(amount, note) => addExpense({ day: today, amount, note })} />
        <SmsImport />
        <button type="button" className="mt-2 min-h-11 text-sm font-bold text-primary" onClick={onOpenCalendar}>
          ثبت برای روز دیگر یا دیدن خرج‌ها
        </button>
      </div>
    </Card>
  );
}
