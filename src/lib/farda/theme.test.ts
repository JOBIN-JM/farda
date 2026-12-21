import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { THEME_BOOT_SCRIPT, THEME_CHOICES, THEME_COLORS, THEME_STORAGE_KEY, cleanTheme, resolveTheme } from "./theme.ts";

test("a stored value is kept only when it is a known choice", () => {
  for (const choice of THEME_CHOICES) assert.equal(cleanTheme(choice.id), choice.id);
  assert.equal(cleanTheme("neon"), "system");
  assert.equal(cleanTheme(null), "system");
  assert.equal(cleanTheme(42), "system");
});

test("'system' follows the phone and is never indigo", () => {
  assert.equal(resolveTheme("system", true), "dark");
  assert.equal(resolveTheme("system", false), "light");
  assert.equal(resolveTheme("indigo", true), "indigo");
  assert.equal(resolveTheme("light", true), "light");
  assert.equal(resolveTheme("dark", false), "dark");
});

/** Run the boot script against a fake page and report what it set. */
function boot(stored: string | null | "throw", prefersDark: boolean): string | null {
  let attribute: string | null = null;
  const fakeStorage = {
    getItem(key: string) {
      if (stored === "throw") throw new Error("blocked");
      assert.equal(key, THEME_STORAGE_KEY);
      return stored;
    },
  };
  const fakeDocument = { documentElement: { setAttribute: (_name: string, value: string) => (attribute = value) } };
  const fakeMatchMedia = () => ({ matches: prefersDark });
  new Function("localStorage", "matchMedia", "document", THEME_BOOT_SCRIPT)(fakeStorage, fakeMatchMedia, fakeDocument);
  return attribute;
}

test("the boot script puts the saved theme on the page before it is drawn", () => {
  assert.equal(boot("dark", false), "dark");
  assert.equal(boot("indigo", true), "indigo");
  assert.equal(boot("light", true), "light");
});

test("the boot script falls back to the phone's setting for 'system', nothing and junk", () => {
  assert.equal(boot("system", true), "dark");
  assert.equal(boot(null, false), "light");
  assert.equal(boot("neon", true), "dark");
});

test("the boot script never throws, even when storage is blocked", () => {
  assert.doesNotThrow(() => boot("throw", true));
  assert.equal(boot("throw", true), null, "the page keeps its default (light) look");
});

const css = readFileSync(new URL("../../styles.css", import.meta.url), "utf8");
const block = (opener: RegExp): string => {
  const match = opener.exec(css);
  assert.ok(match, `styles.css has no block for ${opener}`);
  return match[1];
};
const TOKENS = ["bg", "surface", "ink", "muted", "line", "primary", "primary-soft", "on-primary", "danger", "danger-soft", "on-danger", "scrim"];

test("styles.css defines every colour for the light theme and for each other theme", () => {
  const light = block(/@theme\s*\{([^}]*)\}/);
  for (const token of TOKENS) assert.match(light, new RegExp(`--color-${token}:`), `light is missing ${token}`);
  const dark = block(/:root\[data-theme="dark"\]\s*\{([^}]*)\}/);
  for (const token of TOKENS) assert.match(dark, new RegExp(`--color-${token}:`), `dark is missing ${token}`);
  const indigo = block(/:root\[data-theme="indigo"\]\s*\{([^}]*)\}/);
  for (const token of ["primary", "primary-soft", "on-primary"]) {
    assert.match(indigo, new RegExp(`--color-${token}:`), `indigo is missing ${token}`);
  }
});

test("the colours used for swatches and the browser bar match styles.css", () => {
  const light = block(/@theme\s*\{([^}]*)\}/);
  const dark = block(/:root\[data-theme="dark"\]\s*\{([^}]*)\}/);
  const indigo = block(/:root\[data-theme="indigo"\]\s*\{([^}]*)\}/);
  assert.match(light, new RegExp(`--color-bg:\\s*${THEME_COLORS.light.bg}`));
  assert.match(light, new RegExp(`--color-primary:\\s*${THEME_COLORS.light.primary}`));
  assert.match(dark, new RegExp(`--color-bg:\\s*${THEME_COLORS.dark.bg}`));
  assert.match(dark, new RegExp(`--color-primary:\\s*${THEME_COLORS.dark.primary}`));
  assert.match(indigo, new RegExp(`--color-primary:\\s*${THEME_COLORS.indigo.primary}`));
});

test("every category colour has a light and a dark value", () => {
  const names = ["dairy", "protein", "staple", "service"];
  const light = block(/:root\s*\{([^}]*--cat-dairy-solid[^}]*)\}/);
  const dark = block(/:root\[data-theme="dark"\]\s*\{([^}]*)\}/);
  for (const name of names) {
    for (const part of ["solid", "soft"]) {
      assert.match(light, new RegExp(`--cat-${name}-${part}:`));
      assert.match(dark, new RegExp(`--cat-${name}-${part}:`));
    }
  }
  assert.match(light, /--cat-on:/);
  assert.match(dark, /--cat-on:/);
});
