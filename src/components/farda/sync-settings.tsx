import { useEffect, useState, type CSSProperties } from "react";
import { MIN_PASSWORD_LENGTH, decryptText, encryptText } from "@/lib/farda/backup-crypto";
import { formatNumber } from "@/lib/farda/format";
import { usePlan } from "@/lib/farda/store";
import { pickSyncData, type SyncData } from "@/lib/farda/sync-data";
import { makeSyncDocument, readSyncDocument } from "@/lib/farda/sync-file";
import { mergeSyncData, summarizeChanges, type ChangeLine } from "@/lib/farda/sync-merge";
import { readSyncMeta, writeSyncMeta } from "@/lib/farda/sync-meta";
import { Card } from "./ui";

const inputClass =
  "min-h-11 w-full min-w-0 rounded-xl border border-line bg-surface px-3 py-2 text-base text-ink outline-none focus:border-primary";
const buttonClass = "min-h-11 rounded-xl px-4 text-sm font-bold disabled:opacity-40";

type Mode = "merge" | "replace";
type Pending = {
  merged: SyncData;
  remote: SyncData;
  local: SyncData;
  mergeLines: ChangeLine[];
  replaceLines: ChangeLine[];
  mode: Mode;
};

const fileName = () => `farda-${new Date().toISOString().slice(0, 10)}.farda`;

function download(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const REASON: Record<"format" | "limits" | "damaged" | "password", string> = {
  format: "این فایل پشتیبان فردا نیست.",
  limits: "این فایل خراب است یا از نسخهٔ دیگری ساخته شده.",
  damaged: "فایل ناقص یا خراب است (مثلاً هنگام ارسال کامل نرسیده). دوباره بفرست و حجم دو طرف را مقایسه کن.",
  password: "رمز اشتباه است، یا فایل تغییر کرده.",
};

/**
 * The password box is a plain text box dotted over with CSS, not type="password": browsers offer to fill or invent
 * a hidden random password for those, and keyboards change the first letter. Firefox ignores the dotting (letters show).
 */
function passwordProps(show: boolean) {
  return {
    type: "text",
    autoComplete: "off",
    autoCapitalize: "none",
    autoCorrect: "off",
    spellCheck: false,
    style: show ? undefined : ({ WebkitTextSecurity: "disc" } as CSSProperties),
  } as const;
}

/**
 * Backup and moving data between devices with an encrypted file. The file is sealed with a password on this
 * device before it leaves, and opening one merges it with what is here (nothing is overwritten blindly) after
 * showing what will change. The last import can be taken back.
 */
export function SyncSettings() {
  const applySyncData = usePlan((s) => s.applySyncData);

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [made, setMade] = useState<File | null>(null);
  const [canShare, setCanShare] = useState(false);

  const [openPassword, setOpenPassword] = useState("");
  const [picked, setPicked] = useState<File | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [hasUndo, setHasUndo] = useState(false);

  useEffect(() => setHasUndo(readSyncMeta().undo !== null), []);
  useEffect(() => {
    if (!made) return setCanShare(false);
    setCanShare(typeof navigator.canShare === "function" && navigator.canShare({ files: [made] }));
  }, [made]);

  const passwordOk = password.length >= MIN_PASSWORD_LENGTH && password === confirm;

  async function makeBackup() {
    if (!passwordOk || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const meta = readSyncMeta();
      const data = pickSyncData(usePlan.getState());
      const doc = makeSyncDocument({ data, modifiedAt: meta.modifiedAt, deviceId: meta.deviceId });
      const text = await encryptText(JSON.stringify(doc), password);
      const file = new File([text], fileName(), { type: "application/octet-stream" });
      // What was just sealed is now the last version shared with another device.
      writeSyncMeta({ ...meta, base: data, lastSyncAt: Date.now() });
      setMade(file);
      download(file);
      setNotice("فایل ساخته شد. آن را برای دستگاه دیگر بفرست (مثلاً با تلگرام) و همان‌جا با همین رمز باز کن.");
    } catch {
      setNotice("ساختن فایل نشد. دوباره امتحان کن.");
    } finally {
      setBusy(false);
    }
  }

  async function openFile() {
    if (!picked || openPassword === "" || busy) return;
    setBusy(true);
    setNotice(null);
    setPending(null);
    try {
      const opened = await decryptText(await picked.text(), openPassword);
      if (!opened.ok) return setNotice(REASON[opened.reason]);
      const doc = readSyncDocument(opened.text);
      if (!doc) return setNotice(REASON.format);
      const meta = readSyncMeta();
      const local = pickSyncData(usePlan.getState());
      const merged = mergeSyncData(meta.base, local, doc.data, meta.modifiedAt > doc.modifiedAt);
      setPending({
        merged,
        remote: doc.data,
        local,
        mergeLines: summarizeChanges(local, merged),
        replaceLines: summarizeChanges(local, doc.data),
        // A device that never took part in a sync has nothing worth keeping: its own starting values
        // (for example the default quantities) would only get mixed into the file. Replacing is the clean start.
        mode: meta.base === null ? "replace" : "merge",
      });
    } catch {
      setNotice("خواندن فایل نشد.");
    } finally {
      setBusy(false);
    }
  }

  function apply() {
    if (!pending) return;
    const meta = readSyncMeta();
    const now = Date.now();
    const replacing = pending.mode === "replace";
    const lines = replacing ? pending.replaceLines : pending.mergeLines;
    // The data as it was is kept so this import can be taken back.
    const saved = writeSyncMeta({
      ...meta,
      undo: pending.local,
      base: pending.remote,
      lastSyncAt: now,
      modifiedAt: lines.length > 0 ? now : meta.modifiedAt,
    });
    applySyncData(replacing ? pending.remote : pending.merged);
    setHasUndo(saved);
    setNotice(
      saved
        ? "انجام شد. اگر پشیمان شدی «برگرداندن آخرین ورود» را بزن."
        : "انجام شد، ولی جای کافی برای برگرداندن آن نبود.",
    );
    setPending(null);
    setPicked(null);
    setOpenPassword("");
  }

  function undo() {
    const meta = readSyncMeta();
    if (!meta.undo) return;
    applySyncData(meta.undo);
    writeSyncMeta({ ...meta, undo: null, modifiedAt: Date.now() });
    setHasUndo(false);
    setNotice("ورود آخر برگردانده شد.");
  }

  return (
    <Card>
      <h2 className="text-base font-bold">پشتیبان و انتقال بین دستگاه‌ها</h2>
      <p className="mt-1 text-xs leading-5 text-muted">
        داده روی همین دستگاه با رمز تو رمز می‌شود. فایل بدون رمز خوانده نمی‌شود، حتی برای سرویسی که آن را نگه دارد.
        <span className="font-bold"> رمز قابل بازیابی نیست؛</span> اگر فراموشش کنی فایل برای همیشه بسته می‌ماند.
      </p>

      <h3 className="mt-4 text-sm font-bold">ساختن فایل پشتیبان</h3>
      <div className="mt-2 flex flex-col gap-2">
        <label htmlFor="sync-pass" className="text-xs text-muted">
          رمز (حداقل {formatNumber(MIN_PASSWORD_LENGTH)} نویسه)
        </label>
        <input
          id="sync-pass"
          dir="ltr"
          {...passwordProps(show)}
          className={inputClass}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <label htmlFor="sync-confirm" className="text-xs text-muted">
          رمز را دوباره بنویس
        </label>
        <input
          id="sync-confirm"
          dir="ltr"
          {...passwordProps(show)}
          className={inputClass}
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
        />
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={show} onChange={(event) => setShow(event.target.checked)} className="size-4" />
          نشان دادن رمز
        </label>
        {password !== "" && !passwordOk ? (
          <p className="text-xs leading-5 text-muted">
            {password.length < MIN_PASSWORD_LENGTH ? "رمز کوتاه است." : "دو رمز یکی نیست."}
          </p>
        ) : null}
        <button
          type="button"
          disabled={!passwordOk || busy}
          onClick={() => void makeBackup()}
          className={`${buttonClass} bg-primary text-on-primary`}
        >
          {busy ? "در حال رمزگذاری…" : "ساختن و ذخیرهٔ فایل"}
        </button>
        {made ? (
          <p className="text-xs text-muted" dir="ltr">
            {made.name} · {formatNumber(Math.round(made.size / 1024))} KB
          </p>
        ) : null}
        {made ? (
          <div className="flex gap-2">
            <button type="button" onClick={() => download(made)} className={`${buttonClass} flex-1 border border-line bg-surface`}>
              دوباره ذخیره
            </button>
            {canShare ? (
              <button
                type="button"
                onClick={() => void navigator.share({ files: [made], title: "پشتیبان فردا" }).catch(() => undefined)}
                className={`${buttonClass} flex-1 border border-primary text-primary`}
              >
                ارسال با…
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <h3 className="mt-5 text-sm font-bold">باز کردن فایل از دستگاه دیگر</h3>
      <div className="mt-2 flex flex-col gap-2">
        <label htmlFor="sync-file" className="text-xs text-muted">
          فایل پشتیبان
        </label>
        <input
          id="sync-file"
          type="file"
          className="min-h-11 w-full text-sm"
          onChange={(event) => {
            setPicked(event.target.files?.[0] ?? null);
            setPending(null);
          }}
        />
        {picked ? (
          <p className="text-xs text-muted" dir="ltr">
            {picked.name} · {formatNumber(Math.round(picked.size / 1024))} KB
          </p>
        ) : null}
        <label htmlFor="sync-open-pass" className="text-xs text-muted">
          رمز فایل
        </label>
        <input
          id="sync-open-pass"
          dir="ltr"
          {...passwordProps(show)}
          className={inputClass}
          value={openPassword}
          onChange={(event) => setOpenPassword(event.target.value)}
        />
        <button
          type="button"
          disabled={!picked || openPassword === "" || busy}
          onClick={() => void openFile()}
          className={`${buttonClass} border border-line bg-surface`}
        >
          {busy ? "در حال باز کردن…" : "باز کردن و دیدن تغییرها"}
        </button>
      </div>

      {pending ? (
        <div className="mt-3 flex flex-col gap-2 rounded-xl bg-bg p-3" aria-live="polite">
          <div className="flex gap-2" role="group" aria-label="روش اعمال فایل">
            {(
              [
                ["replace", "مثل فایل شود"],
                ["merge", "ادغام با این دستگاه"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                aria-pressed={pending.mode === mode}
                onClick={() => setPending({ ...pending, mode })}
                className={`${buttonClass} flex-1 border ${
                  pending.mode === mode ? "border-primary bg-primary text-on-primary" : "border-line bg-surface"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-xs leading-5 text-muted">
            {pending.mode === "replace"
              ? "همهٔ داده‌های این دستگاه دقیقاً مثل فایل می‌شود، از جمله مقدار اقلام. چیزی که فقط روی این دستگاه است پاک می‌شود (با «برگرداندن آخرین ورود» برمی‌گردد). برای دستگاه تازه این را بزن."
              : "داده‌های دو طرف یکی می‌شوند. چیزی که فقط یک طرف دارد می‌ماند و اگر هر دو فرق داشته باشند، دستگاهِ تازه‌تر برنده است. این روش مقدار پیش‌فرض یک دستگاه تازه را روی فایل می‌نشاند."}
          </p>
          {(() => {
            const lines = pending.mode === "replace" ? pending.replaceLines : pending.mergeLines;
            return lines.length === 0 ? (
              <p className="text-sm">با این روش چیزی در این دستگاه عوض نمی‌شود.</p>
            ) : (
              <>
                <p className="text-sm font-bold">این تغییرها اعمال می‌شود:</p>
                <ul className="flex flex-col">
                  {lines.map((line) => (
                    <li key={line.field} className="flex items-baseline justify-between gap-3 border-b border-line py-1 text-xs last:border-b-0">
                      <span>{line.label}</span>
                      <span className="text-muted tabular-nums">
                        {line.added > 0 ? `${formatNumber(line.added)} تازه ` : ""}
                        {line.changed > 0 ? `${formatNumber(line.changed)} تغییر ` : ""}
                        {line.removed > 0 ? `${formatNumber(line.removed)} حذف` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            );
          })()}
          <div className="flex gap-2">
            <button type="button" onClick={apply} className={`${buttonClass} flex-1 bg-primary text-on-primary`}>
              {(pending.mode === "replace" ? pending.replaceLines : pending.mergeLines).length === 0 ? "تمام" : "اعمال کن"}
            </button>
            <button type="button" onClick={() => setPending(null)} className={`${buttonClass} border border-line bg-surface`}>
              انصراف
            </button>
          </div>
        </div>
      ) : null}

      {hasUndo ? (
        <button type="button" onClick={undo} className={`${buttonClass} mt-3 w-full border border-line bg-surface`}>
          برگرداندن آخرین ورود
        </button>
      ) : null}
      {notice ? (
        <p className="mt-3 text-xs leading-5 text-muted" aria-live="polite">
          {notice}
        </p>
      ) : null}
    </Card>
  );
}
