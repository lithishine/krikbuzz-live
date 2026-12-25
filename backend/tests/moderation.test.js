const { keywordCheck } = require('../services/moderation');

describe('keywordCheck blocks abuse', () => {
  const blocked = [
    'Everyone hates you and you are worthless garbage, just disappear',
    'you are worthless',
    "you're worthless",
    'kill yourself!',
    'KYS',
    'k y s',
    'go die',
    'what the fuck',
    'f u c k',
    'f.u.c.k',
    'fuuuuck this',
    'sh1t bowling',
    '@sshole',
    'you bastard',
    'such a chutiya umpire',
  ];
  test.each(blocked)('blocks: %s', (text) => {
    expect(keywordCheck(text)).toBe(false);
  });
});

describe('keywordCheck allows normal cricket chat', () => {
  const allowed = [
    'Terrible bowling, they are losing this!',
    'What a shot!',
    'this hit the boundary',
    'Who really cares, great over',
    "The sky's clear today",
    'we were tardy getting a wicket',
    'What a blunder by the fielder',
    'He scored 50 off 30 balls',
    'Over 5 was brilliant',
    'Worthless pitch, no help for the bowlers',
    'Hello everyone!',
  ];
  test.each(allowed)('allows: %s', (text) => {
    expect(keywordCheck(text)).toBe(true);
  });
});