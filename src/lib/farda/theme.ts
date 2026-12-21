/**
 * App themes. The choice is stored on its own (not in the plan store), so "reset the plan" never changes the look.
 * "system" follows the phone's light / dark setting and is the default.
 */
export type ThemeChoice = "system" | "light" | "dark" | "indigo";
export type ThemeId = Exclude<ThemeChoice, "system">;

export const THEME_STORAGE_KEY = "farda-theme";

export const THEME_CHOICES: { id: ThemeChoice; label: string; hint: string }[] = [
  { id: "system", label: "مثل گوشی", hint: "طبق تنظیم گوشی" },
  { id: "light", label: "روشن", hint: "کرمی و سبزآبی" },
  { id: "dark", label: "تیره", hint: "برای شب" },
  { id: "indigo", label: "نیلی", hint: "کرمی و نیلی" },
];

/** Colours for the swatches and the browser's bar. They must match `src/styles.css` (a test checks the background). */
export const THEME_COLORS: Record<ThemeId, { bg: string; surface: string; primary: string }> = {
  light: { bg: "#f3eee6", surface: "#fffcf7", primary: "#0f6b6e" },
  dark: { bg: "#17130f", surface: "#211c17", primary: "#54b9b5" },
  indigo: { bg: "#f3eee6", surface: "#fffcf7", primary: "#3d4fa3" },
};

const CHOICES = new Set<string>(THEME_CHOICES.map((choice) => choice.id));

/** A stored value, or "system" for anything unknown. */
export function cleanTheme(raw: unknown): ThemeChoice {
  return typeof raw === "string" && CHOICES.has(raw) ? (raw as ThemeChoice) : "system";
}

/** The theme to draw. "system" is light or dark by the phone, never indigo. */
export function resolveTheme(choice: ThemeChoice, prefersDark: boolean): ThemeId {
  if (choice === "system") return prefersDark ? "dark" : "light";
  return choice;
}

/**
 * Runs in the page head before the first paint, so the right theme is on `<html>` from the start and
 * there is no flash of the light one. It must stay a single self-contained piece of plain JavaScript.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var v=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});var ok=${JSON.stringify(
  Object.fromEntries(THEME_CHOICES.map((choice) => [choice.id, 1])),
)};if(!ok[v])v="system";if(v==="system")v=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.setAttribute("data-theme",v)}catch(e){}})()`;
