const { emptyInnings, applyBall, format } = require('../src/services/scoreboard');
const ball = (o) => ({ runs: 0, extras: 0, is_wicket: false, is_legal: true, ...o });

describe('scoreboard', () => {
  it('wides/no-balls add runs but are not legal balls', () => {
    let s = emptyInnings(1);
    s = applyBall(s, ball({ extras: 1, is_legal: false }));
    s = applyBall(s, ball({ runs: 4 }));
    expect(format(s)).toMatchObject({ runs: 5, legalBalls: 1, overs: '0.1', runRate: 30 });
  });
  it('six legal balls make one over; wickets counted', () => {
    let s = emptyInnings(1);
    for (let i = 0; i < 5; i++) s = applyBall(s, ball({ runs: 1 }));
    s = applyBall(s, ball({ is_wicket: true }));
    expect(format(s)).toMatchObject({ runs: 5, wickets: 1, overs: '1.0', runRate: 5 });
  });
});
