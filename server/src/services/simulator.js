const { generateBall } = require('./ballGenerator');
const { emptyInnings, applyBall, format } = require('./scoreboard');

const MAX_WICKETS = 10;

class Simulator {
  constructor({ store, onBall, matchId = 'demo', intervalMs = 3000, oversPerInnings = 5, rng = Math.random }) {
    Object.assign(this, { store, onBall, matchId, intervalMs, rng });
    this.maxLegal = oversPerInnings * 6;
    this.seq = 0;
    this.state = emptyInnings(1);
    this.chain = Promise.resolve();
    this.timer = null;
  }

  // Resume from the database so a restart continues the same match.
  async init() {
    const last = await this.store.getLast(this.matchId);
    if (last) {
      this.seq = last.seq;
      this.state = await this.store.getInningsAgg(this.matchId, last.innings);
    }
  }

  inningsOver() {
    return this.state.legalBalls >= this.maxLegal || this.state.wickets >= MAX_WICKETS;
  }

  // Serialised: timer ticks and admin /simulate calls never interleave, so seq stays gap-free.
  next() {
    const run = this.chain.then(() => this._next());
    this.chain = run.catch(() => {});
    return run;
  }

  async _next() {
    if (this.inningsOver()) this.state = emptyInnings(this.state.innings + 1);
    const ball = generateBall(this.state, this.rng);
    const row = await this.store.insert(this.matchId, this.seq + 1, ball);
    this.seq = row.seq;
    this.state = applyBall(this.state, row);
    const score = { ...format(this.state), inningsOver: this.inningsOver() };
    if (this.onBall) this.onBall(row, score);
    return { row, score };
  }

  start() {
    const tick = async () => {
      try { await this.next(); } catch (e) {
        console.error('simulator error:', e.message);
        // Another instance inserted balls (e.g. during a deploy overlap): resync from the DB and carry on.
        if (e.code === '23505') { try { await this.init(); } catch (_) { /* retry next tick */ } }
      }
      this.timer = setTimeout(tick, this.intervalMs);
    };
    this.timer = setTimeout(tick, this.intervalMs);
  }

  stop() { clearTimeout(this.timer); }
}

module.exports = { Simulator };
