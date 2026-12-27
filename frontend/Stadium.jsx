import { CricketData } from "./CricketData.jsx";
import React, { useEffect, useState, useRef } from "react";
function Screen({ balls }) {
  const frame = useRef(null),
    cursor = useRef(0);
  const [loaded, setLoaded] = useState(0);
  const [skipped, setSkipped] = useState(false);
  useEffect(() => {
    if (!loaded || !balls.length) return;
    const batch = balls
      .filter((b) => b.seq > cursor.current)
      .sort((a, b) => a.seq - b.seq);
    if (!batch.length) return;
    const resync = Boolean(cursor.current && batch[0].seq > cursor.current + 1);
    if (!cursor.current || resync) batch.splice(0, batch.length - 1);
    const first = !cursor.current || resync ? batch[0].seq : cursor.current + 1;
    const stop = batch.findIndex((b, i) => b.seq !== first + i);
    if (stop !== -1) batch.splice(stop);
    if (batch.length) {
      frame.current.contentWindow.postMessage(
        { deliveries: batch, resync },
        location.origin,
      );
      cursor.current = batch.at(-1).seq;
      if (resync) setSkipped(true);
    }
  }, [balls, loaded]);
  return (
    <div className="cinema">
      {!loaded && <p role="status">Loading stadium…</p>}
      {skipped && (
        <p role="status">Replay resumed from the latest available delivery.</p>
      )}
      <iframe
        allowFullScreen
        title="3D delivery replay"
        src="/game/index.html?watch"
        ref={frame}
        onLoad={() => {
          cursor.current = 0;
          setSkipped(false);
          setLoaded((count) => count + 1);
        }}
      />
      <button onClick={() => frame.current.requestFullscreen?.()}>
        Fullscreen
      </button>
    </div>
  );
}
function External() {
  const [batch, setBatch] = useState([]),
    [name, setName] = useState("External match"),
    [message, setMessage] = useState("Connecting…");
  useEffect(() => {
    let timer,
      cursor = 0,
      last = 0;
    const c = new AbortController();
    async function poll() {
      try {
        const response = await fetch("/api/external?since=" + cursor, {
          signal: c.signal,
        });
        if (response.status === 503) {
          setMessage("External data unavailable. No provider configured.");
          return;
        }
        if (!response.ok) throw Error();
        const data = await response.json();
        setName(data.name);
        if (data.balls.length) {
          cursor = data.balls.at(-1).seq;
          last = data.balls.at(-1).time;
          setBatch(data.balls);
        }
        setMessage(
          !last
            ? "Waiting for deliveries"
            : Date.now() - last > 45000
              ? "Delayed · last recorded score"
              : "External feed",
        );
      } catch {
        if (!c.signal.aborted) setMessage("Feed interrupted · retrying");
      }
      if (!c.signal.aborted) timer = setTimeout(poll, 5100);
    }
    poll();
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, []);
  const b = batch.at(-1);
  return (
    <section>
      <h2>{name}</h2>
      <p role="status">{message}</p>
      {b && (
        <>
          <b>
            {b.score.runs}/{b.score.wickets} · {b.score.overs} overs
          </b>
          <p>
            {b.bowler} to {b.batter} · {b.commentary}
          </p>
          <Screen balls={batch} />
        </>
      )}
    </section>
  );
}
export function Stadium({ display }) {
  const [mode, choose] = useState("Scores");
  return (
    <>
      <div
        className="matchNav"
        role="navigation"
        aria-label="Cricket experiences"
      >
        {["Scores", "3D demo", "Current matches", "External feed"].map((x) => (
          <button key={x} aria-pressed={mode === x} onClick={() => choose(x)}>
            {x}
          </button>
        ))}
        <a href="/game/index.html">Play Cricket</a>
      </div>
      {mode === "3D demo" && (
        <>
          <small>
            Simulation · illustrative paths and dismissals · replay may trail
            the score
          </small>
          <Screen balls={display} />
        </>
      )}
      {mode === "Current matches" && <CricketData />}
      {mode === "External feed" && <External />}
    </>
  );
}
