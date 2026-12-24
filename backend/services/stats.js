const Ball = require('../models/Ball');

function oversOf(legalBalls) {
  return Math.floor(legalBalls / 6) + '.' + (legalBalls % 6);
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function scopeMatch(matchId, scope) {
  if (scope === 'whole_match') return { matchId };
  const last = await Ball.findOne({ matchId }).sort({ seq: -1 }).select('innings').lean();
  return { matchId, innings: last ? last.innings : 1 };
}

function scopeInfo(match, scope) {
  return {
    scope: scope === 'whole_match' ? 'whole_match' : 'current_innings',
    innings: match.innings === undefined ? 'all' : match.innings,
  };
}

const sumIf = (condition) => ({ $sum: { $cond: [condition, 1, 0] } });

async function topScorers(matchId, { scope } = {}) {
  const match = await scopeMatch(matchId, scope);
  const rows = await Ball.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$batter',
        runs: { $sum: '$batRuns' },
        ballsFaced: sumIf('$legal'),
        fours: sumIf({ $eq: ['$batRuns', 4] }),
        sixes: sumIf({ $eq: ['$batRuns', 6] }),
      },
    },
    { $sort: { runs: -1, ballsFaced: 1 } },
    { $limit: 3 },
  ]);
  return {
    ...scopeInfo(match, scope),
    topScorers: rows.map((r) => ({
      batter: r._id,
      runs: r.runs,
      ballsFaced: r.ballsFaced,
      fours: r.fours,
      sixes: r.sixes,
    })),
  };
}

async function topWicketTakers(matchId, { scope } = {}) {
  const match = await scopeMatch(matchId, scope);
  const rows = await Ball.aggregate([
    { $match: { ...match, wicket: true, wicketType: { $ne: 'run out' } } },
    { $group: { _id: '$bowler', wickets: { $sum: 1 } } },
    { $sort: { wickets: -1 } },
    { $limit: 3 },
  ]);
  return {
    ...scopeInfo(match, scope),
    topWicketTakers: rows.map((r) => ({ bowler: r._id, wickets: r.wickets })),
  };
}

async function inningsScore(matchId, { scope } = {}) {
  const match = await scopeMatch(matchId, scope);
  const [agg] = await Ball.aggregate([
    { $match: match },
    {
      $group: {
        _id: null,
        runs: { $sum: '$runs' },
        extras: { $sum: '$extras' },
        wickets: sumIf('$wicket'),
        legalBalls: sumIf('$legal'),
      },
    },
  ]);
  if (!agg) return { ...scopeInfo(match, scope), runs: 0, wickets: 0, overs: '0.0', runRate: 0, extras: 0 };
  const runRate = agg.legalBalls
    ? Math.round((agg.runs / agg.legalBalls) * 6 * 100) / 100
    : 0;
  return {
    ...scopeInfo(match, scope),
    runs: agg.runs,
    wickets: agg.wickets,
    overs: oversOf(agg.legalBalls),
    runRate,
    extras: agg.extras,
  };
}

async function playerStats(matchId, { name, scope } = {}) {
  const safe = String(name || '').trim().slice(0, 40);
  if (!safe) return { error: 'A player name is required' };
  const match = await scopeMatch(matchId, scope);
  const re = new RegExp(escapeRegExp(safe), 'i');

  const batting = await Ball.aggregate([
    { $match: { ...match, batter: re } },
    {
      $group: {
        _id: '$batter',
        runs: { $sum: '$batRuns' },
        ballsFaced: sumIf('$legal'),
        fours: sumIf({ $eq: ['$batRuns', 4] }),
        sixes: sumIf({ $eq: ['$batRuns', 6] }),
      },
    },
    { $limit: 5 },
  ]);
  const bowling = await Ball.aggregate([
    { $match: { ...match, bowler: re } },
    {
      $group: {
        _id: '$bowler',
        legalBalls: sumIf('$legal'),
        runsConceded: { $sum: '$runs' },
        wickets: sumIf({ $and: ['$wicket', { $ne: ['$wicketType', 'run out'] }] }),
      },
    },
    { $limit: 5 },
  ]);

  if (batting.length === 0 && bowling.length === 0) {
    return { ...scopeInfo(match, scope), found: false };
  }
  return {
    ...scopeInfo(match, scope),
    found: true,
    batting: batting.map((r) => ({
      player: r._id,
      runs: r.runs,
      ballsFaced: r.ballsFaced,
      fours: r.fours,
      sixes: r.sixes,
    })),
    bowling: bowling.map((r) => ({
      player: r._id,
      overs: oversOf(r.legalBalls),
      runsConceded: r.runsConceded,
      wickets: r.wickets,
    })),
  };
}

async function boundaryCounts(matchId, { scope } = {}) {
  const match = await scopeMatch(matchId, scope);
  const [agg] = await Ball.aggregate([
    { $match: match },
    {
      $group: {
        _id: null,
        fours: sumIf({ $eq: ['$batRuns', 4] }),
        sixes: sumIf({ $eq: ['$batRuns', 6] }),
      },
    },
  ]);
  return { ...scopeInfo(match, scope), fours: agg ? agg.fours : 0, sixes: agg ? agg.sixes : 0 };
}

async function lastBalls(matchId, { count } = {}) {
  const limit = Math.min(Math.max(parseInt(count, 10) || 3, 1), 6);
  const rows = await Ball.find({ matchId }).sort({ seq: -1 }).limit(limit).lean();
  return {
    lastBalls: rows.map((r) => ({
      seq: r.seq,
      innings: r.innings,
      overNumber: r.over + 1,
      batter: r.batter,
      bowler: r.bowler,
      runs: r.runs,
      extraType: r.extraType,
      wicket: r.wicket,
      wicketType: r.wicketType,
    })),
  };
}

module.exports = {
  topScorers,
  topWicketTakers,
  inningsScore,
  playerStats,
  boundaryCounts,
  lastBalls,
};