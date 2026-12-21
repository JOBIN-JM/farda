import { useId, useRef, useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { expenseDayChoices } from "@/lib/farda/budget";
import type { DayKey } from "@/lib/farda/calendar";
import type { CatalogItem } from "@/lib/farda/catalog";
import { formatDayLabel, formatDecimal, formatToman, formatWords, parseDecimal } from "@/lib/farda/format";
import { MONEY_UNITS, parseMoney, type MoneyUnit } from "@/lib/farda/money-input";
import {
  MAX_PURCHASE_NOTE_LENGTH,
  buildPurchase,
  paidOf,
  type Discount,
  type Purchase,
  type PurchaseDraft,
  type PurchaseUnit,
} from "@/lib/farda/purchases";
import { priceAfterPurchase } from "@/lib/farda/purchase-price";
import { ItemPicker } from "./item-picker";
import { MoneyUnitPicker } from "./money-unit-picker";
import { convertQty } from "@/lib/farda/stock-view";

/** What the form hands back: one validated draft per item, and whether its price stays as it is. */
export type PurchaseEntry = { draft: PurchaseDraft; keepItemPrice: boolean };

/** The units a price or discount can be typed in here (dollars are for item prices only). */
type MoneyChoice = Exclude<MoneyUnit, "usd">;
const MONEY_CHOICES: readonly MoneyUnit[] = ["toman", "thousand", "million"];
const factorOf = (unit: MoneyChoice) => MONEY_UNITS.find((entry) => entry.id === unit)?.factor ?? 1;
const labelOf = (unit: MoneyChoice) => MONEY_UNITS.find((entry) => entry.id === unit)?.label ?? "تومان";

type Row = {
  key: number;
  /** The unit the price and a discount amount are typed in. */
  moneyUnit: MoneyChoice;
  itemId: string;
  qty: string;
  unit: PurchaseUnit;
  price: string;
  discountKind: Discount["kind"];
  discount: string;
  keepPrice: boolean;
};

const fieldClass = "flex items-center gap-2 rounded-xl border border-line bg-surface px-3 focus-within:border-primary";
const inputClass = "min-h-11 w-full min-w-0 bg-transparent py-2 text-base text-ink tabular-nums outline-none";
const selectClass =
  "min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink outline-none focus:border-primary";

const finite = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

function discountOf(row: Row): Discount | null {
  if (row.discount.trim() === "") return null;
  const value =
    row.discountKind === "amount" ? finite(parseMoney(row.discount, row.moneyUnit)) : finite(parseDecimal(row.discount));
  return value === null ? { kind: row.discountKind, value: Number.NaN } : { kind: row.discountKind, value };
}

function draftOf(row: Row, day: DayKey, note: string): PurchaseDraft {
  return {
    itemId: row.itemId,
    day,
    qty: finite(parseDecimal(row.qty)) ?? Number.NaN,
    unit: row.unit,
    price: finite(parseMoney(row.price, row.moneyUnit)) ?? Number.NaN,
    discount: discountOf(row),
    note,
  };
}

/**
 * Log one or more purchases at once (new), or change one logged purchase (edit).
 * Each item has its own amount, unit (purchase unit or consumption unit), price paid and discount.
 * A discount lowers what is paid and never the item's price.
 */
export function PurchaseForm({
  items,
  currentPrice,
  usdItemIds,
  today,
  defaultDay,
  initial,
  onSave,
  onClose,
}: {
  /** Items that can be bought (in edit mode only the purchase's own item is used). */
  items: CatalogItem[];
  /** The price in use for an item now (toman per purchase unit). */
  currentPrice: (item: CatalogItem) => number;
  /** Items priced in dollars: a purchase never changes their price. */
  usdItemIds: ReadonlySet<string>;
  today: DayKey;
  /** The day the form starts on when adding (default: today). */
  defaultDay?: DayKey;
  /** Set to edit this purchase instead of adding new ones. */
  initial?: Purchase;
  onSave: (entries: PurchaseEntry[]) => void;
  onClose: () => void;
}) {
  const uid = useId();
  const nextKey = useRef(1);
  const editing = initial !== undefined;
  const newRow = (item: CatalogItem): Row => ({
    key: nextKey.current++,
    itemId: item.id,
    moneyUnit: "toman",
    qty: "",
    unit: "purchase",
    price: String(currentPrice(item)),
    discountKind: "amount",
    discount: "",
    keepPrice: false,
  });
  const [pickerKey, setPickerKey] = useState<number | null>(null);
  const [day, setDay] = useState<DayKey>(initial?.day ?? defaultDay ?? today);
  const [note, setNote] = useState(initial?.note ?? "");
  const [rows, setRows] = useState<Row[]>(() =>
    initial
      ? [
          {
            key: 0,
            itemId: initial.itemId,
            moneyUnit: "toman",
            qty: String(initial.units),
            unit: "purchase",
            price: String(initial.price),
            discountKind: "amount",
            discount: initial.discount > 0 ? String(initial.discount) : "",
            keepPrice: true,
          },
        ]
      : items.length > 0
        ? [newRow(items[0])]
        : [],
  );

  const itemById = new Map(items.map((item) => [item.id, item]));
  const update = (key: number, patch: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const free = items.filter((item) => !rows.some((row) => row.itemId === item.id));

  /** Switching the unit keeps the money typed: 30000 toman becomes 30 thousand, not 30000 thousand. */
  function changeMoneyUnit(row: Row, unit: MoneyChoice) {
    if (unit === row.moneyUnit) return;
    const convert = (text: string) => {
      const toman = text.trim() === "" ? null : finite(parseMoney(text, row.moneyUnit));
      return toman === null ? text : String(Math.round((toman / factorOf(unit)) * 1000) / 1000);
    };
    update(row.key, {
      moneyUnit: unit,
      price: convert(row.price),
      discount: row.discountKind === "amount" ? convert(row.discount) : row.discount,
    });
  }

  const previews = rows.map((row) => {
    const item = itemById.get(row.itemId);
    const draft = draftOf(row, day, note);
    const purchase = item ? buildPurchase(item, draft, "preview", 0) : null;
    return { row, item, draft, purchase };
  });
  const valid = previews.length > 0 && previews.every((entry) => entry.purchase !== null);
  const totalPaid = previews.reduce((sum, entry) => sum + (entry.purchase ? paidOf(entry.purchase) : 0), 0);

  function submit() {
    if (!valid) return;
    onSave(previews.map((entry) => ({ draft: entry.draft, keepItemPrice: entry.row.keepPrice })));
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
      <label htmlFor={`${uid}-day`} className="text-sm text-muted">
        روز خرید
      </label>
      <select id={`${uid}-day`} className={selectClass} value={day} onChange={(event) => setDay(event.target.value)}>
        {expenseDayChoices(today, initial?.day ?? defaultDay ?? today).map((choice) => (
          <option key={choice} value={choice}>
            {formatDayLabel(choice)}
          </option>
        ))}
      </select>

      {previews.map(({ row, item, purchase }) => {
        if (!item) return null;
        const portion = item.portion;
        const current = currentPrice(item);
        const paidPrice = finite(parseMoney(row.price, row.moneyUnit));
        const discountToman = row.discountKind === "amount" ? finite(parseMoney(row.discount, row.moneyUnit)) : null;
        const usdPriced = usdItemIds.has(item.id);
        const willChange =
          !editing && paidPrice !== null
            ? priceAfterPurchase({ current, paid: Math.round(paidPrice), keep: row.keepPrice, usdPriced })
            : null;
        const priceDiffers = paidPrice !== null && Math.round(paidPrice) !== current;
        const id = `${uid}-${row.key}`;
        return (
          <fieldset key={row.key} className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-3">
            {editing ? (
              <p className="min-w-0 break-words text-base font-bold">{item.name}</p>
            ) : (
              <>
                <span className="text-sm text-muted">جنس</span>
                <button
                  type="button"
                  aria-expanded={pickerKey === row.key}
                  onClick={() => setPickerKey(pickerKey === row.key ? null : row.key)}
                  className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 text-start text-base text-ink"
                >
                  <span className="min-w-0 break-words font-bold">{item.name}</span>
                  <ChevronDown
                    className={`size-4 shrink-0 text-muted transition-transform ${pickerKey === row.key ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  />
                </button>
                {pickerKey === row.key ? (
                  <ItemPicker
                    items={items}
                    selectedId={item.id}
                    disabledIds={rows.filter((other) => other.key !== row.key).map((other) => other.itemId)}
                    onPick={(picked) => {
                      if (picked.id !== item.id) update(row.key, { ...newRow(picked), key: row.key });
                      setPickerKey(null);
                    }}
                  />
                ) : null}
              </>
            )}

            <label htmlFor={`${id}-qty`} className="text-sm text-muted">
              چقدر خریدی؟
            </label>
            <span className={fieldClass}>
              <input
                id={`${id}-qty`}
                inputMode="decimal"
                placeholder="۰"
                className={inputClass}
                value={row.qty}
                onChange={(event) => update(row.key, { qty: event.target.value })}
                onFocus={(event) => event.target.select()}
              />
              <span className="shrink-0 text-sm text-muted">{row.unit === "portion" && portion ? portion.label : item.unit}</span>
            </span>
            {portion ? (
              <div role="group" aria-label="واحد مقدار" className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-surface p-1">
                {(["purchase", "portion"] as const).map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    aria-pressed={row.unit === unit}
                    onClick={() => {
                      // Keep the amount that is typed: 12 eggs becomes 0.4 tray, not 12 trays.
                      const typed = finite(parseDecimal(row.qty));
                      const qty =
                        unit !== row.unit && typed !== null && typed > 0
                          ? String(Math.round(convertQty(item, typed, row.unit, unit) * 1000) / 1000)
                          : row.qty;
                      update(row.key, { unit, qty });
                    }}
                    className={`min-h-10 rounded-lg px-1 text-sm font-bold ${row.unit === unit ? "bg-primary text-on-primary" : "text-muted"}`}
                  >
                    {unit === "purchase" ? item.unit : portion.label}
                  </button>
                ))}
              </div>
            ) : null}

            <MoneyUnitPicker
              value={row.moneyUnit}
              units={MONEY_CHOICES}
              onChange={(unit) => unit !== "usd" && changeMoneyUnit(row, unit)}
            />
            <label htmlFor={`${id}-price`} className="text-sm text-muted">
              قیمت هر {item.unit}
            </label>
            <span className={fieldClass}>
              <input
                id={`${id}-price`}
                inputMode="numeric"
                className={inputClass}
                value={row.price}
                onChange={(event) => update(row.key, { price: event.target.value })}
                onFocus={(event) => event.target.select()}
              />
              <span className="shrink-0 text-sm text-muted">{labelOf(row.moneyUnit)}</span>
            </span>
            {paidPrice !== null && paidPrice > 0 ? (
              <p className="text-xs leading-5 text-muted tabular-nums">{formatWords(Math.round(paidPrice))} تومان</p>
            ) : null}
            {!editing && priceDiffers && usdPriced ? (
              <p className="text-xs leading-5 text-muted">این جنس دلاری است و با نرخ دلار می‌چرخد؛ قیمتش با این خرید عوض نمی‌شود.</p>
            ) : null}
            {!editing && priceDiffers && !usdPriced ? (
              <button
                type="button"
                role="switch"
                aria-checked={row.keepPrice}
                onClick={() => update(row.key, { keepPrice: !row.keepPrice })}
                className="flex min-h-11 w-full items-center justify-between gap-3 text-start"
              >
                <span className="text-sm font-bold">قیمت جنس تغییر نکند</span>
                <span
                  aria-hidden="true"
                  className={`flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors ${row.keepPrice ? "bg-primary" : "bg-line"}`}
                >
                  <span className={`size-6 rounded-full bg-surface shadow transition-transform ${row.keepPrice ? "-translate-x-5" : "translate-x-0"}`} />
                </span>
              </button>
            ) : null}
            {willChange !== null ? (
              <p className="text-xs leading-5 text-primary tabular-nums">قیمت این جنس در سبد به {formatToman(willChange)} تغییر می‌کند.</p>
            ) : null}

            <label htmlFor={`${id}-discount`} className="text-sm text-muted">
              تخفیف (اختیاری)
            </label>
            <div role="group" aria-label="نوع تخفیف" className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-surface p-1">
              {(["amount", "percent"] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={row.discountKind === kind}
                  onClick={() => update(row.key, { discountKind: kind, discount: "" })}
                  className={`min-h-10 rounded-lg px-1 text-sm font-bold ${row.discountKind === kind ? "bg-primary text-on-primary" : "text-muted"}`}
                >
                  {kind === "amount" ? "مبلغ" : "درصد"}
                </button>
              ))}
            </div>
            <span className={fieldClass}>
              <input
                id={`${id}-discount`}
                inputMode={row.discountKind === "amount" ? "numeric" : "decimal"}
                placeholder="۰"
                className={inputClass}
                value={row.discount}
                onChange={(event) => update(row.key, { discount: event.target.value })}
                onFocus={(event) => event.target.select()}
              />
              <span className="shrink-0 text-sm text-muted">{row.discountKind === "amount" ? labelOf(row.moneyUnit) : "٪"}</span>
            </span>
            {discountToman !== null && discountToman > 0 ? (
              <p className="text-xs leading-5 text-muted tabular-nums">{formatWords(Math.round(discountToman))} تومان تخفیف</p>
            ) : null}

            <p className="text-sm tabular-nums" aria-live="polite">
              {purchase ? (
                <>
                  پرداختی: <span className="font-bold">{formatToman(paidOf(purchase))}</span>
                  {purchase.discount > 0 ? <span className="text-muted"> · تخفیف {formatToman(purchase.discount)}</span> : null}
                  {row.unit === "portion" || !portion ? null : <span className="text-muted"> · {formatDecimal(purchase.base, 0)} {portion.label}</span>}
                </>
              ) : (
                <span className="text-muted">مقدار، قیمت و تخفیف را درست وارد کن (تخفیف از قیمت کل بیشتر نباشد).</span>
              )}
            </p>
            {!editing && rows.length > 1 ? (
              <button
                type="button"
                className="min-h-11 self-start text-sm font-bold text-muted"
                onClick={() => setRows((current) => current.filter((entry) => entry.key !== row.key))}
              >
                برداشتن این جنس از فرم
              </button>
            ) : null}
          </fieldset>
        );
      })}

      {!editing && free.length > 0 ? (
        <button
          type="button"
          onClick={() => setRows((current) => [...current, newRow(free[0])])}
          className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm font-bold text-primary"
        >
          <Plus className="size-4" strokeWidth={2.25} aria-hidden="true" />
          جنس دیگر
        </button>
      ) : null}

      <label htmlFor={`${uid}-note`} className="text-sm text-muted">
        توضیح (اختیاری)
      </label>
      <input
        id={`${uid}-note`}
        maxLength={MAX_PURCHASE_NOTE_LENGTH}
        placeholder="مثلاً فروشگاه X"
        className="min-h-11 w-full min-w-0 rounded-xl border border-line bg-surface px-3 py-2 text-base text-ink outline-none focus:border-primary"
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />

      {rows.length > 1 ? (
        <p className="text-sm tabular-nums">
          جمع پرداختی: <span className="font-bold">{formatToman(totalPaid)}</span>
        </p>
      ) : null}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!valid}
          className="min-h-11 flex-1 rounded-xl bg-primary text-sm font-bold text-on-primary disabled:opacity-40"
        >
          {editing ? "ذخیرهٔ تغییر" : "ثبت خرید"}
        </button>
        <button type="button" onClick={onClose} className="min-h-11 rounded-xl border border-line bg-surface px-4 text-sm font-bold">
          انصراف
        </button>
      </div>
    </form>
  );
}
