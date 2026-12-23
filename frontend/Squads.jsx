import React, { useEffect, useState } from "react";
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from "framer-motion";
import { api, cache, read } from "./client.js";
import "./squads.css";
function Player({ player, team, recent, max }) {
  const reduce = useReducedMotion();
  const rx = useMotionValue(0),
    ry = useMotionValue(0);
  const rotateX = useSpring(rx, { stiffness: 230, damping: 20 }),
    rotateY = useSpring(ry, { stiffness: 230, damping: 20 });
  function reset() {
    rx.set(0);
    ry.set(0);
  }
  const line = recent ? player.recent : player;
  return (
    <motion.li
      className={"player " + team}
      onPointerMove={(e) => {
        if (reduce || e.pointerType !== "mouse") return;
        const rect = e.currentTarget.getBoundingClientRect();
        ry.set(((e.clientX - rect.left) / rect.width - 0.5) * 14);
        rx.set((0.5 - (e.clientY - rect.top) / rect.height) * 12);
      }}
      onPointerLeave={reset}
      onPointerCancel={reset}
      style={{ transformPerspective: 650, rotateX, rotateY }}
    >
      <div className="playerName">
        <svg aria-hidden="true" viewBox="0 0 60 60">
          <path
            fill="currentColor"
            d="M20 4 Q30 13 40 4 L50 8 L60 23 L49 30 L46 25 V56 H14 V25 L11 30 L0 23 L10 8Z"
          />
          <path
            fill="none"
            stroke="#fff"
            opacity=".83"
            strokeWidth="3"
            d="M20 5 Q30 24 40 5 M14 42 H46 M14 48 H46"
          />
        </svg>
        <div>
          <strong>{player.name}</strong>
          <span>{player.role}</span>
        </div>
      </div>
      <div className="numbers">
        <span>
          <b>{line.runs}</b>Runs
        </span>
        <span>
          <b>{line.innings}</b>Innings
        </span>
        <span>
          <b>{line.high ?? "–"}</b>Best
        </span>
        <span>
          <b>
            {line.balls ? ((100 * line.runs) / line.balls).toFixed(1) : "–"}
          </b>
          SR
        </span>
      </div>
      <div className="formBar" aria-hidden="true">
        <motion.div
          initial={reduce ? false : { scaleX: 0 }}
          animate={{ scaleX: line.runs / max }}
          transition={{ duration: reduce ? 0 : 0.42 }}
        />
      </div>
    </motion.li>
  );
}
export function Squads({ b }) {
  const [data, set] = useState(() => read("squadStats"));
  const [index, choose] = useState(b.score.team === "India" ? 0 : 1),
    [recent, range] = useState(false),
    [failed, error] = useState(false),
    [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    error(false);
    api("squads")
      .then((x) => {
        if (active) {
          set(x);
          cache("squadStats", x);
        }
      })
      .catch(() => {
        if (active) error(true);
      });
    return () => {
      active = false;
    };
  }, [attempt, b.innings, b.score.ended]);
  const team = data?.teams?.[index];
  const max = Math.max(
    1,
    ...(team?.players || []).map((p) => (recent ? p.recent.runs : p.runs)),
  );
  return (
    <div className="roster">
      <h2>Squads</h2>
      <div className="switches filters" role="group" aria-label="Squad team">
        {["India", "Australia"].map((t, i) => (
          <button key={t} aria-pressed={i === index} onClick={() => choose(i)}>
            {t}
          </button>
        ))}
      </div>
      <div className="filters" role="group" aria-label="Batting period">
        {["Demo career", "Last 5 team innings"].map((t, i) => (
          <button
            key={t}
            aria-pressed={recent === !!i}
            onClick={() => range(!!i)}
          >
            {t}
          </button>
        ))}
      </div>
      {failed && (
        <p role="status">
          {team ? "Showing saved squads." : "Connect to load the squads."}{" "}
          <button onClick={() => retry((n) => n + 1)}>Retry</button>
        </p>
      )}
      {!failed && !team && <p role="status">Loading squads…</p>}
      {team && (
        <>
          <p>
            Batting figures from completed demo innings through #{data.innings}.
            Bars compare runs within this squad. SR is strike rate.
          </p>
          {team.players.every((p) => !(recent ? p.recent : p).innings) ? (
            <p>Waiting for the team’s first completed innings.</p>
          ) : null}
          <ul className="players">
            {team.players.map((p) => (
              <Player
                key={p.name}
                team={team.team}
                player={p}
                recent={recent}
                max={max}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
