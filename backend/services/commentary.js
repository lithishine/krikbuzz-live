const Ball = require('../models/Ball');
const { groqChat } = require('./groq');
const { viewerCount } = require('./hub');
const { MODELS } = require('../config');

const AI_SPACING_MS = 8000;
const BLOCK_MS = 10 * 60 * 1000;

let aiBusy = false;
let lastAiAt = 0;
let blockedUntil = 0;

function aiAllowed(matchId) {
  if (!process.env.GROQ_API_KEY) return false;
  if (aiBusy) return false;
  const now = Date.now();
  if (now < blockedUntil) return false;
  if (now - lastAiAt < AI_SPACING_MS) return false;
  return viewerCount(matchId) > 0;
}

function factsOf(ball) {
  return {
    overNumber: ball.over + 1,
    batter: ball.batter,
    bowler: ball.bowler,
    runsOnThisBall: ball.runs,
    runsOffBat: ball.batRuns,
    extras: ball.extras,
    extraType: ball.extraType,
    wicket: ball.wicket,
    wicketType: ball.wicketType,
    legalDelivery: ball.legal,
  };
}

function templateLine(b) {
  if (b.wicket) {
    return 'WICKET! ' + b.batter + ' is out, ' + b.wicketType + ', bowled by ' + b.bowler + '.';
  }
  if (b.extraType === 'wide') {
    return 'Wide from ' + b.bowler + ', ' + b.runs + ' run added.';
  }
  if (b.extraType === 'noball') {
    return 'No-ball from ' + b.bowler + ', ' + b.batter + ' takes ' + b.batRuns + ' off it.';
  }
  if (b.batRuns === 6) return 'SIX! ' + b.batter + ' sends ' + b.bowler + ' over the boundary.';
  if (b.batRuns === 4) return 'FOUR! ' + b.batter + ' finds the gap off ' + b.bowler + '.';
  if (b.batRuns === 0) return 'Dot ball. ' + b.batter + ' defends against ' + b.bowler + '.';
  return b.batter + ' takes ' + b.batRuns + ' run' + (b.batRuns > 1 ? 's' : '') + ' off ' + b.bowler + '.';
}

function cleanLine(raw) {
  const first = String(raw || '').split('\n')[0].trim().replace(/^["']|["']$/g, '');
  return first.length > 160 ? first.slice(0, 160) : first;
}

function isGrounded(line, ball) {
  const allowed = new Set([
    String(ball.runs),
    String(ball.batRuns),
    String(ball.extras),
    String(ball.over + 1),
  ]);
  const numbers = line.match(/\d+/g) || [];
  return numbers.every((n) => allowed.has(n));
}

async function aiLine(ball) {
  const message = await groqChat({
    model: MODELS.commentary,
    maxTokens: 250,
    timeoutMs: 5000,
    messages: [
      {
        role: 'system',
        content:
          'You are a lively TV cricket commentator. Write ONE complete short sentence (maximum 20 words) about the single delivery described in the JSON. ' +
          'Use ONLY facts from the JSON. Never mention scores, totals, averages, milestones, records, or any player or number that is not in the JSON. ' +
          'Do not mention "legal delivery" or data field names. No hashtags, no emojis.',
      },
      { role: 'user', content: JSON.stringify(factsOf(ball)) },
    ],
  });
  if (message.finish_reason === 'length') return null;
  const line = cleanLine(message.content);
  if (!line || !isGrounded(line, ball)) return null;
  return line;
}

async function generateCommentary(ball) {
  let text = null;
  let source = 'template';

  if (aiAllowed(ball.matchId)) {
    aiBusy = true;
    lastAiAt = Date.now();
    try {
      text = await aiLine(ball);
      if (text) source = 'ai';
    } catch (err) {
      console.error('Commentary AI failed:', err.message);
      if (err.status === 429) blockedUntil = Date.now() + BLOCK_MS;
    } finally {
      aiBusy = false;
    }
  }
  if (!text) text = templateLine(ball);

  await Ball.updateOne(
    { _id: ball._id },
    { $set: { commentary: text, commentarySource: source } }
  );
  return { seq: ball.seq, matchId: ball.matchId, text, source };
}

module.exports = { generateCommentary };