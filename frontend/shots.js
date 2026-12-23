// The demo has no tracking feed. Place each illustration deterministically so
// filtering, reconnecting or loading history cannot change its geometry.
export function shot(b) {
  let seed = (b.seq * 2654435761) >>> 0;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const azimuth = random() * Math.PI * 2;
  const bounce = [(random() - 0.5) * 1.95, 0, 1 + random() * 7];
  const run = b.result;
  const color = b.wicket
    ? "#ff6683"
    : run === 6
      ? "#e3b2ff"
      : run === 4
        ? "#ccff65"
        : run === 0
          ? "#90d8ff"
          : "#fff2bf";
  const points = [];
  if (b.wicket || !b.legal || run === 0) {
    // Inbound delivery and bounce. Never draw a scoring shot for a dot or extra.
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const z = -9.5 + 19 * t;
      const d =
        (z - bounce[2]) / (z < bounce[2] ? bounce[2] + 9.5 : 9.5 - bounce[2]);
      points.push([
        bounce[0] * Math.min(1, t * 2) * (1 - t * 0.72),
        0.25 + Math.abs(d) * (d < 0 ? 2 : 1),
        z,
      ]);
    }
  } else {
    const distance =
      run === 6 ? 76 + random() * 6 : run === 4 ? 70 : 12 + random() * 42;
    const height =
      run === 6
        ? 17 + random() * 10
        : run === 4
          ? 2 + random() * 6
          : 1 + random() * 3;
    for (let i = 0; i <= 28; i++) {
      const t = i / 28;
      points.push([
        Math.sin(azimuth) * distance * t,
        0.6 + 4 * height * t * (1 - t),
        9 * (1 - t) - Math.cos(azimuth) * distance * t,
      ]);
    }
  }
  return {
    seq: b.seq,
    batter: b.batter,
    result: b.result,
    bounce,
    color,
    points,
  };
}
export const filters = {
  All: () => true,
  Boundaries: (b) => [4, 6].includes(b.result),
  Dots: (b) => b.result === 0,
  Wickets: (b) => b.wicket,
};
