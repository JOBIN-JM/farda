import { useState } from "react";
import { type CatalogItem } from "@/lib/farda/catalog";
import { formatCompact, formatDayLabel, formatDecimal, formatWords, parseDecimal, parseToman } from "@/lib/farda/format";
import { MONEY_UNITS, moneyHint, parseMoney, priceInRange, type MoneyUnit } from "@/lib/farda/money-input";
import { cleanUsdAmount, cleanUsdRate, usdToToman, type UsdRate } from "@/lib/farda/usd";
import { MAX_PRICE_NOTE_LENGTH, type PriceLogEntry } from "@/lib/farda/price-log";
import { MoneyUnitPicker } from "./money-unit-picker";

/**
 * Inline editor for one basket item's unit price. Prices are rarely round
 * (62,660 / 590,590), so this takes the exact toman amount in a single field
 * and spells it out underneath to make typos in big numbers easy to spot.
 * An item can also be priced in dollars; it then follows the dollar rate.
 */
export function PriceEditor({
  item,
  price,
  defaultPrice,
  usd,
  rate,
  manualRate,
  feedRate,
  history = [],
  onSave,
  onSaveUsd,
  onSaveRate,
  onReset,
  onClose,
}: {
  item: CatalogItem;
  price: number;
  /** Price when untouched: the latest feed price, else the catalog price. */
  defaultPrice: number;
  /** The item's dollar price, when it has one. */
  usd: number | null;
  /** The dollar rate in use (toman) and where it comes from, or null when there is none. */
  rate: UsdRate | null;
  /** The rate the user typed, or null when the feed's rate is used. */
  manualRate: number | null;
  feedRate: number | null;
  /** Earlier prices of this item, newest first. */
  history?: PriceLogEntry[];
  /** `note` is the optional text typed under the price (for example the shop). */
  onSave: (price: number, note?: string) => void;
  onSaveUsd: (usd: number, note?: string) => void;
  onSaveRate: (rate: number | null) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const [unit, setUnit] = useState<MoneyUnit>(usd !== null ? "usd" : "toman");
  const mode = unit === "usd" ? "usd" : "toman";
  const [draft, setDraft] = useState(String(price));
  const [usdDraft, setUsdDraft] = useState(usd !== null ? String(usd) : "");
  const [rateDraft, setRateDraft] = useState(rate ? String(rate.rate) : "");
  const [note, setNote] = useState("");
  const amount = unit === "usd" ? 0 : parseMoney(draft, unit);
  const valid = priceInRange(amount);
  const hint = moneyHint(draft, unit, amount);
  const unitLabel = MONEY_UNITS.find((entry) => entry.id === unit)?.label ?? "تومان";
  const dollars = cleanUsdAmount(parseDecimal(usdDraft));
  const typedRate = cleanUsdRate(parseToman(rateDraft));
  const usedRate = typedRate ?? rate?.rate ?? null;
  const usdValid = dollars !== null && usedRate !== null;
  const converted = dollars !== null && usedRate !== null ? usdToToman(dollars, usedRate) : null;
  // A dollar price counts as an edit even while there is no rate to turn it into toman.
  const isCustom = price !== defaultPrice || usd !== null;
  const inputId = `price-${item.id}`;
  const rateLabel = rate ? (rate.source === "manual" ? "نرخ دستی" : "نرخ فید") : "بدون نرخ";
  const ok = mode === "usd" ? usdValid : valid;

  function submit() {
    if (!ok) return;
    if (mode === "usd" && dollars !== null) {
      // The rate is shared by every dollar item, so only a changed one is saved.
      if (typedRate !== null && typedRate !== rate?.rate) onSaveRate(typedRate);
      onSaveUsd(dollars, note.trim() || undefined);
    } else {
      onSave(amount, note.trim() || undefined);
    }
    onClose();
  }

  return (
    <form
      className="mt-3 flex flex-col gap-3 rounded-xl bg-bg p-3"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <MoneyUnitPicker value={unit} onChange={setUnit} />

      {mode === "toman" ? (
        <>
          <label htmlFor={inputId} className="text-sm text-muted">
            قیمت هر {item.unit}
          </label>
          <span className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 focus-within:border-primary">
            <input
              id={inputId}
              autoFocus
              inputMode={unit === "toman" ? "numeric" : "decimal"}
              className="min-h-11 w-full min-w-0 bg-transparent py-2 text-base text-ink tabular-nums outline-none"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onFocus={(event) => event.target.select()}
            />
            <span className="shrink-0 text-sm text-muted">{unitLabel}</span>
          </span>
          <p className="text-xs leading-5 text-muted tabular-nums">
            {valid ? `${formatWords(amount)} تومان` : "عددی بزرگ‌تر از صفر وارد کن"}
            {" · "}پیش‌فرض {formatCompact(defaultPrice)}
          </p>
          {hint ? (
            <button
              type="button"
              className="min-h-11 rounded-xl border border-primary/40 bg-primary-soft px-3 py-2 text-start text-xs font-bold leading-5 text-primary"
              onClick={() => setUnit(hint.switchTo)}
            >
              {hint.text}
            </button>
          ) : null}
        </>
      ) : (
        <>
          <label htmlFor={inputId} className="text-sm text-muted">
            قیمت هر {item.unit} به دلار
          </label>
          <span className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 focus-within:border-primary">
            <input
              id={inputId}
              autoFocus
              inputMode="decimal"
              className="min-h-11 w-full min-w-0 bg-transparent py-2 text-base text-ink tabular-nums outline-none"
              value={usdDraft}
              onChange={(event) => setUsdDraft(event.target.value)}
              onFocus={(event) => event.target.select()}
            />
            <span className="shrink-0 text-sm text-muted">دلار</span>
          </span>
          <label htmlFor={`${inputId}-rate`} className="text-sm text-muted">
            نرخ دلار · {rateLabel}
          </label>
          <span className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 focus-within:border-primary">
            <input
              id={`${inputId}-rate`}
              inputMode="numeric"
              placeholder="مثلاً ۱۸۰۰۰۰"
              className="min-h-11 w-full min-w-0 bg-transparent py-2 text-base text-ink tabular-nums outline-none"
              value={rateDraft}
              onChange={(event) => setRateDraft(event.target.value)}
              onFocus={(event) => event.target.select()}
            />
            <span className="shrink-0 text-sm text-muted">تومان</span>
          </span>
          <p className="text-xs leading-5 text-muted tabular-nums">
            {converted !== null && dollars !== null
              ? `${formatDecimal(dollars, 2)} دلار ≈ ${formatWords(converted)} تومان`
              : usedRate === null
                ? "نرخ دلار را وارد کن. فید هنوز نرخی ندارد."
                : "مبلغ دلاری را وارد کن"}
          </p>
          <p className="text-xs leading-5 text-muted">این نرخ برای همهٔ اقلام دلاری یکی است.</p>
          {manualRate !== null && feedRate !== null ? (
            <button
              type="button"
              className="min-h-11 text-start text-sm font-bold text-primary"
              onClick={() => {
                onSaveRate(null);
                setRateDraft(String(feedRate));
              }}
            >
              برگشت به نرخ فید ({formatCompact(feedRate)})
            </button>
          ) : null}
        </>
      )}

      <label htmlFor={`${inputId}-note`} className="text-sm text-muted">
        توضیح (اختیاری)
      </label>
      <input
        id={`${inputId}-note`}
        maxLength={MAX_PRICE_NOTE_LENGTH}
        placeholder="مثلاً قیمت فروشگاه X"
        className="min-h-11 w-full min-w-0 rounded-xl border border-line bg-surface px-3 py-2 text-base text-ink outline-none focus:border-primary"
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!ok}
          className="min-h-11 flex-1 rounded-xl bg-primary text-sm font-bold text-on-primary disabled:opacity-40"
        >
          ذخیره قیمت
        </button>
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 rounded-xl border border-line bg-surface px-4 text-sm font-bold"
        >
          انصراف
        </button>
      </div>
      {isCustom ? (
        <button
          type="button"
          className="min-h-11 text-sm font-bold text-primary"
          onClick={() => {
            onReset();
            onClose();
          }}
        >
          برگشت به قیمت پیش‌فرض
        </button>
      ) : null}
      {history.length > 0 ? (
        <div className="border-t border-line pt-3">
          <p className="mb-1 text-sm font-bold">قیمت‌های قبلی</p>
          <ul className="flex flex-col">
            {history.slice(0, 5).map((entry) => (
              <li key={entry.id} className="flex items-baseline justify-between gap-3 py-1 text-xs tabular-nums">
                <span className="min-w-0 break-words text-muted">
                  {formatDayLabel(entry.day)}
                  {entry.note ? ` · ${entry.note}` : ""}
                </span>
                <span className="shrink-0 font-bold">
                  {formatCompact(entry.price)}
                  {entry.usd !== undefined ? ` · ${formatDecimal(entry.usd, 2)} دلار` : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </form>
  );
}
