const { moderate } = require('../src/services/moderation');
const { generateCommentary, isGrounded } = require('../src/services/commentary');
const { createLimiter } = require('../src/services/rateLimiter');
const { answerQuestion, keywordIntent } = require('../src/services/askService');

const llmReturning = (s) => ({ complete: async () => s });
const llmFailing = { complete: async () => { throw new Error('down'); } };

describe('moderation', () => {
  it('blocks blocklist words without calling the LLM', async () => {
    expect((await moderate('you bastard', { llm: llmFailing })).allowed).toBe(false);
  });
  it('blocks when AI says abusive', async () => {
    expect((await moderate('go away loser', { llm: llmReturning('{"abusive": true}') })).allowed).toBe(false);
  });
  it('allows clean messages and survives LLM outage', async () => {
    expect((await moderate('what a six!', { llm: llmReturning('{"abusive": false}') })).allowed).toBe(true);
    expect((await moderate('what a six!', { llm: llmFailing })).allowed).toBe(true);
  });
});

describe('commentary guardrails', () => {
  const ball = { over: 2, ball_in_over: 3, batter: 'Rohit', bowler: 'Starc', runs: 4, extras: 0, extra_type: null, is_wicket: false, wicket_type: null, is_legal: true };
  it('accepts grounded text', async () => {
    const r = await generateCommentary(ball, { llm: llmReturning('FOUR! Rohit drives Starc through cover.') });
    expect(r.source).toBe('ai');
  });
  it('rejects invented numbers/stats and falls back to template', async () => {
    expect(isGrounded('Rohit reaches 50 with that four', ball)).toBe(false);
    const r = await generateCommentary(ball, { llm: llmReturning('Rohit now has a career average of 48') });
    expect(r.source).toBe('template');
    expect((await generateCommentary(ball, { llm: llmFailing })).source).toBe('template');
  });
});

describe('rate limiter', () => {
  it('allows 5 per 10s then blocks, then recovers', () => {
    let t = 0;
    const l = createLimiter({ max: 5, windowMs: 10000, now: () => t });
    for (let i = 0; i < 5; i++) expect(l.check('u1').ok).toBe(true);
    expect(l.check('u1').ok).toBe(false);
    expect(l.check('u2').ok).toBe(true);
    t = 10001;
    expect(l.check('u1').ok).toBe(true);
  });
});

describe('ask the match', () => {
  const store = {
    getScoreboard: async () => ({ current: { innings: 3, runs: 41, wickets: 2, legalBalls: 20, overs: '3.2', runRate: 12.3 } }),
    topBatter: async (m, inn) => (inn ? { name: 'Kohli', runs: 18 } : { name: 'Head', runs: 250 }),
  };
  it('keyword intents', () => {
    expect(keywordIntent('Who is the top scorer?')).toBe('top_scorer');
    expect(keywordIntent('what is the run rate')).toBe('run_rate');
    expect(keywordIntent('who will win?')).toBe(null);
  });
  it('answers only with numbers from the store', async () => {
    const r = await answerQuestion('demo', 'who is the top scorer?', { store, llm: llmFailing });
    expect(r.answer).toContain('Kohli');
    expect(r.answer).toContain('18');
    expect(r.answer).toContain('250');
  });
  it('refuses what the data cannot answer', async () => {
    const r = await answerQuestion('demo', "What is Kohli's career average?", { store, llm: llmReturning('{"intent":"unknown"}') });
    expect(r.intent).toBe('unknown');
    expect(r.answer).toMatch(/can't answer/);
  });
});
