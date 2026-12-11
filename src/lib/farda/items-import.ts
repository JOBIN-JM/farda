import { CATEGORIES, type CategoryId } from "./catalog.ts";
import { parseToman } from "./format.ts";
import { MAX_NAME_LENGTH, MAX_UNIT_LENGTH, hasLetter, LOW_PRICE_TOMAN, type ItemDraft } from "./items.ts";

export type ImportRow = { line: number; draft: ItemDraft };
export type ImportProblem = { line: number; text: string; reason: string };
export type ImportParse = { rows: ImportRow[]; problems: ImportProblem[] };

/** The same name written with other spacing, half-spaces or letter case. */
export function nameKey(name: string): string {
  return name.replace(/[\u200c\s]+/g, " ").trim().toLowerCase();
}

function categoryOf(text: string): CategoryId | null {
  const wanted = text.trim().toLowerCase();
  const found = CATEGORIES.find((category) => category.id === wanted || category.label === text.trim());
  return found ? found.id : null;
}

/**
 * Items pasted as text, one per line: `name | unit | price` or `name | unit | price | category`.
 * The separator is `|`, `;`, `؛` or a tab (a comma stays free for "100,000"). The price is in toman
 * and may carry a word ("۱۰۰ هزار"). The category (لبنیات / پروتئین / خواربار / خدمات و اشتراک, or its id)
 * is optional and defaults to خواربار. Blank lines and lines starting with # are skipped.
 * A bad line never blocks the good ones: it is reported with its line number and a reason.
 * `taken` holds names that already exist; a repeated name is reported, not added twice.
 */
export function parseImportText(text: string, taken: Iterable<string> = []): ImportParse {
  const seen = new Set<string>([...taken].map(nameKey));
  const rows: ImportRow[] = [];
  const problems: ImportProblem[] = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1;
    const content = raw.trim();
    if (!content || content.startsWith("#")) return;
    const fail = (reason: string) => problems.push({ line, text: content, reason });
    const parts = content.split(/\s*[|;؛\t]\s*/).map((part) => part.trim());
    if (parts.length < 3 || parts.length > 4) return fail("هر خط باید «نام | واحد | قیمت» باشد.");
    const [name, unit, priceText, categoryText] = parts;
    if (!name || !hasLetter(name)) return fail("اسم جنس باید حروف داشته باشد.");
    if (name.length > MAX_NAME_LENGTH) return fail(`اسم بیشتر از ${MAX_NAME_LENGTH} حرف است.`);
    if (!unit || !hasLetter(unit)) return fail("واحد خرید باید اسم باشد، مثل بسته یا عدد.");
    if (unit.length > MAX_UNIT_LENGTH) return fail(`واحد بیشتر از ${MAX_UNIT_LENGTH} حرف است.`);
    const price = parseToman(priceText);
    if (price <= 0) return fail("قیمت را به تومان بنویس.");
    if (price < LOW_PRICE_TOMAN) return fail(`قیمت فقط ${price} تومان است. اگر هزار تومان است بنویس «${priceText} هزار».`);
    let category: CategoryId = "staple";
    if (categoryText) {
      const found = categoryOf(categoryText);
      if (!found) return fail(`دستهٔ «${categoryText}» را نمی‌شناسم.`);
      category = found;
    }
    const key = nameKey(name);
    if (seen.has(key)) return fail("این اسم از قبل هست.");
    seen.add(key);
    rows.push({ line, draft: { name, category, unit, price } });
  });
  return { rows, problems };
}
