// Thin Groq client (OpenAI-compatible API). Always has a timeout; callers must handle failure.
// If the main model is rate-limited or unavailable, the models in GROQ_FALLBACK_MODELS are tried in order
// (Groq limits are per model, so this multiplies the free quota).
const URL = 'https://api.groq.com/openai/v1/chat/completions';
const DEFAULT_MODEL = 'openai/gpt-oss-20b';
const TRY_NEXT_MODEL = new Set([429, 404, 500, 502, 503]);

const modelList = () =>
  [process.env.GROQ_MODEL || DEFAULT_MODEL, ...(process.env.GROQ_FALLBACK_MODELS || '').split(',')]
    .map((m) => m.trim()).filter((m, i, a) => m && a.indexOf(m) === i);

const post = (body, key, signal) => fetch(URL, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
  body: JSON.stringify(body),
  signal,
});

async function attempt(model, { system, user, maxTokens, temperature }, key, signal) {
  const isGptOss = /gpt-oss/i.test(model);
  // Reasoning models spend part of the token budget "thinking", so give them extra room and ask for low effort.
  const body = {
    model,
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    temperature,
    max_completion_tokens: isGptOss ? maxTokens + 300 : maxTokens,
  };
  if (isGptOss) body.reasoning_effort = 'low';
  let res = await post(body, key, signal);
  if (res.status === 400 && body.reasoning_effort) {
    delete body.reasoning_effort; // model did not accept the option: retry once without it
    res = await post(body, key, signal);
  }
  if (!res.ok) {
    let detail = '';
    try { detail = ((await res.json()).error || {}).message || ''; } catch (e) { /* no body */ }
    const err = new Error(`LLM HTTP ${res.status} (${model}) ${detail}`.trim());
    err.status = res.status;
    const ra = res.headers && res.headers.get && res.headers.get('retry-after');
    err.retryAfterMs = ra ? Number(ra) * 1000 : 0;
    throw err;
  }
  const data = await res.json();
  return ((data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '').trim();
}

async function complete({ system, user, maxTokens = 80, temperature = 0.2, timeoutMs = 3000, json = false }) {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error('GROQ_API_KEY not set');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    let lastErr;
    for (const model of modelList()) {
      try {
        let text = await attempt(model, { system, user, maxTokens, temperature }, key, ctrl.signal);
        if (json) { const m = text.match(/\{[\s\S]*\}/); if (m) text = m[0]; } // tolerate text around the JSON
        return text;
      } catch (e) {
        lastErr = e;
        if (!TRY_NEXT_MODEL.has(e.status)) throw e;
      }
    }
    throw lastErr;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { complete, modelList };
