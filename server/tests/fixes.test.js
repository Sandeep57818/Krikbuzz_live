const { complete } = require('../src/services/llm');
const { generateCommentary, template, resetCooldown } = require('../src/services/commentary');
const { buildSummary, isGrounded, template: summaryTemplate } = require('../src/services/summaryService');
const { normalizeOver } = require('../src/services/predictionService');
const { answerQuestion } = require('../src/services/askService');

const ball = { seq: 7, over: 2, ball_in_over: 3, batter: 'Rohit', bowler: 'Starc', runs: 1, extras: 0, extra_type: null, is_wicket: false, wicket_type: null, is_legal: true };

describe('llm model fallback', () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; delete process.env.GROQ_MODEL; delete process.env.GROQ_FALLBACK_MODELS; });
  beforeEach(() => { process.env.GROQ_API_KEY = 'test'; });
  const ok = (content) => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) });
  const limited = { ok: false, status: 429, headers: { get: () => '45' }, json: async () => ({ error: { message: 'rate limit' } }) };

  it('tries the next model when the first is rate limited', async () => {
    process.env.GROQ_MODEL = 'a/main';
    process.env.GROQ_FALLBACK_MODELS = 'b/backup';
    const used = [];
    global.fetch = async (u, o) => { const m = JSON.parse(o.body).model; used.push(m); return m === 'a/main' ? limited : ok('fine'); };
    expect(await complete({ system: 's', user: 'u' })).toBe('fine');
    expect(used).toEqual(['a/main', 'b/backup']);
  });
  it('reports status and retry-after when every model is limited', async () => {
    process.env.GROQ_MODEL = 'a/main';
    global.fetch = async () => limited;
    await expect(complete({ system: 's', user: 'u' })).rejects.toMatchObject({ status: 429, retryAfterMs: 45000 });
  });
});

describe('commentary budget', () => {
  beforeEach(resetCooldown);
  it('does not call the AI when nobody is watching', async () => {
    let calls = 0;
    const r = await generateCommentary(ball, { useAI: false, llm: { complete: async () => { calls++; return 'x'; } } });
    expect(calls).toBe(0);
    expect(r.source).toBe('template');
  });
  it('pauses the AI after a rate limit instead of calling it for every ball', async () => {
    let calls = 0;
    const llm = { complete: async () => { calls++; const e = new Error('429'); e.status = 429; e.retryAfterMs = 0; throw e; } };
    await generateCommentary(ball, { llm });
    await generateCommentary({ ...ball, seq: 8 }, { llm });
    await generateCommentary({ ...ball, seq: 9 }, { llm });
    expect(calls).toBe(1);
  });
  it('fallback lines vary between balls', () => {
    const lines = new Set([1, 2, 3, 4].map((seq) => template({ ...ball, runs: 0, seq })));
    expect(lines.size).toBeGreaterThan(2);
  });
});

describe('innings summary (3 highlights)', () => {
  const facts = { team: 'India', runs: 57, wickets: 3, overs: '5.0', runRate: 11.4, topScorer: { name: 'Kohli', runs: 24 }, topBowler: { name: 'Starc', wickets: 2 }, fours: 5, sixes: 2, extras: 3 };
  it('template always gives exactly 3 highlights from the facts', () => {
    const t = summaryTemplate(facts);
    expect(t).toHaveLength(3);
    expect(isGrounded(t, facts)).toBe(true);
    expect(summaryTemplate({ ...facts, topScorer: null, topBowler: null })).toHaveLength(3);
  });
  it('accepts grounded AI output and rejects invented numbers', async () => {
    const good = { complete: async () => JSON.stringify({ highlights: ['Kohli top-scored with 24.', 'Starc took 2 wickets.', 'India hit 5 fours and 2 sixes.'] }) };
    expect((await buildSummary(facts, { llm: good })).source).toBe('ai');
    const bad = { complete: async () => JSON.stringify({ highlights: ['Kohli made 99.', 'Starc took 2 wickets.', 'India hit 5 fours.'] }) };
    expect((await buildSummary(facts, { llm: bad })).source).toBe('template');
  });
  it('falls back when the AI fails or is not used', async () => {
    const down = { complete: async () => { throw new Error('down'); } };
    expect((await buildSummary(facts, { llm: down })).highlights).toHaveLength(3);
    expect((await buildSummary(facts, { useAI: false })).source).toBe('template');
  });
});

describe('predictions at the end of an innings', () => {
  it('maps "over 6" of a 5-over innings to over 1 of the next innings', () => {
    expect(normalizeOver(3, 5, 5)).toEqual({ innings: 3, over: 5 });
    expect(normalizeOver(3, 6, 5)).toEqual({ innings: 4, over: 1 });
    expect(normalizeOver(3, 11, 5)).toEqual({ innings: 5, over: 1 });
  });
});

describe('ask: no ever-increasing innings counter in answers', () => {
  const store = {
    getScoreboard: async () => ({ current: { innings: 2079, runs: 35, wickets: 1, legalBalls: 24, overs: '4.0', runRate: 8.75 }, match: { inningsNo: 2 } }),
    topBatter: async () => ({ name: 'Kohli', runs: 20 }),
  };
  const llm = { complete: async () => '{"intent":"unknown"}' };
  it('uses 1st/2nd innings wording', async () => {
    for (const q of ['What is the run rate?', 'What is the score?', 'Who is the top scorer?']) {
      const { answer } = await answerQuestion('demo', q, { store, llm });
      expect(answer).not.toMatch(/\d{3,}/);
      expect(answer).toMatch(/2nd innings/);
    }
  });
});
