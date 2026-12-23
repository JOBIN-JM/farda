import type { CSSProperties } from "react";

/** Look of the sync forms, shared by the file backup and the GitHub card. */
export const inputClass =
  "min-h-11 w-full min-w-0 rounded-xl border border-line bg-surface px-3 py-2 text-base text-ink outline-none focus:border-primary";
export const buttonClass = "min-h-11 rounded-xl px-4 text-sm font-bold disabled:opacity-40";

/**
 * The password box is a plain text box dotted over with CSS, not type="password": browsers offer to fill or invent
 * a hidden random password for those, and keyboards change the first letter. Firefox ignores the dotting (letters show).
 */
export function passwordProps(show: boolean) {
  return {
    type: "text",
    autoComplete: "off",
    autoCapitalize: "none",
    autoCorrect: "off",
    spellCheck: false,
    style: show ? undefined : ({ WebkitTextSecurity: "disc" } as CSSProperties),
  } as const;
}
