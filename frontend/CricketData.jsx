import React, { useEffect, useState } from "react";
import { read, cache } from "./client.js";
export function CricketData() {
  const [page, setPage] = useState(() => read("cricketScores"));
  const [state, setState] = useState("Checking for updates…");
  useEffect(() => {
    const abort = new AbortController();
    let timer;
    async function sync() {
      clearTimeout(timer);
      if (abort.signal.aborted || document.hidden) return;
      let delay = 60000;
      try {
        const r = await fetch("/api/cricketdata", {
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(60000)]),
        });
        if (r.status === 503) {
          setState("Current matches unavailable · demo scores below");
          return;
        }
        if (!r.ok) throw Error();
        const data = await r.json();
        if (abort.signal.aborted) return;
        setPage(data);
        cache("cricketScores", data);
        setState(
          data.delayed
            ? "Provider delayed · saved scores"
            : "Scores may be delayed",
        );
        delay = Math.max(
          30000,
          Math.min(960000, data.nextAt - Date.now() + 1000),
        );
      } catch {
        if (!abort.signal.aborted)
          setState("Connection interrupted · retrying");
      }
      if (!abort.signal.aborted) timer = setTimeout(sync, delay);
    }
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearTimeout(timer);
      abort.abort();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return (
    <section className="provider">
      <h2>Current matches</h2>
      <p role="status">CricketData.org · {state}</p>
      {page?.fetchedAt && (
        <small>
          Scorecards fetched {new Date(page.fetchedAt).toLocaleString()} · 16
          minute refresh
        </small>
      )}
      {page?.matches?.length === 0 && <p>No current fixtures reported.</p>}
      <div className="fixtures">
        {page?.matches?.map((m) => (
          <article key={m.id}>
            <small>
              {m.format.toUpperCase()} · {m.live ? "In progress" : "Fixture"}
            </small>
            <h3>{m.name}</h3>
            {m.scores.map((s, i) => (
              <div className="row" key={i}>
                <span>{s.inning}</span>
                <b>
                  {s.runs}/{s.wickets} ({s.overs} ov)
                </b>
              </div>
            ))}
            <p>{m.status}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
