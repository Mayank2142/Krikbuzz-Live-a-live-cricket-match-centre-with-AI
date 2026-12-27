# ![Krikbuzz Live — India vs Australia T20 match simulation](docs/match-centre.svg)

<div align="center">

[![Watch the demo](https://img.shields.io/badge/Watch_the_demo-C2FF69?style=for-the-badge&labelColor=063D35)](https://krikbuzz-live-t0rm.onrender.com)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react)](frontend/main.jsx)
[![Node.js 22](https://img.shields.io/badge/Node.js-22-83CD29?style=for-the-badge&logo=nodedotjs)](backend/server.js)
[![MongoDB](https://img.shields.io/badge/MongoDB-00684A?style=for-the-badge&logo=mongodb&logoColor=white)](database/db.js)

**[Watch the match](https://krikbuzz-live-t0rm.onrender.com) · [Quick start](#start-on-a-new-computer) · [Architecture](#architecture-diagram) · [API](#api-and-postman) · [Commands](#command-reference) · [Deployment](DEPLOY.md)**

</div>

**How many runs will the next over bring?** Pick a range, follow the chase ball by ball and see how your call changes the leaderboard. Explore the wagon wheel or ask “Who is the top scorer?” while the match continues.

Krikbuzz Live runs a continuous **India vs Australia T20 simulation** under match ID `demo`. The server draws one delivery at a time, normally every 2.3 seconds. Everyone connected to the same match sees the same recorded deliveries. AI can add commentary, while the cricket engine decides every result.

> [!TIP]
> The hosted demo may take a minute to wake up. To play locally, you only need Git, Node.js and npm. The demo starts its own MongoDB replica set and works without AI credentials.

[Match features](#try-the-match) · [Tech stack](#tech-stack) · [Use cases](#use-case-diagram) · [Project files](#file-structure) · [Troubleshooting](#troubleshooting)

## Screenshots

[![Desktop scoreboard with the batting scorecard and prediction panel](docs/scorecard.png)](docs/scorecard.png)

| Mobile match insights                                                                                                            | Squad batting splits                                                                                                            |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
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
- **Predictions** open for the next over. Sign up and select `0-5`, `6-10` or `11+`. The first delivery locks that over, including a wide or no-ball. [See a worked example](#call-the-next-over).
- **Fan chat** supports muting and reporting. Five attempts per fan are allowed in ten seconds. Rejected abusive messages return HTTP 422.
- **Ask the match** supports typed questions and browser speech input in English and Hindi. Try “Who is the top scorer?”, “Runs in over 3?” or “Required rate?”. The server computes answers against a stored sequence.
- **Wicket alerts** use browser notification permission and Web Push where supported. Speech and notification support depend on the browser and OS.

### Call the next over

Suppose the over goes **1 · 4 · Wd · 0 · 2 · 1 · 0**. The wide adds a run and requires another delivery. Seven deliveries later, six legal balls have produced **9 runs**.

| Your pick | Result          | Points |
| --------- | --------------- | -----: |
| `0-5`     | One range below |      3 |
| `6-10`    | Exact range     |     10 |
| `11+`     | One range above |      3 |

A pick two ranges away earns **0**. If the chase ends before the over is complete, the unsettled pick is void. See [scoring rules](backend/game.js) and [settlement tests](testing/settlement.test.js).

## Tech stack

| Layer                  | Implementation                                                                                         |
| ---------------------- | ------------------------------------------------------------------------------------------------------ |
| Web app                | React 19, JavaScript, Vite, CSS, Lucide                                                                |
| Motion and charts      | Three.js, Canvas, SVG, Framer Motion, GSAP, Lottie                                                     |
| API and authentication | Node.js 22, Express 5, Helmet, scrypt password hashing, revocable bearer sessions                      |
| Realtime               | WebSockets via `ws`, ordered HTTP replay, Redis Pub/Sub across instances                               |
| Storage                | MongoDB replica set, MongoDB Node driver, MongoDB Atlas for the hosted app                             |
| AI                     | Cloudflare Workers AI or an OpenAI-compatible endpoint, validated commentary and stored match facts    |
| Offline and alerts     | Service worker, Cache Storage, local storage, Web Push, Web Speech API                                 |
| Delivery and testing   | Docker, Render, GitHub Actions, Node test runner, Playwright Core, axe-core, ESLint, TypeScript checks |

## Architecture diagram

One Node.js process serves the built React app, handles requests and runs the match. **MongoDB holds the official score.** Solid arrows show the core paths. Dotted arrows show integrations you can leave off for a local demo.

```mermaid
flowchart TB
  UI["React match centre<br/>Scorecard · charts · local cache"]
  subgraph Node["Node.js · one process per instance"]
    API["Express API<br/>Snapshot · replay · fan actions"]
    Hub["WebSocket hub<br/>Live events · replay"]
    Tick["T20 simulator<br/>One delivery per tick"]
    Worker["AI worker<br/>Commentary · headlines"]
  end
  DB[("MongoDB replica set<br/>Match · balls · jobs · fan data")]
  AI["Cloudflare Workers AI<br/>or OpenAI-compatible API"]
  Broker["Redis / Valkey<br/>Pub/Sub across instances"]
  UI <-->|HTTP| API
  UI <-->|WebSocket| Hub
  API <-->|Reads and writes| DB
  API -->|Chat and standings| Hub
  Tick -->|Transaction| DB
  Tick -->|Committed ball| Hub
  DB -->|Replay and gap repair| Hub
  Worker <-->|Lease jobs and save results| DB
  Worker -->|Validated update| Hub
  Worker -.->|Match facts| AI
  API -.->|Question intent and moderation| AI
  Hub -.->|Publish| Broker
  Broker -.->|Subscribe| Hub
  classDef web fill:#c2ff69,stroke:#528411,color:#102719
  classDef app fill:#d7f4ff,stroke:#168bb8,color:#073452
  classDef data fill:#b4f5db,stroke:#078163,color:#063d35
  classDef extra fill:#efe2ff,stroke:#9464cf,color:#401d6e
  class UI web
  class API,Hub,Tick,Worker app
  class DB data
  class Broker,AI extra
  style Node fill:#102936,stroke:#4eb6bc,color:#ffffff
```

### From the crease to the screen

1. **Record the delivery.** [The simulator](backend/game.js) applies cricket rules. [One transaction](database/db.js) advances `seq`, stores the ball and score, queues an AI job and settles any completed over. A wide increments `seq` but leaves the legal ball count unchanged.
2. **Publish the score.** After commit, [the server](backend/server.js) sends the public `ball` event through [the hub](backend/hub.js). It also triggers [Web Push](backend/push.js) for eligible wicket alerts.
3. **Add commentary.** [The worker](backend/worker.js) leases the job, saves validated text and sends an `update` for the same `seq`. The browser patches that delivery without counting it twice.
4. **Recover missed play.** If the browser last confirmed ball 42 and receives 45, [the client](frontend/follow.js) requests the missing sequence over HTTP. It advances only through consecutive deliveries.

**Scaling out.** The [Render deployment](DEPLOY.md) uses one web instance. With multiple instances, each runs the same code against a shared replica set. The transaction checks when the next ball is due so competing timers cannot both claim the same tick. Redis or Valkey relays events between hubs. Each hub can recover missed balls from MongoDB.

[Data model and indexes](docs/ENGINEERING.md#architecture) · [Recovery behavior](#failure-and-recovery) · [Two-instance test](#redis-and-docker)

### Where AI helps

| Feature            | How it works                                                                                                                                  |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 🎙️ Commentary      | A template appears immediately. The worker can reuse a validated line or request a new one for that outcome.                                  |
| 📊 Match questions | Local patterns or a model identify the question. The server calculates the answer from recorded match facts and returns the sequence it used. |
| 📰 Innings recap   | The model can choose a headline from verified options. Stored scores supply the highlights.                                                   |
| 💬 Chat moderation | With a provider enabled, a failed moderation check returns HTTP 503. The message stays unpublished.                                           |

See [AI setup and quotas](AI.md) for provider selection, data sharing and fallback behavior.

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

[Implementation plan](PLAN.md) · [Engineering guide](docs/ENGINEERING.md) · [CI workflow](.github/workflows/verify.yml)

```text
krikbuzz-live/
├── frontend/
│   ├── main.jsx                  Match centre and interaction state
│   ├── client.js                 HTTP requests and local cache
│   ├── follow.js                 Socket, polling and ordered replay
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
├── shared/                       Stats, validation and public delivery fields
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

| If this happens                                             | What the fan sees                                                                                                                                 |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| WebSocket fails, stalls for 6.5 seconds or skips a sequence | HTTP backup catches up from the last confirmed sequence and retries the socket with backoff. A valid socket delivery stops polling.               |
| Server or database becomes unavailable                      | Signed public rounds keep the provisional scoreboard moving while the browser can reach a relay. Picks, chat and questions pause.                 |
| Device loses internet or neither relay responds             | The latest visible score stays on screen. The app retries without inventing deliveries.                                                           |
| Connection returns                                          | The app requests missing deliveries after its confirmed sequence. Offline viewing requires a previous online visit that cached the app and score. |
| Redis disconnects                                           | Each server repairs ball gaps from MongoDB. Clients refresh transient state after both broker connections recover.                                |
| AI is unavailable                                           | Validated prior lines or templates cover commentary. Known questions use computed facts. Configured moderation returns 503 when it cannot decide. |
| WebGL is unavailable                                        | A 2D view preserves filters and score access.                                                                                                     |

### Signed fallback for the demo

The normal server draws one result at a time. After a gap, an open browser with a recent confirmed ball can continue the simulation using [drand Quicknet](https://docs.drand.love/blog/2023/10/16/quicknet-is-live/). The [verifier](shared/beacon.js) checks the signature and round before the [browser](frontend/useContinuity.js) applies the cricket rules. Neither transport sends future outcomes. No new account or API key is required.

**Provisional means the score may change.** The first eligible public round falls 3.1 to 6.1 seconds after the previous delivery. Later rounds arrive every three seconds, plus network delay. The browser needs a secure context (HTTPS or localhost) and access to a relay. A disconnected device cannot fetch signed rounds. A first visit during an outage needs the app and a recent score cached in advance.

MongoDB remains authoritative. After an interruption the server verifies and records up to 120 missed rounds (about six minutes) per recovery. An open page can continue beyond this window as a clearly marked simulation. Those extra deliveries are not guaranteed to enter the official record. A client-only network failure or a missed in-flight delivery may also produce a different provisional score. Predictions, chat and questions pause during provisional play. Only committed deliveries can settle picks or trigger alerts.

## Command reference

Run commands from the repository root. Use `npm run` to print the current script list. You only need the quick start above to watch a local match.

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
- `test:outage` stops and restarts only the app and MongoDB instances it creates. It requires internet access for signed rounds. It checks separate and simultaneous server and database failures, provisional scores, exact delivery recovery and HTTP 503.
- Browser checks use an installed Edge browser by default. To use installed Chrome instead, set `$env:BROWSER_CHANNEL="chrome"` in PowerShell or `export BROWSER_CHANNEL=chrome` in Bash or Zsh before running them. Playwright Core does not install a browser for you.

### With the demo running in a second terminal

```sh
npm run verify:demo
node testing/public-deliveries.js
node testing/partition.js
npm run test:visuals
npm run test:accessibility
node testing/reconnect.js
node testing/smoke.js
node testing/smoke-push.js
node testing/hosted-fan.js
node testing/innings-audit.js
```

`node testing/public-deliveries.js` checks archived and recent HTTP results, socket replay and live fields against a running server. Set `BASE_URL` to check a hosted deployment.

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

| Variable                                                 | When to set it                                                                                                                          |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `MONGO_URI`                                              | Required for `npm start`. Use a replica set or Atlas URI with a database name such as `/krikbuzz`. The local demo supplies its own URI. |
| `PORT`                                                   | Defaults to 3000. Set another free port if necessary.                                                                                   |
| `REDIS_URL`                                              | Connect peer instances to a shared private Redis or Valkey service. Use the same MongoDB database for both.                             |
| `CF_ACCOUNT_ID`, `CF_API_TOKEN`                          | Set both for [Cloudflare Workers AI](AI.md). Leave both unset for local fallbacks.                                                      |
| `AI_KEY`, `AI_URL`, `AI_MODEL`                           | Alternative OpenAI-compatible provider. Review the provider’s costs before enabling.                                                    |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Stable Web Push credentials. Generate once and keep the private key on the server.                                                      |
| `TRUST_PROXY_HOPS`                                       | Set only for a verified proxy chain. Leave unset for direct local use.                                                                  |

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

| Method and path                                             | Purpose                                                                                                                               |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/health`, `GET /api/ready`                         | Process liveness and storage freshness with Redis status                                                                              |
| `POST /api/auth/signup`, `POST /api/auth/login`             | Signup accepts email, password of at least eight characters and name. Login accepts email and password. Both return a token and user. |
| `POST /api/auth/logout`, `POST /api/auth/logout-all`        | Revoke the current session or every session                                                                                           |
| `GET /api/matches`                                          | Snapshot, sequence and the open prediction window in `next`                                                                           |
| `GET /api/matches/demo/balls?since=42`                      | All balls after 42, optionally bounded by inclusive `through`                                                                         |
| `WS /ws?matchId=demo&since=42`                              | Replay missing deliveries in sequence, then follow live events                                                                        |
| `POST /api/matches/demo/predictions`                        | Send `innings`, `over` and `bucket`. Duplicate or locked picks return 409.                                                            |
| `GET /api/matches/demo/leaderboard`                         | Up to 100 ranked fans                                                                                                                 |
| `GET /api/matches/demo/chat`, `POST /api/matches/demo/chat` | Read recent chat or post `text` of up to 300 characters                                                                               |
| `POST /api/matches/demo/ask`                                | Send `question` and optionally `innings` for historical answers                                                                       |
| `POST /api/matches/demo/simulate`                           | Admin-only delivery                                                                                                                   |

Only contiguous `ball` messages advance the cursor. Apply `update` patches to existing sequences. Invalid cursors return HTTP 400 or WebSocket close code 1008. The app initially requests 40 balls and retains the latest 60 in the browser.

### Read a match from the terminal

With the local demo running, try these requests in Bash or Zsh. They work without an account.

```sh
curl -sS http://localhost:3000/api/matches
curl -sS "http://localhost:3000/api/matches/demo/balls?since=0&through=6"
curl -sS http://localhost:3000/api/matches/demo/ask \
  -H "Content-Type: application/json" \
  -d '{"question":"Who is the top scorer?"}'
```

The first response is an array. Its first item contains the current `score`, `seq` and next prediction window. The second request returns up to six **deliveries**, which can include extras. The answer to the third request includes its own `innings` and `seq` because play may have moved on since the snapshot.

### Local administrator setup

Signup always creates a fan. To test admin features on a local demo you own, sign up first and connect using an installed MongoDB Shell. Confirm the database and replace the placeholder with your verified local account.

```sh
mongosh "mongodb://127.0.0.1:27177/krikbuzz?directConnection=true"
```

```js
db.users.updateOne(
  { email: "verified@example.org" },
  { $set: { role: "admin" } },
);
```

Check that one account matched. Sign out and sign back in. Session tokens expire after seven days and are stored as digests on the server.

## Troubleshooting

| Symptom                                | What to check                                                                                                                                                                                         |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci` or first boot stalls          | Verify Node and npm versions, free disk space and access to the npm registry and MongoDB binary download.                                                                                             |
| Port already in use                    | Stop the earlier demo with Ctrl+C and wait for MongoDB to exit before restarting. Changing `PORT` moves only the web server. All local demo checkouts share MongoDB port 27177. Keep `.data/` intact. |
| UI missing or outdated                 | Run `npm run build` in the repository root and reload online.                                                                                                                                         |
| Health works but readiness returns 503 | Check the replica set, database path, credentials and Atlas IP access list. Retry after the service reconnects.                                                                                       |
| Browser executable missing             | Install Edge or select installed Chrome with `BROWSER_CHANNEL`.                                                                                                                                       |
| AI or push unavailable                 | Check the relevant variables, restart the app and review [AI.md](AI.md) or [DEPLOY.md](DEPLOY.md).                                                                                                    |

For more detail see [engineering checks and limitations](docs/ENGINEERING.md#original-checklist-audit) and [CI runs](https://github.com/Mayank2142/Krikbuzz-Live-a-live-cricket-match-centre-with-AI/actions).

## Firebase sign-in and reset

Enable Email/Password under Firebase Authentication, then set `FIREBASE_API_KEY` in the server environment and restart. Use a dedicated project with an API key restricted to Identity Toolkit. [Firebase authentication REST reference](https://firebase.google.com/docs/reference/rest/auth). The server sends new signup and Firebase login credentials to Firebase over HTTPS, checks the returned user ID and issues the usual Krikbuzz session. Firebase accounts can request a reset email from Sign in. Existing local accounts keep their local password and cannot use Firebase reset. After a password reset, sign in with the new password to invalidate earlier Krikbuzz sessions. Until then existing sessions can remain active. Use Sign out everywhere in settings for immediate revocation while signed in.

To test the entire reset flow without sending mail, start a disposable Firebase Authentication emulator for project demo-krikbuzz on localhost port 19099 and run `node testing/firebase-emulator.js`. The test uses isolated MongoDB and never contacts a production identity service. GET /api/auth/provider reports whether a key is configured, without returning the key.

Run `node testing/account-ui.js` against a running demo to check the compact mobile layout. Speech recognition availability depends on the browser and language. Match answers are in English.

## Floodlight Six

![Google Chrome preview of the playable stadium](docs/floodlight.png)

Choose **Play Cricket** in the match navigation or open [the standalone HTML file](frontend/public/game/index.html) locally. It runs without a build. Chrome needs WebGL and network access to the pinned Three.js 0.160.0 script on jsDelivr. Three.js is MIT licensed. All game models, uniforms, billboards, crowd textures and sound effects are generated in the HTML. No downloaded game assets are required.

- **Practice** starts in batting mode. Open the sliders button for setup, select a team and player, choose difficulty and start a Super Over or a 2, 5 or 10 over match. The opponent plays the other innings. The selected name labels your personal statistics.
- **Batting** uses tap, click or Space in the mint timing band. Try a pull for short balls, cut outside off, or defend to reduce risk. Fours and sixes replay automatically unless reduced motion is selected.
- **Bowling** uses line, length, speed and type selected before the next run-up. Time the release on the meter. Repeated deliveries become easier for the computer to read.
- Pause, restart, mute or use fullscreen on supported browsers. Low graphics limits pixel density. Standalone practice stores no data on the match server.
- **3D demo** lazily opens the spectator renderer. It receives ordered recorded deliveries from the match centre. The paths and field placements are illustrative. Generic simulation wickets have no recorded dismissal type. The replay shows its own score while catching up. The official demo score remains independent of playable results.

### Current matches

Open **Current matches** for real scorecards from CricketData.org. Add `CRICKETDATA_API_KEY` to the local `.env` or the Render service environment. The shared MongoDB cache reserves at most one attempt every 16 minutes. One deployment makes at most 90 attempts per 24 hours, including failed attempts. A local demo with a separate database has its own cache. Use separate provider keys or enable fetching in one instance at a time to stay within one key’s quota.

The provider may publish delayed updates. The tab shows when Krikbuzz fetched the scorecard and keeps the last available data during interruptions. The `currentMatches` endpoint supplies innings scores. Demo play and the separate ball-by-ball adapter have their own data.

### External data

The demo always remains a simulation. **External feed** shows a separate read-only match. To connect your licensed provider, set `CRICKET_FEED_URL` to an HTTPS endpoint returning the format below. Set `CRICKET_FEED_TOKEN` only if it requires a bearer token. Leave both unset for the free demo. These variables belong on the server. Never use frontend environment variables for credentials.

The adapter requests `?since=0` for an initial snapshot, then asks for subsequent deliveries by sequence every 5.1 seconds while open. Supply up to 250 consecutive deliveries per response, with increasing stable sequence numbers, Unix milliseconds, cumulative score and text commentary. A provider with a different schema needs a translation layer. Example fixture data follows.

```json
{
  "name": "Fixture A vs Fixture B",
  "balls": [
    {
      "seq": 1,
      "time": 1770000000000,
      "kind": 1,
      "runs": 1,
      "score": { "runs": 1, "wickets": 0, "overs": "0.1" },
      "batter": "Batter A",
      "bowler": "Bowler B",
      "commentary": "Single to midwicket."
    }
  ]
}
```

Supported kinds include numerical 0, 1, 2, 3, 4, 6 and the strings W, Bowled, Caught, Run out, LBW, Stumped, Wd, Nb, Bye and Leg bye. The server sorts, deduplicates and rejects gaps. Data older than 45 seconds is marked delayed. No upstream data is used for demo predictions, chat or AI.

### Verification and deployment

Run these commands after `npm ci`. The last command needs a running `npm run demo` in another terminal.

```sh
npm run build
node testing/game.js
node testing/game.js --hosted --watch
node --test testing/external.test.js testing/recovery-window.test.js testing/rejoin.test.js testing/vapid.test.js
node testing/stadium.js
```

For Render, use the existing free Docker service and [deployment guide](DEPLOY.md). Deploy the tested commit manually. Check `/api/health`, `/api/ready` and `/game/index.html`. Keep VAPID keys stable across builds. The server verifies that the private key derives the configured public key. When rotating a pair, re-enable alerts on each device. Free hosting can take time to wake and replay signed outage rounds.
