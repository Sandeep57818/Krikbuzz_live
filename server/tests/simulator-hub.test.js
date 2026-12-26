const http = require('http');
const WebSocket = require('ws');
const { Simulator } = require('../src/services/simulator');
const { createHub } = require('../src/ws/hub');
const { toBallMessage } = require('../src/services/messages');
const { generateBall } = require('../src/services/ballGenerator');

function memoryStore() {
  const balls = [];
  return {
    balls,
    getLast: async () => balls[balls.length - 1] || null,
    getInningsAgg: async (m, innings) => {
      const b = balls.filter((x) => x.innings === innings);
      return { innings, runs: b.reduce((a, x) => a + x.runs + x.extras, 0), wickets: b.filter((x) => x.is_wicket).length, legalBalls: b.filter((x) => x.is_legal).length };
    },
    insert: async (match_id, seq, b) => { const r = { match_id, seq, commentary: null, created_at: new Date(), ...b }; balls.push(r); return r; },
    getSince: async (m, since) => balls.filter((b) => b.seq > since),
    getRecentInnings: async (m, n) => {
      const by = {};
      for (const b of balls) {
        const a = by[b.innings] || (by[b.innings] = { innings: b.innings, runs: 0, wickets: 0, legalBalls: 0, lastSeq: 0 });
        a.runs += b.runs + b.extras; if (b.is_wicket) a.wickets++; if (b.is_legal) a.legalBalls++; a.lastSeq = b.seq;
      }
      return Object.values(by).sort((x, y) => y.innings - x.innings).slice(0, n);
    },
    getInningsBalls: async (m, innings) => balls.filter((b) => b.innings === innings).map((b) => ({ batter: b.batter, is_wicket: b.is_wicket })),
  };
}

describe('generator + simulator', () => {
  it('generates valid balls', () => {
    for (let i = 0; i < 500; i++) {
      const b = generateBall({ innings: 1, legalBalls: i % 30, wickets: i % 10 });
      expect(b.over).toBeGreaterThanOrEqual(1);
      if (!b.is_legal) expect(b.extras).toBe(1);
      if (b.is_wicket) expect(b.is_legal).toBe(true);
    }
  });
  it('seq is gap-free and innings roll over after 5 overs', async () => {
    const store = memoryStore();
    const sim = new Simulator({ store, oversPerInnings: 1, rng: () => 0.95 });
    for (let i = 0; i < 20; i++) await sim.next();
    expect(store.balls.map((b) => b.seq)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(Math.max(...store.balls.map((b) => b.innings))).toBeGreaterThan(1);
  });
});

describe('hub replay + live ordering', () => {
  it('replays missed balls in order before live ones, to many clients', async () => {
    const store = memoryStore();
    const server = http.createServer();
    const hub = createHub({ server, store });
    const sim = new Simulator({ store, onBall: (r, s) => hub.broadcast(r.match_id, toBallMessage(r, s)) });
    await new Promise((r) => server.listen(0, r));
    const port = server.address().port;
    for (let i = 0; i < 5; i++) await sim.next();

    const open = (since) => new Promise((resolve) => {
      const seqs = [];
      const ws = new WebSocket(`ws://localhost:${port}/ws?matchId=demo${since != null ? `&since=${since}` : ''}`);
      ws.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'ball') seqs.push(m.seq); });
      ws.on('open', () => resolve({ ws, seqs }));
    });
    const clients = await Promise.all(Array.from({ length: 50 }, () => open(2)));
    await new Promise((r) => setTimeout(r, 100));
    for (let i = 0; i < 3; i++) await sim.next();
    await new Promise((r) => setTimeout(r, 200));
    for (const c of clients) {
      expect(c.seqs).toEqual([3, 4, 5, 6, 7, 8]);
      c.ws.close();
    }
    hub.close(); server.close();
  });
});
