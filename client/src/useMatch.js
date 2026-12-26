import { useCallback, useEffect, useRef, useState } from 'react';
import { api, wsUrl } from './api';

// Loads the match, then keeps it live over WebSocket. On reconnect it sends its last seq (?since=)
// so the server replays every missed ball in order before live ones.
const PRIO = { four: 1, six: 2, break: 3, wicket: 4, result: 5 };
const TTL = { four: 3500, six: 3500, break: 6500, wicket: 6500, result: 12000 };
const withMatch = (sb) => (sb.current ? { ...sb.current, match: sb.match } : null);
const howOut = (b) => (b.wicket_type === 'run out' ? 'run out' : `${b.wicket_type} b ${b.bowler}`);

export function useMatch(matchId) {
  const [score, setScore] = useState(null);
  const [balls, setBalls] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [chat, setChat] = useState([]);
  const [overResult, setOverResult] = useState(null);
  const [overTick, setOverTick] = useState(0);
  const [status, setStatus] = useState('connecting');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [event, setEvent] = useState(null);
  const [summaries, setSummaries] = useState([]);
  const lastMsg = useRef(Date.now()); // when anything last arrived on the socket
  const lastSeq = useRef(0);
  const ev = useRef({ prio: 0, until: 0 });
  const evTimer = useRef(null);

  // On-screen moments (wicket, boundary, innings break, result). A bigger moment is never hidden by a smaller one.
  const showEvent = useCallback((kind, title, sub) => {
    const now = Date.now();
    if (now < ev.current.until && PRIO[kind] < ev.current.prio) return;
    ev.current = { prio: PRIO[kind], until: now + TTL[kind] };
    setEvent({ id: `${now}-${Math.random()}`, kind, title, sub });
    clearTimeout(evTimer.current);
    evTimer.current = setTimeout(() => setEvent(null), TTL[kind]);
  }, []);

  useEffect(() => {
    let closed = false, ws = null, timer = null, retry = 0;
    const base = `/api/matches/${matchId}`;

    async function syncScore() {
      try { const sb = await api(`${base}/scoreboard`); if (!closed) setScore(withMatch(sb)); } catch (e) { /* next ball fixes it */ }
    }

    function handle(ev2) {
      let m;
      try { m = JSON.parse(ev2.data); } catch (e) { return; }
      lastMsg.current = Date.now();
      if (m.type === 'ball') {
        if (m.seq <= lastSeq.current) return;
        lastSeq.current = m.seq;
        setBalls((b) => [...b, m].slice(-60));
        if (m.score) {
          setScore(m.score); // only live balls carry a score, so replayed balls never trigger banners
          const mi = m.score.match;
          if (m.is_wicket) showEvent('wicket', 'WICKET!', `${m.batter} ${howOut(m)}`);
          else if (m.runs === 6) showEvent('six', 'SIX!', `${m.batter} clears the rope off ${m.bowler}`);
          else if (m.runs === 4) showEvent('four', 'FOUR!', `${m.batter} finds the boundary off ${m.bowler}`);
          if (mi && mi.complete) {
            if (mi.inningsNo === 1) showEvent('break', 'Innings break', `${mi.battingTeam} ${m.score.runs}/${m.score.wickets}. ${mi.bowlingTeam} need ${m.score.runs + 1} to win.`);
            else if (mi.result) showEvent('result', mi.result, mi.lastResult ? mi.lastResult.scores : '');
          }
        }
      } else if (m.type === 'summary') {
        setSummaries((x) => [m, ...x.filter((y) => y.innings !== m.innings)].slice(0, 2));
      } else if (m.type === 'commentary') {
        setBalls((b) => b.map((x) => (x.seq === m.ballSeq ? { ...x, commentary: m.commentary } : x)));
      } else if (m.type === 'leaderboard') {
        setLeaderboard(m.leaderboard || []);
      } else if (m.type === 'over_result') {
        setOverResult(m);
        setOverTick((t) => t + 1);
      } else if (m.type === 'chat') {
        setChat((c) => (c.some((x) => x.id === m.id) ? c : [...c, m].slice(-100)));
      }
    }

    function connect() {
      if (closed) return;
      ws = new WebSocket(wsUrl(`/ws?matchId=${matchId}&since=${lastSeq.current}`));
      ws.onopen = () => { setStatus('live'); lastMsg.current = Date.now(); retry = 0; setTimeout(syncScore, 800); };
      ws.onmessage = handle;
      ws.onclose = () => {
        if (closed) return;
        setStatus('reconnecting');
        retry += 1;
        timer = setTimeout(connect, Math.min(1000 * 2 ** retry, 10000));
      };
      ws.onerror = () => { try { ws.close(); } catch (e) { /* ignore */ } };
    }

    async function init() {
      try {
        const sb = await api(`${base}/scoreboard`);
        if (closed) return;
        setScore(withMatch(sb));
        const [hist, lb, ch, sm] = await Promise.all([
          api(`${base}/balls?since=${Math.max(0, sb.lastSeq - 30)}`),
          api(`${base}/leaderboard`),
          api(`${base}/chat?limit=50`),
          api(`${base}/summaries?limit=2`).catch(() => ({ summaries: [] })),
        ]);
        if (closed) return;
        const histBalls = hist.balls || [];
        const top = histBalls.length ? histBalls[histBalls.length - 1].seq : 0;
        lastSeq.current = Math.max(sb.lastSeq, top);
        setBalls(hist.balls || []);
        setLeaderboard(lb.leaderboard || []);
        setChat(ch.messages || []);
        setSummaries((sm && sm.summaries) || []);
      } catch (e) {
        if (!closed) setError(e.message);
      }
      if (!closed) { setLoading(false); connect(); }
    }

    // Watchdog: a ball arrives every few seconds, so 10 s of silence means a dead connection (e.g. a server
    // being replaced or a network switch). Close it so the reconnect + replay (?since=) logic takes over.
    const dog = setInterval(() => {
      if (ws && ws.readyState === 1 && Date.now() - lastMsg.current > 10000) {
        setStatus('reconnecting');
        try { ws.close(); } catch (e) { /* ignore */ }
      }
    }, 4000);

    init();
    return () => { closed = true; clearInterval(dog); clearTimeout(timer); clearTimeout(evTimer.current); if (ws) ws.close(); };
  }, [matchId, showEvent]);

  return { score, balls, leaderboard, chat, overResult, overTick, status, loading, error, event, summaries };
}
