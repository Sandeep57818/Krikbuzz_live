const express = require('express');
const ballStore = require('../services/ballStore');
const pushStore = require('../services/pushStore');
const push = require('../services/pushService');
const { createLimiter } = require('../services/rateLimiter');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
const limiter = createLimiter({ max: 20, windowMs: 60000 });

router.get('/key', (req, res) => {
  if (!push.isConfigured()) return res.status(503).json({ error: 'Push notifications are not configured' });
  res.json({ publicKey: process.env.VAPID_PUBLIC_KEY });
});

router.post('/subscribe', async (req, res, next) => {
  try {
    if (!limiter.check(`ip${req.ip}`).ok) return res.status(429).json({ error: 'Too many requests' });
    const b = req.body || {};
    const sub = b.subscription || {};
    const keys = sub.keys || {};
    if (typeof sub.endpoint !== 'string' || typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string') {
      return res.status(400).json({ error: 'A valid push subscription is required' });
    }
    if (!push.isAllowedEndpoint(sub.endpoint)) return res.status(400).json({ error: 'Unsupported push service' });
    const matchId = typeof b.matchId === 'string' ? b.matchId : 'demo';
    if (!(await ballStore.matchExists(matchId))) return res.status(404).json({ error: 'Match not found' });
    await pushStore.upsert(matchId, sub.endpoint, keys.p256dh, keys.auth);
    res.status(201).json({ ok: true });
  } catch (e) { next(e); }
});

router.post('/unsubscribe', async (req, res, next) => {
  try {
    const endpoint = (req.body || {}).endpoint;
    if (typeof endpoint !== 'string') return res.status(400).json({ error: 'endpoint is required' });
    await pushStore.remove(endpoint);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// Admin-only: send a test notification to every subscriber of the demo match.
router.post('/test', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    if (!push.isConfigured()) return res.status(503).json({ error: 'Push notifications are not configured' });
    res.json(await push.sendAll('demo', { title: 'Test alert', body: 'Push notifications are working.', url: '/', tag: 'test' }));
  } catch (e) { next(e); }
});

module.exports = router;
