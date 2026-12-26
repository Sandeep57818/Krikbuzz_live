// Turns raw innings numbers (1, 2, 3, ...) into cricket meaning: 1st/2nd innings, target, required rate and result.
// Odd innings = 1st innings of a match (India bat), even innings = 2nd innings (Australia chase).
const { teamsFor } = require('./ballGenerator');
const { format } = require('./scoreboard');

const MAX_WICKETS = 10;
const oversPerInningsFromEnv = () => Number(process.env.OVERS_PER_INNINGS) || 5;
const wk = (n) => `${n} wicket${n === 1 ? '' : 's'}`;
const rn = (n) => `${n} run${n === 1 ? '' : 's'}`;

// An innings ends on: overs finished, all out, or (2nd innings only) the target being reached.
function inningsComplete(agg, maxLegal, target) {
  return agg.legalBalls >= maxLegal || agg.wickets >= MAX_WICKETS || (target != null && agg.runs >= target);
}

function resultText(first, second) {
  const t1 = teamsFor(first.innings).bat;
  const t2 = teamsFor(second.innings).bat;
  if (second.runs > first.runs) return `${t2} won by ${wk(MAX_WICKETS - second.wickets)}`;
  if (second.runs === first.runs) return 'Match tied';
  return `${t1} won by ${rn(first.runs - second.runs)}`;
}

const scoreText = (a) => `${teamsFor(a.innings).bat} ${a.runs}/${a.wickets}`;

// rows: innings aggregates {innings, runs, wickets, legalBalls}, newest first (current innings first).
function buildMatchInfo(rows, overs = oversPerInningsFromEnv()) {
  const cur = rows[0];
  if (!cur) return null;
  const maxLegal = overs * 6;
  const isSecond = cur.innings % 2 === 0;
  const first = isSecond ? rows.find((r) => r.innings === cur.innings - 1) || null : null;
  const target = first ? first.runs + 1 : null;
  const complete = inningsComplete(cur, maxLegal, target);
  const { bat, bowl } = teamsFor(cur.innings);

  const info = {
    matchNo: Math.ceil(cur.innings / 2),
    inningsNo: isSecond ? 2 : 1,
    oversPerInnings: overs,
    battingTeam: bat,
    bowlingTeam: bowl,
    complete,
    target,
    firstInnings: first ? { team: teamsFor(first.innings).bat, runs: first.runs, wickets: first.wickets, overs: format(first).overs } : null,
    required: null,
    ballsLeft: null,
    requiredRate: null,
    result: null,
    lastResult: null,
  };

  if (target != null) {
    const ballsLeft = Math.max(0, maxLegal - cur.legalBalls);
    const required = Math.max(0, target - cur.runs);
    info.ballsLeft = ballsLeft;
    info.required = required;
    info.requiredRate = ballsLeft > 0 ? Math.round(((required * 6) / ballsLeft) * 100) / 100 : null;
  }
  if (isSecond && first && complete) info.result = resultText(first, cur);

  // The most recently finished match: this one if it just ended, otherwise the one before.
  const finishedPair = (secondInnings) => {
    const s = rows.find((r) => r.innings === secondInnings);
    const f = rows.find((r) => r.innings === secondInnings - 1);
    return s && f ? { matchNo: secondInnings / 2, text: resultText(f, s), scores: `${scoreText(f)} · ${scoreText(s)}` } : null;
  };
  if (info.result) info.lastResult = { matchNo: info.matchNo, text: info.result, scores: `${scoreText(first)} · ${scoreText(cur)}` };
  else info.lastResult = finishedPair(isSecond ? cur.innings - 2 : cur.innings - 1);
  return info;
}

module.exports = { inningsComplete, resultText, buildMatchInfo, oversPerInningsFromEnv, MAX_WICKETS };
