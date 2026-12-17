'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const sessionStore = require('./sessionStore');
const personalModel = require('../agent/personal-model');
const quota = 5 * 1024 * 1024;
const pool = 512 * 1024 * 1024;
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const changed = () => fail(409, '课件已变更，请返回课件库重新打开。');

// Check the account, purpose and paired envelopes without persisting plaintext.
// The server never expands a client-supplied compressed document.
function envelope(value, max, key, uid, id, purpose) {
  if (typeof value !== 'string' || value.length > 4 * Math.ceil(max / 3)) fail(400, '课件数据超出限制');
  const data = Buffer.from(value, 'base64');
  if (data.length < 29 || data.length > max || data.toString('base64') !== value) fail(400, '课件格式无效');
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(key, 'base64'), data.subarray(0, 12));
    decipher.setAAD(Buffer.from(JSON.stringify(['lesson-sync-v1', uid, id, purpose])));
    decipher.setAuthTag(data.subarray(-16));
    decipher.update(data.subarray(12, -16));
    decipher.final();
  } catch { fail(400, '课件校验失败，请重新登录后重试。'); }
  return data;
}

function handle(auth, body) {
  const { action, uid, sid, id, index, version } = body;
  if (!personalModel.eligible(auth) || uid !== auth.user.uid || sid !== auth.sessionId) fail(403, '请重新登录');
  const key = personalModel.localCourseKey(auth);
  if (!key) fail(403, '请重新登录');
  const fields = { open: [], complete: ['id', 'index', 'version'], forget: ['id'],
    publish: ['id', 'meta', 'pack'], fetch: ['id', 'version'], unpublish: ['id', 'version', 'forget'] };
  if (typeof action !== 'string' || !Object.hasOwn(fields, action)
      || Object.keys(body).some(k => !['uid', 'sid', 'action', ...fields[action]].includes(k))
      || (action !== 'open' && (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)))
      || ((version !== undefined || action === 'fetch' || action === 'unpublish') &&
          (typeof version !== 'string' || !/^[a-f0-9]{32}$/.test(version)))
      || (action === 'unpublish' && typeof body.forget !== 'boolean')
      || (action === 'complete' && (!Number.isInteger(index) || index < 0 || index >= 400))) fail(400, '课件进度无效');

  const db = sessionStore.getDb();
  db.exec(`CREATE TABLE IF NOT EXISTS lesson_progress (
    uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
    digest TEXT NOT NULL, completed TEXT NOT NULL, PRIMARY KEY(uid, digest)
  );
  CREATE TABLE IF NOT EXISTS lesson_packs (
    uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
    digest TEXT NOT NULL, version TEXT NOT NULL, meta BLOB NOT NULL, pack BLOB NOT NULL,
    created INTEGER NOT NULL, PRIMARY KEY(uid, digest)
  )`);
  if (action === 'open') {
    const rows = db.prepare('SELECT digest, completed FROM lesson_progress WHERE uid=?').all(uid);
    const courses = db.prepare(`SELECT digest AS id, version, meta, created, length(meta)+length(pack) AS bytes
      FROM lesson_packs WHERE uid=? ORDER BY created DESC`).all(uid).map(c => ({ ...c, meta:c.meta.toString('base64') }));
    return { ok: true, key, progress: Object.fromEntries(rows.map(row => [row.digest, JSON.parse(row.completed)])),
      courses, quota, used:courses.reduce((sum,c) => sum + c.bytes, 0) };
  }
  if (action === 'fetch') {
    const row = db.prepare(`SELECT pack, completed FROM lesson_packs JOIN lesson_progress USING(uid,digest)
      WHERE uid=? AND digest=? AND version=?`).get(uid,id,version);
    if (!row) changed();
    return { ok:true, pack:row.pack.toString('base64'), done:JSON.parse(row.completed) };
  }

  let meta, pack;
  if (action === 'publish') {
    meta = envelope(body.meta, 1024, key, uid, id, 'meta');
    pack = envelope(body.pack, 1450000, key, uid, id, 'body:' + body.meta.slice(0,16));
  }
  return db.transaction(() => {
    const current = db.prepare('SELECT version FROM lesson_packs WHERE uid=? AND digest=?').get(uid,id);
    if (version && version !== current?.version) changed();
    if (action === 'unpublish' || action === 'forget') {
      if (action === 'forget' && current) changed();
      if (action === 'unpublish') db.prepare('DELETE FROM lesson_packs WHERE uid=? AND digest=? AND version=?').run(uid,id,version);
      db.prepare("DELETE FROM lesson_progress WHERE uid=? AND digest=? AND (completed='[]' OR ?)")
        .run(uid,id,Number(action === 'forget' || body.forget));
      return { ok:true };
    }
    const row = db.prepare('SELECT completed FROM lesson_progress WHERE uid=? AND digest=?').get(uid, id);
    if (!row && db.prepare('SELECT COUNT(*) AS n FROM lesson_progress WHERE uid=?').get(uid).n >= 64) {
      fail(409, '已同步 64 门课件，请先清理旧进度。');
    }
    const done = JSON.parse(row?.completed || '[]');
    if (action === 'publish') {
      if (current) {
        if (db.prepare('SELECT 1 FROM lesson_packs WHERE uid=? AND digest=? AND meta=? AND pack=?').get(uid,id,meta,pack)) {
          return { ok:true, version:current.version, done };
        }
        fail(409, '同一份资料已同步，请返回课件库打开。');
      }
      const bytes = meta.length + pack.length;
      const usage = db.prepare(`SELECT sum(length(meta)+length(pack)) AS total,
        sum(CASE WHEN uid=? THEN length(meta)+length(pack) ELSE 0 END) AS personal FROM lesson_packs`).get(uid);
      if (usage.personal + bytes > quota) fail(409, '云课件空间不足，请先清理或仅存本机。');
      const disk = fs.statfsSync(db.name);
      if (usage.total + bytes > pool || disk.bavail * disk.bsize < 6 * 1024 ** 3 + bytes) {
        fail(507, '云课件空间暂不可用，请先保存在本机。');
      }
      const revision = crypto.randomBytes(16).toString('hex');
      if (!row) db.prepare("INSERT INTO lesson_progress (uid,digest,completed) VALUES (?,?,'[]')").run(uid,id);
      db.prepare('INSERT INTO lesson_packs (uid,digest,version,meta,pack,created) VALUES (?,?,?,?,?,?)')
        .run(uid,id,revision,meta,pack,Date.now());
      return { ok:true, version:revision, done };
    }
    if (!done.includes(index)) {
      done.push(index);
      done.sort((a, b) => a - b);
      db.prepare(`INSERT INTO lesson_progress (uid,digest,completed) VALUES (?,?,?)
        ON CONFLICT(uid,digest) DO UPDATE SET completed=excluded.completed`).run(uid, id, JSON.stringify(done));
    }
    return { ok: true, done };
  }).immediate();
}

module.exports = { handle };
