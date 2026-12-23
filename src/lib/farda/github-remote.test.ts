import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanGithubConfig, cleanRepoName, cleanToken } from "./github-config.ts";
import { RemoteError, githubRemote } from "./github-remote.ts";

type Call = { url: string; method: string; headers: Record<string, string>; body: string | null; cache: unknown };

/** A fake `fetch` that answers from a list and remembers what it was asked. */
function fakeFetch(answers: Array<{ status: number; json?: unknown; text?: string; headers?: Record<string, string> } | "network-error">) {
  const calls: Call[] = [];
  const fn = (async (input: unknown, init: RequestInit = {}) => {
    calls.push({
      url: String(input),
      method: init.method ?? "GET",
      headers: (init.headers ?? {}) as Record<string, string>,
      body: typeof init.body === "string" ? init.body : null,
      cache: init.cache,
    });
    const answer = answers.shift();
    if (!answer || answer === "network-error") throw new TypeError("network");
    return new Response(answer.text ?? JSON.stringify(answer.json ?? {}), { status: answer.status, headers: answer.headers });
  }) as typeof fetch;
  return { fn, calls };
}

const CONFIG = { repo: "me/farda-data", token: "github_pat_" + "x".repeat(30) };
const b64 = (text: string) => Buffer.from(text, "utf8").toString("base64");

test("reads the file: text from base64 (with line breaks), its version, no browser cache, token in the header", async () => {
  const text = "سلام {\"a\":1}";
  const encoded = b64(text).replace(/(.{20})/g, "$1\n");
  const { fn, calls } = fakeFetch([{ status: 200, json: { sha: "abc", content: encoded, encoding: "base64" } }]);
  const file = await githubRemote(CONFIG, fn).get();
  assert.deepEqual(file, { text, sha: "abc" });
  assert.equal(calls[0].url, "https://api.github.com/repos/me/farda-data/contents/farda.sync");
  assert.equal(calls[0].cache, "no-store");
  assert.equal(calls[0].headers.Authorization, `Bearer ${CONFIG.token}`);
});

test("a big file comes without content, so the raw text is asked for", async () => {
  const { fn, calls } = fakeFetch([
    { status: 200, json: { sha: "big", content: "", encoding: "none" } },
    { status: 200, text: "RAW TEXT" },
  ]);
  assert.deepEqual(await githubRemote(CONFIG, fn).get(), { text: "RAW TEXT", sha: "big" });
  assert.equal(calls[1].headers.Accept, "application/vnd.github.raw+json");
});

test("a missing file is null only when the repo itself is reachable", async () => {
  const ok = fakeFetch([{ status: 404 }, { status: 200, json: {} }]);
  assert.equal(await githubRemote(CONFIG, ok.fn).get(), null);
  const noRepo = fakeFetch([{ status: 404 }, { status: 404 }]);
  await assert.rejects(githubRemote(CONFIG, noRepo.fn).get(), (error) => error instanceof RemoteError && error.kind === "repo");
});

test("errors are told apart: bad token, no access, rate limit, no network", async () => {
  const kind = async (answer: Parameters<typeof fakeFetch>[0][number]) => {
    try {
      await githubRemote(CONFIG, fakeFetch([answer]).fn).get();
    } catch (error) {
      return (error as RemoteError).kind;
    }
    return "none";
  };
  assert.equal(await kind({ status: 401 }), "auth");
  assert.equal(await kind({ status: 403 }), "forbidden");
  assert.equal(await kind({ status: 403, headers: { "x-ratelimit-remaining": "0" } }), "rate");
  assert.equal(await kind({ status: 429 }), "rate");
  assert.equal(await kind("network-error"), "network");
});

test("writes with the version being replaced; a stale one is a conflict, not an error", async () => {
  const good = fakeFetch([{ status: 200, json: { content: { sha: "new" } } }]);
  const result = await githubRemote(CONFIG, good.fn).put("hello", "old");
  assert.deepEqual(result, { ok: true, sha: "new" });
  assert.equal(good.calls[0].method, "PUT");
  const body = JSON.parse(good.calls[0].body!);
  assert.equal(body.sha, "old");
  assert.equal(Buffer.from(body.content, "base64").toString("utf8"), "hello");

  const created = fakeFetch([{ status: 201, json: { content: { sha: "n1" } } }]);
  await githubRemote(CONFIG, created.fn).put("x", null);
  assert.equal("sha" in JSON.parse(created.calls[0].body!), false);

  for (const status of [409, 422]) {
    assert.deepEqual(await githubRemote(CONFIG, fakeFetch([{ status }]).fn).put("x", "old"), { ok: false, reason: "conflict" });
  }
});

test("typed settings are cleaned: a link or .git in the repo, spaces and line breaks in the token", () => {
  assert.equal(cleanRepoName(" https://github.com/JOBIN-JM/farda-data.git "), "JOBIN-JM/farda-data");
  assert.equal(cleanRepoName("JOBIN-JM/farda-data"), "JOBIN-JM/farda-data");
  assert.equal(cleanRepoName("farda-data"), null);
  assert.equal(cleanRepoName("a/b/c"), null);
  assert.equal(cleanToken("  github_pat_ab\n cd  "), "github_pat_abcd");
  assert.equal(cleanGithubConfig({ repo: "a/b", token: "short", password: "12345678" }), null);
  assert.equal(cleanGithubConfig({ repo: "a/b", token: "t".repeat(30), password: "short" }), null);
  assert.deepEqual(cleanGithubConfig({ repo: "a/b", token: "t".repeat(30), password: "12345678" }), { repo: "a/b", token: "t".repeat(30), password: "12345678" });
});
