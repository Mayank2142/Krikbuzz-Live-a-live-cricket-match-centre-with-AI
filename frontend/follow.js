import { publicBall } from "../shared/delivery.js";
// One cursor for both transports. Only a contiguous delivery advances it.
export function followMatch({ api, initial, status, reset, receive, sync }) {
  let cursor = initial,
    head = 0,
    initialized = false;
  let socket,
    watchdog,
    retryTimer,
    pollTimer,
    generation = 0;
  let stopped = false,
    fallback = false,
    delay = 500,
    pollDelay = 800;
  let lastProgress = Date.now(),
    nextSync = 0;

  function detach() {
    clearTimeout(watchdog);
    if (!socket) return;
    socket.onmessage = socket.onopen = socket.onclose = socket.onerror = null;
    socket.close();
    socket = null;
  }
  function accept(ball) {
    if (ball.type !== "ball" || !Number.isSafeInteger(ball.seq))
      throw Error("Invalid delivery");
    if (ball.seq <= cursor) return;
    if (ball.seq !== cursor + 1 || !ball.score) throw Error("Delivery gap");
    cursor = ball.seq;
    lastProgress = Date.now();
    receive(publicBall(ball), cursor > head);
  }
  function report() {
    status(
      cursor < head
        ? "Catching up"
        : Date.now() - lastProgress > 9000
          ? "Score delayed"
          : "Live",
      fallback,
    );
  }
  function refresh() {
    const cycle = generation;
    sync(cursor, () => !stopped && cycle === generation, fallback);
  }
  function offline(error) {
    status(
      error?.status === 503
        ? "Connecting to match storage…"
        : "Offline · retrying",
      false,
    );
  }
  async function poll(cycle) {
    if (stopped || cycle !== generation) return;
    try {
      // Cap each replay batch. Refresh older commentary separately.
      const through = cursor + 60;
      const { balls } = await api(
        "balls?since=" + cursor + "&through=" + through,
      );
      if (stopped || cycle !== generation) return;
      if (!Array.isArray(balls)) throw Error("Unavailable history");
      for (const ball of balls) accept(ball);
      if (cursor < head && !balls.length) throw Error("Incomplete history");
      report();
      if (Date.now() >= nextSync) {
        nextSync = Date.now() + 5000;
        refresh();
      }
      pollDelay =
        balls.length === 60 || cursor < head ? 0 : document.hidden ? 3000 : 800;
    } catch (error) {
      if (stopped || cycle !== generation) return;
      offline(error);
      pollDelay = Math.min(8000, Math.max(1000, pollDelay * 2));
    }
    pollTimer = setTimeout(() => poll(cycle), pollDelay);
  }
  function retry(error) {
    if (stopped) return;
    detach();
    if (!initialized) offline(error);
    else if (!fallback) {
      fallback = true;
      nextSync = 0;
      void poll(++generation);
    }
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, delay + Math.random() * delay * 0.3);
    delay = Math.min(delay * 2, 15000);
  }
  let connecting = false,
    epoch = 0;
  async function connect() {
    retryTimer = null;
    if (stopped || connecting) return;
    connecting = true;
    const connection = epoch;
    try {
      // Compare against the cursor at request time: polling may advance
      // during this request. A stale response must never rewind a live score.
      const before = cursor;
      const [match] = await api("/api/matches");
      if (connection !== epoch) return;
      if (stopped) return;
      if (!Number.isSafeInteger(match?.seq) || match.seq < 0)
        throw Error("Invalid match");
      if (before > match.seq && cursor === before) {
        clearTimeout(pollTimer);
        generation++;
        fallback = false;
        initialized = false;
        reset();
        cursor = 0;
      }
      head = Math.max(cursor, match.seq);
      if (!initialized) {
        if (!cursor) cursor = Math.max(0, head - 40);
        initialized = true;
        lastProgress = Date.now();
      }
      const ws = new WebSocket(
        (location.protocol === "https:" ? "wss" : "ws") +
          "://" +
          location.host +
          "/ws?matchId=demo&since=" +
          cursor,
      );
      socket = ws;
      const arm = () => {
        clearTimeout(watchdog);
        watchdog = setTimeout(() => {
          if (!fallback) status("Score delayed", false);
          retry();
        }, 6500);
      };
      arm();
      ws.onerror = ws.onclose = retry;
      ws.onopen = () => {
        if (!fallback) {
          report();
          refresh();
        }
      };
      ws.onmessage = ({ data }) => {
        try {
          const x = JSON.parse(data);
          if (x.type === "resync") return retry();
          if (x.type !== "ball") {
            if (!fallback)
              receive(x.type === "update" ? publicBall(x) : x, false);
            return;
          }
          if (!Number.isSafeInteger(x.seq) || !x.score) return retry();
          // An open connection can still be silent. Keep polling until data arrives.
          if (fallback && x.seq < cursor) return;
          accept(x);
          if (fallback) {
            fallback = false;
            generation++;
            clearTimeout(pollTimer);
            refresh();
          }
          delay = 500;
          arm();
          report();
        } catch {
          retry();
        }
      };
    } catch (error) {
      if (connection === epoch) retry(error);
    } finally {
      if (connection === epoch) connecting = false;
    }
  }
  function resume() {
    if (stopped || document.hidden) return;
    delay = 500;
    pollDelay = 800;
    if (retryTimer) {
      clearTimeout(retryTimer);
      void connect();
    }
    if (fallback) {
      clearTimeout(pollTimer);
      nextSync = 0;
      void poll(++generation);
    }
  }
  function disconnect() {
    if (stopped) return;
    epoch++;
    connecting = false;
    detach();
    clearTimeout(retryTimer);
    retryTimer = null;
    clearTimeout(pollTimer);
    generation++;
    fallback = false;
    offline();
  }
  function restore() {
    if (stopped || document.hidden || navigator.onLine === false) return;
    if (!socket && !retryTimer && !connecting) {
      void connect();
      return;
    }
    resume();
  }
  window.addEventListener("offline", disconnect);
  window.addEventListener("pageshow", restore);
  window.addEventListener("online", restore);
  document.addEventListener("visibilitychange", restore);
  void connect();
  return () => {
    stopped = true;
    window.removeEventListener("offline", disconnect);
    window.removeEventListener("pageshow", restore);
    window.removeEventListener("online", restore);
    document.removeEventListener("visibilitychange", restore);
    detach();
    clearTimeout(pollTimer);
    clearTimeout(retryTimer);
  };
}
