const express = require('express');
const ballStore = require('../services/ballStore');
const predStore = require('../services/predictionStore');
const { BUCKETS, allowedOvers, normalizeOver } = require('../services/predictionService');
const { requireAuth } = require('../middleware/auth');

const store = { ...ballStore, ...predStore };
const router = express.Router();

router.post('/:id/predictions', requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params;
    const b = req.body || {};
    const rawInnings = Number(b.innings), rawOver = Number(b.over);
    if (!Number.isInteger(rawInnings) || !Number.isInteger(rawOver) || rawInnings < 1 || rawOver < 1) {
      return res.status(400).json({ error: 'innings and over must be positive integers' });
    }
    const sim = (req.app.locals.simulators || {})[id];
    const { innings, over } = normalizeOver(rawInnings, rawOver, sim ? sim.maxLegal / 6 : Number(process.env.OVERS_PER_INNINGS) || 5);
    if (!BUCKETS.includes(b.bucket)) {
      return res.status(400).json({ error: `bucket must be one of ${BUCKETS.join(', ')}` });
    }
    if (!(await store.matchExists(id))) return res.status(404).json({ error: 'Match not found' });

    if (await store.overHasBalls(id, innings, over)) {
      return res.status(409).json({ error: 'Predictions for this over are locked', code: 'locked' });
    }
    const allowed = await allowedOvers(store, id, sim);
    if (!allowed.some((a) => a.innings === innings && a.over === over)) {
      return res.status(400).json({ error: 'You can only predict the upcoming overs', allowed });
    }
    try {
      const row = await store.insertPrediction(id, req.user.id, innings, over, b.bucket);
      if (!row) return res.status(409).json({ error: 'Predictions for this over are locked', code: 'locked' });
      res.status(201).json({ prediction: row });
    } catch (e) {
      if (e.code === '23505') return res.status(409).json({ error: 'You already predicted this over', code: 'duplicate' });
      if (e.code === '23503') return res.status(401).json({ error: 'User no longer exists' });
      throw e;
    }
  } catch (e) { next(e); }
});

router.get('/:id/predictions/mine', requireAuth, async (req, res, next) => {
  try { res.json({ predictions: await store.userPredictions(req.params.id, req.user.id) }); } catch (e) { next(e); }
});

router.get('/:id/leaderboard', async (req, res, next) => {
  try {
    if (!(await store.matchExists(req.params.id))) return res.status(404).json({ error: 'Match not found' });
    res.json({ leaderboard: await store.leaderboard(req.params.id) });
  } catch (e) { next(e); }
});

module.exports = router;
