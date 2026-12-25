const { MODELS } = require('../config');

// Words that are blocked anywhere inside a word ("shitty" is caught by "shit").
const BLOCKED_WORDS = [
  'fuck', 'shit', 'bitch', 'bastard', 'asshole', 'dumbass', 'cunt', 'slut',
  'whore', 'pussy', 'retard', 'nigger', 'nigga', 'faggot',
  'madarchod', 'bhenchod', 'behenchod', 'chutiya', 'bhosdike', 'gandu',
  'randi', 'harami', 'kamina', 'kutta',
];

// Phrases are matched as whole words, so "kys" does not match "sky's".
const BLOCKED_PHRASES = [
  'kill yourself', 'kys', 'kill you', 'i will kill', 'go die', 'go and die',
  'drop dead', 'end yourself', 'you should die', 'hope you die',
  'you are worthless', 'youre worthless', 'worthless garbage',
  'everyone hates you', 'nobody likes you', 'nobody loves you',
  'just disappear', 'piece of trash',
];

const LEET = { '@': 'a', '4': 'a', '0': 'o', '1': 'i', '!': 'i', '|': 'i', '3': 'e', '$': 's', '5': 's' };

// "fuuuck" -> "fuck", "kill" -> "kil". Applied to the lists too, so they still match.
function collapse(text) {
  return text.replace(/(.)\1+/g, '$1');
}

const WORDS = BLOCKED_WORDS.map(collapse);
const PHRASES = BLOCKED_PHRASES.map(collapse);

function normalise(text) {
  return text
    .toLowerCase()
    // Turn look-alike symbols into letters only when a letter follows ("sh1t", "@ss").
    // A trailing "!" or a number like "50" is dropped instead.
    .replace(/[@401!|3$5]/g, (ch, i, str) => (/[a-z]/.test(str[i + 1] || '') ? LEET[ch] : ''))
    .replace(/[^a-z\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    // "f u c k" -> "fuck": join runs of single letters separated by spaces.
    .replace(/\b(?:[a-z] ){2,}[a-z]\b/g, (m) => m.replace(/ /g, ''));
}

function keywordCheck(text) {
  const clean = collapse(normalise(text));
  const tokens = clean.split(' ');
  for (const word of WORDS) {
    if (tokens.some((t) => t.includes(word))) return false;
  }
  const padded = ` ${clean} `;
  for (const phrase of PHRASES) {
    if (padded.includes(` ${phrase} `)) return false;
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