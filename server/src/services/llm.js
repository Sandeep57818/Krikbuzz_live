// Thin Groq client (OpenAI-compatible API). Always has a timeout; callers must handle failure.
const URL = 'https://api.groq.com/openai/v1/chat/completions';
const DEFAULT_MODEL = 'openai/gpt-oss-20b';

async function post(body, key, signal) {
  return fetch(URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
    signal,
  });
}

async function complete({ system, user, maxTokens = 80, temperature = 0.2, timeoutMs = 3000, json = false }) {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error('GROQ_API_KEY not set');
  const model = (process.env.GROQ_MODEL || DEFAULT_MODEL).trim();
  const isGptOss = /gpt-oss/i.test(model);

  // Reasoning models spend part of the token budget "thinking", so give them extra room and ask for low effort.
  const body = {
    model,
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    temperature,
    max_completion_tokens: isGptOss ? maxTokens + 300 : maxTokens,
  };
  if (isGptOss) body.reasoning_effort = 'low';

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    let res = await post(body, key, ctrl.signal);
    if (res.status === 400 && body.reasoning_effort) {
      delete body.reasoning_effort; // model did not accept the option: retry once without it
      res = await post(body, key, ctrl.signal);
    }
    if (!res.ok) {
      let detail = '';
      try { detail = ((await res.json()).error || {}).message || ''; } catch (e) { /* no body */ }
      throw new Error(`LLM HTTP ${res.status} ${detail}`.trim());
    }
    const data = await res.json();
    let text = ((data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '').trim();
    if (json) { const m = text.match(/\{[\s\S]*\}/); if (m) text = m[0]; } // tolerate text around the JSON
    return text;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { complete };
