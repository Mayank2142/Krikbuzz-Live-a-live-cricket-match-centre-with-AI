# Deployment and verification

## Public deployment and evaluation

### Hackathon readiness check

The Chrome audit on revision `e55baeb` verified 50 WebSocket clients and 200 delivery timings. The median was 150 ms, the 95th percentile was 188 ms, and the maximum was 194 ms. The audited innings contained 128 deliveries, 104 legal balls, and a final score of 219 all out. Every delivery had validated cached AI commentary. The innings recap recorded three highlights and used a computed headline.

Chrome matched 25 CricketData scorecards to the API and recovered saved real and demo scores after an offline reload. The simulator replayed missed deliveries in sequence when the connection returned. The real background wicket notification had already passed a separate Chrome check with the match tab closed.

### Initial public checks

[Open the live match](https://krikbuzz-live-t0rm.onrender.com). The initial public measurements below were recorded on application revision `02b06a5`. See the [connection fallback guide](docs/ENGINEERING.md#connection-fallback) for subsequent recovery behavior. The existing Singapore web and Key Value services use free plans. The active Atlas free cluster uses a dedicated user scoped to the application database and cluster. Its access list includes the two shared Render egress ranges. The application needs the private environment values on Render. Never put them in repository files.

| Area | Observed on the public service |
| --- | --- |
| Readiness | Frontend assets, manifest, worker, health, ready, matches, history, leaderboard and chat returned 200. Redis reported connected. |
| M1 | Synthetic fan signup, login, blocked admin simulation, session revocation and unauthorized access checks passed. Successful admin simulation is covered in the isolated contract suite. |
| M2 | Innings 1 finished at 263/9 with 146 deliveries and 120 legal balls. Cumulative runs, wickets, overs, run rate and the three-second interval check passed throughout that innings. |
| M3 | 50 WebSockets, 200 live timings after initial delivery. Median 80 ms, p95 121 ms, p99 135 ms, maximum 136 ms. A separate reconnect replayed three missed balls followed by two live balls with a maximum interval of 2,445 ms. |
| M4 | A synthetic pick rejected a duplicate and settled against six legal deliveries. The points matched the public leaderboard. The synthetic fan and result remain in the database. |
| M5 | Public chat history, unauthenticated denial and HTTP 422 for blocked text passed. Successful message delivery and the rolling limit were tested on isolated instances. |
| M6 and G2 | All 146 deliveries had one commentary line, 49 generated and 97 reused from validated AI output. The AI headline had three highlights. Top scorer matched the stored sequence and a prediction question was refused. A separate 50-client check verified commentary persistence and mobile rendering. |
| M7 and bonus | Six views across eight widths, accessibility scans, 3D and fallback rendering, and offline reload at 320, 390 and 1280 pixels passed. English and Hindi speech and closed-tab notifications used simulated browser events. |
| G1 | Public deployment uses one instance. Two-instance Redis fan-out, cross-server rate limiting and reconnect replay are verified separately by the scale test in CI. |

For repeat checks set `BASE_URL` to the link above without a trailing slash. Run `node testing/deployed.js`, `npm run test:scale`, `npm run test:realtime`, `node testing/innings-audit.js`, `npm run verify:demo`, `npm run test:accessibility` and `npm run test:visuals`. The innings audit needs a completed summary. The authenticated test below creates persistent test data.

These measurements cover a warm instance and a small sample. Sleep, cold starts, network distance, device permissions and database growth can affect future results. Monitor the free Atlas storage limit as the delivery history grows.

### Signed provisional play

Revision `e805a36` ran on the existing Render Free service. The hosted browser test advanced its device clock by ten minutes and blocked only that browser's connection to the app. The confirmed cursor stayed at 4440 while two signed provisional deliveries appeared. After reconnect the browser matched stored sequence 4443. Public replay and field checks passed through 4446. The test did not interrupt other fans.

For 50 connected sockets and four live deliveries each, the conservative estimated median / p95 / maximum were 221 / 347 / 350 ms. The test samples the server clock from the no-store health response header and uses a lower bound on client-minus-server clock offset. Check sample and offset logs before comparing across deployments. The JSON health contract is unchanged.

Server loss, database loss and simultaneous loss were exercised on disposable infrastructure. Two provisional deliveries per drill matched the recovered round numbers and outcomes. Those checks need an accessible Quicknet relay. See [failure and recovery](README.md#failure-and-recovery) for replay limits and the difference between a service outage and an isolated client.

### Previous release with confirmed deliveries only

Render Free deployed `ab1bc8d`. The public check inspected the first ten historical deliveries, HTTP and WebSocket replay of 1507 through 1509, and live deliveries 1510 through 1512. No upcoming results or scheduler fields were returned. Reload previously open tabs to replace the old client. The server ignores old plans and draws each delivery individually.

An initial latency assertion failed without recording individual timings. The revised check verifies sequence continuity from connection setup and times four new balls after all 50 sockets open. Across two warm public runs (200 observations each), median / maximum delays were 142 / 153 ms and 84 / 251 ms. Both runs confirmed commentary persistence and mobile rendering. These samples cannot establish why the earlier assertion failed.

### Earlier recovery release

On revision `0a4c741`, all 200 measured samples across 50 public sockets arrived within 120 ms (median 86 ms). A second 50-client AI run had a maximum of 529 ms. Reconnect replayed three balls followed by two live deliveries with a maximum gap of 2,301 ms. In this superseded release only, an isolated browser lost connectivity after sequence 947, showed buffered deliveries 948 and 949, and reconciled both scores against hosted history. The completed eighth innings contained 99 deliveries, 86 legal balls, 13 generated lines and 86 validated reused lines. All three highlights were present.

The authenticated hosted test, both simulated voice languages, 3D and 2D rendering, offline reload, accessibility checks and a simulated notification passed. Forced server, database and Redis outages ran on disposable local infrastructure. Chat rate limiting, cross-instance delivery and authorized admin simulation were verified in isolation. No public service was deliberately stopped.

## Provisioning a separate environment

The [Render blueprint](render.yaml) prepares one free Docker web service and one free private Render Key Value service in Singapore. It leaves AI credentials unset and disables automatic code deployments. The existing deployment was provisioned manually. Do not reapply this blueprint to the same workspace. Review any charges before applying and stop if a paid plan is required. See [Render free limits](https://render.com/docs/free).

1. Choose a free Atlas M0 cluster if available. Create a separate database user with readWrite only on krikbuzz. Restrict ingress to your hosting egress IPs or private network. Set MONGO_URI including /krikbuzz before the query string. The blueprint injects REDIS_URL over the private network. Only one free Key Value instance is allowed per workspace. If occupied, stop and review the existing setup. Do not share its Pub/Sub channel with other environments.
2. Follow [Cloudflare Workers AI setup](AI.md) to enable the free integration with CF_ACCOUNT_ID and CF_API_TOKEN as secret environment variables. Leave AI credentials unset to keep local fallbacks.
3. Run node backend/create-push.js once if VAPID credentials are absent. Copy all three VAPID settings from .env into the hosting secret store. Keep the same key pair across releases. Use a public contact URL or mailto address for VAPID_SUBJECT. Never commit .env. Use a signed-in browser over HTTPS, enable the bell, close the tab and verify a wicket alert. Disable with the bell on the same device. Delivery depends on browser and OS permissions.
4. Connect this GitHub repository via the host dashboard. Review the plan and secrets. Enable WebSocket forwarding and protect authentication and AI routes at the edge. Set TRUST_PROXY_HOPS only after verifying the exact proxy chain and excluding shorter routes to the app. The readiness check at /api/ready requires recent simulator activity in MongoDB. Health at /api/health is a liveness check. Keep prior images for rollback.
5. After deployment set BASE_URL to the HTTPS origin without a trailing slash and run node testing/scale.js and node testing/smoke.js. The remote load probe opens 50 sockets, checks five consecutive sequences and times four live deliveries each. Synchronize client and server clocks. A single load-balanced URL cannot prove replica distribution. The free service uses one replica. Use the local test below for two replicas. Confirm private chat moderation and notification behavior using a dedicated test account.

## Free-tier limits

Render can spin down the web service after 15 minutes without inbound traffic. The simulator pauses while asleep and resumes from MongoDB on startup. This cannot guarantee continuous deliveries or sub-second cold starts. Free Key Value can lose data on restart. Only transient notifications use Redis. MongoDB retains the ball history and user data. Monitor database storage as the delivery log grows.

## Reproduce locally

Run npm ci, npm run build and npm test. To exercise two Node processes and Redis, start a dedicated test broker with the command below, then run node testing/scale.js with BASE_URL unset. The script creates a temporary MongoDB replica set, verifies cross-instance chat and compares sequences across both processes. Stop the broker afterwards.

```sh
docker run -d --rm --name krikbuzz-verification-redis -p 127.0.0.1:16379:6379 redis:7-alpine
node testing/scale.js
docker stop krikbuzz-verification-redis
docker build -t krikbuzz:local .
```

Use npm run demo for local browser tests. The container requires an externally accessible replica set. The demo and tests use development dependencies excluded from the runtime image.



## Live feed and notification checks

With the demo running and Cloudflare configured, run npm run check:feed. It opens 50 WebSockets and a mobile Edge window. It verifies ordered deliveries, measures live ball latency after the first message, and compares a commentary update against HTTP replay and the rendered feed. Use BASE_URL to target the deployed service and synchronize clocks before measuring remote latency.

Run node testing/smoke-push.js to close the test tab and exercise the installed service worker with a synthetic wicket. It intercepts the notification and click actions inside an isolated Edge context. This tests the service worker logic only. Verify actual background delivery separately on an opted-in device.

## Existing Render services

The web service krikbuzz-live and the private Key Value service krikbuzz-events were created manually on the Singapore free tier. Avoid applying the blueprint again to the same workspace. The public Git repository connection requires manual deploys for later commits.

For an authenticated check, set BASE_URL to the Krikbuzz Render origin and CREATE_TEST_FAN=yes, then run `node testing/hosted-fan.js`. This creates a synthetic fan and a visible prediction, retries closed windows or void picks, sends a blocked moderation fixture, verifies Q&A against stored history, checks points and revokes all test sessions. It leaves the account and results in the database. Without BASE_URL it runs locally.

Run node testing/deployed.js to check https://krikbuzz-live-t0rm.onrender.com or set BASE_URL for another deployment. The probe checks the frontend bundle, manifest, service worker, process health, database readiness, WebSocket and replay. Exit code 2 means the match is unavailable even though the web process is responding. Run the 50-client and reconnect checks only after readiness passes.

For the first deployment, get the service network ranges from Render Connect > Outbound IP Addresses. Set the Atlas access list to those ranges and configure a dedicated database user with readWrite on krikbuzz only. Add MONGO_URI and the internal REDIS_URL alongside the AI and VAPID credentials in the web service environment. Save and restart the service. Do not commit secret values or expose them in frontend settings.
