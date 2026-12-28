import type { DayKey } from "./calendar.ts";
import type { CatalogItem, PriceOverrides } from "./catalog.ts";
import type { Expense } from "./budget.ts";
import type { MonthRecord } from "./history.ts";
import type { ItemEdit } from "./items.ts";
import type { OneOffUse } from "./one-off.ts";
import type { PriceLogEntry } from "./price-log.ts";
import type { Purchase } from "./purchases.ts";
import type { Schedule } from "./schedule.ts";
import type { StockCount } from "./stock.ts";
import type { Goal } from "./store.ts";
import type { FamilyMember } from "./family.ts";
import type { UsdPrices } from "./usd.ts";

/**
 * Everything that is the same on all of the user's devices. Left out on purpose:
 * the price feed (downloaded from the internet), the reminder settings (they are about one phone's notifications)
 * and the theme (kept apart from the plan).
 */
export type SyncData = {
  budget: number;
  qty: Record<string, number>;
  schedules: Record<string, Schedule>;
  customItems: CatalogItem[];
  itemEdits: Record<string, ItemEdit>;
  hiddenItems: string[];
  priceOverrides: PriceOverrides;
  usdPrices: UsdPrices;
  usdRateManual: number | null;
  history: Record<string, MonthRecord>;
  expenses: Expense[];
  purchases: Purchase[];
  priceLog: PriceLogEntry[];
  stockCounts: Record<string, StockCount>;
  oneOffs: OneOffUse[];
  smsSeen: string[];
  reviewedDays: DayKey[];
  trackingSince: DayKey | null;
  householdInflation: number;
  goals: Goal[];
  activeGoalId: string;
  familyMembers: FamilyMember[];
};

export const SYNC_FIELDS = [
  "budget",
  "qty",
  "schedules",
  "customItems",
  "itemEdits",
  "hiddenItems",
  "priceOverrides",
  "usdPrices",
  "usdRateManual",
  "history",
  "expenses",
  "purchases",
  "priceLog",
  "stockCounts",
  "oneOffs",
  "smsSeen",
  "reviewedDays",
  "trackingSince",
  "householdInflation",
  "goals",
  "activeGoalId",
  "familyMembers",
] as const satisfies readonly (keyof SyncData)[];

/** The synced part of a bigger object (the plan store's state). A copy, so later changes do not reach it. */
export function pickSyncData(source: SyncData): SyncData {
  const picked: Record<string, unknown> = {};
  for (const field of SYNC_FIELDS) picked[field] = source[field];
  return structuredClone(picked) as SyncData;
}
