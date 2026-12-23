import * as webpush from "web-push";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
if (existsSync(".env") && /^\s*VAPID_/m.test(readFileSync(".env", "utf8")))
  throw Error("VAPID settings already present. Keep existing keys.");
const { publicKey, privateKey } = await webpush.generateVAPIDKeys();
appendFileSync(
  ".env",
  "\nVAPID_PUBLIC_KEY=" +
    publicKey +
    "\nVAPID_PRIVATE_KEY=" +
    privateKey +
    "\nVAPID_SUBJECT=https://github.com/Mayank2142/Krikbuzz-Live-a-live-cricket-match-centre-with-AI\n",
  { mode: 0o600 },
);
console.log("Saved push credentials in ignored .env");

