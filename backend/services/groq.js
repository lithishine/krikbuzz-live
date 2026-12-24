async function groqChat({ model, messages, tools, maxTokens = 200, timeoutMs = 5000 }) {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error('GROQ_API_KEY is not set');

  const chosen = model || 'openai/gpt-oss-20b';
  const payload = { model: chosen, temperature: 0.2, max_tokens: maxTokens, messages };
  if (tools) {
    payload.tools = tools;
    payload.tool_choice = 'auto';
  }
  if (chosen.includes('gpt-oss')) payload.reasoning_effort = 'low';

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + key,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    const body = await response.text();
    const error = new Error('Groq ' + response.status + ': ' + body.slice(0, 200));
    error.status = response.status;
    throw error;
  }
  const data = await response.json();
  return { ...data.choices[0].message, finish_reason: data.choices[0].finish_reason };
}

module.exports = { groqChat };