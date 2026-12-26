const db = require('../db');
const ballStore = require('./ballStore');
const askStore = require('./askStore');
const { format } = require('./scoreboard');
const { teamsFor } = require('./ballGenerator');

module.exports = {
  // Every number the summary may mention comes from these queries.
  async facts(matchId, innings) {
    const f = format(await ballStore.getInningsAgg(matchId, innings));
    const [topScorer, topBowler, counts] = await Promise.all([
      askStore.topBatter(matchId, innings), askStore.topBowler(matchId, innings), askStore.counts(matchId, innings),
    ]);
    return { team: teamsFor(innings).bat, runs: f.runs, wickets: f.wickets, overs: f.overs, runRate: f.runRate, topScorer, topBowler, fours: counts.fours, sixes: counts.sixes, extras: counts.extras };
  },
  async save(matchId, innings, team, highlights, source) {
    const r = await db.query(
      `INSERT INTO innings_summaries (match_id, innings, team, highlights, source) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (match_id, innings) DO NOTHING`,
      [matchId, innings, team, JSON.stringify(highlights), source]
    );
    return r.rowCount > 0;
  },
  async recent(matchId, limit = 2) {
    const { rows } = await db.query(
      'SELECT innings, team, highlights, source, created_at FROM innings_summaries WHERE match_id = $1 ORDER BY innings DESC LIMIT $2',
      [matchId, limit]
    );
    return rows;
  },
};
