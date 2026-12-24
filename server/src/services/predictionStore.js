const db = require('../db');
const n = (v) => Number(v || 0);

module.exports = {
  async insertPrediction(matchId, userId, innings, over, bucket) {
    // Atomic lock: inserts only if no ball of that over exists yet.
    const { rows } = await db.query(
      `INSERT INTO predictions (match_id, user_id, innings, over, bucket)
       SELECT $1::text, $2::int, $3::int, $4::int, $5::text
       WHERE NOT EXISTS (SELECT 1 FROM balls WHERE match_id = $1 AND innings = $3 AND over = $4)
       RETURNING id, match_id, user_id, innings, over, bucket, points, scored`,
      [matchId, userId, innings, over, bucket]
    );
    return rows[0] || null;
  },
  async overHasBalls(matchId, innings, over) {
    const { rows } = await db.query('SELECT 1 FROM balls WHERE match_id=$1 AND innings=$2 AND over=$3 LIMIT 1', [matchId, innings, over]);
    return rows.length > 0;
  },
  async getOverRuns(matchId, innings, over) {
    const { rows } = await db.query(
      'SELECT COALESCE(SUM(runs + extras),0) AS runs FROM balls WHERE match_id=$1 AND innings=$2 AND over=$3',
      [matchId, innings, over]
    );
    return n(rows[0].runs);
  },
  async scoreBucket(matchId, innings, over, bucket, points) {
    const r = await db.query(
      `UPDATE predictions SET points=$5, scored=true
       WHERE match_id=$1 AND innings=$2 AND over=$3 AND bucket=$4 AND scored=false`,
      [matchId, innings, over, bucket, points]
    );
    return r.rowCount;
  },
  async leaderboard(matchId, limit = 50) {
    const { rows } = await db.query(
      `SELECT u.id AS user_id, u.name, COALESCE(SUM(p.points),0) AS points,
              COUNT(*) AS predictions, COUNT(*) FILTER (WHERE p.scored AND p.points = 10) AS correct
       FROM predictions p JOIN users u ON u.id = p.user_id
       WHERE p.match_id = $1 GROUP BY u.id, u.name
       ORDER BY points DESC, correct DESC, u.name ASC LIMIT $2`,
      [matchId, limit]
    );
    return rows.map((r, i) => ({ rank: i + 1, userId: r.user_id, name: r.name, points: n(r.points), predictions: n(r.predictions), correct: n(r.correct) }));
  },
  async userPredictions(matchId, userId) {
    const { rows } = await db.query(
      'SELECT innings, over, bucket, points, scored FROM predictions WHERE match_id=$1 AND user_id=$2 ORDER BY id DESC LIMIT 50',
      [matchId, userId]
    );
    return rows;
  },
};
