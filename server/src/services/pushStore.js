const db = require('../db');

module.exports = {
  async upsert(matchId, endpoint, p256dh, auth) {
    await db.query(
      `INSERT INTO push_subscriptions (match_id, endpoint, p256dh, auth) VALUES ($1,$2,$3,$4)
       ON CONFLICT (endpoint) DO UPDATE SET match_id = EXCLUDED.match_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
      [matchId, endpoint, p256dh, auth]
    );
  },
  async remove(endpoint) {
    await db.query('DELETE FROM push_subscriptions WHERE endpoint = $1', [endpoint]);
  },
  async listByMatch(matchId) {
    const { rows } = await db.query('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE match_id = $1', [matchId]);
    return rows;
  },
};
