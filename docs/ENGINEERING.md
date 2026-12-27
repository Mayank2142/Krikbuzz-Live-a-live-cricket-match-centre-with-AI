# Krikbuzz Live engineering guide

## Local verification

Use Node 22.18 or later in the Node 22 line, npm, and Edge. Run `npm ci`, `npm run verify`, then `npm run demo`. The first run downloads a MongoDB binary. Set BROWSER_CHANNEL to chrome to use Chrome. With the demo running, use `npm run verify:demo` and `npm run test:accessibility`. Never point the test harness at a production database.

## Visual checks

With the demo running, use `npm run test:visuals` in Edge or Chrome with software WebGL available. The test exercises the stadium, delivery filters through a score change, pitch map and both squads. Its second pass disables WebGL, requests reduced motion and reloads offline after visiting the views.

The browser loads Three.js when a scene approaches the viewport. The two GLBs use baked vertex colours without texture downloads. Regenerate them with `node tools/models.js` and the Lottie JSON with `node tools/vector-art.js`. Framer Motion handles interface transitions and GSAP ScrollTrigger reveals the field. The delivery sequence seeds illustrative geometry only. Scoring and AI use the stored match record.

## Connection fallback

The live scoreboard normally receives deliveries over WebSocket. If the browser cannot open the socket, loses the connection, detects a gap or sees no ball for 6.5 seconds, it switches to **Live · HTTP backup**. The browser polls stored deliveries in batches of at most 60, about every 800 ms while visible or three seconds in a hidden tab. Chat, standings, recent commentary and the latest innings summary refresh about every five seconds. Network latency and background throttling can lengthen these intervals.

HTTP and WebSocket delivery share one confirmed sequence cursor. A replacement socket must deliver a valid ball before polling stops. The v5 service worker caches the application bundle with the scoring and verification code. Reload previously open tabs after upgrading.

#### Signed outage rounds

- The normal simulator draws a fresh result using Node randomInt. The database stores only the next eligible emergency round number. It is the first Quicknet round at least 3.1 seconds after the confirmed ball timestamp. No future results or private seeds are transmitted.
- The browser and server independently verify published [Quicknet](https://docs.drand.love/developer/http-api/) signatures via drand-client against pinned chain parameters. Only the round number is needed. HTTPS requests to api.drand.sh and api3.drand.sh omit cookies, bearer tokens and referrers. As with any direct HTTP request, the relay can observe the client IP. A device clock ahead of real time cannot produce a valid future signature.
- A browser can start a provisional branch from a confirmed score up to six minutes old. It retains the last 60 provisional deliveries in memory only. New confirmed deliveries cancel outstanding relay requests and replace the branch. Full loss of internet, unsupported browser APIs or unreachable relays pause provisional progress. Relay errors retry with backoff. If the server also needs an unavailable round, it retries instead of guessing that result.
- Server recovery reads the signed event outside the transaction. A sequence comparison rejects a competing writer. If the release threshold passes during a normal tick, rollback prevents a sequence hole. The usual transaction handles extras, wickets, innings, AI jobs and settlement. Overdue picks close before the eligible round becomes public. The server never accepts a client result.
- Recovery records at most 120 rounds per uninterrupted backlog to bound cold-start work on free hosting. Longer provisional play is display-only. If the origin kept playing while a single client lost connectivity, the ordinary committed log wins. This mechanism applies to the simulation only.

Run `npm run test:outage` after building to stop the isolated application and MongoDB separately and together. It requires internet access to Quicknet. Run `node testing/partition.js` with a running service for isolated network loss and `node testing/public-deliveries.js` for public response checks. Set `BASE_URL` to point these last two checks at a deployed service.

Run `node testing/fan-flow.js` after building to simulate a blocked WebSocket, a network outage, recovery, and a silent connection with storage disabled.

## Architecture

```mermaid
flowchart LR
  Browser -->|REST| API
  Browser <-->|WS| Hub
  API --> MongoDB
  Tick[Simulator] -->|transaction| MongoDB
  Tick --> Hub
  Worker[AI worker] <-->|leased jobs| MongoDB
  Worker -->|validated updates| Hub
  Worker <--> Cloudflare
  Hub <--> Redis
  Redis <--> Peer[Second instance]
  Browser --> Cache[Offline shell and current score]
```

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : owns
  USERS ||--o{ PREDICTIONS : submits
  USERS ||--o{ CHAT : writes
  USERS ||--o{ PUSH : subscribes
  CHAT ||--o{ REPORTS : receives
  REPORTS ||--o{ MODERATION_ACTIONS : resolves
  MATCHES ||--o{ BALLS : sequences
  MATCHES ||--o{ PREDICTIONS : settles
  MATCHES ||--o{ MATCH_RESULTS : completes
  BALLS ||--o| AI_JOBS : queues
```

The simulator claims a due match with a conditional update. Match state, delivery, job, final result and any prediction settlements commit together. The shared match document serializes picks against first deliveries. Ball IDs remain continuous across game boundaries. Timings use legal balls, with one extra on a wide or no-ball. No-balls protect the next legal delivery. The simulator has no byes, rain adjustment or super over. A tied chase remains a tie.

The first start indexes the result collection and copies existing completed second innings once. A schema migration marker prevents repeat scans. Existing deliveries remain intact. Older records may lack dismissal, bowler or actual prediction totals. Use the isolated test fixtures for development accounts and repeatable matches.

## HTTP and WebSocket reference

Import [the Postman collection](Krikbuzz.postman_collection.json) into a private workspace. Supply a unique test email and password locally. Clear tokens and passwords before exporting. The collection assumes the local demo. A signup always creates a fan. Admin privileges require a verified role change as documented in the README.

All match paths below follow `/api/matches/demo`. The standard endpoints and bearer authentication are described in the [README](../README.md).

| Request | Behavior |
| --- | --- |
| GET /api/auth/me and /api/auth/sessions | Current profile and active session expiries. Session credentials are excluded |
| POST /api/auth/logout-all | Revoke every session and background subscription for the account |
| GET /stats | Current innings statistics and snapshot sequence |
| GET /results?before=100 | Up to 12 completed games before that innings number, newest first. Omit before for the latest |
| GET /squads | Both lineups with batting splits through the last completed innings, keyed by sequence |
| GET /leaderboard?scope=game | Top 100 in the current game. Default scope covers the whole demo |
| GET /leaderboard/me | Private lifetime rank, exact percentage, streaks and recent picks |
| POST /chat | Send text and an optional unique clientId of 8–64 alphanumeric, dash or underscore characters. Reuse it on retry |
| POST /chat/:id/report | Authenticated report, deduplicated per reporter |
| POST /ask | Send question and optional numeric innings. Returns answer, innings and seq |
| GET /api/admin/overview | Per-instance connections, last fan-out delay, tick age, Redis and AI counters |
| GET /api/admin/reports | First 50 unresolved reports |
| POST /api/admin/reports/:id/resolve | Admin sends action hide or dismiss and optional reason |
| GET /push/key, POST /push, DELETE /push | Read VAPID public key, register browser subscription or unregister endpoint |

Connect with `/ws?matchId=demo&since=0`. On a ball, advance the stored cursor only after applying a contiguous sequence. Reconnect on a gap. Use update messages to patch commentary or summary at that sequence. Chat messages deduplicate by _id. A removed event hides the matching message. Leaderboard snapshots include version, gameBoard and leaderboard. A resync event requests a reconnect and refresh of chat and standings. Redis carries transient updates. The hub polls persistent deliveries for missed balls.

## Original checklist audit

| Requirement | Evidence and scope |
| --- | --- |
| M1 | Contract tests cover signup, login, session revocation, rejected fan simulation and authorized admin simulation. |
| M2 | Game and statistics tests check legal balls, extras, free hits, strike, totals, run rates and a complete 20-over innings followed by a chase and restart. |
| M3 | Local replay recovered three missed balls followed by two live balls. The largest delivery interval in this sample was 2,314 ms. The two-server measurements below track fan-out latency separately. |
| M4 | MongoDB tests race five identical picks, lock on a first-ball wide, verify 10/3/0 settlement and void incomplete overs. Contract tests compare personal totals with standings. |
| M5 | API tests reject abuse with 422. The Redis test checks five messages at every socket, then 429 on a sixth request across servers. MongoDB enforces the shared rate limit. |
| M6 | Live Cloudflare checks exercise nine outcomes, moderation, refusal and a grounded answer. Worker tests reject mismatched cached text and prioritize fresh balls over pending jobs. A separate local feed check confirmed a saved update in the mobile UI and across 50 sockets. |
| M7 | Browser checks cover mobile keyboard use, accessibility scans, network interruption, unavailable browser storage, reduced motion and WebGL fallback. |
| G1 | Two Node servers share a temporary MongoDB replica set and Redis 7. A cursor from one server replays on the other and continues with live deliveries. |
| G2 | Live provider and automated checks cover headline selection, fallback and three computed highlights. |
| Bonus | Offline scorecard reloads were exercised in a browser. Speech recognition and closed-tab push were simulated. Actual device permissions, push transport and microphone recognition still need device verification. |

These results cover short test runs. See the [public deployment checks](../DEPLOY.md#public-deployment-and-evaluation) for the separate hosted measurements. Model quota exhaustion uses validated prior commentary for matching facts, then the immediate AI-generated template for a cache miss. The chat API returns 503 when configured moderation cannot decide.

## Local evidence

| Check | Result |
| --- | --- |
| Full isolated test run | 35 passed, including the 50-client contract test |
| Scoring coverage | 100% branches in backend/game.js and shared/stats.js for the targeted run |
| Browser checks | Six views at eight widths from 320 to 1440 pixels. axe WCAG A/AA scan at 390 dark and 1280 light |
| Replay | Three missed deliveries replayed before two live deliveries, maximum gap 2314 ms |
| AI | Nine live Cloudflare delivery types, grounded answers, safety checks and summary selection |
| PWA | Offline reload at 320, 390 and 1280 pixels, simulated voice input and simulated closed-tab push |

For the local Redis test start a disposable Redis 7 service bound to 127.0.0.1 port 16379, unset BASE_URL and run `npm run test:scale`. CLIENTS accepts 50, 100 or 250. The harness starts two Node instances with temporary MongoDB storage, checks cross-instance chat and compares the first five contiguous deliveries per client. Latency excludes the first delivery to avoid counting initial replay.

| Clients | Samples | p50 | p95 | p99 | Max |
| --- | --- | --- | --- | --- | --- |
| 50 | 200 | 26 ms | 65 ms | 70 ms | 70 ms |
| 100 | 400 | 19 ms | 40 ms | 41 ms | 41 ms |
| 250 | 1000 | 51 ms | 196 ms | 200 ms | 201 ms |

Timing depends on local contention. These are short local runs. Physical microphone input and real background push receipt remain unverified.

## Troubleshooting

- For a stale score, inspect /api/ready, the latest sequence and the browser connection badge. Inspect the admin overview for old ticks, queued jobs or a reconnecting broker.
- For HTTP 429, wait for Retry-After. A moderation outage returns 503 so the client can retry its draft. Live AI checks require configured credentials and consume provider allowance.
- For a missing offline view, visit the application online and wait for the service worker to install. Storage restrictions may prevent offline retention.
- For an unavailable local replica set, check port 27177 and the MongoDB binary download. Preserve the existing .data directory.
- The automated workflow runs on public repositories without provider credentials. The Redis job runs on main pushes, pull requests and manual dispatches. It checks all five accepted messages on both instances, rejects a sixth across replicas and replays a cursor on the peer before live delivery. Hosted configuration, backup drills and long-term archival are outside this round.
