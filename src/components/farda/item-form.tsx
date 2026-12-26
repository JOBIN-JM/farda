import { useId, useState } from "react";
import { MoneyUnitPicker } from "./money-unit-picker";
import { EyeOff } from "lucide-react";
import { CATEGORIES, type CatalogItem, type CategoryId } from "@/lib/farda/catalog";
import { formatDecimal, formatNumber, formatWords, parseDigits } from "@/lib/farda/format";
import { MONEY_UNITS, moneyHint, parseMoney, priceInRange, typedNumber, type MoneyUnit } from "@/lib/farda/money-input";
import { cleanUsdAmount, cleanUsdRate, usdToToman, type UsdRate } from "@/lib/farda/usd";
import {
  MAX_NAME_LENGTH,
  MAX_PORTION_LABEL_LENGTH,
  MAX_UNIT_LENGTH,
  cleanCustomItem,
  hasLetter,
  type ItemDraft,
} from "@/lib/farda/items";

export type ItemFormMode = "new" | "custom" | "builtin";

/** Dollar details that go with a saved item when its price was typed in dollars. */
export type ItemUsd = {
  /** Dollar price of one unit, or null when the price was typed in toman. */
  usd: number | null;
  /** A new dollar rate (toman) the person typed here, if it differs from the one in use. */
  rate: number | null;
};

const fieldClass =
  "flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-1 transition-colors focus-within:border-primary";
const inputClass = "min-h-12 w-full min-w-0 bg-transparent py-2 text-base text-ink outline-none placeholder:text-muted";
const labelClass = "text-sm font-bold text-ink";

/**
 * Add a basket item, or edit one. A built-in item cannot change its price here
 * (that stays a price override, edited from the price button).
 */
export function ItemForm({
  mode,
  item,
  isEdited = false,
  hasSchedule = false,
  usd = null,
  usdRate = null,
  onSave,
  onCancel,
  onRemove,
  onReset,
  onHide,
}: {
  mode: ItemFormMode;
  item?: CatalogItem;
  /** A built-in item that has been changed from the catalog. */
  isEdited?: boolean;
  hasSchedule?: boolean;
  /** The item's dollar price, when it has one. */
  usd?: number | null;
  /** The dollar rate in use, or null when there is none yet. */
  usdRate?: UsdRate | null;
  onSave: (draft: ItemDraft, extras: ItemUsd) => void;
  onCancel: () => void;
  onRemove?: () => void;
  onReset?: () => void;
  /** Hide a built-in item from the basket. Reversible, so no confirmation. */
  onHide?: () => void;
}) {
  const id = useId();
  const [name, setName] = useState(item?.name ?? "");
  const [category, setCategory] = useState<CategoryId>(item?.category ?? "staple");
  const [unit, setUnit] = useState(item?.unit ?? "");
  const [unitChoice, setUnitChoice] = useState<MoneyUnit>(usd !== null ? "usd" : "toman");
  const [priceDraft, setPriceDraft] = useState(usd !== null ? String(usd) : item ? String(item.price) : "");
  const [rateDraft, setRateDraft] = useState(usdRate ? String(usdRate.rate) : "");
  const [portionOn, setPortionOn] = useState(item?.portion !== undefined);
  const [portionLabel, setPortionLabel] = useState(item?.portion?.label ?? "");
  const [perUnitDraft, setPerUnitDraft] = useState(item?.portion ? String(item.portion.perUnit) : "");
  const [confirmRemove, setConfirmRemove] = useState(false);

  const showPrice = mode !== "builtin";
  const dollars = unitChoice === "usd" ? cleanUsdAmount(typedNumber(priceDraft)) : null;
  const typedRate = cleanUsdRate(typedNumber(rateDraft));
  const usedRate = typedRate ?? usdRate?.rate ?? null;
  const price = !showPrice
    ? (item?.price ?? 0)
    : unitChoice === "usd"
      ? dollars !== null && usedRate !== null
        ? usdToToman(dollars, usedRate)
        : 0
      : parseMoney(priceDraft, unitChoice);
  const hint = showPrice ? moneyHint(priceDraft, unitChoice, price) : null;
  const unitLabel = MONEY_UNITS.find((entry) => entry.id === unitChoice)?.label ?? "تومان";
  const draft: ItemDraft = {
    name: name.trim(),
    category,
    unit: unit.trim(),
    price,
    portion: portionOn ? { label: portionLabel.trim(), perUnit: parseDigits(perUnitDraft) } : undefined,
  };
  // Same rules the store applies, so the button is only enabled for input it will accept.
  const checked = cleanCustomItem({ id: "custom-check", ...draft });
  // A bare number in a name or unit box is a mistake (e.g. the count typed as the consumption unit).
  const wordsOk = hasLetter(draft.name) && hasLetter(draft.unit) && (!portionOn || hasLetter(portionLabel.trim()));
  const valid = checked !== null && wordsOk && (portionOn ? checked.portion !== undefined : true);

  const reason = !draft.name
    ? "اسم جنس را بنویس."
    : !hasLetter(draft.name)
      ? "اسم جنس باید حروف داشته باشد، نه فقط عدد."
      : !draft.unit
        ? "واحد خرید را بنویس، مثلاً کیلوگرم یا بسته."
        : !hasLetter(draft.unit)
          ? "واحد خرید باید اسم باشد، مثل عدد، کیلوگرم یا بسته. قیمت را در کادر قیمت بنویس."
          : showPrice && unitChoice === "usd" && usedRate === null
            ? "نرخ دلار را وارد کن."
            : showPrice && !priceInRange(price)
              ? "قیمت هر واحد را وارد کن."
            : portionOn && portionLabel.trim() && !hasLetter(portionLabel)
              ? "واحد مصرف باید اسم باشد، مثل عدد یا گرم. تعدادش را در کادر «چند ... در هر ...» بنویس."
              : portionOn && !checked?.portion
                ? "واحد مصرف و اینکه چند تا از آن در هر واحد خرید است را وارد کن."
                : null;

  return (
    <form
      className="mt-3 flex flex-col gap-4 rounded-2xl bg-bg p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        onSave(draft, {
          usd: unitChoice === "usd" ? dollars : null,
          // The rate is shared by every dollar item, so only a rate that differs from the one in use is sent.
          rate: unitChoice === "usd" && typedRate !== null && typedRate !== usdRate?.rate ? typedRate : null,
        });
      }}
    >
      <label htmlFor={`${id}-name`} className={labelClass}>
        اسم جنس
      </label>
      <span className={fieldClass}>
        <input
          id={`${id}-name`}
          autoFocus={mode === "new"}
          maxLength={MAX_NAME_LENGTH}
          className={inputClass}
          value={name}
          placeholder="مثلاً عسل"
          onChange={(event) => setName(event.target.value)}
        />
      </span>

      <label htmlFor={`${id}-category`} className={labelClass}>
        دسته
      </label>
      <select
        id={`${id}-category`}
        value={category}
        onChange={(event) => setCategory(event.target.value as CategoryId)}
        className="min-h-12 w-full rounded-xl border border-line bg-surface px-4 text-base text-ink outline-none transition-colors focus:border-primary"
      >
        {CATEGORIES.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>

      <label htmlFor={`${id}-unit`} className={labelClass}>
        واحد خرید
      </label>
      <span className={fieldClass}>
        <input
          id={`${id}-unit`}
          maxLength={MAX_UNIT_LENGTH}
          className={inputClass}
          value={unit}
          placeholder="مثلاً کیلوگرم، بسته، شانه"
          onChange={(event) => setUnit(event.target.value)}
        />
      </span>

      {showPrice ? (
        <>
          <label htmlFor={`${id}-price`} className={labelClass}>
            قیمت هر {draft.unit || "واحد"}
          </label>
          <MoneyUnitPicker value={unitChoice} onChange={setUnitChoice} />
          <span className={fieldClass}>
            <input
              id={`${id}-price`}
              inputMode={unitChoice === "toman" ? "numeric" : "decimal"}
              className={`${inputClass} min-h-14 text-xl font-bold tabular-nums`}
              value={priceDraft}
              placeholder="۰"
              onChange={(event) => setPriceDraft(event.target.value)}
            />
            <span className="shrink-0 text-sm font-bold text-ink">{unitLabel}</span>
          </span>
          {unitChoice === "usd" ? (
            <>
              <label htmlFor={`${id}-rate`} className={labelClass}>
                نرخ دلار {usdRate ? (usdRate.source === "manual" ? "· دستی" : "· از فید") : "· هنوز نرخی نیست"}
              </label>
              <span className={fieldClass}>
                <input
                  id={`${id}-rate`}
                  inputMode="numeric"
                  className={`${inputClass} min-h-14 text-xl font-bold tabular-nums`}
                  value={rateDraft}
                  placeholder="مثلاً ۱۸۰۰۰۰"
                  onChange={(event) => setRateDraft(event.target.value)}
                />
                <span className="shrink-0 text-sm font-bold text-ink">تومان</span>
              </span>
              {typedRate !== null ? (
                <p className="text-xs leading-5 text-muted tabular-nums">
                  {formatWords(typedRate)} تومان
                </p>
              ) : null}
              <p className="text-xs leading-5 text-muted">این نرخ برای همهٔ اقلام دلاری یکی است.</p>
            </>
          ) : null}
          <p className="text-xs leading-5 text-muted tabular-nums">
            {price > 0
              ? unitChoice === "usd" && dollars !== null
                ? `${formatDecimal(dollars, 2)} دلار ≈ ${formatWords(price)} تومان`
                : `${formatWords(price)} تومان`
              : unitChoice === "usd"
                ? "مبلغ دلاری و نرخ دلار را وارد کن"
                : "مبلغ را وارد کن"}
          </p>
          {hint ? (
            <button
              type="button"
              className="min-h-11 rounded-xl border border-primary/40 bg-primary-soft px-3 py-2 text-start text-xs font-bold leading-5 text-primary"
              onClick={() => setUnitChoice(hint.switchTo)}
            >
              {hint.text}
            </button>
          ) : null}
        </>
      ) : (
        <p className="text-xs leading-5 text-muted">قیمت را با دکمه مداد کنار قیمت عوض کن.</p>
      )}

      <button
        type="button"
        role="switch"
        aria-checked={portionOn}
        onClick={() => setPortionOn((on) => !on)}
        className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-start transition-colors"
      >
        <span className="text-sm font-bold">برای مصرف روزانه هم باشد (برنامه تکرار)</span>
        <span
          aria-hidden="true"
          className={`flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors ${
            portionOn ? "bg-primary" : "bg-line"
          }`}
        >
          <span
            className={`size-6 rounded-full bg-surface shadow transition-transform ${
              portionOn ? "-translate-x-5" : "translate-x-0"
            }`}
          />
        </span>
      </button>

      {portionOn ? (
        <>
          <p className="rounded-xl border border-line bg-surface px-3 py-3 text-sm leading-6 text-muted">
            مثلاً تخم‌مرغ: واحد خرید «شانه»، واحد مصرف «عدد» و ۳۰ عدد در هر شانه.
          </p>
          <label htmlFor={`${id}-portion`} className={labelClass}>
            واحد مصرف
          </label>
          <span className={fieldClass}>
            <input
              id={`${id}-portion`}
              maxLength={MAX_PORTION_LABEL_LENGTH}
              className={inputClass}
              value={portionLabel}
              placeholder="مثلاً عدد، گرم، میلی‌لیتر"
              onChange={(event) => setPortionLabel(event.target.value)}
            />
          </span>
          <label htmlFor={`${id}-per`} className={labelClass}>
            چند {portionLabel.trim() || "واحد مصرف"} در هر {draft.unit || "واحد خرید"}؟
          </label>
          <span className={fieldClass}>
            <input
              id={`${id}-per`}
              inputMode="numeric"
              className={`${inputClass} tabular-nums`}
              value={perUnitDraft}
              placeholder="۰"
              onChange={(event) => setPerUnitDraft(event.target.value)}
            />
            <span className="shrink-0 text-sm font-bold text-ink tabular-nums">
              {parseDigits(perUnitDraft) > 0 ? formatNumber(parseDigits(perUnitDraft)) : ""}
            </span>
          </span>
        </>
      ) : hasSchedule ? (
        <p className="text-xs font-bold leading-5 text-danger">با ذخیره، برنامه تکرار این جنس پاک می‌شود.</p>
      ) : null}

      {reason ? <p className="text-xs leading-5 text-muted">{reason}</p> : null}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!valid}
          className="min-h-12 flex-1 rounded-xl bg-primary px-4 text-sm font-bold text-on-primary transition-colors disabled:opacity-40"
        >
          {mode === "new" ? "افزودن به سبد" : "ذخیره تغییرات"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-12 rounded-xl border border-line bg-surface px-5 text-sm font-bold transition-colors"
        >
          انصراف
        </button>
      </div>

      {mode === "builtin" && isEdited && onReset ? (
        <button type="button" className="min-h-11 text-sm font-bold text-primary" onClick={onReset}>
          برگشت به حالت اصلی
        </button>
      ) : null}

      {mode === "builtin" && onHide ? (
        <button
          type="button"
          className="flex min-h-11 items-center justify-center gap-2 text-sm font-bold text-primary"
          onClick={onHide}
        >
          <EyeOff className="size-4" strokeWidth={2} aria-hidden="true" />
          پنهان کردن از سبد
        </button>
      ) : null}

      {mode === "custom" && onRemove ? (
        <button
          type="button"
          className={`min-h-11 text-sm font-bold ${
            confirmRemove ? "rounded-xl bg-danger px-4 text-on-danger" : "text-danger"
          }`}
          onClick={() => {
            if (!confirmRemove) return setConfirmRemove(true);
            onRemove();
          }}
        >
          {confirmRemove ? "بله، این جنس از سبد حذف شود" : "حذف این جنس"}
        </button>
      ) : null}
    </form>
  );
}
