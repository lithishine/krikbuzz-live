const WebSocket = require('ws');

const since = process.argv[2] || 0;
const base = process.argv[3] || 'ws://localhost:3000';
const ws = new WebSocket(base + '/ws?matchId=demo&since=' + since);

ws.on('open', () => console.log('connected, since =', since));
ws.on('message', (data) => {
  const m = JSON.parse(data);
  if (m.type === 'ball') {
    console.log('BALL seq', m.seq, '| over', m.over, '| runs', m.runs, m.wicket ? '| WICKET' : '');
  } else {
    console.log(m.type.toUpperCase(), m.seq || '', m.text || '');
  }
});
ws.on('close', () => console.log('disconnected'));