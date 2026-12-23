require('dotenv').config();
const http = require('http');
const app = require('./app');
const store = require('./services/ballStore');
const { createHub } = require('./ws/hub');
const { Simulator } = require('./services/simulator');
const { toBallMessage } = require('./services/messages');

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is missing in .env');
  process.exit(1);
}

const PORT = process.env.PORT || 4000;
const server = http.createServer(app);
const hub = createHub({ server, store });
app.locals.hub = hub;
app.locals.simulators = {};

server.listen(PORT, async () => {
  console.log(`Server running on port ${PORT}`);
  if (process.env.SIMULATOR === 'off') return;
  try {
    const sim = new Simulator({
      store,
      matchId: 'demo',
      intervalMs: Number(process.env.INTERVAL_MS) || 3000,
      oversPerInnings: Number(process.env.OVERS_PER_INNINGS) || 5,
      onBall: (row, score) => hub.broadcast(row.match_id, toBallMessage(row, score)),
    });
    await sim.init();
    sim.start();
    app.locals.simulators.demo = sim;
    console.log('Demo simulator started (match id: demo)');
  } catch (e) {
    console.error('Simulator failed to start:', e.message);
  }
});
