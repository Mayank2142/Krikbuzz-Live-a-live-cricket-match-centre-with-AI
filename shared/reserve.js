import { play } from "../backend/game.js";
export const cadence = 2300;
export const maximum = 16;

// Only commit outcomes for an over already locked by a stored delivery.
// A run of extras may exhaust the cap, in which case wait for the server.
export function plan(ball, draw) {
  const outcomes = [];
  let b = ball;
  while (!b.complete && !b.score.ended && outcomes.length < maximum) {
    b = play(b.score, b.seq + 1, draw?.());
    outcomes.push(b.result);
  }
  return outcomes;
}

// Return a display-only continuation. Never persist these as delivered balls.
export function buffered(anchor, now) {
  const rows = [];
  if (
    !anchor ||
    !Number.isSafeInteger(anchor.nextAt) ||
    !Array.isArray(anchor.reserve) ||
    anchor.reserve.length > maximum
  )
    return rows;
  let b = anchor;
  try {
    for (const event of anchor.reserve) {
      const time = anchor.nextAt + rows.length * cadence;
      if (time > now || b.complete || b.score.ended) break;
      b = play(b.score, b.seq + 1, event);
      if (b.innings !== anchor.innings || b.over !== anchor.over) return [];
      rows.push({ ...b, time, buffered: true });
    }
  } catch {
    return [];
  }
  return rows;
}
