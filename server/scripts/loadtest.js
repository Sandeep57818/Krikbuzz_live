// usage: node scripts/loadtest.js wss://your-app/ws?matchId=demo [clients=50] [seconds=30]
const WebSocket = require('ws');
const [url, n = 50, secs = 30] = process.argv.slice(2);
if (!url) { console.log('usage: node scripts/loadtest.js <ws-url> [clients] [seconds]'); process.exit(1); }
const first = new Map(), last = new Map(), got = [];
let opened = 0;
for (let i = 0; i < n; i++) {
  const seqs = []; got.push(seqs);
  const ws = new WebSocket(url);
  ws.on('open', () => opened++);
  ws.on('message', (d) => {
    const m = JSON.parse(d); if (m.type !== 'ball') return;
    const t = Date.now(); seqs.push(m.seq);
    if (!first.has(m.seq)) first.set(m.seq, t); last.set(m.seq, t);
  });
}
setTimeout(() => {
  const spreads = [...first.keys()].map((s) => last.get(s) - first.get(s));
  const inOrder = got.every((a) => a.every((v, i) => i === 0 || v > a[i - 1]));
  const complete = got.filter((a) => a.length === got[0].length).length;
  console.log({ clients: opened, balls: first.size, maxSpreadMs: Math.max(0, ...spreads), inOrder, clientsWithSameCount: complete });
  process.exit(0);
}, secs * 1000);
