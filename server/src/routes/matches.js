const express = require('express');
const store = require('../services/ballStore');
const { toBallMessage } = require('../services/messages');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const matches = await store.listMatches();
    const out = await Promise.all(
      matches.map(async (m) => ({ ...m, score: (await store.getScoreboard(m.id)).current }))
    );
    res.json({ matches: out });
  } catch (e) { next(e); }
});

async function ensureMatch(req, res, next) {
  try {
    if (!(await store.matchExists(req.params.id))) return res.status(404).json({ error: 'Match not found' });
    next();
  } catch (e) { next(e); }
}

router.get('/:id/balls', ensureMatch, async (req, res, next) => {
  try {
    const since = Math.max(0, parseInt(req.query.since, 10) || 0);
    const rows = await store.getSince(req.params.id, since);
    res.json({ balls: rows.map((r) => toBallMessage(r)) });
  } catch (e) { next(e); }
});

router.get('/:id/scoreboard', ensureMatch, async (req, res, next) => {
  try { res.json(await store.getScoreboard(req.params.id)); } catch (e) { next(e); }
});

// Admin only: bowl 1..10 extra balls right now.
router.post('/:id/simulate', requireAuth, requireRole('admin'), ensureMatch, async (req, res, next) => {
  try {
    const sim = (req.app.locals.simulators || {})[req.params.id];
    if (!sim) return res.status(400).json({ error: 'No simulator running for this match' });
    const n = Math.min(10, Math.max(1, parseInt((req.body || {}).balls, 10) || 1));
    const balls = [];
    for (let i = 0; i < n; i++) balls.push(toBallMessage((await sim.next()).row));
    res.json({ balls });
  } catch (e) { next(e); }
});

module.exports = router;
