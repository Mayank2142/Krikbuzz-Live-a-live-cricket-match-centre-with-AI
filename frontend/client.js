import { publicBall } from "../shared/delivery.js";
const root = "/api/matches/demo/";
let memorySession;
export function read(k) {
  if (k === "session" && memorySession !== undefined) return memorySession;
  try {
    const value = JSON.parse(localStorage.getItem(k) || "null");
    if (["muted", "feed", "history"].includes(k) && !Array.isArray(value))
      return null;
    if (
      k === "feed" &&
      !value.every(
        (b) =>
          b?.score?.batters?.length === 11 &&
          Number.isSafeInteger(b.seq) &&
          b.next &&
          typeof b.score.runRate === "number",
      )
    )
      return null;
    if (k === "timeline" && !Array.isArray(value?.deliveries)) return null;
    if (
      k === "squadStats" &&
      (!Array.isArray(value?.teams) ||
        value.teams.length !== 2 ||
        !value.teams.every(
          (t) =>
            Array.isArray(t.players) &&
            t.players.length === 11 &&
            t.players.every(
              (p) =>
                Number.isFinite(p?.recent?.runs) && typeof p.name === "string",
            ),
        ))
    )
      return null;
    if (k === "session" && !value?.token) return null;
    if (k === "lastSummary" && !Array.isArray(value?.summary?.highlights))
      return null;
    if (
      k === "history" &&
      !value.every((h) => h && Number.isSafeInteger(h.innings))
    )
      return null;
    if (k === "theme" && !["dark", "light", "system"].includes(value))
      return "system";
    if (
      k === "timeline" &&
      !value.deliveries.every(
        (x) => x && Number.isSafeInteger(x.seq) && x.over >= 1 && x.over <= 20,
      )
    )
      return null;
    if (k === "feed") return value.filter((b) => !b.buffered).map(publicBall);
    return value;
  } catch {
    return null;
  }
}
export function cache(k, value) {
  if (k === "session") memorySession = undefined;
  try {
    if (value == null) localStorage.removeItem(k);
    else localStorage.setItem(k, JSON.stringify(value));
  } catch {
    if (k === "session")
      memorySession =
        value; /* Quota or private browsing must not interrupt the live match. */
  }
}
export async function api(path, data, method) {
  const r = await fetch(path.startsWith("/") ? path : root + path, {
    signal: AbortSignal.timeout(15000),
    method: method || (data ? "POST" : "GET"),
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + read("session")?.token,
    },
    body: JSON.stringify(data),
  });
  const body = r.status === 204 ? {} : await r.json().catch(() => ({}));
  if (!r.ok)
    throw Object.assign(Error(body.error || "Try again shortly."), {
      status: r.status,
    });
  return body;
}
