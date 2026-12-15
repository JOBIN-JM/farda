import { useState } from "react";
import type { DayKey } from "@/lib/farda/calendar";
import type { CatalogItem } from "@/lib/farda/catalog";
import { formatDayLabel, formatDecimal, formatToman } from "@/lib/farda/format";
import { paidOf, type Purchase, type PurchaseDraft } from "@/lib/farda/purchases";
import { PurchaseForm } from "./purchase-form";

/**
 * The purchases logged in the shown period, newest first. Each can be changed or deleted.
 * Deleting takes its stock and budget effect back, but a price change it caused stays.
 */
export function PurchaseHistory({
  purchases,
  items,
  currentPrice,
  usdItemIds,
  today,
  onUpdate,
  onRemove,
}: {
  purchases: Purchase[];
  /** Every item, hidden ones too, so an old purchase still shows its name. */
  items: CatalogItem[];
  currentPrice: (item: CatalogItem) => number;
  usdItemIds: ReadonlySet<string>;
  today: DayKey;
  onUpdate: (id: string, draft: PurchaseDraft) => void;
  onRemove: (id: string) => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  if (purchases.length === 0) return null;
  const itemById = new Map(items.map((item) => [item.id, item]));
  const shown = [...purchases].reverse();

  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-bold text-muted">خریدهای این ماه</h3>
      <ul className="flex flex-col gap-2">
        {shown.map((purchase) => {
          const item = itemById.get(purchase.itemId);
          const editing = editingId === purchase.id;
          return (
            <li key={purchase.id} className="rounded-card border border-line bg-surface px-3 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="min-w-0 break-words font-bold">{item?.name ?? "جنس حذف‌شده"}</p>
                  <p className="mt-1 text-xs leading-5 text-muted tabular-nums">
                    {formatDayLabel(purchase.day)} · {formatDecimal(purchase.units, 2)} {item?.unit ?? ""}
                    {item?.portion ? ` (${formatDecimal(purchase.base, 0)} ${item.portion.label})` : ""}
                    {purchase.note ? ` · ${purchase.note}` : ""}
                  </p>
                </div>
                <div className="shrink-0 text-end tabular-nums">
                  <p className="text-sm font-bold">{formatToman(paidOf(purchase))}</p>
                  {purchase.discount > 0 ? <p className="text-xs text-muted">تخفیف {formatToman(purchase.discount)}</p> : null}
                </div>
              </div>
              <div className="mt-1 flex items-center gap-1">
                {item ? (
                  <button
                    type="button"
                    aria-expanded={editing}
                    onClick={() => {
                      setEditingId(editing ? null : purchase.id);
                      setConfirmId(null);
                    }}
                    className="min-h-11 px-2 text-sm font-bold text-primary"
                  >
                    ویرایش
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setConfirmId(confirmId === purchase.id ? null : purchase.id);
                    setEditingId(null);
                  }}
                  className="min-h-11 px-2 text-sm font-bold text-danger"
                >
                  حذف
                </button>
              </div>
              {confirmId === purchase.id ? (
                <div className="mt-1 flex flex-col gap-2 rounded-xl bg-bg p-3">
                  <p className="text-xs leading-5 text-muted">
                    این خرید از موجودی و بودجه برمی‌گردد. اگر با این خرید قیمت جنس عوض شده بود، قیمت خودکار برنمی‌گردد.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onRemove(purchase.id);
                        setConfirmId(null);
                      }}
                      className="min-h-11 flex-1 rounded-xl border border-danger bg-surface text-sm font-bold text-danger"
                    >
                      حذف شود
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmId(null)}
                      className="min-h-11 rounded-xl border border-line bg-surface px-4 text-sm font-bold"
                    >
                      انصراف
                    </button>
                  </div>
                </div>
              ) : null}
              {editing && item ? (
                <PurchaseForm
                  items={[item]}
                  currentPrice={currentPrice}
                  usdItemIds={usdItemIds}
                  today={today}
                  initial={purchase}
                  onSave={([entry]) => onUpdate(purchase.id, entry.draft)}
                  onClose={() => setEditingId(null)}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
