/**
 * auth.js — 本地免登 + 云端小批量部署双模认证（零依赖）
 * ----------------------------------------------------------------------------
 * - 本地模式（HOST 为回环地址且未配置 EDUOWL_AUTH_TOKEN / EDUOWL_ADMIN_TOKEN / EDUOWL_CLOUD_AUTH）：
 *   免登录直接使用，保持桌面端零门槛体验。
 * - 云端部署模式（非回环监听、或设置了 EDUOWL_AUTH_TOKEN / EDUOWL_ADMIN_TOKEN / EDUOWL_CLOUD_AUTH=1）：
 *   支持账号密码登录/注册（HttpOnly HMAC 签名 Cookie）+ 管理员独立口令 + 兼容 Bearer / X-Auth-Token / Basic。
 *   普通测试用户严格隔离在自身 uid 作用域内，无法篡改他人会话或修改模型密钥。
 */

const crypto = require('crypto');

const COOKIE_NAME = 'edupilot_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
let ephemeralSecret = null;

function configuredToken() {
  const token = String(process.env.EDUOWL_AUTH_TOKEN || '').trim();
  return token || null;
}

function configuredAdminToken() {
  const admin = String(process.env.EDUOWL_ADMIN_TOKEN || '').trim();
  return admin || configuredToken();
}

function configuredInviteCode() {
  const code = String(process.env.EDUOWL_INVITE_CODE || '').trim();
  return code || null;
}

function isEmailVerificationRequired(host = process.env.HOST || '127.0.0.1') {
  if (process.env.EDUOWL_EMAIL_VERIFY === '0') return false;
  if (process.env.EDUOWL_EMAIL_VERIFY === '1') return true;
  return isCloudAuthEnabled(host);
}

function isLoopbackAddress(address) {
  const value = String(address || '');
  return value === '127.0.0.1'
    || value === '::1'
    || value === '::ffff:127.0.0.1'
    || value.startsWith('127.');
}

function isCloudAuthEnabled(host = process.env.HOST || '127.0.0.1') {
  if (process.env.EDUOWL_CLOUD_AUTH === '1') return true;
  if (configuredToken() || String(process.env.EDUOWL_ADMIN_TOKEN || '').trim()) return true;
  if (host === '0.0.0.0' || host === '::' || !isLoopbackAddress(host)) return true;
  return false;
}

function equalSecret(actual, expected) {
  if (!expected) return false;
  const a = Buffer.from(String(actual || ''));
  const b = Buffer.from(String(expected || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function sessionSecret(installId = '') {
  const explicit = String(process.env.EDUOWL_SESSION_SECRET || '').trim();
  if (explicit) return explicit;
  const basis = [installId, configuredAdminToken() || '', configuredToken() || ''].filter(Boolean).join('|');
  if (basis) return crypto.createHash('sha256').update('edupilot-session:' + basis).digest('hex');
  if (!ephemeralSecret) ephemeralSecret = crypto.randomBytes(32).toString('hex');
  return ephemeralSecret;
}

function signSession(user, installId = '', { sid = '', tokenVersion = null } = {}) {
  const payload = {
    uid: user.uid,
    username: user.username,
    displayName: user.displayName || user.username,
    role: user.role === 'admin' ? 'admin' : 'learner',
    ...(sid ? { sid: String(sid) } : {}),
    ...(tokenVersion != null ? { tv: Number(tokenVersion) } : (user.tokenVersion != null ? { tv: Number(user.tokenVersion) } : {})),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', sessionSecret(installId)).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function parseCookies(req) {
  const header = String(req?.headers?.cookie || '');
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) continue;
    try { out[k] = decodeURIComponent(v); } catch (_) { out[k] = v; }
  }
  return out;
}

function verifySessionToken(raw, installId = '') {
  if (!raw || typeof raw !== 'string' || !raw.includes('.')) return null;
  const [body, sig] = raw.split('.');
  if (!body || !sig) return null;
  const expected = crypto.createHmac('sha256', sessionSecret(installId)).update(body).digest('base64url');
  if (!equalSecret(sig, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload || !payload.uid || !Number.isFinite(payload.exp) || Date.now() > payload.exp) return null;
    if (payload.role !== 'admin') {
      const userStore = require('./store/userStore');
      const live = userStore.getUserByUid(payload.uid);
      if (!live || live.disabled) return null;
      if (payload.tv != null && Number(payload.tv) !== Number(live.tokenVersion || 1)) return null;
      if (payload.sid) {
        const sess = userStore.getUserSession(payload.sid);
        if (!sess || sess.uid !== live.uid || sess.revokedAt || Date.now() > sess.expiresAt) return null;
        userStore.touchUserSession(payload.sid);
      }
      return {
        uid: live.uid,
        username: live.username,
        displayName: live.displayName,
        role: live.role,
        sessionId: payload.sid || null,
      };
    }
    return {
      uid: payload.uid,
      username: payload.username,
      displayName: payload.displayName,
      role: 'admin',
      sessionId: payload.sid || null,
    };
  } catch (_) {
    return null;
  }
}

function verifySessionCookie(req, installId = '') {
  const cookies = parseCookies(req);
  return verifySessionToken(cookies[COOKIE_NAME], installId);
}

function isHttpsRequest(req) {
  return String(req?.headers?.['x-forwarded-proto'] || '').toLowerCase() === 'https'
    || !!req?.socket?.encrypted;
}

function sessionCookieHeader(req, token) {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  const secure = isHttpsRequest(req) ? '; Secure' : '';
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function clearSessionCookieHeader(req) {
  const secure = isHttpsRequest(req) ? '; Secure' : '';
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

function requestToken(req) {
  const headers = req && req.headers ? req.headers : {};
  const authorization = String(headers.authorization || '');
  if (/^Bearer\s+/i.test(authorization)) return authorization.replace(/^Bearer\s+/i, '').trim();
  if (/^Basic\s+/i.test(authorization)) {
    try {
      const decoded = Buffer.from(authorization.replace(/^Basic\s+/i, '').trim(), 'base64').toString('utf8');
      const split = decoded.indexOf(':');
      return split >= 0 ? decoded.slice(split + 1) : '';
    } catch (_) {
      return '';
    }
  }
  return String(headers['x-auth-token'] || '').trim();
}

function verifyAdminToken(token) {
  const expected = configuredAdminToken();
  return !!expected && equalSecret(token, expected);
}

function verifyInviteCode(code) {
  const expected = configuredInviteCode();
  if (!expected) return true;
  return equalSecret(code, expected);
}

// The public proxy overwrites this marker. Only the private loopback endpoint accepts admin access.
function isPublicRequest(req) {
  if (req?.headers?.['x-edupilot-public'] === '1') return true;
  return process.env.EDUPILOT_PRIVATE_ADMIN === '1'
    && !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req?.headers?.host || '');
}

function authenticate(req, { installId = '', host = process.env.HOST || '127.0.0.1' } = {}) {
  const cloud = isCloudAuthEnabled(host);
  const publicOnly = isPublicRequest(req);
  const sessionUser = verifySessionCookie(req, installId);
  if (sessionUser && (!publicOnly || (sessionUser.role === 'learner' && sessionUser.sessionId))) {
    return {
      ok: true,
      enabled: cloud,
      via: 'cookie',
      role: sessionUser.role,
      sessionId: sessionUser.sessionId || null,
      user: sessionUser,
    };
  }
  const tok = requestToken(req);
  if (!publicOnly && tok && (verifyAdminToken(tok) || (configuredToken() && equalSecret(tok, configuredToken())))) {
    const isAdmin = verifyAdminToken(tok);
    return {
      ok: true,
      enabled: cloud,
      via: 'token',
      role: isAdmin ? 'admin' : 'learner',
      user: { uid: isAdmin ? 'admin' : 'token-user', username: isAdmin ? 'admin' : 'beta', displayName: isAdmin ? '管理员' : '测试用户', role: isAdmin ? 'admin' : 'learner' },
    };
  }
  const bearerSession = tok ? verifySessionToken(tok, installId) : null;
  if (bearerSession && (!publicOnly || (bearerSession.role === 'learner' && bearerSession.sessionId))) {
    return {
      ok: true,
      enabled: cloud,
      via: 'bearer-session',
      role: bearerSession.role,
      sessionId: bearerSession.sessionId || null,
      user: bearerSession,
    };
  }
  if (!cloud && !publicOnly) {
    return { ok: true, enabled: false, via: 'local', role: 'admin', user: null };
  }
  return { ok: false, enabled: true, via: 'none', role: null, user: null };
}

function uidPrefixOf(sessionIdOrUid) {
  const s = String(sessionIdOrUid || '').trim();
  const at = s.indexOf('@');
  return (at >= 0 ? s.slice(0, at) : s).trim();
}

function isOwnedByLearner(authInfo, sessionIdOrUid) {
  if (!authInfo || authInfo.role !== 'learner' || !authInfo.user?.uid) return true;
  const targetUid = uidPrefixOf(sessionIdOrUid);
  return targetUid === authInfo.user.uid;
}

function challengeHeaders() {
  return { 'WWW-Authenticate': 'Bearer realm="EduPilot"' };
}

module.exports = {
  COOKIE_NAME,
  configuredToken,
  configuredAdminToken,
  configuredInviteCode,
  isEmailVerificationRequired,
  isLoopbackAddress,
  isCloudAuthEnabled,
  signSession,
  verifySessionToken,
  verifySessionCookie,
  sessionCookieHeader,
  clearSessionCookieHeader,
  verifyAdminToken,
  verifyInviteCode,
  isPublicRequest,
  authenticate,
  isOwnedByLearner,
  challengeHeaders,
};
