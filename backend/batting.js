import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

// Keep the game portable and authorize only its exact inline script.
export async function battingGame(req, res, next) {
  try {
    const html = (await readFile("dist/game/index.html", "utf8")).replace(
      /\r\n?/g,
      "\n",
    );
    const source = html.match(/<script>([\s\S]+?)<\/script>/)[1];
    const hash = createHash("sha256").update(source).digest("base64");
    res
      .set(
        "Content-Security-Policy",
        `default-src 'none'; script-src 'sha256-${hash}' https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'self'`,
      )
      .type("html")
      .send(html);
  } catch (err) {
    next(err);
  }
}
