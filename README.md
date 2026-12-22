# Krikbuzz Live
Real-time cricket match centre with AI (WebSocket live feed, predictions, chat, "Ask the match").

## Setup (server)
```bash
cd server
cp .env.example .env      # fill DATABASE_URL, JWT_SECRET, GROQ_API_KEY
npm install
npm run migrate
npm run seed:admin
npm run dev
```
Test: `curl http://localhost:4000/api/health`

## Test logins
- admin: see ADMIN_EMAIL / ADMIN_PASSWORD in `.env`
- fan: sign up via `POST /api/auth/signup`

## Feature status
- [x] Health, signup/login, roles (fan/admin)
- [ ] Ball simulator + scoreboard
- [ ] WebSocket hub + replay
- [ ] Predictions + leaderboard
- [ ] Chat + moderation
- [ ] AI commentary + Ask the match
- [ ] Frontend

## AI usage log
(Fill in as you use AI tools.)
