/**
 * server/sync/index.js — 双向增量云同步引擎与本地持久化状态桥接
 * ----------------------------------------------------------------------------
 * 核心能力：
 *   1) 单调 server_seq 游标 + 增量变更日志（sync_changelog）→ 按 since 增量拉取
 *   2) 乐观并发版本检查 + mutationId 幂等去重 → 支持断网重连安全重放
 *   3) 离线冲突自动语义合并（course_learning/profile/conversation/memory/preferences）
 *      与人工仲裁冲突队列（knowledge_note/knowledge_link 并发编辑/删改冲突）
 *   4) 实时状态桥接（Live State Bridge）→ 同步结果即时反映到 SQLite 与内存会话，
 *      常规学习写入也可通过 recordLiveMutation 暴露给其他在线设备增量拉取
 *   5) 完整加密校验备份导出与安全合并导入（edupilot-sync-backup/v1）
 */

'use strict';

const crypto = require('crypto');
const { cloud, recentMessages } = require('../cloud-storage');
const sessionStore = require('../store/sessionStore');
const profileStore = require('../store/profiles');
const memoryStore = require('../store/memoryStore');
const userStore = require('../store/userStore');
const plannerStore = require('../store/plannerStore');
const {
  ENTITY_TYPES,
  ENTITY_TYPE_SET,
  sanitizeSyncValue,
  computeChecksum,
  mergeEntity,
  resolveConflictStrategy,
} = require('./merge');

const MAX_ENTITY_BYTES = 512 * 1024;
const MAX_BATCH_MUTATIONS = 100;
const MAX_IMPORT_ENTITIES = 5000;
const MAX_USER_QUOTA_BYTES = 15 * 1024 * 1024;

let initialized = false;
const hydratedChecksums = new Map();

function db() {
  const database = sessionStore.init();
  if (!initialized) {
    database.exec(`
      CREATE TABLE IF NOT EXISTS sync_entities (
        uid               TEXT NOT NULL,
        entity_type       TEXT NOT NULL,
        entity_key        TEXT NOT NULL,
        version           INTEGER NOT NULL DEFAULT 1,
        server_seq        INTEGER NOT NULL,
        deleted           INTEGER NOT NULL DEFAULT 0,
        checksum          TEXT NOT NULL,
        payload_json      TEXT,
        updated_at        INTEGER NOT NULL,
        updated_by_device TEXT,
        PRIMARY KEY (uid, entity_type, entity_key)
      );
      CREATE INDEX IF NOT EXISTS idx_sync_entities_seq
        ON sync_entities(uid, server_seq);

      CREATE TABLE IF NOT EXISTS sync_cursors (
        uid        TEXT PRIMARY KEY,
        latest_seq INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sync_changelog (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        uid         TEXT NOT NULL,
        server_seq  INTEGER NOT NULL,
        entity_type TEXT NOT NULL,
        entity_key  TEXT NOT NULL,
        op          TEXT NOT NULL,
        version     INTEGER NOT NULL,
        device_id   TEXT,
        mutation_id TEXT,
        created_at  INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sync_changelog_uid_seq
        ON sync_changelog(uid, server_seq);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_sync_changelog_mutation
        ON sync_changelog(uid, mutation_id)
        WHERE mutation_id IS NOT NULL AND mutation_id != '';

      CREATE TABLE IF NOT EXISTS sync_conflicts (
        id               TEXT PRIMARY KEY,
        uid              TEXT NOT NULL,
        entity_type      TEXT NOT NULL,
        entity_key       TEXT NOT NULL,
        base_json        TEXT,
        local_json       TEXT,
        remote_json      TEXT,
        preview_json     TEXT,
        reason           TEXT,
        local_device_id  TEXT,
        remote_device_id TEXT,
        local_updated_at INTEGER NOT NULL,
        remote_updated_at INTEGER NOT NULL,
        remote_version   INTEGER NOT NULL,
        status           TEXT NOT NULL DEFAULT 'open',
        resolution       TEXT,
        created_at       INTEGER NOT NULL,
        resolved_at      INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_sync_conflicts_open
        ON sync_conflicts(uid, status, created_at DESC);

      CREATE TABLE IF NOT EXISTS sync_devices (
        uid            TEXT NOT NULL,
        device_id      TEXT NOT NULL,
        device_name    TEXT NOT NULL DEFAULT 'Web Browser',
        platform       TEXT NOT NULL DEFAULT 'web',
        last_cursor    INTEGER NOT NULL DEFAULT 0,
        last_synced_at INTEGER,
        created_at     INTEGER NOT NULL,
        PRIMARY KEY (uid, device_id)
      );
    `);
    initialized = true;
  }
  return database;
}

function cleanStr(v, max = 120) {
  return String(v || '').trim().slice(0, max);
}

function toMs(ts) {
  if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) return Math.floor(ts);
  if (typeof ts === 'string' && ts.trim()) {
    const p = Date.parse(ts);
    if (Number.isFinite(p) && p > 0) return p;
    const n = Number(ts);
    if (Number.isFinite(n) && n > 0) return Math.floor(n);
  }
  return Date.now();
}

function nextSeq(database, uid, now = Date.now()) {
  database.prepare(
    'INSERT OR IGNORE INTO sync_cursors (uid, latest_seq, updated_at) VALUES (?, 0, ?)'
  ).run(uid, now);
  database.prepare(
    'UPDATE sync_cursors SET latest_seq = latest_seq + 1, updated_at = ? WHERE uid = ?'
  ).run(now, uid);
  const row = database.prepare('SELECT latest_seq FROM sync_cursors WHERE uid = ?').get(uid);
  return Number(row?.latest_seq || 1);
}

function currentSeq(database, uid) {
  const row = database.prepare('SELECT latest_seq FROM sync_cursors WHERE uid = ?').get(uid);
  return Number(row?.latest_seq || 0);
}

function registerDevice(database, uid, { deviceId, deviceName, platform, cursor = null, synced = false } = {}) {
  const did = cleanStr(deviceId, 80);
  if (!did) return;
  const now = Date.now();
  const dname = cleanStr(deviceName || 'Web Browser', 80) || 'Web Browser';
  const plat = cleanStr(platform || 'web', 32) || 'web';
  const existing = database.prepare('SELECT * FROM sync_devices WHERE uid = ? AND device_id = ?').get(uid, did);
  if (!existing) {
    database.prepare(`
      INSERT INTO sync_devices (uid, device_id, device_name, platform, last_cursor, last_synced_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(uid, did, dname, plat, cursor != null ? Number(cursor) : 0, synced ? now : null, now);
  } else {
    database.prepare(`
      UPDATE sync_devices
      SET device_name = COALESCE(NULLIF(?, ''), device_name),
          platform = COALESCE(NULLIF(?, ''), platform),
          last_cursor = COALESCE(?, last_cursor),
          last_synced_at = COALESCE(?, last_synced_at)
      WHERE uid = ? AND device_id = ?
    `).run(dname, plat, cursor != null ? Number(cursor) : null, synced ? now : null, uid, did);
  }
}

function userUsageBytes(database, uid) {
  const row = database.prepare(
    "SELECT COALESCE(SUM(LENGTH(CAST(COALESCE(payload_json, '') AS BLOB))), 0) AS bytes, COUNT(*) AS count FROM sync_entities WHERE uid = ? AND deleted = 0"
  ).get(uid);
  return { bytes: Number(row?.bytes || 0), count: Number(row?.count || 0) };
}

// The server owns chat and learning. Clients may only submit planner and UI edits.
function cloudPayload(type, key, value) {
  if (!cloud || value == null) return value;
  const { updatedAt } = value;
  if (type === 'preferences' && key === 'study_planner') return plannerStore.normalizePlanner(value);
  if (type === 'preferences' && key === 'ui') {
    const result = { fieldUpdatedAt: {} };
    for (const field of ['fontSize', 'density', 'layoutWidth', 'startPage', 'sendKey', 'theme', 'lang', 'autoTrackMinutes', 'showQuickChips']) {
      const v = value[field];
      if (typeof v === 'boolean' || (typeof v === 'string' && /^[a-zA-Z_-]{1,24}$/.test(v))) result[field] = v;
      if (Number.isFinite(value.fieldUpdatedAt?.[field])) result.fieldUpdatedAt[field] = value.fieldUpdatedAt[field];
    }
    return result;
  }
  if (type === 'profile') return { nickname: value.nickname, avatar: value.avatar, updatedAt };
  if (type === 'conversation') return { messages: recentMessages(value.messages), turnCount: value.turnCount, updatedAt };
  if (type === 'course_learning') {
    const kps = Object.fromEntries(Object.entries(value.kps || {}).map(([id, rec]) => [
      id, { phase: rec.phase, quizTotal: rec.quizTotal, quizCorrect: rec.quizCorrect, lastActivity: rec.lastActivity },
    ]));
    return { currentKpId: value.currentKpId, kps, updatedAt };
  }
  return null;
}

function resetCourse(uid, courseId) {
  const database = db();
  database.transaction(() => {
    const rows = database.prepare("SELECT entity_type, entity_key FROM sync_entities WHERE uid=? AND deleted=0 AND entity_type IN ('course_learning','conversation')").all(uid);
    for (const { entity_type: type, entity_key: key } of rows) {
      if (key.split('~')[0] !== courseId) continue;
      hydratedChecksums.delete(uid + ':' + type + ':' + key);
      upsertLedgerIfChanged(database, uid, type, key, null, { deleted: true, deviceId: 'reset' });
    }
  })();
}

function parseRow(row) {
  if (!row) return null;
  let payload = null;
  if (row.payload_json && !row.deleted) {
    try { payload = JSON.parse(row.payload_json); } catch (_) { payload = null; }
  }
  return {
    entityType: row.entity_type,
    entityKey: row.entity_key,
    version: Number(row.version),
    serverSeq: Number(row.server_seq),
    deleted: !!row.deleted,
    checksum: row.checksum,
    payload: cloudPayload(row.entity_type, row.entity_key, payload),
    updatedAt: Number(row.updated_at),
    updatedByDevice: row.updated_by_device || null,
  };
}

function parseConflictRow(row) {
  if (!row) return null;
  const parse = (s) => { try { return s ? JSON.parse(s) : null; } catch (_) { return null; } };
  return {
    id: row.id,
    entityType: row.entity_type,
    entityKey: row.entity_key,
    reason: row.reason || 'concurrent_edit',
    base: parse(row.base_json),
    local: parse(row.local_json),
    remote: parse(row.remote_json),
    combinedPreview: parse(row.preview_json),
    localDeviceId: row.local_device_id || null,
    remoteDeviceId: row.remote_device_id || null,
    localUpdatedAt: Number(row.local_updated_at),
    remoteUpdatedAt: Number(row.remote_updated_at),
    remoteVersion: Number(row.remote_version),
    status: row.status,
    resolution: row.resolution || null,
    createdAt: Number(row.created_at),
    resolvedAt: row.resolved_at ? Number(row.resolved_at) : null,
  };
}

function hasTable(database, name) {
  return !!database.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(name);
}

function hasMeaningfulLearning(learning) {
  if (!learning || !learning.kps) return false;
  for (const rec of Object.values(learning.kps)) {
    if (!rec) continue;
    if (rec.phase && rec.phase !== 'not_started') return true;
    if ((rec.quizTotal || 0) > 0 || (rec.quizHistory || []).length > 0) return true;
    if (rec.lastActivity || rec.assessment) return true;
  }
  return false;
}

function upsertLedgerIfChanged(database, uid, entityType, entityKey, payload, { deleted = false, updatedAt = Date.now(), deviceId = 'server-live' } = {}) {
  const cleanPayload = deleted ? null : sanitizeSyncValue(cloudPayload(entityType, entityKey, payload));
  if (cloud && !deleted && !cleanPayload) return false;
  const json = deleted ? null : JSON.stringify(cleanPayload);
  if (json && Buffer.byteLength(json, 'utf8') > MAX_ENTITY_BYTES) return false;
  const checksum = computeChecksum(cleanPayload);
  if (deviceId === 'server-live' && hydratedChecksums.get(`${uid}:${entityType}:${entityKey}`) === checksum) {
    return false;
  }
  const existing = database.prepare(
    'SELECT version, checksum, deleted, updated_at, LENGTH(CAST(payload_json AS BLOB)) AS bytes FROM sync_entities WHERE uid = ? AND entity_type = ? AND entity_key = ?'
  ).get(uid, entityType, entityKey);

  if (existing && existing.checksum === checksum && Boolean(existing.deleted) === Boolean(deleted)) {
    return false;
  }
  const ts = toMs(updatedAt);
  // Prevent older live snapshot from clobbering newer synced state
  if (!cloud && existing && deviceId === 'server-live' && ts <= Number(existing.updated_at)) {
    return false;
  }

  if (cloud && !deleted) {
    const growth = Buffer.byteLength(json) - (existing?.deleted ? 0 : existing?.bytes || 0);
    if (growth > 0 && userUsageBytes(database, uid).bytes + growth > MAX_USER_QUOTA_BYTES) return false;
  }
  const seq = nextSeq(database, uid, Date.now());
  const version = existing ? Number(existing.version) + 1 : 1;
  database.prepare(`
    INSERT INTO sync_entities (uid, entity_type, entity_key, version, server_seq, deleted, checksum, payload_json, updated_at, updated_by_device)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(uid, entity_type, entity_key) DO UPDATE SET
      version = excluded.version,
      server_seq = excluded.server_seq,
      deleted = excluded.deleted,
      checksum = excluded.checksum,
      payload_json = excluded.payload_json,
      updated_at = excluded.updated_at,
      updated_by_device = excluded.updated_by_device
  `).run(uid, entityType, entityKey, version, seq, deleted ? 1 : 0, checksum, json, ts, deviceId);

  database.prepare(`
    INSERT INTO sync_changelog (uid, server_seq, entity_type, entity_key, op, version, device_id, mutation_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)
  `).run(uid, seq, entityType, entityKey, deleted ? 'delete' : 'upsert', version, deviceId, Date.now());
  return true;
}

function recordLiveMutation(uid, entityType, entityKey, payload, { deleted = false, deviceId = 'web-live' } = {}) {
  if (!uid || !ENTITY_TYPE_SET.has(entityType) || !entityKey) return false;
  const database = db();
  return database.transaction(() =>
    upsertLedgerIfChanged(database, String(uid), entityType, String(entityKey).slice(0, 200), payload, {
      deleted,
      updatedAt: Date.now(),
      deviceId: cleanStr(deviceId, 80) || 'web-live',
    })
  )();
}

function captureLiveUserState(uid) {
  if (!uid) return 0;
  const database = db();
  let agent = null;
  try { agent = require('../agent/core'); } catch (_) {}

  let changed = 0;
  database.transaction(() => {
    // 1. Profile
    const prof = profileStore.getProfile(uid);
    if (prof && prof.updatedAt) {
      if (upsertLedgerIfChanged(database, uid, 'profile', 'default', prof, { updatedAt: prof.updatedAt })) changed += 1;
    }

    // 2. Sessions (course_learning + conversations)
    if (agent?.sessions) {
      const prefix = `${uid}@`;
      for (const [sid, session] of agent.sessions.entries()) {
        if (!sid.startsWith(prefix)) continue;
        const suffix = sid.slice(prefix.length);
        if (!suffix) continue;
        if (!suffix.includes('~')) {
          const courseId = suffix;
          const existing = database.prepare(
            'SELECT 1 FROM sync_entities WHERE uid = ? AND entity_type = ? AND entity_key = ?'
          ).get(uid, 'course_learning', courseId);
          if (existing || hasMeaningfulLearning(session.learning) || (session.exam?.attempts?.length)) {
            const payload = {
              ...(session.learning || {}),
              ...(session.exam ? { exam: session.exam } : {}),
              updatedAt: session.learning?.updatedAt || session.turnLog?.at(-1)?.at || session.createdAt || new Date().toISOString(),
            };
            if (upsertLedgerIfChanged(database, uid, 'course_learning', courseId, payload, { updatedAt: payload.updatedAt })) changed += 1;
          }
        }
        if ((session.messages && session.messages.length) || session.summary) {
          const payload = {
            id: suffix,
            activeCourseId: session.activeCourseId || suffix.split('~')[0],
            title: ((session.messages || []).find((m) => m.role === 'user')?.content || '').slice(0, 60),
            webMode: session.webMode || 'auto',
            summary: session.summary || null,
            turnCount: Number(session.turnCount) || 0,
            messages: (session.messages || []).slice(-40),
            updatedAt: session.turnLog?.at(-1)?.at || session.createdAt || new Date().toISOString(),
          };
          if (upsertLedgerIfChanged(database, uid, 'conversation', suffix, payload, { updatedAt: payload.updatedAt })) changed += 1;
        }
      }
    }

    // 3. Knowledge Graph Notes & Links
    if (!cloud && hasTable(database, 'knowledge_notes')) {
      const notes = database.prepare('SELECT node_id, course_id, text, updated_at FROM knowledge_notes WHERE owner = ?').all(uid);
      for (const n of notes) {
        const payload = { nodeId: n.node_id, courseId: n.course_id, text: n.text, updatedAt: Number(n.updated_at) };
        if (upsertLedgerIfChanged(database, uid, 'knowledge_note', n.node_id, payload, { updatedAt: n.updated_at })) changed += 1;
      }
    }
    if (!cloud && hasTable(database, 'knowledge_links')) {
      const links = database.prepare('SELECT id, source, target, source_course, target_course, relation, note, updated_at FROM knowledge_links WHERE owner = ?').all(uid);
      for (const l of links) {
        const payload = {
          id: l.id,
          source: l.source,
          target: l.target,
          sourceCourse: l.source_course,
          targetCourse: l.target_course,
          relation: l.relation,
          note: l.note,
          updatedAt: Number(l.updated_at),
        };
        if (upsertLedgerIfChanged(database, uid, 'knowledge_link', l.id, payload, { updatedAt: l.updated_at })) changed += 1;
      }
    }

    // 4. Memory items (core_blocks + archival)
    try { memoryStore.init(); } catch (_) {}
    if (!cloud && hasTable(database, 'core_blocks')) {
      const blocks = database.prepare('SELECT scope, label, value, description, limit_chars, updated_at FROM core_blocks WHERE scope = ? OR scope LIKE ?')
        .all(uid, `${uid}@%`);
      for (const b of blocks) {
        const key = `core:${b.scope}:${b.label}`;
        const payload = { kind: 'core', scope: b.scope, label: b.label, value: b.value, description: b.description, limit_chars: b.limit_chars, updated_at: Number(b.updated_at) };
        if (upsertLedgerIfChanged(database, uid, 'memory_item', key, payload, { updatedAt: b.updated_at })) changed += 1;
      }
    }
    if (!cloud && hasTable(database, 'archival')) {
      const facts = database.prepare('SELECT id, scope, type, text, importance, hits, source, provenance, confidence, status, version, supersedes_id, last_verified_at, created_at, updated_at, invalid_at FROM archival WHERE scope = ? OR scope LIKE ?')
        .all(uid, `${uid}@%`);
      for (const f of facts) {
        const key = `archival:${f.id}`;
        const payload = { ...f, kind: 'archival' };
        if (upsertLedgerIfChanged(database, uid, 'memory_item', key, payload, { updatedAt: f.updated_at })) changed += 1;
      }
    }

    // 5. Study Planner (streak days + tasks)
    try {
      const planner = plannerStore.readPlanner(uid);
      if (planner) {
        if (upsertLedgerIfChanged(database, uid, 'preferences', 'study_planner', planner, { updatedAt: planner.updatedAt })) {
          changed += 1;
        }
      }
    } catch (_) {}
  })();
  return changed;
}

function applySyncedEntityToLiveState(uid, entityType, entityKey, payload, deleted) {
  if (!uid) return;
  const database = db();
  let agent = null;
  try { agent = require('../agent/core'); } catch (_) {}

  try {
    if (entityType === 'profile' && !deleted && payload && typeof payload === 'object') {
      const cur = profileStore.getOrDefaultProfile(uid);
      const res = profileStore.setProfile(uid, {
        nickname: payload.nickname || cur.nickname || '学习者',
        avatar: payload.avatar || cur.avatar || 'mist',
        bio: payload.bio ?? cur.bio ?? '',
        preferences: payload.preferences || cur.preferences,
        portrait: payload.portrait || cur.portrait,
      });
      if (res?.ok && res.profile) {
        hydratedChecksums.set(`${uid}:profile:default`, computeChecksum(res.profile));
      }
      return;
    }

    if (entityType === 'course_learning' && agent?.getSession && !deleted && payload && typeof payload === 'object') {
      const scopeId = `${uid}@${entityKey}`;
      const session = agent.getSession(scopeId);
      const nextLearning = { ...payload };
      const nextExam = nextLearning.exam;
      delete nextLearning.exam;
      session.learning = {
        progressVersion: 3,
        kps: {},
        quizzes: {},
        currentQuiz: null,
        currentQuizIndex: 0,
        currentKpId: null,
        ...nextLearning,
      };
      if (nextExam !== undefined) session.exam = nextExam;
      const ver = sessionStore.scopeVersion(scopeId);
      session.scopeGeneration = ver.generation;
      session.scopeRevision = ver.revision;
      sessionStore.save(session);
      const liveSnapshot = {
        ...(session.learning || {}),
        ...(session.exam ? { exam: session.exam } : {}),
        updatedAt: session.learning?.updatedAt || session.turnLog?.at(-1)?.at || session.createdAt,
      };
      hydratedChecksums.set(`${uid}:course_learning:${entityKey}`, computeChecksum(liveSnapshot));
      return;
    }

    if (entityType === 'conversation' && agent?.getSession) {
      const sid = `${uid}@${entityKey}`;
      if (deleted) {
        if (agent.sessions?.has(sid)) {
          sessionStore.remove(sid);
          agent.sessions.delete(sid);
        }
        return;
      }
      if (payload && typeof payload === 'object') {
        const session = agent.getSession(sid);
        if (Array.isArray(payload.messages)) session.messages = payload.messages.slice(-40);
        if (payload.webMode) session.webMode = payload.webMode;
        if (payload.summary !== undefined) session.summary = payload.summary;
        if (Number.isFinite(Number(payload.turnCount))) session.turnCount = Number(payload.turnCount);
        sessionStore.saveConversation(session);
      }
      return;
    }

    if (entityType === 'knowledge_note') {
      try { require('../knowledge'); } catch (_) {}
      if (!cloud && hasTable(database, 'knowledge_notes')) {
        if (deleted) {
          database.prepare('DELETE FROM knowledge_notes WHERE owner = ? AND node_id = ?').run(uid, entityKey);
        } else if (payload && typeof payload === 'object') {
          database.prepare(`
            INSERT INTO knowledge_notes (owner, node_id, course_id, text, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(owner, node_id) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at
          `).run(uid, payload.nodeId || entityKey, String(payload.courseId || ''), String(payload.text || ''), toMs(payload.updatedAt));
        }
        if (hasTable(database, 'knowledge_versions')) {
          database.prepare('INSERT INTO knowledge_versions(owner,version) VALUES (?,1) ON CONFLICT(owner) DO UPDATE SET version=version+1').run(uid);
        }
      }
      return;
    }

    if (entityType === 'knowledge_link') {
      try { require('../knowledge'); } catch (_) {}
      if (!cloud && hasTable(database, 'knowledge_links')) {
        if (deleted) {
          database.prepare('DELETE FROM knowledge_links WHERE owner = ? AND id = ?').run(uid, entityKey);
        } else if (payload && typeof payload === 'object' && payload.source && payload.target) {
          database.prepare(`
            INSERT INTO knowledge_links (owner, id, source, target, source_course, target_course, relation, note, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(owner, id) DO UPDATE SET note = excluded.note, relation = excluded.relation, updated_at = excluded.updated_at
          `).run(
            uid,
            payload.id || entityKey,
            String(payload.source),
            String(payload.target),
            String(payload.sourceCourse || ''),
            String(payload.targetCourse || ''),
            String(payload.relation || 'related'),
            String(payload.note || ''),
            toMs(payload.updatedAt)
          );
        }
        if (hasTable(database, 'knowledge_versions')) {
          database.prepare('INSERT INTO knowledge_versions(owner,version) VALUES (?,1) ON CONFLICT(owner) DO UPDATE SET version=version+1').run(uid);
        }
      }
      return;
    }

    if (entityType === 'memory_item') {
      memoryStore.init();
      if (payload && payload.kind === 'core' && !deleted) {
        if ((payload.scope === uid || String(payload.scope || '').startsWith(uid + '@')) && hasTable(database, 'core_blocks')) {
          database.prepare(`
            INSERT INTO core_blocks (scope, label, value, description, limit_chars, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(scope, label) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
          `).run(payload.scope, payload.label, String(payload.value || ''), payload.description || null, Number(payload.limit_chars) || 1200, toMs(payload.updated_at));
        }
      } else if (payload && payload.kind === 'archival' && hasTable(database, 'archival')) {
        if ((payload.scope === uid || String(payload.scope || '').startsWith(uid + '@'))) {
          if (deleted) {
            database.prepare('UPDATE archival SET invalid_at = ?, status = ? WHERE id = ? AND scope = ?')
              .run(Date.now(), 'superseded', payload.id || entityKey.replace(/^archival:/, ''), payload.scope);
          } else {
            database.prepare(`
              INSERT INTO archival (id, scope, type, text, vec, importance, hits, source, provenance, confidence, status, version, supersedes_id, last_verified_at, created_at, updated_at, invalid_at)
              VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(id) DO UPDATE SET
                text = excluded.text, hits = MAX(archival.hits, excluded.hits),
                status = excluded.status, version = MAX(archival.version, excluded.version),
                updated_at = excluded.updated_at, invalid_at = excluded.invalid_at
              WHERE archival.scope = excluded.scope
            `).run(
              payload.id || entityKey.replace(/^archival:/, ''),
              payload.scope,
              String(payload.type || 'fact'),
              String(payload.text || ''),
              Number(payload.importance) || 0.5,
              Number(payload.hits) || 0,
              payload.source || null,
              payload.provenance || null,
              Number(payload.confidence) || 0.65,
              payload.status || 'active',
              Number(payload.version) || 1,
              payload.supersedes_id || null,
              payload.last_verified_at || null,
              toMs(payload.created_at),
              toMs(payload.updated_at),
              payload.invalid_at || null
            );
          }
        }
      }
      return;
    }

    if (entityType === 'preferences' && entityKey === 'study_planner' && !deleted && payload && typeof payload === 'object') {
      plannerStore.savePlanner(uid, payload, { replace: false });
      return;
    }
  } catch (e) {
    console.warn(`[sync] 同步回写实时状态失败 (${entityType}:${entityKey}):`, e.message);
  }
}

function getSyncStatus(uid, deviceId = '') {
  const database = db();
  captureLiveUserState(uid);
  const latestSeq = currentSeq(database, uid);
  const usage = userUsageBytes(database, uid);
  const openConflicts = database.prepare("SELECT COUNT(*) AS n FROM sync_conflicts WHERE uid = ? AND status = 'open'").get(uid);
  const byTypeRows = database.prepare(
    'SELECT entity_type, COUNT(*) AS n FROM sync_entities WHERE uid = ? AND deleted = 0 GROUP BY entity_type'
  ).all(uid);
  const entityCounts = {};
  for (const r of byTypeRows) entityCounts[r.entity_type] = Number(r.n);
  const devices = database.prepare(
    'SELECT device_id, device_name, platform, last_cursor, last_synced_at, created_at FROM sync_devices WHERE uid = ? ORDER BY COALESCE(last_synced_at, created_at) DESC LIMIT 20'
  ).all(uid).map((d) => ({
    deviceId: d.device_id,
    deviceName: d.device_name,
    platform: d.platform,
    lastCursor: Number(d.last_cursor || 0),
    lastSyncedAt: d.last_synced_at ? Number(d.last_synced_at) : null,
    isCurrent: !!deviceId && d.device_id === deviceId,
  }));
  const currentDev = devices.find((d) => d.isCurrent) || null;
  return {
    ok: true,
    uid,
    latestSeq,
    lastSyncedAt: currentDev?.lastSyncedAt || null,
    deviceCursor: currentDev?.lastCursor || 0,
    openConflictsCount: Number(openConflicts?.n || 0),
    entityCount: usage.count,
    entityCounts,
    usedBytes: usage.bytes,
    quotaBytes: MAX_USER_QUOTA_BYTES,
    devices,
    serverTime: Date.now(),
  };
}

function pullChanges(uid, { since = 0, limit = 100, deviceId = '', deviceName = '', platform = '', excludeKeys = null } = {}) {
  const database = db();
  captureLiveUserState(uid);
  const safeSince = Math.max(0, Number.isFinite(Number(since)) ? Math.floor(Number(since)) : 0);
  const safeLimit = Math.min(500, Math.max(1, Number(limit) || 100));

  const rows = database.prepare(`
    SELECT uid, entity_type, entity_key, version, server_seq, deleted, checksum, payload_json, updated_at, updated_by_device
    FROM sync_entities
    WHERE uid = ? AND server_seq > ?
    ORDER BY server_seq ASC
    LIMIT ?
  `).all(uid, safeSince, safeLimit + 1);

  const hasMore = rows.length > safeLimit;
  const pageRows = hasMore ? rows.slice(0, safeLimit) : rows;
  const maxReturnedSeq = pageRows.length ? Number(pageRows[pageRows.length - 1].server_seq) : safeSince;
  const latestSeq = currentSeq(database, uid);
  const nextCursor = hasMore ? maxReturnedSeq : Math.max(safeSince, latestSeq);

  const changes = [];
  for (const r of pageRows) {
    const parsed = parseRow(r);
    if (excludeKeys && excludeKeys.has(`${parsed.entityType}:${parsed.entityKey}:${parsed.version}`)) continue;
    if (!cloud || parsed.deleted || parsed.payload) changes.push(parsed);
  }

  const openConflictsCount = Number(
    database.prepare("SELECT COUNT(*) AS n FROM sync_conflicts WHERE uid = ? AND status = 'open'").get(uid)?.n || 0
  );

  if (deviceId) {
    registerDevice(database, uid, { deviceId, deviceName, platform, cursor: nextCursor, synced: true });
  }

  return {
    ok: true,
    cursor: nextCursor,
    latestSeq,
    hasMore,
    changes,
    openConflictsCount,
    serverTime: Date.now(),
  };
}

function validateMutation(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return { ok: false, error: '无效的同步变更条目' };
  const entityType = cleanStr(m.entityType, 40);
  const entityKey = cleanStr(m.entityKey, 200);
  if (!ENTITY_TYPE_SET.has(entityType)) return { ok: false, error: `不支持的同步实体类型: ${entityType}` };
  if (!entityKey || /[\x00-\x1f]/.test(entityKey)) return { ok: false, error: '无效的同步实体标识' };
  const op = m.op === 'delete' ? 'delete' : 'upsert';
  if (cloud && (entityType !== 'preferences' || !['ui', 'study_planner'].includes(entityKey) || op === 'delete')) {
    return { ok: false, error: '此数据仅在本机保存或由学习服务更新' };
  }
  const payload = op === 'delete' ? null : sanitizeSyncValue(cloudPayload(entityType, entityKey, m.payload ?? null));
  if (cloud && !payload) return { ok: false, error: '缺少同步内容' };
  const json = op === 'delete' ? null : JSON.stringify(payload);
  if (json && Buffer.byteLength(json, 'utf8') > MAX_ENTITY_BYTES) {
    return { ok: false, error: `单个同步实体体积超过 ${Math.round(MAX_ENTITY_BYTES / 1024)} KB 上限` };
  }
  return {
    ok: true,
    entityType,
    entityKey,
    op,
    baseVersion: m.baseVersion != null ? Number(m.baseVersion) : null,
    basePayload: m.basePayload !== undefined ? sanitizeSyncValue(cloudPayload(entityType, entityKey, m.basePayload)) : undefined,
    payload,
    json,
    mutationId: cleanStr(m.mutationId, 120) || null,
    updatedAt: toMs(m.updatedAt),
  };
}

function pushMutations(uid, { deviceId = 'web-unknown', deviceName = '', platform = '', mutations = [] } = {}) {
  if (!Array.isArray(mutations)) {
    return { ok: false, status: 400, error: 'mutations 必须为数组' };
  }
  if (mutations.length > MAX_BATCH_MUTATIONS) {
    return { ok: false, status: 400, error: `单次最多推送 ${MAX_BATCH_MUTATIONS} 条变更` };
  }
  const database = db();
  captureLiveUserState(uid);
  const did = cleanStr(deviceId, 80) || 'web-unknown';
  const usageBefore = userUsageBytes(database, uid);
  let runningBytes = usageBefore.bytes;

  const results = [];
  const conflicts = [];
  const liveToApply = [];
  const pushedVersionKeys = new Set();

  const txResult = database.transaction(() => {
    for (const rawMutation of mutations) {
      const check = validateMutation(rawMutation);
      if (!check.ok) {
        results.push({ ok: false, error: check.error, entityType: rawMutation?.entityType, entityKey: rawMutation?.entityKey });
        continue;
      }
      const { entityType, entityKey, op, baseVersion, basePayload, payload, mutationId, updatedAt } = check;
      const localDeleted = op === 'delete';

      // Idempotency by mutationId
      if (mutationId) {
        const dup = database.prepare(
          'SELECT server_seq, version, op FROM sync_changelog WHERE uid = ? AND mutation_id = ?'
        ).get(uid, mutationId);
        if (dup) {
          const cur = parseRow(database.prepare(
            'SELECT * FROM sync_entities WHERE uid = ? AND entity_type = ? AND entity_key = ?'
          ).get(uid, entityType, entityKey));
          results.push({
            ok: true,
            status: 'deduplicated',
            entityType,
            entityKey,
            mutationId,
            version: Number(dup.version),
            serverSeq: Number(dup.server_seq),
            entity: cur,
          });
          continue;
        }
      }

      const existingRow = database.prepare(
        'SELECT * FROM sync_entities WHERE uid = ? AND entity_type = ? AND entity_key = ?'
      ).get(uid, entityType, entityKey);
      const existing = parseRow(existingRow);

      // No remote row yet -> fast-forward insert
      if (!existing) {
        if (localDeleted) {
          results.push({ ok: true, status: 'no_op', entityType, entityKey, mutationId, deleted: true });
          continue;
        }
        const json = JSON.stringify(payload);
        const bytes = Buffer.byteLength(json, 'utf8');
        if (runningBytes + bytes > MAX_USER_QUOTA_BYTES) {
          results.push({ ok: false, status: 'quota_exceeded', error: '云端同步配额已满（15 MB）', entityType, entityKey, mutationId });
          continue;
        }
        runningBytes += bytes;
        const seq = nextSeq(database, uid);
        const checksum = computeChecksum(payload);
        database.prepare(`
          INSERT INTO sync_entities (uid, entity_type, entity_key, version, server_seq, deleted, checksum, payload_json, updated_at, updated_by_device)
          VALUES (?, ?, ?, 1, ?, 0, ?, ?, ?, ?)
        `).run(uid, entityType, entityKey, seq, checksum, json, updatedAt, did);
        database.prepare(`
          INSERT INTO sync_changelog (uid, server_seq, entity_type, entity_key, op, version, device_id, mutation_id, created_at)
          VALUES (?, ?, ?, ?, 'upsert', 1, ?, ?, ?)
        `).run(uid, seq, entityType, entityKey, did, mutationId, Date.now());
        const entity = parseRow(database.prepare('SELECT * FROM sync_entities WHERE uid = ? AND entity_type = ? AND entity_key = ?').get(uid, entityType, entityKey));
        pushedVersionKeys.add(`${entityType}:${entityKey}:1`);
        liveToApply.push({ entityType, entityKey, payload, deleted: false });
        results.push({ ok: true, status: 'applied', entityType, entityKey, mutationId, version: 1, serverSeq: seq, entity });
        continue;
      }

      const incomingChecksum = computeChecksum(payload);
      if (existing.checksum === incomingChecksum && existing.deleted === localDeleted) {
        results.push({
          ok: true,
          status: 'no_op',
          entityType,
          entityKey,
          mutationId,
          version: existing.version,
          serverSeq: existing.serverSeq,
          entity: existing,
        });
        continue;
      }

      // A device may know the latest version while its planner still lacks another device's check-in.
      const mergePlanner = cloud && entityType === 'preferences' && entityKey === 'study_planner' && !existing.deleted;
      const isFastForward = !mergePlanner && baseVersion != null && baseVersion === existing.version;
      if (isFastForward) {
        const nextVer = existing.version + 1;
        const json = localDeleted ? null : JSON.stringify(payload);
        const oldBytes = existingRow.payload_json ? Buffer.byteLength(existingRow.payload_json, 'utf8') : 0;
        const newBytes = json ? Buffer.byteLength(json, 'utf8') : 0;
        if (runningBytes - oldBytes + newBytes > MAX_USER_QUOTA_BYTES) {
          results.push({ ok: false, status: 'quota_exceeded', error: '云端同步配额已满（15 MB）', entityType, entityKey, mutationId });
          continue;
        }
        runningBytes = runningBytes - oldBytes + newBytes;
        const seq = nextSeq(database, uid);
        database.prepare(`
          UPDATE sync_entities
          SET version = ?, server_seq = ?, deleted = ?, checksum = ?, payload_json = ?, updated_at = ?, updated_by_device = ?
          WHERE uid = ? AND entity_type = ? AND entity_key = ?
        `).run(nextVer, seq, localDeleted ? 1 : 0, incomingChecksum, json, updatedAt, did, uid, entityType, entityKey);
        database.prepare(`
          INSERT INTO sync_changelog (uid, server_seq, entity_type, entity_key, op, version, device_id, mutation_id, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(uid, seq, entityType, entityKey, localDeleted ? 'delete' : 'upsert', nextVer, did, mutationId, Date.now());
        const entity = parseRow(database.prepare('SELECT * FROM sync_entities WHERE uid = ? AND entity_type = ? AND entity_key = ?').get(uid, entityType, entityKey));
        pushedVersionKeys.add(`${entityType}:${entityKey}:${nextVer}`);
        liveToApply.push({ entityType, entityKey, payload, deleted: localDeleted });
        results.push({ ok: true, status: 'applied', entityType, entityKey, mutationId, version: nextVer, serverSeq: seq, entity });
        continue;
      }

      // Concurrent edit detected -> run semantic / 3-way merge
      const mergeOutcome = mergePlanner ? {
        status: 'auto_merged',
        merged: plannerStore.mergePlannerPayloads(payload, existing.payload),
      } : mergeEntity({
        entityType,
        entityKey,
        base: basePayload,
        local: payload,
        remote: existing.payload,
        localDeleted,
        remoteDeleted: existing.deleted,
        localUpdatedAt: updatedAt,
        remoteUpdatedAt: existing.updatedAt,
      });

      if (mergeOutcome.status === 'conflict') {
        const conflictId = 'cnf-' + crypto.randomBytes(6).toString('hex');
        const c = mergeOutcome.conflict;
        database.prepare(`
          INSERT INTO sync_conflicts (
            id, uid, entity_type, entity_key, base_json, local_json, remote_json, preview_json, reason,
            local_device_id, remote_device_id, local_updated_at, remote_updated_at, remote_version, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)
        `).run(
          conflictId,
          uid,
          entityType,
          entityKey,
          c.base !== undefined ? JSON.stringify(c.base) : null,
          c.local !== undefined ? JSON.stringify(c.local) : null,
          c.remote !== undefined ? JSON.stringify(c.remote) : null,
          c.combinedPreview !== undefined ? JSON.stringify(c.combinedPreview) : null,
          c.reason || 'concurrent_edit',
          did,
          existing.updatedByDevice || null,
          updatedAt,
          existing.updatedAt,
          existing.version,
          Date.now()
        );
        const parsedConflict = parseConflictRow(database.prepare('SELECT * FROM sync_conflicts WHERE id = ?').get(conflictId));
        conflicts.push(parsedConflict);
        results.push({
          ok: false,
          status: 'conflict',
          entityType,
          entityKey,
          mutationId,
          conflictId,
          conflict: parsedConflict,
          remoteEntity: existing,
        });
        continue;
      }

      if (mergeOutcome.status === 'no_op') {
        results.push({
          ok: true,
          status: 'no_op',
          entityType,
          entityKey,
          mutationId,
          version: existing.version,
          serverSeq: existing.serverSeq,
          entity: existing,
        });
        continue;
      }

      const mergedDeleted = Boolean(mergeOutcome.deleted);
      const mergedPayload = mergedDeleted ? null : mergeOutcome.merged;
      const mergedChecksum = computeChecksum(mergedPayload);
      if (mergedChecksum === existing.checksum && mergedDeleted === existing.deleted) {
        results.push({
          ok: true,
          status: 'no_op',
          entityType,
          entityKey,
          mutationId,
          version: existing.version,
          serverSeq: existing.serverSeq,
          entity: existing,
        });
        continue;
      }

      const nextVer = existing.version + 1;
      const json = mergedDeleted ? null : JSON.stringify(mergedPayload);
      const oldBytes = existingRow.payload_json ? Buffer.byteLength(existingRow.payload_json, 'utf8') : 0;
      const newBytes = json ? Buffer.byteLength(json, 'utf8') : 0;
      if (mergePlanner && newBytes > MAX_ENTITY_BYTES) {
        results.push({ ok: false, status: 'quota_exceeded', error: `单个同步实体体积超过 ${Math.round(MAX_ENTITY_BYTES / 1024)} KB 上限`, entityType, entityKey, mutationId });
        continue;
      }
      if (runningBytes - oldBytes + newBytes > MAX_USER_QUOTA_BYTES) {
        results.push({ ok: false, status: 'quota_exceeded', error: '云端同步配额已满（15 MB）', entityType, entityKey, mutationId });
        continue;
      }
      runningBytes = runningBytes - oldBytes + newBytes;
      const seq = nextSeq(database, uid);
      database.prepare(`
        UPDATE sync_entities
        SET version = ?, server_seq = ?, deleted = ?, checksum = ?, payload_json = ?, updated_at = ?, updated_by_device = ?
        WHERE uid = ? AND entity_type = ? AND entity_key = ?
      `).run(nextVer, seq, mergedDeleted ? 1 : 0, mergedChecksum, json, Math.max(updatedAt, existing.updatedAt), did, uid, entityType, entityKey);
      database.prepare(`
        INSERT INTO sync_changelog (uid, server_seq, entity_type, entity_key, op, version, device_id, mutation_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(uid, seq, entityType, entityKey, mergedDeleted ? 'delete' : 'merge', nextVer, did, mutationId, Date.now());
      const entity = parseRow(database.prepare('SELECT * FROM sync_entities WHERE uid = ? AND entity_type = ? AND entity_key = ?').get(uid, entityType, entityKey));
      if (mergeOutcome.status === 'fast_forward') {
        pushedVersionKeys.add(`${entityType}:${entityKey}:${nextVer}`);
      }
      liveToApply.push({ entityType, entityKey, payload: mergedPayload, deleted: mergedDeleted });
      results.push({
        ok: true,
        status: mergeOutcome.status,
        changedFields: mergeOutcome.changedFields,
        entityType,
        entityKey,
        mutationId,
        version: nextVer,
        serverSeq: seq,
        entity,
      });
    }

    const latestSeq = currentSeq(database, uid);
    registerDevice(database, uid, { deviceId: did, deviceName, platform, cursor: latestSeq, synced: true });
    return { latestSeq };
  })();

  for (const item of liveToApply) {
    applySyncedEntityToLiveState(uid, item.entityType, item.entityKey, item.payload, item.deleted);
  }

  return {
    ok: true,
    cursor: txResult.latestSeq,
    results,
    conflicts,
    pushedVersionKeys,
    serverTime: Date.now(),
  };
}

function exchangeSync(uid, { deviceId = 'web-unknown', deviceName = '', platform = '', since = 0, mutations = [], limit = 200 } = {}) {
  const pushRes = pushMutations(uid, { deviceId, deviceName, platform, mutations });
  if (!pushRes.ok) return pushRes;
  const pullRes = pullChanges(uid, {
    since,
    limit,
    deviceId,
    deviceName,
    platform,
    excludeKeys: pushRes.pushedVersionKeys,
  });
  return {
    ok: true,
    cursor: pullRes.cursor,
    latestSeq: pullRes.latestSeq,
    hasMore: pullRes.hasMore,
    uid,
    results: pushRes.results,
    changes: pullRes.changes,
    conflicts: pushRes.conflicts,
    openConflictsCount: pullRes.openConflictsCount,
    serverTime: pullRes.serverTime,
  };
}

function listConflicts(uid, { status = 'open' } = {}) {
  const database = db();
  const rows = status === 'all'
    ? database.prepare('SELECT * FROM sync_conflicts WHERE uid = ? ORDER BY created_at DESC LIMIT 100').all(uid)
    : database.prepare('SELECT * FROM sync_conflicts WHERE uid = ? AND status = ? ORDER BY created_at DESC LIMIT 100').all(uid, status);
  return cloud ? [] : rows.map(parseConflictRow);
}

function resolveConflict(uid, conflictId, { strategy, customPayload, deviceId = 'web-resolve' } = {}) {
  const database = db();
  const row = database.prepare('SELECT * FROM sync_conflicts WHERE id = ? AND uid = ?').get(String(conflictId || ''), uid);
  if (cloud || !row) return { ok: false, status: 404, error: '冲突记录不存在或不属于当前账号' };
  if (row.status !== 'open') return { ok: false, status: 409, error: '该冲突已处理完成' };
  const parsed = parseConflictRow(row);
  const resolved = resolveConflictStrategy({ conflict: parsed, strategy, customPayload });
  if (!resolved.ok) return { ok: false, status: 400, error: resolved.error };

  const did = cleanStr(deviceId, 80) || 'web-resolve';
  const now = Date.now();
  const out = database.transaction(() => {
    const existing = database.prepare(
      'SELECT version FROM sync_entities WHERE uid = ? AND entity_type = ? AND entity_key = ?'
    ).get(uid, parsed.entityType, parsed.entityKey);
    const nextVer = existing ? Number(existing.version) + 1 : 1;
    const seq = nextSeq(database, uid, now);
    const json = resolved.deleted ? null : JSON.stringify(resolved.payload);
    const checksum = computeChecksum(resolved.payload);

    database.prepare(`
      INSERT INTO sync_entities (uid, entity_type, entity_key, version, server_seq, deleted, checksum, payload_json, updated_at, updated_by_device)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(uid, entity_type, entity_key) DO UPDATE SET
        version = excluded.version,
        server_seq = excluded.server_seq,
        deleted = excluded.deleted,
        checksum = excluded.checksum,
        payload_json = excluded.payload_json,
        updated_at = excluded.updated_at,
        updated_by_device = excluded.updated_by_device
    `).run(uid, parsed.entityType, parsed.entityKey, nextVer, seq, resolved.deleted ? 1 : 0, checksum, json, now, did);

    database.prepare(`
      INSERT INTO sync_changelog (uid, server_seq, entity_type, entity_key, op, version, device_id, mutation_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)
    `).run(uid, seq, parsed.entityType, parsed.entityKey, resolved.deleted ? 'delete' : 'resolve', nextVer, did, now);

    database.prepare(`
      UPDATE sync_conflicts SET status = 'resolved', resolution = ?, resolved_at = ? WHERE id = ? AND uid = ?
    `).run(strategy, now, parsed.id, uid);

    const entity = parseRow(database.prepare('SELECT * FROM sync_entities WHERE uid = ? AND entity_type = ? AND entity_key = ?').get(uid, parsed.entityType, parsed.entityKey));
    return { entity, seq };
  })();

  applySyncedEntityToLiveState(uid, parsed.entityType, parsed.entityKey, resolved.payload, resolved.deleted);
  userStore.recordAuditLog?.({
    uid,
    action: 'sync_conflict_resolved',
    detail: `${parsed.entityType}:${parsed.entityKey} (${strategy})`,
    deviceId: did,
  });

  return {
    ok: true,
    conflictId: parsed.id,
    strategy,
    cursor: out.seq,
    entity: out.entity,
  };
}

function exportUserSyncBundle(uid) {
  const database = db();
  captureLiveUserState(uid);
  const rows = database.prepare(
    'SELECT entity_type, entity_key, version, server_seq, deleted, checksum, payload_json, updated_at, updated_by_device FROM sync_entities WHERE uid = ? AND deleted = 0 ORDER BY entity_type, entity_key'
  ).all(uid);
  const entities = rows.map(parseRow).filter(item => !cloud || item.payload).map((item) => ({
    entityType: item.entityType,
    entityKey: item.entityKey,
    version: item.version,
    updatedAt: item.updatedAt,
    payload: item.payload,
  }));
  const body = {
    format: 'edupilot-sync-backup/v1',
    exportedAt: new Date().toISOString(),
    uid,
    cursor: currentSeq(database, uid),
    entityCount: entities.length,
    entities,
  };
  const checksum = computeChecksum({ format: body.format, entities: body.entities });
  return { ...body, checksum };
}

function importUserSyncBundle(uid, bundle, { deviceId = 'web-import', strategy = 'merge' } = {}) {
  if (!bundle || typeof bundle !== 'object' || bundle.format !== 'edupilot-sync-backup/v1') {
    return { ok: false, status: 400, error: '无效的备份文件格式（需为 edupilot-sync-backup/v1）' };
  }
  if (cloud && bundle.uid !== uid) return { ok: false, status: 403, error: '备份不属于当前账号' };
  if (!Array.isArray(bundle.entities)) {
    return { ok: false, status: 400, error: '备份文件缺少 entities 数据' };
  }
  if (bundle.entities.length > MAX_IMPORT_ENTITIES) {
    return { ok: false, status: 400, error: '备份条目数超出单次导入上限' };
  }
  const cleanEntities = sanitizeSyncValue(bundle.entities);
  const expected = computeChecksum({ format: bundle.format, entities: cleanEntities });
  if (!bundle.checksum || String(bundle.checksum) !== expected) {
    return { ok: false, status: 400, error: '备份文件完整性校验（SHA-256）失败：文件可能已损坏或被修改' };
  }

  const mutations = cleanEntities.map((e, idx) => ({
    entityType: e.entityType,
    entityKey: e.entityKey,
    op: 'upsert',
    payload: e.payload,
    updatedAt: e.updatedAt || Date.now(),
    mutationId: `import-${expected.slice(0, 12)}-${idx}`,
    ...(strategy === 'replace' ? {} : { baseVersion: null }),
  }));

  const did = cleanStr(deviceId, 80) || 'web-import';
  let applied = 0;
  let lastCursor = currentSeq(db(), uid);
  const allConflicts = [];
  for (let i = 0; i < mutations.length; i += MAX_BATCH_MUTATIONS) {
    const chunk = mutations.slice(i, i + MAX_BATCH_MUTATIONS);
    const pushRes = pushMutations(uid, {
      deviceId: did,
      deviceName: 'Backup Import',
      platform: 'web',
      mutations: chunk,
    });
    if (!pushRes.ok) return pushRes;
    applied += pushRes.results.filter((r) => r.ok && r.status !== 'no_op').length;
    lastCursor = pushRes.cursor;
    if (pushRes.conflicts?.length) allConflicts.push(...pushRes.conflicts);
  }

  userStore.recordAuditLog?.({
    uid,
    action: 'sync_backup_imported',
    detail: `imported=${applied}, conflicts=${allConflicts.length}`,
    deviceId,
  });
  return {
    ok: true,
    imported: applied,
    total: cleanEntities.length,
    cursor: lastCursor,
    conflicts: allConflicts,
  };
}

function adoptLocalData(targetUid, sourceLocalUid, { deviceId = 'local-adopt' } = {}) {
  const dst = cleanStr(targetUid, 80);
  const src = cleanStr(sourceLocalUid, 80);
  if (!dst || !src) return { ok: false, status: 400, error: '缺少用户标识' };
  if (src === dst) return { ok: true, adopted: 0, total: 0, cursor: currentSeq(db(), dst), conflicts: [] };
  if (src === 'admin' || userStore.getUserByUid(src)) {
    return { ok: false, status: 403, error: '无权合并其他已注册账号的数据' };
  }

  const database = db();
  let agent = null;
  try { agent = require('../agent/core'); } catch (_) {}

  const mutations = [];
  const prof = profileStore.getProfile(src);
  if (prof) {
    mutations.push({
      entityType: 'profile',
      entityKey: 'default',
      op: 'upsert',
      payload: prof,
      updatedAt: toMs(prof.updatedAt),
    });
  }

  if (agent?.sessions) {
    const prefix = `${src}@`;
    for (const [sid, session] of agent.sessions.entries()) {
      if (!sid.startsWith(prefix)) continue;
      const suffix = sid.slice(prefix.length);
      if (!suffix) continue;
      if (!suffix.includes('~') && (hasMeaningfulLearning(session.learning) || (session.exam?.attempts?.length))) {
        const payload = {
          ...(session.learning || {}),
          ...(session.exam ? { exam: session.exam } : {}),
          updatedAt: session.learning?.updatedAt || session.turnLog?.at(-1)?.at || session.createdAt || new Date().toISOString(),
        };
        mutations.push({
          entityType: 'course_learning',
          entityKey: suffix,
          op: 'upsert',
          payload,
          updatedAt: toMs(payload.updatedAt),
        });
      }
      if ((session.messages && session.messages.length) || session.summary) {
        const payload = {
          id: suffix,
          activeCourseId: session.activeCourseId || suffix.split('~')[0],
          title: ((session.messages || []).find((m) => m.role === 'user')?.content || '').slice(0, 60),
          webMode: session.webMode || 'auto',
          summary: session.summary || null,
          turnCount: Number(session.turnCount) || 0,
          messages: (session.messages || []).slice(-40),
          updatedAt: session.turnLog?.at(-1)?.at || session.createdAt || new Date().toISOString(),
        };
        mutations.push({
          entityType: 'conversation',
          entityKey: suffix,
          op: 'upsert',
          payload,
          updatedAt: toMs(payload.updatedAt),
        });
      }
    }
  }

  if (!cloud && hasTable(database, 'knowledge_notes')) {
    const notes = database.prepare('SELECT node_id, course_id, text, updated_at FROM knowledge_notes WHERE owner = ?').all(src);
    for (const n of notes) {
      mutations.push({
        entityType: 'knowledge_note',
        entityKey: n.node_id,
        op: 'upsert',
        payload: { nodeId: n.node_id, courseId: n.course_id, text: n.text, updatedAt: Number(n.updated_at) },
        updatedAt: Number(n.updated_at),
      });
    }
  }
  if (!cloud && hasTable(database, 'knowledge_links')) {
    const links = database.prepare('SELECT id, source, target, source_course, target_course, relation, note, updated_at FROM knowledge_links WHERE owner = ?').all(src);
    for (const l of links) {
      mutations.push({
        entityType: 'knowledge_link',
        entityKey: l.id,
        op: 'upsert',
        payload: {
          id: l.id,
          source: l.source,
          target: l.target,
          sourceCourse: l.source_course,
          targetCourse: l.target_course,
          relation: l.relation,
          note: l.note,
          updatedAt: Number(l.updated_at),
        },
        updatedAt: Number(l.updated_at),
      });
    }
  }

  const did = cleanStr(deviceId, 80) || 'local-adopt';
  let adopted = 0;
  let lastCursor = currentSeq(database, dst);
  const allConflicts = [];
  for (let i = 0; i < mutations.length; i += MAX_BATCH_MUTATIONS) {
    const chunk = mutations.slice(i, i + MAX_BATCH_MUTATIONS);
    const pushRes = pushMutations(dst, {
      deviceId: did,
      deviceName: 'Local Standalone Merge',
      platform: 'local',
      mutations: chunk,
    });
    if (!pushRes.ok) return pushRes;
    adopted += pushRes.results.filter((r) => r.ok && r.status !== 'no_op').length;
    lastCursor = pushRes.cursor;
    if (pushRes.conflicts?.length) allConflicts.push(...pushRes.conflicts);
  }

  userStore.recordAuditLog?.({
    uid: dst,
    action: 'sync_local_adopted',
    detail: `from=${src.slice(0, 24)}, adopted=${adopted}, conflicts=${allConflicts.length}`,
    deviceId: did,
  });

  return {
    ok: true,
    adopted,
    total: mutations.length,
    cursor: lastCursor,
    conflicts: allConflicts,
  };
}

module.exports = {
  ENTITY_TYPES,
  MAX_ENTITY_BYTES,
  MAX_BATCH_MUTATIONS,
  MAX_USER_QUOTA_BYTES,
  resetCourse,
  captureLiveUserState,
  applySyncedEntityToLiveState,
  recordLiveMutation,
  getSyncStatus,
  pullChanges,
  pushMutations,
  exchangeSync,
  listConflicts,
  resolveConflict,
  exportUserSyncBundle,
  importUserSyncBundle,
  adoptLocalData,
};
