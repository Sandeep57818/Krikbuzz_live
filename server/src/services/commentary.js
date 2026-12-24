const llmDefault = require('./llm');

const FIELDS = ['over', 'ball_in_over', 'batter', 'bowler', 'runs', 'extras', 'extra_type', 'is_wicket', 'wicket_type', 'is_legal'];
const BANNED = /\b(century|fifty|hundred|average|career|strike rate|record|milestone|total|score[sd]? \d)/i;

function template(b) {
  if (b.is_wicket) return `WICKET! ${b.batter} is out ${b.wicket_type === 'run out' ? 'run out' : b.wicket_type + ', ' + b.bowler + ' strikes'}.`;
  if (b.extra_type === 'wide') return `Wide down the leg side from ${b.bowler}.`;
  if (b.extra_type === 'noball') return `No-ball from ${b.bowler}${b.runs ? `, and ${b.batter} makes it count` : ''}.`;
  if (b.runs === 0) return `Dot ball. ${b.bowler} keeps it tight to ${b.batter}.`;
  if (b.runs === 4) return `FOUR! ${b.batter} finds the gap off ${b.bowler}.`;
  if (b.runs === 6) return `SIX! ${b.batter} sends ${b.bowler} into the stands.`;
  return `${b.batter} works it away off ${b.bowler}.`;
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

async function generateCommentary(row, { llm = llmDefault } = {}) {
  const ball = Object.fromEntries(FIELDS.map((k) => [k, row[k]]));
  try {
    const raw = await llm.complete({ system: SYSTEM, user: JSON.stringify(ball), maxTokens: 60, temperature: 0.7, timeoutMs: 3500 });
    const text = raw.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').slice(0, 200);
    if (text && isGrounded(text, ball)) return { text, source: 'ai' };
  } catch (e) { /* fall through */ }
  return { text: template(ball), source: 'template' };
}

module.exports = { generateCommentary, template, isGrounded };
