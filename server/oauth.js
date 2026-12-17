// Server-side OIDC: provider tokens never leave the server. Pending app handoffs
// live only in memory; restarting the service safely requires a fresh login.
const crypto = require('node:crypto');
const userStore = require('./store/userStore');

const TTL = 5 * 60 * 1000;
const flows = new Map();
const configurations = new Map();
const providers = {
  google: { label: 'Google', issuer: 'https://accounts.google.com', prefix: 'GOOGLE' },
  microsoft: { label: 'Microsoft', prefix: 'MICROSOFT' },
};
const random = () => crypto.randomBytes(32).toString('base64url');
const hash = value => crypto.createHash('sha256').update(String(value || '')).digest('hex');
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const socialOnly = () => process.env.EDUOWL_SOCIAL_ONLY === '1';

function publicOrigin() {
  try {
    const url = new URL(process.env.EDUOWL_PUBLIC_URL);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) ||
        url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return url.origin;
  } catch (_) { return null; }
}

function settings(provider) {
  if (typeof provider !== 'string') return null;
  const info = Object.hasOwn(providers, provider) && providers[provider];
  if (!info) return null;
  const origin = publicOrigin();
  const clientId = process.env[`${info.prefix}_CLIENT_ID`]?.trim();
  const secret = process.env[`${info.prefix}_CLIENT_SECRET`]?.trim();
  let issuer = info.issuer;
  if (provider === 'microsoft') {
    const tenant = process.env.MICROSOFT_TENANT_ID || 'common';
    if (!/^(common|organizations|consumers|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(tenant)) return null;
    issuer = `https://login.microsoftonline.com/${tenant}/v2.0`;
  }
  return origin && clientId && secret ? { origin, issuer, clientId, secret } : null;
}

function status() {
  return Object.entries(providers).map(([id, { label }]) => ({ id, label, enabled: !!settings(id) }));
}

async function configuration(provider) {
  const cfg = settings(provider);
  if (!cfg) throw fail('此登录方式尚未配置，请联系管理员', 503);
  const oidc = await import('openid-client');
  const key = JSON.stringify([provider, cfg]);
  if (!configurations.has(key)) {
    const pending = oidc.discovery(new URL(cfg.issuer), cfg.clientId, cfg.secret, undefined, { timeout: 10 }).then(config => {
      config.timeout = 10;
      oidc.enableNonRepudiationChecks(config);
      return { config, oidc, ...cfg };
    });
    configurations.set(key, pending);
    pending.catch(() => configurations.delete(key));
  }
  return configurations.get(key);
}

function purge() {
  for (const [id, flow] of flows) if (flow.expires <= Date.now()) flows.delete(id);
}

function start(provider, device = {}) {
  purge();
  const cfg = settings(provider);
  if (!cfg) throw fail('此登录方式尚未配置，请联系管理员', 503);
  if (flows.size >= 2000) throw fail('登录请求较多，请稍后重试', 429);
  const id = random();
  const claimSecret = random();
  const confirmationCode = String(crypto.randomInt(1000000)).padStart(6, '0');
  flows.set(id, {
    provider, claimHash: hash(claimSecret), nonce: random(), verifier: random(),
    webReturn: ['/', '/mobile/'].includes(device.webReturn) ? device.webReturn : null,
    confirmationHash: hash(confirmationCode), confirmationAttempts: 0,
    expires: Date.now() + TTL, phase: 'created',
    deviceId: String(device.deviceId || '').slice(0, 80), deviceName: String(device.deviceName || '').slice(0, 100),
  });
  return { ok: true, flow: id, claimSecret, confirmationCode, authorizationUrl: `${cfg.origin}/api/auth/oauth/authorize?flow=${id}`, expiresIn: TTL / 1000 };
}

function getFlow(id) {
  purge();
  const flow = flows.get(id);
  if (!flow) throw fail('登录请求已过期，请返回 App 重新登录', 410);
  return flow;
}

function cookieName(id) { return `edupilot_oidc_${id}`; }
function bindingCookie(id, value, cfg, maxAge = 300) {
  return `${cookieName(id)}=${value}; Path=/api/auth/oauth/callback/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${cfg.origin.startsWith('https:') ? '; Secure' : ''}`;
}

async function authorize(id) {
  const flow = getFlow(id);
  if (flow.phase !== 'created') throw fail('此登录链接已使用，请返回 App 重新登录');
  // Reserve before discovery awaits, preventing concurrent authorization attempts.
  flow.phase = 'opening';
  try {
    const cfg = await configuration(flow.provider);
    const binding = random();
    flow.bindingHash = hash(binding);
    const params = {
      redirect_uri: `${cfg.origin}/api/auth/oauth/callback/${flow.provider}`,
      scope: 'openid profile email', state: id, nonce: flow.nonce,
    };
    params.code_challenge = await cfg.oidc.calculatePKCECodeChallenge(flow.verifier);
    params.code_challenge_method = 'S256';
    const url = cfg.oidc.buildAuthorizationUrl(cfg.config, params);
    flow.phase = 'pending';
    return { url: url.href, cookie: bindingCookie(id, binding, cfg) };
  } catch (_) {
    if (flow.webReturn) {
      flows.delete(id);
      const reason = params.get('error') === 'access_denied' ? 'cancelled' : 'failed';
      return { webReturn: flow.webReturn + '?signin=' + reason, clearCookie: bindingCookie(id, '', cfg, 0) };
    }
    flow.phase = 'failed';
    throw fail('无法连接账号提供商，请稍后重试', 502);
  }
}

async function callback(provider, params, cookies) {
  const id = params.get('state');
  const flow = getFlow(id);
  if (flow.provider !== provider || flow.phase !== 'pending' || !validBinding(id, flow, cookies)) {
    throw fail('登录回调验证失败，请返回 App 重新登录');
  }
  flow.phase = 'exchanging';
  const cfg = settings(provider);
  try {
    const { oidc, config } = await configuration(provider);
    const url = new URL(`${cfg.origin}/api/auth/oauth/callback/${provider}`);
    url.search = params.toString();
    const tokens = await oidc.authorizationCodeGrant(config, url, {
      expectedState: id, expectedNonce: flow.nonce, idTokenExpected: true,
      pkceCodeVerifier: flow.verifier,
    });
    const claims = tokens.claims();
    if (!claims || typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 512 || typeof claims.iss !== 'string') throw new Error('Missing subject');
    if (provider === 'microsoft' && (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(claims.tid || '') ||
        claims.iss !== `https://login.microsoftonline.com/${claims.tid}/v2.0`)) throw new Error('Invalid tenant issuer');
    if (flow.expires <= Date.now()) throw new Error('Expired flow');
    const result = userStore.loginExternalIdentity({ provider, issuer: claims.iss, subject: claims.sub, displayName: claims.name || providers[provider].label });
    if (!result.ok) throw new Error('Account unavailable');
    // Web authorization sets the binding cookie on the initiating POST. Only that
    // browser can complete this flow. Native handoff still requires the device code.
    if (flow.webReturn) {
      flows.delete(id);
      return { user: result.user, deviceId: flow.deviceId, deviceName: flow.deviceName,
        webReturn: flow.webReturn, clearCookie: bindingCookie(id, '', cfg, 0) };
    }
    flow.uid = result.user.uid;
    flow.phase = 'confirming';
    delete flow.verifier;
    delete flow.nonce;
    return { id, provider };
  } catch (_) {
    if (flow.webReturn) {
      flows.delete(id);
      const reason = params.get('error') === 'access_denied' ? 'cancelled' : 'failed';
      return { webReturn: flow.webReturn + '?signin=' + reason, clearCookie: bindingCookie(id, '', cfg, 0) };
    }
    flow.phase = 'failed';
    throw fail('第三方登录失败或账号已停用，请返回 App 重试', 401);
  }
}

function validBinding(id, flow, cookies) {
  const binding = String(cookies || '').split(';').map(x => x.trim()).find(x => x.startsWith(`${cookieName(id)}=`))?.split('=')[1];
  return !!binding && hash(binding) === flow.bindingHash;
}

// Explicit device confirmation prevents silently granting an app session when a
// user opens somebody else's authorization link in an already signed-in browser.
function confirm(provider, params, cookies) {
  const id = params.get('state');
  const flow = getFlow(id);
  if (flow.provider !== provider || flow.phase !== 'confirming' || !validBinding(id, flow, cookies)) throw fail('登录确认失败');
  if (++flow.confirmationAttempts > 5 || hash(params.get('confirmationCode')) !== flow.confirmationHash) {
    if (flow.confirmationAttempts >= 5) flow.phase = 'failed';
    const error = fail('确认码不正确，请返回 App 检查后重试');
    if (flow.phase === 'confirming') error.retryConfirmation = { id, provider };
    throw error;
  }
  flow.phase = 'ready';
  delete flow.confirmationHash;
  return bindingCookie(id, '', settings(provider), 0);
}

function claim(id, secret) {
  const flow = getFlow(id);
  if (typeof secret !== 'string' || hash(secret) !== flow.claimHash) throw fail('登录凭据无效', 403);
  if (flow.phase === 'failed') { flows.delete(id); throw fail('第三方登录未完成，请重试', 401); }
  if (flow.phase !== 'ready') return { pending: true };
  flows.delete(id); // One-time handoff; never retain an app session token here.
  const user = userStore.getUserByUid(flow.uid);
  if (!user || user.disabled) throw fail('账号已停用，请联系管理员', 403);
  return { user, deviceId: flow.deviceId, deviceName: flow.deviceName };
}

function callbackPage(res, success, confirmation = null) {
  res.writeHead(success ? 200 : 400, {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    // no-referrer makes navigation POST Origin null in Chromium; origin keeps
    // same-origin form validation intact while never forwarding the callback code.
    'Referrer-Policy': 'origin', 'X-Content-Type-Options': 'nosniff',
  });
  // Confirmation values originate only from validated, random server flow IDs.
  const form = confirmation ? `<h1>确认登录设备 / Confirm device</h1>${success ? '' : '<p>确认码不正确，请重试。 / Incorrect code. Please try again.</p>'}<p>此操作会让发起请求的 Orikite App 登录您的账号。请输入该 App 显示的 6 位确认码；请勿使用他人发来的码。</p><p>Enter the 6-digit code shown in your Orikite app. Do not use a code sent by someone else.</p><form method="post" action="/api/auth/oauth/callback/${confirmation.provider}/confirm"><input type="hidden" name="state" value="${confirmation.id}"><label>App 确认码 / App code <input name="confirmationCode" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" required autofocus></label><button type="submit">确认登录 / Confirm sign-in</button></form>` : '';
  res.end(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Orikite 登录</title>${form || `<h1>${success ? '登录完成 / Signed in' : '登录未完成 / Sign-in incomplete'}</h1><p>${success ? '请返回发起登录的 Orikite App 或网页。此页面可以关闭。 / Return to Orikite. You may close this page.' : '验证失败或请求已过期，请返回 Orikite 重新登录。 / Verification failed or expired. Return to Orikite and try again.'}</p>`}</html>`);
}

module.exports = { status, socialOnly, start, authorize, callback, confirm, claim, callbackPage };
