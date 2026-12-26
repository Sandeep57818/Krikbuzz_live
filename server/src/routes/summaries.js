const express = require('express');
const ballStore = require('../services/ballStore');
const summaryStore = require('../services/summaryStore');

const router = express.Router();

router.get('/:id/summaries', async (req, res, next) => {
  try {
    if (!(await ballStore.matchExists(req.params.id))) return res.status(404).json({ error: 'Match not found' });
    const limit = Math.min(10, Math.max(1, parseInt(req.query.limit, 10) || 2));
    res.json({ summaries: await summaryStore.recent(req.params.id, limit) });
  } catch (e) { next(e); }
});

module.exports = router;
