import { useEffect, useState } from "react";
import { THEME_CHOICES, THEME_COLORS, type ThemeChoice } from "@/lib/farda/theme";
import { applyTheme, readStoredTheme, saveTheme } from "@/lib/farda/theme-dom";
import { Card } from "./ui";

/** A small round preview of a theme: its background with its brand colour. "system" shows light and dark halves. */
function Swatch({ choice }: { choice: ThemeChoice }) {
  const style =
    choice === "system"
      ? {
          background: `linear-gradient(135deg, ${THEME_COLORS.light.bg} 50%, ${THEME_COLORS.dark.bg} 50%)`,
          borderColor: THEME_COLORS.light.primary,
        }
      : { backgroundColor: THEME_COLORS[choice].bg, borderColor: THEME_COLORS[choice].primary };
  return (
    <span aria-hidden="true" className="relative size-8 shrink-0 overflow-hidden rounded-full border-2" style={style}>
      {choice !== "system" ? (
        <span className="absolute inset-x-0 bottom-0 h-1/2" style={{ backgroundColor: THEME_COLORS[choice].primary }} />
      ) : null}
    </span>
  );
}

/** Home-screen card to choose how the app looks. The choice is saved on this device only. */
export function ThemeSettings() {
  // The saved choice is read after mount, so the server and the first client render agree.
  const [choice, setChoice] = useState<ThemeChoice>("system");
  useEffect(() => setChoice(readStoredTheme()), []);

  function pick(next: ThemeChoice) {
    setChoice(next);
    saveTheme(next);
    applyTheme(next);
  }

  return (
    <Card>
      <h2 className="text-base font-bold">ظاهر اپ</h2>
      <p className="mt-1 text-xs leading-5 text-muted">فقط روی همین دستگاه ذخیره می‌شود.</p>
      <div role="radiogroup" aria-label="ظاهر اپ" className="mt-3 grid grid-cols-2 gap-2">
        {THEME_CHOICES.map((option) => {
          const selected = choice === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => pick(option.id)}
              className={`flex min-h-14 items-center gap-3 rounded-xl border px-3 py-2 text-start ${
                selected ? "border-primary bg-primary-soft" : "border-line bg-surface"
              }`}
            >
              <Swatch choice={option.id} />
              <span className="min-w-0">
                <span className="block text-sm font-bold">{option.label}</span>
                <span className="block text-xs leading-4 text-muted">{option.hint}</span>
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}
