import React, { useState, useEffect } from "react";
import { api } from "./client.js";
export function Admin({ action, busy }) {
  const [snapshot, set] = useState(null),
    [queue, reports] = useState([]),
    [error, fail] = useState(false);
  async function update() {
    const [x, y] = await Promise.all([
      api("/api/admin/overview"),
      api("/api/admin/reports"),
    ]);
    set(x);
    reports(y.reports);
    fail(false);
  }
  useEffect(() => {
    const run = () => update().catch(() => fail(true));
    run();
    const timer = setInterval(run, 10000);
    return () => clearInterval(timer);
  }, []);
  return (
    <section>
      <h2>Match control</h2>
      {error && <p role="alert">Refresh failed. Retrying…</p>}
      {snapshot && (
        <>
          <p>
            Delivery #{snapshot.seq} · {snapshot.ageMs} ms old at refresh ·{" "}
            {snapshot.clients} sockets on this server
          </p>
          <p>
            MongoDB connected · Redis {snapshot.redis} · Last fan-out{" "}
            {snapshot.delay ?? "–"} ms
          </p>
          <p>
            {snapshot.ai.provider} · {snapshot.pending} jobs ·{" "}
            {snapshot.ai.retryAt > Date.now()
              ? "Cooling down"
              : "Available"}{" "}
          </p>
          <p>
            {Object.entries(snapshot.ai.counts)
              .map(([k, v]) => k + " " + v)
              .join(" · ")}
          </p>
        </>
      )}
      <button
        disabled={busy}
        onClick={() =>
          action(async () => {
            await api("simulate", {});
            await update();
          })
        }
      >
        Simulate delivery
      </button>
      <h3>Reports</h3>
      {!queue.length && <p>No pending reports.</p>}
      {queue.map((x) => (
        <div key={x._id}>
          <b>{x.name}</b> {x.text}
          {["hide", "dismiss"].map((decision) => (
            <button
              key={decision}
              disabled={busy}
              onClick={() =>
                action(async () => {
                  await api("/api/admin/reports/" + x._id + "/resolve", {
                    action: decision,
                  });
                  await update();
                })
              }
            >
              {decision}
            </button>
          ))}
        </div>
      ))}
    </section>
  );
}
