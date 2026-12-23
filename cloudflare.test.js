import test from "node:test";
import assert from "node:assert/strict";
import { start, play, facts } from "./game.js";
process.env.CF_ACCOUNT_ID = "a".repeat(32);
process.env.CF_API_TOKEN = "fixture-token";
process.env.AI_URL = "https://fixture.invalid";
const { provider, moderate, answer, enrich } = await import("./ai.js");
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
  assert.equal(await answer("Leading batter?", score), facts(score).top);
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
  await assert.rejects(import("./ai.js?incomplete"), /Set both/);
  process.env.CF_API_TOKEN = "fixture-token";
});
