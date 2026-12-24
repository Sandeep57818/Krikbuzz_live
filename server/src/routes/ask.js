const express = require('express');
const jwt = require('jsonwebtoken');
const ballStore = require('../services/ballStore');
const askStore = require('../services/askStore');
const { answerQuestion } = require('../services/askService');
const { createLimiter } = require('../services/rateLimiter');

const router = express.Router();
const limiter = createLimiter({ max: 10, windowMs: 60000 });
const store = { ...ballStore, ...askStore };

// Auth optional: logged-in fans are limited per user, anonymous callers per IP.
function identify(req) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme === 'Bearer' && token) {
    try { return `u${jwt.verify(token, process.env.JWT_SECRET).id}`; } catch (e) { /* ignore */ }
  }
  return `ip${req.ip}`;
}

router.post('/:id/ask', async (req, res, next) => {
  try {
    const rl = limiter.check(identify(req));
    if (!rl.ok) {
      res.set('Retry-After', String(Math.ceil(rl.retryAfterMs / 1000)));
      return res.status(429).json({ error: 'Too many questions. Try again shortly.' });
    }
    const q = typeof (req.body || {}).question === 'string' ? req.body.question.trim() : '';
    if (!q || q.length > 300) return res.status(400).json({ error: 'question is required (max 300 characters)' });
    if (!(await ballStore.matchExists(req.params.id))) return res.status(404).json({ error: 'Match not found' });
    const { answer } = await answerQuestion(req.params.id, q, { store });
    res.json({ answer });
  } catch (e) { next(e); }
});

module.exports = router;
