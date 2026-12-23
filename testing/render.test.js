import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "yaml";

test("Render demo uses free compute, private Redis and no AI credentials", () => {
  const { services, databases } = parse(readFileSync("render.yaml", "utf8"));
  assert.equal(databases, undefined);
  assert.equal(services.length, 2);
  const web = services.find((s) => s.type === "web");
  const redis = services.find((s) => s.type === "keyvalue");
  for (const service of services) assert.equal(service.plan, "free");
  assert.equal(web.numInstances ?? 1, 1);
  assert.equal(web.autoDeployTrigger, "off");
  assert.equal(web.region, redis.region);
  assert.deepEqual(redis.ipAllowList, []);
  const env = Object.fromEntries(web.envVars.map((v) => [v.key, v]));
  assert.equal(env.AI_KEY, undefined);
  assert.equal(env.MONGO_URI.sync, false);
  assert.equal(env.VAPID_PRIVATE_KEY.sync, false);
  assert.deepEqual(env.REDIS_URL.fromService, {
    type: "keyvalue",
    name: redis.name,
    property: "connectionString",
  });
});
