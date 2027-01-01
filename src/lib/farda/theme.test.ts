import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  THEME_BOOT_SCRIPT,
  THEME_FAMILIES,
  THEME_PALETTES,
  THEME_STORAGE_KEY,
  APPEARANCE_STORAGE_KEY,
  cleanAppearance,
  resolveColorMode,
  resolveThemeId,
  isValidHex,
  normalizeHex,
  applyCustomPrimary,
  DEFAULT_APPEARANCE,
} from "./theme.ts";

test("cleanAppearance keeps known families and modes", () => {
  for (const f of THEME_FAMILIES) {
    const a = cleanAppearance({ themeFamily: f.id, colorMode: "dark", customPrimary: null });
    assert.equal(a.themeFamily, f.id);
    assert.equal(a.colorMode, "dark");
  }
  assert.equal(cleanAppearance({ themeFamily: "neon" }).themeFamily, "warm-teal");
  assert.equal(cleanAppearance(null).themeFamily, "warm-teal");
});

test("legacy string values migrate", () => {
  assert.deepEqual(cleanAppearance("system"), {
    themeFamily: "warm-teal",
    colorMode: "system",
    customPrimary: null,
  });
  assert.deepEqual(cleanAppearance("dark"), {
    themeFamily: "warm-teal",
    colorMode: "dark",
    customPrimary: null,
  });
  assert.deepEqual(cleanAppearance("indigo"), {
    themeFamily: "indigo",
    colorMode: "light",
    customPrimary: null,
  });
});

test("resolveColorMode follows system", () => {
  assert.equal(resolveColorMode("system", true), "dark");
  assert.equal(resolveColorMode("system", false), "light");
  assert.equal(resolveColorMode("light", true), "light");
  assert.equal(resolveColorMode("dark", false), "dark");
});

test("resolveThemeId combines family and mode", () => {
  assert.equal(
    resolveThemeId({ themeFamily: "emerald", colorMode: "system", customPrimary: null }, true),
    "emerald-dark",
  );
  assert.equal(
    resolveThemeId({ themeFamily: "warm-teal", colorMode: "light", customPrimary: null }, true),
    "warm-teal-light",
  );
});

test("hex validation", () => {
  assert.equal(isValidHex("#0f6b6e"), true);
  assert.equal(isValidHex("#abc"), true);
  assert.equal(isValidHex("0f6b6e"), false);
  assert.equal(isValidHex("#gg0000"), false);
  assert.equal(normalizeHex("#ABC"), "#aabbcc");
  assert.equal(normalizeHex("#0F6B6E"), "#0f6b6e");
});

test("custom primary adjusts soft and on-primary", () => {
  const base = THEME_PALETTES["warm-teal"].light;
  const next = applyCustomPrimary(base, "#ff0000", "light");
  assert.equal(next.primary, "#ff0000");
  assert.notEqual(next.primarySoft, base.primarySoft);
  assert.ok(next.onPrimary);
});

test("boot script sets data-theme without flash", () => {
  assert.match(THEME_BOOT_SCRIPT, /data-theme/);
  assert.match(THEME_BOOT_SCRIPT, /farda-appearance/);
  assert.match(THEME_BOOT_SCRIPT, /prefers-color-scheme/);
  // No import of localStorage at module top that would break SSR
  assert.ok(THEME_BOOT_SCRIPT.includes("localStorage"));
});

test("every family has light and dark palettes with required tokens", () => {
  const keys = [
    "bg",
    "surface",
    "ink",
    "muted",
    "line",
    "primary",
    "primarySoft",
    "onPrimary",
    "danger",
    "dangerSoft",
    "onDanger",
    "scrim",
  ];
  for (const f of THEME_FAMILIES) {
    for (const mode of ["light", "dark"] as const) {
      const p = THEME_PALETTES[f.id][mode];
      for (const k of keys) {
        assert.ok(typeof p[k as keyof typeof p] === "string" && p[k as keyof typeof p].startsWith("#"), `${f.id} ${mode} ${k}`);
      }
    }
  }
});

test("styles.css defines data-theme blocks for families", () => {
  const css = readFileSync(new URL("../../styles.css", import.meta.url), "utf8");
  for (const f of THEME_FAMILIES) {
    assert.match(css, new RegExp(`data-theme="${f.id}-light"`));
    assert.match(css, new RegExp(`data-theme="${f.id}-dark"`));
  }
});

test("storage keys are stable", () => {
  assert.equal(THEME_STORAGE_KEY, "farda-theme");
  assert.equal(APPEARANCE_STORAGE_KEY, "farda-appearance");
  assert.equal(DEFAULT_APPEARANCE.themeFamily, "warm-teal");
});
