const db = require('../db');
const shape = (r) => ({ id: r.id, matchId: r.match_id, user: { id: r.user_id, name: r.name }, text: r.text, created_at: r.created_at });

module.exports = {
  async insert(matchId, userId, text) {
    const { rows } = await db.query(
      `WITH ins AS (INSERT INTO chat_messages (match_id, user_id, text) VALUES ($1,$2,$3) RETURNING *)
       SELECT ins.id, ins.match_id, ins.text, ins.created_at, u.id AS user_id, u.name FROM ins JOIN users u ON u.id = ins.user_id`,
      [matchId, userId, text]
    );
    return shape(rows[0]);
  },
  async recent(matchId, limit = 50) {
    const { rows } = await db.query(
      `SELECT c.id, c.match_id, c.text, c.created_at, u.id AS user_id, u.name FROM chat_messages c
       JOIN users u ON u.id = c.user_id WHERE c.match_id = $1 ORDER BY c.id DESC LIMIT $2`, [matchId, limit]);
    return rows.reverse().map(shape);
  },
};
