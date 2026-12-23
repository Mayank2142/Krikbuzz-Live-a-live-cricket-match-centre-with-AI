import React, { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Scene } from "./Scene.jsx";
import boundary from "./boundary.json";
import wicket from "./wicket.json";
import loading from "./loading.json";
import "./broadcast.css";
const art = { boundary, wicket, loading };
export function Vector({ type }) {
  const ref = useRef(null),
    reduce = useReducedMotion();
  useEffect(() => {
    if (reduce) return;
    let cancelled = false,
      animation;
    import("lottie-web/build/player/lottie_light.min.js")
      .then(({ default: player }) => {
        if (!cancelled)
          animation = player.loadAnimation({
            container: ref.current,
            animationData: structuredClone(art[type]),
            renderer: "svg",
            loop: type === "loading",
            autoplay: true,
          });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      animation?.destroy();
    };
  }, [type, reduce]);
  return <span aria-hidden="true" ref={ref} className={"burst " + type} />;
}
const pose = { angle: 0.06, tilt: 0.069 };
export function Showcase({ event }) {
  const reduce = useReducedMotion();
  return (
    <div className="showcase" aria-hidden="true">
      <div className="lights" />
      <div className="tier" />
      <Scene
        kind="kit"
        view={pose}
        fallback={<div className="fallbackBall" />}
      />
      {event && (
        <motion.div
          key={event.seq}
          className={"signal " + (event.wicket ? "out" : "")}
          initial={reduce ? false : { opacity: 0, x: -22, scale: 0.94 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          transition={{ duration: reduce ? 0 : 0.22 }}
        >
          <Vector type={event.wicket ? "wicket" : "boundary"} />
          {event.wicket ? "WICKET" : event.result === 6 ? "SIX" : "FOUR"}
        </motion.div>
      )}
    </div>
  );
}
export function useCallout() {
  const [event, set] = useState(null);
  useEffect(() => {
    if (!event) return;
    const timeout = setTimeout(() => set(null), 1650);
    return () => clearTimeout(timeout);
  }, [event]);
  return [event, (b) => set(b.wicket || [4, 6].includes(b.result) ? b : null)];
}
export function ScoreDigits({ s }) {
  const reduce = useReducedMotion();
  return (
    <motion.span
      key={s.runs + "/" + s.wickets}
      initial={reduce ? false : { y: 4 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.2 }}
    >
      {s.runs}
      <em>/{s.wickets}</em>
    </motion.span>
  );
}
export function Tabs({ tabs, icons, active, choose }) {
  const reduce = useReducedMotion();
  return (
    <nav aria-label="Match sections">
      {tabs.map((t, i) => {
        const Icon = icons[i];
        return (
          <button key={t} aria-pressed={i === active} onClick={() => choose(i)}>
            {i === active && (
              <motion.span
                className="activePill"
                initial={reduce ? false : { scaleX: 0.65 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: reduce ? 0 : 0.19 }}
              />
            )}
            <Icon />
            {t}
          </button>
        );
      })}
    </nav>
  );
}
