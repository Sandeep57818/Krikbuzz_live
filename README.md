# Krikbuzz Live

A real-time cricket match centre: a ball simulator drives an always-live demo match (`demo`), every ball is stored with a sequence number and fanned out to all fans over WebSockets, and fans can predict overs, chat, and ask questions. AI writes commentary, moderates chat, answers questions from stored data and summarises innings.

- **Live app:** https://krikbuzz-live-xi-rouge.vercel.app/
- **API:** https://krikbuzz-live-yu3g.onrender.com (`/api/health`)
- **Architecture:** see [ARCHITECTURE.md](ARCHITECTURE.md)

## Test logins
| Role | Email | Password |
|---|---|---|
| Admin | `admin@krikbuzz.test` | `Admin@12345` |
| Fan | `fan1@test.com` | `secret1` |

Anyone can also sign up (new accounts are always `fan`). `POST /api/matches/demo/simulate` is admin only (401 without a token, 403 for a fan).

## Run it locally
```bash
# 1. server
cd server
cp .env.example .env        # fill DATABASE_URL (Postgres), JWT_SECRET, GROQ_API_KEY, ADMIN_EMAIL, ADMIN_PASSWORD
npm install
npm run migrate             # creates tables, seeds the demo match
npm run seed:admin
npm run dev                 # http://localhost:4000
npm test                    # 50 tests

# 2. client (new terminal)
cd client
echo "VITE_API_URL=http://localhost:4000" > .env
npm install
npm run dev                 # http://localhost:5173
```
Only one process should run the simulator against a database. Set `SIMULATOR=off` on any extra server.

Optional: `npm run vapid` in `server/` creates the Web Push keys (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`).

Load test: `node server/scripts/loadtest.js "wss://<api-host>/ws?matchId=demo" 50 30`

## Feature status
| Item | Status |
|---|---|
| M1 Auth and roles (fan/admin, enforced on the server) | Done |
| M2 Live feed: sequenced balls, scoreboard (legal balls only, run rate) | Done |
| M3 Realtime fan-out and reconnect replay (`/ws?matchId=&since=`) | Done. Load test: 50 clients, every ball in order, ~10 ms spread |
| M4 Predictions (lock when over starts, 10/3 points, live leaderboard) | Done |
| M5 Fan chat (realtime, 5 messages / 10 s, AI moderation returns 422) | Done |
| M6a AI commentary for every ball, never blocks the feed | Done (see AI notes) |
| M6b "Ask the match" grounded in stored data, refuses what it cannot answer | Done |
| M7 Responsive UI, loading/empty/error states, keyboard and screen-reader basics | Done |
| G1 Redis pub/sub across 2 instances | **Not implemented.** Design in ARCHITECTURE.md |
| G2 AI innings summary with 3 highlights | Done |
| Bonus: push notifications for wickets (Web Push, VAPID) | Done |

The demo plays 5-over innings; a match is two innings with a target, a result, and a "last match" line. Innings numbers keep increasing internally; the UI shows 1st/2nd innings.

## AI notes
- Provider: Groq (`openai/gpt-oss-20b`, fallback `openai/gpt-oss-120b`).
- Commentary and summaries are built only from the ball or innings data; output containing a number that is not in that data is rejected and replaced by a template line.
- "Ask the match": the model only chooses an intent; every number comes from SQL and the sentence is templated.
- On the free tier the AI is used only while fans are connected, pauses after rate limits, and falls back to varied template lines, so the feed never stalls.

## AI usage log
I used Claude (Anthropic) as a pair programmer: to scaffold the Express/Postgres server, draft the WebSocket hub, prediction and scoring logic, moderation/commentary guardrails, the React client and the docs. I ran and tested everything myself (50 unit tests, a 50-client load test on the deployed server), debugged deployment issues (Neon, Render, Vercel, Groq model changes), and I can explain every part. AI-generated code was reviewed and adjusted; secrets stay in `.env` (git-ignored).
