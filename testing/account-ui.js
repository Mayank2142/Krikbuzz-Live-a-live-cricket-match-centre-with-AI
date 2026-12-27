import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const p = await browser.newPage({
    viewport: { width: 320, height: 780 },
    colorScheme: "dark",
    reducedMotion: "reduce",
  });
  await p.goto(process.env.BASE_URL || "http://localhost:3000");
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await click("Fan chat");
  const send = p.getByRole("button", { name: "Send message" });
  assert.ok(
    await send.evaluate(
      (e) =>
        e.scrollWidth <= e.clientWidth &&
        getComputedStyle(e).whiteSpace === "nowrap",
    ),
  );
  const settings = p.locator(".settings summary");
  assert.equal(
    await settings.evaluate((e) => getComputedStyle(e).listStyleType),
    "none",
  );
  await settings.click();
  await p.getByLabel("Appearance").waitFor();
  await settings.click();
  await click("Sign in");
  await click("Forgot password?");
  await p.getByRole("button", { name: "Send reset link" }).waitFor();
  await click("Back to sign in");
  await click("Create a fan account");
  await p.getByLabel("Display name").fill("Mayank");
  for (const input of await p.locator("dialog input").all())
    assert.equal(
      await input.evaluate((e) => getComputedStyle(e).color),
      "rgb(0, 0, 0)",
    );
  await click("Show");
  assert.equal(await p.locator("[name=password]").getAttribute("type"), "text");
  await click("Hide");
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 320);
  console.log(
    "Mobile chat, disclosures, reset navigation, black text and password visibility passed",
  );
} finally {
  await browser.close();
}
