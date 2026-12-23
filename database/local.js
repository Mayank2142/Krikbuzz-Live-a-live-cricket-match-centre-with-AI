import { MongoMemoryReplSet } from "mongodb-memory-server";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
await mkdir(".data", { recursive: true });
const mongo = await MongoMemoryReplSet.create({
  instanceOpts: [{ dbPath: resolve(".data"), port: 27177 }],
  replSet: { count: 1, storageEngine: "wiredTiger" },
  binary: { version: "7.0.24" },
});
process.env.MONGO_URI = mongo.getUri("krikbuzz");
await import("../backend/server.js");
