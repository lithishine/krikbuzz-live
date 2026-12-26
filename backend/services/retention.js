const Ball = require('../models/Ball');
const ChatMessage = require('../models/ChatMessage');

// The free database holds 512 MB and the simulator never stops, so old data is
// deleted regularly. Everything the app needs (live feed, reconnect replay,
// scoreboard, predictions, Ask) only uses recent balls.
const KEEP_BALLS = Number(process.env.RETENTION_BALLS) || 50000; // about 1.4 days of play
const KEEP_CHAT = Number(process.env.RETENTION_CHAT) || 2000;
const FIRST_RUN_MS = Number(process.env.RETENTION_FIRST_RUN_MS) || 60 * 1000;
const EVERY_MS = 30 * 60 * 1000;

async function cleanOnce(matchId) {
  // Balls: keep the newest KEEP_BALLS. Sequence numbers are never reused,
  // because new balls always continue from the newest remaining one.
  const last = await Ball.findOne({ matchId }).sort({ seq: -1 }).select('seq').lean();
  if (last) {
    const cutoff = last.seq - KEEP_BALLS;
    if (cutoff > 0) {
      const result = await Ball.deleteMany({ matchId, seq: { $lte: cutoff } });
      if (result.deletedCount) {
        console.log('Retention: deleted ' + result.deletedCount + ' old balls');
      }
    }
  }

  // Chat: keep the newest KEEP_CHAT messages.
  const oldest = await ChatMessage.find({ matchId })
    .sort({ createdAt: -1 })
    .skip(KEEP_CHAT)
    .limit(1)
    .select('createdAt')
    .lean();
  if (oldest.length) {
    const result = await ChatMessage.deleteMany({ matchId, createdAt: { $lte: oldest[0].createdAt } });
    if (result.deletedCount) {
      console.log('Retention: deleted ' + result.deletedCount + ' old chat messages');
    }
  }
}

function startRetention(matchId) {
  const run = () =>
    cleanOnce(matchId).catch((err) => console.error('Retention failed:', err.message));
  setTimeout(run, FIRST_RUN_MS);
  setInterval(run, EVERY_MS);
}

module.exports = { startRetention, cleanOnce };