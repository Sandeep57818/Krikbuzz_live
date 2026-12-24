const BUCKETS = ['0-5', '6-10', '11+'];
const bucketOf = (runs) => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');

// 10 points for the right bucket, 3 for an adjacent bucket, else 0.
function pointsFor(predicted, actual) {
  const d = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(actual));
  return d === 0 ? 10 : d === 1 ? 3 : 0;
}

// An over is finished on its 6th legal ball, or when the innings ends mid-over.
const overFinished = (row, score) => (row.is_legal && score.legalBalls % 6 === 0) || !!score.inningsOver;

async function scoreOver({ store, hub }, matchId, innings, over) {
  const runs = await store.getOverRuns(matchId, innings, over);
  const bucket = bucketOf(runs);
  let changed = 0;
  for (const b of BUCKETS) changed += await store.scoreBucket(matchId, innings, over, b, pointsFor(b, bucket));
  if (hub) {
    hub.broadcast(matchId, { type: 'over_result', matchId, innings, over, runs, bucket });
    if (changed) hub.broadcast(matchId, { type: 'leaderboard', matchId, leaderboard: await store.leaderboard(matchId) });
  }
  return { runs, bucket, changed };
}

// Overs a fan may still predict: the over in progress/upcoming and the one after it.
async function allowedOvers(store, matchId, sim) {
  const last = await store.getLast(matchId);
  if (!last) return [{ innings: 1, over: 1 }];
  if (sim && sim.inningsOver()) return [{ innings: last.innings + 1, over: 1 }];
  const agg = await store.getInningsAgg(matchId, last.innings);
  const base = Math.floor(agg.legalBalls / 6) + 1;
  return [{ innings: last.innings, over: base }, { innings: last.innings, over: base + 1 }];
}

module.exports = { BUCKETS, bucketOf, pointsFor, overFinished, scoreOver, allowedOvers };
