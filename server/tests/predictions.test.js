const { bucketOf, pointsFor, overFinished, scoreOver, allowedOvers } = require('../src/services/predictionService');

describe('prediction scoring', () => {
  it('buckets', () => {
    expect([0, 5, 6, 10, 11, 30].map(bucketOf)).toEqual(['0-5', '0-5', '6-10', '6-10', '11+', '11+']);
  });
  it('10 exact, 3 adjacent, 0 otherwise', () => {
    expect(pointsFor('6-10', '6-10')).toBe(10);
    expect(pointsFor('0-5', '6-10')).toBe(3);
    expect(pointsFor('11+', '6-10')).toBe(3);
    expect(pointsFor('11+', '0-5')).toBe(0);
  });
  it('over finishes on 6th legal ball or innings end only', () => {
    expect(overFinished({ is_legal: true }, { legalBalls: 6 })).toBe(true);
    expect(overFinished({ is_legal: false }, { legalBalls: 6 })).toBe(false);
    expect(overFinished({ is_legal: true }, { legalBalls: 7 })).toBe(false);
    expect(overFinished({ is_legal: true }, { legalBalls: 7, inningsOver: true })).toBe(true);
  });
  it('scoreOver awards each bucket once, idempotent via store', async () => {
    const calls = [];
    const store = {
      getOverRuns: async () => 7,
      scoreBucket: async (m, i, o, b, p) => { calls.push([b, p]); return 1; },
      leaderboard: async () => [],
    };
    const r = await scoreOver({ store }, 'demo', 1, 2);
    expect(r).toMatchObject({ runs: 7, bucket: '6-10' });
    expect(calls).toEqual([['0-5', 3], ['6-10', 10], ['11+', 3]]);
  });
  it('allowedOvers: next two overs of current innings', async () => {
    const store = { getLast: async () => ({ innings: 3 }), getInningsAgg: async () => ({ legalBalls: 8 }) };
    expect(await allowedOvers(store, 'demo', null)).toEqual([{ innings: 3, over: 2 }, { innings: 3, over: 3 }]);
    expect(await allowedOvers({ getLast: async () => null }, 'demo')).toEqual([{ innings: 1, over: 1 }]);
  });
});
