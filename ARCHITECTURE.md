# Architecture

## Overview
```
 React client (Vercel)
    |  REST (fetch)                 |  WebSocket  /ws?matchId=demo&since=<seq>
    v                               v
 +--------------------------------------------------------+
 | Node.js process (Render)                               |
 |  Express routes  -----------------> WebSocket hub      |
 |  auth, matches, predictions,        rooms: matchId ->  |
 |  chat, ask, summaries, push         Set<socket>        |
 |        |                                ^              |
 |  Ball simulator --insert--> Postgres    | broadcast    |
 |  (every 2.5 s)  --------------------> hub              |
 |  AI work (async): commentary, summary, moderation, ask |
 +--------|------------------------|----------------------+
          v                        v
   PostgreSQL (Neon)         Groq LLM API
```

## One ball, end to end
1. A fixed-rate timer fires (every 2.5 s, so there is always at least one ball per 3 s).
2. The generator creates a delivery (wide 4%, no-ball 2%, wicket 5%, else 0/1/2/3/4/6).
3. It is inserted with `seq = last + 1` (unique per match), then the in-memory innings state and score are updated.
4. The hub broadcasts one serialised JSON string to every socket in the match room.
5. If the over is complete (6th legal ball, or innings ends) predictions for that over are scored and `over_result` plus `leaderboard` are broadcast.
6. Asynchronously: AI commentary (saved, then broadcast as `commentary` with `ballSeq`), wicket push notifications, and an AI innings summary when the innings ends.

## Reconnect without missing a ball
Every ball has a gap-free per-match `seq`. A client reconnects with `?since=<lastSeq>`. The server adds the socket to the room in a "replaying" state, reads `seq > since` from Postgres in order, sends it, then flushes any live messages buffered during the replay (skipping seqs already sent), and switches to live mode. The client ignores any seq it has already seen and also runs a watchdog: 10 s without a message means the socket is closed and reconnected.

## Data model
| Table | Purpose | Key constraints |
|---|---|---|
| `users` | accounts, `role` fan/admin | `email` UNIQUE, role CHECK |
| `matches` | match ids (`demo`) | PK |
| `balls` | every delivery, `seq`, innings, over, ball_in_over, batter, bowler, runs, extras, wicket, `is_legal`, commentary | **UNIQUE (match_id, seq)** |
| `predictions` | fan picks per over, points, scored flag | **UNIQUE (match_id, user_id, innings, over)**, bucket CHECK |
| `chat_messages` | chat history | FKs |
| `push_subscriptions` | Web Push endpoints | `endpoint` UNIQUE |
| `innings_summaries` | AI innings summaries | PK (match_id, innings) |

Conventions: total runs of a delivery = `runs + extras`; only legal balls count towards overs; `over` is 1-based; the ball label shown in the UI is `(over-1).ball_in_over`, matching the scoreboard's "4.4 overs".

## Matches, innings and targets
Innings numbers increase forever (the demo loops). Odd = 1st innings (India bat), even = 2nd (Australia chase). `matchInfo.js` derives target, required runs and rate, result text and the last finished match from the last four innings. The 2nd innings ends early when the target is reached.

## Key decisions and trade-offs
- **Persist, then broadcast.** A fan never sees a ball that is not in the database, so replay and live views agree. Cost: one insert on the hot path.
- **Database enforces the rules.** One prediction per fan per over is a unique constraint; locking is a single `INSERT ... WHERE NOT EXISTS (ball of that over)`, so there is no race when an over starts. Scoring updates only rows with `scored = false`, so it is idempotent.
- **REST for writes, WebSocket for pushes.** Chat, predictions and simulate reuse auth, validation, rate limiting and clear status codes (401/403/409/422/429).
- **AI cannot invent stats.** Commentary sees one ball's data and its output is rejected if it contains a number not in that data. Summaries are validated the same way against SQL-computed facts. "Ask the match" uses the LLM only to pick an intent from a fixed list; SQL supplies every number; unknown questions get a refusal.
- **AI never blocks the feed and respects the free quota.** AI runs after the broadcast, only while fans are connected, pauses after rate limits, tries a fallback model, and otherwise uses varied template lines.
- **Security.** bcrypt (cost 10), JWT with a server-checked role, parameterised SQL, secrets only in env, push endpoints restricted to real browser push services (SSRF guard).

## What breaks first at 100,000 fans
1. The single Node process doing fan-out: about 33,000 sends per second (100,000 fans, a ball every 3 s), roughly 130 Mbit/s, plus 100,000 open sockets.
2. Postgres under a reconnect storm (everyone replaying at once).

**Planned fix (not implemented, G1):** several stateless WebSocket instances behind a load balancer; the instance that produces a ball publishes it to a Redis channel per match and every instance fans out to its own sockets. Redis pub/sub does not store messages, which is fine because reconnecting clients replay from Postgres by `seq`. Only one instance runs the simulator (Postgres advisory lock). Also: keep recent balls in Redis for replay, jittered reconnect backoff, close slow sockets, cache the leaderboard, and move rate limits to Redis.

## Known limitations
- Rate limiters are in memory (single instance).
- Moderation fails open on the AI layer if the LLM is down (the blocklist still runs).
- Auto-logout after 10 idle minutes is client-side; the JWT itself lasts 7 days.
- CORS is open; no login throttling or refresh tokens.
- No database-backed contract tests for every endpoint yet.
- Free hosting can cold start; an uptime monitor pings `/api/health`.
