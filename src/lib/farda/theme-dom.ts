import {
  APPEARANCE_STORAGE_KEY,
  DEFAULT_APPEARANCE,
  THEME_STORAGE_KEY,
  cleanAppearance,
  getPalette,
  resolveThemeId,
  type AppearanceSettings,
} from "./theme.ts";

const DARK_QUERY = "(prefers-color-scheme: dark)";

const CSS_VAR_MAP: Record<string, keyof ReturnType<typeof getPalette>> = {
  "--color-bg": "bg",
  "--color-surface": "surface",
  "--color-ink": "ink",
  "--color-muted": "muted",
  "--color-line": "line",
  "--color-primary": "primary",
  "--color-primary-soft": "primarySoft",
  "--color-on-primary": "onPrimary",
  "--color-danger": "danger",
  "--color-danger-soft": "dangerSoft",
  "--color-on-danger": "onDanger",
  "--color-scrim": "scrim",
};

/** Read saved appearance (migrates legacy string values). */
export function readStoredAppearance(): AppearanceSettings {
  try {
    const raw = window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (raw) {
      try {
        return cleanAppearance(JSON.parse(raw));
      } catch {
        return cleanAppearance(raw);
      }
    }
    // Migrate from legacy key
    const legacy = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (legacy) return cleanAppearance(legacy);
  } catch {
    // storage blocked
  }
  return { ...DEFAULT_APPEARANCE };
}

export function saveAppearance(settings: AppearanceSettings): void {
  try {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(settings));
    // Keep legacy key in sync for any old code paths
    const mode =
      settings.colorMode === "system"
        ? "system"
        : settings.themeFamily === "indigo" && settings.colorMode === "light"
          ? "indigo"
          : settings.colorMode;
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // private mode
  }
}

function prefersDark(): boolean {
  return window.matchMedia(DARK_QUERY).matches;
}

/** Apply palette CSS variables and data-theme attribute. */
export function applyAppearance(settings: AppearanceSettings): void {
  const dark = prefersDark();
  const id = resolveThemeId(settings, dark);
  const palette = getPalette(settings, dark);
  const root = document.documentElement;

  root.setAttribute("data-theme", id);

  for (const [cssVar, key] of Object.entries(CSS_VAR_MAP)) {
    root.style.setProperty(cssVar, palette[key]);
  }

  // theme-color meta for browser chrome
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.setAttribute("content", palette.bg);
  }
}

/** Apply saved appearance and listen for system preference changes. */
export function installThemeListener(): () => void {
  const query = window.matchMedia(DARK_QUERY);
  const sync = () => {
    const settings = readStoredAppearance();
    if (settings.colorMode === "system") applyAppearance(settings);
  };
  applyAppearance(readStoredAppearance());
  query.addEventListener("change", sync);
  return () => query.removeEventListener("change", sync);
}

// ---------------------------------------------------------------------------
// Backwards-compatible exports used by existing imports
// ---------------------------------------------------------------------------

/** @deprecated use readStoredAppearance */
export function readStoredTheme(): AppearanceSettings {
  return readStoredAppearance();
}

/** @deprecated use saveAppearance */
export function saveTheme(settings: AppearanceSettings): void {
  saveAppearance(settings);
}

/** @deprecated use applyAppearance */
export function applyTheme(settings: AppearanceSettings): void {
  applyAppearance(settings);
}
