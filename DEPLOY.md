# Deployment and verification

## Provisioning

The [Render blueprint](render.yaml) prepares one free Docker web service and one free private Render Key Value service in Singapore. It leaves AI credentials unset and disables automatic code deployments. No services have been provisioned by this change. Review any charges before applying and stop if a paid plan is required. See [Render free limits](https://render.com/docs/free).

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

With the demo running and Cloudflare configured, run npm run check:feed. It opens 50 WebSockets and a mobile Edge window. It verifies ordered deliveries, measures live ball latency after the first message, and compares a commentary update against HTTP replay and the rendered feed. Use BASE_URL to target a future deployed service and synchronize clocks before measuring remote latency.

Run node testing/smoke-push.js to close the test tab and exercise the installed service worker with a synthetic wicket. It intercepts the notification and click actions inside an isolated Edge context. This tests the service worker logic only. Verify actual background delivery separately on an opted-in device.

## Existing Render services

The web service krikbuzz-live and the private Key Value service krikbuzz-events were created manually on the Singapore free tier. Avoid applying the blueprint again to the same workspace. The public Git repository connection requires manual deploys for later commits.

For an authenticated check, set BASE_URL to the Krikbuzz Render origin and CREATE_TEST_FAN=yes, then run `node testing/hosted-fan.js`. This creates a synthetic fan and a visible prediction, retries closed windows or void picks, sends a blocked moderation fixture, verifies Q&A against stored history, checks points and revokes all test sessions. It leaves the account and results in the database. Without BASE_URL it runs locally.

Run node testing/deployed.js to check https://krikbuzz-live-t0rm.onrender.com or set BASE_URL for another deployment. The probe checks the frontend bundle, manifest, service worker, process health, database readiness, WebSocket and replay. Exit code 2 means the match is unavailable even though the web process is responding. Run the 50-client and reconnect checks only after readiness passes.

For the first deployment, get the service network ranges from Render Connect > Outbound IP Addresses. Set the Atlas access list to those ranges and configure a dedicated database user with readWrite on krikbuzz only. Add MONGO_URI and the internal REDIS_URL alongside the AI and VAPID credentials in the web service environment. Save and restart the service. Do not commit secret values or expose them in frontend settings.
