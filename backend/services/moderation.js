const { MODELS } = require('../config');
const BLOCKED_WORDS = [
  'fuck', 'shit', 'bitch', 'bastard', 'asshole', 'cunt', 'slut', 'whore',
  'retard', 'nigger', 'faggot', 'madarchod', 'bhenchod', 'behenchod',
  'chutiya', 'bhosdike', 'gandu', 'randi',
];
const BLOCKED_PHRASES = ['kill yourself', 'kys', 'i will kill you', 'go die'];

function normalise(text) {
  return text
    .toLowerCase()
    .replace(/[@4]/g, 'a')
    .replace(/[0]/g, 'o')
    .replace(/[1!|]/g, 'i')
    .replace(/[3]/g, 'e')
    .replace(/[$5]/g, 's')
    .replace(/[^a-z\s]/g, '')
    .replace(/\s+/g, ' ');
}

function keywordCheck(text) {
  const clean = normalise(text);
  const squashed = clean.replace(/\s/g, '');
  for (const word of BLOCKED_WORDS) {
    if (clean.includes(word) || squashed.includes(word)) return false;
  }
  for (const phrase of BLOCKED_PHRASES) {
    if (clean.includes(phrase)) return false;
  }
  return true;
}

async function aiCheck(text) {
  const key = process.env.GROQ_API_KEY;
  if (!key) return true;

  const model = MODELS.moderation;
  const payload = {
    model,
    temperature: 0,
    max_tokens: 200,
    messages: [
      {
        role: 'system',
        content:
          'You moderate chat in a live cricket match. Reply with exactly one word: BLOCK or ALLOW. ' +
          'BLOCK messages with slurs, hate, harassment, threats, sexual content or personal abuse. ' +
          'ALLOW normal banter, team rivalry and cricket frustration like "terrible bowling".',
      },
      { role: 'user', content: text },
    ],
  };
  if (model.includes('gpt-oss')) payload.reasoning_effort = 'low';

  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + key,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) {
      console.error('AI moderation error:', response.status, await response.text());
      return true;
    }
    const data = await response.json();
    const answer = (data.choices?.[0]?.message?.content || '').trim().toUpperCase();
    if (!answer) console.error('AI moderation: empty answer');
    return !answer.startsWith('BLOCK');
  } catch (err) {
    console.error('AI moderation unavailable:', err.message);
    return true;
  }
}

async function moderate(text) {
  if (!keywordCheck(text)) return { allowed: false, reason: 'keyword' };
  if (!(await aiCheck(text))) return { allowed: false, reason: 'ai' };
  return { allowed: true };
}

module.exports = { moderate, keywordCheck };