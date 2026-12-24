const db = require('../db');
const n = (v) => Number(v || 0);
const scope = (innings) => (innings ? ' AND innings = $2' : '');
const args = (m, innings) => (innings ? [m, innings] : [m]);

module.exports = {
  async topBatter(matchId, innings) {
    const { rows } = await db.query(
      `SELECT batter, SUM(runs) AS runs FROM balls WHERE match_id = $1${scope(innings)}
       GROUP BY batter HAVING SUM(runs) > 0 ORDER BY runs DESC, batter ASC LIMIT 1`, args(matchId, innings));
    return rows[0] ? { name: rows[0].batter, runs: n(rows[0].runs) } : null;
  },
  async topBowler(matchId, innings) {
    const { rows } = await db.query(
      `SELECT bowler, COUNT(*) AS wickets FROM balls WHERE match_id = $1${scope(innings)}
       AND is_wicket AND wicket_type <> 'run out' GROUP BY bowler ORDER BY wickets DESC, bowler ASC LIMIT 1`, args(matchId, innings));
    return rows[0] ? { name: rows[0].bowler, wickets: n(rows[0].wickets) } : null;
  },
  async counts(matchId, innings) {
    const { rows } = await db.query(
      `SELECT COUNT(*) FILTER (WHERE runs = 4) AS fours, COUNT(*) FILTER (WHERE runs = 6) AS sixes,
              COALESCE(SUM(extras),0) AS extras, COUNT(*) FILTER (WHERE extra_type = 'wide') AS wides,
              COUNT(*) FILTER (WHERE extra_type = 'noball') AS noballs
       FROM balls WHERE match_id = $1 AND innings = $2`, [matchId, innings]);
    const r = rows[0];
    return { fours: n(r.fours), sixes: n(r.sixes), extras: n(r.extras), wides: n(r.wides), noballs: n(r.noballs) };
  },
};
