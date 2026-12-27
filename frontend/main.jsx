import { Stadium } from "./Stadium.jsx";
import { languages } from "../shared/languages.js";
import { useContinuity } from "./useContinuity.js";
import { followMatch } from "./follow.js";
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Bell,
  BellRing,
  Activity,
  Mic,
  Sparkles,
  Trophy,
  Radio,
  MessagesSquare,
  ChartNoAxesColumn,
  UserRound,
  X,
} from "lucide-react";
import { Innings, useTimeline } from "./Innings.jsx";
import { situation } from "../shared/stats.js";
import { Chat } from "./Chat.jsx";
import { Squads } from "./Squads.jsx";
import { UsersRound } from "lucide-react";
import { Preferences, MiniScore } from "./Preferences.jsx";
import { Admin } from "./Admin.jsx";
import "./style.css";
import { motion, useReducedMotion, animate } from "framer-motion";
import {
  Tabs,
  ScoreDigits,
  Showcase,
  Vector,
  useCallout,
} from "./Broadcast.jsx";

const tabs = [
  "Live feed",
  "Scorecard",
  "Fan chat",
  "Leaderboard",
  "Insights",
  "Squads",
];
const icons = [
  Radio,
  ChartNoAxesColumn,
  MessagesSquare,
  Trophy,
  Activity,
  UsersRound,
];
import { read, cache, api } from "./client.js";
function Chip({ b }) {
  return <span className={"chip c" + b.result}>{b.result}</span>;
}
function App() {
  const reduce = useReducedMotion(),
    [event, show] = useCallout();
  function openDialog() {
    const el = dialog.current;
    el.showModal();
    if (!reduce)
      animate(el, { opacity: [0, 1], y: [12, 0] }, { duration: 0.18 });
    if (googleSignIn.current || googleLoading.current) return;
    googleLoading.current = true;
    api("/api/auth/provider")
      .then(async ({ google }) => {
        if (!google) return;
        const { prepareGoogle } = await import("./google.js");
        googleSignIn.current = prepareGoogle(google);
        setGoogleReady(true);
      })
      .catch(() => {})
      .finally(() => {
        googleLoading.current = false;
      });
  }
  const [feed, F] = useState(read("feed") || []),
    [transport, S] = useState("Connecting"),
    [backup, setBackup] = useState(false),
    [filter, setFilter] = useState("All"),
    [tab, T] = useState(0),
    [chat, C] = useState([]),
    [board, B] = useState([]),
    [gameBoard, setGameBoard] = useState([]),
    [scope, setScope] = useState(false),
    [lastSummary, setLastSummary] = useState(read("lastSummary")),
    [user, U] = useState(read("session")?.user),
    [error, E] = useState(""),
    [choice, P] = useState(null),
    [stats, setStats] = useState(null),
    [refresh, refreshStats] = useState(0),
    [resetSent, setResetSent] = useState(false),
    [recover, setRecover] = useState(false),
    [googleReady, setGoogleReady] = useState(false),
    [reveal, setReveal] = useState(false),
    [signup, A] = useState(false),
    [answer, Q] = useState(""),
    [listening, setListening] = useState(false),
    [question, H] = useState(""),
    [alerts, N] = useState(false),
    [alertStatus, describeAlerts] = useState(""),
    [busy, D] = useState(false);
  const dialog = useRef(),
    googleSignIn = useRef(null),
    googleLoading = useRef(false),
    alertRef = useRef(false),
    initialSeq = useRef(feed[0]?.seq || 0);
  const recovery = useContinuity(feed[0]);
  const display = recovery?.rows.length
    ? [...recovery.rows, ...feed].slice(0, 60)
    : feed;
  const status = recovery?.rows.length
    ? recovery.waiting
      ? "Recovery paused"
      : "Provisional live"
    : transport;
  const connection =
    backup && status === "Live" ? "Live · HTTP backup" : status;
  const timeline = useTimeline(feed, status, api, read, display);
  const visible = display.filter(
    (x) =>
      filter === "All" ||
      (filter === "Wickets" ? x.wicket : [4, 6].includes(x.result)),
  );
  const b = display[0],
    s = b?.score,
    n = b?.next,
    key = user?.id + "-" + n?.innings + "-" + n?.over,
    mine = user && stats?.owner === user.id ? stats : null,
    picked =
      mine?.recent.find((p) => p.innings === n?.innings && p.over === n?.over)
        ?.bucket ||
      (choice?.key === key && choice.bucket);
  useEffect(() => {
    if (!user || status !== "Live") return;
    let active = true;
    api("leaderboard/me")
      .then((x) => {
        if (active) {
          setStats({ ...x, owner: user.id });
          P(null);
        }
      })
      .catch((err) => {
        if (!active) return;
        if (err.status === 401) logout();
        E(err.message);
      });
    return () => {
      active = false;
    };
  }, [
    user,
    status,
    b?.innings,
    b?.over,
    b?.complete,
    b?.score.ended,
    refresh,
    tab === 3,
  ]);
  useEffect(() => {
    if (
      navigator.serviceWorker &&
      window.PushManager &&
      Notification.permission === "granted"
    )
      navigator.serviceWorker.ready
        .then((r) => r.pushManager.getSubscription())
        .then((s) => {
          N(!!s);
          if (s) describeAlerts("Wicket alerts enabled");
        })
        .catch(() => {});
  }, []);
  function keepSummary(x) {
    if (!x?.summary) return;
    setLastSummary((old) =>
      !old || old.seq <= x.seq ? { seq: x.seq, summary: x.summary } : old,
    );
  }
  useEffect(() => {
    cache("lastSummary", lastSummary);
  }, [lastSummary]);
  function addChat(items) {
    C((old) =>
      [...new Map([...old, ...items].map((x) => [x._id, x])).values()]
        .sort((a, b) => b.time - a.time || b._id.localeCompare(a._id))
        .slice(0, 50),
    );
  }
  useEffect(() => {
    let revision = 0,
      boardVersion = -1,
      chatRequest = 0,
      stopped = false;
    const removed = new Set();
    function leaders() {
      const request = ++revision;
      Promise.all([api("leaderboard"), api("leaderboard?scope=game")])
        .then(([all, game]) => {
          if (stopped || request !== revision || all.version < boardVersion)
            return;
          B(all.leaderboard);
          boardVersion = all.version;
          if (game.version >= boardVersion) setGameBoard(game.leaderboard);
        })
        .catch(() => {});
    }
    function receive(x, fresh) {
      keepSummary(x);
      if (x.type === "ball") {
        F((old) => [x, ...old].slice(0, 60));
        if (!fresh || Math.abs(Date.now() - x.time) > 5000) return;
        if (!document.hidden) show(x);
        if (
          alertRef.current &&
          x.wicket &&
          Notification.permission === "granted"
        )
          navigator.serviceWorker?.ready
            .then((r) =>
              r.showNotification("Wicket! " + x.batter, {
                body: x.commentary,
                tag: "demo-" + x.seq,
              }),
            )
            .catch(() => {});
      } else if (x.type === "removed") {
        removed.add(x.id);
        C((old) => old.filter((m) => m._id !== x.id));
      } else if (x.type === "chat" && !removed.has(x._id)) addChat([x]);
      else if (x.type === "leaderboard") {
        if (x.version < boardVersion) return;
        boardVersion = x.version ?? boardVersion;
        if (x.leaderboard) {
          revision++;
          B(x.leaderboard);
          if (x.gameBoard) setGameBoard(x.gameBoard);
        } else leaders();
      } else if (x.type === "update") {
        F((old) =>
          old.map((item) =>
            item.seq === x.seq ? { ...item, ...x, type: "ball" } : item,
          ),
        );
      }
    }
    const stop = followMatch({
      api,
      initial: initialSeq.current,
      status(label, backup) {
        S(label);
        setBackup(backup);
      },
      reset() {
        boardVersion = -1;
        revision++;
        setGameBoard([]);
        B([]);
        C([]);
        removed.clear();
        setLastSummary(null);
        F([]);
      },
      receive,
      sync(cursor, active, polling) {
        const request = ++chatRequest;
        if (!polling) C([]);
        api("chat")
          .then(({ messages }) => {
            if (!active() || request !== chatRequest) return;
            const visible = messages.filter((m) => !removed.has(m._id));
            if (polling) C(visible.reverse());
            else addChat(visible);
          })
          .catch(() => {});
        leaders();
        api("summary")
          .then(({ latest }) => {
            if (active()) keepSummary(latest);
          })
          .catch(() => {});
        if (cursor)
          api(
            "balls?since=" +
              Math.max(0, cursor - (polling ? 8 : 60)) +
              "&through=" +
              cursor,
          )
            .then(({ balls }) => {
              if (!active()) return;
              const saved = new Map(balls.map((x) => [x.seq, x]));
              F((old) =>
                old.map((item) => {
                  const stored = saved.get(item.seq);
                  if (!stored) return item;
                  return {
                    ...item,
                    commentary: ["ai", "ai-cache"].includes(
                      stored.commentarySource,
                    )
                      ? stored.commentary
                      : item.commentary,
                    summary: stored.summary ?? item.summary,
                  };
                }),
              );
            })
            .catch(() => {});
      },
    });
    return () => {
      stopped = true;
      stop();
    };
  }, []);
  useEffect(() => {
    cache("feed", feed.length ? feed : null);
  }, [feed]);
  async function action(fn, login = false) {
    E("");
    if (login && !user) return openDialog();
    D(true);
    try {
      await fn();
    } catch (e) {
      E(e.message);
      if (e.message === "Please sign in.") logout();
    } finally {
      D(false);
    }
  }
  useEffect(() => {
    function sync(e) {
      if (e.key === "session" || e.key === null) {
        U(read("session")?.user);
        P(null);
        setStats(null);
      }
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  async function unsubscribe() {
    const sub = await navigator.serviceWorker
      ?.getRegistration()
      .then((r) => r?.pushManager?.getSubscription());
    if (sub) {
      await api("push", { endpoint: sub.endpoint }, "DELETE");
      await sub.unsubscribe();
    }
  }
  function logout() {
    describeAlerts("");
    alertRef.current = false;
    N(false);
    cache("session", null);
    P(null);
    setStats(null);
    U(null);
  }
  function account(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    action(async () => {
      if (recover) {
        await api("/api/auth/forgot", data);
        setResetSent(true);
        return;
      }
      const session = await api(
        "/api/auth/" + (signup ? "signup" : "login"),
        data,
      );
      finishSignIn(session);
      e.target.reset();
    });
  }
  function finishSignIn(session) {
    cache("session", session);
    U(session.user);
    dialog.current.close();
  }
  function googleAccount() {
    action(async () => {
      const session = await googleSignIn.current((idToken) =>
        api("/api/auth/google", { idToken }),
      );
      if (session) finishSignIn(session);
    });
  }
  const [asked, remember] = useState([]),
    [askInnings, chooseInnings] = useState(0);
  function ask(q) {
    if (status !== "Live") {
      E("Reconnect to ask a question.");
      return;
    }
    if (q.trim())
      action(async () => {
        H(q);
        Q("Checking the score…");
        try {
          const result = await api("ask", {
            question: q,
            innings: askInnings || undefined,
          });
          remember((list) => [{ q, ...result }, ...list].slice(0, 8));
          Q(
            result.answer +
              " · Innings " +
              result.innings +
              " · Delivery #" +
              result.seq,
          );
        } catch (err) {
          Q("");
          throw err;
        }
      });
  }
  const recognition = useRef(null);
  const [language, setLanguage] = useState("en-IN");
  const speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  const summary = lastSummary?.summary ?? feed.find((x) => x.summary)?.summary;
  const recent = display
    .filter((x) => x.innings === b.innings && x.over === b.over)
    .reverse();
  return (
    <>
      <header>
        <div className="wrap row">
          <strong className="logo">
            <svg
              viewBox="0 0 32 32"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M4 22 17 9l6 6-13 13q-2 2-6-6Z" fill="currentColor" />
              <path d="M20 12 29 3" />
              <circle cx="24" cy="24" r="4.5" stroke="white" />
              <path d="m21 27 6-6" stroke="white" strokeWidth="1.5" />
            </svg>
            krikbuzz <small>LIVE</small>
          </strong>
          <div className="row">
            <button
              disabled={busy}
              title={alertStatus || "Wicket alerts"}
              aria-label="Wicket alerts"
              aria-pressed={alerts}
              onClick={() =>
                action(async () => {
                  describeAlerts("");
                  if (alertRef.current) {
                    alertRef.current = false;
                    N(false);
                    return;
                  }
                  if (
                    !("Notification" in window) ||
                    !navigator.serviceWorker ||
                    (await Notification.requestPermission()) !== "granted"
                  )
                    throw Error(
                      "Notifications need browser permission and HTTPS.",
                    );
                  const reg = await navigator.serviceWorker.ready;
                  const { publicKey } = await api("push/key");
                  if (reg.pushManager && publicKey) {
                    let old = await reg.pushManager.getSubscription();
                    if (alerts) {
                      if (old) {
                        if (user)
                          await api(
                            "push",
                            { endpoint: old.endpoint },
                            "DELETE",
                          );
                        await old.unsubscribe();
                      }
                      N(false);
                      alertRef.current = false;
                      return;
                    }
                    if (!user) return openDialog();
                    if (old) {
                      const bytes = old.options.applicationServerKey;
                      const actual = bytes
                        ? btoa(String.fromCharCode(...new Uint8Array(bytes)))
                            .replaceAll("+", "-")
                            .replaceAll("/", "_")
                            .replace(/=+$/, "")
                        : "";
                      if (
                        actual !== publicKey ||
                        (old.expirationTime && old.expirationTime <= Date.now())
                      ) {
                        await api("push", { endpoint: old.endpoint }, "DELETE");
                        await old.unsubscribe();
                        old = null;
                      }
                    }
                    let sub = old;
                    if (!sub) {
                      const raw = atob(
                        publicKey.replaceAll("-", "+").replaceAll("_", "/") +
                          "=",
                      );
                      const applicationServerKey = Uint8Array.from(raw, (c) =>
                        c.charCodeAt(0),
                      );
                      try {
                        sub = await reg.pushManager.subscribe({
                          userVisibleOnly: true,
                          applicationServerKey,
                        });
                      } catch (err) {
                        if (
                          err.name !== "AbortError" ||
                          Notification.permission !== "granted"
                        )
                          throw err;
                        sub = await reg.pushManager.getSubscription();
                        if (!sub) {
                          alertRef.current = true;
                          N(true);
                          describeAlerts(
                            "Tab alerts only. Chrome could not register background push. Check site permissions and your connection. Turn alerts off and on to retry.",
                          );
                          return;
                        }
                      }
                    }
                    try {
                      await api("push", sub.toJSON());
                    } catch (err) {
                      if (!old) await sub.unsubscribe();
                      throw err;
                    }
                    N(true);
                    describeAlerts("Background wicket alerts enabled");
                    return;
                  }
                  describeAlerts(
                    alerts
                      ? ""
                      : "Tab alerts only. Background push unavailable.",
                  );
                  alertRef.current = !alerts;
                  N(!alerts);
                })
              }
            >
              {alerts ? <BellRing /> : <Bell />}
            </button>
            <button
              className="login"
              onClick={() =>
                user
                  ? action(async () => {
                      await unsubscribe().catch(() => {});
                      await api("/api/auth/logout", {});
                      logout();
                    })
                  : openDialog()
              }
            >
              <UserRound />
              {user ? "Sign out" : "Sign in"}
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        {alertStatus && (
          <p role="status" className="meta">
            {alertStatus}
          </p>
        )}
        <Stadium display={display} />
        {user?.role === "admin" && <Admin busy={busy} action={action} />}
        {error && !dialog.current?.open && (
          <div role="alert" className="err">
            {error}{" "}
            <button aria-label="Dismiss error" onClick={() => E("")}>
              ×
            </button>
          </div>
        )}
        <div className="row title">
          <h1>India vs Australia</h1>
          <span className="meta">T20 · Simulated demo</span>
        </div>
        <Preferences
          unsubscribe={unsubscribe}
          b={b}
          user={user}
          logout={logout}
          action={action}
        />
        {status !== "Live" && status !== "Provisional live" && (
          <div role="status" className="recoveryNotice">
            {feed[0] ? (
              <>
                Last confirmed demo score ·{" "}
                {new Date(feed[0].time).toLocaleString()} ·{" "}
              </>
            ) : null}
            {navigator.onLine === false
              ? "Offline · saved data"
              : transport === "Connecting"
                ? "Connecting · free hosting can take a minute to wake"
                : transport}
          </div>
        )}
        {s && <MiniScore s={s} status={connection} />}
        {!s ? (
          <section className="skeleton" role="status">
            <Vector type="loading" />
            {status} · Waiting for a delivery…
            {status.includes("retry") && (
              <button onClick={() => window.location.reload()}>
                Try again
              </button>
            )}
          </section>
        ) : (
          <>
            <div className="hero">
              <Showcase event={status === "Live" ? event : null} />
              <div className="row">
                <b className="live" role="status">
                  ● {connection}
                  {status !== "Live" &&
                    " · " + new Date(b.time).toLocaleTimeString()}
                </b>
                <span>Innings {s.innings % 2 || 2} / 2</span>
              </div>
              <div className="teams">
                <div>
                  <h2>
                    <i className={s.team} />
                    {s.team}
                  </h2>
                  <div className="score" aria-live="polite" aria-atomic="true">
                    <ScoreDigits s={s} /> <small>{s.overs} ov</small>
                  </div>
                </div>
                <div className="opponent">
                  <h2>
                    <i className={s.target ? "India" : "Australia"} />
                    {s.target ? "India" : "Australia"}
                  </h2>
                  {s.target ? s.target - 1 + " runs" : "Yet to bat"}
                </div>
              </div>
              <div className="context">
                <span>
                  CRR <b>{s.runRate.toFixed(2)}</b>
                </span>
                <span>{situation(s)}</span>
                {s.freeHit && !s.ended && <strong>Free hit</strong>}
              </div>
              {!s.ended && (
                <div className="crease">
                  {[s.strike, s.partner].map((index, i) => {
                    const p = s.batters[index];
                    return (
                      <span key={index}>
                        {p.name}
                        {!i && "*"} <b>{p.runs}</b> ({p.balls})
                      </span>
                    );
                  })}
                  {b.bowler && (
                    <span>
                      {b.complete ? "Last over" : "Bowling"} · <b>{b.bowler}</b>
                    </span>
                  )}
                </div>
              )}
              <div className="over">
                <b>Over {b.over}</b>
                {recent.map((x) => (
                  <Chip key={x.seq} b={x} />
                ))}
                <strong>{b.overRuns} runs</strong>
              </div>
            </div>
            {status !== "Live" && (
              <p className="recoveryNotice" role="status">
                {recovery?.extended
                  ? "Extended simulation only. These rounds exceed the official replay window."
                  : b.provisional
                    ? "Provisional score from signed public rounds. The official feed takes priority on reconnect."
                    : "Last confirmed score."}{" "}
                Picks, questions and chat resume with the match server.
              </p>
            )}
            <div className="layout">
              <div className="left">
                <Tabs tabs={tabs} icons={icons} active={tab} choose={T} />
                <motion.section
                  key={tab === 4 || tab === 1 ? "innings" : tab}
                  initial={reduce ? false : { y: 5 }}
                  animate={{ y: 0 }}
                  transition={{ duration: 0.18 }}
                >
                  {tab === 5 && <Squads b={b} />}
                  {tab === 0 && (
                    <>
                      <h2>Ball by ball</h2>
                      {summary && (
                        <details>
                          <summary>{summary.title}</summary>
                          {summary.highlights.map((h) => (
                            <p key={h}>{h}</p>
                          ))}
                        </details>
                      )}
                      <div
                        className="filters"
                        role="group"
                        aria-label="Filter deliveries"
                      >
                        {["All", "Boundaries", "Wickets"].map((f) => (
                          <button
                            key={f}
                            aria-pressed={filter === f}
                            onClick={() => setFilter(f)}
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                      {!visible.length && (
                        <p>No matching deliveries in the recent feed.</p>
                      )}
                      {visible.map((x, i) => (
                        <React.Fragment key={x.seq}>
                          {visible[i - 1]?.over !== x.over ||
                          visible[i - 1]?.innings !== x.innings ? (
                            <h3 className="overLabel">
                              {x.score.team} · Over {x.over} · {x.overRuns} runs
                            </h3>
                          ) : null}
                          <article
                            data-seq={x.provisional ? undefined : x.seq}
                            data-provisional={x.provisional ? x.seq : undefined}
                            data-round={x.outageRound}
                            key={x.seq}
                          >
                            <b>{x.score.overs}</b>
                            <Chip b={x} />
                            <div>
                              <small className="matchup">
                                {x.score.team} · {x.bowler && x.bowler + " to "}
                                {x.batter}
                              </small>
                              <div>
                                {x.provisional && (
                                  <strong>Provisional / </strong>
                                )}
                                {x.commentary}
                              </div>
                            </div>
                          </article>
                        </React.Fragment>
                      ))}
                    </>
                  )}
                  {(tab === 1 || tab === 4) && (
                    <Innings
                      api={api}
                      timeline={timeline}
                      b={b}
                      insights={tab === 4}
                    />
                  )}
                  {tab === 2 && (
                    <Chat
                      chat={chat}
                      action={action}
                      busy={busy || status !== "Live"}
                      user={user}
                    />
                  )}
                  {tab === 3 && (
                    <>
                      <h2>Leaderboard</h2>
                      {mine && (
                        <>
                          <div className="figures personal">
                            <div>
                              <b>{mine.points}</b>My points
                            </div>
                            <div>
                              <b>{mine.played}</b>Scored
                            </div>
                            <div>
                              <b>{mine.exact}</b>Exact
                            </div>
                          </div>
                          <p>
                            Lifetime rank {mine.rank ? "#" + mine.rank : "–"} ·{" "}
                            {mine.accuracy}% exact · Streak {mine.streak} · Best{" "}
                            {mine.best}
                          </p>
                          <details>
                            <summary>
                              My predictions ({mine.recent.length})
                            </summary>
                            {!mine.recent.length && (
                              <p>Pick a bucket to start.</p>
                            )}
                            {mine.recent.map((p) => (
                              <div
                                key={p.innings + "-" + p.over}
                                className="fall"
                              >
                                <span>
                                  Innings {p.innings} · Over {p.over}
                                  <small>
                                    Pick {p.bucket}
                                    {p.actual != null &&
                                      " · Actual " + p.actual}
                                  </small>
                                </span>
                                <b>
                                  {p.void
                                    ? "Voided"
                                    : p.settled
                                      ? p.points + " pts"
                                      : "Pending"}
                                </b>
                              </div>
                            ))}
                          </details>
                          <h3>Top fans</h3>
                        </>
                      )}
                      <div className="filters">
                        {["Lifetime", "Current game"].map((x, i) => (
                          <button
                            key={x}
                            aria-pressed={scope === !!i}
                            onClick={() => setScope(!!i)}
                          >
                            {x}
                          </button>
                        ))}
                      </div>
                      {!(scope ? gameBoard : board).length &&
                        "Make the first prediction."}
                      {(scope ? gameBoard : board).map((x, i) => (
                        <article key={i}>
                          #{i + 1}　{x.name}
                          <b>{x.points} pts</b>
                        </article>
                      ))}
                    </>
                  )}
                </motion.section>
                <a
                  className="gameLink"
                  href="/game/index.html"
                  target="_blank"
                  rel="noopener"
                >
                  <span>
                    <strong>Floodlight Six</strong>
                    <small>
                      Bat or bowl against the computer · Opens in a new tab
                    </small>
                  </span>
                  <b>Play now</b>
                </a>
              </div>
              <aside>
                <section className="predict">
                  <h2>
                    <ChartNoAxesColumn />
                    Predict the over
                  </h2>
                  <p>
                    How many runs in over {n.over}
                    {n.innings !== s.innings ? " next innings" : ""}?
                  </p>
                  <div className="row">
                    {["0-5", "6-10", "11+"].map((bucket) => (
                      <button
                        key={bucket}
                        aria-pressed={picked === bucket}
                        disabled={busy || !!picked || status !== "Live"}
                        onClick={() =>
                          action(async () => {
                            await api("predictions", { ...n, bucket });
                            P({ key, bucket });
                            refreshStats((i) => i + 1);
                          }, true)
                        }
                      >
                        {bucket}
                      </button>
                    ))}
                  </div>
                  <small role="status">
                    {picked
                      ? "Locked in · " + picked + " runs"
                      : "10 pts for exact · 3 pts for adjacent"}
                  </small>
                </section>
                <section>
                  <h2>
                    <Sparkles />
                    Ask the match
                  </h2>
                  <p>
                    <select
                      aria-label="Ask about innings"
                      value={askInnings}
                      onChange={(e) => chooseInnings(+e.target.value)}
                    >
                      <option value={0}>Current innings</option>
                      {timeline.history.map((h) => (
                        <option key={h.seq} value={h.innings}>
                          Game {Math.ceil(h.innings / 2)} · {h.team}
                        </option>
                      ))}
                    </select>
                  </p>
                  {asked.length > 1 && (
                    <details>
                      <summary>Earlier answers</summary>
                      {asked.slice(1).map((a, i) => (
                        <p key={i}>
                          <b>{a.q}</b> {a.answer} · #{a.seq}
                        </p>
                      ))}
                    </details>
                  )}
                  <div className="askOptions">
                    <div className="questions">
                      {[
                        "Who is the top scorer?",
                        "Current run rate?",
                        "Current partnership?",
                        "How many boundaries?",
                        "Last completed over?",
                      ].map((q) => (
                        <button
                          className="prompt"
                          disabled={busy || listening || status !== "Live"}
                          key={q}
                          onClick={() => ask(q)}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                    {speech && (
                      <label>
                        Voice language{" "}
                        <select
                          disabled={listening}
                          value={language}
                          onChange={(e) => setLanguage(e.target.value)}
                        >
                          {languages.map(([code, label]) => (
                            <option key={code} value={code + "-IN"}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <small>
                      Ask in your language. Answers appear in English.
                    </small>
                  </div>
                  <p role="status">{listening ? "Listening…" : answer}</p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      ask(question);
                    }}
                  >
                    <input
                      maxLength="300"
                      aria-label="Ask the match"
                      placeholder="Ask a question…"
                      value={question}
                      onChange={(e) => H(e.target.value)}
                    />
                    {speech && (
                      <button
                        type="button"
                        aria-label={
                          listening ? "Cancel voice" : "Voice question"
                        }
                        disabled={busy || status !== "Live"}
                        aria-pressed={listening}
                        onClick={() => {
                          if (listening) {
                            recognition.current.onresult = null;
                            recognition.current.onerror = null;
                            recognition.current.abort?.();
                            setListening(false);
                            return;
                          }
                          const r = new speech();
                          recognition.current = r;
                          r.lang = language;
                          r.onresult = (e) => {
                            const t = e.results?.[0]?.[0]?.transcript;
                            if (t) ask(t);
                            else E("No speech detected.");
                          };
                          r.onend = () => setListening(false);
                          r.onerror = () => {
                            setListening(false);
                            E(
                              "Voice input unavailable. Type your question instead.",
                            );
                          };
                          try {
                            setListening(true);
                            r.start();
                          } catch {
                            r.onerror();
                          }
                        }}
                      >
                        <Mic />
                      </button>
                    )}
                    <button
                      disabled={busy || status !== "Live"}
                      aria-label="Ask"
                    >
                      Ask
                    </button>
                  </form>
                </section>
              </aside>
            </div>
          </>
        )}
      </main>
      <dialog
        ref={dialog}
        aria-labelledby="account-title"
        onClose={() => {
          E("");
          A(false);
          setRecover(false);
          setResetSent(false);
          setReveal(false);
          dialog.current.querySelector("form")?.reset();
        }}
      >
        <button
          aria-label="Close"
          onClick={() => {
            E("");
            dialog.current.close();
          }}
        >
          <X />
        </button>
        <span className="eyebrow">KRIKBUZZ LIVE</span>
        <h2 id="account-title">
          {recover ? "Reset password" : signup ? "Create account" : "Sign in"}
        </h2>
        {recover && (
          <p role="status">
            {resetSent
              ? "If your account uses Firebase, check your inbox and spam folder. Open the latest link, choose a new password, then return here to sign in."
              : "Enter your account email. Reset links are available for Firebase accounts only."}
          </p>
        )}
        {!resetSent && (
          <form
            onSubmit={account}
            key={recover ? "reset" : signup ? "join" : "login"}
          >
            {signup && (
              <label>
                Display name
                <input
                  name="name"
                  placeholder="Your name"
                  autoComplete="nickname"
                  required
                  maxLength={40}
                />
              </label>
            )}
            <label>
              Email
              <input
                type="email"
                name="email"
                placeholder="you@example.com"
                autoComplete="username"
                required
              />
            </label>
            {!recover && (
              <label>
                Password
                <span className="field">
                  <input
                    name="password"
                    aria-label="Password"
                    type={reveal ? "text" : "password"}
                    autoComplete={signup ? "new-password" : "current-password"}
                    minLength={signup ? 8 : 6}
                    maxLength={256}
                    placeholder={
                      signup ? "At least 8 characters" : "Your password"
                    }
                    required
                  />
                  <button
                    type="button"
                    aria-pressed={reveal}
                    onClick={() => setReveal(!reveal)}
                  >
                    {reveal ? "Hide" : "Show"}
                  </button>
                </span>
              </label>
            )}
            <button disabled={busy}>
              {busy
                ? "Please wait"
                : recover
                  ? "Send reset link"
                  : signup
                    ? "Join"
                    : "Sign in"}
            </button>
          </form>
        )}
        <span role="alert">{dialog.current?.open ? error : ""}</span>
        {googleReady && !recover && (
          <div className="googleSignIn">
            <span>or</span>
            <button type="button" onClick={googleAccount} disabled={busy}>
              Continue with Google
            </button>
          </div>
        )}
        {!signup && !recover && (
          <button
            className="accountLink"
            disabled={busy}
            onClick={() => {
              E("");
              setReveal(false);
              setRecover(true);
            }}
          >
            Forgot password?
          </button>
        )}
        <button
          className="accountLink"
          disabled={busy}
          onClick={() => {
            E("");
            setReveal(false);
            setResetSent(false);
            A(!recover && !signup);
            setRecover(false);
          }}
        >
          {recover
            ? "Back to sign in"
            : signup
              ? "Already registered? Sign in"
              : "Create a fan account"}
        </button>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
navigator.serviceWorker?.register("/sw.js");
