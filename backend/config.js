module.exports = {
  OVERS: Number(process.env.SIM_OVERS) || 10,
    MODELS: {
    commentary: 'openai/gpt-oss-20b',
    ask: 'openai/gpt-oss-120b',
    moderation: 'openai/gpt-oss-safeguard-20b',
  },
};