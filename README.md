# Krikbuzz Live

[Watch the live demo](https://krikbuzz-live-t0rm.onrender.com) · [Public test results](DEPLOY.md#public-deployment-and-evaluation)

The free service may need time to wake after inactivity.

A simulated India–Australia T20 match centre built with React, Node.js, Express, WebSockets and MongoDB. See [the phased architecture and release plan](PLAN.md).

[Engineering guide and API reference](docs/ENGINEERING.md) · [Postman collection](docs/Krikbuzz.postman_collection.json) · [Mobile insights](docs/insights.png)

![Krikbuzz scorecard](docs/scorecard.png)

## Local demo

Use Node 22.18+ and npm. The first install downloads a real MongoDB binary for development and tests. Allow space for the download and database.

```sh
npm ci
npm run build
npm run demo
```

Open http://localhost:3000. The demo starts a single-node MongoDB replica set on loopback with WiredTiger files under .data. Reserve port 27177. Use a managed replica set with backups for production. Run npm test for isolated tests. Rebuild after changing the frontend.

## Explore a match

- In [Insights](docs/insights.png), drag the stadium or use the rotation and elevation controls. Filter by batter or outcome, then switch to the pitch map. Runs and wickets come from stored deliveries. Shot directions and bounce locations are simulated from the delivery sequence so replay shows the same paths.
- In [Squads](docs/squads.png), switch between India and Australia. Compare demo career totals with the last five completed team innings. Role badges reflect the simulator lineup. These are not international career records.
- The score works independently of 3D. Data Saver or missing WebGL 2 selects a simpler display. Enable reduced motion in system settings to limit animation.

- Use **Live feed** to filter the latest 60 deliveries for wickets or boundaries. The header shows the pair at the crease, the most recent bowler, free hits, the chase equation and the result.
- Open **Scorecard** for batting, boundary counts, strike rates, extras and bowling figures. Use the innings selector to revisit up to 12 completed innings. Older records without a bowler show a gap in coverage.
- Open **Insights** and select an over to inspect its deliveries, then use **Follow live** to follow the newest over. During a chase, the chart plots both teams against legal balls. Its margin uses the last over completed by both teams. Scroll down for partnerships and fall of wickets.
- Sign in and make a pick. **Leaderboard → My predictions** shows the last 12 picks, their actual totals when recorded and the points awarded. Correct picks earn 10 points, an adjacent bucket earns 3 and other misses earn 0. A shortened final over and unplayed overs are void. Lifetime points and accuracy counts exclude void picks.
- Try **Ask the match** with “Who is on strike?”, “How many fours?”, “Powerplay score?”, “Last wicket?”, “Runs in over 3?” or “Required rate?”. Use the question selector to ask about a specific recorded innings. The default is live.

## Data and recovery

| Endpoint under `/api/matches/demo` | Response |
| --- | --- |
| `GET /history` | The latest 12 completed innings in reverse order with the closing sequence, score and result |
| `GET /innings/:innings` | Score, ordered compact deliveries through the same sequence and any completed summary. Unknown innings return 404 |
| `GET /predictions/me` | Bearer-protected account totals and recent picks. Older settled picks may lack the actual over total |
| `GET /summary` | Most recent saved innings summary, or a null latest value |

The simulator stores a delivery, advances the score and settles predictions in a MongoDB transaction. Each match uses a continuous sequence across innings. The public leaderboard event carries a batched snapshot so each connected browser can apply the update without reloading standings. Private prediction history stays on the authenticated route.

Use a single unsigned decimal integer for each cursor. HTTP replay accepts an inclusive `through` bound and an exclusive `since` bound. Invalid cursors return HTTP 400 or WebSocket close code 1008. After 6.5 seconds without a ball, the browser switches to [HTTP backup](docs/ENGINEERING.md#connection-fallback) and retries WebSockets automatically. Only contiguous sequences advance its cursor. The current scorecard and timeline can be read offline after they have loaded and browser storage is available. Earlier innings and the comparison with the previous innings need a connection.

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

Before a larger rollout, validate failover, sustained public latency and physical device permissions. See [deployment and scaling checks](DEPLOY.md). Ball history grows continuously. Size storage and monitor replay costs. Redis events for chat and commentary are transient. Reload history after a broker interruption. The simulator runs in the API process and needs an always-on host.
With the demo running and Edge installed, run node testing/smoke.js for live and offline browser checks at 320, 390 and 1280 pixels. Override BASE_URL and BROWSER_CHANNEL for other environments.



## Project layout

| Directory | Contents |
| --- | --- |
| [frontend](frontend/) | React entry point, CSS, HTML and public PWA assets |
| [backend](backend/) | HTTP API, WebSocket hub, simulator, AI and push notifications |
| [database](database/) | MongoDB connection, indexes, transactions and local replica set launcher |
| [shared](shared/) | Shared over, partnership, bowling and result calculations |
| [testing](testing/) | Unit and contract tests, live AI checks, browser tests and load probes |

Run npm commands from the repository root. The local database stays in the ignored .data directory. Vite writes the browser build to dist for Express and Docker.

## Requirement checks

See the [checklist audit and measured results](docs/ENGINEERING.md#original-checklist-audit) for local verification coverage and device testing limits.

Run `npm run verify` for a build, the isolated test suite and the browser fan flow. This requires Edge or a Chromium channel selected with BROWSER_CHANNEL. With the local demo running, use `npm run verify:demo` to check replay, responsive views, offline access and simulated notifications. The separate AI and feed checks use the configured provider.

| Area | Command | Coverage |
| --- | --- | --- |
| M1–M5 | npm test | Sign-up, login, roles, replay, 50 sockets, legal balls, over boundaries, duplicate picks, points, chat limits and storage |
| M3 | node testing/reconnect.js | Disconnect, compare replay with HTTP history, then verify two live deliveries and the three-second interval |
| M5–M6, G2 | npm run check:ai | Live moderation, question scope, generated commentary for nine outcomes and an innings headline with three computed highlights |
| M3, M6 | npm run check:feed | 50 WebSockets, AI updates, history and mobile rendering |
| M7 | node testing/fan-flow.js | Keyboard sign-up, account history, chat, chart selection, simulated speech, silent socket stalls and denied cache writes |
| G1 | node testing/scale.js | Two local API instances against a dedicated Redis test service as described in DEPLOY.md |
| Bonus | node testing/smoke.js and node testing/smoke-push.js | Online and offline scorecard plus simulated service worker notification handling |

Set BASE_URL to the public HTTPS origin for reconnect, feed and browser smoke checks. Keep BASE_URL unset for the two-instance local scale check. The fan flow always launches a private temporary database. A real microphone and an actual subscribed device still require manual verification. A sleeping free instance can pause simulation, so a successful local test cannot certify continuous public uptime.
