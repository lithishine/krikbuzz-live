require('dotenv').config();

const headers = {
  'Content-Type': 'application/json',
  Authorization: 'Bearer ' + process.env.GROQ_API_KEY,
};

(async () => {
  const list = await fetch('https://api.groq.com/openai/v1/models', { headers });
  const data = await list.json();
  console.log('models status:', list.status);
  console.log((data.data || []).map((m) => m.id).join('\n'));

  const model = process.env.GROQ_MODEL || 'openai/gpt-oss-20b';
  console.log('\ntesting model:', model);

  const payload = {
    model,
    temperature: 0,
    max_tokens: 200,
    messages: [
      {
        role: 'system',
        content:
          'You moderate chat in a live cricket match. Reply with exactly one word: BLOCK or ALLOW. BLOCK harassment, hate, threats and personal abuse. ALLOW normal banter.',
      },
      { role: 'user', content: 'Everyone hates you and you are worthless garbage, just disappear' },
    ],
  };
  if (model.includes('gpt-oss')) payload.reasoning_effort = 'low';

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  console.log('status:', res.status);
  console.log(await res.text());
})();