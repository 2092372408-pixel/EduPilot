/**
 * attachmentStore.js - chat attachment metadata and storage.
 *
 * Local mode stores files in data/attachments/ and SQLite metadata.
 * Cloud ephemeral mode (default when cloud auth is active) parses uploads in
 * temporary memory/OS tmp only and removes binary bytes immediately after use,
 * preserving only text conversations and account state on the server.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const auth = require('../auth');
const sessionStore = require('./sessionStore');
const { convertToMarkdown } = require('../kb/convert');

const ROOT = path.join(__dirname, '..', '..');
const ATTACHMENT_DIR = path.join(ROOT, 'data', 'attachments');
const MAX_MB = Number(process.env.CHAT_ATTACHMENT_MAX_MB) > 0 ? Number(process.env.CHAT_ATTACHMENT_MAX_MB) : 10;
const MAX_BYTES = MAX_MB * 1024 * 1024;
const EPHEMERAL_TTL_MS = 10 * 60 * 1000;
const EPHEMERAL_MAX_BYTES = 48 * 1024 * 1024;

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
const DOCUMENT_EXT = new Set(['.md', '.markdown', '.txt', '.json', '.docx', '.pdf', '.pptx']);
const MIME_BY_EXT = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.md': 'text/markdown', '.markdown': 'text/markdown', '.txt': 'text/plain', '.json': 'application/json',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.pdf': 'application/pdf',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

let initialized = false;
const ephemeralStore = new Map();

function isEphemeralMode() {
  if (process.env.CHAT_ATTACHMENTS_PERSIST === '1') return false;
  if (process.env.CHAT_ATTACHMENTS_EPHEMERAL === '1') return true;
  return auth.isCloudAuthEnabled(process.env.HOST || '127.0.0.1');
}

function pruneEphemeral(now = Date.now()) {
  let totalMem = 0;
  for (const [id, entry] of ephemeralStore.entries()) {
    if (!entry || entry.expires_at <= now) {
      ephemeralStore.delete(id);
    } else {
      totalMem += entry.memBytes || 0;
    }
  }
  if (totalMem > EPHEMERAL_MAX_BYTES) {
    for (const [id, entry] of ephemeralStore.entries()) {
      if (totalMem <= EPHEMERAL_MAX_BYTES) break;
      totalMem -= entry.memBytes || 0;
      ephemeralStore.delete(id);
    }
  }
}

function init() {
  const db = sessionStore.init();
  if (initialized) return db;
  fs.mkdirSync(ATTACHMENT_DIR, { recursive: true });
  db.exec(`
    CREATE TABLE IF NOT EXISTS attachments (
      id            TEXT PRIMARY KEY,
      session_id    TEXT NOT NULL,
      uid           TEXT NOT NULL,
      course_id     TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime          TEXT NOT NULL,
      kind          TEXT NOT NULL,
      size          INTEGER NOT NULL,
      sha256        TEXT NOT NULL,
      storage_path  TEXT NOT NULL,
      extracted_text TEXT,
      created_at    INTEGER NOT NULL,
      expires_at    INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_attachments_session ON attachments(session_id, created_at);
  `);
  initialized = true;
  return db;
}

function scopeOf(sessionId) {
  const value = String(sessionId || 'default');
  const at = value.lastIndexOf('@');
  return at > 0 ? { uid: value.slice(0, at), courseId: value.slice(at + 1).split('~')[0] } : { uid: value, courseId: 'python-intro' };
}

function safeName(name) {
  return path.basename(String(name || 'attachment')).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 120) || 'attachment';
}

function extOf(name) {
  return path.extname(String(name || '')).toLowerCase();
}

function metadata(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.original_name,
    mime: row.mime,
    kind: row.kind,
    size: row.size,
    extracted: !!row.extracted_text,
    createdAt: row.created_at,
    ...(row.ephemeral ? { ephemeral: true } : {}),
  };
}

async function create({ sessionId, filename, mime, data }, { assertCurrent } = {}) {
  const name = safeName(filename);
  const ext = extOf(name);
  const kind = IMAGE_EXT.has(ext) ? 'image' : DOCUMENT_EXT.has(ext) ? 'document' : null;
  if (!kind) throw new Error('不支持的附件格式（支持图片、md/txt/json/docx/pdf/pptx）');
  if (!data || !data.length) throw new Error('附件内容为空');
  if (data.length > MAX_BYTES) throw new Error(`附件过大：超过 ${MAX_MB}MB 上限`);

  const scope = scopeOf(sessionId);
  const registry = require('../kb/course-registry');
  const generation = sessionStore.scopeVersion(sessionId).generation;
  const assertWritable = () => {
    if (!require('../data/course').getBuiltin(scope.courseId) && !registry.getDynamicCourse(scope.courseId)) {
      throw Object.assign(new Error('课程已删除或不存在，不能再上传附件。'), { code: 'course_deleted', status: 410 });
    }
    if (sessionStore.scopeVersion(sessionId).generation !== generation) {
      throw Object.assign(new Error('学习记录已重置，请重新上传附件。'), { code: 'stale_generation', status: 409 });
    }
    assertCurrent?.();
  };
  assertWritable();

  const id = `att-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
  // MIME 以扩展名白名单为准，避免客户端伪造类型后把任意 data URL 交给模型。
  const normalizedMime = MIME_BY_EXT[ext] || String(mime || '').split(';')[0].trim() || 'application/octet-stream';
  const now = Date.now();

  if (isEphemeralMode()) {
    let extractedText = null;
    let imageBuffer = null;
    if (kind === 'document') {
      const tmpPath = path.join(os.tmpdir(), `edupilot-att-${id}${ext}`);
      try {
        fs.writeFileSync(tmpPath, data, { flag: 'wx' });
        const converted = await convertToMarkdown(tmpPath, { fallbackTitle: name.replace(/\.[^.]+$/, '') });
        extractedText = String(converted.markdown || '').slice(0, 60000);
        if (!extractedText.trim()) throw new Error('附件未提取出可用文字');
      } finally {
        try { fs.rmSync(tmpPath, { force: true }); } catch (_) {}
      }
    } else {
      imageBuffer = Buffer.from(data);
    }
    assertWritable();
    const memBytes = (imageBuffer ? imageBuffer.length : 0) + (extractedText ? Buffer.byteLength(extractedText, 'utf8') : 0);
    const entry = {
      id,
      session_id: String(sessionId || 'default'),
      uid: scope.uid,
      course_id: scope.courseId,
      original_name: name,
      mime: normalizedMime,
      kind,
      size: data.length,
      buffer: imageBuffer,
      extracted_text: extractedText,
      created_at: now,
      expires_at: now + EPHEMERAL_TTL_MS,
      ephemeral: true,
      memBytes,
    };
    ephemeralStore.set(id, entry);
    pruneEphemeral(now);
    return {
      ...metadata(entry),
      extractedText: extractedText ? extractedText.slice(0, 16000) : null,
    };
  }

  const db = init();
  const storagePath = path.join(ATTACHMENT_DIR, `${id}${ext}`);
  const hash = crypto.createHash('sha256').update(data).digest('hex');
  let extractedText = null;
  let registered = false;
  try {
    assertWritable();
    fs.writeFileSync(storagePath, data, { flag: 'wx' });
    // Register the file before asynchronous parsing so a concurrent course
    // deletion can discover it. The attachment ID is returned only on success.
    db.prepare(`INSERT INTO attachments
      (id,session_id,uid,course_id,original_name,mime,kind,size,sha256,storage_path,extracted_text,created_at,expires_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, String(sessionId || 'default'), scope.uid, scope.courseId, name, normalizedMime, kind, data.length, hash, storagePath, null, now, null);
    registered = true;
    if (kind === 'document') {
      const converted = await convertToMarkdown(storagePath, { fallbackTitle: name.replace(/\.[^.]+$/, '') });
      extractedText = String(converted.markdown || '').slice(0, 120000);
      if (!extractedText.trim()) throw new Error('附件未提取出可用文字');
    }
    assertWritable();
    const updated = db.prepare('UPDATE attachments SET extracted_text=? WHERE id=? AND session_id=?')
      .run(extractedText, id, String(sessionId || 'default'));
    if (!updated.changes) throw Object.assign(new Error('附件所属对话已删除，请重新打开课程。'), { code: 'scope_deleted', status: 410 });
    return { ...metadata({ id, original_name: name, mime: normalizedMime, kind, size: data.length, extracted_text: extractedText, created_at: now }), extractedText: extractedText ? extractedText.slice(0, 16000) : null };
  } catch (e) {
    try {
      fs.rmSync(storagePath, { force: true });
      if (registered) db.prepare('DELETE FROM attachments WHERE id=?').run(id);
    } catch (_) { /* Retain registered metadata so strict course cleanup can retry. */ }
    throw e;
  }
}

function getForSession(sessionId, ids = []) {
  pruneEphemeral();
  const sid = String(sessionId || 'default');
  const list = [...new Set((Array.isArray(ids) ? ids : []).map((id) => String(id || '')).filter(Boolean))];
  if (!list.length) return [];

  const byId = new Map();
  const remaining = [];
  for (const id of list) {
    const eph = ephemeralStore.get(id);
    if (eph && eph.session_id === sid) {
      byId.set(id, eph);
    } else {
      remaining.push(id);
    }
  }

  if (remaining.length && (initialized || !isEphemeralMode())) {
    const db = init();
    const marks = remaining.map(() => '?').join(',');
    const rows = db.prepare(`SELECT * FROM attachments WHERE session_id=? AND id IN (${marks})`).all(sid, ...remaining);
    for (const row of rows) byId.set(row.id, row);
  }

  return list.map((id) => byId.get(id)).filter(Boolean);
}

function toContentPart(row) {
  if (!row || row.kind !== 'image') return null;
  if (Buffer.isBuffer(row.buffer)) {
    return { type: 'image_url', image_url: { url: `data:${row.mime};base64,${row.buffer.toString('base64')}` } };
  }
  if (!row.storage_path || !fs.existsSync(row.storage_path)) return null;
  const data = fs.readFileSync(row.storage_path).toString('base64');
  return { type: 'image_url', image_url: { url: `data:${row.mime};base64,${data}` } };
}

function releaseEphemeralImages(sessionId, ids = []) {
  const sid = String(sessionId || 'default');
  for (const id of Array.isArray(ids) ? ids : []) {
    const entry = ephemeralStore.get(String(id || ''));
    if (entry && entry.session_id === sid && entry.kind === 'image') {
      ephemeralStore.delete(entry.id);
    }
  }
}

function clearSession(sessionId, { strict = false } = {}) {
  const sid = String(sessionId || 'default');
  let cleared = 0;
  for (const [id, entry] of ephemeralStore.entries()) {
    if (entry && entry.session_id === sid) {
      ephemeralStore.delete(id);
      cleared += 1;
    }
  }
  if (!initialized && isEphemeralMode()) return cleared;
  const db = init();
  const rows = db.prepare('SELECT storage_path FROM attachments WHERE session_id=?').all(sid);
  for (const row of rows) {
    try { fs.rmSync(row.storage_path, { force: true }); }
    catch (error) { if (strict) throw error; }
  }
  // In strict cleanup, retain metadata until every file is gone. A retry can
  // safely remove already missing files and still discover the failed ones.
  return cleared + db.prepare('DELETE FROM attachments WHERE session_id=?').run(sid).changes;
}

module.exports = {
  init,
  create,
  getForSession,
  metadata,
  toContentPart,
  releaseEphemeralImages,
  clearSession,
  isEphemeralMode,
  ATTACHMENT_DIR,
  MAX_BYTES,
  MAX_MB,
};
