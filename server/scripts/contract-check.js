// Checks a deployed API against the required contract.  usage: node scripts/contract-check.js https://your-api.onrender.com
const WebSocket = require('ws');

const base = (process.argv[2] || '').replace(/\/$/, '');
if (!base) { console.log('usage: node scripts/contract-check.js <api-base-url>'); process.exit(1); }
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  (${extra})` : ''}`); if (!ok) failed++; };
const call = async (path, { method = 'GET', body, token } = {}) => {
  const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await r.json(); } catch (e) { /* no body */ }
  return { status: r.status, data };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const email = `check${Date.now()}@test.com`;
  let r = await call('/api/health');
  check('GET /api/health -> {status:"ok"}', r.status === 200 && r.data && r.data.status === 'ok');
  r = await call('/api/auth/signup', { method: 'POST', body: { email, password: 'secret1', name: 'Checker' } });
  const token = r.data && r.data.token;
  check('signup -> {token, user}', r.status === 201 && !!token && !!r.data.user);
  r = await call('/api/auth/login', { method: 'POST', body: { email, password: 'secret1' } });
  check('login -> {token, user}', r.status === 200 && !!r.data.token && !!r.data.user);
  r = await call('/api/auth/login', { method: 'POST', body: { email, password: 'wrong' } });
  check('wrong password -> 401', r.status === 401);

  r = await call('/api/matches');
  check('GET /api/matches includes demo', r.status === 200 && Array.isArray(r.data.matches) && r.data.matches.some((m) => m.id === 'demo'));
  const sb = (await call('/api/matches/demo/scoreboard')).data || {};
  const lastSeq = sb.lastSeq || 0;
  check('scoreboard has runs, wickets, overs, runRate', !!sb.current && ['runs', 'wickets', 'overs', 'runRate'].every((k) => k in sb.current));
  check('scoreboard has innings, target and result info', !!sb.match && 'inningsNo' in sb.match && 'target' in sb.match && 'lastResult' in sb.match);

  r = await call(`/api/matches/demo/balls?since=${lastSeq - 5}`);
  const balls = (r.data && r.data.balls) || [];
  check('GET balls?since=N -> {balls} after N, in order', r.status === 200 && balls.length > 0 && balls.every((b, i) => b.seq > lastSeq - 5 && (i === 0 || b.seq === balls[i - 1].seq + 1)));
  const older = balls.filter((b) => b.seq < lastSeq - 1);
  check('recent balls have an AI/template commentary line', older.length > 0 && older.every((b) => b.commentary), `${older.filter((b) => b.commentary).length}/${older.length}`);

  // WebSocket: replay first (since=lastSeq-3), then live balls, strictly increasing, no gaps, steady cadence
  const since = lastSeq - 3;
  const msgs = [];
  await new Promise((resolve) => {
    const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/ws?matchId=demo&since=${since}`);
    ws.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'ball') msgs.push({ seq: m.seq, t: Date.now() }); });
    ws.on('error', () => resolve());
    setTimeout(() => { ws.close(); resolve(); }, 11000);
  });
  const seqs = msgs.map((m) => m.seq);
  check('WS replays missed balls first, starting at since+1', seqs[0] === since + 1 && seqs[1] === since + 2 && seqs[2] === since + 3, `first=${seqs.slice(0, 4)}`);
  check('WS seq strictly increasing with no gaps', seqs.length > 4 && seqs.every((s, i) => i === 0 || s === seqs[i - 1] + 1), `${seqs.length} balls`);
  const live = msgs.filter((m) => m.seq > lastSeq);
  const gaps = live.slice(1).map((m, i) => m.t - live[i].t);
  check('live balls arrive at least every 3 s', live.length >= 2 && Math.max(...gaps) <= 3300, `max gap ${Math.max(0, ...gaps)} ms`);

  const last = balls[balls.length - 1] || {};
  r = await call('/api/matches/demo/predictions', { method: 'POST', body: { innings: last.innings, over: last.over, bucket: '6-10' } });
  check('predictions without token -> 401', r.status === 401);
  r = await call('/api/matches/demo/predictions', { method: 'POST', token, body: { innings: last.innings, over: last.over, bucket: '99' } });
  check('invalid bucket -> 400', r.status === 400);
  r = await call('/api/matches/demo/predictions', { method: 'POST', token, body: { innings: last.innings, over: last.over, bucket: '6-10' } });
  check('over that has started is locked -> 409', r.status === 409, `got ${r.status}`);
  r = await call('/api/matches/demo/leaderboard');
  check('GET leaderboard -> array', r.status === 200 && Array.isArray(r.data.leaderboard));

  r = await call('/api/matches/demo/chat', { method: 'POST', body: { text: 'hi' } });
  check('chat without token -> 401', r.status === 401);
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await call('/api/matches/demo/chat', { method: 'POST', token, body: { text: 'you stupid bastard' } })).status);
  check('abusive chat blocked -> 422', codes.includes(422), codes.join(','));
  check('rate limit (5 per 10 s) -> 429', codes.includes(429), codes.join(','));

  r = await call('/api/matches/demo/ask', { method: 'POST', token, body: { question: 'who is the top scorer?' } });
  check('ask: top scorer answered from data', r.status === 200 && /\d/.test((r.data && r.data.answer) || ''), (r.data && r.data.answer || '').slice(0, 70));
  r = await call('/api/matches/demo/ask', { method: 'POST', token, body: { question: "What is Kohli's career average?" } });
  check('ask: refuses what the data cannot answer', r.status === 200 && /can.?t answer|only answer/i.test((r.data && r.data.answer) || ''));

  r = await call('/api/matches/demo/simulate', { method: 'POST' });
  check('simulate without token -> 401', r.status === 401);
  r = await call('/api/matches/demo/simulate', { method: 'POST', token });
  check('simulate as fan -> 403', r.status === 403);

  r = await call('/api/matches/demo/summaries?limit=2');
  check('G2 innings summaries endpoint', r.status === 200 && Array.isArray(r.data.summaries));
  r = await call('/api/push/key');
  check('wicket push: public key available', r.status === 200 && !!r.data.publicKey);

  console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('Check crashed:', e.message); process.exit(1); });
