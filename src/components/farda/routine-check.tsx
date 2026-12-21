import { useState } from "react";
import { formatDecimal, formatNumber, formatToman, formatWords, parseDecimal } from "@/lib/farda/format";
import { parseMoney } from "@/lib/farda/money-input";
import type { CatalogItem } from "@/lib/farda/catalog";
import type { DayUseRow } from "@/lib/farda/day-plan";
import { buildPurchase, paidOf, type PurchaseDraft } from "@/lib/farda/purchases";
import type { DayPurchase } from "@/lib/farda/routine-check";
import type { DayKey } from "@/lib/farda/calendar";

const finite = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

/**
 * The scheduled items used on the day, each with a switch "I did not use it". Switching it on takes the item out
 * of that day (and gives its amount back); the rows already taken out stay so the switch can be turned off.
 */
export function RoutineUseList({
  used,
  skipped,
  onToggle,
}: {
  used: DayUseRow[];
  skipped: DayUseRow[];
  onToggle: (row: DayUseRow) => void;
}) {
  if (used.length === 0 && skipped.length === 0) return null;
  const rows = [...used.map((row) => ({ row, off: false })), ...skipped.map((row) => ({ row, off: true }))];
  return (
    <section className="mt-3 rounded-xl bg-surface p-3">
      <h3 className="text-sm font-bold">از اقلام روتین این روز، کدام را مصرف نکردی؟</h3>
      <ul className="mt-1 flex flex-col">
        {rows.map(({ row, off }) => (
          <li key={row.item.id} className="border-b border-line last:border-b-0">
            <button
              type="button"
              role="switch"
              aria-checked={off}
              onClick={() => onToggle(row)}
              className="flex min-h-12 w-full items-center justify-between gap-3 py-2 text-start"
            >
              <span className="min-w-0">
                <span className={`block break-words text-sm font-bold ${off ? "text-muted line-through" : ""}`}>{row.item.name}</span>
                <span className="block text-xs text-muted tabular-nums">
                  {formatNumber(row.qty)} {row.item.portion?.label}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="text-xs font-bold text-muted">مصرف نکردم</span>
                <span
                  aria-hidden="true"
                  className={`flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors ${off ? "bg-primary" : "bg-line"}`}
                >
                  <span className={`size-6 rounded-full bg-surface shadow transition-transform ${off ? "-translate-x-5" : "translate-x-0"}`} />
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function BuyForm({
  item,
  day,
  price,
  onSave,
  onCancel,
}: {
  item: CatalogItem;
  day: DayKey;
  price: number;
  onSave: (draft: PurchaseDraft) => void;
  onCancel: () => void;
}) {
  const [qty, setQty] = useState("1");
  const [paid, setPaid] = useState(String(price));
  const draft: PurchaseDraft = {
    itemId: item.id,
    day,
    qty: finite(parseDecimal(qty)) ?? Number.NaN,
    unit: "purchase",
    price: finite(parseMoney(paid, "toman")) ?? Number.NaN,
  };
  const purchase = buildPurchase(item, draft, "preview", 0);
  const id = `routine-buy-${item.id}`;
  const fieldClass = "flex items-center gap-2 rounded-xl border border-line bg-surface px-3 focus-within:border-primary";
  const inputClass = "min-h-11 w-full min-w-0 bg-transparent py-2 text-base text-ink tabular-nums outline-none";
  return (
    <form
      className="mb-2 flex flex-col gap-2 rounded-xl bg-bg p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (purchase) onSave(draft);
      }}
    >
      <label htmlFor={`${id}-qty`} className="text-sm text-muted">
        چقدر خریدی؟
      </label>
      <span className={fieldClass}>
        <input
          id={`${id}-qty`}
          autoFocus
          inputMode="decimal"
          className={inputClass}
          value={qty}
          onChange={(event) => setQty(event.target.value)}
          onFocus={(event) => event.target.select()}
        />
        <span className="shrink-0 text-sm text-muted">{item.unit}</span>
      </span>
      <label htmlFor={`${id}-price`} className="text-sm text-muted">
        قیمت هر {item.unit}
      </label>
      <span className={fieldClass}>
        <input
          id={`${id}-price`}
          inputMode="numeric"
          className={inputClass}
          value={paid}
          onChange={(event) => setPaid(event.target.value)}
          onFocus={(event) => event.target.select()}
        />
        <span className="shrink-0 text-sm text-muted">تومان</span>
      </span>
      <p className="text-xs leading-5 text-muted tabular-nums" aria-live="polite">
        {purchase
          ? `پرداختی ${formatToman(paidOf(purchase))}${Math.round(draft.price) !== Math.round(price) ? " · قیمت این جنس هم به این عدد تغییر می‌کند" : ""}`
          : "مقدار و قیمت را درست وارد کن."}
        {draft.price > 0 && Number.isFinite(draft.price) ? ` (${formatWords(Math.round(draft.price))} تومان برای هر ${item.unit})` : ""}
      </p>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!purchase}
          className="min-h-11 flex-1 rounded-xl bg-primary text-sm font-bold text-on-primary disabled:opacity-40"
        >
          ثبت خرید
        </button>
        <button type="button" onClick={onCancel} className="min-h-11 rounded-xl border border-line bg-surface px-4 text-sm font-bold">
          انصراف
        </button>
      </div>
    </form>
  );
}

/**
 * The items with a repeat schedule, each with "I bought it". It opens a short form (amount and price) and logs a
 * purchase for the day. What was already logged for the day is shown next to the item.
 */
export function RoutineBuyList({
  items,
  day,
  bought,
  currentPrice,
  onBuy,
}: {
  items: CatalogItem[];
  day: DayKey;
  bought: Map<string, DayPurchase>;
  currentPrice: (item: CatalogItem) => number;
  onBuy: (draft: PurchaseDraft) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (items.length === 0) return null;
  return (
    <section className="mt-3 rounded-xl bg-surface p-3">
      <h3 className="text-sm font-bold">از اقلام روتین، کدام را خریدی؟</h3>
      <ul className="mt-1 flex flex-col">
        {items.map((item) => {
          const entry = bought.get(item.id);
          const open = openId === item.id;
          return (
            <li key={item.id} className="border-b border-line last:border-b-0">
              <div className="flex min-h-12 items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="min-w-0 break-words text-sm font-bold">{item.name}</p>
                  {entry ? (
                    <p className="text-xs text-primary tabular-nums">
                      ثبت شد: {formatDecimal(entry.units, 2)} {item.unit} · {formatToman(entry.paid)}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenId(open ? null : item.id)}
                  className="min-h-11 shrink-0 rounded-xl border border-primary px-3 text-xs font-bold text-primary"
                >
                  {entry ? "خرید دیگر" : "خریدم"}
                </button>
              </div>
              {open ? (
                <BuyForm
                  item={item}
                  day={day}
                  price={currentPrice(item)}
                  onSave={(draft) => {
                    onBuy(draft);
                    setOpenId(null);
                  }}
                  onCancel={() => setOpenId(null)}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
