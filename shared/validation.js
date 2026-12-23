/** @param {unknown} s @param {number} max */
export const valid = (s, max) =>
  typeof s === "string" && s.trim().length > 0 && s.length <= max;
