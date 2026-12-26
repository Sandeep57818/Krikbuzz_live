// G2: AI innings summary with 3 highlights, written only from numbers computed by SQL.
const llmDefault = require('./llm');

const NUM = /\d+(?:\.\d+)?/g;
const BANNED = /\b(century|fifty|hundred|average|career|strike rate|record|milestone)\b/i;

const SYSTEM = `You are a cricket analyst. From the JSON facts about one finished innings, write exactly 3 short highlights (max 20 words each).
Use ONLY the facts. Never mention a number that is not in the facts. No records, history, comparisons or predictions.
Reply with JSON only: {"highlights":["...","...","..."]}`;

const s = (n) => (n === 1 ? '' : 's');

function template(f) {
  return [
    `${f.team} finished on ${f.runs}/${f.wickets} after ${f.overs} overs (run rate ${f.runRate}).`,
    f.topScorer ? `${f.topScorer.name} top-scored with ${f.topScorer.runs} run${s(f.topScorer.runs)}.` : 'No batter made a big score in this innings.',
    f.topBowler ? `${f.topBowler.name} was the pick of the bowlers with ${f.topBowler.wickets} wicket${s(f.topBowler.wickets)}.` : `The innings had ${f.fours} fours, ${f.sixes} sixes and ${f.extras} extras.`,
  ];
}

// Every number in every highlight must appear in the facts.
function isGrounded(highlights, facts) {
  const allowed = new Set(JSON.stringify(facts).match(NUM) || []);
  return Array.isArray(highlights) && highlights.length === 3 && highlights.every((h) =>
    typeof h === 'string' && h.trim() && h.length <= 200 && (h.match(NUM) || []).every((n) => allowed.has(n)) && !BANNED.test(h));
}

async function buildSummary(facts, { llm = llmDefault, useAI = true } = {}) {
  if (useAI) {
    try {
      const out = await llm.complete({ system: SYSTEM, user: JSON.stringify(facts), json: true, maxTokens: 220, temperature: 0.5, timeoutMs: 6000 });
      const hl = JSON.parse(out).highlights;
      if (isGrounded(hl, facts)) return { highlights: hl.map((x) => x.trim()), source: 'ai' };
      console.error('Summary: AI output rejected by the guardrail, using template');
    } catch (e) { console.error('Summary: using template. Reason:', e.message); }
  }
  return { highlights: template(facts), source: 'template' };
}

module.exports = { buildSummary, template, isGrounded };
