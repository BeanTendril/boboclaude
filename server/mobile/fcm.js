// Notifications to a phone whose app is not running (Dec 27, 2026), through Google's Firebase Cloud Messaging. Off until
// <data folder>/fcm-key.json is there: the key of the person's own Firebase project. What a notification says (the chat's
// name and a short line) passes through Google (docs/SECURITY.md). The key and the phones' tokens are never logged.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const adb = require('../../src/adb');

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const b64 = (x) => Buffer.from(x).toString('base64url');

const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
// What a phone app needs to get notifications from this person's own Firebase project (Dec 29, 2026): the PC gives it, so the released
// app has them too. Out of google-services.json in the data folder, or out of the phone app the person built with it. Not secret: every
// app with Firebase carries these values. The service key stays here.
function appOf(dataDir) {
  const key = json(path.join(dataDir, 'fcm-key.json')); if (!key || !key.private_key || !key.project_id) return null;
  const g = json(path.join(dataDir, 'google-services.json')); let appId = ''; let apiKey = '';
  if (g && g.project_info && g.project_info.project_id === key.project_id) { const c = (g.client || []).find((x) => x.client_info?.android_client_info?.package_name === adb.PACKAGE); appId = c?.client_info.mobilesdk_app_id || ''; apiKey = c?.api_key?.[0]?.current_key || ''; }
  if (!appId || !apiKey) try { const t = adb.entry(path.join(dataDir, 'phone-app.apk'), 'resources.arsc').toString('latin1'); appId = /1:\d+:android:[0-9a-f]+/.exec(t)[0]; apiKey = /AIza[\w-]{35}/.exec(t)[0]; } catch { return null; }
  return { appId, apiKey, projectId: key.project_id, senderId: appId.split(':')[1] };
}

function createFcm({ dataDir, has = () => true, log = () => {}, fetch = globalThis.fetch, now = Date.now }) {
  const tokensFile = path.join(dataDir, 'fcm-tokens.json'); // { device id: the token Google gave that phone }
  const read = json;
  const tokens = () => read(tokensFile) || {};
  const save = (t) => fs.writeFileSync(tokensFile, JSON.stringify(t), { mode: 0o600 });
  let access = null; // { token, until, of }

  function register(device, token) {
    if (typeof token !== 'string' || !token || token.length > 4096) return false;
    const t = tokens(); if (t[device] !== token) save({ ...t, [device]: token });
    return true;
  }
  function forget(device) { const t = tokens(); if (device in t) { delete t[device]; save(t); } }

  async function signIn(key) {
    if (access && access.of === key.private_key_id && access.until > now()) return access.token;
    const at = Math.floor(now() / 1000);
    const head = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64(JSON.stringify({ iss: key.client_email, scope: SCOPE, aud: 'https://oauth2.googleapis.com/token', iat: at, exp: at + 3600 }));
    const jwt = head + '.' + crypto.sign('RSA-SHA256', Buffer.from(head), key.private_key).toString('base64url');
    const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }), signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('Google did not accept the Firebase key (' + r.status + ')');
    const j = await r.json();
    access = { token: j.access_token, until: now() + (Number(j.expires_in) - 60) * 1000, of: key.private_key_id };
    return access.token;
  }

  // -> how many phones it went to
  async function send({ title, body, key: chat }) {
    const key = read(path.join(dataDir, 'fcm-key.json'));
    const to = Object.entries(tokens()).filter(([device]) => has(device));
    if (!key || !key.private_key || !to.length) return 0;
    const bearer = await signIn(key); let sent = 0;
    for (const [device, token] of to) {
      const message = { token, notification: { title, body }, ...(chat ? { data: { chat } } : {}), android: { priority: 'HIGH', notification: { channel_id: 'chats', ...(chat ? { tag: chat } : {}) } } };
      try { // one phone's trouble must not take the others' notification with it
        const r = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(key.project_id)}/messages:send`, { method: 'POST', headers: { authorization: 'Bearer ' + bearer, 'content-type': 'application/json' }, body: JSON.stringify({ message }), signal: AbortSignal.timeout(15000) });
        if (r.ok) sent += 1;
        // UNREGISTERED: the app was removed from that phone. A bare 404 can also be a wrong project, and keeps the token.
        else if (r.status === 404 && (await r.text()).includes('UNREGISTERED')) forget(device);
        else log('notification not sent: ' + r.status);
      } catch (e) { log('notification not sent: ' + String((e && e.name) || 'error')); }
    }
    return sent;
  }
  return { register, forget, send, app: () => appOf(dataDir) };
}
module.exports = { createFcm, appOf };
