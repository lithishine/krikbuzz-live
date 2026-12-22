const express = require('express');
const Ball = require('../models/Ball');

const { getScoreboard } = require('../services/scoreboard');

const router = express.Router();

const MATCHES = [
  { id: 'demo', name: 'Blue Tigers vs Red Falcons', status: 'live' },
];

function findMatch(id) {
  return MATCHES.find((m) => m.id === id);
}

router.get('/', (req, res) => {
  res.json({ matches: MATCHES });
});

router.get('/:id/balls', async (req, res) => {
  if (!findMatch(req.params.id)) {
    return res.status(404).json({ error: 'Match not found' });
  }
  const since = Number(req.query.since) || 0;

  const balls = await Ball.find({
    matchId: req.params.id,
    seq: { $gt: since },
  })
    .sort({ seq: 1 })
    .select('-_id -__v')
    .lean();

  res.json({ balls });
});

router.get('/:id/scoreboard', async (req, res) => {
  if (!findMatch(req.params.id)) {
    return res.status(404).json({ error: 'Match not found' });
  }
  res.json(await getScoreboard(req.params.id));
});

module.exports = { router, findMatch };

//MATCHES is a fixed list for now, with just the demo match.
//seq: { $gt: since } means "sequence number greater than since". Sorting by seq keeps the order correct.
//If since is missing, it counts as 0, so you get all balls.
//.select('-_id -__v') hides MongoDB's internal fields.