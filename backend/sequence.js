// Accept decimal cursors only. Blank values and repeated parameters are ambiguous.
export function sequence(input, fallback = 0) {
  if (input === undefined) return fallback;
  if (typeof input !== "string" || !/^[0-9]+$/.test(input)) return null;
  const n = Number(input);
  return Number.isSafeInteger(n) ? n : null;
}
