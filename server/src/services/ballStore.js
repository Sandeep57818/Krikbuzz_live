// Postgres access for balls. Simulator and hub depend on this interface, so tests can swap in a memory store.
const db = require('../db');
const { format } = require('./scoreboard');
const { buildMatchInfo } = require('./matchInfo');

const COLS = 'match_id, seq, innings, over, ball_in_over, batter, bowler, runs, extras, extra_type, is_wicket, wicket_type, is_legal';

const num = (v) => Number(v || 0);
const aggRow = (r) => ({ innings: r.innings, runs: num(r.runs), wickets: num(r.wickets), legalBalls: num(r.legal_balls) });

const AGG = `SELECT innings, COALESCE(SUM(runs + extras),0) AS runs,
  COUNT(*) FILTER (WHERE is_wicket) AS wickets, COUNT(*) FILTER (WHERE is_legal) AS legal_balls, MAX(seq) AS last_seq
  FROM balls WHERE match_id = $1`;

module.exports = {
  async matchExists(matchId) {
    const { rows } = await db.query('SELECT 1 FROM matches WHERE id = $1', [matchId]);
    return rows.length > 0;
  },
  async listMatches() {
    const { rows } = await db.query('SELECT id, name, status FROM matches ORDER BY created_at');
    return rows;
  },
  async getLast(matchId) {
    const { rows } = await db.query('SELECT * FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT 1', [matchId]);
    return rows[0] || null;
  },
  async getInningsAgg(matchId, innings) {
    const { rows } = await db.query(`${AGG} AND innings = $2 GROUP BY innings`, [matchId, innings]);
    return rows[0] ? aggRow(rows[0]) : { innings, runs: 0, wickets: 0, legalBalls: 0 };
  },
  async insert(matchId, seq, b) {
    const { rows } = await db.query(
      `INSERT INTO balls (${COLS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [matchId, seq, b.innings, b.over, b.ball_in_over, b.batter, b.bowler, b.runs, b.extras, b.extra_type, b.is_wicket, b.wicket_type, b.is_legal]
    );
    return rows[0];
  },
  async getSince(matchId, since) {
    const { rows } = await db.query('SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC', [matchId, since]);
    return rows;
  },
  async setCommentary(matchId, seq, text) {
    await db.query('UPDATE balls SET commentary = $3 WHERE match_id = $1 AND seq = $2', [matchId, seq, text]);
  },
  async getRecentInnings(matchId, n = 4) {
    const { rows } = await db.query(`${AGG} GROUP BY innings ORDER BY innings DESC LIMIT $2`, [matchId, n]);
    return rows.map((r) => ({ ...aggRow(r), lastSeq: num(r.last_seq) }));
  },
  async getInningsBalls(matchId, innings) {
    const { rows } = await db.query('SELECT batter, is_wicket FROM balls WHERE match_id = $1 AND innings = $2 ORDER BY seq ASC', [matchId, innings]);
    return rows;
  },
  async getScoreboard(matchId) {
    const rows = await module.exports.getRecentInnings(matchId, 4);
    const strip = ({ lastSeq, ...agg }) => agg; // eslint-disable-line no-unused-vars
    const [cur, prev] = rows;
    return {
      matchId,
      lastSeq: cur ? cur.lastSeq : 0,
      current: cur ? format(strip(cur)) : null,
      previous: prev ? format(strip(prev)) : null,
      match: buildMatchInfo(rows.map(strip)),
    };
  },
};
