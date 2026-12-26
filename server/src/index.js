require('dotenv').config();
const http = require('http');
const app = require('./app');
const store = require('./services/ballStore');
const { createHub } = require('./ws/hub');
const { Simulator } = require('./services/simulator');
const { toBallMessage } = require('./services/messages');
const predStore = require('./services/predictionStore');
const { generateCommentary } = require('./services/commentary');
const { notifyWicket } = require('./services/pushService');
const { overFinished, scoreOver } = require('./services/predictionService');
const summaryStore = require('./services/summaryStore');
const { buildSummary } = require('./services/summaryService');

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is missing in .env');
  process.exit(1);
}

const PORT = process.env.PORT || 4000;
const server = http.createServer(app);
const hub = createHub({ server, store });
app.locals.hub = hub;
app.locals.simulators = {};

async function summarizeInnings(matchId, innings, useAI) {
  const facts = await summaryStore.facts(matchId, innings);
  const { highlights, source } = await buildSummary(facts, { useAI });
  if (await summaryStore.save(matchId, innings, facts.team, highlights, source)) {
    hub.broadcast(matchId, { type: 'summary', matchId, innings, team: facts.team, highlights, source });
  }
}

server.listen(PORT, async () => {
  console.log(`Server running on port ${PORT}`);
  if (process.env.SIMULATOR === 'off') return;
  try {
    const sim = new Simulator({
      store,
      matchId: 'demo',
      intervalMs: Number(process.env.INTERVAL_MS) || 2500, // a ball at least every 3 s, with margin
      oversPerInnings: Number(process.env.OVERS_PER_INNINGS) || 5,
      onBall: (row, score) => {
        hub.broadcast(row.match_id, toBallMessage(row, score));
        // Web Push for wickets: fire-and-forget as well.
        if (row.is_wicket) notifyWicket(row, score).catch((e) => console.error('wicket push failed:', e.message));
        // AI is only used while fans are connected: the free LLM quota is spent when someone is watching.
        const watched = hub.watchers(row.match_id) > 0;
        // AI commentary: fire-and-forget, never blocks the live feed.
        generateCommentary(row, { useAI: watched })
          .then(async ({ text }) => {
            await store.setCommentary(row.match_id, row.seq, text);
            hub.broadcast(row.match_id, { type: 'commentary', matchId: row.match_id, ballSeq: row.seq, commentary: text });
          })
          .catch((e) => console.error('commentary failed:', e.message));
        // AI innings summary (3 highlights) when an innings ends.
        if (score.inningsOver) {
          summarizeInnings(row.match_id, row.innings, watched).catch((e) => console.error('summary failed:', e.message));
        }
        if (overFinished(row, score)) {
          scoreOver({ store: predStore, hub }, row.match_id, row.innings, row.over)
            .catch((e) => console.error('scoring failed:', e.message));
        }
      },
    });
    await sim.init();
    sim.start();
    app.locals.simulators.demo = sim;
    console.log('Demo simulator started (match id: demo)');
  } catch (e) {
    console.error('Simulator failed to start:', e.message);
  }
});
