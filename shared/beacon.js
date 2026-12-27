import { fetchBeacon } from "drand-client";

// Pinned Quicknet parameters. A relay supplies only a signed round, never
// chain metadata, a clock, match state or the outcome itself.
const chain = {
  public_key:
    "83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a",
  schemeID: "bls-unchained-g1-rfc9380",
};
export const relays = ["https://api.drand.sh", "https://api3.drand.sh"];
const genesis = 1692803367000;
export const limitRounds = 120;
export const period = 3000;
export const release = (round) => genesis + (round - 1) * period;
export const firstRound = (time) =>
  Math.ceil((time + 3100 - genesis) / period) + 1;

export async function verify(round, data) {
  if (
    !Number.isSafeInteger(round) ||
    round < 1 ||
    data?.round !== round ||
    typeof data.signature !== "string" ||
    !/^[0-9a-f]{96}$/.test(data.signature)
  )
    throw Error("Invalid round");
  const bytes = Uint8Array.from(data.signature.match(/../g), (hex) =>
    parseInt(hex, 16),
  );
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const randomness = Array.from(hash, (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  const client = {
    options: { disableBeaconVerification: false },
    chain: () => ({ info: async () => chain }),
    get: async () => ({ round, randomness, signature: data.signature }),
  };
  await fetchBeacon(client, round);
  const sample = hash.find((x) => x < 252);
  if (sample === undefined) throw Error("No sample");
  return [0, 0, 1, 1, 1, 2, 2, 3, 4, 4, 6, "W", "Wd", "Nb"][sample % 14];
}

export async function outcome(
  round,
  signal,
  request = fetch,
  now = Date.now(),
) {
  if (!Number.isSafeInteger(round) || round < 1 || release(round) > now)
    throw Error("Round not released");
  const done = new AbortController();
  const timeout = AbortSignal.timeout(3200);
  const stop = AbortSignal.any([
    timeout,
    done.signal,
    ...(signal ? [signal] : []),
  ]);
  try {
    return await Promise.any(
      relays.map(async (host, i) => {
        if (i) await new Promise((resolve) => setTimeout(resolve, 350));
        stop.throwIfAborted();
        const r = await request(host + "/v2/beacons/quicknet/rounds/" + round, {
          signal: stop,
          credentials: "omit",
          referrerPolicy: "no-referrer",
          redirect: "error",
        });
        if (!r.ok) throw Error("Relay unavailable");
        const result = await verify(round, await r.json());
        stop.throwIfAborted();
        return result;
      }),
    );
  } finally {
    done.abort();
  }
}
