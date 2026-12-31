import { CATALOG, type CatalogItem } from "./catalog.ts";
import type { Expense } from "./budget.ts";
import type { FamilyMember } from "./family.ts";
import { formatDayLabel, formatDecimal, formatNumber, formatPercent, formatToman } from "./format.ts";
import type { ItemEdit } from "./items.ts";
import type { OneOffUse } from "./one-off.ts";
import type { PriceLogEntry } from "./price-log.ts";
import type { Purchase } from "./purchases.ts";
import { describeSchedule, type Schedule } from "./schedule.ts";
import type { StockCount } from "./stock.ts";
import type { Goal } from "./store.ts";
import type { SyncData } from "./sync-data.ts";
import type { ConflictKind, RawSyncConflict } from "./sync-merge.ts";

export type SyncConflict = RawSyncConflict & {
  sectionLabel: string;
  itemLabel: string;
  localSummary: string;
  remoteSummary: string;
};

const SECTION_LABELS: Partial<Record<keyof SyncData, string>> = {
  budget: "بودجه ماهانه",
  qty: "مقدار اقلام",
  schedules: "برنامه تکرار",
  customItems: "اقلام اضافه‌شده",
  itemEdits: "ویرایش اقلام",
  priceOverrides: "قیمت‌های ویرایش‌شده",
  usdPrices: "قیمت‌های دلاری",
  usdRateManual: "نرخ دلار",
  expenses: "خرج‌ها",
  purchases: "خریدها",
  priceLog: "تاریخچهٔ قیمت",
  stockCounts: "شمارش موجودی",
  oneOffs: "مصرف‌های یک‌باره",
  householdInflation: "تورم خانه",
  goals: "هدف‌ها",
  activeGoalId: "هدف فعال",
  familyMembers: "همراهان",
};

function findItem(id: string | undefined, local: SyncData, remote: SyncData): CatalogItem | undefined {
  if (!id) return undefined;
  return (
    local.customItems.find((item) => item.id === id) ??
    remote.customItems.find((item) => item.id === id) ??
    CATALOG.find((item) => item.id === id)
  );
}

function itemLabelFor(conflict: RawSyncConflict, local: SyncData, remote: SyncData): string {
  const { field, entryKey, localValue, remoteValue } = conflict;
  const sample = (localValue ?? remoteValue) as Record<string, unknown> | undefined;

  if (field === "budget") return "بودجه این ماه";
  if (field === "usdRateManual") return "نرخ دستی دلار";
  if (field === "householdInflation") return "تورم سالانه خانه";
  if (field === "activeGoalId") return "هدف فعال";

  if (
    field === "qty" ||
    field === "schedules" ||
    field === "itemEdits" ||
    field === "priceOverrides" ||
    field === "usdPrices" ||
    field === "stockCounts"
  ) {
    return findItem(entryKey, local, remote)?.name ?? entryKey ?? "قلم";
  }

  if (field === "customItems") {
    return (sample?.name as string | undefined) ?? entryKey ?? "قلم جدید";
  }
  if (field === "goals") {
    return (sample?.name as string | undefined) ?? "هدف خرید";
  }
  if (field === "familyMembers") {
    const member =
      local.familyMembers.find((m) => m.id === conflict.entryKey) ??
      remote.familyMembers.find((m) => m.id === conflict.entryKey);
    if (conflict.subKey === "__name__") {
      return member ? `نام همراه (${member.name})` : "نام همراه";
    }
    if (conflict.subKey) {
      const itemName = findItem(conflict.subKey, local, remote)?.name ?? conflict.subKey;
      return member ? `${member.name} · ${itemName}` : itemName;
    }
    return (sample?.name as string | undefined) ?? "همراه";
  }
  if (field === "expenses") {
    const exp = sample as Partial<Expense> | undefined;
    return exp?.day ? `خرج ${formatDayLabel(exp.day)}` : "خرج ثبت‌شده";
  }
  if (field === "purchases") {
    const p = sample as Partial<Purchase> | undefined;
    const item = findItem(p?.itemId, local, remote);
    return item ? `خرید ${item.name}` : "خرید ثبت‌شده";
  }
  if (field === "priceLog") {
    const entry = sample as Partial<PriceLogEntry> | undefined;
    const item = findItem(entry?.itemId, local, remote);
    return item ? `قیمت ${item.name}` : "تغییر قیمت";
  }
  if (field === "oneOffs") {
    const use = sample as Partial<OneOffUse> | undefined;
    const item = findItem(use?.itemId, local, remote);
    return item ? `مصرف ${item.name}` : "مصرف یک‌باره";
  }
  return entryKey ?? String(field);
}

function summarizeValue(
  conflict: RawSyncConflict,
  value: unknown,
  local: SyncData,
  remote: SyncData,
): string {
  if (value === undefined) return "حذف‌شده";

  const { field, entryKey } = conflict;
  const item = findItem(entryKey, local, remote);

  if (field === "budget") return formatToman(Number(value));
  if (field === "usdRateManual") return value === null ? "تعیین‌نشده" : formatToman(Number(value));
  if (field === "householdInflation") return formatPercent(Number(value));
  if (field === "activeGoalId") {
    const id = String(value);
    const goal = local.goals.find((g) => g.id === id) ?? remote.goals.find((g) => g.id === id);
    return goal ? goal.name : id;
  }
  if (field === "qty") {
    return `${formatDecimal(Number(value), 2)} ${item?.unit ?? "واحد"}`;
  }
  if (field === "schedules") {
    return describeSchedule(value as Schedule, item?.portion?.label ?? "واحد مصرف");
  }
  if (field === "itemEdits") {
    const edit = value as ItemEdit;
    const parts = [edit.name, edit.price !== undefined ? formatToman(edit.price) : null].filter(Boolean);
    return parts.join(" · ") || "ویرایش‌شده";
  }
  if (field === "priceOverrides") return formatToman(Number(value));
  if (field === "usdPrices") return `${formatDecimal(Number(value), 2)} دلار`;
  if (field === "stockCounts") {
    const count = value as StockCount;
    return `${formatDecimal(count.count, 2)} ${item?.portion?.label ?? item?.unit ?? "واحد"} (${formatDayLabel(count.at)})`;
  }
  if (field === "customItems") {
    const custom = value as CatalogItem;
    return `${custom.name} · ${formatToman(custom.price)} / ${custom.unit}`;
  }
  if (field === "goals") {
    const goal = value as Goal;
    return `${goal.name} · ${formatToman(goal.price)} (${formatNumber(goal.months)} ماه)`;
  }
  if (field === "expenses") {
    const exp = value as Expense;
    return `${formatToman(exp.amount)}${exp.note ? ` · ${exp.note}` : ""}`;
  }
  if (field === "purchases") {
    const p = value as Purchase;
    return `${formatDayLabel(p.day)} · ${formatToman(p.total)}`;
  }
  if (field === "priceLog") {
    const entry = value as PriceLogEntry;
    const priceText = entry.price !== undefined ? formatToman(entry.price) : entry.usd !== undefined ? `${formatDecimal(entry.usd, 2)} دلار` : "";
    return `${formatDayLabel(entry.day)}${priceText ? ` · ${priceText}` : ""}`;
  }
  if (field === "oneOffs") {
    const use = value as OneOffUse;
    const usedItem = findItem(use.itemId, local, remote);
    return `${formatDayLabel(use.day)} · ${formatNumber(use.qty)} ${usedItem?.portion?.label ?? "واحد"}`;
  }
  if (field === "familyMembers") {
    if (conflict.subKey === "__name__") {
      return String(value);
    }
    if (conflict.subKey) {
      const schedItem = findItem(conflict.subKey, local, remote);
      return describeSchedule(value as Schedule, schedItem?.portion?.label ?? "واحد مصرف");
    }
    const member = value as FamilyMember;
    return `${member.name} · ${formatNumber(Object.keys(member.schedules).length)} قلم در برنامه`;
  }
  return String(value);
}

export function describeConflictKind(kind: ConflictKind): string {
  if (kind === "local-deleted") return "حذف در این دستگاه، تغییر در گیت‌هاب";
  if (kind === "remote-deleted") return "تغییر در این دستگاه، حذف در گیت‌هاب";
  return "تغییر هم‌زمان در هر دو دستگاه";
}

export function formatSyncConflicts(
  raw: readonly RawSyncConflict[],
  local: SyncData,
  remote: SyncData,
): SyncConflict[] {
  return raw.map((conflict) => ({
    ...conflict,
    sectionLabel: SECTION_LABELS[conflict.field] ?? String(conflict.field),
    itemLabel: itemLabelFor(conflict, local, remote),
    localSummary: summarizeValue(conflict, conflict.localValue, local, remote),
    remoteSummary: summarizeValue(conflict, conflict.remoteValue, local, remote),
  }));
}
