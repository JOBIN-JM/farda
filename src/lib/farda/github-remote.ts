import { fromBase64, toBase64 } from "./backup-crypto.ts";
import { GITHUB_FILE_PATH } from "./github-config.ts";

/** One shared file somewhere. The sync logic only needs these two moves, so it can be tested without a network. */
export type RemoteFile = { text: string; sha: string };
export type PutResult = { ok: true; sha: string } | { ok: false; reason: "conflict" };
export type Remote = {
  /** The file, or null when it does not exist yet. */
  get(): Promise<RemoteFile | null>;
  /** Write the file. `sha` is the version being replaced (null for a new file); a stale one is a conflict. */
  put(text: string, sha: string | null): Promise<PutResult>;
};

export type RemoteErrorKind = "auth" | "repo" | "forbidden" | "rate" | "network" | "other";

export class RemoteError extends Error {
  kind: RemoteErrorKind;
  status: number;
  constructor(kind: RemoteErrorKind, status = 0) {
    super(`${kind}${status ? ` (${status})` : ""}`);
    this.kind = kind;
    this.status = status;
  }
}

const API = "https://api.github.com";

const utf8ToBase64 = (text: string) => toBase64(new TextEncoder().encode(text));
const base64ToUtf8 = (text: string) => new TextDecoder().decode(fromBase64(text.replace(/\s+/g, "")));

function errorFor(response: Response): RemoteError {
  const status = response.status;
  if (status === 401) return new RemoteError("auth", status);
  if (status === 404) return new RemoteError("repo", status);
  if (status === 429 || (status === 403 && response.headers.get("x-ratelimit-remaining") === "0")) {
    return new RemoteError("rate", status);
  }
  if (status === 403) return new RemoteError("forbidden", status);
  return new RemoteError("other", status);
}

type Config = { repo: string; token: string; path?: string };

export function githubRemote(config: Config, fetchFn: typeof fetch = (...args) => fetch(...args)): Remote & {
  /** Is the repo reachable with this token? Throws a RemoteError when not. */
  check(): Promise<void>;
} {
  const path = config.path ?? GITHUB_FILE_PATH;
  const repoUrl = `${API}/repos/${config.repo}`;
  const fileUrl = `${repoUrl}/contents/${encodeURI(path)}`;

  async function request(url: string, init: RequestInit = {}, accept = "application/vnd.github+json"): Promise<Response> {
    try {
      return await fetchFn(url, {
        ...init,
        // Never answer from the browser's cache: a stale copy would hide what the other device wrote.
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${config.token}`,
          Accept: accept,
          "X-GitHub-Api-Version": "2022-11-28",
          ...(init.body ? { "Content-Type": "application/json" } : {}),
        },
      });
    } catch {
      throw new RemoteError("network");
    }
  }

  async function check(): Promise<void> {
    const response = await request(repoUrl);
    if (!response.ok) throw errorFor(response);
  }

  async function get(): Promise<RemoteFile | null> {
    const response = await request(fileUrl);
    if (response.status === 404) {
      // 404 means "no such file" or "no such repo (for this token)". Only the first is fine.
      await check();
      return null;
    }
    if (!response.ok) throw errorFor(response);
    const body = (await response.json()) as { sha?: unknown; content?: unknown; encoding?: unknown };
    if (typeof body.sha !== "string") throw new RemoteError("other", response.status);
    if (body.encoding === "base64" && typeof body.content === "string" && body.content.length > 0) {
      return { text: base64ToUtf8(body.content), sha: body.sha };
    }
    // Files over 1 MB come without their content: ask for the raw text.
    const raw = await request(fileUrl, {}, "application/vnd.github.raw+json");
    if (!raw.ok) throw errorFor(raw);
    return { text: await raw.text(), sha: body.sha };
  }

  async function put(text: string, sha: string | null): Promise<PutResult> {
    const response = await request(fileUrl, {
      method: "PUT",
      body: JSON.stringify({
        message: "farda sync",
        content: utf8ToBase64(text),
        ...(sha ? { sha } : {}),
      }),
    });
    // 409: the file changed since `sha`. 422: a file exists but no (or a stale) sha was given. Both mean "look again".
    if (response.status === 409 || response.status === 422) return { ok: false, reason: "conflict" };
    if (!response.ok) throw errorFor(response);
    const body = (await response.json()) as { content?: { sha?: unknown } };
    const next = body.content?.sha;
    if (typeof next !== "string") throw new RemoteError("other", response.status);
    return { ok: true, sha: next };
  }

  return { get, put, check };
}
