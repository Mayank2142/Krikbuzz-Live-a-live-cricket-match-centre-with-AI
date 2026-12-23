const root = "/api/matches/demo/";
export function read(k) {
  try {
    return JSON.parse(localStorage.getItem(k) || "null");
  } catch {
    return null;
  }
}
export function cache(k, value) {
  try {
    if (value == null) localStorage.removeItem(k);
    else localStorage.setItem(k, JSON.stringify(value));
  } catch {
    /* Quota or private browsing must not interrupt the live match. */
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
