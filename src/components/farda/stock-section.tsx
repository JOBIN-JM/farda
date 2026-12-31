import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { weekdayOf, type DayKey } from "@/lib/farda/calendar";
import type { CatalogItem } from "@/lib/farda/catalog";
import { formatDecimal, formatNumber, formatToman, parseDecimal } from "@/lib/farda/format";
import type { Purchase, PurchaseDraft, PurchaseUnit } from "@/lib/farda/purchases";
import type { Schedule } from "@/lib/farda/schedule";
import { flowsFor, type StockCount } from "@/lib/farda/stock";
import { createFamilyUsage, type FamilyMember } from "@/lib/farda/family";
import { oneOffsOn, type OneOffUse } from "@/lib/farda/one-off";
import { boughtDraft, convertQty, stockRows, toStockBase, type StockRow } from "@/lib/farda/stock-view";
import { weekSuggestion } from "@/lib/farda/weekly";

const inputClass = "min-h-11 w-full min-w-0 bg-transparent py-2 text-base text-ink tabular-nums outline-none";

/** "12", "۰٫۴", and two decimals under one so that a tiny amount never shows as zero ("۰٫۰۳"). */
function amount(n: number): string {
  const places = Math.abs(n) < 1 ? 2 : 1;
  const factor = 10 ** places;
  const rounded = Math.round(n * factor) / factor;
  return formatDecimal(rounded, Number.isInteger(rounded) ? 0 : places);
}

/** "۱٫۵ شانه (۴۵ عدد)" */
function stockText(item: CatalogItem, base: number, units: number): string {
  return item.portion ? `${amount(units)} ${item.unit} (${amount(base)} ${item.portion.label})` : `${amount(base)} ${item.unit}`;
}

function StockEditor({
  item,
  current,
  onSave,
  onClose,
}: {
  item: CatalogItem;
  current: number;
  onSave: (base: number) => void;
  onClose: () => void;
}) {
  const portion = item.portion;
  const [unit, setUnit] = useState<PurchaseUnit>(portion ? "portion" : "purchase");
  const [text, setText] = useState(String(Math.round(current * 10) / 10));
  const parsed: number | null = parseDecimal(text);
  const typed = text.trim() === "" || parsed === null ? Number.NaN : parsed;
  const base = toStockBase(item, typed, unit);
  const id = `stock-${item.id}`;
  return (
    <form
      className="mt-2 flex flex-col gap-2 rounded-xl bg-bg p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (base === null) return;
        onSave(base);
        onClose();
      }}
    >
      <label htmlFor={id} className="text-sm text-muted">
        الان چقدر {item.name} داری؟
      </label>
      <span className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 focus-within:border-primary">
        <input
          id={id}
          autoFocus
          inputMode="decimal"
          className={inputClass}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onFocus={(event) => event.target.select()}
        />
        <span className="shrink-0 text-sm text-muted">{unit === "portion" && portion ? portion.label : item.unit}</span>
      </span>
      {portion ? (
        <div role="group" aria-label="واحد مقدار" className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-surface p-1">
          {(["purchase", "portion"] as const).map((entry) => (
            <button
              key={entry}
              type="button"
              aria-pressed={unit === entry}
              onClick={() => {
                // Switching the unit keeps the amount, so 12 eggs becomes 0.4 tray and not 12 trays.
                if (entry !== unit && base !== null && text.trim() !== "") {
                  const converted = convertQty(item, typed, unit, entry);
                  setText(String(Math.round(converted * 1000) / 1000));
                }
                setUnit(entry);
              }}
              className={`min-h-10 rounded-lg px-1 text-sm font-bold ${unit === entry ? "bg-primary text-on-primary" : "text-muted"}`}
            >
              {entry === "purchase" ? item.unit : portion.label}
            </button>
          ))}
        </div>
      ) : null}
      <p className="text-xs leading-5 text-muted">اگر چیزی نمانده، صفر بنویس. از فردا مصرف از روی برنامه کم می‌شود.</p>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={base === null}
          className="min-h-11 flex-1 rounded-xl bg-primary text-sm font-bold text-on-primary disabled:opacity-40"
        >
          ذخیرهٔ موجودی
        </button>
        <button type="button" onClick={onClose} className="min-h-11 rounded-xl border border-line bg-surface px-4 text-sm font-bold">
          انصراف
        </button>
      </div>
    </form>
  );
}

/**
 * Home stock and the shopping list for the week. Stock is worked out from the last count, the purchases and
 * the repeat schedule, so nothing has to be typed day by day; skipping a day on the calendar gives it back.
 */
export function StockSection({
  items,
  schedules,
  qty,
  counts,
  purchases,
  monthly,
  currentPrice,
  today,
  familyMembers,
  oneOffs,
  onSetStock,
  onBuy,
}: {
  /** Items that count in the basket (hidden ones left out). */
  items: CatalogItem[];
  schedules: Record<string, Schedule>;
  /** Fixed monthly quantity for items without a schedule (purchase units). */
  qty: Record<string, number>;
  counts: Record<string, StockCount>;
  purchases: Purchase[];
  /** Planned quantity of this month per item (purchase units). */
  monthly: Record<string, number>;
  currentPrice: (item: CatalogItem) => number;
  today: DayKey;
  familyMembers: FamilyMember[];
  oneOffs: OneOffUse[];
  onSetStock: (id: string, base: number) => void;
  onBuy: (draft: PurchaseDraft) => void;
}) {
  const [open, setOpen] = useState(false);
  // On a Friday the rest of the week is empty, so start with the next week.
  const [which, setWhich] = useState<"rest" | "next">(weekdayOf(today) === 6 ? "next" : "rest");
  const [editingId, setEditingId] = useState<string | null>(null);

  const familyUsage = useMemo(() => createFamilyUsage(familyMembers), [familyMembers]);
  const flows = useMemo(
    () =>
      flowsFor({ items, schedules, fixedQty: qty, counts, purchases }).map((flow) => ({
        ...flow,
        usage: (day: DayKey) =>
          flow.usage(day) +
          familyUsage(flow.item.id, day) +
          oneOffsOn(oneOffs, day)
            .filter((use) => use.itemId === flow.item.id)
            .reduce((sum, use) => sum + use.qty, 0),
      })),
    [items, schedules, qty, counts, purchases, familyUsage, oneOffs],
  );
  // The list of stock is only worked out while the card is open; the shopping list above it is always needed.
  const rows = useMemo(() => (open ? stockRows(flows, monthly, today) : []), [open, flows, monthly, today]);
  const lines = useMemo(() => weekSuggestion(flows, today, which), [flows, today, which]);
  const itemById = new Map(items.map((item) => [item.id, item]));
  const consumersLabel = (itemId: string) => {
    const names = familyMembers
      .filter((member) => member.schedules[itemId] !== undefined)
      .map((member) => member.name);
    if (names.length === 0) return null;
    const hasHomePlan = schedules[itemId] !== undefined || (qty[itemId] ?? 0) > 0;
    const parts = hasHomePlan ? ["خانه", ...names] : names;
    return `در برنامه: ${parts.join("، ")}`;
  };

  return (
    <section id="basket-stock" className="scroll-mt-20 rounded-card border border-line bg-surface">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-start"
      >
        <span className="min-w-0">
          <span className="block font-bold">موجودی خانه و خرید هفته</span>
          <span className="block text-xs leading-5 text-muted">
            {lines.length > 0 ? `${formatNumber(lines.length)} جنس برای خرید` : "چیزی برای خرید نیست"}
            {familyMembers.length > 0 ? " · مشترک با برنامه همراهان" : ""}
          </span>
        </span>
        <ChevronDown className={`size-5 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>

      {open ? (
        <div className="flex flex-col gap-4 border-t border-line px-4 py-4">
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-bold">چه بخرم؟</h3>
            <div role="group" aria-label="بازهٔ خرید" className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-bg p-1">
              {(
                [
                  { id: "rest", label: "بقیهٔ این هفته" },
                  { id: "next", label: "هفتهٔ بعد" },
                ] as const
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={which === option.id}
                  onClick={() => setWhich(option.id)}
                  className={`min-h-10 rounded-lg px-1 text-sm font-bold ${which === option.id ? "bg-primary text-on-primary" : "text-muted"}`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {lines.length === 0 ? (
              <p className="text-xs leading-5 text-muted">
                موجودی برای این بازه کافی است، یا برای اقلام هنوز برنامهٔ مصرف و موجودی ثبت نشده.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {lines.map((line) => {
                  const item = itemById.get(line.id);
                  if (!item) return null;
                  const price = currentPrice(item);
                  const consumers = consumersLabel(line.id);
                  return (
                    <li key={line.id} className="flex items-center justify-between gap-3 rounded-xl bg-bg px-3 py-2">
                      <div className="min-w-0">
                        <p className="min-w-0 break-words font-bold">{item.name}</p>
                        <p className="text-xs leading-5 text-muted tabular-nums">
                          بخر: {amount(line.buyUnits)} {item.unit}
                          {item.portion ? ` · کمبود ${amount(line.buy)} ${item.portion.label}` : ""}
                          {" · "}≈ {formatToman(Math.round(line.buyUnits * price))}
                        </p>
                        {consumers ? (
                          <p className="text-xs leading-5 text-muted">{consumers}</p>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => onBuy(boughtDraft(line, price, today))}
                        className="min-h-11 shrink-0 rounded-xl border border-primary px-3 text-sm font-bold text-primary"
                      >
                        خریدم
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-bold">موجودی الان</h3>
            {rows.length === 0 ? (
              <p className="text-xs leading-5 text-muted">هنوز موجودی‌ای ثبت نشده. با «ثبت خرید» یا شمردن موجودی شروع کن.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {rows.map((row: StockRow) => {
                  const editing = editingId === row.item.id;
                  return (
                    <li key={row.item.id} className="rounded-xl bg-bg px-3 py-2">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="min-w-0 break-words font-bold">{row.item.name}</p>
                          <p className="text-xs leading-5 text-muted tabular-nums">
                            {row.base > 0 ? stockText(row.item, row.base, row.units) : "تمام شده"}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-expanded={editing}
                          onClick={() => setEditingId(editing ? null : row.item.id)}
                          className="min-h-11 shrink-0 px-2 text-sm font-bold text-primary"
                        >
                          ثبت موجودی
                        </button>
                      </div>
                      {editing ? (
                        <StockEditor
                          item={row.item}
                          current={row.base}
                          onSave={(base) => onSetStock(row.item.id, base)}
                          onClose={() => setEditingId(null)}
                        />
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
