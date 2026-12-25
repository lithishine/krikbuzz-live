const { allow, LIMIT, WINDOW_MS } = require('../services/rateLimit');

describe('chat rate limit', () => {
  test('allows 5 messages and blocks the 6th inside 10 seconds', () => {
    const key = 'user-a';
    for (let i = 0; i < LIMIT; i++) {
      expect(allow(key, 1000 + i)).toBe(true);
    }
    expect(allow(key, 1100)).toBe(false);
    expect(allow(key, 1200)).toBe(false);
  });

  test('allows messages again once the window has passed', () => {
    const key = 'user-b';
    for (let i = 0; i < LIMIT; i++) allow(key, 0);
    expect(allow(key, WINDOW_MS - 1)).toBe(false);
    expect(allow(key, WINDOW_MS)).toBe(true);
  });

  test('each user has their own limit', () => {
    for (let i = 0; i < LIMIT; i++) allow('user-c', 5000);
    expect(allow('user-c', 5001)).toBe(false);
    expect(allow('user-d', 5001)).toBe(true);
  });
});