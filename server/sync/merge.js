/**
 * server/sync/merge.js — 离线冲突合并与三路语义融合引擎（零外部依赖）
 * ----------------------------------------------------------------------------
 * 面向双向增量云同步：
 *   - 原型污染防御（recursive strip of __proto__ / constructor / prototype）
 *   - 规范化序列化与 SHA-256 校验和（用于幂等比对、防抖与备份完整性校验）
 *   - 7 类实体的语义级合并 / 三路文本合并 / 并发冲突检测
 *   - 冲突解决策略执行（keep_local / keep_remote / merge_both / custom）
 */

'use strict';

const crypto = require('crypto');

const ENTITY_TYPES = Object.freeze([
  'profile',
  'course_learning',
  'conversation',
  'knowledge_note',
  'knowledge_link',
  'memory_item',
  'preferences',
]);

const ENTITY_TYPE_SET = new Set(ENTITY_TYPES);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_SANITIZE_DEPTH = 16;

const PHASE_RANK = Object.freeze({
  not_started: 0,
  preview: 1,
  learning: 2,
  reviewing: 3,
  mastered: 4,
});

function sanitizeSyncValue(value, depth = 0) {
  if (depth > MAX_SANITIZE_DEPTH) return null;
  if (value === null || value === undefined) return value ?? null;
  const t = typeof value;
  if (t === 'string' || t === 'boolean') return value;
  if (t === 'number') return Number.isFinite(value) ? value : null;
  if (t !== 'object') return null;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeSyncValue(item, depth + 1));
  }
  const out = {};
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    out[key] = sanitizeSyncValue(value[key], depth + 1);
  }
  return out;
}

function stableSortValue(value) {
  if (value === null || value === undefined || typeof value !== 'object') return value ?? null;
  if (Array.isArray(value)) return value.map(stableSortValue);
  const out = {};
  for (const key of Object.keys(value).sort()) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    const v = value[key];
    if (v === undefined) continue;
    out[key] = stableSortValue(v);
  }
  return out;
}

function canonicalJSON(value) {
  return JSON.stringify(stableSortValue(sanitizeSyncValue(value)));
}

function computeChecksum(payload) {
  return crypto.createHash('sha256').update(canonicalJSON(payload ?? null)).digest('hex');
}

function toMs(ts) {
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  if (typeof ts === 'string' && ts.trim()) {
    const parsed = Date.parse(ts);
    if (Number.isFinite(parsed)) return parsed;
    const num = Number(ts);
    if (Number.isFinite(num)) return num;
  }
  return 0;
}

function deepEqual(a, b) {
  return canonicalJSON(a) === canonicalJSON(b);
}

function uniqueStringList(a = [], b = [], maxItems = 64) {
  const seen = new Set();
  const out = [];
  for (const src of [a, b]) {
    if (!Array.isArray(src)) continue;
    for (const item of src) {
      const s = typeof item === 'string' ? item.trim() : String(item || '').trim();
      if (!s || seen.has(s)) continue;
      seen.add(s);
      out.push(s);
      if (out.length >= maxItems) return out;
    }
  }
  return out;
}

function mergeThreeWayScalar(baseVal, localVal, remoteVal, localTs, remoteTs) {
  if (deepEqual(localVal, remoteVal)) return { value: localVal, changed: false };
  if (baseVal !== undefined) {
    const localChanged = !deepEqual(localVal, baseVal);
    const remoteChanged = !deepEqual(remoteVal, baseVal);
    if (localChanged && !remoteChanged) return { value: localVal, changed: true };
    if (!localChanged && remoteChanged) return { value: remoteVal, changed: true };
  }
  return { value: localTs >= remoteTs ? localVal : remoteVal, changed: true };
}

function mergeProfile(base, local, remote, localTs, remoteTs) {
  const b = base && typeof base === 'object' ? base : {};
  const l = local && typeof local === 'object' ? local : {};
  const r = remote && typeof remote === 'object' ? remote : {};
  const changedFields = [];

  const merged = {};
  for (const key of ['nickname', 'avatar', 'bio']) {
    const res = mergeThreeWayScalar(b[key], l[key], r[key], localTs, remoteTs);
    merged[key] = res.value ?? '';
    if (res.changed) changedFields.push(key);
  }

  // Preferences: per-key 3-way merge
  const bp = b.preferences && typeof b.preferences === 'object' ? b.preferences : {};
  const lp = l.preferences && typeof l.preferences === 'object' ? l.preferences : {};
  const rp = r.preferences && typeof r.preferences === 'object' ? r.preferences : {};
  const prefKeys = new Set([...Object.keys(bp), ...Object.keys(lp), ...Object.keys(rp)]);
  const mergedPrefs = {};
  for (const pk of prefKeys) {
    if (FORBIDDEN_KEYS.has(pk)) continue;
    const res = mergeThreeWayScalar(bp[pk], lp[pk], rp[pk], localTs, remoteTs);
    if (res.value !== undefined) mergedPrefs[pk] = res.value;
    if (res.changed && !changedFields.includes('preferences')) changedFields.push('preferences');
  }
  merged.preferences = mergedPrefs;

  // Portrait: monotonic/additive merge
  const lpo = l.portrait && typeof l.portrait === 'object' ? l.portrait : {};
  const rpo = r.portrait && typeof r.portrait === 'object' ? r.portrait : {};
  const lPoTs = toMs(lpo.updatedAt) || localTs;
  const rPoTs = toMs(rpo.updatedAt) || remoteTs;
  const newerPortrait = lPoTs >= rPoTs ? lpo : rpo;
  const taskKeys = new Set([
    ...Object.keys(lpo.recentTaskTypes || {}),
    ...Object.keys(rpo.recentTaskTypes || {}),
  ]);
  const mergedTasks = {};
  for (const tk of taskKeys) {
    if (FORBIDDEN_KEYS.has(tk)) continue;
    mergedTasks[tk] = Math.max(
      Number(lpo.recentTaskTypes?.[tk]) || 0,
      Number(rpo.recentTaskTypes?.[tk]) || 0
    );
  }
  merged.portrait = {
    inferredLevel: newerPortrait.inferredLevel ?? (lPoTs >= rPoTs ? rpo.inferredLevel : lpo.inferredLevel) ?? null,
    levelScore: Number.isFinite(Number(newerPortrait.levelScore)) ? Number(newerPortrait.levelScore) : 0.55,
    turnsObserved: Math.max(Number(lpo.turnsObserved) || 0, Number(rpo.turnsObserved) || 0),
    communicationSignals: uniqueStringList(lpo.communicationSignals, rpo.communicationSignals, 8),
    strongTopics: uniqueStringList(lpo.strongTopics, rpo.strongTopics, 8),
    focusAreas: uniqueStringList(lpo.focusAreas, rpo.focusAreas, 6),
    recentTaskTypes: mergedTasks,
    updatedAt: new Date(Math.max(lPoTs, rPoTs, Date.now())).toISOString(),
  };

  merged.updatedAt = new Date(Math.max(toMs(l.updatedAt), toMs(r.updatedAt), localTs, remoteTs)).toISOString();
  const status = deepEqual(merged, r) ? (deepEqual(l, r) ? 'no_op' : 'fast_forward') : 'auto_merged';
  return { status, merged, deleted: false, changedFields, conflict: null };
}

function latestLearningActivityMs(learning) {
  if (!learning || typeof learning !== 'object') return 0;
  let maxMs = toMs(learning.updatedAt);
  for (const rec of Object.values(learning.kps || {})) {
    if (!rec || typeof rec !== 'object') continue;
    maxMs = Math.max(maxMs, toMs(rec.lastActivity), toMs(rec.assessment?.at), toMs(rec.review?.lastReviewAt));
  }
  return maxMs;
}

function dedupByKey(listA = [], listB = [], keyFn, tombstoneSet = null) {
  const map = new Map();
  for (const arr of [listA, listB]) {
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const key = keyFn(item);
      if (!key) continue;
      if (tombstoneSet && item.id && tombstoneSet.has(item.id)) continue;
      if (!map.has(key)) map.set(key, item);
      else {
        const prev = map.get(key);
        if (toMs(item.at) > toMs(prev.at)) map.set(key, item);
      }
    }
  }
  return [...map.values()].sort((x, y) => toMs(x.at) - toMs(y.at));
}

function earliestTimestamp(a, b) {
  if (a && b) return toMs(a) <= toMs(b) ? a : b;
  return a || b || null;
}

function latestTimestamp(a, b) {
  if (a && b) return toMs(a) >= toMs(b) ? a : b;
  return a || b || null;
}

function mergeCourseLearning(base, local, remote, localTs, remoteTs) {
  const l = local && typeof local === 'object' ? local : {};
  const r = remote && typeof remote === 'object' ? remote : {};

  // Explicit reset check: if one side reset the course AFTER the other side's latest activity, respect the reset
  const lReset = toMs(l.resetAt);
  const rReset = toMs(r.resetAt);
  const lAct = latestLearningActivityMs(l);
  const rAct = latestLearningActivityMs(r);
  if (lReset > rAct && lReset >= rReset) {
    return { status: 'fast_forward', merged: l, deleted: false, changedFields: ['resetAt'], conflict: null };
  }
  if (rReset > lAct && rReset > lReset) {
    return { status: 'no_op', merged: r, deleted: false, changedFields: [], conflict: null };
  }

  const deletedMistakeIds = new Set(uniqueStringList(l.deletedMistakeIds, r.deletedMistakeIds, 500));
  const kpIds = new Set([...Object.keys(l.kps || {}), ...Object.keys(r.kps || {})]);
  const mergedKps = {};
  const changedFields = [];

  for (const kpId of kpIds) {
    if (FORBIDDEN_KEYS.has(kpId)) continue;
    const lk = l.kps?.[kpId];
    const rk = r.kps?.[kpId];
    if (lk && !rk) {
      mergedKps[kpId] = lk;
      changedFields.push(`kps.${kpId}`);
      continue;
    }
    if (!lk && rk) {
      mergedKps[kpId] = rk;
      continue;
    }
    if (deepEqual(lk, rk)) {
      mergedKps[kpId] = lk;
      continue;
    }

    const lRank = PHASE_RANK[lk.phase] ?? 0;
    const rRank = PHASE_RANK[rk.phase] ?? 0;
    const mergedHistory = dedupByKey(
      lk.quizHistory,
      rk.quizHistory,
      (h) => h.id || `${h.at || ''}|${h.question || ''}|${h.userAnswer || ''}`,
      deletedMistakeIds
    );
    const mergedPractice = dedupByKey(
      lk.practiceEvidence,
      rk.practiceEvidence,
      (e) => e.id || `${e.kind || ''}|${e.at || ''}|${e.correct}`
    );
    const mergedTransfer = dedupByKey(
      lk.transferEvidence,
      rk.transferEvidence,
      (e) => e.id || `${e.taskId || ''}|${e.attempt || ''}|${e.at || ''}`
    );

    const histCorrect = mergedHistory.filter((h) => h.correct === true).length;
    const quizTotal = Math.max(Number(lk.quizTotal) || 0, Number(rk.quizTotal) || 0, mergedHistory.length);
    const quizCorrect = Math.min(
      quizTotal,
      Math.max(Number(lk.quizCorrect) || 0, Number(rk.quizCorrect) || 0, histCorrect)
    );

    // Checks
    const lChecks = lk.checks || {};
    const rChecks = rk.checks || {};
    const checks = {
      preview: earliestTimestamp(lChecks.preview, rChecks.preview),
      learn: earliestTimestamp(lChecks.learn, rChecks.learn),
      review: latestTimestamp(lChecks.review, rChecks.review),
    };

    // Assessment: prefer passed review assessment, otherwise latest
    let assessment = null;
    if (lk.assessment && rk.assessment) {
      const lPass = lk.assessment.passed === true && lk.assessment.mode === 'review';
      const rPass = rk.assessment.passed === true && rk.assessment.mode === 'review';
      if (lPass && !rPass) {
        assessment = toMs(rk.assessment.invalidatedAt) > toMs(lk.assessment.at) ? rk.assessment : lk.assessment;
      } else if (rPass && !lPass) {
        assessment = toMs(lk.assessment.invalidatedAt) > toMs(rk.assessment.at) ? lk.assessment : rk.assessment;
      } else {
        assessment = toMs(lk.assessment.at) >= toMs(rk.assessment.at) ? lk.assessment : rk.assessment;
      }
    } else {
      assessment = lk.assessment || rk.assessment || null;
    }

    // Review scheduling
    let review = null;
    if (lk.review || rk.review) {
      const lr = lk.review || {};
      const rr = rk.review || {};
      const intervalDays = Math.max(Number(lr.intervalDays) || 0, Number(rr.intervalDays) || 0);
      const lastReviewAt = latestTimestamp(lr.lastReviewAt, rr.lastReviewAt);
      const dueAt = toMs(lr.lastReviewAt) >= toMs(rr.lastReviewAt)
        ? (lr.dueAt || rr.dueAt || null)
        : (rr.dueAt || lr.dueAt || null);
      review = { intervalDays, dueAt, lastReviewAt };
    }

    let phase = lRank >= rRank ? lk.phase : rk.phase;
    if (assessment?.passed === false && phase === 'mastered' && toMs(assessment.invalidatedAt) >= toMs(checks.review)) {
      phase = 'reviewing';
    } else if (assessment?.passed === true && checks.review) {
      phase = 'mastered';
    }

    mergedKps[kpId] = {
      ...((toMs(lk.lastActivity) >= toMs(rk.lastActivity)) ? rk : lk),
      ...((toMs(lk.lastActivity) >= toMs(rk.lastActivity)) ? lk : rk),
      phase,
      quizTotal,
      quizCorrect,
      checks,
      assessment,
      review,
      quizHistory: mergedHistory,
      answeredQuestions: uniqueStringList(lk.answeredQuestions, rk.answeredQuestions, 300),
      painPoints: uniqueStringList(lk.painPoints, rk.painPoints, 40),
      ...(mergedPractice.length ? { practiceEvidence: mergedPractice } : {}),
      ...(mergedTransfer.length ? { transferEvidence: mergedTransfer } : {}),
      lastActivity: latestTimestamp(lk.lastActivity, rk.lastActivity),
    };
    changedFields.push(`kps.${kpId}`);
  }

  // Quizzes in progress
  const mergedQuizzes = { ...(r.quizzes || {}), ...(l.quizzes || {}) };
  for (const qk of Object.keys(mergedQuizzes)) {
    if (FORBIDDEN_KEYS.has(qk)) { delete mergedQuizzes[qk]; continue; }
    const lq = l.quizzes?.[qk];
    const rq = r.quizzes?.[qk];
    if (lq && rq) {
      const lAns = Array.isArray(lq.answers) ? lq.answers.length : 0;
      const rAns = Array.isArray(rq.answers) ? rq.answers.length : 0;
      if (lAns !== rAns) mergedQuizzes[qk] = lAns >= rAns ? lq : rq;
      else mergedQuizzes[qk] = toMs(lq.updatedAt) >= toMs(rq.updatedAt) ? lq : rq;
    }
  }

  // Exam attempts union
  let mergedExam = null;
  if (l.exam || r.exam) {
    const le = l.exam || {};
    const re = r.exam || {};
    const attempts = dedupByKey(
      le.attempts,
      re.attempts,
      (a) => a.id || a.attemptId || `${a.startedAt || ''}|${a.submittedAt || ''}`
    );
    const active = toMs(le.active?.startedAt) >= toMs(re.active?.startedAt)
      ? (le.active || re.active || null)
      : (re.active || le.active || null);
    mergedExam = { ...re, ...le, attempts, active };
  }

  const newerIsLocal = lAct >= rAct || (lAct === rAct && localTs >= remoteTs);
  const merged = {
    progressVersion: Math.max(Number(l.progressVersion) || 3, Number(r.progressVersion) || 3),
    kps: mergedKps,
    quizzes: mergedQuizzes,
    currentQuiz: newerIsLocal ? (l.currentQuiz ?? r.currentQuiz ?? null) : (r.currentQuiz ?? l.currentQuiz ?? null),
    currentQuizIndex: newerIsLocal ? (l.currentQuizIndex ?? 0) : (r.currentQuizIndex ?? 0),
    currentKpId: newerIsLocal ? (l.currentKpId || r.currentKpId || null) : (r.currentKpId || l.currentKpId || null),
    ...(mergedExam ? { exam: mergedExam } : {}),
    ...(deletedMistakeIds.size ? { deletedMistakeIds: [...deletedMistakeIds] } : {}),
    ...(lReset || rReset ? { resetAt: new Date(Math.max(lReset, rReset)).toISOString() } : {}),
    updatedAt: new Date(Math.max(lAct, rAct, localTs, remoteTs)).toISOString(),
  };

  const status = deepEqual(merged, r) ? (deepEqual(l, r) ? 'no_op' : 'fast_forward') : 'auto_merged';
  return { status, merged, deleted: false, changedFields, conflict: null };
}

function msgFingerprint(m) {
  if (!m || typeof m !== 'object') return '';
  if (m.id) return `id:${m.id}`;
  const hash = crypto.createHash('sha1').update(String(m.content || '')).digest('hex').slice(0, 12);
  return `${m.turn || 0}:${m.role || 'user'}:${hash}`;
}

function mergeConversation(base, local, remote, localTs, remoteTs) {
  const b = base && typeof base === 'object' ? base : {};
  const l = local && typeof local === 'object' ? local : {};
  const r = remote && typeof remote === 'object' ? remote : {};
  const lm = Array.isArray(l.messages) ? l.messages : [];
  const rm = Array.isArray(r.messages) ? r.messages : [];

  const lKeys = lm.map(msgFingerprint);
  const rKeys = rm.map(msgFingerprint);
  const isPrefix = (shorter, longer) =>
    shorter.length <= longer.length && shorter.every((k, idx) => k === longer[idx]);

  let mergedMessages;
  if (isPrefix(rKeys, lKeys)) {
    mergedMessages = lm;
  } else if (isPrefix(lKeys, rKeys)) {
    mergedMessages = rm;
  } else {
    const map = new Map();
    for (const [idx, m] of rm.entries()) {
      const k = msgFingerprint(m);
      if (k && !map.has(k)) map.set(k, { msg: m, order: toMs(m.at) || (Number(m.turn) || 0) * 1000 + idx });
    }
    for (const [idx, m] of lm.entries()) {
      const k = msgFingerprint(m);
      if (k && !map.has(k)) map.set(k, { msg: m, order: toMs(m.at) || (Number(m.turn) || 0) * 1000 + idx + 0.5 });
    }
    mergedMessages = [...map.values()].sort((x, y) => x.order - y.order).map((x) => x.msg);
  }

  const titleRes = mergeThreeWayScalar(b.title, l.title, r.title, localTs, remoteTs);
  const webRes = mergeThreeWayScalar(b.webMode, l.webMode, r.webMode, localTs, remoteTs);
  const summaryRes = mergeThreeWayScalar(b.summary, l.summary, r.summary, localTs, remoteTs);

  const merged = {
    id: l.id || r.id || '',
    activeCourseId: l.activeCourseId || r.activeCourseId || 'python-intro',
    title: titleRes.value || '',
    webMode: webRes.value || 'auto',
    summary: summaryRes.value ?? null,
    turnCount: Math.max(Number(l.turnCount) || 0, Number(r.turnCount) || 0, Math.floor(mergedMessages.length / 2)),
    messages: mergedMessages,
    updatedAt: new Date(Math.max(toMs(l.updatedAt), toMs(r.updatedAt), localTs, remoteTs)).toISOString(),
  };

  const status = deepEqual(merged, r) ? (deepEqual(l, r) ? 'no_op' : 'fast_forward') : 'auto_merged';
  return { status, merged, deleted: false, changedFields: ['messages'], conflict: null };
}

function buildCombinedNoteText(localText, remoteText, localTs, remoteTs) {
  const lt = String(localText || '').trim();
  const rt = String(remoteText || '').trim();
  if (!lt) return rt;
  if (!rt) return lt;
  if (lt === rt) return lt;
  const lLabel = localTs ? new Date(localTs).toISOString().slice(0, 16).replace('T', ' ') : '本地设备';
  const rLabel = remoteTs ? new Date(remoteTs).toISOString().slice(0, 16).replace('T', ' ') : '云端版本';
  return `${lt}\n\n--- [云端同步合并 · ${rLabel}] ---\n${rt}\n--- [本地记录 · ${lLabel}] ---`;
}

function mergeKnowledgeNote({ entityKey, base, local, remote, localDeleted, remoteDeleted, localTs, remoteTs }) {
  const bText = base && typeof base === 'object' ? String(base.text ?? '') : null;
  const lText = local && typeof local === 'object' ? String(local.text ?? '') : '';
  const rText = remote && typeof remote === 'object' ? String(remote.text ?? '') : '';

  // Delete vs Delete
  if (localDeleted && remoteDeleted) {
    return { status: 'no_op', merged: null, deleted: true, changedFields: [], conflict: null };
  }

  // Delete vs Edit
  if (localDeleted !== remoteDeleted) {
    if (localDeleted && !remoteDeleted) {
      if (base && bText === rText) {
        return { status: 'fast_forward', merged: null, deleted: true, changedFields: ['deleted'], conflict: null };
      }
      if (localTs >= remoteTs && !base) {
        return { status: 'fast_forward', merged: null, deleted: true, changedFields: ['deleted'], conflict: null };
      }
      return {
        status: 'conflict',
        merged: remote,
        deleted: false,
        changedFields: ['deleted', 'text'],
        conflict: {
          entityType: 'knowledge_note',
          entityKey,
          reason: 'delete_vs_edit',
          base: base || null,
          local: null,
          remote,
          combinedPreview: remote,
        },
      };
    }
    // !localDeleted && remoteDeleted
    if (base && bText === lText) {
      return { status: 'no_op', merged: null, deleted: true, changedFields: [], conflict: null };
    }
    return {
      status: 'conflict',
      merged: remote,
      deleted: true,
      changedFields: ['deleted', 'text'],
      conflict: {
        entityType: 'knowledge_note',
        entityKey,
        reason: 'edit_vs_delete',
        base: base || null,
        local,
        remote: null,
        combinedPreview: local,
      },
    };
  }

  // Both alive
  if (lText === rText) {
    const newer = localTs >= remoteTs ? local : remote;
    return {
      status: deepEqual(newer, remote) ? 'no_op' : 'fast_forward',
      merged: newer,
      deleted: false,
      changedFields: [],
      conflict: null,
    };
  }

  if (base !== null && base !== undefined) {
    const localChanged = lText !== bText;
    const remoteChanged = rText !== bText;
    if (localChanged && !remoteChanged) {
      return { status: 'fast_forward', merged: local, deleted: false, changedFields: ['text'], conflict: null };
    }
    if (!localChanged && remoteChanged) {
      return { status: 'no_op', merged: remote, deleted: false, changedFields: [], conflict: null };
    }
  }

  // Both sides edited divergently -> true conflict!
  const combined = {
    ...(remote || {}),
    ...(local || {}),
    nodeId: local?.nodeId || remote?.nodeId || entityKey,
    courseId: local?.courseId || remote?.courseId || '',
    text: buildCombinedNoteText(lText, rText, localTs, remoteTs),
    updatedAt: Math.max(localTs, remoteTs, Date.now()),
  };
  return {
    status: 'conflict',
    merged: remote,
    deleted: false,
    changedFields: ['text'],
    conflict: {
      entityType: 'knowledge_note',
      entityKey,
      reason: 'both_modified_note',
      base: base || null,
      local,
      remote,
      combinedPreview: combined,
    },
  };
}

function mergeKnowledgeLink({ entityKey, base, local, remote, localDeleted, remoteDeleted, localTs, remoteTs }) {
  if (localDeleted && remoteDeleted) {
    return { status: 'no_op', merged: null, deleted: true, changedFields: [], conflict: null };
  }
  if (localDeleted !== remoteDeleted) {
    if (localDeleted && localTs >= remoteTs) {
      return { status: 'fast_forward', merged: null, deleted: true, changedFields: ['deleted'], conflict: null };
    }
    if (remoteDeleted && remoteTs > localTs) {
      return { status: 'no_op', merged: null, deleted: true, changedFields: [], conflict: null };
    }
    const winner = localDeleted ? remote : local;
    return { status: 'auto_merged', merged: winner, deleted: false, changedFields: ['note'], conflict: null };
  }

  const l = local && typeof local === 'object' ? local : {};
  const r = remote && typeof remote === 'object' ? remote : {};
  if (deepEqual(l, r)) return { status: 'no_op', merged: r, deleted: false, changedFields: [], conflict: null };

  const bNote = base && typeof base === 'object' ? String(base.note || '') : null;
  const lNote = String(l.note || '');
  const rNote = String(r.note || '');
  if (bNote !== null && lNote !== bNote && rNote !== bNote && lNote !== rNote) {
    return {
      status: 'conflict',
      merged: r,
      deleted: false,
      changedFields: ['note'],
      conflict: {
        entityType: 'knowledge_link',
        entityKey,
        reason: 'both_modified_link_note',
        base: base || null,
        local: l,
        remote: r,
        combinedPreview: {
          ...r,
          ...l,
          note: `${lNote} | ${rNote}`.slice(0, 500),
          updatedAt: Math.max(localTs, remoteTs, Date.now()),
        },
      },
    };
  }

  const winner = localTs >= remoteTs ? l : r;
  return {
    status: deepEqual(winner, r) ? 'no_op' : 'fast_forward',
    merged: winner,
    deleted: false,
    changedFields: ['note'],
    conflict: null,
  };
}

function mergeMemoryItem(base, local, remote, localDeleted, remoteDeleted, localTs, remoteTs) {
  if (localDeleted && remoteDeleted) return { status: 'no_op', merged: null, deleted: true, changedFields: [], conflict: null };
  if (localDeleted !== remoteDeleted) {
    const deleteWins = localDeleted ? localTs >= remoteTs : remoteTs > localTs;
    return deleteWins
      ? { status: localDeleted ? 'fast_forward' : 'no_op', merged: null, deleted: true, changedFields: ['deleted'], conflict: null }
      : { status: localDeleted ? 'no_op' : 'auto_merged', merged: localDeleted ? remote : local, deleted: false, changedFields: [], conflict: null };
  }

  const l = local && typeof local === 'object' ? local : {};
  const r = remote && typeof remote === 'object' ? remote : {};
  if (deepEqual(l, r)) return { status: 'no_op', merged: r, deleted: false, changedFields: [], conflict: null };

  // Archival memory item
  if (l.kind === 'archival' || r.kind === 'archival' || l.type || r.type) {
    const lVer = Number(l.version) || 1;
    const rVer = Number(r.version) || 1;
    const winner = lVer !== rVer ? (lVer > rVer ? l : r) : (localTs >= remoteTs ? l : r);
    const invalidAt = l.invalid_at || r.invalid_at || null;
    const statusField = (l.status === 'superseded' || r.status === 'superseded' || invalidAt) ? 'superseded' : (winner.status || 'active');
    const merged = {
      ...winner,
      hits: Math.max(Number(l.hits) || 0, Number(r.hits) || 0),
      version: Math.max(lVer, rVer),
      invalid_at: invalidAt,
      status: statusField,
      updated_at: Math.max(Number(l.updated_at) || 0, Number(r.updated_at) || 0, localTs, remoteTs),
    };
    return { status: 'auto_merged', merged, deleted: false, changedFields: ['hits', 'status'], conflict: null };
  }

  // Core block
  const winner = localTs >= remoteTs ? l : r;
  return {
    status: deepEqual(winner, r) ? 'no_op' : 'fast_forward',
    merged: winner,
    deleted: false,
    changedFields: ['value'],
    conflict: null,
  };
}

function mergePlannerSyncPayload(local, remote) {
  const l = local && typeof local === 'object' ? local : {};
  const r = remote && typeof remote === 'object' ? remote : {};
  const localTs = toMs(l.updatedAt);
  const remoteTs = toMs(r.updatedAt);
  const dailyGoalMinutes = localTs >= remoteTs ? (Number(l.dailyGoalMinutes) || Number(r.dailyGoalMinutes) || 45) : (Number(r.dailyGoalMinutes) || Number(l.dailyGoalMinutes) || 45);
  const studyDays = {};
  const rDays = r.studyDays && typeof r.studyDays === 'object' ? r.studyDays : {};
  const lDays = l.studyDays && typeof l.studyDays === 'object' ? l.studyDays : {};
  for (const dk of new Set([...Object.keys(rDays), ...Object.keys(lDays)])) {
    const a = rDays[dk];
    const b = lDays[dk];
    if (a && !b) studyDays[dk] = a;
    else if (!a && b) studyDays[dk] = b;
    else if (a && b) {
      studyDays[dk] = {
        minutes: Math.max(Number(a.minutes) || 0, Number(b.minutes) || 0),
        sessions: Math.max(Number(a.sessions) || 0, Number(b.sessions) || 0),
        checkedIn: Boolean(a.checkedIn || b.checkedIn),
        updatedAt: Math.max(toMs(a.updatedAt), toMs(b.updatedAt)),
      };
    }
  }
  const taskMap = new Map();
  for (const t of [...(Array.isArray(r.tasks) ? r.tasks : []), ...(Array.isArray(l.tasks) ? l.tasks : [])]) {
    if (!t || typeof t !== 'object' || !t.id) continue;
    const prev = taskMap.get(t.id);
    if (!prev || toMs(t.updatedAt) >= toMs(prev.updatedAt)) taskMap.set(t.id, t);
  }
  const merged = {
    dailyGoalMinutes,
    studyDays,
    tasks: Array.from(taskMap.values()).slice(-300),
    updatedAt: new Date(Math.max(localTs, remoteTs, Date.now())).toISOString(),
  };
  const status = deepEqual(merged, r) ? (deepEqual(l, r) ? 'no_op' : 'fast_forward') : 'auto_merged';
  return { status, merged, deleted: false, changedFields: ['studyDays', 'tasks'], conflict: null };
}

function mergePreferences(base, local, remote, localTs, remoteTs) {
  const b = base && typeof base === 'object' ? base : {};
  const l = local && typeof local === 'object' ? local : {};
  const r = remote && typeof remote === 'object' ? remote : {};
  if (('tasks' in l || 'studyDays' in l) || ('tasks' in r || 'studyDays' in r)) {
    return mergePlannerSyncPayload(l, r);
  }
  const lFieldTs = l.fieldUpdatedAt && typeof l.fieldUpdatedAt === 'object' ? l.fieldUpdatedAt : {};
  const rFieldTs = r.fieldUpdatedAt && typeof r.fieldUpdatedAt === 'object' ? r.fieldUpdatedAt : {};
  const keys = new Set([...Object.keys(l), ...Object.keys(r)]);
  keys.delete('fieldUpdatedAt');
  keys.delete('updatedAt');

  const merged = {};
  const mergedFieldTs = {};
  const changedFields = [];
  for (const k of keys) {
    if (FORBIDDEN_KEYS.has(k)) continue;
    const lt = toMs(lFieldTs[k]) || localTs;
    const rt = toMs(rFieldTs[k]) || remoteTs;
    if (k in l && !(k in r)) {
      merged[k] = l[k];
      mergedFieldTs[k] = lt;
      changedFields.push(k);
    } else if (!(k in l) && k in r) {
      merged[k] = r[k];
      mergedFieldTs[k] = rt;
    } else if (deepEqual(l[k], r[k])) {
      merged[k] = l[k];
      mergedFieldTs[k] = Math.max(lt, rt);
    } else {
      const pickLocal = (b[k] !== undefined && deepEqual(r[k], b[k]) && !deepEqual(l[k], b[k]))
        ? true
        : (b[k] !== undefined && deepEqual(l[k], b[k]) && !deepEqual(r[k], b[k]))
          ? false
          : lt >= rt;
      merged[k] = pickLocal ? l[k] : r[k];
      mergedFieldTs[k] = pickLocal ? lt : rt;
      if (pickLocal) changedFields.push(k);
    }
  }
  merged.fieldUpdatedAt = mergedFieldTs;
  merged.updatedAt = new Date(Math.max(toMs(l.updatedAt), toMs(r.updatedAt), localTs, remoteTs)).toISOString();
  const status = deepEqual(merged, r) ? (deepEqual(l, r) ? 'no_op' : 'fast_forward') : 'auto_merged';
  return { status, merged, deleted: false, changedFields, conflict: null };
}

function mergeEntity({
  entityType,
  entityKey,
  base = null,
  local = null,
  remote = null,
  localDeleted = false,
  remoteDeleted = false,
  localUpdatedAt = 0,
  remoteUpdatedAt = 0,
} = {}) {
  const cleanBase = base == null ? null : sanitizeSyncValue(base);
  const cleanLocal = local == null ? null : sanitizeSyncValue(local);
  const cleanRemote = remote == null ? null : sanitizeSyncValue(remote);
  const localTs = toMs(localUpdatedAt) || toMs(cleanLocal?.updatedAt) || toMs(cleanLocal?.updated_at) || Date.now();
  const remoteTs = toMs(remoteUpdatedAt) || toMs(cleanRemote?.updatedAt) || toMs(cleanRemote?.updated_at) || 0;

  if (!cleanRemote && !remoteDeleted) {
    if (localDeleted) return { status: 'no_op', merged: null, deleted: true, changedFields: [], conflict: null };
    return { status: 'fast_forward', merged: cleanLocal, deleted: false, changedFields: ['*'], conflict: null };
  }

  switch (entityType) {
    case 'profile':
      return mergeProfile(cleanBase, cleanLocal, cleanRemote, localTs, remoteTs);
    case 'course_learning':
      return mergeCourseLearning(cleanBase, cleanLocal, cleanRemote, localTs, remoteTs);
    case 'conversation':
      return mergeConversation(cleanBase, cleanLocal, cleanRemote, localTs, remoteTs);
    case 'knowledge_note':
      return mergeKnowledgeNote({ entityKey, base: cleanBase, local: cleanLocal, remote: cleanRemote, localDeleted, remoteDeleted, localTs, remoteTs });
    case 'knowledge_link':
      return mergeKnowledgeLink({ entityKey, base: cleanBase, local: cleanLocal, remote: cleanRemote, localDeleted, remoteDeleted, localTs, remoteTs });
    case 'memory_item':
      return mergeMemoryItem(cleanBase, cleanLocal, cleanRemote, localDeleted, remoteDeleted, localTs, remoteTs);
    case 'preferences':
      return mergePreferences(cleanBase, cleanLocal, cleanRemote, localTs, remoteTs);
    default: {
      if (localDeleted && remoteDeleted) return { status: 'no_op', merged: null, deleted: true, changedFields: [], conflict: null };
      const pickLocal = localTs >= remoteTs;
      return {
        status: pickLocal ? 'fast_forward' : 'no_op',
        merged: pickLocal ? (localDeleted ? null : cleanLocal) : (remoteDeleted ? null : cleanRemote),
        deleted: pickLocal ? !!localDeleted : !!remoteDeleted,
        changedFields: pickLocal ? ['*'] : [],
        conflict: null,
      };
    }
  }
}

function resolveConflictStrategy({ conflict, strategy, customPayload } = {}) {
  const local = conflict?.local ?? null;
  const remote = conflict?.remote ?? null;
  const preview = conflict?.preview ?? conflict?.combinedPreview ?? null;
  switch (strategy) {
    case 'keep_local':
      return local == null
        ? { ok: true, deleted: true, payload: null }
        : { ok: true, deleted: false, payload: sanitizeSyncValue(local) };
    case 'keep_remote':
      return remote == null
        ? { ok: true, deleted: true, payload: null }
        : { ok: true, deleted: false, payload: sanitizeSyncValue(remote) };
    case 'merge_both': {
      if (preview && typeof preview === 'object') {
        return { ok: true, deleted: false, payload: sanitizeSyncValue(preview) };
      }
      if (local && remote && typeof local === 'object' && typeof remote === 'object') {
        if (conflict?.entityType === 'knowledge_note') {
          return {
            ok: true,
            deleted: false,
            payload: sanitizeSyncValue({
              ...remote,
              ...local,
              text: buildCombinedNoteText(local.text, remote.text, conflict.localUpdatedAt, conflict.remoteUpdatedAt),
              updatedAt: Date.now(),
            }),
          };
        }
        return { ok: true, deleted: false, payload: sanitizeSyncValue({ ...remote, ...local, updatedAt: Date.now() }) };
      }
      return { ok: true, deleted: !(local || remote), payload: sanitizeSyncValue(local || remote || null) };
    }
    case 'custom': {
      if (customPayload === null) return { ok: true, deleted: true, payload: null };
      if (!customPayload || typeof customPayload !== 'object' || Array.isArray(customPayload)) {
        return { ok: false, error: '自定义合并结果必须为对象或 null' };
      }
      return { ok: true, deleted: false, payload: sanitizeSyncValue(customPayload) };
    }
    default:
      return { ok: false, error: '不支持的冲突解决策略（支持 keep_local / keep_remote / merge_both / custom）' };
  }
}

module.exports = {
  ENTITY_TYPES,
  ENTITY_TYPE_SET,
  sanitizeSyncValue,
  canonicalJSON,
  computeChecksum,
  mergeEntity,
  resolveConflictStrategy,
};
