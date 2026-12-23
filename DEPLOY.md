# Deployment and verification

## Provisioning

The [Render blueprint](render.yaml) prepares one free Docker web service and one free private Render Key Value service in Singapore. It leaves AI credentials unset and disables automatic code deployments. No services have been provisioned by this change. Review any charges before applying and stop if a paid plan is required. See [Render free limits](https://render.com/docs/free).

1. Choose a free Atlas M0 cluster if available. Create a separate database user with readWrite only on krikbuzz. Restrict ingress to your hosting egress IPs or private network. Set MONGO_URI including /krikbuzz before the query string. The blueprint injects REDIS_URL over the private network. Only one free Key Value instance is allowed per workspace. If occupied, stop and review the existing setup. Do not share its Pub/Sub channel with other environments.
2. Leave AI_KEY unset for the free demo. Templates, local intent matching and basic filtering remain available. Only after separate budget approval, supply an OpenAI-compatible AI_KEY in the host secret manager. Change AI_URL and AI_MODEL together for other providers. The demo calls the model every delivery, roughly 35,000 calls per day before questions and moderation. Set a provider budget and quotas first. A configured but unavailable provider fails chat closed. For a local check add credentials to ignored .env and run node --env-file=.env check-ai.js. This makes six real requests and can incur charges.
3. Run node create-push.js once if VAPID credentials are absent. Copy all three VAPID settings from .env into the hosting secret store. Keep the same key pair across releases. Use a public contact URL or mailto address for VAPID_SUBJECT. Never commit .env. Use a signed-in browser over HTTPS, enable the bell, close the tab and verify a wicket alert. Disable with the bell on the same device. Delivery depends on browser and OS permissions.
4. Connect this GitHub repository via the host dashboard. Review the plan and secrets. Enable WebSocket forwarding and protect authentication and AI routes at the edge. Set TRUST_PROXY_HOPS only after verifying the exact proxy chain and excluding shorter routes to the app. The readiness check at /api/ready requires recent simulator activity in MongoDB. Health at /api/health is a liveness check. Keep prior images for rollback.
5. After deployment set BASE_URL to the HTTPS origin without a trailing slash and run node scale.js and node smoke.js. The remote load probe opens 50 sockets, checks five consecutive sequences and times four live deliveries each. Synchronize client and server clocks. A single load-balanced URL cannot prove replica distribution. The free service uses one replica. Use the local test below for two replicas. Confirm private chat moderation and notification behavior using a dedicated test account.

## Free-tier limits

Render can spin down the web service after 15 minutes without inbound traffic. The simulator pauses while asleep and resumes from MongoDB on startup. This cannot guarantee continuous deliveries or sub-second cold starts. Free Key Value can lose data on restart. Only transient notifications use Redis. MongoDB retains the ball history and user data. Monitor database storage as the delivery log grows.

## Reproduce locally

Run npm ci, npm run build and npm test. To exercise two Node processes and Redis, start a dedicated test broker with the command below, then run node scale.js with BASE_URL unset. The script creates a temporary MongoDB replica set, verifies cross-instance chat and compares sequences across both processes. Stop the broker afterwards.

```sh
docker run -d --rm --name krikbuzz-verification-redis -p 127.0.0.1:16379:6379 redis:7-alpine
node scale.js
docker stop krikbuzz-verification-redis
docker build -t krikbuzz:local .
```

Use npm run demo for local browser tests. The container requires an externally accessible replica set. The demo and tests use development dependencies excluded from the runtime image.


