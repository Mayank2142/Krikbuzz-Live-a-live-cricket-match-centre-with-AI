import React, { useEffect, useState } from "react";
import { read, cache } from "./client.js";

const pageSize = 6;

export function CricketData() {
  const [page, setPage] = useState(() => read("cricketScores"));
  const [state, setState] = useState("Checking for updates…");
  const [visible, setVisible] = useState(pageSize);
  useEffect(() => {
    const abort = new AbortController();
    let timer,
      pending = false;
    async function sync() {
      clearTimeout(timer);
      if (abort.signal.aborted || document.hidden || pending) return;
      if (!navigator.onLine) {
        setState("Offline");
        return;
      }
      pending = true;
      let delay = 60000;
      try {
        const r = await fetch("/api/cricketdata", {
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(60000)]),
        });
        if (!r.ok) {
          const body = await r.json().catch(() => ({}));
          if (abort.signal.aborted) return;
          const seconds = Number(r.headers.get("Retry-After"));
          if (seconds > 0)
            delay = Math.max(3000, Math.min(60000, seconds * 1000));
          setState(
            body.status === "refreshing"
              ? "Fetching scorecards…"
              : "Current matches unavailable · retrying",
          );
          return;
        }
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
          setState(
            navigator.onLine ? "Connection interrupted · retrying" : "Offline",
          );
      } finally {
        pending = false;
        if (!abort.signal.aborted && navigator.onLine)
          timer = setTimeout(sync, delay);
      }
    }
    function offline() {
      clearTimeout(timer);
      setState("Offline");
    }
    sync();
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("online", sync);
    window.addEventListener("offline", offline);
    return () => {
      clearTimeout(timer);
      abort.abort();
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", offline);
    };
  }, []);
  const matches = page?.matches ?? [];
  return (
    <section className="provider" aria-labelledby="current-matches-title">
      <div className="providerHeading">
        <h2 id="current-matches-title">Current matches</h2>
        <p role="status">
          CricketData.org · {state}
          {state === "Offline" && page ? " · last saved scores" : ""}
        </p>
        {page?.fetchedAt && (
          <small>
            Last checked{" "}
            <time dateTime={new Date(page.fetchedAt).toISOString()}>
              {new Date(page.fetchedAt).toLocaleString()}
            </time>
          </small>
        )}
      </div>
      {page && !matches.length && <p>No current fixtures reported.</p>}
      <div className="fixtures" id="current-fixtures">
        {matches.slice(0, visible).map((m) => (
          <article key={m.id}>
            <small>
              {m.format.toUpperCase()} ·{" "}
              {m.ended
                ? "Completed"
                : m.live
                  ? "In progress"
                  : m.scores.length
                    ? "Scorecard"
                    : "Fixture"}
            </small>
            <h3>{m.name}</h3>
            {m.scores.map((s, i) => (
              <div className="fixtureInnings" key={i}>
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
      {matches.length > 0 && (
        <div className="fixtureFooter">
          <small role="status">
            Showing {Math.min(visible, matches.length)} of {matches.length}{" "}
            matches
          </small>
          {visible < matches.length && (
            <button
              type="button"
              aria-controls="current-fixtures"
              onClick={() => setVisible((count) => count + pageSize)}
            >
              Show more matches
            </button>
          )}
        </div>
      )}
    </section>
  );
}
