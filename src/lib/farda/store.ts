import { useMemo, useState } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  CATALOG,
  MAX_ITEM_PRICE,
  PRICE_AS_OF,
  basketTotal,
  defaultPriceOf,
  portionsPerUnit,
  type CatalogItem,
  type PriceOverrides,
} from "./catalog.ts";
import { isDayKey, monthDaysOfKey, monthKeyOf, todayKey, type DayKey } from "./calendar.ts";
import { formatFeedDate } from "./format.ts";
import { cleanExpense, cleanExpenses, monthPool, patchExpense, type Expense, type ExpensePatch } from "./budget.ts";
import { sameItems, sanitizeMonthItems, snapshotItems, type MonthRecord } from "./history.ts";
import {
  MAX_CUSTOM_ITEMS,
  cleanCustomItem,
  cleanCustomItems,
  cleanHiddenItems,
  cleanItemEdits,
  diffEdit,
  hideItemId,
  newCustomId,
  resolveItems,
  showItemId,
  visibleItems,
  type ItemDraft,
  type ItemEdit,
} from "./items.ts";
import { monthlySetAside, snapMonths } from "./money.ts";
import { cleanPriceMap, isNewerFeed, restoreFeed, type PriceFeed } from "./price-feed.ts";
import { nameKey } from "./items-import.ts";
import { cleanUsdAmount, cleanUsdPrices, cleanUsdRate, effectiveOverrides, effectiveRate, type UsdPrices } from "./usd.ts";
import { DEFAULT_REMINDER, cleanDayList, cleanReminder, type ReminderSettings } from "./reminder.ts";
import { cleanSchedule, monthlyQty, type Schedule } from "./schedule.ts";

export type Goal = {
  id: string;
  name: string;
  price: number;
  months: number;
  annualInflation: number;
  depositAnnual: number;
  saved: number;
  checkInKey: string | null;
};

const MAX_HISTORY_MONTHS = 24;

type Persisted = {
  budget: number;
  qty: Record<string, number>;
  /** Items with a repeat schedule use it instead of their fixed `qty` (which is kept for switching back). */
  schedules: Record<string, Schedule>;
  /** Items the user added to the basket (ids start with "custom-"). */
  customItems: CatalogItem[];
  /** The user's changes to built-in items, by id. */
  itemEdits: Record<string, ItemEdit>;
  /** Ids of built-in items hidden from the basket. Their quantity, schedule and price edits are kept. */
  hiddenItems: string[];
  priceOverrides: PriceOverrides;
  /** Items priced in dollars by the user. Converted at the dollar rate; they replace a toman price edit. */
  usdPrices: UsdPrices;
  /** Dollar rate (toman) the user typed. Null = use the one in the price feed. */
  usdRateManual: number | null;
  /** Latest downloaded price feed (null until one has been fetched). */
  feed: PriceFeed | null;
  history: Record<string, MonthRecord>;
  /** Spending outside the basket, by day. */
  expenses: Expense[];
  reminder: ReminderSettings;
  /** Days the user confirmed (logged everything, or had nothing to log). */
  reviewedDays: DayKey[];
  /** First day the app was used; the reminder never asks about earlier days. */
  trackingSince: DayKey | null;
  householdInflation: number;
  goals: Goal[];
  activeGoalId: string;
};

function clampRate(n: number, max = 300): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(max, Math.round(n * 10) / 10));
}

export function defaultGoal(): Goal {
  return {
    id: "goal-phone",
    name: "گوشی",
    price: 45_000_000,
    months: 12,
    annualInflation: 100,
    depositAnnual: 0,
    saved: 0,
    checkInKey: null,
  };
}

function defaultQty(): Record<string, number> {
  const qty: Record<string, number> = {};
  for (const item of CATALOG) {
    if (item.defaultQty > 0) qty[item.id] = item.defaultQty;
  }
  return qty;
}

/** The items the app works with right now: the catalog with edits, plus the user's own. */
function currentItems(state: Pick<Persisted, "customItems" | "itemEdits">): CatalogItem[] {
  return resolveItems(state.customItems, state.itemEdits);
}

/** Only items that can be consumed in portions may repeat. */
function sanitizeSchedules(raw: unknown, items: CatalogItem[]): Record<string, Schedule> {
  const clean: Record<string, Schedule> = {};
  if (!raw || typeof raw !== "object") return clean;
  for (const item of items) {
    if (!item.portion) continue;
    const schedule = cleanSchedule((raw as Record<string, unknown>)[item.id]);
    if (schedule) clean[item.id] = schedule;
  }
  return clean;
}

function sanitizeHistory(raw: unknown): Record<string, MonthRecord> {
  const clean: Record<string, MonthRecord> = {};
  if (!raw || typeof raw !== "object") return clean;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}$/.test(key) || !value || typeof value !== "object") continue;
    const { basket, saved, items } = value as Partial<MonthRecord>;
    if (typeof basket !== "number" || !Number.isFinite(basket)) continue;
    const lines = sanitizeMonthItems(items);
    clean[key] = {
      basket,
      saved: typeof saved === "number" && Number.isFinite(saved) ? saved : 0,
      ...(lines ? { items: lines } : {}),
    };
  }
  return clean;
}

function freshPersisted(): Persisted {
  const goal = defaultGoal();
  return {
    budget: 30_000_000,
    qty: defaultQty(),
    schedules: {},
    customItems: [],
    itemEdits: {},
    hiddenItems: [],
    priceOverrides: {},
    usdPrices: {},
    usdRateManual: null,
    feed: null,
    history: {},
    expenses: [],
    reminder: DEFAULT_REMINDER,
    reviewedDays: [],
    trackingSince: null,
    householdInflation: 71.4,
    goals: [goal],
    activeGoalId: goal.id,
  };
}

type Plan = Persisted & {
  setBudget: (n: number) => void;
  setQty: (id: string, n: number) => void;
  /** Override an item's price. Setting it back to the catalog default clears the override. */
  /** Give an item a repeat schedule, or pass null to go back to its fixed quantity. */
  setSchedule: (id: string, schedule: Schedule | null) => void;
  /** Add an item to the basket. Returns its id, or null if the input is invalid or the limit is reached. */
  addCustomItem: (draft: ItemDraft) => string | null;
  /**
   * Add many custom items at once (pasted text). Unlike one added by hand they start at 0 in the basket,
   * so a long list does not change the budget until quantities are set. A name that already exists
   * (built-in or custom) is skipped, and the 100-item limit is respected.
   */
  importCustomItems: (drafts: readonly ItemDraft[]) => { added: number; skipped: number };
  updateCustomItem: (id: string, draft: ItemDraft) => void;
  removeCustomItem: (id: string) => void;
  /** Edit a built-in item's name, unit, category or consumption unit (its price is a price override). */
  editItem: (id: string, draft: Pick<ItemDraft, "name" | "category" | "unit" | "portion">) => void;
  /** Undo every edit to a built-in item. */
  resetItem: (id: string) => void;
  /** Hide a built-in item from the basket (reversible; keeps its quantity, schedule and price). */
  hideItem: (id: string) => void;
  showItem: (id: string) => void;
  setPrice: (id: string, n: number) => void;
  resetPrice: (id: string) => void;
  /** Price an item in dollars (it then follows the dollar rate). */
  setUsdPrice: (id: string, usd: number) => void;
  /** Set the dollar rate in toman; null goes back to the feed's rate. */
  setUsdRate: (rate: number | null) => void;
  /** Adopt a downloaded feed if it is newer than the one we have. */
  applyFeed: (feed: PriceFeed) => void;
  /** Snapshot this month's basket and confirmed savings into the history. */
  recordMonth: (monthKey: string) => void;
  addExpense: (input: { day: string; amount: number; note?: string }) => void;
  removeExpense: (id: string) => void;
  /** Change an expense's amount, note or day. The list stays in day order. */
  updateExpense: (id: string, patch: ExpensePatch) => void;
  /** Change reminder settings. Changing the time or switching it on/off clears any snooze. */
  setReminder: (patch: Partial<Pick<ReminderSettings, "enabled" | "time">>) => void;
  snoozeReminder: (until: string | null) => void;
  markReviewed: (day: DayKey) => void;
  startTracking: (day: DayKey) => void;
  setHouseholdInflation: (n: number) => void;
  patchGoal: (id: string, patch: Partial<Omit<Goal, "id" | "saved" | "checkInKey">>) => void;
  addGoal: (draft: Pick<Goal, "name" | "price" | "annualInflation">) => void;
  removeGoal: (id: string) => void;
  selectGoal: (id: string) => void;
  checkIn: (id: string, monthKey: string) => void;
  undoCheckIn: (id: string, monthKey: string) => void;
  reset: () => void;
};

const memoryStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

export const usePlan = create<Plan>()(
  persist(
    (set, get) => ({
      ...freshPersisted(),
      setBudget: (n) => set({ budget: Math.max(0, Math.round(n)) }),
      setQty: (id, n) =>
        set({
          qty: { ...get().qty, [id]: Math.max(0, Math.min(99, Math.round(n))) },
        }),
      setSchedule: (id, schedule) => {
        if (!currentItems(get()).some((item) => item.id === id && item.portion)) return;
        const { [id]: _previous, ...rest } = get().schedules;
        if (schedule === null) return set({ schedules: rest });
        const clean = cleanSchedule(schedule);
        if (clean) set({ schedules: { ...rest, [id]: clean } });
      },
      setPrice: (id, n) => {
        const item = currentItems(get()).find((entry) => entry.id === id);
        if (!item) return;
        const price = Math.min(MAX_ITEM_PRICE, Math.round(n));
        if (!Number.isFinite(price) || price <= 0) return;
        const { [id]: _previous, ...rest } = get().priceOverrides;
        const { [id]: _usd, ...usdPrices } = get().usdPrices;
        const isDefault = price === defaultPriceOf(item, get().feed?.prices);
        set({ priceOverrides: isDefault ? rest : { ...rest, [id]: price }, usdPrices });
      },
      resetPrice: (id) => {
        if (!(id in get().priceOverrides) && !(id in get().usdPrices)) return;
        const { [id]: _removed, ...rest } = get().priceOverrides;
        const { [id]: _usd, ...usdPrices } = get().usdPrices;
        set({ priceOverrides: rest, usdPrices });
      },
      setUsdPrice: (id, usd) => {
        if (!currentItems(get()).some((entry) => entry.id === id)) return;
        const amount = cleanUsdAmount(usd);
        if (amount === null) return;
        const { [id]: _previous, ...priceOverrides } = get().priceOverrides;
        set({ usdPrices: { ...get().usdPrices, [id]: amount }, priceOverrides });
      },
      setUsdRate: (rate) => set({ usdRateManual: rate === null ? null : cleanUsdRate(rate) }),
      applyFeed: (feed) => {
        if (!isNewerFeed(feed, get().feed)) return;
        // An edit that now matches the new default is redundant; every other edit stays.
        const priceOverrides = { ...get().priceOverrides };
        for (const item of currentItems(get())) {
          if (priceOverrides[item.id] === defaultPriceOf(item, feed.prices)) delete priceOverrides[item.id];
        }
        // A feed without a dollar rate keeps the last rate we had, like prices do.
        const previousRate = get().feed?.usd;
        set({ feed: !feed.usd && previousRate ? { ...feed, usd: previousRate } : feed, priceOverrides });
      },
      addCustomItem: (draft) => {
        const state = get();
        if (state.customItems.length >= MAX_CUSTOM_ITEMS) return null;
        const item = cleanCustomItem({ ...draft, id: newCustomId() });
        if (!item) return null;
        // A new item starts at one unit so it shows up in the basket right away.
        set({ customItems: [...state.customItems, item], qty: { ...state.qty, [item.id]: 1 } });
        return item.id;
      },
      importCustomItems: (drafts) => {
        const state = get();
        const taken = new Set(currentItems(state).map((item) => nameKey(item.name)));
        const added: CatalogItem[] = [];
        for (const draft of drafts) {
          if (state.customItems.length + added.length >= MAX_CUSTOM_ITEMS) break;
          if (taken.has(nameKey(draft.name))) continue;
          const item = cleanCustomItem({ ...draft, id: newCustomId() });
          if (!item) continue;
          taken.add(nameKey(item.name));
          added.push(item);
        }
        if (added.length > 0) set({ customItems: [...state.customItems, ...added] });
        return { added: added.length, skipped: drafts.length - added.length };
      },
      updateCustomItem: (id, draft) => {
        const state = get();
        const existing = state.customItems.find((item) => item.id === id);
        if (!existing) return;
        const next = cleanCustomItem({
          id,
          name: draft.name,
          category: draft.category,
          unit: draft.unit,
          price: draft.price,
          portion: draft.portion,
        });
        if (!next) return;
        const schedules = { ...state.schedules };
        const priceOverrides = { ...state.priceOverrides };
        const usdPrices = { ...state.usdPrices };
        // Without a consumption unit a schedule has no meaning; a new base price replaces any quick edit.
        if (!next.portion) delete schedules[id];
        if (next.price !== existing.price) {
          delete priceOverrides[id];
          delete usdPrices[id];
        }
        set({
          customItems: state.customItems.map((item) => (item.id === id ? next : item)),
          schedules,
          priceOverrides,
          usdPrices,
        });
      },
      removeCustomItem: (id) => {
        const state = get();
        if (!state.customItems.some((item) => item.id === id)) return;
        const { [id]: _qty, ...qty } = state.qty;
        const { [id]: _schedule, ...schedules } = state.schedules;
        const { [id]: _price, ...priceOverrides } = state.priceOverrides;
        const { [id]: _usd, ...usdPrices } = state.usdPrices;
        set({ customItems: state.customItems.filter((item) => item.id !== id), qty, schedules, priceOverrides, usdPrices });
      },
      editItem: (id, draft) => {
        const state = get();
        const base = CATALOG.find((item) => item.id === id);
        if (!base) return;
        const diff = diffEdit(base, draft);
        const cleaned = diff ? cleanItemEdits({ [id]: diff })[id] : undefined;
        if (diff && !cleaned) return; // invalid input, e.g. an empty name
        const itemEdits = { ...state.itemEdits };
        if (cleaned) itemEdits[id] = cleaned;
        else delete itemEdits[id];
        const schedules = { ...state.schedules };
        const next = resolveItems([], itemEdits).find((item) => item.id === id);
        if (!next?.portion) delete schedules[id];
        set({ itemEdits, schedules });
      },
      resetItem: (id) => {
        const state = get();
        if (!(id in state.itemEdits)) return;
        const { [id]: _edit, ...itemEdits } = state.itemEdits;
        const schedules = { ...state.schedules };
        if (!resolveItems([], itemEdits).find((item) => item.id === id)?.portion) delete schedules[id];
        set({ itemEdits, schedules });
      },
      hideItem: (id) => {
        const hiddenItems = hideItemId(get().hiddenItems, id);
        if (hiddenItems.length !== get().hiddenItems.length) set({ hiddenItems });
      },
      showItem: (id) => {
        const hiddenItems = showItemId(get().hiddenItems, id);
        if (hiddenItems.length !== get().hiddenItems.length) set({ hiddenItems });
      },
      addExpense: ({ day, amount, note }) => {
        const expense = cleanExpense({
          id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          day,
          amount: Math.round(amount),
          note,
        });
        if (expense) set({ expenses: cleanExpenses([...get().expenses, expense]) });
      },
      removeExpense: (id) => set({ expenses: get().expenses.filter((expense) => expense.id !== id) }),
      updateExpense: (id, patch) => {
        const expenses = patchExpense(get().expenses, id, patch);
        if (expenses !== get().expenses) set({ expenses });
      },
      setReminder: (patch) =>
        set({ reminder: cleanReminder({ ...get().reminder, ...patch, snoozedUntil: null }) }),
      snoozeReminder: (until) => set({ reminder: cleanReminder({ ...get().reminder, snoozedUntil: until }) }),
      markReviewed: (day) => {
        if (isDayKey(day)) set({ reviewedDays: cleanDayList([...get().reviewedDays, day]) });
      },
      startTracking: (day) => {
        if (get().trackingSince === null && isDayKey(day)) set({ trackingSince: day });
      },
      recordMonth: (monthKey) => {
        const state = get();
        const items = currentItems(state);
        const monthly = monthlyQty(state.qty, state.schedules, monthDaysOfKey(monthKey), portionsPerUnit(items));
        const shown = visibleItems(items, state.hiddenItems);
        const rate = effectiveRate(state.usdRateManual, state.feed?.usd);
        const overrides = effectiveOverrides(state.priceOverrides, state.usdPrices, rate?.rate ?? null);
        const basket = basketTotal(monthly, overrides, state.feed?.prices, shown);
        const lines = snapshotItems(monthly, overrides, state.feed?.prices, shown);
        const saved = state.goals.reduce(
          (sum, goal) =>
            goal.checkInKey === monthKey
              ? sum + monthlySetAside(goal.price, goal.annualInflation, goal.months, goal.depositAnnual)
              : sum,
          0,
        );
        const current = state.history[monthKey];
        if (current && current.basket === basket && current.saved === saved && sameItems(current.items, lines)) return;
        const history = {
          ...state.history,
          [monthKey]: { basket, saved, ...(lines.length > 0 ? { items: lines } : {}) },
        };
        const keys = Object.keys(history).sort();
        for (const old of keys.slice(0, Math.max(0, keys.length - MAX_HISTORY_MONTHS))) delete history[old];
        set({ history });
      },
      setHouseholdInflation: (n) => set({ householdInflation: clampRate(n) }),
      patchGoal: (id, patch) =>
        set({
          goals: get().goals.map((goal) => {
            if (goal.id !== id) return goal;
            return {
              ...goal,
              name: patch.name !== undefined ? patch.name.slice(0, 32) : goal.name,
              price: patch.price !== undefined ? Math.max(0, Math.round(patch.price)) : goal.price,
              months: patch.months !== undefined ? snapMonths(patch.months) : goal.months,
              annualInflation:
                patch.annualInflation !== undefined ? clampRate(patch.annualInflation) : goal.annualInflation,
              depositAnnual:
                patch.depositAnnual !== undefined ? clampRate(patch.depositAnnual, 80) : goal.depositAnnual,
            };
          }),
        }),
      addGoal: (draft) => {
        if (get().goals.length >= 8) return;
        const goal: Goal = {
          id: `goal-${crypto.randomUUID()}`,
          name: draft.name.slice(0, 32) || "هدف جدید",
          price: Math.max(0, Math.round(draft.price)),
          months: 12,
          annualInflation: clampRate(draft.annualInflation),
          depositAnnual: 0,
          saved: 0,
          checkInKey: null,
        };
        set({ goals: [...get().goals, goal], activeGoalId: goal.id });
      },
      removeGoal: (id) => {
        const goals = get().goals.filter((goal) => goal.id !== id);
        set({
          goals,
          activeGoalId: get().activeGoalId === id ? (goals[0]?.id ?? "") : get().activeGoalId,
        });
      },
      selectGoal: (id) => set({ activeGoalId: id }),
      checkIn: (id, monthKey) => {
        const goal = get().goals.find((item) => item.id === id);
        if (!goal || goal.checkInKey === monthKey || goal.price <= 0) return;
        const add = monthlySetAside(goal.price, goal.annualInflation, goal.months, goal.depositAnnual);
        set({
          goals: get().goals.map((item) =>
            item.id === id ? { ...item, saved: item.saved + add, checkInKey: monthKey } : item,
          ),
        });
      },
      undoCheckIn: (id, monthKey) => {
        const goal = get().goals.find((item) => item.id === id);
        if (!goal || goal.checkInKey !== monthKey) return;
        const add = monthlySetAside(goal.price, goal.annualInflation, goal.months, goal.depositAnnual);
        set({
          goals: get().goals.map((item) =>
            item.id === id
              ? { ...item, saved: Math.max(0, item.saved - add), checkInKey: null }
              : item,
          ),
        });
      },
      // The feed is shared data, not the user's plan, so a reset keeps it.
      reset: () => set({ ...freshPersisted(), feed: get().feed }),
    }),
    {
      name: "farda-plan-v1",
      storage: createJSONStorage(() => (typeof window === "undefined" ? memoryStorage : localStorage)),
      skipHydration: true,
      partialize: (state) => ({
        budget: state.budget,
        qty: state.qty,
        schedules: state.schedules,
        customItems: state.customItems,
        itemEdits: state.itemEdits,
        hiddenItems: state.hiddenItems,
        priceOverrides: state.priceOverrides,
        usdPrices: state.usdPrices,
        usdRateManual: state.usdRateManual,
        feed: state.feed,
        history: state.history,
        expenses: state.expenses,
        reminder: state.reminder,
        reviewedDays: state.reviewedDays,
        trackingSince: state.trackingSince,
        householdInflation: state.householdInflation,
        goals: state.goals,
        activeGoalId: state.activeGoalId,
      }),
      merge: (persisted, current) => {
        if (!persisted || typeof persisted !== "object") return current;
        const saved = persisted as Partial<Persisted>;
        const goals = (saved.goals ?? current.goals).map((goal) => ({
          ...defaultGoal(),
          ...goal,
          months: snapMonths(goal.months ?? 12),
          depositAnnual: goal.depositAnnual ?? 0,
          saved: goal.saved ?? 0,
          checkInKey: goal.checkInKey ?? null,
        }));
        const activeGoalId = goals.some((goal) => goal.id === saved.activeGoalId)
          ? (saved.activeGoalId as string)
          : (goals[0]?.id ?? "");
        const customItems = cleanCustomItems(saved.customItems);
        const itemEdits = cleanItemEdits(saved.itemEdits);
        const items = resolveItems(customItems, itemEdits);
        return {
          ...current,
          budget: typeof saved.budget === "number" ? saved.budget : current.budget,
          qty: saved.qty ?? current.qty,
          customItems,
          itemEdits,
          hiddenItems: cleanHiddenItems(saved.hiddenItems),
          // These see every item, hidden or not, so a hidden item keeps its schedule and price.
          schedules: sanitizeSchedules(saved.schedules, items),
          priceOverrides: cleanPriceMap(saved.priceOverrides, items),
          usdPrices: cleanUsdPrices(saved.usdPrices, items),
          usdRateManual: cleanUsdRate(saved.usdRateManual),
          feed: restoreFeed(saved.feed),
          history: sanitizeHistory(saved.history),
          expenses: cleanExpenses(saved.expenses),
          reminder: cleanReminder(saved.reminder),
          reviewedDays: cleanDayList(saved.reviewedDays),
          trackingSince: isDayKey(saved.trackingSince) ? saved.trackingSince : null,
          householdInflation:
            typeof saved.householdInflation === "number" ? saved.householdInflation : current.householdInflation,
          goals,
          activeGoalId,
        };
      },
    },
  ),
);

/** The date shown next to prices: the feed's date once one is loaded, else the catalog's. */
export function usePriceDate(): string {
  const asOf = usePlan((s) => s.feed?.asOf);
  return asOf ? formatFeedDate(asOf) : PRICE_AS_OF;
}

/** Every item in the basket list: the catalog with the user's edits, then the items they added. */
export function useItems(): CatalogItem[] {
  const customItems = usePlan((s) => s.customItems);
  const itemEdits = usePlan((s) => s.itemEdits);
  return useMemo(() => resolveItems(customItems, itemEdits), [customItems, itemEdits]);
}

/** The items that count: every item except the built-in ones the user hid. */
export function useVisibleItems(): CatalogItem[] {
  const items = useItems();
  const hiddenItems = usePlan((s) => s.hiddenItems);
  return useMemo(() => visibleItems(items, hiddenItems), [items, hiddenItems]);
}

/** The dollar rate in use (toman per dollar) and where it came from, or null when there is none. */
export function useUsdRate() {
  const manual = usePlan((s) => s.usdRateManual);
  const fromFeed = usePlan((s) => s.feed?.usd);
  return useMemo(() => effectiveRate(manual, fromFeed), [manual, fromFeed]);
}

/** Price edits in toman, including the items the user priced in dollars at the current rate. */
export function useEffectiveOverrides(): PriceOverrides {
  const priceOverrides = usePlan((s) => s.priceOverrides);
  const usdPrices = usePlan((s) => s.usdPrices);
  const rate = useUsdRate();
  return useMemo(() => effectiveOverrides(priceOverrides, usdPrices, rate?.rate ?? null), [priceOverrides, usdPrices, rate]);
}

/** Days of the current Persian month. */
export function useMonthDays(): DayKey[] {
  // Scheduled items are empty on the first render, so server and client markup agree.
  const [monthKey] = useState(() => monthKeyOf(todayKey()));
  return useMemo(() => monthDaysOfKey(monthKey), [monthKey]);
}

/**
 * Quantity per item for the current Persian month, in purchase units: fixed
 * items keep their quantity, scheduled items count how often they occur.
 */
export function useMonthlyQty(): Record<string, number> {
  const qty = usePlan((s) => s.qty);
  const schedules = usePlan((s) => s.schedules);
  const items = useItems();
  const days = useMonthDays();
  return useMemo(
    () => monthlyQty(qty, schedules, days, portionsPerUnit(items)),
    [qty, schedules, items, days],
  );
}

/**
 * This month's free pool: budget − basket − the active goal's monthly savings.
 * It is the same "می‌ماند" number the home screen shows.
 */
export function useMonthPool() {
  const budget = usePlan((s) => s.budget);
  const goals = usePlan((s) => s.goals);
  const activeGoalId = usePlan((s) => s.activeGoalId);
  const priceOverrides = useEffectiveOverrides();
  const feedPrices = usePlan((s) => s.feed?.prices);
  const monthly = useMonthlyQty();
  const items = useVisibleItems();
  const basket = basketTotal(monthly, priceOverrides, feedPrices, items);
  const goal = goals.find((item) => item.id === activeGoalId) ?? goals[0];
  const save = goal ? monthlySetAside(goal.price, goal.annualInflation, goal.months, goal.depositAnnual) : 0;
  return { budget, basket, save, left: monthPool(budget, basket, save) };
}
