// Original vector artwork. A bounded burst and a rotating three-dot loading indicator.
import { writeFileSync } from "node:fs";
for (const [name, rgb, n] of [
  ["boundary", [0.76, 1, 0.4, 1], 10],
  ["wicket", [1, 0.4, 0.35, 1], 8],
  ["loading", [0.03, 0.53, 0.41, 1], 3],
]) {
  const loading = name === "loading",
    fixed = (k) => ({ a: 0, k });
  const tween = (from, to) => ({
    a: 1,
    k: [
      {
        t: 0,
        s: [from],
        i: { x: [0.67], y: [0.67] },
        o: { x: [0.33], y: [0.33] },
      },
      { t: 30, s: [to] },
    ],
  });
  const layers = Array.from({ length: n }, (_, index) => {
    const deg = (index * 360) / n;
    return {
      ty: 4,
      ind: index + 1,
      nm: name + index,
      ip: 0,
      op: 30,
      st: 0,
      sr: 1,
      ks: {
        a: fixed([0, 0, 0]),
        p: fixed([50, 50, 0]),
        s: fixed([100, 100, 100]),
        o: loading ? fixed(100 - index * 22) : tween(100, 0),
        r: tween(deg, deg + (loading ? 360 : 32)),
      },
      shapes: [
        {
          ty: loading ? "el" : "rc",
          d: 1,
          p: fixed([0, -31]),
          s: fixed(loading ? [18, 18] : [6, 23]),
          r: fixed(3),
        },
        { ty: "fl", c: fixed(rgb), o: fixed(100), r: 1 },
      ],
    };
  });
  writeFileSync(
    "frontend/" + name + ".json",
    JSON.stringify({
      v: "5.9.0",
      fr: 30,
      ip: 0,
      op: 30,
      w: 100,
      h: 100,
      assets: [],
      layers,
    }) + "\n",
  );
}
