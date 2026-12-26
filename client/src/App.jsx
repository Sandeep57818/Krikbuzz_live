import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import { useMatch } from './useMatch';
import { pushSupported, isSubscribed, enablePush, disablePush } from './push';
import { BallIcon, StumpsIcon, BatIcon, TrophyIcon, BellIcon, ChatIcon, BookIcon } from './icons.jsx';

const MATCH = 'demo';
const BUCKETS = ['0-5', '6-10', '11+'];
const IDLE_MS = 10 * 60 * 1000; // auto log-out after 10 minutes without activity
const WARN_MS = 9 * 60 * 1000;
const teamOf = (innings) => (innings % 2 === 1 ? 'India' : 'Australia');
const ABBR = { India: 'IND', Australia: 'AUS' };
const initialsOf = (name) => (name || '?').split(/\s+/).filter(Boolean).map((s) => s[0]).slice(0, 2).join('').toUpperCase();
const storeGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const storeSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } };
const storeDel = (k) => { try { localStorage.removeItem(k); } catch (e) { /* storage blocked */ } };

function useAuth() {
  const [auth, setAuthState] = useState(() => {
    try { return JSON.parse(storeGet('kb_auth')) || null; } catch (e) { return null; }
  });
  const setAuth = useCallback((a) => {
    setAuthState(a);
    if (a) { storeSet('kb_auth', JSON.stringify(a)); storeSet('kb_last', String(Date.now())); } else storeDel('kb_auth');
  }, []);
  return [auth, setAuth];
}

// Logs the user out after 10 idle minutes (also across tabs and after reopening the browser).
function useIdleLogout(auth, onTimeout) {
  const [warn, setWarn] = useState(false);
  const last = useRef(Date.now());
  useEffect(() => {
    if (!auth) { setWarn(false); return undefined; }
    const stored = Number(storeGet('kb_last')) || 0;
    if (stored && Date.now() - stored > IDLE_MS) { onTimeout(); return undefined; }
    let lastWrite = 0;
    const mark = () => {
      const now = Date.now();
      last.current = now;
      setWarn((w) => (w ? false : w));
      if (now - lastWrite > 5000) { lastWrite = now; storeSet('kb_last', String(now)); }
    };
    mark();
    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'click'];
    events.forEach((e) => window.addEventListener(e, mark, { passive: true }));
    const timer = setInterval(() => {
      const idle = Date.now() - Math.max(last.current, Number(storeGet('kb_last')) || 0);
      if (idle > IDLE_MS) onTimeout(); else setWarn(idle > WARN_MS);
    }, 10000);
    return () => { events.forEach((e) => window.removeEventListener(e, mark)); clearInterval(timer); };
  }, [auth, onTimeout]);
  return warn;
}

// Standard cricket ball number: completed overs . balls (so it matches the scoreboard's "4.4 overs").
const ballLabel = (b) => `${b.over - 1}.${b.ball_in_over}`;

function chipFor(b) {
  if (b.is_wicket) return { label: 'W', cls: 'w', text: 'Wicket' };
  if (b.extra_type === 'wide') return { label: 'Wd', cls: 'extra', text: 'Wide' };
  if (b.extra_type === 'noball') return { label: b.runs ? `Nb+${b.runs}` : 'Nb', cls: 'extra', text: 'No ball' };
  if (b.runs === 4) return { label: '4', cls: 'four', text: 'Four runs' };
  if (b.runs === 6) return { label: '6', cls: 'six', text: 'Six runs' };
  return { label: String(b.runs), cls: b.runs === 0 ? 'dot' : 'run', text: `${b.runs} run${b.runs === 1 ? '' : 's'}` };
}

function PushToggle() {
  const supported = pushSupported();
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (supported) isSubscribed().then(setOn).catch(() => {}); }, [supported]);
  useEffect(() => {
    if (!err) return undefined;
    const timer = window.setTimeout(() => setErr(''), 5000);
    return () => window.clearTimeout(timer);
  }, [err]);
  if (!supported) return null;
  async function toggle() {
    setBusy(true); setErr('');
    try { if (on) { await disablePush(); setOn(false); } else { await enablePush(); setOn(true); } }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <span className="pushwrap">
      <button className={`iconbtn ${on ? 'on' : ''}`} aria-pressed={on} disabled={busy} onClick={toggle}
        aria-label={on ? 'Wicket alerts are on. Turn off' : 'Turn on wicket alerts'} title={on ? 'Wicket alerts: on' : 'Get wicket alerts'}>
        <BellIcon size={18} />
      </button>
      {err && <span className="err-tip" role="alert">{err}</span>}
    </span>
  );
}

function AccountMenu({ auth, onLogin, onLogout }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (!auth) return <button className="btn gold" onClick={onLogin}>Log in</button>;
  return (
    <div className="acct" ref={ref}>
      <button className="avatar" aria-haspopup="menu" aria-expanded={open} aria-label="Account menu" onClick={() => setOpen(!open)}>
        {initialsOf(auth.user.name)}
      </button>
      {open && (
        <div className="menu" role="menu">
          <div className="menu-head"><strong>{auth.user.name}</strong><span>{auth.user.email}</span></div>
          <button className="menuitem" role="menuitem" onClick={() => { setOpen(false); onLogout(); }}>Log out</button>
        </div>
      )}
    </div>
  );
}

function AuthDialog({ onClose, onAuth }) {
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const first = useRef(null);
  useEffect(() => {
    if (first.current) first.current.focus({ preventScroll: true });
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [mode, onClose]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const body = mode === 'signup' ? f : { email: f.email, password: f.password };
      const d = await api(`/api/auth/${mode}`, { method: 'POST', body });
      onAuth({ token: d.token, user: d.user });
      onClose();
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="auth-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="auth-title"><BallIcon size={22} /> {mode === 'login' ? 'Welcome back' : 'Join the match'}</h2>
        <form onSubmit={submit}>
          {mode === 'signup' && <label>Name<input ref={first} value={f.name} onChange={set('name')} autoComplete="name" required /></label>}
          <label>Email<input ref={mode === 'login' ? first : null} type="email" value={f.email} onChange={set('email')} autoComplete="email" required /></label>
          <label>Password<input type="password" value={f.password} onChange={set('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={6} required /></label>
          {err && <p className="error" role="alert">{err}</p>}
          <button className="btn gold" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Sign up'}</button>
        </form>
        <button className="link" onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setErr(''); }}>
          {mode === 'login' ? 'New here? Create an account' : 'Have an account? Log in'}
        </button>
        <button className="link" onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

function EventBanner({ event }) {
  return (
    <div className="event-slot" role="status" aria-live="polite">
      {event && (
        <div key={event.id} className={`event ${event.kind}`}>
          <span className="event-icon">
            {event.kind === 'wicket' ? <StumpsIcon size={30} /> : event.kind === 'result' ? <TrophyIcon size={30} /> : <BallIcon size={30} />}
          </span>
          <div><strong>{event.title}</strong><span>{event.sub}</span></div>
        </div>
      )}
    </div>
  );
}

function TeamBadge({ team }) {
  return <span className={`badge ${team === 'India' ? 'ind' : 'aus'}`} aria-hidden="true">{ABBR[team]}</span>;
}

function Scoreboard({ score, balls }) {
  const [announce, setAnnounce] = useState('');
  const prev = useRef({ w: null, o: null });
  useEffect(() => {
    if (!score) return;
    const o = Math.floor(score.legalBalls / 6);
    if (prev.current.w !== null && (score.wickets !== prev.current.w || o !== prev.current.o)) {
      setAnnounce(`${score.match ? score.match.battingTeam : teamOf(score.innings)} ${score.runs} for ${score.wickets} after ${score.overs} overs`);
    }
    prev.current = { w: score.wickets, o };
  }, [score]);

  if (!score) return <section className="hero" aria-label="Scoreboard"><p className="muted center">Waiting for the first ball…</p></section>;
  const mi = score.match;
  const team = mi ? mi.battingTeam : teamOf(score.innings);
  const last = balls[balls.length - 1];
  const overBalls = last && last.innings === score.innings ? balls.filter((b) => b.innings === last.innings && b.over === last.over) : [];

  return (
    <section className="hero" aria-label="Scoreboard">
      <div className="hero-top">
        <span className="live-chip"><i /> LIVE</span>
        <span className="fixture">India vs Australia · {mi ? mi.oversPerInnings : 5}-over match</span>
        <span className="inn-chip">{mi && mi.inningsNo === 2 ? '2nd innings' : '1st innings'}</span>
      </div>
      <div className="hero-main">
        <TeamBadge team={team} />
        <div className="score-col">
          <p className="batting">{team} <span>batting</span></p>
          <p className="big-score"><span className="sr-only">Score </span>{score.runs}<small>/{score.wickets}</small></p>
          <p className="overs">{score.overs} overs · Run rate {Number(score.runRate).toFixed(2)}</p>
        </div>
        {mi && mi.target != null ? (
          <div className="chase">
            <p className="chase-label">Target</p>
            <p className="chase-target">{mi.target}</p>
            {mi.required > 0
              ? <p className="chase-need">Need <b>{mi.required}</b> from <b>{mi.ballsLeft}</b> balls</p>
              : <p className="chase-need">Target reached</p>}
            {mi.requiredRate != null && mi.required > 0 && <p className="chase-rate">Required rate {Number(mi.requiredRate).toFixed(2)}</p>}
            {mi.firstInnings && <p className="chase-first">{mi.firstInnings.team} {mi.firstInnings.runs}/{mi.firstInnings.wickets} ({mi.firstInnings.overs} ov)</p>}
          </div>
        ) : (
          <div className="chase">
            <p className="chase-label">{mi && mi.complete ? 'Innings break' : 'Setting the target'}</p>
            <p className="chase-need">{mi ? mi.bowlingTeam : ''} chase next</p>
          </div>
        )}
      </div>
      {mi && mi.result && <p className="result-line"><TrophyIcon size={18} /> {mi.result}</p>}
      {overBalls.length > 0 && (
        <div className="this-over">
          <span className="over-label">Over {last.over}</span>
          <ol>{overBalls.map((b) => { const c = chipFor(b); return <li key={b.seq}><span className={`chip small ${c.cls}`} aria-label={c.text}>{c.label}</span></li>; })}</ol>
        </div>
      )}
      {mi && mi.lastResult && !mi.result && (
        <p className="last-match">Last match: <b>{mi.lastResult.text}</b> <span>({mi.lastResult.scores})</span></p>
      )}
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>
    </section>
  );
}

function Summary({ items }) {
  if (!items || items.length === 0) return null;
  return (
    <section className="card" aria-labelledby="sum-h">
      <h2 id="sum-h"><TrophyIcon size={18} /> Innings summary</h2>
      {items.map((x) => (
        <div key={x.innings} className="sum">
          <p className="sum-title">{x.team} innings{x.source === 'ai' ? ' · AI summary' : ''}</p>
          <ul>{x.highlights.map((h, i) => <li key={i}>{h}</li>)}</ul>
        </div>
      ))}
    </section>
  );
}

function Feed({ balls }) {
  const list = [...balls].reverse();
  return (
    <section className="card" aria-labelledby="feed-h">
      <h2 id="feed-h"><BallIcon size={18} /> Ball by ball</h2>
      {list.length === 0 ? <p className="muted">No balls yet.</p> : (
        <ol className="feed">
          {list.map((b, i) => {
            const c = chipFor(b);
            return (
              <li key={b.seq} className={b.is_wicket ? 'row wicket' : b.runs >= 4 ? 'row boundary' : 'row'}>
                {i > 0 && list[i - 1].innings !== b.innings && <p className="divider">{teamOf(b.innings)} innings</p>}
                <div className="rowbody">
                  <span className={`chip ${c.cls}`} aria-label={c.text}>{c.label}</span>
                  <div>
                    <p className="ballmeta">{ballLabel(b)} · {b.bowler} to {b.batter}</p>
                    <p className="comm">{b.commentary || <span className="muted">…</span>}</p>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function Predict({ score, auth, onLogin, overTick }) {
  const [mine, setMine] = useState([]);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const target = useMemo(() => {
    if (!score) return null;
    const per = (score.match && score.match.oversPerInnings) || 5;
    if (score.inningsOver) return { innings: score.innings + 1, over: 1 };
    const done = Math.floor(score.legalBalls / 6);
    const over = score.legalBalls % 6 === 0 ? done + 1 : done + 2;
    return over > per ? { innings: score.innings + 1, over: over - per } : { innings: score.innings, over };
  }, [score]);

  const picked = target && mine.find((p) => p.innings === target.innings && p.over === target.over);

  const loadMine = () => {
    if (!auth) return setMine([]);
    api(`/api/matches/${MATCH}/predictions/mine`, { token: auth.token }).then((d) => setMine((d && d.predictions) || [])).catch(() => {});
  };
  useEffect(loadMine, [auth, overTick]); // eslint-disable-line

  async function submit(bucket) {
    if (!auth) return onLogin();
    setBusy(true); setMsg(null);
    try {
      await api(`/api/matches/${MATCH}/predictions`, { method: 'POST', token: auth.token, body: { ...target, bucket } });
      setMsg({ ok: true, text: `Locked in ${bucket} runs for over ${target.over}.` });
      loadMine();
    } catch (e) {
      const code = e.data && e.data.code;
      if (e.status === 401) { onLogin(); return; }
      setMsg({ ok: false, text: code === 'duplicate' ? 'You already predicted this over.' : code === 'locked' ? 'That over has already started. Try the next one.' : e.status === 400 ? 'Predictions are not open for that over yet. Try again in a moment.' : e.message });
    } finally { setBusy(false); }
  }

  return (
    <section className="card" aria-labelledby="pred-h">
      <h2 id="pred-h"><BatIcon size={18} /> Predict the over</h2>
      {!target ? <p className="muted">Waiting for the match…</p> : (
        <>
          <p>How many runs will <strong>{teamOf(target.innings)}</strong> score in <strong>over {target.over}</strong>? Predictions lock when the over starts.</p>
          <div className="buckets" role="group" aria-label="Runs bucket">
            {BUCKETS.map((b) => <button key={b} className="bucket" disabled={busy || !!picked} onClick={() => submit(b)}>{b}</button>)}
          </div>
          {picked && <p className="ok">Your pick for over {target.over}: <strong>{picked.bucket}</strong>. Locked in.</p>}
          {!auth && <p className="muted">Log in to play.</p>}
          {msg && <p className={msg.ok ? 'ok' : 'error'} role="status">{msg.text}</p>}
        </>
      )}
      {mine.length > 0 && (
        <>
          <h3>My predictions</h3>
          <ul className="mine">
            {mine.slice(0, 6).map((p, i) => (
              <li key={i}>Over {p.over} · {teamOf(p.innings)} innings: <strong>{p.bucket}</strong> {p.scored ? `· ${p.points} pts` : '· pending'}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Leaderboard({ rows, overResult, me }) {
  return (
    <section className="card" aria-labelledby="lb-h">
      <h2 id="lb-h"><TrophyIcon size={18} /> Leaderboard</h2>
      {overResult && <p className="muted">Over {overResult.over} ({teamOf(overResult.innings)} batting): {overResult.runs} runs → {overResult.bucket}</p>}
      {rows.length === 0 ? <p className="muted">No scored predictions yet. Be the first!</p> : (
        <table>
          <thead><tr><th scope="col">#</th><th scope="col">Fan</th><th scope="col">Points</th></tr></thead>
          <tbody>
            {rows.slice(0, 10).map((r) => (
              <tr key={r.userId} className={me && me.id === r.userId ? 'me' : ''}>
                <td><span className={`rank r${r.rank}`}>{r.rank}</span></td><td>{r.name}</td><td>{r.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Chat({ messages, auth, onLogin }) {
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const logRef = useRef(null);
  useEffect(() => { const el = logRef.current; if (el) el.scrollTop = el.scrollHeight; }, [messages]);

  async function send(e) {
    e.preventDefault();
    if (!auth) return onLogin();
    if (!text.trim()) return;
    setBusy(true); setErr('');
    try {
      await api(`/api/matches/${MATCH}/chat`, { method: 'POST', token: auth.token, body: { text } });
      setText('');
    } catch (ex) {
      setErr(ex.status === 422 ? 'Your message was blocked by moderation.' : ex.status === 429 ? 'Slow down: max 5 messages per 10 seconds.' : ex.status === 401 ? 'Please log in again.' : ex.message);
      if (ex.status === 401) onLogin();
    } finally { setBusy(false); }
  }

  return (
    <section className="card" aria-labelledby="chat-h">
      <h2 id="chat-h"><ChatIcon size={18} /> Fan chat</h2>
      <div className="chatlog" ref={logRef} role="log" aria-live="polite" tabIndex={0} aria-label="Chat messages">
        {messages.length === 0 ? <p className="muted">No messages yet. Say something!</p>
          : messages.map((m) => <p key={m.id}><strong>{m.user.name}:</strong> {m.text}</p>)}
      </div>
      <form className="row-form" onSubmit={send}>
        <label className="sr-only" htmlFor="chat-in">Message</label>
        <input id="chat-in" value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder={auth ? 'Type a message' : 'Log in to chat'} />
        <button className="btn gold" disabled={busy}>Send</button>
      </form>
      {err && <p className="error" role="alert">{err}</p>}
    </section>
  );
}

const EXAMPLES = ['Who is the top scorer?', 'What is the target?', 'What is the run rate?', 'How many wickets have fallen?', 'Who won the last match?'];

function Ask() {
  const [q, setQ] = useState('');
  const [answer, setAnswer] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function ask(question) {
    if (!question.trim()) return;
    setBusy(true); setErr(''); setAnswer('');
    try {
      const d = await api(`/api/matches/${MATCH}/ask`, { method: 'POST', body: { question } });
      setAnswer(d.answer);
    } catch (e) { setErr(e.status === 429 ? 'Too many questions. Try again shortly.' : e.message); }
    finally { setBusy(false); }
  }

  return (
    <section className="card" aria-labelledby="ask-h">
      <h2 id="ask-h"><BookIcon size={18} /> Ask the match</h2>
      <form className="row-form" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <label className="sr-only" htmlFor="ask-in">Your question</label>
        <input id="ask-in" value={q} maxLength={300} onChange={(e) => setQ(e.target.value)} placeholder="Ask about this match" />
        <button className="btn gold" disabled={busy}>{busy ? '…' : 'Ask'}</button>
      </form>
      <div className="chips">
        {EXAMPLES.map((x) => <button key={x} className="chipbtn" onClick={() => { setQ(x); ask(x); }}>{x}</button>)}
      </div>
      <div role="status" aria-live="polite">
        {answer && <p className="answer">{answer}</p>}
        {err && <p className="error">{err}</p>}
      </div>
    </section>
  );
}

const TABS = [['live', 'Live'], ['predict', 'Predict'], ['chat', 'Chat'], ['ask', 'Ask']];

export default function App() {
  const [auth, setAuth] = useAuth();
  const [showAuth, setShowAuth] = useState(false);
  const closeAuth = useCallback(() => setShowAuth(false), []);
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState('live');
  const m = useMatch(MATCH);
  const panel = (id) => `panel ${tab === id ? 'active' : ''}`;

  const onTimeout = useCallback(() => {
    setAuth(null);
    setNotice('You were logged out after 10 minutes of inactivity. Log in again to keep playing.');
  }, [setAuth]);
  const idleWarn = useIdleLogout(auth, onTimeout);

  return (
    <div className="app">
      <header className="top">
        <a className="brand" href="/" aria-label="Krikbuzz Live home">
          <BallIcon size={30} />
          <span>Krikbuzz<b>Live</b></span>
        </a>
        <div className="top-right">
          <span className={`pill ${m.status}`} role="status">
            {m.status === 'live' ? '● Live' : m.status === 'reconnecting' ? '● Reconnecting…' : '● Connecting…'}
          </span>
          <PushToggle />
          <AccountMenu auth={auth} onLogin={() => setShowAuth(true)} onLogout={() => { setAuth(null); setNotice(''); }} />
        </div>
      </header>

      {notice && (
        <div className="banner" role="status">
          {notice} <button className="link" onClick={() => setNotice('')}>Dismiss</button>
        </div>
      )}
      {idleWarn && auth && (
        <div className="banner warn" role="alert">You will be logged out in about a minute because you have been inactive. Move your mouse or tap anywhere to stay logged in.</div>
      )}
      <EventBanner event={m.event} />
      {m.error && (
        <div className="banner" role="alert">
          Couldn’t load the match: {m.error}. <button className="link" onClick={() => window.location.reload()}>Retry</button>
        </div>
      )}
      {m.loading ? <p className="muted center" role="status">Loading match…</p> : <Scoreboard score={m.score} balls={m.balls} />}

      <nav className="tabs" aria-label="Sections">
        {TABS.map(([id, label]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>
        ))}
      </nav>

      <main className="layout">
        <div className="col">
          <div className={panel('live')}><Summary items={m.summaries} /><Feed balls={m.balls} /></div>
          <div className={panel('ask')}><Ask /></div>
        </div>
        <div className="col">
          <div className={panel('predict')}>
            <Predict score={m.score} auth={auth} onLogin={() => setShowAuth(true)} overTick={m.overTick} />
            <Leaderboard rows={m.leaderboard} overResult={m.overResult} me={auth && auth.user} />
          </div>
          <div className={panel('chat')}><Chat messages={m.chat} auth={auth} onLogin={() => setShowAuth(true)} /></div>
        </div>
      </main>

      <footer className="foot">Krikbuzz Live runs a simulated match, so every feature can be tried at any time.</footer>
      {showAuth && <AuthDialog onClose={closeAuth} onAuth={setAuth} />}
    </div>
  );
}
