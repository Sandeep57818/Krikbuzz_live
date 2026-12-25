import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import { useMatch } from './useMatch';
import { pushSupported, isSubscribed, enablePush, disablePush } from './push';

const MATCH = 'demo';
const BUCKETS = ['0-5', '6-10', '11+'];
const team = (innings) => (innings % 2 === 1 ? 'India' : 'Australia');

function useAuth() {
  const [auth, setAuth] = useState(() => {
    try { return JSON.parse(localStorage.getItem('kb_auth')) || null; } catch (e) { return null; }
  });
  const save = (a) => {
    setAuth(a);
    try { a ? localStorage.setItem('kb_auth', JSON.stringify(a)) : localStorage.removeItem('kb_auth'); } catch (e) { /* storage blocked */ }
  };
  return [auth, save];
}

function PushToggle() {
  const supported = pushSupported();
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (supported) isSubscribed().then(setOn).catch(() => {}); }, [supported]);
  if (!supported) return null;
  async function toggle() {
    setBusy(true); setErr('');
    try { if (on) { await disablePush(); setOn(false); } else { await enablePush(); setOn(true); } }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <>
      <button className="link" aria-pressed={on} disabled={busy} onClick={toggle}>{on ? 'Wicket alerts: on' : 'Wicket alerts'}</button>
      {err && <span className="error" role="alert">{err}</span>}
    </>
  );
}

function chipFor(b) {
  if (b.is_wicket) return { label: 'W', cls: 'w', text: 'Wicket' };
  if (b.extra_type === 'wide') return { label: 'Wd', cls: 'extra', text: 'Wide' };
  if (b.extra_type === 'noball') return { label: b.runs ? `Nb+${b.runs}` : 'Nb', cls: 'extra', text: 'No ball' };
  if (b.runs === 4) return { label: '4', cls: 'four', text: 'Four runs' };
  if (b.runs === 6) return { label: '6', cls: 'six', text: 'Six runs' };
  return { label: String(b.runs), cls: b.runs === 0 ? 'dot' : 'run', text: `${b.runs} run${b.runs === 1 ? '' : 's'}` };
}

function AuthDialog({ onClose, onAuth }) {
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const first = useRef(null);
  useEffect(() => {
    first.current && first.current.focus();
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
        <h2 id="auth-title">{mode === 'login' ? 'Log in' : 'Create account'}</h2>
        <form onSubmit={submit}>
          {mode === 'signup' && (
            <label>Name<input ref={first} value={f.name} onChange={set('name')} autoComplete="name" required /></label>
          )}
          <label>Email<input ref={mode === 'login' ? first : null} type="email" value={f.email} onChange={set('email')} autoComplete="email" required /></label>
          <label>Password<input type="password" value={f.password} onChange={set('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={6} required /></label>
          {err && <p className="error" role="alert">{err}</p>}
          <button className="primary" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Sign up'}</button>
        </form>
        <button className="link" onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setErr(''); }}>
          {mode === 'login' ? 'New here? Create an account' : 'Have an account? Log in'}
        </button>
        <button className="link" onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

function Scoreboard({ score }) {
  const [announce, setAnnounce] = useState('');
  const prev = useRef({ w: null, o: null });
  useEffect(() => {
    if (!score) return;
    const o = Math.floor(score.legalBalls / 6);
    if (prev.current.w !== null && (score.wickets !== prev.current.w || o !== prev.current.o)) {
      setAnnounce(`${team(score.innings)} ${score.runs} for ${score.wickets} after ${score.overs} overs`);
    }
    prev.current = { w: score.wickets, o };
  }, [score]);
  if (!score) return <section className="score card"><p className="muted">No deliveries yet. Waiting for the first ball…</p></section>;
  return (
    <section className="score card" aria-label="Scoreboard">
      <p className="teams">{team(score.innings)} batting · Innings {score.innings}</p>
      <p className="big"><span className="sr-only">Score </span>{score.runs}/{score.wickets}</p>
      <p className="sub">{score.overs} overs · Run rate {score.runRate}</p>
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>
    </section>
  );
}

function Feed({ balls }) {
  const list = [...balls].reverse();
  return (
    <section className="card" aria-labelledby="feed-h">
      <h2 id="feed-h">Ball by ball</h2>
      {list.length === 0 ? <p className="muted">No balls yet.</p> : (
        <ol className="feed">
          {list.map((b) => {
            const c = chipFor(b);
            return (
              <li key={b.seq}>
                <span className={`chip ${c.cls}`} aria-label={c.text}>{c.label}</span>
                <div>
                  <p className="ballmeta">Over {b.over}.{b.ball_in_over} · {b.bowler} to {b.batter}</p>
                  <p className="comm">{b.commentary || <span className="muted">…</span>}</p>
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
    if (score.inningsOver) return { innings: score.innings + 1, over: 1 };
    const o = Math.floor(score.legalBalls / 6);
    return { innings: score.innings, over: score.legalBalls % 6 === 0 ? o + 1 : o + 2 };
  }, [score]);

  const loadMine = () => {
    if (!auth) return setMine([]);
    api(`/api/matches/${MATCH}/predictions/mine`, { token: auth.token }).then((d) => setMine(d.predictions)).catch(() => {});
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
      <h2 id="pred-h">Predict the over</h2>
      {!target ? <p className="muted">Waiting for the match…</p> : (
        <>
          <p>How many runs in <strong>over {target.over}</strong> (innings {target.innings})? Locks when the over starts.</p>
          <div className="buckets" role="group" aria-label="Runs bucket">
            {BUCKETS.map((b) => <button key={b} className="bucket" disabled={busy} onClick={() => submit(b)}>{b}</button>)}
          </div>
          {!auth && <p className="muted">Log in to play.</p>}
          {msg && <p className={msg.ok ? 'ok' : 'error'} role="status">{msg.text}</p>}
        </>
      )}
      {mine.length > 0 && (
        <>
          <h3>My predictions</h3>
          <ul className="mine">
            {mine.slice(0, 6).map((p, i) => (
              <li key={i}>Innings {p.innings}, over {p.over}: <strong>{p.bucket}</strong> {p.scored ? `· ${p.points} pts` : '· pending'}</li>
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
      <h2 id="lb-h">Leaderboard</h2>
      {overResult && <p className="muted">Over {overResult.over} (innings {overResult.innings}): {overResult.runs} runs → bucket {overResult.bucket}</p>}
      {rows.length === 0 ? <p className="muted">No scored predictions yet. Be the first!</p> : (
        <table>
          <thead><tr><th scope="col">#</th><th scope="col">Fan</th><th scope="col">Points</th></tr></thead>
          <tbody>
            {rows.slice(0, 10).map((r) => (
              <tr key={r.userId} className={me && me.id === r.userId ? 'me' : ''}>
                <td>{r.rank}</td><td>{r.name}</td><td>{r.points}</td>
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
      <h2 id="chat-h">Fan chat</h2>
      <div className="chatlog" ref={logRef} role="log" aria-live="polite" tabIndex={0} aria-label="Chat messages">
        {messages.length === 0 ? <p className="muted">No messages yet. Say something!</p> :
          messages.map((m) => <p key={m.id}><strong>{m.user.name}:</strong> {m.text}</p>)}
      </div>
      <form className="row" onSubmit={send}>
        <label className="sr-only" htmlFor="chat-in">Message</label>
        <input id="chat-in" value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder={auth ? 'Type a message' : 'Log in to chat'} />
        <button className="primary" disabled={busy}>Send</button>
      </form>
      {err && <p className="error" role="alert">{err}</p>}
    </section>
  );
}

const EXAMPLES = ['Who is the top scorer?', 'What is the run rate?', 'How many wickets have fallen?', 'How many fours and sixes?'];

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
      <h2 id="ask-h">Ask the match</h2>
      <form className="row" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <label className="sr-only" htmlFor="ask-in">Your question</label>
        <input id="ask-in" value={q} maxLength={300} onChange={(e) => setQ(e.target.value)} placeholder="Ask about this match" />
        <button className="primary" disabled={busy}>{busy ? '…' : 'Ask'}</button>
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
  const [tab, setTab] = useState('live');
  const m = useMatch(MATCH);
  const panel = (id) => `panel ${tab === id ? 'active' : ''}`;

  return (
    <div className="app">
      <header className="top">
        <h1>Krikbuzz <span>Live</span></h1>
        <span className={`pill ${m.status}`} role="status">
          {m.status === 'live' ? '● Live' : m.status === 'reconnecting' ? '● Reconnecting…' : '● Connecting…'}
        </span>
        <PushToggle />
        {auth ? (
          <button className="link" onClick={() => setAuth(null)}>{auth.user.name} · Log out</button>
        ) : (
          <button className="link" onClick={() => setShowAuth(true)}>Log in</button>
        )}
      </header>

      {m.error && (
        <div className="banner" role="alert">
          Couldn’t load the match: {m.error}. <button className="link" onClick={() => window.location.reload()}>Retry</button>
        </div>
      )}
      {m.loading ? <p className="muted center" role="status">Loading match…</p> : <Scoreboard score={m.score} />}

      <nav className="tabs" aria-label="Sections">
        {TABS.map(([id, label]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>
        ))}
      </nav>

      <main className="layout">
        <div className="col">
          <div className={panel('live')}><Feed balls={m.balls} /></div>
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

      {showAuth && <AuthDialog onClose={() => setShowAuth(false)} onAuth={setAuth} />}
    </div>
  );
}
