import { ScoreDigits } from "./Broadcast.jsx";
import React, { useState, useEffect } from "react";
import { api, read, cache } from "./client.js";
export function Preferences({ user, logout, action, b, unsubscribe }) {
  const [theme, setTheme] = useState(read("theme") || "system");
  const [open, setOpen] = useState(false),
    [devices, setDevices] = useState([]),
    [results, setResults] = useState([]);
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    function apply() {
      document.documentElement.dataset.theme =
        theme === "system" ? (media.matches ? "dark" : "light") : theme;
      cache("theme", theme);
    }
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setDevices([]);
    if (user)
      api("/api/auth/sessions")
        .then((x) => {
          if (active) setDevices(x.sessions);
        })
        .catch(() => {});
    api("results")
      .then((x) => {
        if (active) setResults(x.results);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, user, b?.innings]);
  return (
    <details
      className="settings"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>Match history & settings</summary>
      <label>
        Appearance{" "}
        <select value={theme} onChange={(e) => setTheme(e.target.value)}>
          <option value="system">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </label>
      {user && (
        <>
          <h3>
            {user.name} · {user.role}
          </h3>
          <p>{user.email}</p>
          {devices.map((d, i) => (
            <p key={i}>
              {d.current ? "This session" : "Other session"} · expires{" "}
              {new Date(d.expires).toLocaleString()}
            </p>
          ))}
          <button
            onClick={() =>
              action(async () => {
                await unsubscribe().catch(() => {});
                await api("/api/auth/logout-all", {});
                logout();
              })
            }
          >
            Sign out everywhere
          </button>
        </>
      )}
      <h3>Recent games</h3>
      {!results.length && <p>No results available yet.</p>}
      {results.map((r) => (
        <div className="fall" key={r.seq}>
          <span>
            Game {r.game} · India {r.first} · Australia {r.second}/{r.wickets}
          </span>
          <b>{r.result}</b>
        </div>
      ))}
    </details>
  );
}
export function MiniScore({ s, status }) {
  const [show, set] = useState(false);
  useEffect(() => {
    const hero = document.querySelector(".hero");
    if (!hero) return;
    const observer = new IntersectionObserver(([entry]) =>
      set(entry.boundingClientRect.bottom < 0),
    );
    observer.observe(hero);
    return () => observer.disconnect();
  }, []);
  return show ? (
    <button className="mini" onClick={() => window.scrollTo(0, 0)}>
      {s.team} <ScoreDigits s={s} /> · {s.overs} ov · {status} ↑
    </button>
  ) : null;
}
