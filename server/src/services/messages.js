// Shape of a ball as sent over WebSocket and REST.
function toBallMessage(row, score) {
  const m = {
    type: 'ball',
    matchId: row.match_id,
    seq: row.seq,
    innings: row.innings,
    over: row.over,
    ball_in_over: row.ball_in_over,
    batter: row.batter,
    bowler: row.bowler,
    runs: row.runs,
    extras: row.extras,
    extra_type: row.extra_type,
    is_wicket: row.is_wicket,
    wicket_type: row.wicket_type,
    is_legal: row.is_legal,
    commentary: row.commentary || null,
    created_at: row.created_at,
  };
  if (score) m.score = score;
  return m;
}
module.exports = { toBallMessage };
