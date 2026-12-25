import { useEffect, useRef, useState } from 'react';
import { api, wsUrl } from './api';

// Loads the match, then keeps it live over WebSocket. On reconnect it sends its last seq (?since=)
// so the server replays every missed ball in order before live ones.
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
  const lastSeq = useRef(0);

  useEffect(() => {
    let closed = false, ws = null, timer = null, retry = 0;
    const base = `/api/matches/${matchId}`;

    async function syncScore() {
      try { const sb = await api(`${base}/scoreboard`); if (!closed) setScore(sb.current); } catch (e) { /* next ball fixes it */ }
    }

    function handle(ev) {
      let m;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.type === 'ball') {
        if (m.seq <= lastSeq.current) return;
        lastSeq.current = m.seq;
        setBalls((b) => [...b, m].slice(-60));
        if (m.score) setScore(m.score);
      } else if (m.type === 'commentary') {
        setBalls((b) => b.map((x) => (x.seq === m.ballSeq ? { ...x, commentary: m.commentary } : x)));
      } else if (m.type === 'leaderboard') {
        setLeaderboard(m.leaderboard);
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
      ws.onopen = () => { setStatus('live'); retry = 0; setTimeout(syncScore, 800); };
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
        setScore(sb.current);
        const [hist, lb, ch] = await Promise.all([
          api(`${base}/balls?since=${Math.max(0, sb.lastSeq - 30)}`),
          api(`${base}/leaderboard`),
          api(`${base}/chat?limit=50`),
        ]);
        if (closed) return;
        const top = hist.balls.length ? hist.balls[hist.balls.length - 1].seq : 0;
        lastSeq.current = Math.max(sb.lastSeq, top);
        setBalls(hist.balls);
        setLeaderboard(lb.leaderboard);
        setChat(ch.messages);
      } catch (e) {
        if (!closed) setError(e.message);
      }
      if (!closed) { setLoading(false); connect(); }
    }

    init();
    return () => { closed = true; clearTimeout(timer); if (ws) ws.close(); };
  }, [matchId]);

  return { score, balls, leaderboard, chat, overResult, overTick, status, loading, error };
}
