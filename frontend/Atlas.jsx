import React, { useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { Scene } from "./Scene.jsx";
import { shot, filters } from "./shots.js";
import "./atlas.css";
const tau = Math.PI * 2;
function MapCanvas({ paths, pitch, angle, tilt }) {
  const canvas = useRef(null);
  useEffect(() => {
    const node = canvas.current;
    function render() {
      const width = node.clientWidth,
        height = node.clientHeight;
      if (!width || !height) return;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      node.width = width * dpr;
      node.height = height * dpr;
      const g = node.getContext("2d");
      g.scale(dpr, dpr);
      g.translate(width / 2, height / 2);
      const dot = (x, y, r, color) => {
        g.beginPath();
        g.arc(x, y, r, 0, tau);
        g.fillStyle = color;
        g.fill();
      };
      if (pitch) {
        const unit = height / 12;
        g.scale(unit, unit);
        for (const [i, name] of ["Short", "Good", "Full", "Yorker"].entries()) {
          g.fillStyle = ["#ae814e", "#c3985e", "#dab374", "#e7c991"][i];
          g.fillRect(-2, -5 + 2.5 * i, 4, 2.5);
          g.font = "0.45px system-ui";
          g.fillStyle = "#e3fff4";
          g.fillText(name, 2.3, -3.6 + i * 2.5);
        }
        g.strokeStyle = "white";
        g.lineWidth = 0.05;
        g.strokeRect(-1.3, 3.7, 2.6, 1.3);
        for (const x of [-0.32, 0, 0.32]) dot(x, 4.45, 0.08, "#352714");
        for (const p of paths) {
          const [x, , z] = p.bounce;
          dot(x * 1.75, z * 1.25 - 6.25, 0.19, "#102526");
          dot(x * 1.75, z * 1.25 - 6.25, 0.14, p.color);
        }
        return;
      }
      const scale = Math.min(width / 180, height / 149);
      g.scale(scale, scale);
      const place = ([x, y, z]) => [
        x * Math.cos(angle) - z * Math.sin(angle),
        (x * Math.sin(angle) + z * Math.cos(angle)) * Math.sin(tilt) -
          y * Math.cos(tilt),
      ];
      g.save();
      g.scale(1, Math.sin(tilt));
      dot(0, 0, 85, "#244453");
      dot(0, 0, 79, "#43616e");
      for (let r = 72; r >= 6; r -= 6)
        dot(0, 0, r, r % 12 ? "#358559" : "#2c7851");
      for (const r of [69, 30]) {
        g.strokeStyle = "#e4fff1";
        g.lineWidth = 0.5;
        g.beginPath();
        g.arc(0, 0, r, 0, tau);
        g.stroke();
      }
      g.rotate(angle);
      g.fillStyle = "#ffda8f";
      g.fillRect(-2, -11, 4, 22);
      g.restore();
      for (const p of paths) {
        g.strokeStyle = p.color;
        g.lineWidth = 0.74;
        g.beginPath();
        for (const point of p.points) g.lineTo(...place(point));
        g.stroke();
        dot(...place(p.points.at(-1)), 1.2, p.color);
      }
    }
    const observer = new ResizeObserver(render);
    observer.observe(node);
    render();
    return () => observer.disconnect();
  }, [paths, pitch, angle, tilt]);
  return <canvas aria-hidden="true" ref={canvas} />;
}
export function Atlas({ deliveries, batters }) {
  const [filter, setFilter] = useState("All"),
    [player, pick] = useState(""),
    [pitch, switchView] = useState(false);
  const [angle, turn] = useState(0),
    [tilt, lift] = useState(0.84);
  const paths = useMemo(
    () =>
      deliveries
        .filter((b) => (!player || b.batter === player) && filters[filter](b))
        .map(shot),
    [deliveries, filter, player],
  );
  const view = useMemo(() => ({ angle, tilt, paths }), [angle, tilt, paths]);
  const panel = useRef(null),
    start = useRef(null),
    reduce = useReducedMotion();
  useEffect(() => {
    if (reduce) return;
    let active = true,
      context;
    Promise.all([import("gsap"), import("gsap/ScrollTrigger")])
      .then(([{ gsap }, { ScrollTrigger }]) => {
        if (!active) return;
        gsap.registerPlugin(ScrollTrigger);
        context = gsap.context(() => {
          gsap.fromTo(
            ".sweep",
            { xPercent: -105 },
            {
              xPercent: 105,
              ease: "power2.inOut",
              duration: 0.7,
              scrollTrigger: {
                trigger: panel.current,
                start: "top 90%",
                once: true,
              },
            },
          );
        }, panel);
      })
      .catch(() => {});
    return () => {
      active = false;
      context?.revert();
    };
  }, [reduce]);
  const shift = (d) => turn((x) => x + d);
  return (
    <div ref={panel} className="atlas">
      <div className="atlasTop">
        <h3>Shot explorer</h3>
        <select
          value={player}
          aria-label="Filter by batter"
          onChange={(e) => pick(e.target.value)}
        >
          <option value="">All batters</option>
          {batters.map((b) => (
            <option key={b.name}>{b.name}</option>
          ))}
        </select>
      </div>
      <div className="switches" role="group" aria-label="Tracking view">
        {["Wagon wheel", "Pitch map"].map((v, i) => (
          <button
            key={v}
            aria-pressed={!!i === pitch}
            onClick={() => switchView(!!i)}
          >
            {v}
          </button>
        ))}
      </div>
      <div
        className="field"
        role="img"
        aria-label={
          (pitch ? "Bounce positions" : "Shot trajectories") +
          " for " +
          paths.length +
          " deliveries. Simulated positions."
        }
        onPointerDown={(e) => {
          if (!pitch) {
            start.current = [e.clientX, angle];
            e.currentTarget.setPointerCapture(e.pointerId);
          }
        }}
        onPointerMove={(e) => {
          if (start.current && e.currentTarget.hasPointerCapture(e.pointerId))
            turn(start.current[1] + (e.clientX - start.current[0]) * 0.014);
        }}
        onLostPointerCapture={() => {
          start.current = null;
        }}
      >
        {pitch ? (
          <MapCanvas pitch paths={paths} />
        ) : (
          <Scene kind="bowl" view={view} fallback={<MapCanvas {...view} />} />
        )}
        <div className="sweep" />
      </div>
      {!pitch && (
        <div className="orbit">
          <button aria-label="Rotate left" onClick={() => shift(-Math.PI / 6)}>
            ↶
          </button>
          <label>
            Elevation{" "}
            <input
              type="range"
              min="25"
              max="90"
              aria-label="Camera elevation"
              value={Math.round((tilt * 180) / Math.PI)}
              onChange={(e) => lift((+e.target.value * Math.PI) / 180)}
            />
          </label>
          <button aria-label="Rotate right" onClick={() => shift(Math.PI / 6)}>
            ↷
          </button>
          <button
            onClick={() => {
              turn(0);
              lift(0.84);
            }}
          >
            Reset
          </button>
        </div>
      )}
      <div className="switches" role="group" aria-label="Delivery outcomes">
        {Object.keys(filters).map((f) => (
          <button
            key={f}
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
          >
            {f}
          </button>
        ))}
      </div>
      <div className="colorKey">
        {[
          ["#ccff65", "Four"],
          ["#e3b2ff", "Six"],
          ["#90d8ff", "Dot"],
          ["#ff6683", "Wicket"],
          ["#fff2bf", "Other"],
        ].map(([c, s]) => (
          <span key={s} style={{ "--marker": c }}>
            {s}
          </span>
        ))}
      </div>
      <output>
        {paths.length
          ? paths.length + " of " + deliveries.length + " deliveries"
          : "No matching deliveries yet"}
      </output>
      <p>
        Simulated positions ·{" "}
        {pitch
          ? "Batter at the bottom."
          : "Drag to orbit. Dots, extras and wickets show the incoming ball."}
      </p>
    </div>
  );
}
