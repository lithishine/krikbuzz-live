const { WebSocketServer, WebSocket } = require('ws');
const Ball = require('../models/Ball');
const { findMatch } = require('../routes/matches');

const rooms = new Map();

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

    socket.on('close', () => rooms.get(matchId).delete(client));
    socket.on('error', () => socket.terminate());

    try {
      const missed = await Ball.find({ matchId, seq: { $gt: since } })
        .sort({ seq: 1 })
        .lean();
      for (const ball of missed) {
        deliver(client, ball.seq, JSON.stringify(toPayload(ball)));
      }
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

module.exports = { attachHub, broadcastEvent };

//rooms holds the fans of each match, so a ball for one match only goes to that match.
//lastSeq stops any ball being sent twice or out of order.
//The JSON message is made once per ball and shared by everyone, not rebuilt for each fan.
//An unknown matchId is rejected straight away.