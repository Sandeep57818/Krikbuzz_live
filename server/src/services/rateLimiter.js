// Sliding-window limiter, in memory (use Redis when running more than one instance).
function createLimiter({ max, windowMs, now = () => Date.now() }) {
  const hits = new Map();
  return {
    check(key) {
      const t = now();
      const arr = (hits.get(key) || []).filter((x) => t - x < windowMs);
      if (arr.length >= max) {
        hits.set(key, arr);
        return { ok: false, retryAfterMs: windowMs - (t - arr[0]) };
      }
      arr.push(t);
      hits.set(key, arr);
      if (hits.size > 10000) for (const [k, v] of hits) if (!v.some((x) => t - x < windowMs)) hits.delete(k);
      return { ok: true };
    },
  };
}
module.exports = { createLimiter };
