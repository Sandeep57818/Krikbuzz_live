const express = require('express');
const ballStore = require('../services/ballStore');
const chatStore = require('../services/chatStore');
const { moderate } = require('../services/moderation');
const { createLimiter } = require('../services/rateLimiter');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const limiter = createLimiter({ max: 5, windowMs: 10000 }); // 5 messages / 10 s / user

router.post('/:id/chat', requireAuth, async (req, res, next) => {
  try {
    const rl = limiter.check(req.user.id);
    if (!rl.ok) {
      res.set('Retry-After', String(Math.ceil(rl.retryAfterMs / 1000)));
      return res.status(429).json({ error: 'Too many messages. Max 5 per 10 seconds.' });
    }
    const text = typeof (req.body || {}).text === 'string' ? req.body.text.trim() : '';
    if (!text || text.length > 300) return res.status(400).json({ error: 'text is required (max 300 characters)' });
    if (!(await ballStore.matchExists(req.params.id))) return res.status(404).json({ error: 'Match not found' });

    const mod = await moderate(text);
    if (!mod.allowed) return res.status(422).json({ error: 'Message blocked by moderation', code: 'moderation_blocked' });

    let message;
    try { message = await chatStore.insert(req.params.id, req.user.id, text); }
    catch (e) { if (e.code === '23503') return res.status(401).json({ error: 'User no longer exists' }); throw e; }
    const hub = req.app.locals.hub;
    if (hub) hub.broadcast(req.params.id, { type: 'chat', ...message });
    res.status(201).json({ message });
  } catch (e) { next(e); }
});

router.get('/:id/chat', async (req, res, next) => {
  try {
    if (!(await ballStore.matchExists(req.params.id))) return res.status(404).json({ error: 'Match not found' });
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    res.json({ messages: await chatStore.recent(req.params.id, limit) });
  } catch (e) { next(e); }
});

module.exports = router;
