import { useEffect, useMemo, useState } from "react";
import { ChevronDown, List, Pencil, Plus, Repeat, Settings2, ShoppingCart } from "lucide-react";
import {
  CATEGORIES,
  basketTotal,
  categoryTotals,
  defaultPriceOf,
  priceOf,
  type CategoryId,
} from "@/lib/farda/catalog";
import { formatCompact, formatDecimal, formatNumber, formatToman } from "@/lib/farda/format";
import { describeSchedule, monthlyCount } from "@/lib/farda/schedule";
import { todayKey } from "@/lib/farda/calendar";
import { priceHistoryOf } from "@/lib/farda/price-log";
import { purchasesBetween } from "@/lib/farda/purchases";
import { CUSTOM_ID_PREFIX } from "@/lib/farda/items";
import {
  useEffectiveOverrides,
  useItems,
  useMonthDays,
  useMonthlyQty,
  usePlan,
  usePriceDate,
  useUsdRate,
  useVisibleItems,
} from "@/lib/farda/store";
import { BasketPanel } from "./basket-panel";
import { CATEGORY_COLORS } from "./item-picker";
import { ItemImport } from "./item-import";
import { ItemForm } from "./item-form";
import { PriceEditor } from "./price-editor";
import { PurchaseForm } from "./purchase-form";
import { PurchaseHistory } from "./purchase-history";
import { StockSection } from "./stock-section";
import { ScheduleEditor } from "./schedule-editor";
import { Stepper } from "./ui";
import { useCountUp } from "./use-count-up";

export function BasketView({
  scrollTarget = null,
  onConsumeScrollTarget,
}: {
  scrollTarget?: "stock" | null;
  onConsumeScrollTarget?: () => void;
} = {}) {
  const qty = usePlan((s) => s.qty);
  const setQty = usePlan((s) => s.setQty);
  const schedules = usePlan((s) => s.schedules);
  const setSchedule = usePlan((s) => s.setSchedule);
  const monthly = useMonthlyQty();
  const monthDays = useMonthDays();
  const priceOverrides = useEffectiveOverrides();
  const usdPrices = usePlan((s) => s.usdPrices);
  const usdRate = useUsdRate();
  const usdRateManual = usePlan((s) => s.usdRateManual);
  const feedRate = usePlan((s) => s.feed?.usd ?? null);
  const setUsdPrice = usePlan((s) => s.setUsdPrice);
  const setUsdRate = usePlan((s) => s.setUsdRate);
  const feedPrices = usePlan((s) => s.feed?.prices);
  const priceDate = usePriceDate();
  const resetPrice = usePlan((s) => s.resetPrice);
  const budget = usePlan((s) => s.budget);
  const allItems = useItems();
  const items = useVisibleItems();
  const hiddenIds = usePlan((s) => s.hiddenItems);
  const hideItem = usePlan((s) => s.hideItem);
  const showItem = usePlan((s) => s.showItem);
  const purchases = usePlan((s) => s.purchases);
  const stockCounts = usePlan((s) => s.stockCounts);
  const setStock = usePlan((s) => s.setStock);
  const familyMembers = usePlan((s) => s.familyMembers);
  const oneOffs = usePlan((s) => s.oneOffs);
  const priceLog = usePlan((s) => s.priceLog);
  const recordPrice = usePlan((s) => s.recordPrice);
  const addPurchase = usePlan((s) => s.addPurchase);
  const updatePurchase = usePlan((s) => s.updatePurchase);
  const removePurchase = usePlan((s) => s.removePurchase);
  const [buying, setBuying] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const today = useMemo(() => todayKey(), []);
  const usdItemIds = useMemo(() => new Set(Object.keys(usdPrices)), [usdPrices]);
  const monthPurchases = useMemo(
    () =>
      monthDays.length > 0
        ? purchasesBetween(purchases, monthDays[0], monthDays[monthDays.length - 1])
        : [],
    [purchases, monthDays],
  );
  const currentPrice = (item: (typeof items)[number]) => priceOf(item, priceOverrides, feedPrices);
  const hiddenList = allItems.filter((item) => hiddenIds.includes(item.id));
  const [hiddenOpen, setHiddenOpen] = useState(false);
  const itemEdits = usePlan((s) => s.itemEdits);
  const addCustomItem = usePlan((s) => s.addCustomItem);
  const updateCustomItem = usePlan((s) => s.updateCustomItem);
  const removeCustomItem = usePlan((s) => s.removeCustomItem);
  const editItem = usePlan((s) => s.editItem);
  const resetItem = usePlan((s) => s.resetItem);
  type PanelKind = "price" | "schedule" | "item";
  const [panel, setPanel] = useState<{ id: string; kind: PanelKind } | null>(null);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const importCustomItems = usePlan((s) => s.importCustomItems);
  const everyItem = useItems();
  const existingNames = useMemo(() => everyItem.map((item) => item.name), [everyItem]);
  const toggle = (id: string, kind: PanelKind) =>
    setPanel((current) => (current?.id === id && current.kind === kind ? null : { id, kind }));
  const total = basketTotal(monthly, priceOverrides, feedPrices, items);
  const totalsById = new Map(
    categoryTotals(monthly, priceOverrides, feedPrices, items).map((entry) => [
      entry.id,
      entry.total,
    ]),
  );
  const panelCategories = CATEGORIES.flatMap((category) => {
    const count = items.filter((item) => item.category === category.id).length;
    return count > 0
      ? [{ id: category.id, label: category.label, count, total: totalsById.get(category.id) ?? 0 }]
      : [];
  });

  const memberSections = familyMembers.map((member) => ({
    ...member,
    plannedItems: Object.entries(member.schedules)
      .map(([id, schedule]) => ({
        item: allItems.find((entry) => entry.id === id),
        schedule,
        qty: monthlyCount(schedule, monthDays),
      }))
      .filter(
        (entry): entry is { item: (typeof allItems)[number]; schedule: (typeof member.schedules)[string]; qty: number } =>
          Boolean(entry.item),
      ),
  }));
  const panelMembers = memberSections.map(({ id, name, plannedItems }) => ({ id, name, count: plannedItems.length }));

  /** Close the panel, then scroll the basket so that the category starts under the sticky bars. */
  function goToCategory(id: CategoryId) {
    setPanelOpen(false);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() =>
      document
        .getElementById(`basket-cat-${id}`)
        ?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }),
    );
  }
  function goToMember(id: string) {
    setPanelOpen(false);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() =>
      document
        .getElementById(`basket-member-${id}`)
        ?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }),
    );
  }
  const share = budget > 0 ? Math.round((total / budget) * 100) : 0;
  const left = budget - total;
  const shownTotal = useCountUp(total);

  useEffect(() => {
    if (scrollTarget !== "stock") return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const frame = requestAnimationFrame(() => {
      document
        .getElementById("basket-stock")
        ?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      onConsumeScrollTarget?.();
    });
    return () => cancelAnimationFrame(frame);
  }, [scrollTarget, onConsumeScrollTarget]);

  return (
    <div className="flex flex-col gap-5 pb-28">
      {panelOpen ? (
        <BasketPanel
          categories={panelCategories}
          members={panelMembers}
          onPick={goToCategory}
          onPickMember={goToMember}
          onClose={() => setPanelOpen(false)}
        />
      ) : null}
      <div>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-extrabold">سبد قیمت</h2>
          <div className="flex gap-2">
            <button
              type="button"
              aria-expanded={importing}
              onClick={() => {
                setImporting((open) => !open);
                setAdding(false);
                setBuying(false);
              }}
              className="flex min-h-11 items-center rounded-xl border border-line bg-surface px-3 text-sm font-bold text-primary"
            >
              چند جنس با هم
            </button>
            <button
              type="button"
              aria-expanded={adding}
              onClick={() => {
                setAdding((open) => !open);
                setImporting(false);
                setBuying(false);
              }}
              className="flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm font-bold text-primary"
            >
              <Plus className="size-4" strokeWidth={2.25} aria-hidden="true" />
              جنس جدید
            </button>
          </div>
        </div>
        {importing ? (
          <ItemImport
            existingNames={existingNames}
            onImport={importCustomItems}
            onClose={() => setImporting(false)}
          />
        ) : null}
        {adding ? (
          <ItemForm
            mode="new"
            usdRate={usdRate}
            onSave={(draft, extras) => {
              const id = addCustomItem(draft);
              if (id === null) return;
              if (extras.rate !== null) setUsdRate(extras.rate);
              if (extras.usd !== null) setUsdPrice(id, extras.usd);
              setAdding(false);
            }}
            onCancel={() => setAdding(false)}
          />
        ) : null}
        <p className="mt-3 text-sm leading-6 text-muted">
          قیمت‌ها از {priceDate} هستند و مقدار، مصرف یک ماه است. اگر جایی که خرید می‌کنی قیمت فرق
          دارد، روی قیمت بزن و عوضش کن؛ هر وقت خواستی به قیمت پیش‌فرض برمی‌گردد.
        </p>
        <button
          type="button"
          aria-expanded={buying}
          onClick={() => {
            setBuying((open) => !open);
            setAdding(false);
            setImporting(false);
          }}
          className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-3 text-sm font-bold text-on-primary"
        >
          <ShoppingCart className="size-4" strokeWidth={2.25} aria-hidden="true" />
          ثبت خرید
        </button>
        {buying ? (
          <PurchaseForm
            items={items}
            currentPrice={currentPrice}
            usdItemIds={usdItemIds}
            today={today}
            onSave={(entries) => {
              for (const { draft, keepItemPrice } of entries) addPurchase(draft, { keepItemPrice });
            }}
            onClose={() => setBuying(false)}
          />
        ) : null}
      </div>

      {CATEGORIES.map((category) => {
        const categoryItems = items.filter((item) => item.category === category.id);
        if (categoryItems.length === 0) return null;
        return (
          <section
            key={category.id}
            id={`basket-cat-${category.id}`}
            className="flex scroll-mt-20 flex-col gap-2"
          >
            {/* Stays under the app header while this category is on screen. */}
            <div
              className="sticky top-16 z-[5] overflow-hidden rounded-xl"
              style={{ backgroundColor: CATEGORY_COLORS[category.id].soft }}
            >
              <h3
                className="flex items-center gap-2 px-3 py-2.5 text-title font-extrabold"
                style={{ color: CATEGORY_COLORS[category.id].solid }}
              >
                <span
                  aria-hidden="true"
                  className="size-2.5 rounded-full"
                  style={{ backgroundColor: CATEGORY_COLORS[category.id].solid }}
                />
                <span className="min-w-0 flex-1">{category.label}</span>
                <span className="text-sm text-ink tabular-nums">
                  {formatCompact(totalsById.get(category.id) ?? 0)}
                </span>
                <span className="text-label font-normal text-muted tabular-nums">
                  {formatNumber(
                    total > 0 ? Math.round(((totalsById.get(category.id) ?? 0) / total) * 100) : 0,
                  )}
                  ٪
                </span>
              </h3>
              <div className="h-1 bg-line" aria-hidden="true">
                <div
                  className="h-full"
                  style={{
                    width: `${total > 0 ? ((totalsById.get(category.id) ?? 0) / total) * 100 : 0}%`,
                    backgroundColor: CATEGORY_COLORS[category.id].solid,
                  }}
                />
              </div>
            </div>
            <ul className="flex flex-col gap-2">
              {categoryItems.map((item) => {
                const isUserItem = item.id.startsWith(CUSTOM_ID_PREFIX);
                const count = monthly[item.id] ?? 0;
                const schedule = schedules[item.id];
                const repeats = schedule !== undefined;
                const defaultPrice = defaultPriceOf(item, feedPrices);
                const price = priceOf(item, priceOverrides, feedPrices);
                const priceEdited = price !== defaultPrice;
                const usdPrice = usdPrices[item.id] ?? null;
                const editing = panel?.id === item.id && panel.kind === "price";
                const scheduling = panel?.id === item.id && panel.kind === "schedule";
                const editingItem = panel?.id === item.id && panel.kind === "item";
                const line = count * price;
                return (
                  <li
                    key={item.id}
                    style={{ borderInlineStartColor: CATEGORY_COLORS[category.id].solid }}
                    className={`rounded-card border border-s-4 px-3 py-2 ${count > 0 ? "border-primary bg-primary-soft" : "border-line bg-surface"}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-bold">
                          <span className="min-w-0 break-words">{item.name}</span>
                          {isUserItem ? (
                            <span className="shrink-0 rounded-full bg-bg px-2 py-0.5 text-xs font-bold text-primary">
                              جنس من
                            </span>
                          ) : null}
                        </p>
                        <p className="mt-1 text-xs text-muted">هر {item.unit}</p>
                        {usdPrice !== null ? (
                          <p className="mt-1 text-xs text-muted tabular-nums">
                            {formatDecimal(usdPrice, 2)} دلار
                            {usdRate ? "" : " · نرخ دلار تعیین نشده"}
                          </p>
                        ) : null}
                        {priceEdited && !isUserItem ? (
                          <p className="mt-1 text-xs text-muted tabular-nums">
                            پیش‌فرض {formatCompact(defaultPrice)}
                          </p>
                        ) : null}
                      </div>
                      <div className="-my-1 flex shrink-0 flex-col items-end">
                        <button
                          type="button"
                          aria-expanded={editing}
                          aria-label={`ویرایش قیمت ${item.name}`}
                          onClick={() => toggle(item.id, "price")}
                          className={`flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm tabular-nums ${
                            priceEdited ? "font-bold text-primary" : "text-muted"
                          }`}
                        >
                          {formatCompact(price)}
                          <Pencil
                            className="size-3.5 text-muted"
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        </button>
                        {(priceEdited || usdPrice !== null) && !editing && !isUserItem ? (
                          <button
                            type="button"
                            onClick={() => resetPrice(item.id)}
                            className="min-h-9 px-2 text-xs font-bold text-primary"
                          >
                            برگشت به پیش‌فرض
                          </button>
                        ) : null}
                      </div>
                    </div>
                    {editing ? (
                      <PriceEditor
                        item={item}
                        price={price}
                        defaultPrice={defaultPrice}
                        usd={usdPrice}
                        rate={usdRate}
                        manualRate={usdRateManual}
                        feedRate={feedRate}
                        history={priceHistoryOf(priceLog, item.id)}
                        onSave={(next, note) => recordPrice(item.id, { price: next, note })}
                        onSaveUsd={(next, note) => recordPrice(item.id, { usd: next, note })}
                        onSaveRate={setUsdRate}
                        onReset={() => resetPrice(item.id)}
                        onClose={() => setPanel(null)}
                      />
                    ) : null}
                    <div className="mt-1 flex items-center justify-between gap-3">
                      <p
                        className={`text-sm tabular-nums ${count > 0 ? "font-extrabold" : "text-muted"}`}
                      >
                        {count > 0 ? formatToman(line) : "در سبد نیست"}
                      </p>
                      {repeats ? (
                        <p className="text-xs text-muted tabular-nums">
                          تکراری · {formatNumber(monthlyCount(schedule, monthDays))}{" "}
                          {item.portion?.label} در این ماه
                        </p>
                      ) : (
                        <Stepper
                          label={item.name}
                          value={qty[item.id] ?? 0}
                          onChange={(next) => setQty(item.id, next)}
                        />
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      {item.portion ? (
                        <button
                          type="button"
                          aria-expanded={scheduling}
                          onClick={() => toggle(item.id, "schedule")}
                          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl px-1 text-start text-sm font-bold text-primary"
                        >
                          <Repeat className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                          <span className="min-w-0">
                            {schedule
                              ? describeSchedule(schedule, item.portion.label)
                              : "برنامه تکرار (مثلاً روزهای هفته)"}
                          </span>
                        </button>
                      ) : (
                        <span className="flex-1" />
                      )}
                      <button
                        type="button"
                        aria-expanded={editingItem}
                        aria-label={`ویرایش جنس ${item.name}`}
                        onClick={() => toggle(item.id, "item")}
                        className="flex size-11 shrink-0 items-center justify-center rounded-xl text-muted"
                      >
                        <Settings2 className="size-5" strokeWidth={2} aria-hidden="true" />
                      </button>
                    </div>
                    {editingItem ? (
                      <ItemForm
                        mode={isUserItem ? "custom" : "builtin"}
                        item={item}
                        isEdited={item.id in itemEdits}
                        hasSchedule={repeats}
                        usd={usdPrice}
                        usdRate={usdRate}
                        onSave={(draft, extras) => {
                          if (isUserItem) {
                            updateCustomItem(item.id, draft);
                            if (extras.rate !== null) setUsdRate(extras.rate);
                            if (extras.usd !== null) setUsdPrice(item.id, extras.usd);
                            else if (usdPrice !== null) resetPrice(item.id);
                          } else editItem(item.id, draft);
                          setPanel(null);
                        }}
                        onCancel={() => setPanel(null)}
                        onRemove={() => {
                          removeCustomItem(item.id);
                          setPanel(null);
                        }}
                        onReset={() => {
                          resetItem(item.id);
                          setPanel(null);
                        }}
                        onHide={() => {
                          hideItem(item.id);
                          setPanel(null);
                        }}
                      />
                    ) : null}
                    {scheduling ? (
                      <ScheduleEditor
                        item={item}
                        schedule={schedule}
                        price={price}
                        monthDays={monthDays}
                        onSave={(next) => setSchedule(item.id, next)}
                        onRemove={() => setSchedule(item.id, null)}
                        onClose={() => setPanel(null)}
                      />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      {memberSections.length > 0 ? (
        <section aria-labelledby="basket-companions-heading" className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h3 id="basket-companions-heading" className="text-title font-extrabold">
              برنامه همراهان
            </h3>
            <span className="text-xs text-muted tabular-nums">
              {formatNumber(memberSections.length)} همراه
            </span>
          </div>
          <p className="text-xs leading-5 text-muted">
            برنامه هر همراه جداگانه ثبت می‌شود و در جمع سبد و خرید هفته از موجودی مشترک خانه حساب می‌شود.
          </p>
          {memberSections.map((member) => (
            <section
              key={member.id}
              id={`basket-member-${member.id}`}
              className="scroll-mt-20 rounded-card border border-line bg-surface p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-extrabold text-primary">
                    {member.name.slice(0, 1)}
                  </span>
                  <h4 className="truncate font-bold">برنامه {member.name}</h4>
                </div>
                <span className="shrink-0 text-xs text-muted tabular-nums">
                  {member.plannedItems.length > 0
                    ? `${formatNumber(member.plannedItems.length)} قلم`
                    : "بدون برنامه"}
                </span>
              </div>
              {member.plannedItems.length > 0 ? (
                <ul className="mt-2 divide-y divide-line">
                  {member.plannedItems.map(({ item, schedule, qty }) => (
                    <li key={item.id} className="flex items-start justify-between gap-3 py-2">
                      <div className="flex min-w-0 flex-1 items-start gap-2">
                        <span
                          aria-hidden="true"
                          className="mt-1.5 size-2 shrink-0 rounded-full"
                          style={{ backgroundColor: CATEGORY_COLORS[item.category].solid }}
                        />
                        <div className="min-w-0">
                          <p className="min-w-0 break-words text-sm font-bold">{item.name}</p>
                          {item.portion ? (
                            <p className="text-xs leading-5 text-muted">
                              {describeSchedule(schedule, item.portion.label)}
                            </p>
                          ) : null}
                        </div>
                      </div>
                      <span className="shrink-0 text-end text-xs font-bold tabular-nums text-muted">
                        {formatNumber(qty)} {item.portion?.label} در ماه
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted">
                  هنوز قلمی در برنامهٔ این همراه ثبت نشده است.
                </p>
              )}
            </section>
          ))}
        </section>
      ) : null}

      <PurchaseHistory
        purchases={monthPurchases}
        items={allItems}
        currentPrice={currentPrice}
        usdItemIds={usdItemIds}
        today={today}
        onUpdate={updatePurchase}
        onRemove={removePurchase}
      />

      <StockSection
        items={items}
        schedules={schedules}
        qty={qty}
        counts={stockCounts}
        purchases={purchases}
        monthly={monthly}
        currentPrice={currentPrice}
        today={today}
        familyMembers={familyMembers}
        oneOffs={oneOffs}
        onSetStock={setStock}
        onBuy={addPurchase}
      />

      {hiddenList.length > 0 ? (
        <section className="rounded-card border border-line bg-surface">
          <button
            type="button"
            aria-expanded={hiddenOpen}
            onClick={() => setHiddenOpen((open) => !open)}
            className="flex min-h-11 w-full items-center justify-between gap-3 px-3 text-sm font-bold"
          >
            جنس‌های پنهان ({formatNumber(hiddenList.length)})
            <ChevronDown
              className={`size-4 text-muted transition-transform ${hiddenOpen ? "rotate-180" : ""}`}
              strokeWidth={2}
              aria-hidden="true"
            />
          </button>
          {hiddenOpen ? (
            <ul className="flex flex-col border-t border-line px-3">
              {hiddenList.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 border-b border-line py-1 last:border-b-0"
                >
                  <p className="min-w-0 text-sm">{item.name}</p>
                  <button
                    type="button"
                    aria-label={`نمایش دوباره ${item.name}`}
                    onClick={() => showItem(item.id)}
                    className="min-h-11 shrink-0 px-2 text-sm font-bold text-primary"
                  >
                    نمایش دوباره
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      <p className="text-xs leading-6 text-muted">
        خوراک از میانگین گزارش‌شده برای آبان ۱۴۰۵ است؛ شیر لیتری حدود ۱۴۰ هزار، تخم‌مرغ شانه ۳۰تایی
        حدود ۵۵۰ هزار، مرغ حدود ۳۴۰ هزار، برنج ایرانی حدود ۵۴۵ هزار و روغن مایع حدود ۴۰۴ هزار تومان.
        اینترنت، تعرفه همراه اول و ایرانسل بعد از افزایش اول آبان است. اشتراک‌ها تعرفه یک‌ماهه
        اعلام‌شده همان ماه‌اند. شهر و فروشگاه فرق می‌کند.
      </p>

      <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 rounded-card border border-line bg-surface p-3 shadow-lg">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setPanelOpen(true)}
            className="flex min-h-11 items-center gap-1.5 rounded-xl border border-line px-3 text-sm font-bold text-primary"
          >
            <List className="size-4" strokeWidth={2.25} aria-hidden="true" />
            دسته‌ها
          </button>
          <div className="text-end">
            <p className="text-label text-muted">جمع سبد</p>
            <p className="text-figure font-extrabold tabular-nums">{formatCompact(shownTotal)}</p>
          </div>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
          <div
            className={`h-full ${left < 0 ? "bg-danger" : "bg-primary"}`}
            style={{ width: `${Math.min(100, share)}%` }}
          />
        </div>
        <p className="mt-1 text-label text-muted tabular-nums">
          {share.toLocaleString("fa-IR")}٪ بودجه ·{" "}
          {left >= 0 ? (
            `${formatCompact(left)} قبل از پس‌انداز هدف می‌ماند`
          ) : (
            <span className="font-bold text-danger">
              {formatCompact(Math.abs(left))} از بودجه بیشتر است
            </span>
          )}
        </p>
      </div>
    </div>
  );
}
