// Pure ball generator (no DB). ctx = state BEFORE the delivery.
const TEAMS = {
  1: { bat: 'India', bowl: 'Australia' },
  0: { bat: 'Australia', bowl: 'India' },
};
const PLAYERS = {
  India: ['Rohit', 'Gill', 'Kohli', 'Iyer', 'Pant', 'Pandya', 'Jadeja', 'Ashwin', 'Shami', 'Bumrah', 'Siraj'],
  Australia: ['Warner', 'Head', 'Smith', 'Labuschagne', 'Maxwell', 'Carey', 'Stoinis', 'Cummins', 'Starc', 'Zampa', 'Hazlewood'],
};
const BOWLERS = {
  India: ['Bumrah', 'Siraj', 'Shami', 'Jadeja', 'Ashwin'],
  Australia: ['Starc', 'Cummins', 'Hazlewood', 'Zampa', 'Maxwell'],
};

const teamsFor = (innings) => TEAMS[innings % 2];

function pick(rng, table) {
  const total = table.reduce((a, [, w]) => a + w, 0);
  let r = rng() * total;
  for (const [v, w] of table) {
    if ((r -= w) < 0) return v;
  }
  return table[table.length - 1][0];
}

function generateBall(ctx, rng = Math.random) {
  const { bat, bowl } = teamsFor(ctx.innings);
  // ctx.crease holds the squad indexes of the two batters at the crease (so a dismissed batter never returns).
  const crease = ctx.crease || [Math.min(ctx.wickets, 10), Math.min(ctx.wickets + 1, 10)];
  const batter = PLAYERS[bat][crease[ctx.legalBalls % 2]];
  const over = Math.floor(ctx.legalBalls / 6) + 1;
  const bowler = BOWLERS[bowl][(over - 1) % 5];

  const kind = pick(rng, [['wide', 4], ['noball', 2], ['wicket', 5], ['run', 89]]);
  let runs = 0, extras = 0, extra_type = null, is_wicket = false, wicket_type = null, is_legal = true;

  if (kind === 'wide') {
    extras = 1; extra_type = 'wide'; is_legal = false;
  } else if (kind === 'noball') {
    extras = 1; extra_type = 'noball'; is_legal = false;
    runs = pick(rng, [[0, 60], [1, 20], [4, 15], [6, 5]]);
  } else if (kind === 'wicket') {
    is_wicket = true;
    wicket_type = pick(rng, [['bowled', 30], ['caught', 45], ['lbw', 15], ['run out', 10]]);
  } else {
    runs = pick(rng, [[0, 35], [1, 30], [2, 10], [3, 2], [4, 14], [6, 9]]);
  }

  const legalAfter = ctx.legalBalls + (is_legal ? 1 : 0);
  const ball_in_over = is_legal ? ((legalAfter - 1) % 6) + 1 : ctx.legalBalls % 6;
  return { innings: ctx.innings, over, ball_in_over, batter, bowler, runs, extras, extra_type, is_wicket, wicket_type, is_legal };
}

module.exports = { generateBall, teamsFor, PLAYERS };
