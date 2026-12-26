const { buildMatchInfo } = require('../src/services/matchInfo');
const { Simulator } = require('../src/services/simulator');
const { allowedOvers } = require('../src/services/predictionService');
const { answerQuestion } = require('../src/services/askService');

const inn = (innings, runs, wickets, legalBalls) => ({ innings, runs, wickets, legalBalls });

function memoryStore() {
  const balls = [];
  return {
    balls,
    getLast: async () => balls[balls.length - 1] || null,
    insert: async (match_id, seq, b) => { const r = { match_id, seq, commentary: null, created_at: new Date(), ...b }; balls.push(r); return r; },
    getRecentInnings: async (m, n) => {
      const by = {};
      for (const b of balls) {
        const a = by[b.innings] || (by[b.innings] = { innings: b.innings, runs: 0, wickets: 0, legalBalls: 0, lastSeq: 0 });
        a.runs += b.runs + b.extras; if (b.is_wicket) a.wickets++; if (b.is_legal) a.legalBalls++; a.lastSeq = b.seq;
      }
      return Object.values(by).sort((x, y) => y.innings - x.innings).slice(0, n);
    },
    getInningsBalls: async (m, innings) => balls.filter((b) => b.innings === innings).map((b) => ({ batter: b.batter, is_wicket: b.is_wicket })),
  };
}

describe('match info', () => {
  it('1st innings has no target', () => {
    const m = buildMatchInfo([inn(5, 20, 1, 12)], 5);
    expect(m).toMatchObject({ inningsNo: 1, battingTeam: 'India', bowlingTeam: 'Australia', target: null, complete: false });
  });
  it('2nd innings shows target, required runs, balls left and rate', () => {
    const m = buildMatchInfo([inn(6, 20, 1, 12), inn(5, 57, 3, 30)], 5);
    expect(m).toMatchObject({ inningsNo: 2, target: 58, required: 38, ballsLeft: 18, requiredRate: 12.67, complete: false });
    expect(m.firstInnings).toMatchObject({ team: 'India', runs: 57, wickets: 3 });
  });
  it('chase success, defence and tie give the right result text', () => {
    expect(buildMatchInfo([inn(6, 60, 6, 25), inn(5, 57, 3, 30)], 5).result).toBe('Australia won by 4 wickets');
    expect(buildMatchInfo([inn(6, 50, 5, 30), inn(5, 57, 3, 30)], 5).result).toBe('India won by 7 runs');
    expect(buildMatchInfo([inn(6, 57, 5, 30), inn(5, 57, 3, 30)], 5).result).toBe('Match tied');
  });
  it('remembers the last finished match', () => {
    const m = buildMatchInfo([inn(7, 4, 0, 3), inn(6, 50, 5, 30), inn(5, 57, 3, 30)], 5);
    expect(m.inningsNo).toBe(1);
    expect(m.lastResult).toMatchObject({ text: 'India won by 7 runs', scores: 'India 57/3 · Australia 50/5' });
  });
});

describe('simulator match flow', () => {
  it('2nd innings ends when the target is reached, then a new match starts', async () => {
    let c = 0;
    // first innings (6 balls): dot balls, so target = 1; then every ball is a six
    const rng = () => { const i = c++; const kind = i % 2 === 0; return i < 12 ? (kind ? 0.95 : 0.0) : 0.95; };
    const sim = new Simulator({ store: memoryStore(), oversPerInnings: 1, rng });
    let last;
    for (let i = 0; i < 7; i++) last = await sim.next();
    expect(last.score.match).toMatchObject({ inningsNo: 2, target: 1, complete: true, result: 'Australia won by 10 wickets' });
    expect(last.score.inningsOver).toBe(true);
    expect((await sim.next()).row.innings).toBe(3);
  });
  it('level scores after the 2nd innings is a tie', async () => {
    const sim = new Simulator({ store: memoryStore(), oversPerInnings: 1, rng: () => 0.95 }); // all sixes
    let last;
    for (let i = 0; i < 12; i++) last = await sim.next();
    expect(last.score.match.result).toBe('Match tied'); // 36 v 36
  });
  it('a dismissed batter never bats again in the same innings', async () => {
    const store = memoryStore();
    const sim = new Simulator({ store, oversPerInnings: 5, rng: () => 0.08 }); // wicket on every ball
    for (let i = 0; i < 10; i++) await sim.next();
    const names = store.balls.filter((b) => b.innings === 1).map((b) => b.batter);
    expect(new Set(names).size).toBe(names.length);
  });
  it('restores the crease after a restart', async () => {
    const store = memoryStore();
    const a = new Simulator({ store, rng: () => 0.08 });
    for (let i = 0; i < 3; i++) await a.next();
    const b = new Simulator({ store });
    await b.init();
    expect(b.crease).toEqual(a.crease);
    expect(b.state).toMatchObject({ innings: 1, wickets: 3 });
  });
});

describe('predictions near the end of an innings', () => {
  it('rolls over 6 of a 5-over innings into over 1 of the next innings', async () => {
    const store = { getLast: async () => ({ innings: 3 }), getInningsAgg: async () => ({ legalBalls: 28 }) };
    const sim = { inningsOver: () => false, maxLegal: 30 };
    expect(await allowedOvers(store, 'demo', sim)).toEqual([{ innings: 3, over: 5 }, { innings: 4, over: 1 }]);
  });
});

describe('ask: target and last result', () => {
  const store = {
    getScoreboard: async () => ({
      current: { innings: 6, runs: 20, wickets: 1, legalBalls: 12, overs: '2.0', runRate: 10 },
      match: { target: 58, required: 38, ballsLeft: 18, requiredRate: 12.67, lastResult: { text: 'India won by 7 runs', scores: 'India 57/3 · Australia 50/5' } },
    }),
  };
  const llm = { complete: async () => '{"intent":"unknown"}' };
  it('answers the target question from the data', async () => {
    const r = await answerQuestion('demo', 'What is the target?', { store, llm });
    expect(r.answer).toContain('38 more runs from 18 balls');
    expect(r.answer).toContain('58');
  });
  it('answers who won the last match, but still refuses predictions', async () => {
    expect((await answerQuestion('demo', 'Who won the last match?', { store, llm })).answer).toContain('India won by 7 runs');
    expect((await answerQuestion('demo', 'Who will win?', { store, llm })).intent).toBe('unknown');
  });
});
