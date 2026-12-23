import React, { useState, useEffect, useRef } from "react";
import { Atlas } from "./Atlas.jsx";
import { motion, useReducedMotion } from "framer-motion";
import { analyse, compact, oversText, situation } from "../shared/stats.js";

function extend(current, feed) {
  const latest = feed[0];
  if (
    !current ||
    !latest ||
    latest.innings !== current.innings ||
    latest.seq <= current.seq
  )
    return current;
  const changes = feed
    .filter((b) => b.seq > current.seq && b.innings === current.innings)
    .reverse();
  if (changes[0]?.seq !== current.seq + 1) return current;
  return {
    ...current,
    score: latest.score,
    seq: latest.seq,
    deliveries: current.deliveries.concat(changes.map(compact)),
  };
}
export function useTimeline(feed, status, api, read, display = feed) {
  const b = feed[0],
    n = b?.innings;
  const [data, setData] = useState(() => read("timeline"));
  const [history, setHistory] = useState(() => read("history") || []);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!n || status !== "Live") return;
    let active = true,
      timer;
    const again = () => {
      if (active) timer = setTimeout(() => setRetry((i) => i + 1), 5000);
    };
    api("innings/" + n)
      .then((x) => {
        if (active) setData(x);
      })
      .catch(again);
    api("history")
      .then((x) => {
        if (active) setHistory(x.innings);
      })
      .catch(() => {});
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [n, status, retry, b?.score?.ended]);
  useEffect(() => {
    if (!data || data.innings !== n) return;
    const updated = extend(data, feed);
    if (updated !== data) setData(updated);
    else if (b.seq > data.seq && status === "Live") setRetry((i) => i + 1);
  }, [data, feed, status, n]);
  useEffect(() => {
    try {
      localStorage.setItem("timeline", JSON.stringify(data));
      localStorage.setItem("history", JSON.stringify(history));
    } catch {}
  }, [data, history]);
  // Buffered balls are display-only and never enter the cached timeline.
  const current = extend(data, display);
  return {
    live:
      current && b && current.innings === n && current.seq === display[0].seq
        ? current
        : null,
    history,
  };
}

function Batting({ s, a }) {
  const extras = s.runs - s.batters.reduce((sum, b) => sum + b.runs, 0);
  return (
    <>
      <table className="batting" aria-label={s.team + " batting"}>
        <thead>
          <tr>
            <th>Batter</th>
            <th>R</th>
            <th>B</th>
            <th>4s</th>
            <th>6s</th>
            <th>SR</th>
          </tr>
        </thead>
        <tbody>
          {s.batters.map((p, i) => {
            const active =
              !s.ended && !p.out && (s.strike === i || s.partner === i);
            const entry = a?.batting[p.name];
            return (
              <tr key={p.name} className={active ? "at-crease" : ""}>
                <th scope="row">
                  {p.name}
                  {active && i === s.strike ? " *" : ""}
                  <small>
                    {p.out
                      ? p.dismissal
                        ? "Out · " + p.dismissal.bowler + " · " + p.dismissal.at
                        : "Out"
                      : active
                        ? "Batting"
                        : p.balls || i === s.strike || i === s.partner
                          ? "Not out"
                          : "Yet to bat"}
                  </small>
                </th>
                <td>
                  <b>{p.runs}</b>
                </td>
                <td>{p.balls}</td>
                <td>{a ? entry?.fours || 0 : "–"}</td>
                <td>{a ? entry?.sixes || 0 : "–"}</td>
                <td>{p.balls ? ((100 * p.runs) / p.balls).toFixed(1) : "–"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p>
        Extras <b>{extras}</b>
        {a && " · " + a.wides + " wide · " + a.noBalls + " no-ball"}
      </p>
      {a && (
        <>
          <h3>Bowling</h3>
          {a.overs.some((o) => !o.bowler) ? (
            <p>Bowling figures unavailable for earlier deliveries.</p>
          ) : (
            <table aria-label="Bowling figures">
              <thead>
                <tr>
                  <th>Bowler</th>
                  <th>O</th>
                  <th>M</th>
                  <th>R</th>
                  <th>W</th>
                  <th>Econ</th>
                </tr>
              </thead>
              <tbody>
                {a.bowling.map((p) => (
                  <tr key={p.name}>
                    <th scope="row">{p.name}</th>
                    <td>{oversText(p.balls)}</td>
                    <td>{p.maidens}</td>
                    <td>{p.runs}</td>
                    <td>
                      <b>{p.wickets}</b>
                    </td>
                    <td>
                      {p.balls ? ((p.runs * 6) / p.balls).toFixed(2) : "–"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </>
  );
}
function Pace({ api, s, a }) {
  const [reference, save] = useState(null);
  useEffect(() => {
    if (!s.target) return;
    let active = true;
    api("innings/" + (s.innings - 1))
      .then((data) => {
        if (active && data.score.ended && data.score.runs + 1 === s.target)
          save(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [s.innings, s.target]);
  if (!s.target || reference?.innings !== s.innings - 1) return null;
  const first = analyse(reference.deliveries);
  const max = Math.ceil(Math.max(first.runs, s.runs, 1) / 40) * 40;
  const x = (balls) => 32 + balls * 3.2,
    y = (runs) => 156 - (140 * runs) / max;
  function path(overs) {
    let balls = 0;
    return (
      "M32 156" +
      overs.map((o) => " L" + x((balls += o.balls)) + " " + y(o.total)).join("")
    );
  }
  const completed = Math.min(
    Math.floor(first.legal / 6),
    Math.floor(a.legal / 6),
  );
  const margin = completed
    ? a.overs[completed - 1].total - first.overs[completed - 1].total
    : 0;
  const comparison = completed
    ? "After " +
      completed +
      (completed === 1 ? " over, " : " overs, ") +
      s.team +
      (margin === 0
        ? " were level."
        : " were " +
          Math.abs(margin) +
          (Math.abs(margin) === 1 ? " run " : " runs ") +
          (margin > 0 ? "ahead." : "behind."))
    : "Comparison starts after one completed over.";
  return (
    <div className="pace">
      <h3>Chase comparison</h3>
      <div className="key">
        <b>
          {reference.score.team} · {first.runs}
        </b>
        <b>
          {s.team} · {a.runs}
        </b>
      </div>
      <svg
        viewBox="0 0 440 184"
        role="img"
        aria-label={"Cumulative runs by over. " + comparison}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <path stroke="#d9e7e2" d={"M32 " + y((i * max) / 4) + "h384"} />
            <text x="26" y={y((i * max) / 4) + 4} textAnchor="end">
              {(i * max) / 4}
            </text>
            <text x={x(i * 30)} y="177" textAnchor="middle">
              {i * 5}
            </text>
          </g>
        ))}
        <path
          d={path(first.overs)}
          stroke="#644ac3"
          strokeWidth="3"
          strokeDasharray="6 4"
          fill="none"
        />
        <path d={path(a.overs)} stroke="#007659" strokeWidth="3" fill="none" />
        <circle cx={x(a.legal)} cy={y(a.runs)} r="4" fill="#007659" />
      </svg>
      <p>{comparison}</p>
    </div>
  );
}
function Momentum({ a, s, api, deliveries }) {
  const [pick, set] = useState(null);
  const max = Math.max(6, ...a.overs.map((o) => o.runs));
  const selected = a.overs.find((x) => x.number === pick) || a.overs.at(-1);
  const chart = useRef();
  useEffect(() => {
    if (!chart.current || pick !== null) return;
    const active = chart.current.querySelector("[aria-pressed=true]");
    if (active)
      chart.current.scrollLeft =
        active.offsetLeft + active.offsetWidth - chart.current.clientWidth + 12;
  }, [selected?.number, pick]);
  if (!selected) return <p>Waiting for the first ball.</p>;
  return (
    <>
      <div className="figures">
        {[
          [a.fours, "Fours"],
          [a.sixes, "Sixes"],
          [a.dots, "Dots"],
          [a.noBalls + a.wides, "Extras"],
        ].map(([v, k]) => (
          <div key={k}>
            <b>{v}</b>
            {k}
          </div>
        ))}
      </div>
      <Atlas deliveries={deliveries} batters={s.batters} />
      <h3>Runs per over</h3>
      <p className="legend">
        Select a bar to inspect an over. <span>●</span> Wicket
      </p>
      <div ref={chart} className="bars" role="group" aria-label="Over runs">
        {Array.from({ length: 20 }, (_, i) => {
          const o = a.overs[i];
          if (!o)
            return (
              <div aria-hidden="true" key={i}>
                <small>{i + 1}</small>
              </div>
            );
          return (
            <button
              key={i}
              aria-pressed={o === selected}
              onClick={() => set(o.number)}
            >
              <strong>
                {o.runs}
                <em className="sr"> runs, {o.wickets} wickets in over </em>
              </strong>
              {o.wickets > 0 && <span aria-hidden="true">●</span>}
              <i style={{ height: Math.max(3, (o.runs * 72) / max) + "%" }} />
              <small>{i + 1}</small>
            </button>
          );
        })}
      </div>
      <div className="detail">
        <div className="row">
          <b>
            Over {selected.number} {selected.bowler && "· " + selected.bowler}
          </b>
          <span>
            {selected.runs} runs · {selected.wickets} wkts
          </span>
        </div>
        <div className="events">
          {selected.events.map((e, i) => (
            <span key={i} className={"chip c" + e}>
              {e}
            </span>
          ))}
        </div>
        <div className="row">
          <small>Team total · {selected.total}</small>
          {pick !== null && !s.ended && (
            <button onClick={() => set(null)}>Follow live</button>
          )}
        </div>
      </div>
      {!s.ended && (
        <>
          <h3>Partnership</h3>
          <p>
            {s.batters[s.strike].name} & {s.batters[s.partner].name} ·{" "}
            <b>
              {a.partnership} off {a.partnershipBalls}
            </b>
          </p>
        </>
      )}
      <Pace api={api} s={s} a={a} />
      <h3>Fall of wickets</h3>
      {!a.falls.length && <p>No wickets yet.</p>}
      {a.falls.map((f) => (
        <div className="fall" key={f.score}>
          <b>{f.score}</b>
          <span>
            {f.name}
            <small>
              {f.standRuns} off {f.standBalls} in partnership
            </small>
          </span>
          <span>{f.at} ov</span>
        </div>
      ))}
    </>
  );
}
export function Innings({ api, timeline, b, insights }) {
  const [id, select] = useState(0),
    [past, load] = useState(null),
    [error, setError] = useState(""),
    [attempt, retry] = useState(0);
  const reduce = useReducedMotion();
  const latest = timeline.history.filter((x) => x.innings < b.innings);
  const selected = latest.some((x) => x.innings === id) ? id : 0;
  useEffect(() => {
    let active = true;
    setError("");
    if (selected)
      api("innings/" + selected)
        .then((x) => {
          if (active) load(x);
        })
        .catch(() => {
          if (active) setError("This innings needs an internet connection.");
        });
    return () => {
      active = false;
    };
  }, [selected, attempt]);
  const data = selected
    ? past?.innings === selected
      ? past
      : null
    : timeline.live;
  const s = selected ? data?.score : b.score;
  const a = data ? analyse(data.deliveries) : null;
  return (
    <motion.div
      className="innings"
      initial={reduce ? false : { y: 5 }}
      animate={{ y: 0 }}
      transition={{ duration: 0.22 }}
    >
      <h2>{insights ? "Match insights" : "Scorecard"}</h2>
      <select
        aria-label="Choose innings"
        value={selected}
        onChange={(e) => select(Number(e.target.value))}
      >
        <option value={0}>Current innings · {b.score.team}</option>
        {latest.map((x) => (
          <option key={x.seq} value={x.innings}>
            Game {Math.ceil(x.innings / 2)} · {x.team} {x.runs}/{x.wickets} (
            {x.overs})
          </option>
        ))}
      </select>
      {selected > 0 && data?.summary && (
        <details>
          <summary>{data.summary.title}</summary>
          {data.summary.highlights.map((h, i) => (
            <p key={i}>{h}</p>
          ))}
        </details>
      )}
      {error && (
        <p role="alert">
          {error}{" "}
          <button onClick={() => retry((i) => i + 1)}>Retry innings</button>
        </p>
      )}
      {s && (
        <>
          <h3>
            {s.team} · {s.runs}/{s.wickets} ({s.overs} ov)
          </h3>
          <p>{situation(s)}</p>
        </>
      )}
      {!error && (!s || (!a && insights)) && (
        <p role="status">Waiting for the innings timeline…</p>
      )}
      {s &&
        (insights ? (
          a && (
            <Momentum
              deliveries={data.deliveries}
              api={api}
              key={s.innings}
              a={a}
              s={s}
            />
          )
        ) : (
          <Batting s={s} a={a} />
        ))}
    </motion.div>
  );
}
