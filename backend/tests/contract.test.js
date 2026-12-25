const WebSocket = require('ws');

const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const WS_BASE = BASE.replace(/^http/, 'ws');

jest.setTimeout(20000);

async function call(method, path, body, token) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await res.json();
  } catch (e) {}
  return { status: res.status, body: json };
}

const email = `contract_${Date.now()}@example.com`;
const password = 'secret123';
let fanToken;

describe('health', () => {
  test('GET /api/health returns status ok', async () => {
    const r = await call('GET', '/api/health');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ status: 'ok' });
  });
});

describe('auth', () => {
  test('signup returns a token and a user', async () => {
    const r = await call('POST', '/api/auth/signup', { email, password, name: 'Contract Fan' });
    expect(r.status).toBeLessThan(300);
    expect(typeof r.body.token).toBe('string');
    expect(r.body.user.email).toBe(email);
    expect(r.body.user.role).toBe('fan');
    expect(r.body.user.passwordHash).toBeUndefined();
    fanToken = r.body.token;
  });

  test('signing up with the same email again gives 409', async () => {
    const r = await call('POST', '/api/auth/signup', { email, password, name: 'Contract Fan' });
    expect(r.status).toBe(409);
  });

  test('login returns a token and a user', async () => {
    const r = await call('POST', '/api/auth/login', { email, password });
    expect(r.status).toBe(200);
    expect(typeof r.body.token).toBe('string');
    expect(r.body.user.email).toBe(email);
  });

  test('login with a wrong password gives 401', async () => {
    const r = await call('POST', '/api/auth/login', { email, password: 'wrong-password' });
    expect(r.status).toBe(401);
  });
});

describe('matches and live feed', () => {
  test('GET /api/matches lists the demo match', async () => {
    const r = await call('GET', '/api/matches');
    expect(r.status).toBe(200);
    const list = Array.isArray(r.body) ? r.body : r.body.matches;
    expect(list.map((m) => m.id)).toContain('demo');
  });

  test('balls?since= returns only newer balls, in order, with no gaps', async () => {
    const sb = await call('GET', '/api/matches/demo/scoreboard');
    const last = sb.body.lastSeq;

    const r = await call('GET', `/api/matches/demo/balls?since=${last - 3}`);
    expect(r.status).toBe(200);
    const seqs = r.body.balls.map((b) => b.seq);
    expect(seqs[0]).toBe(last - 2);
    for (let i = 1; i < seqs.length; i++) expect(seqs[i]).toBe(seqs[i - 1] + 1);
  });

  test('balls?since=0 is capped at 500', async () => {
    const r = await call('GET', '/api/matches/demo/balls?since=0');
    expect(r.status).toBe(200);
    expect(r.body.balls.length).toBeLessThanOrEqual(500);
  });
});

describe('websocket', () => {
  test('replays missed balls in order after connecting with since=', async () => {
    const sb = await call('GET', '/api/matches/demo/scoreboard');
    const since = sb.body.lastSeq - 3;

    const seqs = await new Promise((resolve, reject) => {
      const got = [];
      const ws = new WebSocket(`${WS_BASE}/ws?matchId=demo&since=${since}`);
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error('timed out, got ' + JSON.stringify(got)));
      }, 8000);
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'ball') got.push(msg.seq);
        if (got.length >= 3) {
          clearTimeout(timer);
          ws.close();
          resolve(got);
        }
      });
      ws.on('error', reject);
    });

    expect(seqs[0]).toBe(since + 1);
    for (let i = 1; i < seqs.length; i++) expect(seqs[i]).toBe(seqs[i - 1] + 1);
  });
});

describe('predictions', () => {
  test('needs a token (401)', async () => {
    const r = await call('POST', '/api/matches/demo/predictions', { innings: 1, over: 0, bucket: '0-5' });
    expect(r.status).toBe(401);
  });

  test('an over that has already started is locked (403)', async () => {
    const r = await call(
      'POST',
      '/api/matches/demo/predictions',
      { innings: 1, over: 0, bucket: '0-5' },
      fanToken
    );
    expect(r.status).toBe(403);
  });
});

describe('leaderboard', () => {
  test('GET leaderboard responds 200', async () => {
    const r = await call('GET', '/api/matches/demo/leaderboard');
    expect(r.status).toBe(200);
    expect(r.body).toBeTruthy();
  });
});

describe('chat', () => {
  test('posting needs a token (401)', async () => {
    const r = await call('POST', '/api/matches/demo/chat', { text: 'hello' });
    expect(r.status).toBe(401);
  });
});

describe('admin simulate', () => {
  test('no token gives 401', async () => {
    const r = await call('POST', '/api/matches/demo/simulate');
    expect(r.status).toBe(401);
  });

  test('a fan gets 403', async () => {
    const r = await call('POST', '/api/matches/demo/simulate', null, fanToken);
    expect(r.status).toBe(403);
  });
});