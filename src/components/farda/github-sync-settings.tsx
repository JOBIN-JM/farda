import { useEffect, useState } from "react";
import { MIN_PASSWORD_LENGTH } from "@/lib/farda/backup-crypto";
import { formatNumber } from "@/lib/farda/format";
import {
  cleanGithubConfig,
  cleanRepoName,
  cleanToken,
  clearGithubConfig,
  readGithubConfig,
  writeGithubConfig,
  type GithubConfig,
} from "@/lib/farda/github-config";
import { githubRemote } from "@/lib/farda/github-remote";
import { describeConflictKind } from "@/lib/farda/sync-conflict";
import { readSyncMeta, writeSyncMeta, type PendingSync } from "@/lib/farda/sync-meta";
import {
  applyResolvedConflicts,
  chooseConflictSide,
  describeError,
  syncNow,
  useGithubStatus,
} from "@/lib/farda/use-github-sync";
import { Card, Skeleton } from "./ui";
import { buttonClass, inputClass, passwordProps } from "./sync-form";

const timeText = (ms: number) =>
  new Date(ms).toLocaleString("fa-IR", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

/**
 * Connect this device to a private GitHub repo that holds one sealed file, and keep it in step with the other devices.
 * The token only reaches that repo; the password seals the file on this device before it is sent.
 */
export function GithubSyncSettings() {
  const [config, setConfig] = useState<GithubConfig | null>(null);
  const [ready, setReady] = useState(false);
  const [repo, setRepo] = useState("");
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [pendingSync, setPendingSync] = useState<PendingSync | null>(null);
  const status = useGithubStatus();

  // Read after mount so the server and the first client render match.
  useEffect(() => {
    setConfig(readGithubConfig());
    const meta = readSyncMeta();
    setLastSyncAt(meta.lastSyncAt);
    setPendingSync(meta.pendingSync);
    setReady(true);
  }, []);
  useEffect(() => {
    const meta = readSyncMeta();
    if (status.phase === "ok") setLastSyncAt(meta.lastSyncAt);
    setPendingSync(meta.pendingSync);
  }, [status.phase, status.at]);

  async function connect() {
    setError(null);
    const cleaned = cleanGithubConfig({ repo, token, password });
    if (!cleaned) {
      setError(
        cleanRepoName(repo) === null
          ? "نام مخزن را به شکل «نام‌کاربری/farda-data» بنویس."
          : cleanToken(token).length < 20
            ? "توکن کامل نیست."
            : `رمز حداقل ${formatNumber(MIN_PASSWORD_LENGTH)} نویسه باشد.`,
      );
      return;
    }
    setBusy(true);
    try {
      await githubRemote(cleaned).check();
    } catch (failure) {
      setError(describeError(failure));
      setBusy(false);
      return;
    }
    if (!writeGithubConfig(cleaned)) {
      setError("مرورگر اجازهٔ ذخیره نداد.");
      setBusy(false);
      return;
    }
    setConfig(cleaned);
    setToken("");
    setPassword("");
    await syncNow();
    setBusy(false);
  }

  async function choose(firstMode: "replace" | "merge") {
    setBusy(true);
    await syncNow({ firstMode });
    setBusy(false);
  }

  function pickConflict(key: string, side: "local" | "remote") {
    chooseConflictSide(key, side);
    setPendingSync(readSyncMeta().pendingSync);
  }

  async function applyConflicts() {
    setBusy(true);
    await applyResolvedConflicts();
    setPendingSync(readSyncMeta().pendingSync);
    setBusy(false);
  }

  function disconnect() {
    clearGithubConfig();
    const meta = readSyncMeta();
    if (meta.pendingSync) writeSyncMeta({ ...meta, pendingSync: null });
    setPendingSync(null);
    setConfig(null);
    setConfirmOff(false);
    useGithubStatus.setState({ phase: "off", message: null });
  }

  if (!ready) return <Skeleton className="h-40" />;

  return (
    <Card>
      <h2 className="text-base font-bold">همگام‌سازی خودکار با گیت‌هاب</h2>
      <p className="mt-1 text-xs leading-5 text-muted">
        یک فایل رمزشده در یک مخزن <span className="font-bold">خصوصی</span> نگه داشته می‌شود. داده
        پیش از فرستادن روی همین دستگاه با رمز تو رمز می‌شود، پس خود گیت‌هاب هم آن را نمی‌خواند. بعد
        از هر تغییر، هنگام باز کردن اپ و هر چند دقیقه همگام می‌شود.
      </p>

      {config === null ? (
        <div className="mt-3 flex flex-col gap-2">
          <label htmlFor="gh-repo" className="text-xs text-muted">
            مخزن خصوصی (مثلاً نام‌کاربری/farda-data)
          </label>
          <input
            id="gh-repo"
            dir="ltr"
            className={inputClass}
            value={repo}
            onChange={(e) => setRepo(e.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
          <label htmlFor="gh-token" className="text-xs text-muted">
            توکن دقیق (Fine-grained) فقط برای همین مخزن
          </label>
          <input
            id="gh-token"
            dir="ltr"
            {...passwordProps(show)}
            className={inputClass}
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
          <label htmlFor="gh-pass" className="text-xs text-muted">
            رمز فایل (در همهٔ دستگاه‌ها یکی باشد، حداقل {formatNumber(MIN_PASSWORD_LENGTH)} نویسه)
          </label>
          <input
            id="gh-pass"
            dir="ltr"
            {...passwordProps(show)}
            className={inputClass}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={show}
              onChange={(e) => setShow(e.target.checked)}
              className="size-4"
            />
            نشان دادن توکن و رمز
          </label>
          <p className="text-xs leading-5 text-muted">
            <span className="font-bold">رمز قابل بازیابی نیست.</span> توکن و رمز فقط روی همین دستگاه
            می‌مانند و جزو پشتیبان یا همگام‌سازی نیستند. اگر گوشی گم شد، توکن را در گیت‌هاب باطل کن.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void connect()}
            className={`${buttonClass} bg-primary text-on-primary`}
          >
            {busy ? "در حال اتصال…" : "اتصال و همگام‌سازی"}
          </button>
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-2">
          <p className="text-sm" dir="ltr">
            {config.repo}
          </p>
          <p
            className={`text-xs leading-5 ${status.phase === "error" ? "text-danger" : "text-muted"}`}
            aria-live="polite"
          >
            {status.phase === "syncing"
              ? "در حال همگام‌سازی…"
              : status.phase === "error"
                ? status.message
                : pendingSync
                  ? (() => {
                      const remaining = pendingSync.conflicts.filter(
                        (c) => !pendingSync.choices[c.key],
                      ).length;
                      return remaining > 0
                        ? `تعارض همگام‌سازی: ${formatNumber(remaining)} مورد نیازمند تصمیم‌گیری`
                        : "همهٔ تعارض‌ها انتخاب شده‌اند؛ برای تکمیل همگام‌سازی «اعمال تصمیم‌ها و همگام‌سازی» را بزن.";
                    })()
                  : status.phase === "conflict"
                    ? status.message
                    : status.phase === "choice"
                      ? status.message
                      : [
                          status.message,
                          lastSyncAt ? `آخرین همگام‌سازی: ${timeText(lastSyncAt)}` : "هنوز همگام نشده.",
                        ]
                          .filter(Boolean)
                          .join(" ")}
          </p>

          {pendingSync ? (
            <div className="flex flex-col gap-3 rounded-xl border border-line bg-bg p-3">
              {(() => {
                const totalCount = pendingSync.conflicts.length;
                const resolvedCount = pendingSync.conflicts.filter((c) => pendingSync.choices[c.key]).length;
                const remainingCount = totalCount - resolvedCount;
                const allResolved = remainingCount === 0;
                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-bold">
                        {allResolved
                          ? "همهٔ تعارض‌ها انتخاب شدند"
                          : `${formatNumber(remainingCount)} از ${formatNumber(totalCount)} مورد نیازمند تصمیم‌گیری`}
                      </p>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                          allResolved ? "bg-primary-soft text-primary" : "bg-surface text-muted"
                        }`}
                      >
                        {formatNumber(resolvedCount)} / {formatNumber(totalCount)} حل‌شده
                      </span>
                    </div>
                    <p className="text-xs leading-5 text-muted">
                      تا پیش از انتخاب تکلیف هر مورد، هیچ داده‌ای بازنویسی نمی‌شود.
                    </p>
                    <ul className="flex flex-col gap-2.5">
                      {pendingSync.conflicts.map((conflict) => {
                        const chosen = pendingSync.choices[conflict.key];
                        return (
                          <li
                            key={conflict.key}
                            className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-xs text-muted">{conflict.sectionLabel}</p>
                                <p className="break-words text-sm font-bold">{conflict.itemLabel}</p>
                                <p className="mt-0.5 text-xs text-muted">
                                  {describeConflictKind(conflict.kind)}
                                </p>
                              </div>
                              <span
                                className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
                                  chosen
                                    ? "bg-primary-soft text-primary"
                                    : "bg-bg text-muted"
                                }`}
                              >
                                {chosen
                                  ? chosen === "local"
                                    ? "حل‌شده: این دستگاه"
                                    : "حل‌شده: گیت‌هاب"
                                  : "حل‌نشده"}
                              </span>
                            </div>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <button
                                type="button"
                                aria-pressed={chosen === "local"}
                                onClick={() => pickConflict(conflict.key, "local")}
                                className={`flex min-h-14 flex-col items-start justify-center gap-1 rounded-xl border px-3 py-2 text-start transition-colors ${
                                  chosen === "local"
                                    ? "border-primary bg-primary-soft"
                                    : "border-line bg-bg"
                                }`}
                              >
                                <span className="text-xs font-bold text-primary">
                                  حفظ نسخه این دستگاه
                                </span>
                                <span className="break-words text-xs leading-5 text-ink">
                                  {conflict.localSummary}
                                </span>
                              </button>
                              <button
                                type="button"
                                aria-pressed={chosen === "remote"}
                                onClick={() => pickConflict(conflict.key, "remote")}
                                className={`flex min-h-14 flex-col items-start justify-center gap-1 rounded-xl border px-3 py-2 text-start transition-colors ${
                                  chosen === "remote"
                                    ? "border-primary bg-primary-soft"
                                    : "border-line bg-bg"
                                }`}
                              >
                                <span className="text-xs font-bold text-primary">
                                  پذیرفتن نسخه گیت‌هاب
                                </span>
                                <span className="break-words text-xs leading-5 text-ink">
                                  {conflict.remoteSummary}
                                </span>
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <button
                        type="button"
                        disabled={!allResolved || busy || status.phase === "syncing"}
                        onClick={() => void applyConflicts()}
                        className={`${buttonClass} flex-1 bg-primary text-on-primary disabled:opacity-40`}
                      >
                        {busy || status.phase === "syncing"
                          ? "در حال اعمال…"
                          : "اعمال تصمیم‌ها و همگام‌سازی"}
                      </button>
                      <button
                        type="button"
                        disabled={busy || status.phase === "syncing"}
                        onClick={() => void syncNow({ force: true })}
                        className={`${buttonClass} border border-line bg-surface`}
                      >
                        بررسی دوباره
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          ) : status.phase === "choice" ? (
            <div className="flex flex-col gap-2 rounded-xl bg-bg p-3">
              <p className="text-xs leading-5 text-muted">
                <span className="font-bold">مثل ابر شود:</span> این دستگاه دقیقاً مثل فایل روی
                گیت‌هاب می‌شود (برای دستگاه تازه این را بزن).
                <br />
                <span className="font-bold">ادغام:</span> داده‌های هر دو یکی می‌شوند، و مقدار
                پیش‌فرض این دستگاه ممکن است روی فایل بنشیند.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void choose("replace")}
                  className={`${buttonClass} flex-1 bg-primary text-on-primary`}
                >
                  مثل ابر شود
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void choose("merge")}
                  className={`${buttonClass} flex-1 border border-line bg-surface`}
                >
                  ادغام
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={status.phase === "syncing"}
              onClick={() => void syncNow()}
              className={`${buttonClass} border border-line bg-surface`}
            >
              همگام‌سازی الان
            </button>
          )}

          {confirmOff ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={disconnect}
                className={`${buttonClass} flex-1 bg-danger text-on-primary`}
              >
                قطع کن
              </button>
              <button
                type="button"
                onClick={() => setConfirmOff(false)}
                className={`${buttonClass} flex-1 border border-line bg-surface`}
              >
                انصراف
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmOff(true)}
              className={`${buttonClass} text-danger`}
            >
              قطع اتصال این دستگاه
            </button>
          )}
          {confirmOff ? (
            <p className="text-xs leading-5 text-muted">
              توکن و رمز از این دستگاه پاک می‌شوند. داده‌های اینجا و فایل روی گیت‌هاب سر جایشان
              می‌مانند.
            </p>
          ) : null}
        </div>
      )}

      {error ? (
        <p className="mt-2 text-xs leading-5 text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </Card>
  );
}
