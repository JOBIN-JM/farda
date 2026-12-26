import { useId, useState } from "react";
import { MAX_EXPENSE, MAX_NOTE_LENGTH, expenseDayChoices } from "@/lib/farda/budget";
import type { DayKey } from "@/lib/farda/calendar";
import { formatDayLabel, formatWords } from "@/lib/farda/format";
import { MONEY_UNITS, moneyHint, parseMoney, type MoneyUnit } from "@/lib/farda/money-input";
import { MoneyUnitPicker } from "./money-unit-picker";

const EXPENSE_UNITS: readonly MoneyUnit[] = ["toman", "thousand", "million"];

/**
 * Amount (exact toman, spelled out underneath) + optional note. For a new expense it
 * clears itself after saving; with `initial` it edits an existing one and `onCancel` closes it.
 * Editing also offers a day select (today back to 30 days) when `initial.day` and `today` are given.
 */
export function ExpenseForm({
  onAdd,
  autoFocus = false,
  initial,
  today,
  submitLabel = "ثبت خرج",
  onCancel,
}: {
  onAdd: (amount: number, note: string, day?: DayKey) => void;
  autoFocus?: boolean;
  initial?: { amount: number; note?: string; day?: DayKey };
  /** Needed for the day select while editing. */
  today?: DayKey;
  submitLabel?: string;
  onCancel?: () => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState(initial ? String(initial.amount) : "");
  const [note, setNote] = useState(initial?.note ?? "");
  const dayId = useId();
  const dayChoices = initial?.day && today ? expenseDayChoices(today, initial.day) : null;
  // An expense dated in the future (device clock moved back) starts at today, the nearest allowed day.
  const [day, setDay] = useState<DayKey | undefined>(
    dayChoices ? (dayChoices.includes(initial!.day!) ? initial!.day : dayChoices[0]) : undefined,
  );

  const [unit, setUnit] = useState<Exclude<MoneyUnit, "usd">>("toman");
  const amount = parseMoney(draft, unit);
  const valid = amount > 0 && amount <= MAX_EXPENSE;
  const hint = moneyHint(draft, unit, amount);
  const unitLabel = MONEY_UNITS.find((entry) => entry.id === unit)?.label ?? "تومان";

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        onAdd(amount, note, day);
        if (!initial) {
          setDraft("");
          setNote("");
        }
      }}
    >
      <label htmlFor={id} className="text-sm font-bold text-ink">
        {initial ? "مبلغ خرج" : "چقدر خرج کردی؟"}
      </label>
      <MoneyUnitPicker value={unit} onChange={(next) => setUnit(next as Exclude<MoneyUnit, "usd">)} units={EXPENSE_UNITS} />
      <span className="flex items-center gap-3 rounded-2xl border-2 border-line bg-bg px-4 py-2 focus-within:border-primary">
        <input
          id={id}
          autoFocus={autoFocus || initial !== undefined}
          inputMode={unit === "toman" ? "numeric" : "decimal"}
          className="min-h-14 w-full min-w-0 bg-transparent py-2 text-2xl font-bold text-ink tabular-nums outline-none"
          value={draft}
          placeholder="۰"
          onChange={(event) => setDraft(event.target.value)}
          onFocus={(event) => {
            if (initial) event.target.select();
          }}
        />
        <span className="shrink-0 text-sm font-bold text-muted">{unitLabel}</span>
      </span>
      <p className="text-sm leading-6 text-muted tabular-nums">
        {valid ? `${formatWords(amount)} تومان` : "مبلغ را وارد کن"}
      </p>
      {hint ? (
        <button
          type="button"
          className="min-h-11 rounded-xl border border-primary/40 bg-primary-soft px-4 py-3 text-start text-sm font-bold leading-6 text-primary transition-colors"
          onClick={() => setUnit(hint.switchTo)}
        >
          {hint.text}
        </button>
      ) : null}
      <p className="rounded-xl border border-line bg-bg px-3 py-3 text-xs leading-6 text-muted">فقط خرج‌های بیرون از سبد را ثبت کن؛ اقلام سبد قبلاً در بودجه حساب شده‌اند.</p>
      {dayChoices ? (
        <>
          <label htmlFor={dayId} className="text-sm font-bold text-ink">
            روز
          </label>
          <select
            id={dayId}
            value={day}
            onChange={(event) => setDay(event.target.value)}
            className="min-h-12 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink outline-none transition-colors placeholder:text-muted focus:border-primary"
          >
            {dayChoices.map((choice) => (
              <option key={choice} value={choice}>
                {formatDayLabel(choice)}
              </option>
            ))}
          </select>
        </>
      ) : null}
      <input
        aria-label="توضیح (اختیاری)"
        maxLength={MAX_NOTE_LENGTH}
        className="min-h-12 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink outline-none transition-colors placeholder:text-muted focus:border-primary"
        value={note}
        placeholder="توضیح (اختیاری)"
        onChange={(event) => setNote(event.target.value)}
      />
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!valid}
          className="min-h-12 flex-1 rounded-xl bg-primary px-4 text-sm font-bold text-on-primary transition-colors disabled:opacity-40"
        >
          {submitLabel}
        </button>
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-12 rounded-xl border border-line bg-surface px-5 text-sm font-bold transition-colors"
          >
            انصراف
          </button>
        ) : null}
      </div>
    </form>
  );
}
