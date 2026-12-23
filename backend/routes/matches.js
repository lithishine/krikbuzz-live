const { getLeaderboard } = require('../services/predictionService');
const express = require('express');
const Ball = require('../models/Ball');


const { getScoreboard } = require('../services/scoreboard');

const Prediction = require('../models/Prediction');
const { requireAuth } = require('../middleware/auth');
const { BUCKETS } = require('../services/buckets');
const { OVERS } = require('../config');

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

router.post('/:id/predictions', requireAuth, async (req, res) => {
  const matchId = req.params.id;
  if (!findMatch(matchId)) {
    return res.status(404).json({ error: 'Match not found' });
  }

  const { innings, over, bucket } = req.body;
  if (!Number.isInteger(innings) || !Number.isInteger(over) || innings < 1 || over < 0) {
    return res.status(400).json({ error: 'innings and over must be whole numbers' });
  }
  if (!BUCKETS.includes(bucket)) {
    return res.status(400).json({ error: 'bucket must be one of 0-5, 6-10, 11+' });
  }
  if (over >= OVERS) {
    return res.status(400).json({ error: 'over is out of range' });
  }

  const last = await Ball.findOne({ matchId }).sort({ seq: -1 }).lean();
  const lastInnings = last ? last.innings : 1;
  const lastOver = last ? last.over : -1;

  if (innings > lastInnings + 1) {
    return res.status(400).json({ error: 'That innings is too far ahead' });
  }
  const started =
    innings < lastInnings || (innings === lastInnings && over <= lastOver);
  if (started) {
    return res.status(403).json({ error: 'Predictions for this over are locked' });
  }

  let prediction;
  try {
    prediction = await Prediction.create({
      matchId,
      userId: req.user.id,
      innings,
      over,
      bucket,
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'You already predicted this over' });
    }
    throw err;
  }

  const startedNow = await Ball.exists({ matchId, innings, over });
  if (startedNow) {
    await Prediction.deleteOne({ _id: prediction._id });
    return res.status(403).json({ error: 'Predictions for this over are locked' });
  }

  res.status(201).json({
    prediction: { id: prediction._id, innings, over, bucket, scored: false },
  });
});

//It checks the input (400 if wrong).
//It finds the latest ball. If that over has already started, it refuses with 403 (locked).
//A second prediction for the same over is refused with 409, thanks to the unique index.
//After saving, it checks once more that the over didn't start in the meantime, which closes a rare timing gap.

router.get('/:id/leaderboard', async (req, res) => {
  if (!findMatch(req.params.id)) {
    return res.status(404).json({ error: 'Match not found' });
  }
  res.json({ leaderboard: await getLeaderboard(req.params.id) });
});

module.exports = { router, findMatch };

//MATCHES is a fixed list for now, with just the demo match.
//seq: { $gt: since } means "sequence number greater than since". Sorting by seq keeps the order correct.
//If since is missing, it counts as 0, so you get all balls.
//.select('-_id -__v') hides MongoDB's internal fields.