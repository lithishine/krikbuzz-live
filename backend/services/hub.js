const { WebSocketServer, WebSocket } = require('ws');
const Ball = require('../models/Ball');
const { findMatch } = require('../routes/matches');

const rooms = new Map();

// A fan who reconnects far behind (for example since=0) must not make the
// server load every missed ball into memory at once. Balls are read and sent
// in small batches, and we wait whenever the fan's connection is backed up.
const REPLAY_BATCH = 500;
const MAX_BUFFERED_BYTES = 1024 * 1024;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function toPayload(ball) {
  return {
    type: 'ball',
    seq: ball.seq,
    matchId: ball.matchId,
    innings: ball.innings,
    over: ball.over,
    legal: ball.legal,
    batRuns: ball.batRuns,
    extras: ball.extras,
    extraType: ball.extraType,
    runs: ball.runs,
    wicket: ball.wicket,
    wicketType: ball.wicketType,
    batter: ball.batter,
    bowler: ball.bowler,
    commentary: ball.commentary,
  };
}

function deliver(client, seq, text) {
  if (seq <= client.lastSeq) return;
  if (client.socket.readyState !== WebSocket.OPEN) return;
  client.socket.send(text);
  client.lastSeq = seq;
}

// Sends every ball after `since`, oldest first, one batch at a time.
async function replayMissed(client, matchId, since) {
  let cursor = since;
  for (;;) {
    const batch = await Ball.find({ matchId, seq: { $gt: cursor } })
      .sort({ seq: 1 })
      .limit(REPLAY_BATCH)
      .lean();
    for (const ball of batch) {
      deliver(client, ball.seq, JSON.stringify(toPayload(ball)));
    }
    if (batch.length < REPLAY_BATCH) return;
    cursor = batch[batch.length - 1].seq;

    while (
      client.socket.readyState === WebSocket.OPEN &&
      client.socket.bufferedAmount > MAX_BUFFERED_BYTES
    ) {
      await sleep(20);
    }
    if (client.socket.readyState !== WebSocket.OPEN) return;
  }
}

function attachHub(server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', async (socket, req) => {
    const params = new URL(req.url, 'http://localhost').searchParams;
    const matchId = params.get('matchId');
    const since = Number(params.get('since')) || 0;

    if (!matchId || !findMatch(matchId)) {
      socket.close(4004, 'Unknown match');
      return;
    }

    const client = { socket, live: false, queue: [], lastSeq: since };
    if (!rooms.has(matchId)) rooms.set(matchId, new Set());
    rooms.get(matchId).add(client);

    socket.on('close', () => {
      rooms.get(matchId).delete(client);
      client.queue = [];
    });
    socket.on('error', () => socket.terminate());

    try {
      await replayMissed(client, matchId, since);
      client.live = true;
      for (const item of client.queue) {
        deliver(client, item.seq, item.text);
      }
      client.queue = [];
    } catch (err) {
      console.error('Replay failed:', err.message);
      socket.close(1011, 'Replay failed');
    }
  });

  function broadcastBall(ball) {
    const room = rooms.get(ball.matchId);
    if (!room) return;
    const text = JSON.stringify(toPayload(ball));
    for (const client of room) {
      if (client.live) {
        deliver(client, ball.seq, text);
      } else {
        client.queue.push({ seq: ball.seq, text });
      }
    }
  }

  return { broadcastBall };
}

function broadcastEvent(matchId, payload) {
  const room = rooms.get(matchId);
  if (!room) return;
  const text = JSON.stringify(payload);
  for (const client of room) {
    if (client.live && client.socket.readyState === WebSocket.OPEN) {
      client.socket.send(text);
    }
  }
}

function viewerCount(matchId) {
  const room = rooms.get(matchId);
  return room ? room.size : 0;
}

module.exports = { attachHub, broadcastEvent, viewerCount };

//rooms holds the fans of each match, so a ball for one match only goes to that match.
//lastSeq stops any ball being sent twice or out of order.
//The JSON message is made once per ball and shared by everyone, not rebuilt for each fan.
//An unknown matchId is rejected straight away.
//A late fan is replayed in batches of 500, so memory use stays small however far behind they are.