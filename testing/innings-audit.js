import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = process.env.BASE_URL || "http://localhost:3000";
async function read(path) {
  const res = await fetch(new URL("/api/matches/demo/" + path, base), {
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(res.status, 200);
  return res.json();
}

const { latest } = await read("summary");
assert.ok(latest, "Wait for an innings to finish and its summary to be saved");
const { summary, seq, innings } = latest;
assert.equal(summary.highlights.length, 3);
assert.ok(
  summary.highlights.every((line) => typeof line === "string" && line.trim()),
);
const archive = await read("innings/" + innings);
assert.equal(archive.seq, seq);
assert.deepEqual(archive.summary, summary);
const first = archive.deliveries[0].seq;
const { balls } = await read("balls?since=" + (first - 1) + "&through=" + seq);
assert.equal(balls.length, seq - first + 1);
let legal = 0,
  runs = 0,
  wickets = 0,
  previous;
const sources = {};
for (const [index, b] of balls.entries()) {
  assert.equal(b.seq, first + index);
  assert.equal(b.innings, innings);
  assert.equal(b.legal, !["Wd", "Nb"].includes(b.result));
  if (b.legal) legal++;
  runs += b.runs;
  if (b.wicket) wickets++;
  assert.equal(b.score.runs, runs);
  assert.equal(b.score.wickets, wickets);
  assert.equal(b.score.legalBalls, legal);
  assert.equal(b.score.overs, Math.floor(legal / 6) + "." + (legal % 6));
  assert.equal(
    b.score.runRate,
    legal ? Number(((6 * runs) / legal).toFixed(2)) : 0,
  );
  assert.ok(b.commentary.trim() && !/[\r\n]/.test(b.commentary));
  sources[b.commentarySource] = (sources[b.commentarySource] || 0) + 1;
  if (previous)
    assert.ok(
      b.time - previous <= 3000,
      "Interval exceeded 3 seconds at " + b.seq,
    );
  previous = b.time;
}
assert.ok(balls.at(-1).score.ended);
assert.deepEqual(balls.at(-1).score, archive.score);
console.log({
  innings,
  deliveries: balls.length,
  legal,
  runs,
  wickets,
  sources,
  summary: summary.source,
  highlights: summary.highlights.length,
});
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        const transcript =
          this.lang === "hi-IN" ? "स्कोर क्या है" : "Current run rate?";
        this.onresult({ results: [[{ transcript }]] });
        this.onend();
      }
    };
  });
  await page.goto(base);
  for (const [lang, pattern] of [
    ["en-IN", /Current run rate is/],
    ["hi-IN", /are \d+\/\d+ after/],
  ]) {
    await page.getByLabel("Voice language").selectOption(lang);
    await page.getByRole("button", { name: "Voice question" }).click();
    await page
      .locator("aside [role=status]")
      .filter({ hasText: pattern })
      .waitFor({ timeout: 15000 });
    console.log(lang, "simulated speech to live answer passed");
  }
} finally {
  await browser.close();
}
