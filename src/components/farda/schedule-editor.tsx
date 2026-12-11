import { useMemo, useState } from "react";
import type { CatalogItem } from "@/lib/farda/catalog";
import { WEEKDAY_LETTERS, WEEKDAY_NAMES, jalaliOf, todayKey, type DayKey } from "@/lib/farda/calendar";
import { formatCompact, formatDayLabel, formatDecimal, formatNumber, parseDigits } from "@/lib/farda/format";
import {
  cleanSchedule,
  monthlyCount,
  scheduledDays,
  type Recurrence,
  type Schedule,
} from "@/lib/farda/schedule";

type Kind = Recurrence["kind"];

const KINDS: { kind: Kind; label: string }[] = [
  { kind: "weekdays", label: "روزهای هفته" },
  { kind: "every-n-days", label: "هر چند روز" },
  { kind: "monthly", label: "ماهی یک‌بار" },
];

const selectClass =
  "min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink outline-none focus:border-primary";
const fieldClass =
  "flex items-center gap-2 rounded-xl border border-line bg-surface px-3 focus-within:border-primary";
const inputClass = "min-h-11 w-full min-w-0 bg-transparent py-2 text-base text-ink tabular-nums outline-none";

/**
 * Repeat-schedule editor for one basket item (e.g. eggs on Sat, Sun and Wed).
 * Quantity is entered per occurrence in the item's consumption unit.
 */
export function ScheduleEditor({
  item,
  schedule,
  price,
  monthDays,
  onSave,
  onRemove,
  onClose,
}: {
  item: CatalogItem;
  schedule: Schedule | undefined;
  /** Price per purchase unit, for the monthly cost preview. */
  price: number;
  monthDays: DayKey[];
  onSave: (schedule: Schedule) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const portion = item.portion;
  const today = useMemo(() => todayKey(), []);
  const existing = schedule?.recurrence;
  const defaultAnchor = monthDays.includes(today) ? today : monthDays[0];

  const [kind, setKind] = useState<Kind>(existing?.kind ?? "weekdays");
  const [weekdays, setWeekdays] = useState<number[]>(existing?.kind === "weekdays" ? existing.days : []);
  const [everyN, setEveryN] = useState(existing?.kind === "every-n-days" ? String(existing.n) : "2");
  const [anchor, setAnchor] = useState<DayKey>(
    existing?.kind === "every-n-days" && monthDays.includes(existing.anchor) ? existing.anchor : defaultAnchor,
  );
  const [dayOfMonth, setDayOfMonth] = useState(
    existing?.kind === "monthly" ? existing.dayOfMonth : jalaliOf(defaultAnchor).day,
  );
  const [qty, setQty] = useState(schedule ? String(schedule.qty) : "");
  // Different amounts on different weekdays ("2 eggs on Sat and Sun, 5 on Mon and Tue").
  const [separate, setSeparate] = useState(schedule?.qtyByWeekday !== undefined && existing?.kind === "weekdays");
  const [perDay, setPerDay] = useState<Record<number, string>>(() => {
    const start: Record<number, string> = {};
    for (const day of existing?.kind === "weekdays" ? existing.days : []) {
      start[day] = String(schedule?.qtyByWeekday?.[day] ?? schedule?.qty ?? "");
    }
    return start;
  });

  if (!portion) return null;

  const recurrence: Recurrence =
    kind === "weekdays"
      ? { kind, days: weekdays }
      : kind === "every-n-days"
        ? { kind, n: parseDigits(everyN), anchor }
        : { kind, dayOfMonth };
  const sortedDays = [...weekdays].sort((a, b) => a - b);
  const amountOf = (day: number) => parseDigits(perDay[day] ?? qty);
  const byWeekday =
    kind === "weekdays" && separate && sortedDays.length > 0
      ? Object.fromEntries(sortedDays.map((day) => [day, amountOf(day)]))
      : undefined;
  // One-off extra days and skips of an earlier version stay; the amounts follow what is on screen.
  const candidate = cleanSchedule({
    ...schedule,
    recurrence,
    qty: byWeekday ? amountOf(sortedDays[0]) : parseDigits(qty),
    qtyByWeekday: byWeekday,
  });
  const everyDayFilled = byWeekday === undefined || sortedDays.every((day) => amountOf(day) > 0);
  const valid = candidate !== null && candidate.qty > 0 && everyDayFilled;

  const times = candidate ? scheduledDays(candidate, monthDays).length : 0;
  const portions = candidate ? monthlyCount(candidate, monthDays) : 0;
  const purchaseUnits = portions / portion.perUnit;

  function toggleWeekday(day: number) {
    setWeekdays((current) => (current.includes(day) ? current.filter((d) => d !== day) : [...current, day]));
  }

  function setSeparateAmounts(on: boolean) {
    setSeparate(on);
    // Every chosen day starts from the amount already typed, so turning this on changes nothing by itself.
    if (on) setPerDay((current) => Object.fromEntries(sortedDays.map((day) => [day, current[day] ?? qty])));
  }

  return (
    <form
      className="mt-3 flex flex-col gap-3 rounded-xl bg-bg p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid && candidate) {
          onSave(candidate);
          onClose();
        }
      }}
    >
      <div role="group" aria-label="نوع تکرار" className="grid grid-cols-3 gap-1 rounded-xl bg-surface p-1">
        {KINDS.map((option) => (
          <button
            key={option.kind}
            type="button"
            aria-pressed={kind === option.kind}
            onClick={() => setKind(option.kind)}
            className={`min-h-11 rounded-lg px-1 text-sm font-bold ${
              kind === option.kind ? "bg-primary text-on-primary" : "text-muted"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {kind === "weekdays" ? (
        <div>
          <p className="mb-2 text-sm text-muted">چه روزهایی؟</p>
          <div role="group" aria-label="روزهای هفته" className="grid grid-cols-7 gap-1">
            {WEEKDAY_LETTERS.map((letter, day) => (
              <button
                key={day}
                type="button"
                aria-pressed={weekdays.includes(day)}
                aria-label={WEEKDAY_NAMES[day]}
                onClick={() => toggleWeekday(day)}
                className={`min-h-11 rounded-xl border text-sm font-bold ${
                  weekdays.includes(day)
                    ? "border-primary bg-primary text-on-primary"
                    : "border-line bg-surface text-ink"
                }`}
              >
                {letter}
              </button>
            ))}
          </div>
          {weekdays.length > 0 ? (
            <button
              type="button"
              role="switch"
              aria-checked={separate}
              onClick={() => setSeparateAmounts(!separate)}
              className="mt-2 flex min-h-11 w-full items-center justify-between gap-3 text-start"
            >
              <span className="text-sm font-bold">برای هر روز مقدار جدا</span>
              <span
                aria-hidden="true"
                className={`flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                  separate ? "bg-primary" : "bg-line"
                }`}
              >
                <span
                  className={`size-6 rounded-full bg-surface shadow transition-transform ${
                    separate ? "-translate-x-5" : "translate-x-0"
                  }`}
                />
              </span>
            </button>
          ) : null}
        </div>
      ) : null}

      {kind === "every-n-days" ? (
        <>
          <label className="text-sm text-muted" htmlFor={`every-${item.id}`}>
            هر چند روز یک‌بار؟
          </label>
          <span className={fieldClass}>
            <span className="shrink-0 text-sm text-muted">هر</span>
            <input
              id={`every-${item.id}`}
              inputMode="numeric"
              maxLength={3}
              className={inputClass}
              value={everyN}
              onChange={(event) => setEveryN(event.target.value)}
              onFocus={(event) => event.target.select()}
            />
            <span className="shrink-0 text-sm text-muted">روز</span>
          </span>
          <label className="text-sm text-muted" htmlFor={`anchor-${item.id}`}>
            یکی از روزهایی که مصرف می‌کنی
          </label>
          <select
            id={`anchor-${item.id}`}
            className={selectClass}
            value={anchor}
            onChange={(event) => setAnchor(event.target.value)}
          >
            {monthDays.map((day) => (
              <option key={day} value={day}>
                {formatDayLabel(day)}
              </option>
            ))}
          </select>
        </>
      ) : null}

      {kind === "monthly" ? (
        <>
          <label className="text-sm text-muted" htmlFor={`dom-${item.id}`}>
            کدام روز ماه؟
          </label>
          <select
            id={`dom-${item.id}`}
            className={selectClass}
            value={dayOfMonth}
            onChange={(event) => setDayOfMonth(Number(event.target.value))}
          >
            {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
              <option key={day} value={day}>
                {formatNumber(day)}
              </option>
            ))}
          </select>
          {dayOfMonth > 29 ? (
            <p className="text-xs leading-5 text-muted">در ماه‌های کوتاه‌تر، آخرین روز ماه حساب می‌شود.</p>
          ) : null}
        </>
      ) : null}

      {kind === "weekdays" && separate && sortedDays.length > 0 ? (
        <div className="flex flex-col gap-2" role="group" aria-label="مقدار هر روز">
          {sortedDays.map((day) => (
            <div key={day} className="flex items-center gap-2">
              <label className="w-24 shrink-0 text-sm text-muted" htmlFor={`qty-${item.id}-${day}`}>
                {WEEKDAY_NAMES[day]}
              </label>
              <span className={`${fieldClass} flex-1`}>
                <input
                  id={`qty-${item.id}-${day}`}
                  inputMode="numeric"
                  className={inputClass}
                  value={perDay[day] ?? qty}
                  placeholder="۰"
                  onChange={(event) => setPerDay((current) => ({ ...current, [day]: event.target.value }))}
                  onFocus={(event) => event.target.select()}
                />
                <span className="shrink-0 text-sm text-muted">{portion.label}</span>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <>
      <label className="text-sm text-muted" htmlFor={`qty-${item.id}`}>
        هر بار چقدر؟
      </label>
      <span className={fieldClass}>
        <input
          id={`qty-${item.id}`}
          inputMode="numeric"
          className={inputClass}
          value={qty}
          placeholder="۰"
          onChange={(event) => setQty(event.target.value)}
          onFocus={(event) => event.target.select()}
        />
        <span className="shrink-0 text-sm text-muted">{portion.label}</span>
      </span>
        </>
      )}

      <p className="text-xs leading-5 text-muted tabular-nums" aria-live="polite">
        {valid
          ? `این ماه ${formatNumber(times)} بار، جمعاً ${formatNumber(portions)} ${portion.label}` +
            (portion.perUnit > 1 ? ` (حدود ${formatDecimal(purchaseUnits, 2)} ${item.unit})` : "") +
            ` ≈ ${formatCompact(purchaseUnits * price)}`
          : kind === "weekdays" && weekdays.length === 0
            ? "حداقل یک روز را انتخاب کن."
            : kind === "weekdays" && separate && !everyDayFilled
              ? "مقدار هر روز را وارد کن."
            : kind === "every-n-days" && parseDigits(everyN) < 1
              ? "تعداد روز را وارد کن."
              : `مقدار هر بار را به ${portion.label} وارد کن.`}
      </p>

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!valid}
          className="min-h-11 flex-1 rounded-xl bg-primary text-sm font-bold text-on-primary disabled:opacity-40"
        >
          ذخیره برنامه
        </button>
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 rounded-xl border border-line bg-surface px-4 text-sm font-bold"
        >
          انصراف
        </button>
      </div>
      {schedule ? (
        <button
          type="button"
          className="min-h-11 text-sm font-bold text-danger"
          onClick={() => {
            onRemove();
            onClose();
          }}
        >
          حذف برنامه تکرار
        </button>
      ) : null}
    </form>
  );
}
