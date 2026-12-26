const express = require('express');
const cors = require('cors');
const authRoutes = require('./routes/auth');
const matchRoutes = require('./routes/matches');
const predictionRoutes = require('./routes/predictions');
const chatRoutes = require('./routes/chat');
const askRoutes = require('./routes/ask');
const pushRoutes = require('./routes/push');
const summaryRoutes = require('./routes/summaries');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.use('/api/auth', authRoutes);
app.use('/api/matches', matchRoutes);
app.use('/api/matches', predictionRoutes);
app.use('/api/matches', chatRoutes);
app.use('/api/matches', askRoutes);
app.use('/api/push', pushRoutes);
app.use('/api/matches', summaryRoutes);

app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

module.exports = app;
