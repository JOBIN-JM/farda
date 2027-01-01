import { useEffect, useMemo, useState } from "react";
import {
  COLOR_MODES,
  THEME_FAMILIES,
  THEME_PALETTES,
  type AppearanceSettings,
  type ColorMode,
  type ThemeFamilyId,
  normalizeHex,
} from "@/lib/farda/theme";
import { applyAppearance, readStoredAppearance, saveAppearance } from "@/lib/farda/theme-dom";
import { Card } from "./ui";

function ThemeCard({
  family,
  selected,
  onSelect,
}: {
  family: (typeof THEME_FAMILIES)[number];
  selected: boolean;
  onSelect: () => void;
}) {
  const light = THEME_PALETTES[family.id].light;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={`flex min-h-16 flex-col gap-2 rounded-xl border p-3 text-start transition-colors ${
        selected ? "border-primary bg-primary-soft ring-2 ring-primary/30" : "border-line bg-surface"
      }`}
    >
      <div className="flex items-center gap-2">
        <span
          aria-hidden
          className="flex size-8 shrink-0 overflow-hidden rounded-lg border border-line"
          style={{ background: light.bg }}
        >
          <span className="h-full w-1/2" style={{ background: light.primary }} />
          <span className="h-full w-1/2" style={{ background: light.surface }} />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-bold leading-5">{family.nameFa}</span>
          <span className="block text-[11px] leading-4 text-muted">{family.nameEn}</span>
        </span>
      </div>
      <div className="flex gap-1" aria-hidden>
        {[light.primary, light.primarySoft, light.bg, light.line].map((c) => (
          <span key={c} className="h-2 flex-1 rounded-full" style={{ backgroundColor: c }} />
        ))}
      </div>
    </button>
  );
}

function PreviewMock({ settings }: { settings: AppearanceSettings }) {
  const mode =
    settings.colorMode === "system"
      ? typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : settings.colorMode;
  const palette = THEME_PALETTES[settings.themeFamily][mode];
  const primary = settings.customPrimary ? normalizeHex(settings.customPrimary) ?? palette.primary : palette.primary;

  return (
    <div
      className="overflow-hidden rounded-xl border border-line"
      style={{ background: palette.bg, color: palette.ink }}
    >
      <div className="flex items-center justify-between px-3 py-2" style={{ background: palette.surface }}>
        <span className="text-xs font-bold">پیش‌نمایش</span>
        <span
          className="rounded-full px-2 py-0.5 text-[10px] font-medium"
          style={{ background: primary, color: mode === "dark" ? "#06201f" : "#f4fbf9" }}
        >
          دکمه
        </span>
      </div>
      <div className="space-y-2 p-3">
        <div
          className="rounded-lg p-2 text-xs"
          style={{ background: palette.surface, border: `1px solid ${palette.line}` }}
        >
          <div className="font-bold">کارت نمونه</div>
          <div style={{ color: palette.muted }} className="mt-0.5 text-[11px]">
            متن کم‌رنگ و حاشیه هماهنگ با تم
          </div>
        </div>
        <div className="flex gap-2">
          <div className="h-8 flex-1 rounded-lg" style={{ background: primary }} />
          <div className="h-8 flex-1 rounded-lg" style={{ background: palette.primarySoft }} />
        </div>
      </div>
    </div>
  );
}

/** Settings card for appearance: theme family, light/dark/system, custom primary. */
export function ThemeSettings() {
  const [settings, setSettings] = useState<AppearanceSettings>({
    themeFamily: "warm-teal",
    colorMode: "system",
    customPrimary: null,
  });
  const [hexDraft, setHexDraft] = useState("");
  const [hexError, setHexError] = useState(false);

  useEffect(() => {
    const s = readStoredAppearance();
    setSettings(s);
    setHexDraft(s.customPrimary ?? "");
  }, []);

  function commit(next: AppearanceSettings) {
    setSettings(next);
    saveAppearance(next);
    applyAppearance(next);
  }

  function pickFamily(id: ThemeFamilyId) {
    commit({ ...settings, themeFamily: id });
  }

  function pickMode(mode: ColorMode) {
    commit({ ...settings, colorMode: mode });
  }

  function applyCustomHex(raw: string) {
    const n = normalizeHex(raw);
    if (!n) {
      setHexError(true);
      return;
    }
    setHexError(false);
    setHexDraft(n);
    commit({ ...settings, customPrimary: n });
  }

  function resetCustom() {
    setHexDraft("");
    setHexError(false);
    commit({ ...settings, customPrimary: null });
  }

  const previewSettings = useMemo(() => settings, [settings]);

  return (
    <Card>
      <h2 className="text-base font-bold">ظاهر و تم</h2>
      <p className="mt-1 text-xs leading-5 text-muted">فقط روی همین دستگاه ذخیره می‌شود.</p>

      <div className="mt-3">
        <PreviewMock settings={previewSettings} />
      </div>

      <div className="mt-4">
        <h3 className="text-sm font-bold">حالت نمایش</h3>
        <div role="radiogroup" aria-label="حالت نمایش" className="mt-2 grid grid-cols-3 gap-2">
          {COLOR_MODES.map((m) => {
            const selected = settings.colorMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => pickMode(m.id)}
                className={`min-h-12 rounded-xl border px-2 py-2 text-center text-sm font-bold ${
                  selected ? "border-primary bg-primary-soft" : "border-line bg-surface"
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4">
        <h3 className="text-sm font-bold">خانواده رنگی</h3>
        <div role="radiogroup" aria-label="خانواده رنگی" className="mt-2 grid grid-cols-2 gap-2">
          {THEME_FAMILIES.map((f) => (
            <ThemeCard
              key={f.id}
              family={f}
              selected={settings.themeFamily === f.id}
              onSelect={() => pickFamily(f.id)}
            />
          ))}
        </div>
      </div>

      <div className="mt-4">
        <h3 className="text-sm font-bold">رنگ اصلی اختصاصی</h3>
        <p className="mt-1 text-xs text-muted">اختیاری — روی تم انتخاب‌شده اعمال می‌شود.</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label className="relative flex size-11 shrink-0 cursor-pointer overflow-hidden rounded-xl border border-line">
            <input
              type="color"
              value={settings.customPrimary ?? THEME_PALETTES[settings.themeFamily].light.primary}
              onChange={(e) => applyCustomHex(e.target.value)}
              className="absolute inset-0 size-full cursor-pointer opacity-0"
              aria-label="انتخاب رنگ"
            />
            <span
              className="block size-full"
              style={{
                backgroundColor: settings.customPrimary ?? THEME_PALETTES[settings.themeFamily].light.primary,
              }}
            />
          </label>
          <input
            type="text"
            inputMode="text"
            spellCheck={false}
            placeholder="#0f6b6e"
            value={hexDraft}
            onChange={(e) => {
              setHexDraft(e.target.value);
              setHexError(false);
            }}
            onBlur={() => {
              if (hexDraft.trim()) applyCustomHex(hexDraft);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && hexDraft.trim()) applyCustomHex(hexDraft);
            }}
            className={`min-h-11 flex-1 rounded-xl border bg-surface px-3 text-sm ${
              hexError ? "border-danger" : "border-line"
            }`}
            aria-invalid={hexError}
            aria-label="کد رنگ هگز"
          />
          {settings.customPrimary ? (
            <button
              type="button"
              onClick={resetCustom}
              className="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm font-bold"
            >
              بازنشانی
            </button>
          ) : null}
        </div>
        {hexError ? (
          <p className="mt-1 text-xs text-danger">کد رنگ معتبر نیست (مثال: #0f6b6e)</p>
        ) : null}
      </div>
    </Card>
  );
}
