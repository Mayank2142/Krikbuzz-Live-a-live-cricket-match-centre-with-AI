import test from "node:test";
import assert from "node:assert/strict";
import { cricketScores } from "../backend/cricketdata.js";
test("concurrent visitors, restart and provider failure share one quota", async () => {
  let doc = {},
    count = 0;
  const store = {
    async updateOne(q, u) {
      Object.assign(doc, u.$set);
    },
    async findOneAndUpdate(q, u) {
      if (doc.nextAt > Date.now()) return null;
      Object.assign(doc, u.$set);
      return doc;
    },
    async findOne() {
      return doc;
    },
  };
  const upstream = async () => {
    if (++count > 1) throw Error("Unavailable");
    return Response.json({
      status: "success",
      data: [
        {
          id: "m",
          name: "Test",
          status: "In progress",
          matchStarted: true,
          matchEnded: false,
          score: [{ inning: "A", r: 32, w: 2, o: 3.4 }],
        },
      ],
    });
  };
  let result;
  const res = {
    set() {},
    status() {
      return this;
    },
    json(x) {
      result = x;
    },
  };
  const read = () => cricketScores(store, "fixture", upstream)({}, res);
  await Promise.all(Array.from({ length: 50 }, read));
  assert.equal(count, 1);
  assert.equal(result.matches[0].scores[0].runs, 32);
  doc.nextAt = 0;
  doc.result.fetchedAt -= 10000;
  await read();
  await read();
  assert.equal(count, 2);
  assert.ok(result.delayed);
});
