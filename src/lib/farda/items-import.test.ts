import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nameKey, parseImportText } from "./items-import.ts";

describe("items pasted as text", () => {
  it("reads name | unit | price lines and skips blanks and comments", () => {
    const { rows, problems } = parseImportText(
      "# نمونه\n\nچیپس ساده ۶۰ گرم چی‌توز | بسته | 100,000\nنان سوخاری | بسته ; ۲۰۰٬۰۰۰\nسوپ جو\t بسته \t ۱۱۵۰۰۰\n",
    );
    assert.deepEqual(problems, []);
    assert.deepEqual(
      rows.map((r) => [r.line, r.draft.name, r.draft.unit, r.draft.price, r.draft.category]),
      [
        [3, "چیپس ساده ۶۰ گرم چی‌توز", "بسته", 100_000, "staple"],
        [4, "نان سوخاری", "بسته", 200_000, "staple"],
        [5, "سوپ جو", "بسته", 115_000, "staple"],
      ],
    );
  });

  it("understands a price with a word, and an optional category by name or id", () => {
    const { rows, problems } = parseImportText("ماست | کیلو | ۱۸۰ هزار | لبنیات\nمرغ | کیلو | 2 میلیون | protein");
    assert.deepEqual(problems, []);
    assert.deepEqual(rows.map((r) => [r.draft.price, r.draft.category]), [[180_000, "dairy"], [2_000_000, "protein"]]);
  });

  it("reports bad lines with their line number and keeps the good ones", () => {
    const { rows, problems } = parseImportText(
      ["خوب | بسته | 50000", "فقط اسم", "۱۲۳ | بسته | 5000", "نام | ۵ | 5000", "ارزان | بسته | 35", "گران | بسته | abc", "دسته | بسته | 5000 | ناشناخته"].join("\n"),
    );
    assert.deepEqual(rows.map((r) => r.draft.name), ["خوب"]);
    assert.deepEqual(problems.map((p) => p.line), [2, 3, 4, 5, 6, 7]);
    assert.match(problems[3].reason, /هزار/);
  });

  it("does not add a name twice, whether it repeats in the text or already exists", () => {
    const { rows, problems } = parseImportText(
      "چیپس ساده | بسته | 100000\nچیپس  ساده | بسته | 100000\nشیر پاستوریزه | لیتر | 150000",
      ["شیر پاستوریزه"],
    );
    assert.deepEqual(rows.map((r) => r.draft.name), ["چیپس ساده"]);
    assert.deepEqual(problems.map((p) => [p.line, p.reason]), [
      [2, "این اسم از قبل هست."],
      [3, "این اسم از قبل هست."],
    ]);
  });

  it("compares names ignoring spacing, half-spaces and case", () => {
    assert.equal(nameKey(" چیپس‌ساده "), nameKey("چیپس ساده"));
    assert.equal(nameKey("Chips"), nameKey("chips"));
  });
});
