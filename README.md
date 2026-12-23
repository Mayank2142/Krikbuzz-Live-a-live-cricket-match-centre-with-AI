# Krikbuzz Live

**A live India vs Australia T20 match centre with AI commentary.** Follow each delivery, predict the next over, compare innings and ask questions about the score. The match is a continuous simulation with ID `demo`.

[Watch the match](https://krikbuzz-live-t0rm.onrender.com) · [Start locally](#start-on-a-new-computer) · [Commands](#command-reference) · [API and Postman](#api-and-postman) · [Deployment results](DEPLOY.md)

The free Render service may take a minute to wake up. For a local demo, Git and Node.js are enough. The project downloads and starts its own MongoDB replica set.

[Screenshots](#screenshots) · [Tech stack](#tech-stack) · [Architecture](#architecture-diagram) · [Use cases](#use-case-diagram) · [Files](#file-structure) · [Recovery](#failure-and-recovery)

## Screenshots

[![Desktop scoreboard with the batting scorecard and prediction panel](docs/scorecard.png)](docs/scorecard.png)

| Mobile match insights | Squad batting splits |
| --- | --- |
| [<img src="docs/insights.png" alt="Dark mobile view with simulated shot paths and runs by over" width="210">](docs/insights.png) | [<img src="docs/squads.png" alt="Australia squad with runs, innings, best score and strike rate" width="350">](docs/squads.png) |

Select a screenshot for the full image. Scores and batting totals come from the demo. The stadium, shot directions and bounce locations illustrate play using simulated geometry.

## Start on a new computer

Install [Git](https://git-scm.com/downloads) and [Node.js](https://nodejs.org/) with npm. Use Node **22.18 or newer in the 22.x line** to match CI. Open PowerShell on Windows or a terminal on macOS or Linux. Use the same commands on all three systems.

```sh
git --version
node --version
npm --version
git clone https://github.com/Mayank2142/Krikbuzz-Live-a-live-cricket-match-centre-with-AI.git krikbuzz-live
cd krikbuzz-live
npm ci
npm run build
npm run demo
```

Open **[http://localhost:3000](http://localhost:3000)**. Keep this terminal running. The first start needs internet access for the MongoDB binary. The server uses port 3000 and the local replica set uses port 27177. The ignored `.data/` folder keeps local accounts and scores between runs. No Atlas, Docker, Redis, AI key or `.env` file is required for this mode.

In a second terminal, open the same project folder and check both endpoints.

```sh
curl http://localhost:3000/api/health
curl http://localhost:3000/api/ready
```

Expect `{"status":"ok"}` from health and `"status":"ready"` from readiness. Redis can be disabled locally. In Windows PowerShell use `curl.exe` for raw JSON and `npm.cmd` if script execution blocks `npm`. Stop the server with **Ctrl+C**. To update an existing checkout, run the following from its root.

```sh
git pull --ff-only
npm ci
npm run build
npm run demo
```

Rebuild after frontend changes. For a simple restart, run only `npm run demo`.

## Try the match

- **Live feed and scorecard** show runs, wickets, legal overs, run rate, strike, extras, free hits, bowling and the chase equation. Filter the last 60 balls or revisit a completed innings.
- **Insights and squads** let you rotate the stadium, filter the wagon wheel by batter or outcome, compare runs by over and view demo career figures or the last five team innings.
- **Predictions** open for the next over. Sign up and select `0-5`, `6-10` or `11+`. The first delivery locks that over, including a wide or no-ball. Exact picks earn 10 points, adjacent picks earn 3 and other misses earn 0. Shortened or unplayed overs are void.
- **Fan chat** supports muting and reporting. Five attempts per fan are allowed in ten seconds. Rejected abusive messages return HTTP 422.
- **Ask the match** supports typed questions and browser speech input in English and Hindi. Try “Who is the top scorer?”, “Runs in over 3?” or “Required rate?”. The server computes answers against a stored sequence.
- **Wicket alerts** use browser notification permission and Web Push where supported. Speech and notification support depend on the browser and OS.

## Tech stack

| Layer | Implementation |
| --- | --- |
| Web app | React 19, JavaScript, Vite, CSS, Lucide |
| Motion and charts | Three.js, Canvas, SVG, Framer Motion, GSAP, Lottie |
| API and authentication | Node.js 22, Express 5, Helmet, scrypt password hashing, revocable bearer sessions |
| Realtime | WebSockets via `ws`, ordered HTTP replay, Redis Pub/Sub across instances |
| Storage | MongoDB replica set, MongoDB Node driver, MongoDB Atlas for the hosted app |
| AI | Cloudflare Workers AI or an OpenAI-compatible endpoint, validated commentary and stored match facts |
| Offline and alerts | Service worker, Cache Storage, local storage, Web Push, Web Speech API |
| Delivery and testing | Docker, Render, GitHub Actions, Node test runner, Playwright Core, axe-core, ESLint, TypeScript checks |

## Architecture diagram

```mermaid
flowchart TD
  UI["React match centre"] <-->|"HTTPS API and replay"| API["Express API"]
  UI <-->|"WebSocket events"| Hub["Match hub"]
  UI --- Cache["Offline shell and confirmed score"]
  Sim["T20 simulator"] -->|"Atomic delivery and settlement"| DB[("MongoDB replica set")]
  Sim -->|"After commit"| Hub
  API <-->|"Accounts, chat, picks and scores"| DB
  API -->|"Chat and leaderboard events"| Hub
  Hub -->|"Repair sequence gaps"| DB
  Hub <-->|"Pub/Sub"| Redis[("Redis or Valkey")]
  Redis <--> Peer["Optional second hub"]
  DB <-->|"Leased jobs and saved results"| Worker["AI worker"]
  API <-->|"Moderation and question intent"| AI["Cloudflare Workers AI"]
  Worker <-->|"Commentary and headline"| AI
  Worker -->|"Validated updates"| Hub
  Sim -->|"Wickets"| Push["Web Push"]
  Push --> UI
```

The simulator, hub, API and worker run in the Node process. MongoDB serializes competing ticks and predictions. The public free deployment uses one web instance. The Redis scale test starts two. See the [engineering guide](docs/ENGINEERING.md) for the data model and [implementation plan](PLAN.md) for project phases.

## Use case diagram

```mermaid
flowchart LR
  Guest["Visitor"] --> Watch(["Follow deliveries and scores"])
  Guest --> Explore(["Explore innings, squads and charts"])
  Guest --> Ask(["Ask about a recorded innings"])
  Guest --> Login(["Sign up or sign in"])
  Fan["Signed-in fan"] --> Watch
  Fan --> Pick(["Predict the next over"])
  Fan --> Rank(["Check rank, accuracy and streaks"])
  Fan --> Chat(["Chat, report or mute"])
  Fan --> Alerts(["Manage wicket alerts"])
  Admin["Administrator"] --> Review(["Resolve reports"])
  Admin --> Monitor(["Monitor delivery and AI health"])
  Admin --> Tick(["Trigger a simulation tick"])
  Pick --> Settle(["Settle after six legal balls"])
  Settle --> Rank
```

## File structure

```text
krikbuzz-live/
├── frontend/
│   ├── main.jsx                  Match centre and interaction state
│   ├── client.js                 HTTP requests and local cache
│   ├── follow.js                 Socket, polling and ordered replay
│   ├── useReserve.js             Display-only buffered deliveries
│   ├── Innings.jsx               Scorecards, charts and history
│   ├── Atlas.jsx, stage.js       Pitch map and 3D rendering
│   ├── Chat.jsx, Squads.jsx, Admin.jsx
│   ├── Broadcast.jsx, Preferences.jsx
│   └── public/                   Service worker, manifest and icons
├── backend/
│   ├── server.js, hub.js         Express routes and WebSocket delivery
│   ├── game.js                   Legal balls, strike, wickets and targets
│   ├── auth.js, limits.js        Sessions, roles and shared quotas
│   ├── ai.js, worker.js          Provider calls, validation and jobs
│   └── ranking.js, moderation.js, push.js
├── database/
│   ├── db.js                     Collections, indexes and transactions
│   └── local.js                  Development replica set
├── shared/                       Stats, validation and locked-over schedule
├── testing/                      Contract, browser, scale and outage checks
├── tools/                        Model and animation generators
├── docs/                         Screenshots, Postman and engineering guide
├── .github/workflows/verify.yml  CI and two-instance Redis verification
├── .env.example                  Configuration names without credentials
├── Dockerfile, render.yaml       Runtime image and hosting blueprint
├── package.json, package-lock.json
└── AI.md, DEPLOY.md, PLAN.md
```

## Failure and recovery

| If this happens | What the fan sees |
| --- | --- |
| WebSocket fails, stalls for 6.5 seconds or skips a sequence | HTTP backup catches up from the last confirmed sequence and retries the socket with backoff. A valid socket delivery stops polling. |
| App, database or network becomes unavailable during a locked over | A browser with the stored schedule shows buffered deliveries after a 3.7-second gap. It labels them separately and pauses picks, questions and chat. |
| The over ends or no schedule is available | The last available score remains visible. Confirmed history and standings resume when the service returns. A first visit offline requires a previously cached app shell. |
| Redis disconnects | Each server repairs ball gaps from MongoDB. Clients refresh transient state after both broker connections recover. |
| AI is unavailable | Validated prior lines or templates cover commentary. Known questions use computed facts. Configured moderation returns 503 when it cannot decide. |
| WebGL is unavailable | A 2D view preserves filters and score access. |

The simulator stores at most **16 future outcomes within the already locked over**. Anyone inspecting the demo payload can see that over’s remaining planned results early. No future over is included. Buffered entries never advance the confirmed cursor, settle picks or trigger wicket pushes. The service commits the same sequence after restart. Free hosting can sleep, and this buffer cannot provide indefinite availability.

## Command reference

Run commands from the repository root. Use `npm run` to print the current script list. The groups below are independent. You only need the quick start above to watch a local match.

### Build and test without a running app

```sh
npm ci
npm run build
npm run lint
npm run typecheck
npm test
npm run test:integration
npm run test:coverage
npm run test:browser
npm run test:outage
npm run verify
```

- `npm test` runs the Node test suite. Integration and coverage target smaller groups. Type checking covers selected JavaScript modules.
- `verify` builds the frontend, runs the Node suite and runs the browser fan flow. It does not include the separate outage or Redis drills.
- `test:outage` stops and restarts only the app and MongoDB instances it creates. It checks score reconciliation and HTTP 503 during a database interruption.
- Browser checks use an installed Edge browser by default. To use installed Chrome instead, set `$env:BROWSER_CHANNEL="chrome"` in PowerShell or `export BROWSER_CHANNEL=chrome` in Bash or Zsh before running them. Playwright Core does not install a browser for you.

### With the demo running in a second terminal

```sh
npm run verify:demo
npm run test:visuals
npm run test:accessibility
node testing/reconnect.js
node testing/smoke.js
node testing/smoke-push.js
node testing/hosted-fan.js
node testing/innings-audit.js
```

`verify:demo` groups reconnect, smoke and simulated push checks. The visuals test needs software WebGL or a capable GPU. The fan check creates a test account and prediction, then revokes its sessions. The innings audit needs at least one finished innings with a saved summary. It checks every ball and simulates two speech languages. The push test simulates delivery to a closed tab. Physical microphone and push delivery need real-device checks.

### Optional services and secrets

Create a local configuration only when needed. Preserve any existing `.env` file. Never commit its contents.

**Windows PowerShell**

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

**macOS or Linux**

```sh
test -f .env || cp .env.example .env
nano .env
```

| Variable | When to set it |
| --- | --- |
| `MONGO_URI` | Required for `npm start`. Use a replica set or Atlas URI with a database name such as `/krikbuzz`. The local demo supplies its own URI. |
| `PORT` | Defaults to 3000. Set another free port if necessary. |
| `REDIS_URL` | Connect peer instances to a shared private Redis or Valkey service. Use the same MongoDB database for both. |
| `CF_ACCOUNT_ID`, `CF_API_TOKEN` | Set both for [Cloudflare Workers AI](AI.md). Leave both unset for local fallbacks. |
| `AI_KEY`, `AI_URL`, `AI_MODEL` | Alternative OpenAI-compatible provider. Review the provider’s costs before enabling. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Stable Web Push credentials. Generate once and keep the private key on the server. |
| `TRUST_PROXY_HOPS` | Set only for a verified proxy chain. Leave unset for direct local use. |

For Atlas, restrict the application user to `readWrite` on the application database and allow the connecting host’s egress addresses. Stop the local demo before starting a server on the same port.

```sh
npm run build
npm start
```

For Web Push, generate missing keys once, then restart the app. Use HTTPS or localhost and grant browser notification permission.

```sh
node backend/create-push.js
```

The following checks use provider quota. The feed checks need a running app with AI enabled. A configured provider receives the relevant delivery facts, question or chat text.

```sh
npm run check:ai
npm run check:feed
npm run test:realtime
```

### Redis and Docker

Install Docker for these commands. Use a fresh terminal with `BASE_URL` unset so the scale harness starts **two local API processes**. It uses a disposable MongoDB replica set and a loopback-only test broker. It tests 50 clients, cross-server chat, rate limits, reconnect replay and a broker interruption. The last command stops the temporary Redis container.

```sh
docker run -d --rm --name krikbuzz-test-redis -p 127.0.0.1:16379:6379 redis:7-alpine
npm run test:scale
docker stop krikbuzz-test-redis
```

To run the application image, first configure `.env` with a MongoDB replica set reachable **from the container** and `PORT=3000`. A host-local `127.0.0.1` MongoDB address will point back at the container.

```sh
docker build -t krikbuzz:local .
docker run --rm --name krikbuzz-local --env-file .env -p 127.0.0.1:3000:3000 krikbuzz:local
```

### Public checks

`node testing/deployed.js` defaults to [the public Render service](https://krikbuzz-live-t0rm.onrender.com). Other browser and load checks default to localhost. Set the target explicitly and clear it afterwards. Run load checks only against an app you control.

```powershell
$env:BASE_URL="https://krikbuzz-live-t0rm.onrender.com"
node testing/deployed.js
npm run test:scale
npm run verify:demo
Remove-Item Env:BASE_URL
```

```sh
export BASE_URL=https://krikbuzz-live-t0rm.onrender.com
node testing/deployed.js
npm run test:scale
npm run verify:demo
unset BASE_URL
```

For the optional authenticated hosted check, see [DEPLOY.md](DEPLOY.md). It requires explicit opt-in and leaves test data. The same guide includes free-plan limits, networking and manual Render deployments.

### Regenerate artwork or commentary

These maintenance commands overwrite tracked assets. Run them only when you intend to regenerate those files. The final command needs Cloudflare credentials and consumes quota.

```sh
node tools/models.js
node tools/vector-art.js
node --env-file=.env testing/generate-commentary.js
```

## API and Postman

Import [the Postman collection](docs/Krikbuzz.postman_collection.json) into a private workspace. Use `http://localhost:3000/api` as the base. Authenticated requests use `Authorization: Bearer <token>`. See [the complete API notes](docs/ENGINEERING.md#http-and-websocket-reference).

| Method and path | Purpose |
| --- | --- |
| `GET /api/health`, `GET /api/ready` | Process liveness and storage freshness with Redis status |
| `POST /api/auth/signup`, `POST /api/auth/login` | Signup accepts email, password of at least eight characters and name. Login accepts email and password. Both return a token and user. |
| `POST /api/auth/logout`, `POST /api/auth/logout-all` | Revoke the current session or every session |
| `GET /api/matches` | Snapshot, sequence and the open prediction window in `next` |
| `GET /api/matches/demo/balls?since=42` | All balls after 42, optionally bounded by inclusive `through` |
| `WS /ws?matchId=demo&since=42` | Replay missing deliveries in sequence, then follow live events |
| `POST /api/matches/demo/predictions` | Send `innings`, `over` and `bucket`. Duplicate or locked picks return 409. |
| `GET /api/matches/demo/leaderboard` | Up to 100 ranked fans |
| `GET /api/matches/demo/chat`, `POST /api/matches/demo/chat` | Read recent chat or post `text` of up to 300 characters |
| `POST /api/matches/demo/ask` | Send `question` and optionally `innings` for historical answers |
| `POST /api/matches/demo/simulate` | Admin-only delivery |

Only contiguous `ball` messages advance the cursor. Apply `update` patches to existing sequences. Invalid cursors return HTTP 400 or WebSocket close code 1008. The app initially requests 40 balls and retains the latest 60 in the browser.

### Local administrator setup

Signup always creates a fan. To test admin features on a local demo you own, sign up first and connect using an installed MongoDB Shell. Confirm the database and replace the placeholder with your verified local account.

```sh
mongosh "mongodb://127.0.0.1:27177/krikbuzz?directConnection=true"
```

```js
db.users.updateOne({ email: "verified@example.org" }, { $set: { role: "admin" } })
```

Check that one account matched. Sign out and sign back in. Session tokens expire after seven days and are stored as digests on the server.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| `npm ci` or first boot stalls | Verify Node and npm versions, free disk space and access to the npm registry and MongoDB binary download. |
| Port already in use | Stop the earlier demo with Ctrl+C and wait for MongoDB to exit before restarting. Changing `PORT` moves only the web server. All local demo checkouts share MongoDB port 27177. Keep `.data/` intact. |
| UI missing or outdated | Run `npm run build` in the repository root and reload online. |
| Health works but readiness returns 503 | Check the replica set, database path, credentials and Atlas IP access list. Retry after the service reconnects. |
| Browser executable missing | Install Edge or select installed Chrome with `BROWSER_CHANNEL`. |
| AI or push unavailable | Check the relevant variables, restart the app and review [AI.md](AI.md) or [DEPLOY.md](DEPLOY.md). |

For more detail see [engineering checks and limitations](docs/ENGINEERING.md#original-checklist-audit) and [CI runs](https://github.com/Mayank2142/Krikbuzz-Live-a-live-cricket-match-centre-with-AI/actions).
