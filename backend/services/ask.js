
const { groqChat } = require('./groq');
const stats = require('./stats');
const { MODELS } = require('../config');

const REFUSAL =
  "I can only answer from this match's recorded data, such as top scorers, wickets, the score, boundaries, a player's figures or the last few balls. I can't answer that from the data.";
const UNVERIFIED = "I couldn't verify that answer against the match data, so I won't guess.";

const scopeProp = {
  type: 'string',
  enum: ['current_innings', 'whole_match'],
  description: 'Defaults to current_innings. Use whole_match only if the question asks about all innings.',
};

function tool(name, description, properties = {}, required = []) {
  const parameters = { type: 'object', properties };
  if (required.length > 0) parameters.required = required;
  return { type: 'function', function: { name, description, parameters } };
}

const TOOLS = [
  tool('top_scorers', 'Top three run scorers (batters) with runs, balls faced, fours and sixes.', { scope: scopeProp }),
  tool('top_wicket_takers', 'Top three wicket takers (bowlers), excluding run outs.', { scope: scopeProp }),
  tool('innings_score', 'Team runs, wickets, overs, run rate and extras.', { scope: scopeProp }),
  tool(
    'player_stats',
    'Batting and bowling figures for a named player. A partial name is fine.',
    { name: { type: 'string' }, scope: scopeProp },
    ['name']
  ),
  tool('boundary_counts', 'Number of fours and sixes.', { scope: scopeProp }),
  tool('last_balls', 'The most recent deliveries (up to 6).', { count: { type: 'integer' } }),
];

const RUNNERS = {
  top_scorers: stats.topScorers,
  top_wicket_takers: stats.topWicketTakers,
  innings_score: stats.inningsScore,
  player_stats: stats.playerStats,
  boundary_counts: stats.boundaryCounts,
  last_balls: stats.lastBalls,
};

const SYSTEM =
  'You answer questions about ONE live cricket match using ONLY the provided tools. ' +
  'Always call a tool to get facts. Never answer from memory and never guess. ' +
  'The scope defaults to the current innings; use whole_match only if the question clearly asks about the whole match or all innings. ' +
  'Reply in one or two short sentences and quote numbers exactly as the tools return them. ' +
  'If the question cannot be answered with the tools (predictions, other matches, opinions, anything that is not match data), call no tool.';

function numbersIn(text) {
  return new Set(String(text).match(/\d+(?:\.\d+)?/g) || []);
}

function verified(answer, toolOutputs, question) {
  const allowed = new Set([...numbersIn(toolOutputs.join(' ')), ...numbersIn(question)]);
  for (const n of numbersIn(answer)) {
    if (!allowed.has(n)) return false;
  }
  return true;
}

async function askTheMatch(matchId, question) {
  const messages = [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: question },
  ];
  const toolOutputs = [];

  for (let round = 0; round < 3; round++) {
    const reply = await groqChat({ model: MODELS.ask, messages, tools: TOOLS, maxTokens: 400, timeoutMs: 8000 });
    const calls = reply.tool_calls || [];

    if (calls.length === 0) {
      if (toolOutputs.length === 0) return REFUSAL;
      const answer = String(reply.content || '').trim();
      if (!answer || !verified(answer, toolOutputs, question)) return UNVERIFIED;
      return answer;
    }

    messages.push({ role: 'assistant', content: reply.content || '', tool_calls: calls });
    for (const call of calls) {
      let result;
      try {
        const args = JSON.parse(call.function.arguments || '{}');
        const run = RUNNERS[call.function.name];
        result = run ? await run(matchId, args) : { error: 'Unknown tool' };
      } catch (err) {
        result = { error: 'The lookup failed' };
      }
      const text = JSON.stringify(result);
      toolOutputs.push(text);
      messages.push({ role: 'tool', tool_call_id: call.id, content: text });
    }
  }
  return UNVERIFIED;
}

module.exports = { askTheMatch };