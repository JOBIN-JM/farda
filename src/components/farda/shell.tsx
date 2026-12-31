import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  CalendarDays,
  ChartColumn,
  House,
  Settings,
  ShoppingBasket,
  Target,
  X,
} from "lucide-react";
import { todayKey } from "@/lib/farda/calendar";
import { persianMonthKey } from "@/lib/farda/format";
import { swipeTarget } from "@/lib/farda/swipe";
import { usePlan, usePriceDate } from "@/lib/farda/store";
import { installSyncTracker } from "@/lib/farda/sync-meta";
import { installThemeListener } from "@/lib/farda/theme-dom";
import { useGithubAutoSync } from "@/lib/farda/use-github-sync";
import { usePriceFeed } from "@/lib/farda/use-price-feed";
import { BasketView } from "./basket-view";
import { CalendarView } from "./calendar-view";
import { FamilyView } from "./family-view";
import { GoalView } from "./goal-view";
import { HomeView } from "./home-view";
import { ReminderPrompt } from "./reminder-prompt";
import { ReportView } from "./report-view";
import { SettingsView } from "./settings-view";

const TABS = [
  { id: "home", label: "خانه", icon: House },
  { id: "basket", label: "سبد", icon: ShoppingBasket },
  { id: "calendar", label: "تقویم", icon: CalendarDays },
  { id: "goal", label: "هدف", icon: Target },
  { id: "report", label: "گزارش", icon: ChartColumn },
] as const;

type TabId = (typeof TABS)[number]["id"];

export function AppShell() {
  const [tab, setTab] = useState<TabId>("home");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [familyOpen, setFamilyOpen] = useState(false);
  const [basketScrollTarget, setBasketScrollTarget] = useState<"stock" | null>(null);
  const skipScrollTop = useRef(false);
  const [hydrated, setHydrated] = useState(false);
  const qty = usePlan((s) => s.qty);
  const schedules = usePlan((s) => s.schedules);
  const priceOverrides = usePlan((s) => s.priceOverrides);
  const usdPrices = usePlan((s) => s.usdPrices);
  const usdRateManual = usePlan((s) => s.usdRateManual);
  const hiddenItems = usePlan((s) => s.hiddenItems);
  const purchases = usePlan((s) => s.purchases);
  const stockCounts = usePlan((s) => s.stockCounts);
  const familyMembers = usePlan((s) => s.familyMembers);
  const feed = usePlan((s) => s.feed);
  const priceDate = usePriceDate();
  const goals = usePlan((s) => s.goals);
  const recordMonth = usePlan((s) => s.recordMonth);
  const trackingSince = usePlan((s) => s.trackingSince);
  const startTracking = usePlan((s) => s.startTracking);

  useEffect(() => {
    void Promise.resolve(usePlan.persist.rehydrate()).then(() => setHydrated(true));
  }, []);

  usePriceFeed(hydrated);

  // Colour the browser bar for the theme and follow the phone while the choice is "system".
  useEffect(() => installThemeListener(), []);

  // Note when the user changes something that is synced, so that on a clash the device changed later wins.
  useEffect(() => (hydrated ? installSyncTracker() : undefined), [hydrated]);

  // Keep this device and the private GitHub file equal, once the person has connected one.
  useGithubAutoSync(hydrated);

  // The reminder only asks about days from the first one the app was used.
  useEffect(() => {
    if (hydrated && trackingSince === null) startTracking(todayKey());
  }, [hydrated, trackingSince, startTracking]);

  // Keep this month's row in the report current. Wait for hydration so the
  // defaults never overwrite a saved month.
  useEffect(() => {
    if (hydrated) recordMonth(persianMonthKey());
  }, [
    hydrated,
    qty,
    schedules,
    priceOverrides,
    usdPrices,
    usdRateManual,
    hiddenItems,
    feed,
    goals,
    purchases,
    stockCounts,
    familyMembers,
    recordMonth,
  ]);

  useEffect(() => {
    if (skipScrollTop.current) {
      skipScrollTop.current = false;
      return;
    }
    window.scrollTo(0, 0);
  }, [tab, settingsOpen, familyOpen]);

  const openTab = (id: TabId) => {
    setSettingsOpen(false);
    setFamilyOpen(false);
    if (id !== "basket") setBasketScrollTarget(null);
    setTab(id);
  };
  const title = settingsOpen
    ? "تنظیمات"
    : familyOpen
      ? "همراهان"
    : tab === "home"
      ? "فردا"
      : TABS.find((item) => item.id === tab)?.label;

  // Swiping sideways on the bottom bar moves to the next or previous section.
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const onNavPointerDown = (event: PointerEvent) => {
    swiped.current = false;
    swipeStart.current = { x: event.clientX, y: event.clientY };
  };
  const onNavPointerUp = (event: PointerEvent) => {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start) return;
    const index = TABS.findIndex((item) => item.id === tab);
    // The finger's horizontal move is turned around so the bar follows the finger: swiping left goes to the tab on the left.
    const target = swipeTarget(
      index,
      TABS.length,
      start.x - event.clientX,
      event.clientY - start.y,
    );
    if (target === null) return;
    swiped.current = true;
    openTab(TABS[target].id);
  };

  return (
    <div className="min-h-dvh bg-bg text-ink">
      <header className="sticky top-0 z-30 h-16 border-b border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto flex h-full w-full max-w-4xl items-center justify-between px-4">
          <h1 className="text-xl font-extrabold">{title}</h1>
          <div className="flex items-center gap-2">
            <p className="rounded-full border border-line bg-surface px-3 py-1 text-label text-muted tabular-nums">
              قیمت‌ها: {priceDate}
            </p>
            <button
              type="button"
              className="flex size-11 items-center justify-center rounded-full text-muted"
              aria-label={settingsOpen ? "بستن تنظیمات" : "تنظیمات"}
              onClick={() => setSettingsOpen((open) => !open)}
            >
              {settingsOpen ? <X className="size-5" /> : <Settings className="size-5" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl px-4 pt-4 pb-nav">
        <div key={settingsOpen ? "settings" : familyOpen ? "family" : tab} className="view-enter">
          {settingsOpen ? (
            <SettingsView />
          ) : familyOpen ? (
            <FamilyView onBack={() => setFamilyOpen(false)} onOpenBasket={() => openTab("basket")} />
          ) : (
            <>
              {tab === "home" ? (
                <HomeView
                  onOpenGoal={() => setTab("goal")}
                  onOpenBasket={() => {
                    skipScrollTop.current = true;
                    setBasketScrollTarget("stock");
                    openTab("basket");
                  }}
                  onOpenCalendar={() => setTab("calendar")}
                  onOpenFamily={() => setFamilyOpen(true)}
                />
              ) : null}
              {tab === "basket" ? (
                <BasketView
                  scrollTarget={basketScrollTarget}
                  onConsumeScrollTarget={() => setBasketScrollTarget(null)}
                />
              ) : null}
              {tab === "calendar" ? <CalendarView onOpenBasket={() => setTab("basket")} /> : null}
              {tab === "goal" ? <GoalView /> : null}
              {tab === "report" ? <ReportView /> : null}
            </>
          )}
        </div>
      </main>

      <ReminderPrompt enabled={hydrated} />

      <nav
        className="nav-safe fixed inset-x-0 bottom-0 z-20 touch-pan-y border-t border-line bg-surface"
        aria-label="بخش‌های اصلی"
        onPointerDown={onNavPointerDown}
        onPointerUp={onNavPointerUp}
        onPointerCancel={() => {
          swipeStart.current = null;
        }}
        onClickCapture={(event) => {
          // A swipe that began and ended on the same button must not also count as a tap on it.
          if (!swiped.current) return;
          swiped.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <div className="mx-auto grid w-full max-w-4xl grid-cols-5">
          {TABS.map((item) => {
            const Icon = item.icon;
            const active = !settingsOpen && tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`flex min-h-14 flex-col items-center justify-center gap-1 text-xs font-bold ${
                  active ? "text-primary" : "text-muted"
                }`}
                onClick={() => openTab(item.id)}
              >
                <span
                  className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${active ? "bg-primary-soft" : ""}`}
                >
                  <Icon
                    className="size-5"
                    strokeWidth={active ? 2.25 : 1.75}
                    fill={active ? "currentColor" : "none"}
                    fillOpacity={0.2}
                  />
                </span>
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
