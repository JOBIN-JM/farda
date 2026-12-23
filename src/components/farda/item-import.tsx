import { useId, useMemo, useState } from "react";
import { formatCompact, formatNumber } from "@/lib/farda/format";
import { parseImportText } from "@/lib/farda/items-import";
import type { ItemDraft } from "@/lib/farda/items";

const EXAMPLE = "چیپس ساده ۶۰ گرم | بسته | 100000\nنان سوخاری | بسته | ۲۰۰ هزار";

/**
 * Add many custom items by pasting text, one per line: `name | unit | price`. Nothing is added until
 * the person taps the button, and lines that cannot be read are listed so the rest still go in.
 */
export function ItemImport({
  existingNames,
  onImport,
  onClose,
}: {
  existingNames: readonly string[];
  onImport: (drafts: ItemDraft[]) => { added: number; skipped: number };
  onClose: () => void;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [done, setDone] = useState<{ added: number; skipped: number } | null>(null);
  const parsed = useMemo(() => parseImportText(text, existingNames), [text, existingNames]);
  const count = parsed.rows.length;

  return (
    <div className="mt-3 flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
      <label htmlFor={id} className="text-sm font-bold">
        افزودن چند جنس با هم
      </label>
      <p className="text-xs leading-5 text-muted">
        هر خط یک جنس: «نام | واحد | قیمت به تومان». قیمت می‌تواند «۲۰۰ هزار» هم باشد. دسته اختیاری است و با «|» بعد
        از قیمت نوشته می‌شود (لبنیات، پروتئین، خواربار، خدمات و اشتراک). جنس‌ها با مقدار ۰ اضافه می‌شوند و تا
        مقدارشان را زیاد نکنی در جمع سبد نمی‌آیند.
      </p>
      <textarea
        id={id}
        dir="rtl"
        rows={8}
        value={text}
        placeholder={EXAMPLE}
        onChange={(event) => {
          setText(event.target.value);
          setDone(null);
        }}
        className="w-full rounded-xl border border-line bg-bg p-3 text-sm leading-6 text-ink outline-none focus:border-primary"
      />
      {text.trim() ? (
        <div aria-live="polite" className="flex flex-col gap-2">
          <p className="text-sm font-bold tabular-nums">
            {count > 0 ? `${formatNumber(count)} جنس آماده است` : "هنوز جنس قابل افزودن نیست"}
            {parsed.problems.length > 0 ? ` · ${formatNumber(parsed.problems.length)} خط مشکل دارد` : ""}
          </p>
          {count > 0 ? (
            <ul className="flex flex-col gap-1 text-xs text-muted tabular-nums">
              {parsed.rows.map((row) => (
                <li key={row.line} className="flex justify-between gap-3">
                  <span className="min-w-0 break-words">{row.draft.name}</span>
                  <span className="shrink-0">
                    {formatCompact(row.draft.price)} · {row.draft.unit}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {parsed.problems.length > 0 ? (
            <ul className="flex flex-col gap-1 rounded-xl bg-bg p-3 text-xs leading-5 text-ink">
              {parsed.problems.map((problem) => (
                <li key={problem.line}>
                  <span className="font-bold tabular-nums">خط {formatNumber(problem.line)}:</span> {problem.reason}
                  <span className="block break-words text-muted">{problem.text}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {done ? (
        <p role="status" className="text-sm font-bold text-primary tabular-nums">
          {formatNumber(done.added)} جنس اضافه شد
          {done.skipped > 0 ? ` (${formatNumber(done.skipped)} تکراری یا بیش از حد مجاز ردشد)` : ""}.
        </p>
      ) : null}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={count === 0}
          onClick={() => {
            const result = onImport(parsed.rows.map((row) => row.draft));
            setDone(result);
            setText("");
          }}
          className="min-h-11 flex-1 rounded-xl bg-primary text-sm font-bold text-on-primary disabled:opacity-40"
        >
          {count > 0 ? `افزودن ${formatNumber(count)} جنس` : "افزودن"}
        </button>
        <button type="button" onClick={onClose} className="min-h-11 rounded-xl border border-line bg-bg px-4 text-sm font-bold">
          بستن
        </button>
      </div>
    </div>
  );
}
