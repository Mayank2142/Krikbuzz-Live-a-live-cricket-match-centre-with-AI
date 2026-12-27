# Free AI setup

Krikbuzz calls Cloudflare Workers AI from the Node server. The React client receives only the results. No Cloudflare hosting migration is required.

1. Sign in at [Cloudflare](https://dash.cloudflare.com/) and select your account. Keep Workers on the Free plan.
2. Open **Workers AI** and choose **Use REST API**. Select **Create a Workers AI API Token**, review the account and permissions, then **Create API Token** and **Copy API Token**. Copy **Account ID** from the same setup page. Follow the [official instructions](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) if using a custom token.
3. Add both entries to the ignored .env in the project root. Preserve VAPID settings. Never use a Global API Key or a VITE_ prefix.

```dotenv
CF_ACCOUNT_ID=your_32_character_account_id
CF_API_TOKEN=your_workers_ai_token
```

4. Run npm run check:ai to test live moderation, Q&A, commentary and an innings headline with synthetic data. This consumes up to eighteen model requests. Restart the Node process to load the credentials. For a future Render deployment set the same two environment variables in the web service dashboard. The blueprint contains no AI secrets.
5. Without both Cloudflare variables the existing generic AI_KEY configuration is available. Leave all three unset for local templates. Setting only one Cloudflare variable fails startup to avoid accidentally routing data elsewhere.

## What the free plan covers

Common questions such as “Who is the top scorer?” and “What’s the current score?” use match data directly. This keeps the free AI allowance available for commentary, moderation, and questions that need classification.

If the provider rejects the credentials with HTTP 401 or 403, the process pauses new AI requests for 15 minutes. Stored scores and validated commentary remain available. When a moderation decision is unavailable, chat returns HTTP 503 and the message is left unpublished.

The server uses @cf/meta/llama-3.3-70b-instruct-fp8-fast via the [chat completions API](https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/). [Workers Free](https://developers.cloudflare.com/workers-ai/platform/pricing/) includes 10,000 Neurons daily. Token usage determines Neurons. Stay on Free to avoid paid overages.

The app limits new model calls per UTC day across API instances sharing a MongoDB database to 210 commentary requests, 20 headlines, 150 question classifications and 220 moderation checks. The API checks a persistent shared counter in addition to process-local limits. Standalone verification scripts use independent counters. They do not enforce an account-wide spending limit. Check Cloudflare usage, especially with other applications on the same account.

The worker looks up previously generated lines in MongoDB by delivery outcome and batter (outcome alone for team extras). It validates the text against the current delivery before reuse. The source is ai for original model lines, ai-cache for reused lines and ai-template for the immediate fallback. Fresh jobs have priority over pending replay work. A cache miss during provider downtime or quota exhaustion retains the original fallback. The AI selects an innings headline from phrases built from the verified team and outcome. Invalid headlines fall back to a computed title. The summary source indicates ai or template. Stored scores supply all three highlights. Detailed questions about overs, partnerships, extras, dismissals or boundaries use the same delivery cursor as the score. Inconsistent totals cause a refusal. General questions can reuse a classification. Each answer uses fresh match data. Repeated questions and classifications stay in process memory until reset. Chat, questions and match facts go to Cloudflare when enabled. The model cache excludes chat.

When limits are reached or the provider fails, the live feed retains immediate template commentary and Q&A uses local patterns. Configured chat fails closed with HTTP 503 if moderation cannot run. Quota errors pause outbound calls for at least a minute. Offline tests use mocked responses and do not certify live model quality.


## Immediate commentary

The simulator commits a pending job alongside every ball. Up to three jobs run per instance, with a one-minute lease and up to two retries for missing commentary. The first WebSocket delivery includes a reviewed Cloudflare-generated line selected by delivery outcome, with the actual batter inserted for legal balls. The nine source phrases are in backend/commentary.json. To regenerate them using nine live calls, run node --env-file=.env testing/generate-commentary.js and review the changes before committing. The field commentarySource distinguishes ai-template from asynchronous ai updates. Identical requests may reuse previous model output. This design avoids waiting for a fresh model request per ball. The latest completed innings summary is available from GET /api/matches/demo/summary even after its last ball leaves the visible feed.
