import { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import type { CategoryId } from "@/lib/farda/catalog";
import { formatCompact, formatNumber } from "@/lib/farda/format";
import { CATEGORY_COLORS } from "./item-picker";

export type PanelCategory = { id: CategoryId; label: string; count: number; total: number };

/**
 * A panel that slides in from the side of the basket with the categories, each in its own colour with how
 * many items it holds, what it costs this month and its share of the basket. Tapping one closes the panel
 * and the basket scrolls to that category.
 * It is a plain list of sections on purpose: a section for people (what to buy for each person) can be added next to
 * the categories later.
 */
export function BasketPanel({
  categories,
  onPick,
  onClose,
}: {
  categories: PanelCategory[];
  onPick: (id: CategoryId) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const [closing, setClosing] = useState(false);
  // Let the slide-out finish before the parent removes the panel.
  const leave = (after: () => void) => {
    setClosing(true);
    window.setTimeout(after, 200);
  };
  const closeRef = useRef<HTMLButtonElement>(null);
  const sum = categories.reduce((total, category) => total + category.total, 0);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") leave(onClose);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className={`fixed inset-0 z-50 flex bg-scrim/40 ${closing ? "drawer-out" : "drawer-in"}`}
      onClick={(event) => {
        if (event.target === event.currentTarget) leave(onClose);
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex h-full w-[min(20rem,86vw)] flex-col gap-4 overflow-y-auto overscroll-contain bg-bg p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-lg font-extrabold">
            دسته‌های سبد
          </h2>
          <button
            ref={closeRef}
            type="button"
            aria-label="بستن"
            onClick={() => leave(onClose)}
            className="flex size-11 items-center justify-center rounded-xl border border-line bg-surface"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="دسته‌ها">
          <ul className="flex flex-col gap-2">
            {categories.map((category) => {
              const colors = CATEGORY_COLORS[category.id];
              const share = sum > 0 ? Math.round((category.total / sum) * 100) : 0;
              return (
                <li key={category.id}>
                  <button
                    type="button"
                    onClick={() => leave(() => onPick(category.id))}
                    className="flex min-h-16 w-full items-center gap-3 rounded-xl px-3 py-3 text-start"
                    style={{ backgroundColor: colors.soft }}
                  >
                    <span
                      aria-hidden="true"
                      className="h-10 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: colors.solid }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold" style={{ color: colors.solid }}>
                        {category.label}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted tabular-nums">
                        {formatNumber(category.count)} جنس · {formatNumber(share)}٪ سبد
                      </span>
                      <span
                        aria-hidden="true"
                        className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-surface/70"
                      >
                        <span
                          className="block h-full rounded-full"
                          style={{ width: `${share}%`, backgroundColor: colors.solid }}
                        />
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-extrabold tabular-nums">
                      {formatCompact(category.total)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>
    </div>
  );
}
