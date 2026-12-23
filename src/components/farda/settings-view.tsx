import { GithubSyncSettings } from "./github-sync-settings";
import { ReminderSettings } from "./reminder-settings";
import { SyncSettings } from "./sync-settings";
import { ThemeSettings } from "./theme-settings";

export function SettingsView() {
  return (
    <div className="space-y-4">
      <ReminderSettings />
      <ThemeSettings />
      <GithubSyncSettings />
      <SyncSettings />
    </div>
  );
}
