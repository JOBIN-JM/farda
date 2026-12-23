/**
 * How this device reaches the private GitHub repo that holds the one encrypted sync file.
 * Kept in a localStorage key of its own: it is never part of the plan, never synced and never in a backup file.
 * The token only reaches that one repo (Contents: read and write), and the file in it is sealed with the password.
 */
export type GithubConfig = {
  /** "owner/name" */
  repo: string;
  /** A fine-grained token for that repo only. */
  token: string;
  /** Seals and opens the sync file. Cannot be recovered when forgotten. */
  password: string;
};

export const GITHUB_CONFIG_KEY = "farda-github";
/** The one file in the repo. */
export const GITHUB_FILE_PATH = "farda.sync";

/** "owner/name" from what was typed: a link, a trailing ".git" and spaces are tolerated. */
export function cleanRepoName(text: unknown): string | null {
  if (typeof text !== "string") return null;
  const name = text
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/^\/+|\/+$/g, "");
  return /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(name) ? name : null;
}

/** A token has no spaces or line breaks; those come along when it is copied. */
export function cleanToken(text: unknown): string {
  return typeof text === "string" ? text.replace(/\s+/g, "") : "";
}

export function cleanGithubConfig(raw: unknown): GithubConfig | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  const repo = cleanRepoName(value.repo);
  const token = cleanToken(value.token);
  const password = typeof value.password === "string" ? value.password : "";
  if (!repo || token.length < 20 || password.length < 8) return null;
  return { repo, token, password };
}

export function readGithubConfig(): GithubConfig | null {
  try {
    return cleanGithubConfig(JSON.parse(window.localStorage.getItem(GITHUB_CONFIG_KEY) ?? "null"));
  } catch {
    return null;
  }
}

/** False when the browser would not store it. */
export function writeGithubConfig(config: GithubConfig): boolean {
  try {
    window.localStorage.setItem(GITHUB_CONFIG_KEY, JSON.stringify(config));
    return true;
  } catch {
    return false;
  }
}

export function clearGithubConfig(): void {
  try {
    window.localStorage.removeItem(GITHUB_CONFIG_KEY);
  } catch {
    // nothing to clear
  }
}
