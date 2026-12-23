import { bets, board, matches, demo, myPredictions } from "../database/db.js";
export async function personal(user) {
  const [data, ranked] = await Promise.all([
    myPredictions(user),
    bets
      .aggregate([
        { $match: { matchId: "demo", void: { $ne: true } } },
        { $group: { _id: "$user", points: { $sum: "$points" } } },
        {
          $set: {
            order: { negative: { $multiply: ["$points", -1] }, user: "$_id" },
          },
        },
        {
          $setWindowFields: {
            sortBy: { order: 1 },
            output: { rank: { $documentNumber: {} } },
          },
        },
        { $match: { _id: user } },
      ])
      .next(),
  ]);
  let streak = 0,
    best = 0;
  for await (const pick of bets
    .find(
      { matchId: "demo", user, settled: true, void: { $ne: true } },
      { projection: { points: 1 } },
    )
    .sort({ innings: 1, over: 1 })) {
    streak = pick.points === 10 ? streak + 1 : 0;
    best = Math.max(best, streak);
  }
  return {
    ...data,
    streak,
    best,
    rank: ranked?.rank ?? null,
    accuracy: data.played ? Math.round((100 * data.exact) / data.played) : 0,
  };
}
export async function standings(game) {
  const m = await matches.findOne(demo);
  const innings = Math.ceil(m.score.innings / 2) * 2;
  return {
    game: innings / 2,
    version: m.version || 0,
    leaderboard: await board(
      game ? { innings: { $in: [innings - 1, innings] } } : {},
    ),
  };
}
