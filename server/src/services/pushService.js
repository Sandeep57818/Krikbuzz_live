const webpush = require('web-push');
const { teamsFor } = require('./ballGenerator');

let configured = false;
function isConfigured() {
  if (configured) return true;
  const pub = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const priv = (process.env.VAPID_PRIVATE_KEY || '').trim();
  if (!pub || !priv) return false;
  try {
    webpush.setVapidDetails((process.env.VAPID_SUBJECT || 'mailto:admin@krikbuzz.test').trim(), pub, priv);
    configured = true;
  } catch (e) {
    // A bad value must never crash a request: log the exact reason and report "not configured".
    console.error('Push disabled, invalid VAPID settings:', e.message);
    return false;
  }
  return true;
}

// Only real browser push services are accepted, so a malicious "subscription" cannot make the server call arbitrary URLs (SSRF).
const ALLOWED_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/, /(^|\.)push\.apple\.com$/];
function isAllowedEndpoint(endpoint) {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && endpoint.length <= 2048 && ALLOWED_HOSTS.some((re) => re.test(u.hostname));
  } catch (e) { return false; }
}

// Built only from this ball and the score, so a notification can never contain an invented fact.
function wicketPayload(row, score) {
  const bat = teamsFor(row.innings).bat;
  const how = row.wicket_type === 'run out' ? 'run out' : `${row.wicket_type}, b ${row.bowler}`;
  return { title: 'WICKET!', body: `${row.batter} out (${how}). ${bat} ${score.runs}/${score.wickets} after ${score.overs} overs.`, url: '/', tag: 'wicket' };
}

async function sendAll(matchId, payload, { store = require('./pushStore'), sender = webpush } = {}) {
  const subs = await store.listByMatch(matchId);
  const body = JSON.stringify(payload);
  let sent = 0, removed = 0;
  for (let i = 0; i < subs.length; i += 50) {
    await Promise.all(subs.slice(i, i + 50).map(async (s) => {
      try {
        await sender.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: 60 });
        sent++;
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) { await store.remove(s.endpoint); removed++; } // subscription expired
        else console.error('push failed:', e.statusCode || e.message);
      }
    }));
  }
  return { sent, removed };
}

async function notifyWicket(row, score, deps) {
  if (!deps && !isConfigured()) return { sent: 0, removed: 0 };
  return sendAll(row.match_id, wicketPayload(row, score), deps);
}

module.exports = { isConfigured, isAllowedEndpoint, wicketPayload, sendAll, notifyWicket };
