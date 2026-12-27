import { useState, useEffect, useRef } from "react";
import { play } from "../backend/game.js";
import { firstRound, release, outcome, limitRounds } from "../shared/beacon.js";

// Keep the provisional branch separate from the verified MongoDB cursor.
// A missing in-flight delivery or a client-only partition can change the anchor.
export function useContinuity(anchor) {
  const cachedSeq = useRef(anchor?.seq);
  const [branch, setBranch] = useState(null);
  const seq = anchor?.seq,
    time = anchor?.time;
  useEffect(() => {
    if (
      !seq ||
      !Number.isSafeInteger(time) ||
      (seq === cachedSeq.current && Date.now() - time > limitRounds * 3000)
    )
      return;
    const controller = new AbortController();
    // Use elapsed time since receipt. Phone clock changes cannot shorten the gap.
    const received = performance.now();
    const now = () => time + Math.floor(performance.now() - received);
    let timer,
      latest = anchor,
      rows = [],
      attempts = 0;
    const continuing =
      anchor.outageRound &&
      anchor.recoveryCount < limitRounds &&
      release(anchor.outageRound + 1) <= time;
    let round = continuing ? anchor.outageRound + 1 : firstRound(time);
    let count = continuing ? anchor.recoveryCount : 0;
    const publish = (waiting = false) =>
      setBranch({ seq, time, rows, waiting, extended: count > limitRounds });
    function schedule() {
      const delay = Math.max(0, release(round) - now());
      timer = setTimeout(draw, Math.min(30000, delay));
    }
    async function draw() {
      if (controller.signal.aborted) return;
      if (release(round) > now()) {
        schedule();
        return;
      }
      try {
        const event = await outcome(round, controller.signal, fetch, now());
        if (controller.signal.aborted) return;
        latest = {
          ...play(latest.score, latest.seq + 1, event),
          time: release(round),
          outageRound: round,
          provisional: true,
        };
        rows = [latest, ...rows].slice(0, 60);
        count++;
        round++;
        attempts = 0;
        publish();
        schedule();
      } catch {
        if (controller.signal.aborted) return;
        publish(true);
        timer = setTimeout(
          draw,
          Math.min(8000, 600 * 2 ** Math.min(4, attempts++)),
        );
      }
    }
    timer = setTimeout(schedule, 3100);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [seq, time]);
  return branch && branch.seq === seq && branch.time === time ? branch : null;
}
