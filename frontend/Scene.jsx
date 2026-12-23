import React, { useEffect, useRef, useState } from "react";
export function Scene({ kind, view, fallback }) {
  const ref = useRef(null),
    render = useRef(null),
    latest = useRef(view);
  const [state, set] = useState("waiting");
  useEffect(() => {
    latest.current = view;
    render.current?.(view);
  }, [view]);
  useEffect(() => {
    const canvas = ref.current;
    if (navigator.connection?.saveData) {
      set("fallback");
      return;
    }
    const abort = new AbortController();
    const fail = () => {
      if (!abort.signal.aborted) {
        set("fallback");
        render.current = null;
        abort.abort();
      }
    };
    const observer = new IntersectionObserver(
      async (entries) => {
        if (!entries[0].isIntersecting) return;
        observer.disconnect();
        try {
          const { stage } = await import("./stage.js");
          if (abort.signal.aborted) return;
          const update = await stage(canvas, kind, abort.signal, fail);
          if (!abort.signal.aborted) {
            render.current = update;
            update(latest.current);
            set("ready");
          }
        } catch {
          fail();
        }
      },
      { rootMargin: "100px" },
    );
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      abort.abort();
      render.current = null;
    };
  }, [kind]);
  return (
    <div className={"scene " + kind} data-render={state} aria-hidden="true">
      <canvas ref={ref} style={{ opacity: state === "ready" ? 1 : 0 }} />
      {state !== "ready" && fallback}
    </div>
  );
}
