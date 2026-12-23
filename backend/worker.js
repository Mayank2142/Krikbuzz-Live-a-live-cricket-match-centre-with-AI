import {
  resultsStore,
  balls,
  jobs,
  deliveriesThrough,
} from "../database/db.js";
import { enrich, provider } from "./ai.js";
export function worker(emit) {
  let live = 0,
    recovering = false;
  async function processOne(seq) {
    // Reserve a recovery lane so neither fresh work nor a backlog can starve.
    const fresh = Number.isSafeInteger(seq);
    if (fresh ? live >= 2 : recovering) return;
    if (fresh) live++;
    else recovering = true;
    try {
      const job = await jobs.findOneAndUpdate(
        { ...(fresh ? { _id: seq } : {}), due: { $lte: Date.now() } },
        { $set: { due: Date.now() + 60000 }, $inc: { attempt: 1 } },
        { sort: { due: 1 } },
      );
      if (!job) return;
      const filter = { matchId: "demo", seq: job._id };
      const b = await balls.findOne(filter);
      if (!b) {
        await jobs.deleteOne({ _id: job._id });
        return;
      }
      // Match exactly the facts passed to the model. Extras have no batter.
      const prior = await balls.findOne(
        {
          matchId: b.matchId,
          commentarySource: "ai",
          result: b.result,
          ...(b.legal ? { batter: b.batter } : {}),
        },
        { projection: { commentary: 1 } },
      );
      let done = false;
      await enrich(
        b,
        async (patch) => {
          // A retry after the original write must preserve the reusable source.
          if (
            patch.commentarySource === "ai-cache" &&
            b.commentarySource === "ai" &&
            b.commentary === patch.commentary
          )
            patch.commentarySource = "ai";
          await balls.updateOne(filter, { $set: patch });
          if (patch.summary && b.innings % 2 === 0)
            await resultsStore.updateOne(
              { _id: b.seq },
              { $set: { summary: patch.summary } },
            );
          emit({ type: "update", seq: b.seq, ...patch });
          if (patch.commentary) done = true;
        },
        b.score.ended ? await deliveriesThrough(b.innings, b.seq) : null,
        prior?.commentary,
      );
      if (!done && provider !== "local" && job.attempt < 2)
        await jobs.updateOne(
          { _id: b.seq },
          { $set: { due: Date.now() + 5000 * (job.attempt + 1) } },
        );
      else await jobs.deleteOne({ _id: b.seq });
    } catch (e) {
      console.warn("Enrichment failed", e.name);
    } finally {
      if (fresh) live--;
      else recovering = false;
    }
  }
  return processOne;
}
