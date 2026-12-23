import {
  resultsStore,
  balls,
  jobs,
  deliveriesThrough,
} from "../database/db.js";
import { enrich, provider } from "./ai.js";
export function worker(emit) {
  let running = 0;
  async function processOne() {
    if (running >= 3) return;
    running++;
    try {
      const job = await jobs.findOneAndUpdate(
        { due: { $lte: Date.now() } },
        { $set: { due: Date.now() + 60000 }, $inc: { attempt: 1 } },
        { sort: { due: 1 } },
      );
      if (!job) return;
      const filter = { matchId: "demo", seq: job._id };
      const b = await balls.findOne(filter);
      if (!b) return;
      let done = b.commentarySource === "ai";
      await enrich(
        b,
        async (patch) => {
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
      running--;
    }
  }
  return processOne;
}
