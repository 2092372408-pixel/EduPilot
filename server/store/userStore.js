/**
 * store/userStore.js — 轻量级账号存储（面向本地/云端小批量测试，零第三方依赖）
 * ----------------------------------------------------------------------------
 * 使用 Node 内置 crypto.scryptSync 加盐哈希密码，复用 data/app.db SQLite。
 * 角色：
 *   - learner：普通测试用户，仅访问自己的学习会话/进度/图谱/报告
 *   - admin：管理员，可访问运行后台、查看告警/日志、配置模型与停用测试账号
 */

const crypto = require('crypto');
const sessionStore = require('./sessionStore');

let initialized = false;

function db() {
  const database = sessionStore.init();
  if (!initialized) {
    database.exec(`
      CREATE TABLE IF NOT EXISTS model_keys (
        uid TEXT PRIMARY KEY REFERENCES users(uid) ON DELETE CASCADE,
        provider TEXT NOT NULL,
        envelope TEXT NOT NULL,
        version INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS users (
        uid            TEXT PRIMARY KEY,
        username       TEXT NOT NULL UNIQUE COLLATE NOCASE,
        email          TEXT COLLATE NOCASE,
        email_verified INTEGER NOT NULL DEFAULT 0,
        display_name   TEXT NOT NULL,
        password_hash  TEXT NOT NULL,
        role           TEXT NOT NULL DEFAULT 'learner',
        disabled       INTEGER NOT NULL DEFAULT 0,
        created_at     INTEGER NOT NULL,
        last_login_at  INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_users_role ON users(role, created_at);
    `);

    const cols = new Set(database.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
    if (!cols.has('email')) {
      database.exec('ALTER TABLE users ADD COLUMN email TEXT');
    }
    if (!cols.has('email_verified')) {
      database.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0');
    }
    if (!cols.has('token_version')) {
      database.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1');
    }
    if (!cols.has('failed_login_attempts')) {
      database.exec('ALTER TABLE users ADD COLUMN failed_login_attempts INTEGER NOT NULL DEFAULT 0');
    }
    if (!cols.has('locked_until')) {
      database.exec('ALTER TABLE users ADD COLUMN locked_until INTEGER');
    }
    if (!cols.has('password_updated_at')) {
      database.exec('ALTER TABLE users ADD COLUMN password_updated_at INTEGER');
    }

    database.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email
        ON users(email COLLATE NOCASE)
        WHERE email IS NOT NULL AND email != '';
      CREATE TABLE IF NOT EXISTS email_verification_codes (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        email       TEXT NOT NULL COLLATE NOCASE,
        purpose     TEXT NOT NULL DEFAULT 'register',
        code_hash   TEXT NOT NULL,
        ip          TEXT,
        attempts    INTEGER NOT NULL DEFAULT 0,
        used_at     INTEGER,
        created_at  INTEGER NOT NULL,
        expires_at  INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_email_codes_lookup
        ON email_verification_codes(email, purpose, created_at DESC);
      CREATE TABLE IF NOT EXISTS user_sessions (
        sid          TEXT PRIMARY KEY,
        uid          TEXT NOT NULL,
        device_id    TEXT,
        device_name  TEXT NOT NULL DEFAULT 'Web Browser',
        user_agent   TEXT,
        ip_masked    TEXT,
        created_at   INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL,
        expires_at   INTEGER NOT NULL,
        revoked_at   INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_user_sessions_uid
        ON user_sessions(uid, revoked_at, last_seen_at DESC);
      CREATE TABLE IF NOT EXISTS security_audit_logs (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        uid        TEXT NOT NULL,
        action     TEXT NOT NULL,
        detail     TEXT,
        ip_masked  TEXT,
        device_id  TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_security_audit_uid
        ON security_audit_logs(uid, id DESC);
      CREATE TABLE IF NOT EXISTS external_identities (
        provider TEXT NOT NULL,
        issuer TEXT NOT NULL,
        subject TEXT NOT NULL,
        uid TEXT NOT NULL REFERENCES users(uid),
        PRIMARY KEY (provider, issuer, subject)
      );
    `);
    initialized = true;
  }
  return database;
}

// Only call with claims verified by the server's OIDC client. Email is never an account key.
function loginExternalIdentity({ provider, issuer, subject, displayName }) {
  if (!['google', 'microsoft'].includes(provider) || !issuer || !subject) {
    throw new Error('Invalid external identity');
  }
  const database = db();
  return database.transaction(() => {
    const identity = database.prepare('SELECT uid FROM external_identities WHERE provider = ? AND issuer = ? AND subject = ?')
      .get(provider, issuer, subject);
    const now = Date.now();
    let uid = identity?.uid;
    if (!uid) {
      uid = 'u-' + crypto.randomBytes(10).toString('hex');
      const nick = String(displayName || provider).replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 20) || provider;
      database.prepare(`INSERT INTO users (uid, username, display_name, password_hash, role, created_at, last_login_at)
        VALUES (?, ?, ?, '', 'learner', ?, ?)`).run(uid, `${provider}_${uid.slice(2)}`, nick, now, now);
      database.prepare('INSERT INTO external_identities (provider, issuer, subject, uid) VALUES (?, ?, ?, ?)')
        .run(provider, issuer, subject, uid);
    }
    const row = database.prepare('SELECT * FROM users WHERE uid = ?').get(uid);
    if (!row || row.disabled) return { ok: false, error: '账号已停用，请联系管理员' };
    database.prepare('UPDATE users SET last_login_at = ? WHERE uid = ?').run(now, uid);
    return { ok: true, user: publicUser({ ...row, last_login_at: now }) };
  })();
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(password, stored) {
  const parts = String(stored || '').split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  try {
    const derived = crypto.scryptSync(String(password), parts[1], 64);
    const expected = Buffer.from(parts[2], 'hex');
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch (_) {
    return false;
  }
}

function publicUser(row) {
  if (!row) return null;
  return {
    uid: row.uid,
    username: row.username,
    email: row.email || null,
    emailVerified: !!row.email_verified,
    displayName: row.display_name,
    role: row.role,
    disabled: !!row.disabled,
    tokenVersion: Number(row.token_version || 1),
    passwordUpdatedAt: row.password_updated_at || null,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at || null,
  };
}

function normalizeEmail(raw) {
  return String(raw || '').trim().toLowerCase();
}

function validateEmail(raw) {
  const email = normalizeEmail(raw);
  if (!email || email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { ok: false, error: '请输入有效的电子邮箱地址' };
  }
  return { ok: true, email };
}

function isEmailTaken(email) {
  const clean = normalizeEmail(email);
  if (!clean) return false;
  const row = db().prepare('SELECT uid FROM users WHERE email = ? COLLATE NOCASE').get(clean);
  return !!row;
}

function hashEmailCode(email, purpose, code) {
  return crypto.createHash('sha256')
    .update(`edupilot-email-code:${normalizeEmail(email)}:${String(purpose || 'register')}:${String(code || '')}`)
    .digest('hex');
}

function createEmailCode({ email, purpose = 'register', ip = '', ttlMs = 10 * 60 * 1000, cooldownMs = 60 * 1000 } = {}) {
  const eCheck = validateEmail(email);
  if (!eCheck.ok) return eCheck;
  const database = db();
  const now = Date.now();
  const safePurpose = String(purpose || 'register').slice(0, 32);

  const recent = database.prepare(
    'SELECT created_at FROM email_verification_codes WHERE email = ? COLLATE NOCASE AND purpose = ? AND (used_at IS NULL OR used_at > 0) ORDER BY id DESC LIMIT 1'
  ).get(eCheck.email, safePurpose);
  if (recent && now - Number(recent.created_at) < cooldownMs) {
    const retryAfterSec = Math.max(1, Math.ceil((cooldownMs - (now - Number(recent.created_at))) / 1000));
    return { ok: false, error: `发送过于频繁，请 ${retryAfterSec} 秒后再试`, retryAfterSec };
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const codeHash = hashEmailCode(eCheck.email, safePurpose, code);
  const expiresAt = now + ttlMs;
  const info = database.prepare(
    'INSERT INTO email_verification_codes (email, purpose, code_hash, ip, attempts, used_at, created_at, expires_at) VALUES (?, ?, ?, ?, 0, NULL, ?, ?)'
  ).run(eCheck.email, safePurpose, codeHash, String(ip || '').slice(0, 64), now, expiresAt);

  // 顺手清理 24 小时前的历史验证码记录，保持库轻量
  database.prepare('DELETE FROM email_verification_codes WHERE created_at < ?').run(now - 24 * 60 * 60 * 1000);

  return {
    ok: true,
    id: Number(info.lastInsertRowid),
    email: eCheck.email,
    code,
    ttlMinutes: Math.max(1, Math.round(ttlMs / 60000)),
    cooldownSec: Math.max(1, Math.round(cooldownMs / 1000)),
  };
}

function invalidateEmailCode(id) {
  if (!id) return;
  db().prepare('DELETE FROM email_verification_codes WHERE id = ?').run(Number(id));
}

function verifyAndConsumeEmailCode({ email, code, purpose = 'register', maxAttempts = 5 } = {}) {
  const eCheck = validateEmail(email);
  if (!eCheck.ok) return eCheck;
  const cleanCode = String(code || '').trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    return { ok: false, error: '请输入 6 位数字邮箱验证码' };
  }
  const database = db();
  const safePurpose = String(purpose || 'register').slice(0, 32);
  const row = database.prepare(
    'SELECT * FROM email_verification_codes WHERE email = ? COLLATE NOCASE AND purpose = ? ORDER BY id DESC LIMIT 1'
  ).get(eCheck.email, safePurpose);
  if (!row) {
    return { ok: false, error: '请先获取邮箱验证码' };
  }
  if (row.used_at !== null) return { ok: false, error: '邮箱验证码已使用或失效，请重新获取' };
  const now = Date.now();
  if (now > Number(row.expires_at)) {
    return { ok: false, error: '邮箱验证码已过期，请重新获取' };
  }

  const actualHash = Buffer.from(hashEmailCode(eCheck.email, safePurpose, cleanCode), 'hex');
  const expectedHash = Buffer.from(String(row.code_hash || ''), 'hex');
  const matched = actualHash.length === expectedHash.length && crypto.timingSafeEqual(actualHash, expectedHash);

  if (!matched) {
    const nextAttempts = Number(row.attempts || 0) + 1;
    if (nextAttempts >= maxAttempts) {
      database.prepare('UPDATE email_verification_codes SET attempts = ?, used_at = -1 WHERE id = ?').run(nextAttempts, row.id);
      return { ok: false, error: '验证码连续错误次数过多，已失效，请重新获取' };
    }
    database.prepare('UPDATE email_verification_codes SET attempts = ? WHERE id = ?').run(nextAttempts, row.id);
    return { ok: false, error: '邮箱验证码不正确' };
  }

  database.prepare('UPDATE email_verification_codes SET used_at = ? WHERE id = ?').run(now, row.id);
  return { ok: true, email: eCheck.email };
}

function validateUsername(raw) {
  const username = String(raw || '').trim();
  if (!/^[a-zA-Z0-9_\u4e00-\u9fa5.-]{2,32}$/.test(username)) {
    return { ok: false, error: '用户名需为 2~32 位字母、数字、中文或下划线' };
  }
  return { ok: true, username };
}

function validatePassword(raw) {
  const password = String(raw || '');
  if (password.length < 8 || password.length > 100) {
    return { ok: false, error: '密码长度需为 8~100 个字符' };
  }
  const classes = [
    /[a-zA-Z]/.test(password),
    /[0-9]/.test(password),
    /[^a-zA-Z0-9\s]/.test(password),
  ].filter(Boolean).length;
  if (classes < 2) {
    return { ok: false, error: '密码需至少包含字母、数字或符号中的两种' };
  }
  return { ok: true, password };
}

function deriveUsernameFromEmail(database, email) {
  const local = String(email || '').split('@')[0] || 'user';
  let base = local.replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 24);
  if (base.length < 2) base = 'user';
  let candidate = base;
  for (let i = 0; i < 8; i += 1) {
    const exists = database.prepare('SELECT uid FROM users WHERE username = ? COLLATE NOCASE').get(candidate);
    if (!exists) return candidate;
    candidate = `${base.slice(0, 24)}_${crypto.randomBytes(2).toString('hex')}`;
  }
  return `user_${crypto.randomBytes(4).toString('hex')}`;
}

function registerUser({ username, email, emailVerified = false, emailCode, password, displayName, role = 'learner' } = {}) {
  const pCheck = validatePassword(password);
  if (!pCheck.ok) return pCheck;

  const database = db();
  let cleanEmail = null;
  if (email !== undefined && email !== null && String(email).trim() !== '') {
    const eCheck = validateEmail(email);
    if (!eCheck.ok) return eCheck;
    if (isEmailTaken(eCheck.email)) {
      return { ok: false, error: '该邮箱已注册，请直接登录' };
    }
    cleanEmail = eCheck.email;
  }

  const rawUsername = String(username || '').trim();
  let finalUsername = '';
  if (!rawUsername && cleanEmail) {
    finalUsername = deriveUsernameFromEmail(database, cleanEmail);
  } else {
    const uCheck = validateUsername(rawUsername);
    if (!uCheck.ok) return uCheck;
    const exists = database.prepare('SELECT uid FROM users WHERE username = ? COLLATE NOCASE').get(uCheck.username);
    if (exists) return { ok: false, error: '该用户名已存在，请直接登录或更换用户名' };
    finalUsername = uCheck.username;
  }

  if (emailCode !== undefined) {
    const verified = verifyAndConsumeEmailCode({ email: cleanEmail, code: emailCode, purpose: 'register' });
    if (!verified.ok) return verified;
    emailVerified = true;
  }
  const safeRole = role === 'admin' ? 'admin' : 'learner';
  const defaultNick = rawUsername ? finalUsername : (cleanEmail ? cleanEmail.split('@')[0] : finalUsername);
  const nick = String(displayName || defaultNick).trim().replace(/\s+/g, ' ').slice(0, 20) || defaultNick;
  const uid = 'u-' + crypto.randomBytes(6).toString('hex');
  const now = Date.now();
  database.prepare(
    'INSERT INTO users (uid, username, email, email_verified, display_name, password_hash, role, disabled, created_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)'
  ).run(uid, finalUsername, cleanEmail, emailVerified && cleanEmail ? 1 : 0, nick, hashPassword(pCheck.password), safeRole, now, now);
  return { ok: true, user: publicUser(database.prepare('SELECT * FROM users WHERE uid = ?').get(uid)) };
}

const LOGIN_MAX_FAILS = 5;
const LOGIN_LOCK_MS = 15 * 60 * 1000;
const DUMMY_SCRYPT_SALT = '00112233445566778899aabbccddeeff';

function maskIp(ip) {
  const s = String(ip || '').trim().replace(/^::ffff:/i, '');
  if (!s || s === 'unknown') return '';
  if (s.includes('.')) {
    const parts = s.split('.');
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.*.*`;
  }
  if (s.includes(':')) {
    const parts = s.split(':').filter(Boolean);
    return parts.slice(0, 3).join(':') + '::*';
  }
  return s.slice(0, 16);
}

function recordAuditLog({ uid, action, detail = '', ip = '', deviceId = '' } = {}) {
  if (!uid || !action) return;
  try {
    db().prepare(
      'INSERT INTO security_audit_logs (uid, action, detail, ip_masked, device_id, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      String(uid),
      String(action).slice(0, 64),
      String(detail || '').slice(0, 240),
      maskIp(ip),
      String(deviceId || '').slice(0, 80),
      Date.now()
    );
  } catch (_) {}
}

function listAuditLogs(uid, limit = 30) {
  if (!uid) return [];
  const rows = db().prepare(
    'SELECT id, action, detail, ip_masked, device_id, created_at FROM security_audit_logs WHERE uid = ? ORDER BY id DESC LIMIT ?'
  ).all(String(uid), Math.min(100, Math.max(1, Number(limit) || 30)));
  return rows.map((r) => ({
    id: r.id,
    action: r.action,
    detail: r.detail || '',
    ipMasked: r.ip_masked || '',
    deviceId: r.device_id || '',
    createdAt: Number(r.created_at),
  }));
}

function createUserSession({ uid, deviceId = '', deviceName = 'Web Browser', userAgent = '', ip = '', ttlMs = 7 * 24 * 60 * 60 * 1000 } = {}) {
  const sid = 'sid-' + crypto.randomBytes(12).toString('hex');
  const now = Date.now();
  const expiresAt = now + ttlMs;
  db().prepare(`
    INSERT INTO user_sessions (sid, uid, device_id, device_name, user_agent, ip_masked, created_at, last_seen_at, expires_at, revoked_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
  `).run(
    sid,
    String(uid),
    String(deviceId || '').slice(0, 80),
    String(deviceName || 'Web Browser').slice(0, 80),
    String(userAgent || '').slice(0, 180),
    maskIp(ip),
    now,
    now,
    expiresAt
  );
  return { sid, uid: String(uid), expiresAt };
}

function getUserSession(sid) {
  if (!sid) return null;
  const row = db().prepare('SELECT * FROM user_sessions WHERE sid = ?').get(String(sid));
  if (!row) return null;
  return {
    sid: row.sid,
    uid: row.uid,
    deviceId: row.device_id || '',
    deviceName: row.device_name || 'Web Browser',
    userAgent: row.user_agent || '',
    ipMasked: row.ip_masked || '',
    createdAt: Number(row.created_at),
    lastSeenAt: Number(row.last_seen_at),
    expiresAt: Number(row.expires_at),
    revokedAt: row.revoked_at ? Number(row.revoked_at) : null,
  };
}

function touchUserSession(sid) {
  if (!sid) return;
  const now = Date.now();
  db().prepare(
    'UPDATE user_sessions SET last_seen_at = ? WHERE sid = ? AND revoked_at IS NULL AND last_seen_at < ?'
  ).run(now, String(sid), now - 60 * 1000);
}

function listUserSessions(uid, currentSid = '') {
  if (!uid) return [];
  const now = Date.now();
  const rows = db().prepare(
    'SELECT * FROM user_sessions WHERE uid = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY last_seen_at DESC LIMIT 50'
  ).all(String(uid), now);
  return rows.map((r) => ({
    sessionId: r.sid,
    deviceId: r.device_id || '',
    deviceName: r.device_name || 'Web Browser',
    ipMasked: r.ip_masked || '',
    createdAt: Number(r.created_at),
    lastSeenAt: Number(r.last_seen_at),
    expiresAt: Number(r.expires_at),
    isCurrent: !!currentSid && r.sid === currentSid,
  }));
}

function revokeUserSession(uid, sid) {
  if (!uid || !sid) return { ok: false, error: '缺少会话标识' };
  const now = Date.now();
  const res = db().prepare(
    'UPDATE user_sessions SET revoked_at = ? WHERE uid = ? AND sid = ? AND revoked_at IS NULL'
  ).run(now, String(uid), String(sid));
  if (!res.changes) return { ok: false, error: '会话不存在或已失效' };
  require('../agent/personal-model').remove(uid, sid);
  recordAuditLog({ uid, action: 'session_revoked', detail: `sid=${String(sid).slice(0, 16)}` });
  return { ok: true, revoked: res.changes };
}

function revokeAllUserSessions(uid, { exceptSid = '' } = {}) {
  if (!uid) return { ok: false, revoked: 0 };
  const now = Date.now();
  const res = exceptSid
    ? db().prepare('UPDATE user_sessions SET revoked_at = ? WHERE uid = ? AND sid != ? AND revoked_at IS NULL').run(now, String(uid), String(exceptSid))
    : db().prepare('UPDATE user_sessions SET revoked_at = ? WHERE uid = ? AND revoked_at IS NULL').run(now, String(uid));
  if (res.changes > 0) {
    require('../agent/personal-model').remove(uid, null, exceptSid);
    recordAuditLog({ uid, action: 'sessions_revoked_bulk', detail: `count=${res.changes}` });
  }
  return { ok: true, revoked: res.changes };
}

function authenticateUser(identifier, password, meta = {}) {
  const u = String(identifier || '').trim();
  const p = String(password || '');
  if (!u || !p) return { ok: false, error: '请输入邮箱/用户名和密码' };
  const database = db();
  const row = database.prepare(
    'SELECT * FROM users WHERE username = ? COLLATE NOCASE OR (email IS NOT NULL AND email = ? COLLATE NOCASE)'
  ).get(u, u.toLowerCase());
  const now = Date.now();

  if (!row) {
    // Constant-time dummy scrypt to prevent username/email timing enumeration
    try { crypto.scryptSync(p, DUMMY_SCRYPT_SALT, 64); } catch (_) {}
    return { ok: false, error: '账号或密码错误' };
  }

  if (row.locked_until && now < Number(row.locked_until)) {
    const retryAfterSec = Math.max(1, Math.ceil((Number(row.locked_until) - now) / 1000));
    return {
      ok: false,
      locked: true,
      retryAfterSec,
      error: `登录连续失败次数过多，账号已临时锁定，请 ${Math.ceil(retryAfterSec / 60)} 分钟后再试`,
    };
  }

  if (!verifyPassword(p, row.password_hash)) {
    const nextFails = Number(row.failed_login_attempts || 0) + 1;
    if (nextFails >= LOGIN_MAX_FAILS) {
      const lockUntil = now + LOGIN_LOCK_MS;
      database.prepare('UPDATE users SET failed_login_attempts = 0, locked_until = ? WHERE uid = ?').run(lockUntil, row.uid);
      recordAuditLog({ uid: row.uid, action: 'login_locked', detail: '连续 5 次密码错误锁定 15 分钟', ip: meta.ip, deviceId: meta.deviceId });
      return {
        ok: false,
        locked: true,
        retryAfterSec: Math.ceil(LOGIN_LOCK_MS / 1000),
        error: '连续 5 次密码错误，账号已临时锁定 15 分钟',
      };
    }
    database.prepare('UPDATE users SET failed_login_attempts = ? WHERE uid = ?').run(nextFails, row.uid);
    recordAuditLog({ uid: row.uid, action: 'login_failed', detail: `attempt=${nextFails}`, ip: meta.ip, deviceId: meta.deviceId });
    return { ok: false, remainingAttempts: LOGIN_MAX_FAILS - nextFails, error: '账号或密码错误' };
  }

  if (row.disabled) {
    return { ok: false, error: '该账号已被管理员停用，请联系管理员' };
  }

  database.prepare('UPDATE users SET last_login_at = ?, failed_login_attempts = 0, locked_until = NULL WHERE uid = ?').run(now, row.uid);
  recordAuditLog({ uid: row.uid, action: 'login_success', detail: meta.deviceName || 'Web Browser', ip: meta.ip, deviceId: meta.deviceId });
  return { ok: true, user: publicUser({ ...row, last_login_at: now }) };
}

function getUserByEmail(email) {
  const clean = normalizeEmail(email);
  if (!clean) return null;
  const row = db().prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE').get(clean);
  return publicUser(row);
}

function changePassword(uid, { currentPassword, newPassword, currentSid = '', ip = '', deviceId = '' } = {}) {
  const database = db();
  const row = database.prepare('SELECT * FROM users WHERE uid = ?').get(String(uid || ''));
  if (!row) return { ok: false, error: '账号不存在' };
  if (!verifyPassword(currentPassword, row.password_hash)) {
    recordAuditLog({ uid: row.uid, action: 'password_change_denied', detail: '原密码不正确', ip, deviceId });
    return { ok: false, error: '当前密码不正确' };
  }
  const pCheck = validatePassword(newPassword);
  if (!pCheck.ok) return pCheck;
  if (verifyPassword(pCheck.password, row.password_hash)) {
    return { ok: false, error: '新密码不能与当前密码相同' };
  }
  const now = Date.now();
  const nextVer = Number(row.token_version || 1) + 1;
  database.prepare(
    'UPDATE users SET password_hash = ?, token_version = ?, password_updated_at = ? WHERE uid = ?'
  ).run(hashPassword(pCheck.password), nextVer, now, row.uid);
  const rev = revokeAllUserSessions(row.uid, { exceptSid: currentSid });
  recordAuditLog({ uid: row.uid, action: 'password_changed', detail: `revoked_other_sessions=${rev.revoked}`, ip, deviceId });
  return { ok: true, user: getUserByUid(row.uid), revokedOthers: rev.revoked };
}

function resetPasswordWithEmailCode({ email, code, newPassword, ip = '' } = {}) {
  const pCheck = validatePassword(newPassword);
  if (!pCheck.ok) return pCheck;
  const verified = verifyAndConsumeEmailCode({ email, code, purpose: 'reset_password' });
  if (!verified.ok) return verified;
  const database = db();
  const row = database.prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE').get(verified.email);
  if (!row) return { ok: false, error: '该邮箱尚未注册账号' };
  if (row.disabled) return { ok: false, error: '该账号已被管理员停用，请联系管理员' };
  const now = Date.now();
  const nextVer = Number(row.token_version || 1) + 1;
  database.prepare(
    'UPDATE users SET password_hash = ?, token_version = ?, failed_login_attempts = 0, locked_until = NULL, password_updated_at = ? WHERE uid = ?'
  ).run(hashPassword(pCheck.password), nextVer, now, row.uid);
  revokeAllUserSessions(row.uid);
  recordAuditLog({ uid: row.uid, action: 'password_reset', detail: 'via email verification code', ip });
  return { ok: true, user: getUserByUid(row.uid) };
}

function getUserByUid(uid) {
  if (!uid) return null;
  const row = db().prepare('SELECT * FROM users WHERE uid = ?').get(String(uid));
  return publicUser(row);
}

function listUsers(limit = 200) {
  const rows = db().prepare('SELECT * FROM users ORDER BY COALESCE(last_login_at, created_at) DESC LIMIT ?').all(Math.min(500, Math.max(1, Number(limit) || 200)));
  return rows.map(publicUser);
}

function setUserDisabled(uid, disabled) {
  const target = String(uid || '').trim();
  if (!target) return { ok: false, error: '缺少用户标识' };
  const res = db().prepare('UPDATE users SET disabled = ? WHERE uid = ?').run(disabled ? 1 : 0, target);
  if (res.changes && disabled) revokeAllUserSessions(target);
  if (!res.changes) return { ok: false, error: '用户不存在' };
  return { ok: true, user: getUserByUid(target) };
}

function countUsers() {
  const since = Date.now() - 24 * 60 * 60 * 1000;
  const row = db().prepare(`SELECT COUNT(*) AS total,
    SUM(CASE WHEN disabled = 0 THEN 1 ELSE 0 END) AS active,
    SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS new24h,
    SUM(CASE WHEN last_login_at >= ? THEN 1 ELSE 0 END) AS loggedIn24h FROM users`).get(since, since);
  const total = Number(row?.total) || 0;
  const active = Number(row?.active) || 0;
  return { total, active, disabled: total - active, new24h: Number(row?.new24h) || 0, loggedIn24h: Number(row?.loggedIn24h) || 0 };
}

function getModelKey(uid) {
  return db().prepare('SELECT provider, envelope, version FROM model_keys WHERE uid = ?').get(uid)
    || { provider: '', envelope: '', version: 0 };
}

function saveModelKey(uid, provider, envelope, version) {
  db().prepare(`INSERT INTO model_keys(uid, provider, envelope, version) VALUES (?, ?, ?, ?)
    ON CONFLICT(uid) DO UPDATE SET provider=excluded.provider, envelope=excluded.envelope, version=excluded.version`)
    .run(uid, provider, envelope, version);
}

module.exports = {
  getModelKey, saveModelKey,
  normalizeEmail,
  validateEmail,
  validatePassword,
  isEmailTaken,
  createEmailCode,
  invalidateEmailCode,
  verifyAndConsumeEmailCode,
  registerUser,
  loginExternalIdentity,
  authenticateUser,
  getUserByUid,
  getUserByEmail,
  listUsers,
  setUserDisabled,
  countUsers,
  maskIp,
  recordAuditLog,
  listAuditLogs,
  createUserSession,
  getUserSession,
  touchUserSession,
  listUserSessions,
  revokeUserSession,
  revokeAllUserSessions,
  changePassword,
  resetPasswordWithEmailCode,
};
