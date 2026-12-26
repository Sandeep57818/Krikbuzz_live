const { WebSocketServer, WebSocket } = require('ws');

// Fan-out hub. Replay-then-live: while a reconnecting client is being replayed, live messages are buffered
// and flushed afterwards (skipping anything already replayed), so order is always strictly increasing.
function createHub({ server, store }) {
  const wss = new WebSocketServer({ noServer: true });
  const rooms = new Map();

  server.on('upgrade', (req, socket, head) => {
    const u = new URL(req.url, 'http://localhost');
    if (u.pathname !== '/ws') return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, u));
  });

  const send = (ws, str) => { if (ws.readyState === WebSocket.OPEN) ws.send(str); };

  wss.on('connection', async (ws, u) => {
    const matchId = u.searchParams.get('matchId') || 'demo';
    const sinceRaw = u.searchParams.get('since');
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('error', () => {});

    if (!rooms.has(matchId)) rooms.set(matchId, new Set());
    const room = rooms.get(matchId);
    ws.on('close', () => room.delete(ws));

    ws.replaying = sinceRaw !== null;
    ws.buffer = [];
    room.add(ws);
    if (!ws.replaying) return;

    try {
      let last = Math.max(0, parseInt(sinceRaw, 10) || 0);
      const missed = await store.getSince(matchId, last);
      for (const row of missed) {
        send(ws, JSON.stringify(require('../services/messages').toBallMessage(row)));
        last = row.seq;
      }
      for (const m of ws.buffer) if (m.seq == null || m.seq > last) send(ws, m.str);
      ws.buffer = [];
      ws.replaying = false;
    } catch (e) {
      console.error('replay failed:', e.message);
      ws.close(1011, 'replay failed');
    }
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30000);
  wss.on('close', () => clearInterval(heartbeat));

  function broadcast(matchId, payload) {
    const room = rooms.get(matchId);
    if (!room) return;
    const str = JSON.stringify(payload); // serialise once, send to everyone
    for (const ws of room) {
      if (ws.replaying) ws.buffer.push({ seq: payload.seq, str });
      else send(ws, str);
    }
  }

  function watchers(matchId) {
    const room = rooms.get(matchId);
    let n = 0;
    if (room) for (const ws of room) if (ws.readyState === WebSocket.OPEN) n++;
    return n;
  }

  return { broadcast, watchers, close: () => { clearInterval(heartbeat); wss.close(); } };
}

module.exports = { createHub };
