import test from "node:test";
import assert from "node:assert/strict";
import { start, play, facts } from "../backend/game.js";
process.env.CF_ACCOUNT_ID = "a".repeat(32);
process.env.CF_API_TOKEN = "fixture-token";
process.env.AI_URL = "https://fixture.invalid";
const { provider, moderate, answer, enrich } = await import("../backend/ai.js");
test("Cloudflare credentials stay on the account endpoint and answers use current data", async (t) => {
  assert.equal(provider, "Cloudflare Workers AI");
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    requests.push({ url, opts });
    const content = requests.length === 1 ? "SAFE" : "top";
    return Response.json({ choices: [{ message: { content } }] });
  });
  assert.equal(await moderate("Wonderful cricket!"), true);
  const score = play(start(), 1, 4).score;
  assert.equal(
    await answer("Which batter leads the scoring charts right now?", score),
    facts(score).top,
  );
  assert.equal(requests.length, 2);
  for (const { url, opts } of requests) {
    assert.equal(
      url,
      "https://api.cloudflare.com/client/v4/accounts/" +
        "a".repeat(32) +
        "/ai/v1/chat/completions",
    );
    assert.equal(opts.headers.Authorization, "Bearer fixture-token");
    assert.equal(opts.redirect, "error");
    assert.equal(
      JSON.parse(opts.body).model,
      "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    );
  }
});
test("incomplete credentials never fall through to another provider", async () => {
  delete process.env.CF_API_TOKEN;
  await assert.rejects(import("../backend/ai.js?incomplete"), /Set both/);
  process.env.CF_API_TOKEN = "fixture-token";
});
test("identical balls coalesce, but answers refresh from current scores", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    const input = JSON.parse(JSON.parse(opts.body).messages[1].content);
    calls.push(input);
    const content = input.question ? "score" : "Four for Rohan!";
    return Response.json({ choices: [{ message: { content } }] });
  });
  const b = play(start(), 1, 4);
  const updates = [];
  await Promise.all(
    [b, { ...b, seq: 2 }].map((x) => enrich(x, (y) => updates.push(y))),
  );
  assert.equal(calls.length, 1);
  assert.equal(updates.length, 2);
  const later = play(b.score, 2, 4).score;
  for (const score of [b.score, later])
    assert.equal(
      await answer("How is the batting side doing on the scoreboard?", score),
      facts(score).score,
    );
  assert.equal(calls.length, 2);
});
test("daily question cap preserves moderation capacity", async (t) => {
  const fresh = await import("../backend/ai.js?budget");
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return Response.json({
      choices: [{ message: { content: calls === 151 ? "SAFE" : "unknown" } }],
    });
  });
  for (let i = 0; i < 160; i++) await fresh.answer("Question " + i, start());
  assert.equal(calls, 150);
  assert.equal(await fresh.moderate("Well played"), true);
});
test("quota response stops repeated calls and keeps match facts available", async (t) => {
  const fresh = await import("../backend/ai.js?cooldown");
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return new Response(null, {
      status: 429,
      headers: { "retry-after": "90" },
    });
  });
  assert.equal(await fresh.moderate("Hello"), null);
  assert.equal(await fresh.answer("Score?", start()), facts(start()).score);
  assert.equal(calls, 1);
});
test("cached headlines never replace the three innings facts", async (t) => {
  const fresh = await import("../backend/ai.js?highlights");
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ choices: [{ message: { content: "Innings complete!" } }] }),
  );
  const b = play(start(), 1, 4);
  const updates = [];
  await fresh.enrich({ ...b, score: { ...b.score, ended: true } }, (patch) =>
    updates.push(patch),
  );
  const f = facts(b.score);
  assert.deepEqual(updates.at(-1).summary.highlights, [f.score, f.top, f.rate]);
});
