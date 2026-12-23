const Ball = require('../models/Ball');
const Prediction = require('../models/Prediction');
const { bucketOf, pointsFor } = require('./buckets');

async function settlePredictions(matchId) {
  const pending = await Prediction.find({ matchId, scored: false }).lean();
  if (pending.length === 0) return 0;

  const groups = new Map();
  for (const p of pending) {
    const key = p.innings + ':' + p.over;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }

  let settled = 0;
  for (const preds of groups.values()) {
    const { innings, over } = preds[0];
    const balls = await Ball.find({ matchId, innings, over })
      .select('legal runs')
      .lean();
    const legalCount = balls.filter((b) => b.legal).length;

    let complete = legalCount >= 6;
    if (!complete) {
      const later = await Ball.exists({
        matchId,
        $or: [{ innings: { $gt: innings } }, { innings, over: { $gt: over } }],
      });
      complete = Boolean(later);
    }
    if (!complete) continue;

    const overRuns = balls.reduce((sum, b) => sum + b.runs, 0);
    const actual = balls.length ? bucketOf(overRuns) : null;

    for (const p of preds) {
      const points = actual ? pointsFor(p.bucket, actual) : 0;
      const result = await Prediction.updateOne(
        { _id: p._id, scored: false },
        { $set: { scored: true, points, actualBucket: actual, overRuns } }
      );
      settled += result.modifiedCount;
    }
  }
  return settled;
}

async function getLeaderboard(matchId) {
  const rows = await Prediction.aggregate([
    { $match: { matchId } },
    {
      $group: {
        _id: '$userId',
        points: { $sum: '$points' },
        predictions: { $sum: 1 },
        correct: { $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] } },
      },
    },
    { $sort: { points: -1, correct: -1, _id: 1 } },
    { $limit: 100 },
    { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
    { $unwind: '$user' },
  ]);

  let rank = 0;
  let prevPoints = null;
  return rows.map((r, i) => {
    if (r.points !== prevPoints) {
      rank = i + 1;
      prevPoints = r.points;
    }
    return {
      rank,
      userId: r._id,
      name: r.user.name,
      points: r.points,
      correct: r.correct,
      predictions: r.predictions,
    };
  });
}

module.exports = { settlePredictions, getLeaderboard };