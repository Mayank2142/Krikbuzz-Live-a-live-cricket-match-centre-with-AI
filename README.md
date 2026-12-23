# Krikbuzz Live

A simulated India–Australia T20 match centre built with React, Node.js, Express, WebSockets and MongoDB. See [the phased architecture and release plan](PLAN.md).

## Local demo

Use Node 22.16+ and npm. The first install downloads a real MongoDB binary for development and tests. Allow space for the download and database.

```sh
npm ci
npm run build
npm run demo
```

Open http://localhost:3000. The demo starts a single-node MongoDB replica set on loopback with WiredTiger files under .data. Reserve port 27177. Use a managed replica set with backups for production. Run npm test for isolated tests. Rebuild after changing the frontend.

## Production

Copy .env.example to .env and supply MONGO_URI including a database name, PORT, and optionally REDIS_URL. Run npm start after building. Use the same replica set and Redis for both instances. Use TLS, restrict database access, proxy /ws upgrades, and enforce per-client connection and request limits at the ingress. Configure Express trusted proxies for the exact network topology before relying on IP rate limits behind a proxy. Never expose .env or the source directory as static files.

See [free Cloudflare Workers AI setup](AI.md) for the recommended provider. Other OpenAI-compatible endpoints can use AI_KEY, AI_MODEL and AI_URL. This sends delivery facts, questions and chat text to the configured provider. Without a key the demo uses templates, intent patterns and a limited abuse filter. A configured moderation outage returns 503. Commentary is immediate then updated asynchronously. Generated prose can still contain errors. Questions select from computed current-innings facts. The model cannot supply numeric answers directly. Innings highlights use stored score, leading batter and run rate with an optional generated headline.

Signup always creates a fan. To grant admin privileges, verify the signup independently, then run this in mongosh against the application database using the intended email.

```js
db.users.updateOne({email:"verified@example.org"},{$set:{role:"admin"}})
```

Sessions use random bearer tokens with hashed server records and seven-day expiry. Browser tokens use local storage. Review XSS controls before production. Sign out revokes the token.

## Client protocol

- GET /api/health and /api/matches are public. The latter returns an array containing demo with score, seq and the currently open prediction window in next.
- GET /api/matches/demo/balls?since=0 streams a JSON object containing balls after the supplied sequence. Connect to /ws?matchId=demo&since=0 and persist the last applied ball sequence. Only ball messages advance the cursor. Apply update by sequence, append chat by ID and refresh standings on leaderboard. The client loads the latest 40 deliveries on first visit and retains 60.
- POST /api/auth/signup with email, password (8+ characters) and name or /api/auth/login with email and password. Send Authorization Bearer tokens on writes. POST /api/auth/logout ends a session.
- POST predictions under /api/matches/demo with innings, over and bucket from 0-5, 6-10 or 11+. Use the server next values. First delivery locks the over, including extras. A duplicate or closed window returns 409. GET leaderboard returns up to 100 fans.
- POST chat with text up to 300 characters. The sliding limit counts five attempts per ten seconds including rejected messages. Abuse returns 422. GET chat returns the latest 50. POST ask with question is public. POST simulate advances one delivery for admins.
- The simulator uses fictional players and simplified scoring. One innings lasts up to 120 legal deliveries. The chase ends on reaching target. Every new pair starts another match with a continuous sequence and innings ID.

## Verification and limits

The integration test launches a fresh MongoDB replica set and Node server, checks authentication, role changes, chat, Q&A fallback, predictions, standings, 50 concurrent sockets, HTTP history and reconnect replay. It measures local time from delivery creation to client receipt. No external provider or Redis is required.

Offline mode retains a cached shell and scorecard after an online visit. Voice input depends on browser speech recognition. Bell notifications require permission and HTTPS or localhost. With VAPID credentials configured, signed-in fans can subscribe to background Web Push. Without them the bell uses page notifications.

Before launch validate the live AI provider, failover, public latency and device permissions. See [deployment and scaling checks](DEPLOY.md). Ball history grows continuously. Size storage and monitor replay costs. Redis events for chat and commentary are transient. Reload history after a broker interruption. The simulator runs in the API process and needs an always-on host.
With the demo running and Edge installed, run node testing/smoke.js for live and offline browser checks at 390 and 1280 pixels. Override BASE_URL and BROWSER_CHANNEL for other environments.



## Project layout

| Directory | Contents |
| --- | --- |
| [frontend](frontend/) | React entry point, CSS, HTML and public PWA assets |
| [backend](backend/) | HTTP API, WebSocket hub, simulator, AI and push notifications |
| [database](database/) | MongoDB connection, indexes, transactions and local replica set launcher |
| [testing](testing/) | Unit and contract tests, live AI checks, browser tests and load probes |

Run npm commands from the repository root. The local database stays in the ignored .data directory. Vite writes the browser build to dist for Express and Docker.

## Requirement checks

Run npm run build first. The commands below distinguish local tests from checks that require accounts or a deployed origin.

| Area | Command | Coverage |
| --- | --- | --- |
| M1–M5 | npm test | Sign-up, login, roles, replay, 50 sockets, legal balls, over boundaries, duplicate picks, points, chat limits and storage |
| M3 | node testing/reconnect.js | Disconnect, compare replay with HTTP history, then verify two live deliveries and the three-second interval |
| M5–M6, G2 | npm run check:ai | Live moderation, question scope, generated commentary for nine outcomes and an innings headline with three computed highlights |
| M3, M6 | npm run check:feed | 50 WebSockets, AI updates, history and mobile rendering |
| M7 | node testing/fan-flow.js | Two isolated browser sessions, keyboard sign-up, predictions, leaderboard, chat and simulated speech input |
| G1 | node testing/scale.js | Two local API instances against a dedicated Redis test service as described in DEPLOY.md |
| Bonus | node testing/smoke.js and node testing/smoke-push.js | Online and offline scorecard plus simulated service worker notification handling |

Set BASE_URL to the public HTTPS origin for reconnect, feed and browser smoke checks. Keep BASE_URL unset for the two-instance local scale check. The fan flow always launches a private temporary database. A real microphone and an actual subscribed device still require manual verification. A sleeping free instance can pause simulation, so a successful local test cannot certify continuous public uptime.
