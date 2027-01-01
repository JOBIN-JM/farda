/**
 * Appearance & Theme system for Farda.
 */
export type ColorMode = "light" | "dark" | "system";
export type ThemeFamilyId =
  | "warm-teal"
  | "emerald"
  | "ocean-blue"
  | "indigo"
  | "lavender"
  | "rose"
  | "sand"
  | "graphite";

export type AppearanceSettings = {
  themeFamily: ThemeFamilyId;
  colorMode: ColorMode;
  customPrimary: string | null;
};

export type ResolvedThemeId = `${ThemeFamilyId}-${"light" | "dark"}`;

export const THEME_STORAGE_KEY = "farda-theme";
export const APPEARANCE_STORAGE_KEY = "farda-appearance";

export const THEME_FAMILIES: {
  id: ThemeFamilyId;
  nameFa: string;
  nameEn: string;
  hint: string;
}[] = [
  { id: "warm-teal", nameFa: "سبزآبی گرم", nameEn: "Warm Teal", hint: "هویت اصلی فردا" },
  { id: "emerald", nameFa: "زمردی", nameEn: "Emerald", hint: "سبز جنگلی" },
  { id: "ocean-blue", nameFa: "آبی اقیانوس", nameEn: "Ocean Blue", hint: "آبی عمیق" },
  { id: "indigo", nameFa: "نیلی", nameEn: "Indigo", hint: "بنفش عمیق" },
  { id: "lavender", nameFa: "اسطوخودوس", nameEn: "Lavender", hint: "بنفش ملایم" },
  { id: "rose", nameFa: "رز", nameEn: "Rose", hint: "رزگلد گرم" },
  { id: "sand", nameFa: "شنی", nameEn: "Sand", hint: "بژ و طلایی" },
  { id: "graphite", nameFa: "گرافیتی", nameEn: "Graphite", hint: "خاکستری مدرن" },
];

export const COLOR_MODES: { id: ColorMode; label: string; hint: string }[] = [
  { id: "light", label: "روشن", hint: "پس‌زمینه روشن" },
  { id: "dark", label: "تیره", hint: "برای شب" },
  { id: "system", label: "خودکار", hint: "طبق تنظیم گوشی" },
];

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  themeFamily: "warm-teal",
  colorMode: "system",
  customPrimary: null,
};

export type ThemePalette = {
  bg: string;
  surface: string;
  ink: string;
  muted: string;
  line: string;
  primary: string;
  primarySoft: string;
  onPrimary: string;
  danger: string;
  dangerSoft: string;
  onDanger: string;
  scrim: string;
};

export const THEME_PALETTES: Record<ThemeFamilyId, { light: ThemePalette; dark: ThemePalette }> = {
  "warm-teal": {
    light: {
      bg: "#f3eee6", surface: "#fffcf7", ink: "#1c1814", muted: "#6e655b", line: "#e4d9cb",
      primary: "#0f6b6e", primarySoft: "#d9ece9", onPrimary: "#f4fbf9",
      danger: "#b8432f", dangerSoft: "#f6e4dc", onDanger: "#fff8f4", scrim: "#1c1814",
    },
    dark: {
      bg: "#17130f", surface: "#211c17", ink: "#f2ece3", muted: "#aa9f92", line: "#3b332a",
      primary: "#54b9b5", primarySoft: "#17312f", onPrimary: "#06201f",
      danger: "#e57a66", dangerSoft: "#3b2019", onDanger: "#2b0d07", scrim: "#000000",
    },
  },
  emerald: {
    light: {
      bg: "#f0f5f0", surface: "#f8fcf8", ink: "#152018", muted: "#5a6b5e", line: "#d4e0d6",
      primary: "#1a7a4c", primarySoft: "#d4eddf", onPrimary: "#f0faf4",
      danger: "#b8432f", dangerSoft: "#f6e4dc", onDanger: "#fff8f4", scrim: "#152018",
    },
    dark: {
      bg: "#0f1612", surface: "#172019", ink: "#e8f0ea", muted: "#8fa396", line: "#2a3830",
      primary: "#4ade80", primarySoft: "#143d28", onPrimary: "#052e16",
      danger: "#e57a66", dangerSoft: "#3b2019", onDanger: "#2b0d07", scrim: "#000000",
    },
  },
  "ocean-blue": {
    light: {
      bg: "#eef3f8", surface: "#f7fafc", ink: "#14202a", muted: "#5a6d7e", line: "#d0dce8",
      primary: "#1a5f8a", primarySoft: "#d6e8f4", onPrimary: "#f0f7fc",
      danger: "#b8432f", dangerSoft: "#f6e4dc", onDanger: "#fff8f4", scrim: "#14202a",
    },
    dark: {
      bg: "#0c141c", surface: "#141e28", ink: "#e4eef6", muted: "#8a9eb0", line: "#243240",
      primary: "#5eb0e0", primarySoft: "#153048", onPrimary: "#0a1e30",
      danger: "#e57a66", dangerSoft: "#3b2019", onDanger: "#2b0d07", scrim: "#000000",
    },
  },
  indigo: {
    light: {
      bg: "#f3eee6", surface: "#fffcf7", ink: "#1c1814", muted: "#6e655b", line: "#e4d9cb",
      primary: "#3d4fa3", primarySoft: "#e0e5f7", onPrimary: "#f5f6fd",
      danger: "#b8432f", dangerSoft: "#f6e4dc", onDanger: "#fff8f4", scrim: "#1c1814",
    },
    dark: {
      bg: "#12131c", surface: "#1a1c28", ink: "#ebeaf2", muted: "#9896a8", line: "#2e3040",
      primary: "#8b9cf0", primarySoft: "#222848", onPrimary: "#121838",
      danger: "#e57a66", dangerSoft: "#3b2019", onDanger: "#2b0d07", scrim: "#000000",
    },
  },
  lavender: {
    light: {
      bg: "#f5f2f8", surface: "#fbf9fc", ink: "#1e1824", muted: "#6e6478", line: "#e4dcec",
      primary: "#7c5cbf", primarySoft: "#ece4f7", onPrimary: "#faf7fd",
      danger: "#b8432f", dangerSoft: "#f6e4dc", onDanger: "#fff8f4", scrim: "#1e1824",
    },
    dark: {
      bg: "#141018", surface: "#1c1824", ink: "#f0eaf4", muted: "#a298ac", line: "#322c3c",
      primary: "#b794f0", primarySoft: "#2c2440", onPrimary: "#1a1230",
      danger: "#e57a66", dangerSoft: "#3b2019", onDanger: "#2b0d07", scrim: "#000000",
    },
  },
  rose: {
    light: {
      bg: "#f8f0ee", surface: "#fcf8f6", ink: "#241816", muted: "#7a6460", line: "#ecdcd8",
      primary: "#b85c5c", primarySoft: "#f5e0e0", onPrimary: "#fff6f6",
      danger: "#b8432f", dangerSoft: "#f6e4dc", onDanger: "#fff8f4", scrim: "#241816",
    },
    dark: {
      bg: "#181210", surface: "#221a18", ink: "#f4ecea", muted: "#b0a09c", line: "#3a302c",
      primary: "#e89090", primarySoft: "#3c2424", onPrimary: "#2a1010",
      danger: "#e57a66", dangerSoft: "#3b2019", onDanger: "#2b0d07", scrim: "#000000",
    },
  },
  sand: {
    light: {
      bg: "#f5f0e6", surface: "#fbf8f0", ink: "#221c12", muted: "#7a7060", line: "#e8dcc8",
      primary: "#9a7b4a", primarySoft: "#f0e8d4", onPrimary: "#faf6ee",
      danger: "#b8432f", dangerSoft: "#f6e4dc", onDanger: "#fff8f4", scrim: "#221c12",
    },
    dark: {
      bg: "#16140e", surface: "#201c16", ink: "#f2ece0", muted: "#a89e8c", line: "#383228",
      primary: "#d4b878", primarySoft: "#3a3020", onPrimary: "#2a2010",
      danger: "#e57a66", dangerSoft: "#3b2019", onDanger: "#2b0d07", scrim: "#000000",
    },
  },
  graphite: {
    light: {
      bg: "#f0f0f2", surface: "#f8f8fa", ink: "#1a1a1e", muted: "#6a6a72", line: "#dcdce2",
      primary: "#4a4a55", primarySoft: "#e4e4ea", onPrimary: "#f6f6f8",
      danger: "#b8432f", dangerSoft: "#f6e4dc", onDanger: "#fff8f4", scrim: "#1a1a1e",
    },
    dark: {
      bg: "#121214", surface: "#1c1c20", ink: "#ececf0", muted: "#9898a0", line: "#303038",
      primary: "#a0a0b0", primarySoft: "#2a2a34", onPrimary: "#141418",
      danger: "#e57a66", dangerSoft: "#3b2019", onDanger: "#2b0d07", scrim: "#000000",
    },
  },
};

export function familySwatchColors(family: ThemeFamilyId): { primary: string; bg: string; surface: string } {
  const p = THEME_PALETTES[family].light;
  return { primary: p.primary, bg: p.bg, surface: p.surface };
}

export function isValidHex(raw: string): boolean {
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(raw.trim());
}

export function normalizeHex(raw: string): string | null {
  const s = raw.trim();
  if (!isValidHex(s)) return null;
  if (s.length === 4) {
    return ("#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toLowerCase();
  }
  return s.toLowerCase();
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const n = normalizeHex(hex) ?? "#000000";
  return {
    r: parseInt(n.slice(1, 3), 16),
    g: parseInt(n.slice(3, 5), 16),
    b: parseInt(n.slice(5, 7), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return "#" + c(r) + c(g) + c(b);
}

function luminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastingText(bgHex: string): string {
  return luminance(bgHex) > 0.4 ? "#0a0a0a" : "#fafafa";
}

function softTint(hex: string, amount = 0.88): string {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHex(r + (255 - r) * amount, g + (255 - g) * amount, b + (255 - b) * amount);
}

function darkSoft(hex: string, amount = 0.82): string {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHex(r * (1 - amount), g * (1 - amount), b * (1 - amount));
}

export function applyCustomPrimary(
  base: ThemePalette,
  customHex: string,
  mode: "light" | "dark",
): ThemePalette {
  const primary = normalizeHex(customHex) ?? base.primary;
  if (mode === "light") {
    return { ...base, primary, primarySoft: softTint(primary), onPrimary: contrastingText(primary) };
  }
  return { ...base, primary, primarySoft: darkSoft(primary), onPrimary: contrastingText(primary) };
}

const FAMILY_SET = new Set(THEME_FAMILIES.map((f) => f.id));
const MODE_SET = new Set(["light", "dark", "system"]);

const LEGACY_MAP: Record<string, Partial<AppearanceSettings>> = {
  system: { themeFamily: "warm-teal", colorMode: "system" },
  light: { themeFamily: "warm-teal", colorMode: "light" },
  dark: { themeFamily: "warm-teal", colorMode: "dark" },
  indigo: { themeFamily: "indigo", colorMode: "light" },
};

export function cleanAppearance(raw: unknown): AppearanceSettings {
  if (typeof raw === "string") {
    const mapped = LEGACY_MAP[raw];
    if (mapped) return { ...DEFAULT_APPEARANCE, ...mapped };
    return { ...DEFAULT_APPEARANCE };
  }
  if (!raw || typeof raw !== "object") return { ...DEFAULT_APPEARANCE };

  const o = raw as Record<string, unknown>;
  const family =
    typeof o.themeFamily === "string" && FAMILY_SET.has(o.themeFamily)
      ? (o.themeFamily as ThemeFamilyId)
      : DEFAULT_APPEARANCE.themeFamily;
  const colorMode =
    typeof o.colorMode === "string" && MODE_SET.has(o.colorMode)
      ? (o.colorMode as ColorMode)
      : DEFAULT_APPEARANCE.colorMode;
  let customPrimary: string | null = null;
  if (typeof o.customPrimary === "string") {
    customPrimary = normalizeHex(o.customPrimary);
  }
  return { themeFamily: family, colorMode, customPrimary };
}

export function resolveColorMode(mode: ColorMode, prefersDark: boolean): "light" | "dark" {
  if (mode === "system") return prefersDark ? "dark" : "light";
  return mode;
}

export function resolveThemeId(settings: AppearanceSettings, prefersDark: boolean): ResolvedThemeId {
  const mode = resolveColorMode(settings.colorMode, prefersDark);
  return (settings.themeFamily + "-" + mode) as ResolvedThemeId;
}

export function getPalette(settings: AppearanceSettings, prefersDark: boolean): ThemePalette {
  const mode = resolveColorMode(settings.colorMode, prefersDark);
  const base = THEME_PALETTES[settings.themeFamily][mode];
  if (settings.customPrimary) {
    return applyCustomPrimary(base, settings.customPrimary, mode);
  }
  return base;
}

export const THEME_BOOT_SCRIPT = `(function(){try{
var key="farda-appearance";
var legacyKey="farda-theme";
var raw=localStorage.getItem(key);
var family="warm-teal",mode="system",custom=null;
if(raw){try{var o=JSON.parse(raw);if(o&&typeof o==="object"){if(o.themeFamily)family=o.themeFamily;if(o.colorMode)mode=o.colorMode;if(o.customPrimary)custom=o.customPrimary}}catch(e){}}
else{var leg=localStorage.getItem(legacyKey);if(leg==="dark"){family="warm-teal";mode="dark"}else if(leg==="light"){family="warm-teal";mode="light"}else if(leg==="indigo"){family="indigo";mode="light"}else if(leg==="system"){mode="system"}}
var dark=matchMedia("(prefers-color-scheme: dark)").matches;
var resolved=mode==="system"?(dark?"dark":"light"):mode;
if(resolved!=="light"&&resolved!=="dark")resolved="light";
var okFam={"warm-teal":1,"emerald":1,"ocean-blue":1,"indigo":1,"lavender":1,"rose":1,"sand":1,"graphite":1};
if(!okFam[family])family="warm-teal";
document.documentElement.setAttribute("data-theme",family+"-"+resolved);
if(custom&&/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(custom)){
  document.documentElement.style.setProperty("--color-primary",custom);
}
}catch(e){}})`

