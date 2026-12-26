const llmDefault = require('./llm');

const FIELDS = ['over', 'ball_in_over', 'batter', 'bowler', 'runs', 'extras', 'extra_type', 'is_wicket', 'wicket_type', 'is_legal'];
const BANNED = /\b(century|fifty|hundred|average|career|strike rate|record|milestone|total|score[sd]? \d)/i;

const pick = (variants, seq) => variants[Math.abs(seq || 0) % variants.length];

// Fallback lines, with a few variants so it never reads like a loop. Built only from this ball's data.
function template(b) {
  const { batter: bt, bowler: bw, seq } = b;
  if (b.is_wicket) {
    const how = { bowled: `bowled by ${bw}`, caught: `caught off ${bw}`, lbw: `out lbw to ${bw}`, 'run out': 'run out' }[b.wicket_type] || `out, ${bw} strikes`;
    return pick([`WICKET! ${bt} is ${how}.`, `Gone! ${bt} is ${how}.`], seq);
  }
  if (b.extra_type === 'wide') return pick([`Wide down the leg side from ${bw}.`, `${bw} strays wide and gifts an extra.`], seq);
  if (b.extra_type === 'noball') return `No-ball from ${bw}${b.runs ? `, and ${bt} makes it count` : ''}.`;
  if (b.runs === 0) return pick([`Dot ball. ${bw} keeps it tight to ${bt}.`, `${bt} defends solidly against ${bw}.`, `No run. ${bt} leaves it alone off ${bw}.`, `${bw} hits a good length and ${bt} blocks it.`], seq);
  if (b.runs === 4) return pick([`FOUR! ${bt} finds the gap off ${bw}.`, `FOUR! ${bt} drives ${bw} through the covers.`, `FOUR! ${bt} pierces the field off ${bw}.`], seq);
  if (b.runs === 6) return pick([`SIX! ${bt} sends ${bw} into the stands.`, `SIX! ${bt} clears the rope off ${bw}.`, `SIX! A monster hit from ${bt} off ${bw}.`], seq);
  return pick([`${bt} works it away off ${bw}.`, `${bt} nudges ${bw} into the gap and runs.`, `Smart running from ${bt} off ${bw}.`], seq);
}

// Guardrail: reject any text that contains a number not present in this ball's own data.
function isGrounded(text, b) {
  const allowed = new Set([b.runs, b.extras, b.runs + b.extras, b.over, b.ball_in_over].map(String));
  const nums = text.match(/\d+/g) || [];
  return nums.every((n) => allowed.has(n)) && !BANNED.test(text);
}

const SYSTEM = `You are a lively cricket commentator. Write ONE short line (max 20 words) about the delivery described in the JSON.
Use ONLY facts in the JSON. Do not mention scores, totals, averages, records, milestones, career stats, or any number not in the JSON.
Output just the line, no quotes.`;

// Log why the AI was skipped, at most once a minute, so a bad key or model shows up in the Render logs.
let lastLog = 0;
function logOnce(msg) {
  const now = Date.now();
  if (now - lastLog > 60000) { lastLog = now; console.error('Commentary: using template instead of AI. Reason:', msg); }
}

// After a failure the AI is skipped for a while (longer if rate-limited) instead of being called for every ball.
let pausedUntil = 0;
const resetCooldown = () => { pausedUntil = 0; };

// useAI=false (nobody is watching) saves the AI quota for when fans are actually connected.
async function generateCommentary(row, { llm = llmDefault, useAI = true } = {}) {
  const ball = Object.fromEntries(FIELDS.map((k) => [k, row[k]]));
  const fallback = () => ({ text: template({ ...ball, seq: row.seq }), source: 'template' });
  if (!useAI || Date.now() < pausedUntil) return fallback();
  try {
    const raw = await llm.complete({ system: SYSTEM, user: JSON.stringify(ball), maxTokens: 60, temperature: 0.7, timeoutMs: 3500 });
    const text = raw.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').slice(0, 200);
    if (text && isGrounded(text, ball)) return { text, source: 'ai' };
    logOnce(text ? `output rejected by the guardrail: "${text}"` : 'empty response from the model');
  } catch (e) {
    const wait = e.status === 429 ? Math.min(Math.max(e.retryAfterMs || 0, 30000), 15 * 60000) : 10000;
    pausedUntil = Date.now() + wait;
    logOnce(`${e.message} (AI paused for ${Math.round(wait / 1000)}s)`);
  }
  return fallback();
}

module.exports = { generateCommentary, template, isGrounded, resetCooldown };
