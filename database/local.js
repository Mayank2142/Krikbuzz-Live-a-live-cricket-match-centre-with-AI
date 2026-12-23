import { MongoMemoryReplSet } from "mongodb-memory-server";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { createServer } from "node:net";
import { once } from "node:events";

// Replica members persist their address. Avoid silently selecting a random
// port when a different checkout is already running.
const port = 27177;
const probe = createServer();
try {
  probe.listen(port, "127.0.0.1");
  await once(probe, "listening");
} catch (error) {
  if (error.code !== "EADDRINUSE") throw error;
  throw new Error(`Local MongoDB port ${port} is busy. Stop the other demo with Ctrl+C before restarting.`);
} finally {
  if (probe.listening) await new Promise(resolve => probe.close(resolve));
}
await mkdir(".data", { recursive: true });
const mongo = await MongoMemoryReplSet.create({
  instanceOpts: [{ dbPath: resolve(".data"), port }],
  replSet: { count: 1, storageEngine: "wiredTiger" },
  binary: { version: "7.0.24" },
});
process.env.MONGO_URI = mongo.getUri("krikbuzz");
await import("../backend/server.js");
