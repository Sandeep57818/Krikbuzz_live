const { wicketPayload, sendAll, isAllowedEndpoint } = require('../src/services/pushService');

describe('wicket push', () => {
  it('payload uses only ball and score data', () => {
    const p = wicketPayload(
      { innings: 1, batter: 'Rohit', bowler: 'Starc', wicket_type: 'caught', match_id: 'demo' },
      { runs: 45, wickets: 3, overs: '4.2' }
    );
    expect(p.title).toBe('WICKET!');
    expect(p.body).toBe('Rohit out (caught, b Starc). India 45/3 after 4.2 overs.');
  });
  it('removes expired subscriptions (410) and counts sends', async () => {
    const removed = [];
    const store = {
      listByMatch: async () => [{ endpoint: 'ok', p256dh: 'a', auth: 'b' }, { endpoint: 'gone', p256dh: 'a', auth: 'b' }],
      remove: async (e) => removed.push(e),
    };
    const sender = { sendNotification: async (s) => { if (s.endpoint === 'gone') { const e = new Error('gone'); e.statusCode = 410; throw e; } } };
    expect(await sendAll('demo', { title: 't' }, { store, sender })).toEqual({ sent: 1, removed: 1 });
    expect(removed).toEqual(['gone']);
  });
  it('only accepts real push-service endpoints (SSRF guard)', () => {
    expect(isAllowedEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(isAllowedEndpoint('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBe(true);
    expect(isAllowedEndpoint('https://web.push.apple.com/abc')).toBe(true);
    expect(isAllowedEndpoint('https://wns2-par02p.notify.windows.com/w/?token=x')).toBe(true);
    expect(isAllowedEndpoint('http://fcm.googleapis.com/x')).toBe(false);
    expect(isAllowedEndpoint('https://evil.example.com/x')).toBe(false);
    expect(isAllowedEndpoint('https://169.254.169.254/latest')).toBe(false);
  });
});
