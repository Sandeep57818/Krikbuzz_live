const { generateBall, teamsFor, PLAYERS } = require('./ballGenerator');
const { emptyInnings, applyBall, format } = require('./scoreboard');
const { inningsComplete, buildMatchInfo } = require('./matchInfo');

const clean = (r) => ({ innings: r.innings, runs: r.runs, wickets: r.wickets, legalBalls: r.legalBalls });

// A match = two innings (odd = 1st, even = 2nd). The 2nd innings ends early when the target is reached.
class Simulator {
  constructor({ store, onBall, matchId = 'demo', intervalMs = 3000, oversPerInnings = 5, rng = Math.random }) {
    Object.assign(this, { store, onBall, matchId, intervalMs, rng });
    this.maxLegal = oversPerInnings * 6;
    this.seq = 0;
    this.state = emptyInnings(1);
    this.finished = []; // previous innings, newest first (max 3)
    this.crease = [0, 1]; // squad indexes of the two batters at the crease
    this.nextIn = 2;
    this.chain = Promise.resolve();
    this.timer = null;
  }

  // Resume from the database so a restart continues the same match.
  async init() {
    const last = await this.store.getLast(this.matchId);
    if (!last) return;
    this.seq = last.seq;
    const rows = (await this.store.getRecentInnings(this.matchId, 4)).map(clean);
    this.state = rows[0];
    this.finished = rows.slice(1, 4);
    await this.restoreCrease();
  }

  async restoreCrease() {
    this.crease = [0, 1];
    this.nextIn = 2;
    const balls = await this.store.getInningsBalls(this.matchId, this.state.innings);
    for (const b of balls) if (b.is_wicket) this.replaceBatter(b.batter);
  }

  // A dismissed batter is replaced by the next one in, so nobody bats twice.
  replaceBatter(name) {
    const squad = PLAYERS[teamsFor(this.state.innings).bat];
    const slot = this.crease.findIndex((i) => squad[i] === name);
    if (slot >= 0) this.crease[slot] = Math.min(this.nextIn++, squad.length - 1);
  }

  target() {
    if (this.state.innings % 2 !== 0) return null;
    const first = this.finished.find((f) => f.innings === this.state.innings - 1);
    return first ? first.runs + 1 : null;
  }

  inningsOver() {
    return inningsComplete(this.state, this.maxLegal, this.target());
  }

  // Serialised: timer ticks and admin /simulate calls never interleave, so seq stays gap-free.
  next() {
    const run = this.chain.then(() => this._next());
    this.chain = run.catch(() => {});
    return run;
  }

  async _next() {
    if (this.inningsOver()) {
      this.finished = [this.state, ...this.finished].slice(0, 3);
      this.state = emptyInnings(this.state.innings + 1);
      this.crease = [0, 1];
      this.nextIn = 2;
    }
    const ball = generateBall({ ...this.state, crease: this.crease }, this.rng);
    const row = await this.store.insert(this.matchId, this.seq + 1, ball);
    this.seq = row.seq;
    this.state = applyBall(this.state, row);
    if (row.is_wicket) this.replaceBatter(row.batter);
    const score = {
      ...format(this.state),
      inningsOver: this.inningsOver(),
      match: buildMatchInfo([this.state, ...this.finished], this.maxLegal / 6),
    };
    if (this.onBall) this.onBall(row, score);
    return { row, score };
  }

  start() {
    const tick = async () => {
      const t0 = Date.now();
      try { await this.next(); } catch (e) {
        console.error('simulator error:', e.message);
        // Another instance inserted balls (e.g. during a deploy overlap): resync from the DB and carry on.
        if (e.code === '23505') { try { await this.init(); } catch (_) { /* retry next tick */ } }
      }
      // fixed rate: the time spent inserting is subtracted, so the gap between balls stays at intervalMs
      this.timer = setTimeout(tick, Math.max(0, this.intervalMs - (Date.now() - t0)));
    };
    this.timer = setTimeout(tick, this.intervalMs);
  }

  stop() { clearTimeout(this.timer); }
}

module.exports = { Simulator };
