import React, { useState, useEffect } from "react";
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
export function useTimeline(feed, status, api, read) {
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
  return {
    live: data && b && data.innings === n && data.seq === b.seq ? data : null,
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
                      ? "Out"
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
function Momentum({ a, s }) {
  const [pick, set] = useState(null);
  const max = Math.max(6, ...a.overs.map((o) => o.runs));
  const selected = a.overs.find((x) => x.number === pick) || a.overs.at(-1);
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
      <h3>Runs per over</h3>
      <p className="legend">
        Select a bar to inspect an over. <span>●</span> Wicket
      </p>
      <div className="bars" role="group" aria-label="Over runs">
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
              aria-label={
                "Over " +
                o.number +
                ", " +
                o.runs +
                " runs, " +
                o.wickets +
                " wickets"
              }
              aria-pressed={o === selected}
              onClick={() => set(o.number)}
            >
              <strong>{o.runs}</strong>
              {o.wickets > 0 && <span>●</span>}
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
    [error, setError] = useState("");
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
  }, [selected]);
  const data = selected
    ? past?.innings === selected
      ? past
      : null
    : timeline.live;
  const s = selected ? data?.score : b.score;
  const a = data ? analyse(data.deliveries) : null;
  return (
    <div className="innings">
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
      {error && <p role="alert">{error}</p>}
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
          a && <Momentum key={s.innings} a={a} s={s} />
        ) : (
          <Batting s={s} a={a} />
        ))}
    </div>
  );
}
