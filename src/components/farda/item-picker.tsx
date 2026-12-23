import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import type { CatalogItem, CategoryId } from "@/lib/farda/catalog";
import { activeGroup, groupItems } from "@/lib/farda/category-groups";
import { formatNumber } from "@/lib/farda/format";

/**
 * One colour per category: `solid` for the section header, `soft` for tints, `on` for text on `solid`.
 * The values are CSS variables from `src/styles.css`, so every theme has its own. None is the danger red.
 */
const categoryColors = (name: string) => ({
  solid: `var(--cat-${name}-solid)`,
  soft: `var(--cat-${name}-soft)`,
  on: "var(--cat-on)",
});
export const CATEGORY_COLORS: Record<CategoryId, { solid: string; soft: string; on: string }> = {
  dairy: categoryColors("dairy"),
  protein: categoryColors("protein"),
  staple: categoryColors("staple"),
  service: categoryColors("service"),
};

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Pick one item from a list split by category. The items are on the right under a coloured header for each
 * category; the categories are on the left, and tapping one scrolls the items to that category on its own.
 * While you scroll, the category you are in lights up on the left.
 */
export function ItemPicker({
  items,
  selectedId,
  disabledIds = [],
  onPick,
}: {
  items: readonly CatalogItem[];
  selectedId?: string;
  /** Items that cannot be picked here (already taken by another row). */
  disabledIds?: readonly string[];
  onPick: (item: CatalogItem) => void;
}) {
  const groups = groupItems(items);
  const paneRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef(new Map<CategoryId, HTMLElement>());
  // While a tap is scrolling the list, the scroll position must not move the highlight back.
  const lockUntil = useRef(0);
  const selectedGroup = groups.find((group) => group.items.some((item) => item.id === selectedId))?.id;
  const [active, setActive] = useState<CategoryId | undefined>(selectedGroup ?? groups[0]?.id);

  // Open on the category of the chosen item.
  useEffect(() => {
    const section = selectedGroup ? sectionRefs.current.get(selectedGroup) : undefined;
    if (section && paneRef.current) paneRef.current.scrollTop = section.offsetTop;
    // Only when the picker opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function goTo(id: CategoryId) {
    const pane = paneRef.current;
    const section = sectionRefs.current.get(id);
    if (!pane || !section) return;
    lockUntil.current = Date.now() + 700;
    setActive(id);
    pane.scrollTo({ top: section.offsetTop, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }

  function onScroll() {
    const pane = paneRef.current;
    if (!pane || Date.now() < lockUntil.current) return;
    const id = activeGroup(
      groups.map((group) => ({ id: group.id, top: sectionRefs.current.get(group.id)?.offsetTop ?? 0 })),
      pane.scrollTop,
    );
    if (id) setActive(id);
  }

  return (
    <div className="view-enter flex h-[min(60dvh,26rem)] overflow-hidden rounded-xl border border-line bg-surface">
      <div ref={paneRef} onScroll={onScroll} className="relative min-w-0 flex-1 overflow-y-auto overscroll-contain">
        {groups.map((group) => (
          <section
            key={group.id}
            ref={(element) => {
              if (element) sectionRefs.current.set(group.id, element);
              else sectionRefs.current.delete(group.id);
            }}
          >
            <h4
              className="sticky top-0 z-10 flex items-center justify-between gap-2 px-3 py-2 text-sm font-bold"
              style={{ backgroundColor: CATEGORY_COLORS[group.id].solid, color: CATEGORY_COLORS[group.id].on }}
            >
              <span>{group.label}</span>
              <span className="text-xs font-normal opacity-85 tabular-nums">{formatNumber(group.items.length)}</span>
            </h4>
            <ul>
              {group.items.map((item) => {
                const selected = item.id === selectedId;
                const taken = disabledIds.includes(item.id);
                return (
                  <li key={item.id} className="border-b border-line last:border-b-0">
                    <button
                      type="button"
                      disabled={taken}
                      aria-pressed={selected}
                      onClick={() => onPick(item)}
                      className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-start text-sm disabled:opacity-40"
                      style={selected ? { backgroundColor: CATEGORY_COLORS[group.id].soft } : undefined}
                    >
                      <span className="min-w-0">
                        <span className="block break-words font-bold">{item.name}</span>
                        <span className="block text-xs text-muted">
                          {taken ? "در همین فرم انتخاب شده" : item.unit}
                        </span>
                      </span>
                      {selected ? <Check className="size-4 shrink-0" strokeWidth={2.5} aria-hidden="true" /> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      <nav aria-label="دسته‌ها" className="flex w-24 shrink-0 flex-col gap-1 overflow-y-auto border-s border-line bg-bg p-1">
        {groups.map((group) => {
          const on = active === group.id;
          const colors = CATEGORY_COLORS[group.id];
          return (
            <button
              key={group.id}
              type="button"
              aria-current={on ? "true" : undefined}
              onClick={() => goTo(group.id)}
              className="flex min-h-11 items-center gap-1.5 rounded-lg px-2 py-2 text-start text-xs font-bold leading-4"
              style={on ? { backgroundColor: colors.soft, color: colors.solid } : undefined}
            >
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: colors.solid }} />
              <span className="min-w-0 break-words">{group.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
