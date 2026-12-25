const { complete } = require('../src/services/llm');

const reply = (content, status = 200) => ({ ok: status === 200, status, json: async () => (status === 200 ? { choices: [{ message: { content } }] } : { error: { message: 'bad' } }) });

describe('llm client', () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; delete process.env.GROQ_MODEL; });
  beforeEach(() => { process.env.GROQ_API_KEY = 'test'; });

  it('gives reasoning models extra tokens and low effort', async () => {
    process.env.GROQ_MODEL = 'openai/gpt-oss-20b';
    let sent;
    global.fetch = async (u, o) => { sent = JSON.parse(o.body); return reply('Nice shot!'); };
    expect(await complete({ system: 's', user: 'u', maxTokens: 60 })).toBe('Nice shot!');
    expect(sent.max_completion_tokens).toBe(360);
    expect(sent.reasoning_effort).toBe('low');
  });
  it('retries once without reasoning_effort on HTTP 400', async () => {
    process.env.GROQ_MODEL = 'openai/gpt-oss-20b';
    const calls = [];
    global.fetch = async (u, o) => { const b = JSON.parse(o.body); calls.push(b); return b.reasoning_effort ? reply('', 400) : reply('ok'); };
    expect(await complete({ system: 's', user: 'u' })).toBe('ok');
    expect(calls.length).toBe(2);
  });
  it('extracts JSON even with text around it', async () => {
    global.fetch = async () => reply('Sure! {"abusive": false} done');
    expect(JSON.parse(await complete({ system: 's', user: 'u', json: true })).abusive).toBe(false);
  });
  it('throws a readable error on failure', async () => {
    global.fetch = async () => reply('', 404);
    await expect(complete({ system: 's', user: 'u' })).rejects.toThrow(/LLM HTTP 404/);
  });
});
