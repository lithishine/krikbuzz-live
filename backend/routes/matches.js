const express = require('express');
const Ball = require('../models/Ball');
const Prediction = require('../models/Prediction');
const ChatMessage = require('../models/ChatMessage');
const User = require('../models/User');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { BUCKETS } = require('../services/buckets');
const { OVERS } = require('../config');
const { getScoreboard } = require('../services/scoreboard');
const { getLeaderboard } = require('../services/predictionService');
const { allow } = require('../services/rateLimit');
const { moderate } = require('../services/moderation');
const { askTheMatch } = require('../services/ask');
const { emitOne } = require('../services/simulator');

const router = express.Router();

const MATCHES = [
  { id: 'demo', name: 'Blue Tigers vs Red Falcons', status: 'live' },
];

const MAX_BALLS_PER_REQUEST = 500;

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
  const requested = Number(req.query.limit);
  const limit =
    Number.isInteger(requested) && requested > 0
      ? Math.min(requested, MAX_BALLS_PER_REQUEST)
      : MAX_BALLS_PER_REQUEST;

  // Ask for one extra row so we know whether more balls are waiting.
  const rows = await Ball.find({
    matchId: req.params.id,
    seq: { $gt: since },
  })
    .sort({ seq: 1 })
    .limit(limit + 1)
    .select('-_id -__v')
    .lean();

  const hasMore = rows.length > limit;
  const balls = hasMore ? rows.slice(0, limit) : rows;
  res.json({ balls, hasMore });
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

router.get('/:id/predictions/me', requireAuth, async (req, res) => {
  if (!findMatch(req.params.id)) {
    return res.status(404).json({ error: 'Match not found' });
  }
  const rows = await Prediction.find({
    matchId: req.params.id,
    userId: req.user.id,
  })
    .sort({ innings: -1, over: -1 })
    .limit(10)
    .lean();

  res.json({
    predictions: rows.map((p) => ({
      innings: p.innings,
      over: p.over,
      bucket: p.bucket,
      scored: p.scored,
      points: p.points,
      actualBucket: p.actualBucket,
    })),
  });
});

router.get('/:id/leaderboard', async (req, res) => {
  if (!findMatch(req.params.id)) {
    return res.status(404).json({ error: 'Match not found' });
  }
  res.json({ leaderboard: await getLeaderboard(req.params.id) });
});

router.post('/:id/chat', requireAuth, async (req, res) => {
  const matchId = req.params.id;
  if (!findMatch(matchId)) {
    return res.status(404).json({ error: 'Match not found' });
  }

  const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
  if (!text || text.length > 300) {
    return res.status(400).json({ error: 'text must be 1 to 300 characters' });
  }

  if (!allow(String(req.user.id))) {
    res.set('Retry-After', '10');
    return res
      .status(429)
      .json({ error: 'Too many messages. Limit is 5 per 10 seconds.' });
  }

  const verdict = await moderate(text);
  if (!verdict.allowed) {
    return res.status(422).json({ error: 'Message blocked by moderation' });
  }

  const user = await User.findById(req.user.id).select('name').lean();
  if (!user) {
    return res.status(401).json({ error: 'User not found' });
  }

  const message = await ChatMessage.create({
    matchId,
    userId: req.user.id,
    name: user.name,
    text,
  });

  const payload = {
    type: 'chat',
    id: message._id,
    matchId,
    name: user.name,
    text,
    at: message.createdAt,
  };
  // Loaded here (not at the top) to avoid a circular import with hub.js.
  require('../services/hub').broadcastEvent(matchId, payload);

  res.status(201).json({ message: payload });
});

router.get('/:id/chat', async (req, res) => {
  if (!findMatch(req.params.id)) {
    return res.status(404).json({ error: 'Match not found' });
  }
  const rows = await ChatMessage.find({ matchId: req.params.id })
    .sort({ createdAt: -1 })
    .limit(50)
    .select('name text createdAt')
    .lean();
  res.json({
    messages: rows.reverse().map((m) => ({
      id: m._id,
      name: m.name,
      text: m.text,
      at: m.createdAt,
    })),
  });
});

router.post('/:id/ask', async (req, res) => {
  if (!findMatch(req.params.id)) {
    return res.status(404).json({ error: 'Match not found' });
  }
  const question =
    typeof req.body.question === 'string' ? req.body.question.trim() : '';
  if (!question || question.length > 300) {
    return res.status(400).json({ error: 'question must be 1 to 300 characters' });
  }
  if (!allow('ask:' + req.ip)) {
    res.set('Retry-After', '10');
    return res.status(429).json({ error: 'Too many questions. Please slow down.' });
  }
  try {
    const answer = await askTheMatch(req.params.id, question);
    res.json({ answer });
  } catch (err) {
    console.error('Ask failed:', err.message);
    res.status(503).json({ error: 'The AI service is unavailable right now. Please try again.' });
  }
});

router.post('/:id/simulate', requireAuth, requireAdmin, async (req, res) => {
  if (req.params.id !== 'demo') {
    return res.status(404).json({ error: 'Only the demo match can be simulated' });
  }
  const ball = await emitOne();
  res.status(201).json({
    ball: {
      seq: ball.seq,
      innings: ball.innings,
      over: ball.over,
      runs: ball.runs,
      wicket: ball.wicket,
    },
  });
});

module.exports = { router, findMatch };