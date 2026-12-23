import React, { useState, useRef } from "react";
import { api, cache, read } from "./client.js";
export function Chat({ chat, action, busy, user }) {
  const [muted, mute] = useState(() => read("muted") || []);
  const [reported, report] = useState([]);
  const draft = useRef(null);
  function save(list) {
    mute(list);
    cache("muted", list);
  }
  return (
    <>
      <h2>Fan chat</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = e.target;
          const text = f.message.value;
          if (draft.current?.text !== text)
            draft.current = { text, clientId: crypto.randomUUID() };
          action(async () => {
            await api("chat", draft.current);
            draft.current = null;
            f.reset();
          }, true);
        }}
      >
        <input
          disabled={busy}
          name="message"
          aria-label="Chat message"
          required
          maxLength="300"
          placeholder="Join the conversation…"
        />
        <button disabled={busy} aria-label="Send message">
          Send
        </button>
      </form>
      {muted.length > 0 && (
        <button onClick={() => save([])}>Unmute all ({muted.length})</button>
      )}
      <div aria-live="polite">
        {!chat.length && "Start the conversation."}
        {chat
          .filter((x) => !muted.includes(x.author))
          .map((x) => (
            <div className="bubble" key={x._id}>
              <p>
                <b>
                  {x.name}
                  {x.author === user?.id && user ? " · You" : ""}
                </b>
                　{x.text}
              </p>
              <small>
                {new Date(x.time).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </small>
              {x.author && x.author !== user?.id && (
                <button onClick={() => save([...muted, x.author])}>Mute</button>
              )}
              <button
                disabled={busy || reported.includes(x._id)}
                onClick={() =>
                  action(async () => {
                    await api("chat/" + x._id + "/report", {});
                    report((r) => [...r, x._id]);
                  }, true)
                }
              >
                {reported.includes(x._id) ? "Reported" : "Report"}
              </button>
            </div>
          ))}
      </div>
    </>
  );
}
