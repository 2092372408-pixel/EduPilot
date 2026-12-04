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
        uid           TEXT PRIMARY KEY,
        username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
        display_name  TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role          TEXT NOT NULL DEFAULT 'learner',
        disabled      INTEGER NOT NULL DEFAULT 0,
        created_at    INTEGER NOT NULL,
        last_login_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_users_role ON users(role, created_at);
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
    displayName: row.display_name,
    role: row.role,
    disabled: !!row.disabled,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at || null,
  };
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

function registerUser({ username, password, displayName, role = 'learner' } = {}) {
  const uCheck = validateUsername(username);
  if (!uCheck.ok) return uCheck;
  const pCheck = validatePassword(password);
  if (!pCheck.ok) return pCheck;
  const safeRole = role === 'admin' ? 'admin' : 'learner';
  const nick = String(displayName || uCheck.username).trim().replace(/\s+/g, ' ').slice(0, 20) || uCheck.username;
  const database = db();
  const exists = database.prepare('SELECT uid FROM users WHERE username = ? COLLATE NOCASE').get(uCheck.username);
  if (exists) return { ok: false, error: '该用户名已存在，请直接登录或更换用户名' };
  const uid = 'u-' + crypto.randomBytes(6).toString('hex');
  const now = Date.now();
  database.prepare(
    'INSERT INTO users (uid, username, display_name, password_hash, role, disabled, created_at, last_login_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)'
  ).run(uid, uCheck.username, nick, hashPassword(pCheck.password), safeRole, now, now);
  return { ok: true, user: publicUser(database.prepare('SELECT * FROM users WHERE uid = ?').get(uid)) };
}

function authenticateUser(username, password) {
  const u = String(username || '').trim();
  const p = String(password || '');
  if (!u || !p) return { ok: false, error: '请输入用户名和密码' };
  const database = db();
  const row = database.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE').get(u);
  if (!row || !verifyPassword(p, row.password_hash)) {
    return { ok: false, error: '用户名或密码错误' };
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
  registerUser,
  authenticateUser,
  getUserByUid,
  listUsers,
  setUserDisabled,
  countUsers,
};
