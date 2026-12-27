// Load test: many WebSocket fans watching the live match.
// Usage: node scripts/loadtest.js [url] [clients] [balls]
//   node scripts/loadtest.js                                        (local, 50 clients, 8 balls)
//   node scripts/loadtest.js https://krikbuzz-live-57g2.onrender.com 50 8
const WebSocket = require('ws');

const HTTP_BASE = (process.argv[2] || 'http://localhost:3000')
  .replace(/\/$/, '')
  .replace(/^ws/, 'http');
const WS_BASE = HTTP_BASE.replace(/^http/, 'ws');
const CLIENTS = Number(process.argv[3]) || 50;
const BALLS = Number(process.argv[4]) || 8;
const MAX_SPREAD_MS = 1000;
const RECONNECTING = 10;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function connect(since) {
  return new Promise((resolve, reject) => {
    const client = { seqs: [], arrivals: new Map(), ws: null };
    const ws = new WebSocket(`${WS_BASE}/ws?matchId=demo&since=${since}`);
    client.ws = ws;
    ws.on('open', () => resolve(client));
    ws.on('error', reject);
    ws.on('message', (data) => {
      let msg;
      try {
        msg = JSON.parse(data.toString());
      } catch (e) {
        return;
      }
      if (msg.type !== 'ball') return;
      client.seqs.push(msg.seq);
      client.arrivals.set(msg.seq, Date.now());
    });
  });
}

async function waitFor(check, timeoutMs) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (check()) return true;
    await sleep(100);
  }
  return check();
}

function isContiguous(seqs) {
  for (let i = 1; i < seqs.length; i++) if (seqs[i] !== seqs[i - 1] + 1) return false;
  return true;
}

async function main() {
  const sb = await (await fetch(`${HTTP_BASE}/api/matches/demo/scoreboard`)).json();
  const startSeq = sb.lastSeq;
  console.log(`Target: ${HTTP_BASE}`);
  console.log(`Latest ball is #${startSeq}. Connecting ${CLIENTS} fans...`);

  const t0 = Date.now();
  const results = await Promise.allSettled(
    Array.from({ length: CLIENTS }, () => connect(startSeq))
  );
  const clients = results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  const allConnectedAt = Date.now();
  console.log(`Connected ${clients.length}/${CLIENTS} in ${allConnectedAt - t0} ms`);

  console.log(`Watching for ${BALLS} new balls...`);
  const allGot = await waitFor(
    () => clients.every((c) => c.seqs.length >= BALLS),
    BALLS * 5000 + 10000
  );

  // For each ball: how long between the first and the last fan receiving it?
  // A ball bowled while fans were still connecting reaches the late fans through
  // their replay, so it says nothing about live fan-out and is not timed.
  let worstSpread = 0;
  let timedBalls = 0;
  let missingBalls = 0;
  let outOfOrder = 0;
  for (let seq = startSeq + 1; seq <= startSeq + BALLS; seq++) {
    const times = [];
    for (const c of clients) {
      if (c.arrivals.has(seq)) times.push(c.arrivals.get(seq));
      else missingBalls++;
    }
    if (times.length && Math.min(...times) >= allConnectedAt) {
      timedBalls++;
      worstSpread = Math.max(worstSpread, Math.max(...times) - Math.min(...times));
    }
  }
  for (const c of clients) if (!isContiguous(c.seqs)) outOfOrder++;

  const pass1 =
    clients.length === CLIENTS && allGot && missingBalls === 0 && outOfOrder === 0 && timedBalls > 0 && worstSpread <= MAX_SPREAD_MS;
  console.log('');
  console.log(`Fan-out test:`);
  console.log(`  every fan got every ball : ${missingBalls === 0 && allGot ? 'yes' : 'NO (' + missingBalls + ' missing)'}`);
  console.log(`  balls in order, no gaps  : ${outOfOrder === 0 ? 'yes' : 'NO (' + outOfOrder + ' fans)'}`);
  console.log(`  slowest fan vs fastest   : ${worstSpread} ms (limit ${MAX_SPREAD_MS} ms, ${timedBalls} balls timed)`);
  console.log(`  result                   : ${pass1 ? 'PASS' : 'FAIL'}`);

  // Reconnect test: some fans drop, miss a few balls, then reconnect with since=.
  const droppers = clients.slice(0, Math.min(RECONNECTING, clients.length));
  const lastSeen = droppers.map((c) => Math.max(...c.seqs));
  droppers.forEach((c) => c.ws.close());
  console.log('');
  console.log(`Reconnect test: ${droppers.length} fans dropped. Waiting 7 s so they miss balls...`);
  await sleep(7000);

  const latest = () => Math.max(...clients.slice(droppers.length).flatMap((c) => c.seqs));
  const target = latest();
  const reconnected = await Promise.all(droppers.map((c, i) => connect(lastSeen[i])));
  await waitFor(() => reconnected.every((c) => c.seqs.length && Math.max(...c.seqs) >= target), 10000);

  let badReplay = 0;
  reconnected.forEach((c, i) => {
    const ok =
      c.seqs.length > 0 &&
      c.seqs[0] === lastSeen[i] + 1 &&
      isContiguous(c.seqs) &&
      Math.max(...c.seqs) >= target;
    if (!ok) badReplay++;
  });
  const pass2 = badReplay === 0;
  console.log(`  missed balls replayed in order with no gaps: ${pass2 ? 'yes' : 'NO (' + badReplay + ' fans)'}`);
  console.log(`  result                                     : ${pass2 ? 'PASS' : 'FAIL'}`);

  clients.concat(reconnected).forEach((c) => c.ws.close());
  const pass = pass1 && pass2;
  console.log('');
  console.log(pass ? 'ALL PASSED' : 'SOMETHING FAILED');
  process.exit(pass ? 0 : 1);
}

main().catch((err) => {
  console.error('Load test crashed:', err.message);
  process.exit(1);
});