import { useEffect, useMemo, useRef, useState } from "react";
import { readInboxRows, smsInboxAvailable } from "@/lib/farda/native-sms";
import { readInbox } from "@/lib/farda/sms-inbox";
import { ChevronDown, MessageSquare } from "lucide-react";
import { todayKey } from "@/lib/farda/calendar";
import { formatDayLabel, formatNumber, formatToman } from "@/lib/farda/format";
import {
  SMS_LIMIT,
  expenseDayOf,
  readSms,
  smsNote,
  tomanOf,
  type ParsedSms,
  type SmsKind,
  type SmsUnit,
} from "@/lib/farda/sms";
import { usePlan } from "@/lib/farda/store";

type Choice = "expense" | "basket" | "ignore";

const CHOICES: { id: Choice; label: string }[] = [
  { id: "expense", label: "خرج روزانه" },
  { id: "basket", label: "خرید سبد" },
  { id: "ignore", label: "نادیده" },
];
const WAITING_KEY = "farda-sms-waiting";
/** Inbox rows looked at, and bank messages shown at once, in the Android app. */
const INBOX_ROWS = 60;
const INBOX_LIMIT = 20;
const KIND_LABEL: Record<SmsKind, string> = { spend: "برداشت", deposit: "واریز", unknown: "نوع نامشخص" };
const UNIT_LABEL: Record<SmsUnit, string> = { rial: "ریال", toman: "تومان" };

/**
 * Turns bank messages into daily expenses. The app cannot read the phone's messages, so the flow is:
 * open the messages app, open the bank's chat there, select and copy its messages, come back and tap "paste"
 * (a web page may read the clipboard only after a tap or a permission, so the app tries by itself but cannot promise it). Each message is then marked as a daily expense, a basket purchase
 * (already planned, so not counted again) or ignored. Only the amount, day and a short note are kept.
 */
export function SmsImport() {
  const addExpense = usePlan((s) => s.addExpense);
  const seen = usePlan((s) => s.smsSeen);
  const markSmsSeen = usePlan((s) => s.markSmsSeen);
  const today = useMemo(() => todayKey(), []);

  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ParsedSms[]>([]);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [units, setUnits] = useState<Record<string, SmsUnit>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [needsPaste, setNeedsPaste] = useState(false);
  const launched = useRef(false);
  const lastRead = useRef("");
  // Read after mount so the server and the first client render match.
  const [native, setNative] = useState(false);
  useEffect(() => setNative(smsInboxAvailable()), []);

  // The phone may drop the page from memory while the messages app is open. A flag kept for this tab brings the
  // panel back open with the paste button lit, instead of a closed card that looks as if nothing happened.
  useEffect(() => {
    try {
      if (sessionStorage.getItem(WAITING_KEY) === "1") {
        launched.current = true;
        setOpen(true);
        setNeedsPaste(true);
      }
    } catch {
      // storage can be blocked; the flow still works with a tap on "paste"
    }
  }, []);

  function startWaiting() {
    launched.current = true;
    setNeedsPaste(true);
    try {
      sessionStorage.setItem(WAITING_KEY, "1");
    } catch {
      // see above
    }
  }

  function stopWaiting() {
    launched.current = false;
    try {
      sessionStorage.removeItem(WAITING_KEY);
    } catch {
      // see above
    }
  }
  const seenSet = useMemo(() => new Set(seen), [seen]);

  /** Add messages to the list, up to `max`, and say what happened. */
  function takeParsed(found: ParsedSms[], options: { extra?: number; tooLong?: boolean; max?: number; fresh?: boolean } = {}) {
    const max = options.max ?? SMS_LIMIT;
    const known = new Set(messages.map((message) => message.key));
    const added: ParsedSms[] = [];
    let over = options.extra ?? 0;
    for (const message of found) {
      if (known.has(message.key)) continue;
      if (options.fresh && seenSet.has(message.key)) continue;
      if (messages.length + added.length < max) added.push(message);
      else over += 1;
    }
    if (added.length > 0) {
      setMessages((current) => [...current, ...added]);
      setChoices((current) => ({
        ...current,
        ...Object.fromEntries(
          added.map((message) => [message.key, message.kind === "spend" && !seenSet.has(message.key) ? "expense" : "ignore"]),
        ),
      }));
    }
    const parts: string[] = [];
    if (added.length > 0) parts.push(`${formatNumber(added.length)} پیام خوانده شد.`);
    else parts.push(found.length > 0 ? "پیام تازه‌ای نیست؛ همه قبلاً ثبت یا در همین فهرست بودند." : "پیام بانکی با مبلغ پیدا نشد.");
    if (over > 0) parts.push(`در هر بار فقط ${formatNumber(max)} پیام؛ ${formatNumber(over)} پیام خوانده نشد. اول این‌ها را ثبت کن و بعد دوباره بخوان.`);
    if (options.tooLong) parts.push("متن خیلی بلند بود و بریده شد.");
    setNotice(parts.join(" "));
    setNeedsPaste(false);
    stopWaiting();
  }

  /** Add what was copied to the list, up to the limit, and say what happened. */
  function take(raw: string) {
    const reading = readSms(raw);
    takeParsed(reading.messages, { extra: reading.extra, tooLong: reading.tooLong });
  }

  /** Android app only: reads the newest messages of the inbox and picks the bank's by itself. */
  async function readFromInbox() {
    setNotice("در حال خواندن پیامک‌ها…");
    const result = await readInboxRows(INBOX_ROWS);
    if (!result.ok) {
      setNotice(
        result.reason === "denied"
          ? "اجازهٔ خواندن پیامک داده نشد. در تنظیمات گوشی، اجازه‌های برنامهٔ فردا، «پیامک» را روشن کن."
          : "خواندن پیامک‌ها شکست خورد. دوباره امتحان کن.",
      );
      return;
    }
    const reading = readInbox(result.rows);
    takeParsed(reading.messages, { max: INBOX_LIMIT, fresh: true });
  }

  async function readClipboard(byUser: boolean) {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        if (byUser) setNotice("کلیپ‌بورد خالی است. اول پیام‌ها را در برنامهٔ پیامک کپی کن.");
        return;
      }
      if (text === lastRead.current) {
        if (byUser) setNotice("این متن را همین الان خوانده‌ام. پیام تازه‌ای کپی کن.");
        return;
      }
      lastRead.current = text;
      take(text);
    } catch {
      if (byUser) setNotice("مرورگر اجازهٔ خواندن کلیپ‌بورد را نداد. متن را در کادر پایین بچسبان.");
      else setNeedsPaste(true);
    }
  }

  // Coming back from the messages app: read what was copied there.
  useEffect(() => {
    if (!open) return;
    const back = () => {
      if (launched.current && document.visibilityState === "visible") void readClipboard(false);
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
    // `readClipboard` uses the latest list through `take` on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, messages]);

  function save() {
    let count = 0;
    const handled: string[] = [];
    for (const message of messages) {
      const choice = choices[message.key] ?? "ignore";
      if (choice === "ignore") continue;
      handled.push(message.key);
      if (choice === "basket") continue;
      addExpense({
        day: expenseDayOf(message, today).day,
        amount: tomanOf(message, units[message.key] ?? "rial"),
        note: smsNote(message),
      });
      count += 1;
    }
    markSmsSeen(handled);
    setMessages([]);
    setChoices({});
    setUnits({});
    setNeedsPaste(false);
    setNotice(count > 0 ? `${formatNumber(count)} خرج ثبت شد.` : "چیزی ثبت نشد.");
  }

  const expenseCount = messages.filter((message) => (choices[message.key] ?? "ignore") === "expense").length;

  return (
    <div className="mt-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3 text-start text-sm font-bold text-primary"
      >
        <span className="flex items-center gap-2">
          <MessageSquare className="size-4" strokeWidth={2.25} aria-hidden="true" />
          خرج را از پیامک بخوان
        </span>
        <ChevronDown className={`size-5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>

      {open ? (
        <div className="mt-2 flex flex-col gap-3 rounded-xl bg-bg p-3">
          {native ? (
            <>
          <p className="text-xs leading-5 text-muted">
            فردا آخرین پیامک‌های گوشی را می‌خواند و خودش پیام‌های بانکی را (از روی فرستنده و متن) جدا می‌کند. فقط مبلغ، روز و
            یک توضیح کوتاه نگه داشته می‌شود؛ متن پیامک جایی ذخیره یا فرستاده نمی‌شود.
          </p>
          <button
            type="button"
            onClick={() => void readFromInbox()}
            className="min-h-11 rounded-xl bg-primary px-3 text-sm font-bold text-on-primary"
          >
            خواندن آخرین پیامک‌های بانکی
          </button>

            </>
          ) : (
            <>
          <ol className="list-inside list-decimal text-xs leading-6 text-muted">
            <li>«باز کردن پیامک‌ها» را بزن و گفتگوی بانک را باز کن (اگر باز نشد، خودت برنامهٔ پیامک را باز کن).</li>
            <li>پیام‌های بانکی را نگه دار، انتخاب و کپی کن (حداکثر {formatNumber(SMS_LIMIT)} پیام).</li>
            <li>به فردا برگرد و «چسباندن از کلیپ‌بورد» را بزن. اگر مرورگر پرسید، اجازه بده. گاهی خودش هم می‌خواند.</li>
          </ol>
          <a
            href="sms:"
            onClick={startWaiting}
            className="flex min-h-11 items-center justify-center rounded-xl bg-primary px-3 text-sm font-bold text-on-primary"
          >
            باز کردن پیامک‌ها
          </a>
          <p className="text-xs leading-5 text-muted">
            این دکمه برنامهٔ پیامک پیش‌فرض را باز می‌کند. بعضی برنامه‌ها به‌جای صندوق، صفحهٔ «پیام تازه» را نشان می‌دهند؛
            در آن صورت خودت برنامهٔ پیامک را از صفحهٔ اصلی باز کن. پیام‌های بانک را نگه دار، چند تا را با هم انتخاب و کپی کن
            (اگر برنامه اجازه ندهد، یکی‌یکی؛ هر بار که برمی‌گردی پیام‌ها جمع می‌شوند). خواندن مستقیم پیامک‌ها فقط در نسخهٔ
            اندروید (APK) فردا ممکن است.
          </p>
          <button
            type="button"
            onClick={() => void readClipboard(true)}
            className={`min-h-11 rounded-xl border px-3 text-sm font-bold ${needsPaste ? "border-primary bg-primary text-on-primary" : "border-primary bg-primary-soft text-primary"}`}
          >
            {needsPaste ? "برگشتی؟ این‌جا بزن تا بچسباند" : "چسباندن از کلیپ‌بورد"}
          </button>

          <label htmlFor="sms-text" className="text-xs text-muted">
            یا متن پیام‌ها را اینجا بچسبان
          </label>
          <textarea
            id="sms-text"
            rows={3}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            className="w-full resize-y rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-primary"
          />
          <button
            type="button"
            disabled={typed.trim() === ""}
            onClick={() => {
              take(typed);
              setTyped("");
            }}
            className="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm font-bold disabled:opacity-40"
          >
            خواندن این متن
          </button>

            </>
          )}

          {notice ? (
            <p className="text-xs leading-5 text-muted" aria-live="polite">
              {notice}
            </p>
          ) : null}

          {messages.length > 0 ? (
            <>
              <h3 className="text-sm font-bold tabular-nums">
                پیام‌ها ({formatNumber(messages.length)} از {formatNumber(native ? INBOX_LIMIT : SMS_LIMIT)})
              </h3>
              <ul className="flex flex-col gap-2">
                {messages.map((message) => {
                  const choice = choices[message.key] ?? "ignore";
                  const unit = units[message.key] ?? "rial";
                  const { day, assumed } = expenseDayOf(message, today);
                  const duplicate = seenSet.has(message.key);
                  return (
                    <li key={message.key} className="rounded-xl bg-surface p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-bold tabular-nums">{formatToman(tomanOf(message, unit))}</p>
                          <p className="text-xs text-muted tabular-nums">
                            در پیام: {formatNumber(message.amount)} {message.unit ? UNIT_LABEL[message.unit] : `${UNIT_LABEL[unit]} (واحد در پیام نبود)`}
                          </p>
                          <p className="text-xs text-muted">
                            {formatDayLabel(day)}
                            {assumed ? " (تاریخ پیام نبود یا از امروز جلوتر بود)" : ""}
                            {message.time ? ` · ${message.time}` : ""}
                            {message.bank ? ` · ${message.bank}` : ""}
                            {message.method ? ` · ${message.method}` : ""}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-bg px-2 py-0.5 text-xs font-bold text-muted">{KIND_LABEL[message.kind]}</span>
                      </div>
                      {duplicate ? <p className="mt-1 text-xs text-primary">قبلاً وارد شده بود.</p> : null}
                      {message.kind === "deposit" ? <p className="mt-1 text-xs text-muted">واریز است و خرج حساب نمی‌شود.</p> : null}
                      {message.unit === null ? (
                        <div role="group" aria-label="واحد مبلغ" className="mt-2 grid grid-cols-2 gap-1 rounded-xl border border-line bg-bg p-1">
                          {(["rial", "toman"] as const).map((option) => (
                            <button
                              key={option}
                              type="button"
                              aria-pressed={unit === option}
                              onClick={() => setUnits((current) => ({ ...current, [message.key]: option }))}
                              className={`min-h-10 rounded-lg text-sm font-bold ${unit === option ? "bg-primary text-on-primary" : "text-muted"}`}
                            >
                              {UNIT_LABEL[option]}
                            </button>
                          ))}
                        </div>
                      ) : null}
                      <div role="group" aria-label="این پیام چیست؟" className="mt-2 grid grid-cols-3 gap-1 rounded-xl border border-line bg-bg p-1">
                        {CHOICES.map((option) => (
                          <button
                            key={option.id}
                            type="button"
                            aria-pressed={choice === option.id}
                            onClick={() => setChoices((current) => ({ ...current, [message.key]: option.id }))}
                            className={`min-h-10 rounded-lg px-1 text-xs font-bold ${choice === option.id ? "bg-primary text-on-primary" : "text-muted"}`}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </li>
                  );
                })}
              </ul>
              <p className="text-xs leading-5 text-muted">
                «خرید سبد» یعنی این پول جزو خریدهای برنامه‌ریزی‌شدهٔ سبد است و دوباره به‌عنوان خرج روزانه حساب نمی‌شود. اگر بیشتر از
                برنامه خریدی، در سبد «ثبت خرید» را هم بزن.
              </p>
              <button
                type="button"
                onClick={save}
                className="min-h-11 rounded-xl bg-primary px-3 text-sm font-bold text-on-primary"
              >
                {expenseCount > 0 ? `ثبت ${formatNumber(expenseCount)} خرج` : "تمام"}
              </button>
              <p className="text-xs leading-5 text-muted">متن پیام‌ها ذخیره نمی‌شود؛ فقط مبلغ و یک توضیح کوتاه می‌ماند.</p>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
