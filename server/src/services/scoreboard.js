// Scoreboard maths. Total runs = bat runs + extras. Only legal balls count toward overs.
const emptyInnings = (innings) => ({ innings, runs: 0, wickets: 0, legalBalls: 0 });

function applyBall(s, b) {
  return {
    innings: s.innings,
    runs: s.runs + b.runs + b.extras,
    wickets: s.wickets + (b.is_wicket ? 1 : 0),
    legalBalls: s.legalBalls + (b.is_legal ? 1 : 0),
  };
}

function format(s) {
  const overs = `${Math.floor(s.legalBalls / 6)}.${s.legalBalls % 6}`;
  const runRate = s.legalBalls ? Math.round(((s.runs * 6) / s.legalBalls) * 100) / 100 : 0;
  return { ...s, overs, runRate };
}

function fromBalls(balls, innings) {
  return format(balls.reduce(applyBall, emptyInnings(innings)));
}

module.exports = { emptyInnings, applyBall, format, fromBalls };
