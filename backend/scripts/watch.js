const WebSocket = require('ws');

const since = process.argv[2] || 0;
const base = process.argv[3] || 'ws://localhost:3000';
const ws = new WebSocket(base + '/ws?matchId=demo&since=' + since);

ws.on('open', () => console.log('connected, since =', since));
ws.on('message', (data) => {
  const m = JSON.parse(data);
  console.log('seq', m.seq, '| over', m.over, '| runs', m.runs, m.wicket ? '| WICKET' : '');
});
ws.on('close', () => console.log('disconnected'));