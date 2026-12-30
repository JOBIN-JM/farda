import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  CATALOG,
  MAX_ITEM_PRICE,
  PRICE_AS_OF,
  basketTotal,
  defaultPriceOf,
  portionsPerUnit,
  priceOf,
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
import {
  addPurchase as appendPurchase,
  buildPurchase,
  cleanPurchases,
  removePurchase as withoutPurchase,
  updatePurchase as replacePurchase,
  type Purchase,
  type PurchaseDraft,
} from "./purchases.ts";
import { priceAfterPurchase } from "./purchase-price.ts";
import { cleanStockCount, cleanStockCounts, flowsFor, tracksStock, type StockCount } from "./stock.ts";
import { forecastMonth, type MonthForecast } from "./forecast.ts";
import { addOneOffsToMonthly, buildOneOff, cleanOneOffs, oneOffsOn, type OneOffUse } from "./one-off.ts";
import { cleanSmsSeen } from "./sms.ts";
import type { SyncData } from "./sync-data.ts";
import { cleanFamilyMembers, createFamilyUsage, familyMonthlyQty, type FamilyMember } from "./family.ts";
import { addPriceLogEntry, cleanPriceLog, cleanPriceLogEntry, type PriceLogEntry } from "./price-log.ts";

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
  /** Things the user bought, with what was paid. Real money; the basket plan is only the plan. */
  purchases: Purchase[];
  /** Prices the user saw, per item, with an optional note (the shop). */
  priceLog: PriceLogEntry[];
  /** The last time the user said how much of an item is at home. Stock is worked out from it. */
  stockCounts: Record<string, StockCount>;
  /** Things used on one day outside any repeat schedule. They add to that month's need for the item. */
  oneOffs: OneOffUse[];
  /** Short keys (day, time, amount) of bank messages already imported or marked as basket, so they are not asked twice. */
  smsSeen: string[];
  reminder: ReminderSettings;
  /** Days the user confirmed (logged everything, or had nothing to log). */
  reviewedDays: DayKey[];
  /** First day the app was used; the reminder never asks about earlier days. */
  trackingSince: DayKey | null;
  householdInflation: number;
  goals: Goal[];
  activeGoalId: string;
  familyMembers: FamilyMember[];
};

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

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
    const { basket, saved, items, planned, paid, discounts } = value as Partial<MonthRecord>;
    if (typeof basket !== "number" || !Number.isFinite(basket)) continue;
    const lines = sanitizeMonthItems(items);
    const amount = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;
    clean[key] = {
      basket,
      saved: typeof saved === "number" && Number.isFinite(saved) ? saved : 0,
      ...(amount(paid) ? { paid, ...(amount(planned) ? { planned } : {}), ...(amount(discounts) ? { discounts } : {}) } : {}),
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
    purchases: [],
    priceLog: [],
    stockCounts: {},
    oneOffs: [],
    smsSeen: [],
    reminder: DEFAULT_REMINDER,
    reviewedDays: [],
    trackingSince: null,
    householdInflation: 71.4,
    goals: [goal],
    activeGoalId: goal.id,
    familyMembers: [],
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
  /**
   * Save a price the user saw (toman, or dollars for an item priced in dollars): it becomes the item's price
   * and goes into that item's price history with the optional note. Nothing is bought.
   */
  recordPrice: (id: string, input: { price?: number; usd?: number; note?: string; day?: DayKey }) => void;
  /**
   * Log a purchase. Unless `keepItemPrice` is set, a different price paid becomes the item's price.
   * A discount never does. Returns the purchase id, or null when the input is invalid.
   */
  addPurchase: (draft: PurchaseDraft, options?: { keepItemPrice?: boolean }) => string | null;
  /** Change a logged purchase. It never touches the item's price. Returns false when the input is invalid. */
  updatePurchase: (id: string, draft: PurchaseDraft) => boolean;
  /** Delete a logged purchase. A price change it caused is not undone. */
  removePurchase: (id: string) => void;
  /** Log something used on one day that is not in the item's schedule (consumption unit). Returns its id, or null. */
  addOneOff: (input: { itemId: string; day: DayKey; qty: number }) => string | null;
  removeOneOff: (id: string) => void;
  /** Replace the synced data with `data` (already merged). It is cleaned first; the price feed and reminder stay as they are. */
  applySyncData: (data: SyncData) => void;
  /** Remember bank messages that were dealt with. Only their short keys are kept, never the text. */
  markSmsSeen: (keys: string[]) => void;
  /** Say how much of an item is at home right now (stock units; 0 = none left). Services are refused. */
  setStock: (id: string, base: number) => void;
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
  addFamilyMember: (name: string) => string | null;
  renameFamilyMember: (id: string, name: string) => void;
  removeFamilyMember: (id: string) => void;
  setFamilySchedule: (memberId: string, itemId: string, schedule: Schedule | null) => void;
  reset: () => void;
};

const memoryStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

/**
 * Saved data as the app uses it: every part checked and cleaned, anything missing taken from `current`.
 * Used when the app loads and when data from another device is applied, so both go through the same filters.
 */
function cleanSaved<T extends Persisted>(saved: Partial<Persisted>, current: T): T {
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
    purchases: cleanPurchases(saved.purchases),
    priceLog: cleanPriceLog(saved.priceLog),
    // Like schedules and prices, counts are kept for hidden items too.
    stockCounts: cleanStockCounts(saved.stockCounts, items),
    oneOffs: cleanOneOffs(saved.oneOffs),
    smsSeen: cleanSmsSeen(saved.smsSeen),
    reminder: cleanReminder(saved.reminder),
    reviewedDays: cleanDayList(saved.reviewedDays),
    trackingSince: isDayKey(saved.trackingSince) ? saved.trackingSince : null,
    householdInflation:
      typeof saved.householdInflation === "number" ? saved.householdInflation : current.householdInflation,
    goals,
    activeGoalId,
    familyMembers: cleanFamilyMembers(saved.familyMembers, items),
  };
}

/**
 * Data that came from outside (another device's file) is held to more than saved data is: the parts the load-time
 * cleaning lets through unchecked are checked here, and anything that is not what it should be is left as it is now.
 */
function cleanIncoming(data: unknown, current: Persisted): Partial<Persisted> {
  const source = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  const finite = (n: unknown, min: number, max: number): n is number =>
    typeof n === "number" && Number.isFinite(n) && n >= min && n <= max;

  const qty: Record<string, number> = {};
  if (source.qty && typeof source.qty === "object" && !Array.isArray(source.qty)) {
    for (const [id, value] of Object.entries(source.qty)) {
      if (id !== "__proto__" && finite(value, 0, 100_000)) qty[id] = value;
    }
  }
  const goals = Array.isArray(source.goals)
    ? source.goals.filter((goal): goal is Goal => {
        const g = goal as Partial<Goal> | null;
        return (
          !!g &&
          typeof g === "object" &&
          typeof g.id === "string" &&
          g.id.length > 0 &&
          g.id.length <= 64 &&
          typeof g.name === "string" &&
          finite(g.price, 0, 1e13) &&
          finite(g.annualInflation, 0, 1000)
        );
      })
    : current.goals;
  return {
    ...(source as Partial<Persisted>),
    qty,
    goals,
    budget: finite(source.budget, 0, 1e13) ? source.budget : current.budget,
    householdInflation: finite(source.householdInflation, 0, 1000) ? source.householdInflation : current.householdInflation,
    // Never from outside: the downloaded price feed and this phone's reminder settings.
    feed: current.feed,
    reminder: current.reminder,
  };
}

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
      recordPrice: (id, { price, usd, note, day }) => {
        const item = currentItems(get()).find((entry) => entry.id === id);
        if (!item) return;
        const dollars = usd !== undefined ? cleanUsdAmount(usd) : null;
        if (usd !== undefined) {
          if (dollars === null) return;
          get().setUsdPrice(id, dollars);
        } else if (price !== undefined && Number.isFinite(price) && Math.round(price) > 0) {
          get().setPrice(id, price);
        } else {
          return;
        }
        const state = get();
        const rate = effectiveRate(state.usdRateManual, state.feed?.usd);
        const overrides = effectiveOverrides(state.priceOverrides, state.usdPrices, rate?.rate ?? null);
        const entry = cleanPriceLogEntry({
          id: newId(),
          itemId: id,
          day: isDayKey(day) ? day : todayKey(),
          price: priceOf(item, overrides, state.feed?.prices),
          ...(dollars !== null ? { usd: dollars } : {}),
          note,
          at: Date.now(),
        });
        if (entry) set({ priceLog: addPriceLogEntry(state.priceLog, entry) });
      },
      addPurchase: (draft, options) => {
        const state = get();
        const item = currentItems(state).find((entry) => entry.id === draft.itemId);
        if (!item) return null;
        const purchase = buildPurchase(item, draft, newId(), Date.now());
        if (!purchase) return null;
        const rate = effectiveRate(state.usdRateManual, state.feed?.usd);
        const overrides = effectiveOverrides(state.priceOverrides, state.usdPrices, rate?.rate ?? null);
        const nextPrice = priceAfterPurchase({
          current: priceOf(item, overrides, state.feed?.prices),
          paid: purchase.price,
          keep: options?.keepItemPrice === true,
          usdPriced: item.id in state.usdPrices,
        });
        set({ purchases: appendPurchase(state.purchases, purchase) });
        if (nextPrice !== null) get().recordPrice(item.id, { price: nextPrice, note: purchase.note, day: purchase.day });
        return purchase.id;
      },
      updatePurchase: (id, draft) => {
        const state = get();
        const existing = state.purchases.find((purchase) => purchase.id === id);
        const item = currentItems(state).find((entry) => entry.id === draft.itemId);
        if (!existing || !item || !buildPurchase(item, draft, id, existing.at)) return false;
        set({ purchases: replacePurchase(state.purchases, id, item, draft) });
        return true;
      },
      setStock: (id, base) => {
        const item = currentItems(get()).find((entry) => entry.id === id);
        if (!item || !tracksStock(item)) return;
        const count = cleanStockCount({ base, day: todayKey(), at: Date.now() });
        if (count) set({ stockCounts: { ...get().stockCounts, [id]: count } });
      },
      addOneOff: (input) => {
        const state = get();
        const item = currentItems(state).find((entry) => entry.id === input.itemId);
        const use = item ? buildOneOff(item, input, newId()) : null;
        if (!use) return null;
        set({ oneOffs: cleanOneOffs([...state.oneOffs, use]) });
        return use.id;
      },
      applySyncData: (data) => {
        const current = get();
        set(cleanSaved(cleanIncoming(data, current), current));
      },
      markSmsSeen: (keys) => {
        if (keys.length > 0) set({ smsSeen: cleanSmsSeen([...get().smsSeen, ...keys]) });
      },
      removeOneOff: (id) => {
        if (get().oneOffs.some((use) => use.id === id)) set({ oneOffs: get().oneOffs.filter((use) => use.id !== id) });
      },
      removePurchase: (id) => {
        if (get().purchases.some((purchase) => purchase.id === id)) set({ purchases: withoutPurchase(get().purchases, id) });
      },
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
        const familyMembers = !next.portion
          ? state.familyMembers.map((member) => {
              const { [id]: _removed, ...rest } = member.schedules;
              return { ...member, schedules: rest };
            })
          : state.familyMembers;
        if (next.price !== existing.price) {
          delete priceOverrides[id];
          delete usdPrices[id];
        }
        set({
          customItems: state.customItems.map((item) => (item.id === id ? next : item)),
          schedules,
          familyMembers,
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
        const { [id]: _count, ...stockCounts } = state.stockCounts;
        set({
          customItems: state.customItems.filter((item) => item.id !== id),
          qty,
          schedules,
          priceOverrides,
          usdPrices,
          stockCounts,
          oneOffs: state.oneOffs.filter((use) => use.itemId !== id),
          familyMembers: state.familyMembers.map((member) => {
            const { [id]: _removed, ...rest } = member.schedules;
            return { ...member, schedules: rest };
          }),
        });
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
        const familyMembers = !next?.portion
          ? state.familyMembers.map((member) => {
              const { [id]: _removed, ...rest } = member.schedules;
              return { ...member, schedules: rest };
            })
          : state.familyMembers;
        set({ itemEdits, schedules, familyMembers });
      },
      resetItem: (id) => {
        const state = get();
        if (!(id in state.itemEdits)) return;
        const { [id]: _edit, ...itemEdits } = state.itemEdits;
        const schedules = { ...state.schedules };
        const restored = resolveItems([], itemEdits).find((item) => item.id === id);
        if (!restored?.portion) delete schedules[id];
        const familyMembers = !restored?.portion
          ? state.familyMembers.map((member) => {
              const { [id]: _removed, ...rest } = member.schedules;
              return { ...member, schedules: rest };
            })
          : state.familyMembers;
        set({ itemEdits, schedules, familyMembers });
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
        const monthDaysOfThisMonth = monthDaysOfKey(monthKey);
        const baseMonthly = monthlyQty(state.qty, state.schedules, monthDaysOfThisMonth, portionsPerUnit(items));
        const monthly = { ...baseMonthly };
        for (const [id, amount] of Object.entries(familyMonthlyQty(state.familyMembers, monthDaysOfThisMonth, items))) {
          monthly[id] = (monthly[id] ?? 0) + amount;
        }
        const withOneOffs = addOneOffsToMonthly(monthly, state.oneOffs, monthDaysOfThisMonth, portionsPerUnit(items));
        const shown = visibleItems(items, state.hiddenItems);
        const rate = effectiveRate(state.usdRateManual, state.feed?.usd);
        const overrides = effectiveOverrides(state.priceOverrides, state.usdPrices, rate?.rate ?? null);
        const planned = basketTotal(withOneOffs, overrides, state.feed?.prices, shown);
        const familyUsage = createFamilyUsage(state.familyMembers);
        const forecast = forecastMonth({
          items: shown,
          planned: withOneOffs,
          monthDays: monthDaysOfKey(monthKey),
          purchases: state.purchases,
          flows: flowsFor({
            items: shown,
            schedules: state.schedules,
            fixedQty: state.qty,
            counts: state.stockCounts,
            purchases: state.purchases,
          }).map((flow) => ({
            ...flow,
            usage: (day: DayKey) => flow.usage(day) + familyUsage(flow.item.id, day) + oneOffsOn(state.oneOffs, day).filter((use) => use.itemId === flow.item.id).reduce((sum, use) => sum + use.qty, 0),
          })),
          overrides,
          feedPrices: state.feed?.prices,
        });
        // A month with no purchase is saved exactly as before: the forecast is then the plan.
        const basket = forecast.total;
        const bought = forecast.paid > 0 || forecast.discounts > 0;
        const lines = snapshotItems(withOneOffs, overrides, state.feed?.prices, shown);
        const saved = state.goals.reduce(
          (sum, goal) =>
            goal.checkInKey === monthKey
              ? sum + monthlySetAside(goal.price, goal.annualInflation, goal.months, goal.depositAnnual)
              : sum,
          0,
        );
        const record: MonthRecord = {
          basket,
          saved,
          ...(bought ? { planned, paid: forecast.paid, discounts: forecast.discounts } : {}),
          ...(lines.length > 0 ? { items: lines } : {}),
        };
        const current = state.history[monthKey];
        if (
          current &&
          current.basket === basket &&
          current.saved === saved &&
          current.planned === record.planned &&
          current.paid === record.paid &&
          current.discounts === record.discounts &&
          sameItems(current.items, lines)
        ) {
          return;
        }
        const history = { ...state.history, [monthKey]: record };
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
      addFamilyMember: (name) => {
        const cleanName = typeof name === "string" ? name.trim().slice(0, 40) : "";
        const state = get();
        if (!cleanName || state.familyMembers.length >= 30) return null;
        const id = newId();
        set({ familyMembers: [...state.familyMembers, { id, name: cleanName, schedules: {} }] });
        return id;
      },
      renameFamilyMember: (id, name) => {
        const cleanName = typeof name === "string" ? name.trim().slice(0, 40) : "";
        if (!cleanName) return;
        set({ familyMembers: get().familyMembers.map((member) => member.id === id ? { ...member, name: cleanName } : member) });
      },
      removeFamilyMember: (id) => set({ familyMembers: get().familyMembers.filter((member) => member.id !== id) }),
      setFamilySchedule: (memberId, itemId, schedule) => {
        const state = get();
        const item = currentItems(state).find((entry) => entry.id === itemId && entry.portion);
        if (!item || !state.familyMembers.some((member) => member.id === memberId)) return;
        const cleaned = schedule === null ? null : cleanSchedule(schedule);
        if (schedule !== null && !cleaned) return;
        set({ familyMembers: state.familyMembers.map((member) => {
          if (member.id !== memberId) return member;
          const schedules = { ...member.schedules };
          if (cleaned) schedules[itemId] = cleaned;
          else delete schedules[itemId];
          return { ...member, schedules };
        }) });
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
        purchases: state.purchases,
        priceLog: state.priceLog,
        stockCounts: state.stockCounts,
        oneOffs: state.oneOffs,
        smsSeen: state.smsSeen,
        reminder: state.reminder,
        reviewedDays: state.reviewedDays,
        trackingSince: state.trackingSince,
        householdInflation: state.householdInflation,
        goals: state.goals,
        activeGoalId: state.activeGoalId,
        familyMembers: state.familyMembers,
      }),
      merge: (persisted, current) => {
        if (!persisted || typeof persisted !== "object") return current;
        return cleanSaved(persisted as Partial<Persisted>, current);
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
  // The local date can differ between the server and device. Read it only after mount
  // so scheduled quantities are identical during server rendering and hydration.
  const [monthKey, setMonthKey] = useState<string | null>(null);
  useEffect(() => {
    setMonthKey(monthKeyOf(todayKey()));
  }, []);
  return useMemo(() => (monthKey ? monthDaysOfKey(monthKey) : []), [monthKey]);
}

/**
 * Quantity per item for the current Persian month, in purchase units: fixed
 * items keep their quantity, scheduled items count how often they occur.
 */
export function useMonthlyQty(): Record<string, number> {
  const qty = usePlan((s) => s.qty);
  const schedules = usePlan((s) => s.schedules);
  const oneOffs = usePlan((s) => s.oneOffs);
  const familyMembers = usePlan((s) => s.familyMembers);
  const items = useItems();
  const days = useMonthDays();
  return useMemo(() => {
    const base = monthlyQty(qty, schedules, days, portionsPerUnit(items));
    const family = familyMonthlyQty(familyMembers, days, items);
    const combined = { ...base };
    for (const [id, amount] of Object.entries(family)) combined[id] = (combined[id] ?? 0) + amount;
    return addOneOffsToMonthly(combined, oneOffs, days, portionsPerUnit(items));
  }, [qty, schedules, oneOffs, familyMembers, items, days]);
}

/**
 * This month's basket as it is forecast: what was really paid for purchases plus the part of the plan not
 * bought yet, with discounts counted. With no purchase it is exactly the planned basket.
 */
export function useMonthForecast(): MonthForecast & { planned: number } {
  const qty = usePlan((s) => s.qty);
  const schedules = usePlan((s) => s.schedules);
  const purchases = usePlan((s) => s.purchases);
  const counts = usePlan((s) => s.stockCounts);
  const familyMembers = usePlan((s) => s.familyMembers);
  const oneOffs = usePlan((s) => s.oneOffs);
  const feedPrices = usePlan((s) => s.feed?.prices);
  const overrides = useEffectiveOverrides();
  const monthly = useMonthlyQty();
  const items = useVisibleItems();
  const days = useMonthDays();
  return useMemo(() => {
    const familyUsage = createFamilyUsage(familyMembers);
    const flows = flowsFor({ items, schedules, fixedQty: qty, counts, purchases }).map((flow) => ({
      ...flow,
      usage: (day: DayKey) => flow.usage(day) + familyUsage(flow.item.id, day) + oneOffsOn(oneOffs, day).filter((use) => use.itemId === flow.item.id).reduce((sum, use) => sum + use.qty, 0),
    }));
    const forecast = forecastMonth({ items, planned: monthly, monthDays: days, purchases, flows, overrides, feedPrices });
    return { ...forecast, planned: basketTotal(monthly, overrides, feedPrices, items) };
  }, [items, schedules, qty, counts, purchases, familyMembers, oneOffs, monthly, days, overrides, feedPrices]);
}

/**
 * This month's free pool: budget − forecast basket − the active goal's monthly savings.
 * `basket` is the forecast (paid so far + planned rest), `planned` the plain plan. It is the same "می‌ماند"
 * number the home screen shows.
 */
export function useMonthPool() {
  const budget = usePlan((s) => s.budget);
  const goals = usePlan((s) => s.goals);
  const activeGoalId = usePlan((s) => s.activeGoalId);
  const forecast = useMonthForecast();
  const basket = forecast.total;
  const goal = goals.find((item) => item.id === activeGoalId) ?? goals[0];
  const save = goal ? monthlySetAside(goal.price, goal.annualInflation, goal.months, goal.depositAnnual) : 0;
  return {
    budget,
    basket,
    save,
    left: monthPool(budget, basket, save),
    planned: forecast.planned,
    paid: forecast.paid,
    discounts: forecast.discounts,
  };
}
