import { Capacitor, registerPlugin } from "@capacitor/core";
import type { InboxRow } from "./sms-inbox.ts";

/** The phone's SMS inbox, available only inside the Android app (see android/.../SmsInboxPlugin.java). */
type SmsInboxPlugin = {
  readRecent(options: { limit: number }): Promise<{ messages: InboxRow[] }>;
};

const SmsInbox = registerPlugin<SmsInboxPlugin>("SmsInbox");

export function smsInboxAvailable(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export type InboxResult = { ok: true; rows: InboxRow[] } | { ok: false; reason: "denied" | "failed" };

/** The newest `limit` messages of the inbox. Asks for the permission the first time. */
export async function readInboxRows(limit = 60): Promise<InboxResult> {
  try {
    const result = await SmsInbox.readRecent({ limit });
    return { ok: true, rows: Array.isArray(result.messages) ? result.messages : [] };
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    return { ok: false, reason: /denied/i.test(text) ? "denied" : "failed" };
  }
}
