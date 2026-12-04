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
    `);
    initialized = true;
  }
  return database;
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
    'SELECT * FROM email_verification_codes WHERE email = ? COLLATE NOCASE AND purpose = ? AND used_at IS NULL ORDER BY id DESC LIMIT 1'
  ).get(eCheck.email, safePurpose);
  if (!row) {
    return { ok: false, error: '请先获取邮箱验证码' };
  }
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
  if (password.length < 6 || password.length > 100) {
    return { ok: false, error: '密码长度需为 6~100 个字符' };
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

function registerUser({ username, email, emailVerified = false, password, displayName, role = 'learner' } = {}) {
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

function authenticateUser(identifier, password) {
  const u = String(identifier || '').trim();
  const p = String(password || '');
  if (!u || !p) return { ok: false, error: '请输入邮箱/用户名和密码' };
  const database = db();
  const row = database.prepare(
    'SELECT * FROM users WHERE username = ? COLLATE NOCASE OR (email IS NOT NULL AND email = ? COLLATE NOCASE)'
  ).get(u, u.toLowerCase());
  if (!row || !verifyPassword(p, row.password_hash)) {
    return { ok: false, error: '账号或密码错误' };
  }
  if (row.disabled) {
    return { ok: false, error: '该账号已被管理员停用，请联系管理员' };
  }
  const now = Date.now();
  database.prepare('UPDATE users SET last_login_at = ? WHERE uid = ?').run(now, row.uid);
  return { ok: true, user: publicUser({ ...row, last_login_at: now }) };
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
  if (!res.changes) return { ok: false, error: '用户不存在' };
  return { ok: true, user: getUserByUid(target) };
}

function countUsers() {
  const row = db().prepare('SELECT COUNT(*) AS total, SUM(CASE WHEN disabled = 0 THEN 1 ELSE 0 END) AS active FROM users').get();
  return { total: Number(row?.total) || 0, active: Number(row?.active) || 0 };
}

module.exports = {
  normalizeEmail,
  validateEmail,
  isEmailTaken,
  createEmailCode,
  invalidateEmailCode,
  verifyAndConsumeEmailCode,
  registerUser,
  authenticateUser,
  getUserByUid,
  listUsers,
  setUserDisabled,
  countUsers,
};
