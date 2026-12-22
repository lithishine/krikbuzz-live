const Ball = require('../models/Ball');

function formatOvers(legalBalls) {
  return Math.floor(legalBalls / 6) + '.' + (legalBalls % 6);
}

async function getScoreboard(matchId) {
  const last = await Ball.findOne({ matchId }).sort({ seq: -1 }).lean();
  if (!last) {
    return {
      matchId,
      innings: 1,
      runs: 0,
      wickets: 0,
      overs: '0.0',
      legalBalls: 0,
      runRate: 0,
      extras: 0,
      lastSeq: 0,
    };
  }

  const [agg] = await Ball.aggregate([
    { $match: { matchId, innings: last.innings } },
    {
      $group: {
        _id: null,
        runs: { $sum: '$runs' },
        extras: { $sum: '$extras' },
        wickets: { $sum: { $cond: ['$wicket', 1, 0] } },
        legalBalls: { $sum: { $cond: ['$legal', 1, 0] } },
      },
    },
  ]);

  const runRate = agg.legalBalls
    ? Math.round((agg.runs / agg.legalBalls) * 6 * 100) / 100
    : 0;

  return {
    matchId,
    innings: last.innings,
    runs: agg.runs,
    wickets: agg.wickets,
    overs: formatOvers(agg.legalBalls),
    legalBalls: agg.legalBalls,
    runRate,
    extras: agg.extras,
    lastSeq: last.seq,
  };
}

module.exports = { getScoreboard };