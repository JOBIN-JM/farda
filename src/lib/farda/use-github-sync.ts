import { useEffect } from "react";
import { create } from "zustand";
import { readGithubConfig } from "./github-config";
import { RemoteError, githubRemote } from "./github-remote";
import { runSync, type FirstMode } from "./github-sync";
import { usePlan } from "./store";
import { pickSyncData } from "./sync-data";
import { applyConflictResolutions, fingerprintOf } from "./sync-merge";
import { readSyncMeta, writeSyncMeta } from "./sync-meta";

/**
 * Keeps this device and the shared encrypted file in the private GitHub repo equal. The merge itself is in
 * github-sync.ts (tested without a network); this file only reads and writes the device and picks the moments.
 */

export type SyncPhase = "off" | "idle" | "syncing" | "ok" | "error" | "choice" | "conflict";

type Status = {
  phase: SyncPhase;
  message: string | null;
  /** When the last round finished (ms). */
  at: number | null;
};

export const useGithubStatus = create<Status>(() => ({ phase: "off", message: null, at: null }));

const set = (patch: Partial<Status>) => useGithubStatus.setState(patch);

const FAILED_MESSAGE = {
  password: "رمز با رمز فایل روی گیت‌هاب نمی‌خواند. همان رمزی را بزن که با آن ساخته شده.",
  damaged: "فایل روی گیت‌هاب ناقص یا خراب است.",
  format: "فایل روی گیت‌هاب فایل فردا نیست.",
  limits: "فایل روی گیت‌هاب بیش از حد بزرگ است.",
  conflict: "چند دستگاه همزمان نوشتند. کمی بعد دوباره امتحان می‌شود.",
} as const;

const REMOTE_MESSAGE = {
  auth: "توکن گیت‌هاب قبول نشد (اشتباه، ناقص یا منقضی).",
  repo: "مخزن پیدا نشد یا توکن به آن دسترسی ندارد. نام مخزن و دسترسی Contents را بررسی کن.",
  forbidden: "گیت‌هاب اجازه نداد. توکن باید روی این مخزن «Contents: Read and write» داشته باشد.",
  rate: "گیت‌هاب موقتاً درخواست‌ها را محدود کرده. کمی بعد دوباره امتحان می‌شود.",
  network: "به اینترنت یا گیت‌هاب وصل نشد.",
  other: "گیت‌هاب جواب نامنتظره داد.",
} as const;

export function describeError(error: unknown): string {
  return error instanceof RemoteError ? REMOTE_MESSAGE[error.kind] : "همگام‌سازی شکست خورد.";
}

/** True when this device holds something the last shared version does not. */
export function hasUnsyncedChanges(): boolean {
  const meta = readSyncMeta();
  if (meta.pendingSync) return false;
  if (meta.base === null) return true;
  return fingerprintOf(meta.base) !== fingerprintOf(pickSyncData(usePlan.getState()));
}

export function chooseConflictSide(key: string, side: "local" | "remote"): void {
  const meta = readSyncMeta();
  if (!meta.pendingSync) return;
  writeSyncMeta({
    ...meta,
    pendingSync: {
      ...meta.pendingSync,
      choices: { ...meta.pendingSync.choices, [key]: side },
    },
  });
}

let running = false;
let again = false;

/** One round now. Safe to call from anywhere and often: a second call while one runs just asks for another round after it. */
export async function syncNow(options: { firstMode?: FirstMode; force?: boolean } = {}): Promise<void> {
  const config = readGithubConfig();
  if (!config) {
    set({ phase: "off", message: null });
    return;
  }
  const initialMeta = readSyncMeta();
  if (initialMeta.pendingSync && !options.force) {
    set({
      phase: "conflict",
      message: `${initialMeta.pendingSync.conflicts.length.toLocaleString("fa-IR")} مورد تعارض نیازمند تصمیم‌گیری است.`,
    });
    return;
  }
  if (running) {
    again = true;
    return;
  }
  running = true;
  set({ phase: "syncing", message: null });
  try {
    const remote = githubRemote(config);
    for (let round = 0; round < 2; round += 1) {
      const started = pickSyncData(usePlan.getState());
      const startedPrint = fingerprintOf(started);
      const run = await runSync({
        local: started,
        meta: readSyncMeta(),
        remote,
        password: config.password,
        now: Date.now(),
        firstMode: options.firstMode,
      });
      if (run.status === "needs-choice") {
        set({ phase: "choice", message: "روی گیت‌هاب از قبل فایلی هست و این دستگاه هنوز با آن همگام نشده." });
        return;
      }
      if (run.status === "conflicts") {
        const fresh = readSyncMeta();
        const prevChoices = fresh.pendingSync?.choices ?? {};
        const keptChoices: Record<string, "local" | "remote"> = {};
        for (const c of run.conflicts) {
          if (prevChoices[c.key]) keptChoices[c.key] = prevChoices[c.key];
        }
        writeSyncMeta({
          ...fresh,
          pendingSync: {
            base: run.base,
            merged: run.merged,
            tombstones: run.tombstones,
            remoteData: run.remoteData,
            remoteTombstones: run.remoteTombstones,
            remoteSavedAt: run.remoteSavedAt,
            remoteModifiedAt: run.remoteModifiedAt,
            localFingerprint: startedPrint,
            conflicts: run.conflicts,
            choices: keptChoices,
          },
        });
        set({
          phase: "conflict",
          message: `${run.conflicts.length.toLocaleString("fa-IR")} مورد تعارض نیازمند تصمیم‌گیری است.`,
        });
        return;
      }
      if (run.status === "failed") {
        set({ phase: "error", message: FAILED_MESSAGE[run.reason], at: Date.now() });
        return;
      }
      // The person changed something while we were talking to GitHub: do not overwrite it. Take another round.
      if (fingerprintOf(pickSyncData(usePlan.getState())) !== startedPrint) continue;

      if (run.changedLocal) {
        // The data as it was is kept, so "undo last import" also covers a cloud update.
        writeSyncMeta({ ...readSyncMeta(), undo: started });
        usePlan.getState().applySyncData(run.data);
      }
      // What this device holds now (cleaned as it was loaded) is the version both sides share.
      const after = pickSyncData(usePlan.getState());
      const fresh = readSyncMeta();
      const now = Date.now();
      writeSyncMeta({
        ...fresh,
        base: structuredClone(after),
        tombstones: run.tombstones,
        pendingSync: null,
        lastSyncAt: now,
        modifiedAt: Math.max(fresh.modifiedAt, run.modifiedAt),
      });
      set({
        phase: "ok",
        at: now,
        message: run.changedLocal ? "تغییرهای دستگاه دیگر گرفته شد." : run.pushed ? "تغییرهای این دستگاه فرستاده شد." : "همه چیز یکی است.",
      });
      return;
    }
    set({ phase: "idle", message: "در حال تغییر بود؛ کمی بعد دوباره همگام می‌شود." });
    again = true;
  } catch (error) {
    set({ phase: "error", message: describeError(error), at: Date.now() });
  } finally {
    running = false;
    if (again) {
      again = false;
      setTimeout(() => void syncNow(), 3000);
    }
  }
}

export async function applyResolvedConflicts(): Promise<void> {
  const meta = readSyncMeta();
  const pending = meta.pendingSync;
  if (!pending) return;
  if (!pending.conflicts.every((c) => pending.choices[c.key])) return;

  const currentLocal = pickSyncData(usePlan.getState());
  if (fingerprintOf(currentLocal) !== pending.localFingerprint) {
    // Local data changed while resolving conflicts: re-evaluate against latest GitHub without losing local edits.
    await syncNow({ force: true });
    return;
  }

  const now = Date.now();
  const resolved = applyConflictResolutions({
    data: pending.merged,
    tombstones: pending.tombstones,
    conflicts: pending.conflicts,
    choices: pending.choices,
    now,
  });

  writeSyncMeta({
    ...meta,
    undo: currentLocal,
    base: structuredClone(pending.remoteData),
    tombstones: resolved.tombstones,
    pendingSync: null,
    modifiedAt: now,
  });
  usePlan.getState().applySyncData(resolved.data);
  await syncNow({ force: true });
}

const CHANGE_DELAY_MS = 15_000;
const RETURN_GAP_MS = 30_000;
const PERIODIC_MS = 5 * 60_000;

/** Sync when the app opens and comes back to the front, a little after each change, and every few minutes. */
export function useGithubAutoSync(ready: boolean): void {
  useEffect(() => {
    if (!ready) return;
    let lastRun = 0;
    const run = () => {
      if (!readGithubConfig()) return;
      lastRun = Date.now();
      void syncNow();
    };
    run();

    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastRun > RETURN_GAP_MS) run();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", run);

    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = usePlan.subscribe(() => {
      if (!readGithubConfig()) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (hasUnsyncedChanges()) run();
      }, CHANGE_DELAY_MS);
    });
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") run();
    }, PERIODIC_MS);

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", run);
      unsubscribe();
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, [ready]);
}
