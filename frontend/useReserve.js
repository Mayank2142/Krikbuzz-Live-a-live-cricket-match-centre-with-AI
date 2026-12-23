import { useEffect, useState } from "react";
import { buffered, cadence } from "../shared/reserve.js";

// Use elapsed time, not the handset wall clock. A slow or fast device clock
// must never reveal the whole over when a confirmed ball first arrives.
export function useReserve(feed) {
  const anchor = feed[0];
  const [frame, setFrame] = useState(null);
  useEffect(() => {
    if (!anchor?.reserve?.length) return;
    const start = performance.now();
    let timer;
    function step() {
      const elapsed = performance.now() - start - cadence - 1400;
      if (elapsed >= 0) {
        const rows = buffered(anchor, anchor.nextAt + elapsed);
        if (!rows.length) return;
        const display = [...rows].reverse();
        setFrame((old) => {
          // Keep the visible score steady while MongoDB commits a backlog.
          return continuation(old, anchor)?.[0]?.seq > display[0].seq
            ? old
            : { seq: anchor.seq, rows: display };
        });
        if (
          rows.length >= anchor.reserve.length ||
          display[0].complete ||
          display[0].score.ended
        )
          return;
      }
      timer = setTimeout(
        step,
        elapsed < 0 ? -elapsed : cadence - (elapsed % cadence),
      );
    }
    step();
    return () => clearTimeout(timer);
  }, [anchor?.seq]);
  const extra = continuation(frame, anchor);
  return extra?.length ? [...extra, ...feed].slice(0, 60) : feed;
}

function continuation(frame, anchor) {
  if (!frame || !anchor || frame.seq > anchor.seq) return;
  if (frame.seq === anchor.seq) return frame.rows;
  const confirmed = frame.rows.find((b) => b.seq === anchor.seq);
  if (
    !confirmed ||
    confirmed.innings !== anchor.innings ||
    confirmed.over !== anchor.over ||
    confirmed.result !== anchor.result ||
    confirmed.score.runs !== anchor.score.runs ||
    confirmed.score.wickets !== anchor.score.wickets
  )
    return;
  return frame.rows.filter((b) => b.seq > anchor.seq);
}
