import { THEME_COLORS, THEME_STORAGE_KEY, cleanTheme, resolveTheme, type ThemeChoice } from "./theme.ts";

const DARK_QUERY = "(prefers-color-scheme: dark)";

/** The saved choice, "system" when there is none or storage is blocked. */
export function readStoredTheme(): ThemeChoice {
  try {
    return cleanTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

export function saveTheme(choice: ThemeChoice): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Storage can be blocked (private mode): the theme still applies for this visit.
  }
}

/** Put the theme on the page and colour the browser's bar to match. */
export function applyTheme(choice: ThemeChoice): void {
  const id = resolveTheme(choice, window.matchMedia(DARK_QUERY).matches);
  document.documentElement.setAttribute("data-theme", id);
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.setAttribute("content", THEME_COLORS[id].bg);
  }
}

/** Apply the saved theme and follow the phone's setting while the choice is "system". Returns the cleanup. */
export function installThemeListener(): () => void {
  const query = window.matchMedia(DARK_QUERY);
  const sync = () => {
    if (readStoredTheme() === "system") applyTheme("system");
  };
  applyTheme(readStoredTheme());
  query.addEventListener("change", sync);
  return () => query.removeEventListener("change", sync);
}
