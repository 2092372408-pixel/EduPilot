/* 学习天数打卡与日程规划存储（SQLite 持久化 + 跨端冲突无损合并） */
'use strict';

const crypto = require('crypto');
const sessionStore = require('./sessionStore');

let tableReady = false;

function db() {
  const database = sessionStore.init();
  if (!tableReady) {
    database.exec(`
      CREATE TABLE IF NOT EXISTS study_planner (
        uid          TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        updated_at   INTEGER NOT NULL
      );
    `);
    tableReady = true;
  }
  return database;
}

function cleanUid(uid) {
  const raw = String(uid || 'default').trim();
  const prefix = raw.includes('@') ? raw.split('@')[0] : raw;
  return (prefix || 'default').slice(0, 120);
}

function formatDateKey(d = new Date()) {
  const dt = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(dt.getTime())) return new Date().toISOString().slice(0, 10);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseDateKey(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || '').trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(d.getTime()) || formatDateKey(d) !== m[0]) return null;
  return d;
}

function addDays(dateObj, delta) {
  const d = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
  d.setDate(d.getDate() + delta);
  return d;
}

function toMs(ts, fallback = 0) {
  if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) return Math.floor(ts);
  if (typeof ts === 'string' && ts.trim()) {
    const p = Date.parse(ts);
    if (Number.isFinite(p) && p > 0) return p;
    const n = Number(ts);
    if (Number.isFinite(n) && n > 0) return Math.floor(n);
  }
  return fallback;
}

function clampInt(val, min, max, fallback) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizeTask(t) {
  if (!t || typeof t !== 'object') return null;
  const id = String(t.id || '').trim().slice(0, 80) || ('plan-' + crypto.randomBytes(6).toString('hex'));
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(t.date || '')) ? String(t.date) : formatDateKey();
  const startTime = /^\d{2}:\d{2}$/.test(String(t.startTime || '')) ? String(t.startTime) : '19:30';
  const durationMin = clampInt(t.durationMin, 5, 360, 30);
  const title = String(t.title || '').trim().replace(/\s+/g, ' ').slice(0, 120);
  if (!title && !t.deleted) return null;
  const courseId = String(t.courseId || '').trim().slice(0, 80);
  const tag = String(t.tag || 'learn').trim().slice(0, 24) || 'learn';
  const done = Boolean(t.done);
  const deleted = Boolean(t.deleted);
  const updatedAt = toMs(t.updatedAt, Date.now());
  return { id, date, startTime, durationMin, title, courseId, tag, done, deleted, updatedAt };
}

function normalizeStudyDay(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const minutes = clampInt(entry.minutes, 0, 1440, 0);
  const sessions = clampInt(entry.sessions, 0, 200, 0);
  const checkedIn = Boolean(entry.checkedIn || minutes > 0 || sessions > 0);
  const updatedAt = toMs(entry.updatedAt, Date.now());
  return { minutes, sessions, checkedIn, updatedAt };
}

function normalizePlanner(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const dailyGoalMinutes = clampInt(src.dailyGoalMinutes, 10, 480, 45);
  const studyDays = {};
  if (src.studyDays && typeof src.studyDays === 'object') {
    const keys = Object.keys(src.studyDays).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort().slice(-365);
    for (const k of keys) {
      const norm = normalizeStudyDay(src.studyDays[k]);
      if (norm && (norm.checkedIn || norm.minutes > 0 || norm.sessions > 0)) {
        studyDays[k] = norm;
      }
    }
  }
  const taskMap = new Map();
  if (Array.isArray(src.tasks)) {
    for (const item of src.tasks) {
      const norm = normalizeTask(item);
      if (!norm) continue;
      const prev = taskMap.get(norm.id);
      if (!prev || norm.updatedAt >= prev.updatedAt) {
        taskMap.set(norm.id, norm);
      }
    }
  }
  const tasks = Array.from(taskMap.values())
    .sort((a, b) => (a.date === b.date ? a.startTime.localeCompare(b.startTime) : a.date.localeCompare(b.date)))
    .slice(-300);

  return {
    dailyGoalMinutes,
    studyDays,
    tasks,
    updatedAt: src.updatedAt ? new Date(toMs(src.updatedAt, Date.now())).toISOString() : new Date().toISOString(),
  };
}

function mergePlannerPayloads(localRaw, remoteRaw) {
  const local = normalizePlanner(localRaw);
  const remote = normalizePlanner(remoteRaw);
  const localTs = toMs(local.updatedAt, 0);
  const remoteTs = toMs(remote.updatedAt, 0);

  const dailyGoalMinutes = localTs >= remoteTs ? local.dailyGoalMinutes : remote.dailyGoalMinutes;

  const studyDays = {};
  const allDates = new Set([...Object.keys(remote.studyDays), ...Object.keys(local.studyDays)]);
  for (const dateKey of [...allDates].sort().slice(-365)) {
    const a = remote.studyDays[dateKey];
    const b = local.studyDays[dateKey];
    if (a && !b) studyDays[dateKey] = a;
    else if (!a && b) studyDays[dateKey] = b;
    else if (a && b) {
      studyDays[dateKey] = {
        minutes: Math.max(a.minutes || 0, b.minutes || 0),
        sessions: Math.max(a.sessions || 0, b.sessions || 0),
        checkedIn: Boolean(a.checkedIn || b.checkedIn),
        updatedAt: Math.max(a.updatedAt || 0, b.updatedAt || 0),
      };
    }
  }

  const taskMap = new Map();
  for (const t of [...remote.tasks, ...local.tasks]) {
    const prev = taskMap.get(t.id);
    if (!prev || (t.updatedAt || 0) >= (prev.updatedAt || 0)) {
      taskMap.set(t.id, t);
    }
  }
  const tasks = Array.from(taskMap.values())
    .sort((a, b) => (a.date === b.date ? a.startTime.localeCompare(b.startTime) : a.date.localeCompare(b.date)))
    .slice(-300);

  return {
    dailyGoalMinutes,
    studyDays,
    tasks,
    updatedAt: new Date(Math.max(localTs, remoteTs)).toISOString(),
  };
}

function computePlannerStats(plannerRaw, nowDate = new Date()) {
  const planner = normalizePlanner(plannerRaw);
  if (!(nowDate instanceof Date) || Number.isNaN(nowDate.getTime())) nowDate = parseDateKey(nowDate) || new Date();
  const today = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const todayKey = formatDateKey(today);

  const activeDaysSet = new Set();
  for (const [k, v] of Object.entries(planner.studyDays)) {
    if (v && (v.checkedIn || v.minutes > 0 || v.sessions > 0)) activeDaysSet.add(k);
  }
  for (const t of planner.tasks) {
    if (!t.deleted && t.done && /^\d{4}-\d{2}-\d{2}$/.test(t.date)) {
      activeDaysSet.add(t.date);
    }
  }

  let currentStreak = 0;
  let cursor = activeDaysSet.has(todayKey) ? today : addDays(today, -1);
  while (activeDaysSet.has(formatDateKey(cursor))) {
    currentStreak += 1;
    cursor = addDays(cursor, -1);
  }

  const sortedDays = Array.from(activeDaysSet).sort();
  let longestStreak = 0;
  let run = 0;
  let prevDate = null;
  for (const dk of sortedDays) {
    const dt = parseDateKey(dk);
    if (!dt) continue;
    if (prevDate && Math.round((dt - prevDate) / 86400000) === 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
    prevDate = dt;
  }

  const weekdayLabelsZh = ['日', '一', '二', '三', '四', '五', '六'];
  const dow = today.getDay();
  const mondayOffset = dow === 0 ? -6 : 1 - dow;
  const weekStart = addDays(today, mondayOffset);
  const weekDays = [];
  for (let i = 0; i < 7; i += 1) {
    const d = addDays(weekStart, i);
    const dk = formatDateKey(d);
    const dayInfo = planner.studyDays[dk] || { minutes: 0, sessions: 0, checkedIn: false };
    const dayTasks = planner.tasks.filter((t) => !t.deleted && t.date === dk);
    weekDays.push({
      date: dk,
      dayNum: d.getDate(),
      weekdayZh: weekdayLabelsZh[d.getDay()],
      isToday: dk === todayKey,
      checkedIn: activeDaysSet.has(dk),
      minutes: dayInfo.minutes || 0,
      taskCount: dayTasks.length,
      doneCount: dayTasks.filter((t) => t.done).length,
    });
  }

  const heatmap28 = [];
  for (let i = 27; i >= 0; i -= 1) {
    const d = addDays(today, -i);
    const dk = formatDateKey(d);
    const dayInfo = planner.studyDays[dk] || { minutes: 0, sessions: 0, checkedIn: false };
    const active = activeDaysSet.has(dk);
    const mins = dayInfo.minutes || (active ? 20 : 0);
    const level = !active ? 0 : (mins >= planner.dailyGoalMinutes ? 3 : (mins >= 20 ? 2 : 1));
    heatmap28.push({ date: dk, minutes: dayInfo.minutes || 0, active, level });
  }

  const todayEntry = planner.studyDays[todayKey] || { minutes: 0, sessions: 0, checkedIn: false };
  const todayTasks = planner.tasks.filter((t) => !t.deleted && t.date === todayKey);

  return {
    currentStreak,
    longestStreak,
    totalStudyDays: activeDaysSet.size,
    todayKey,
    todayMinutes: todayEntry.minutes || 0,
    todayCheckedIn: activeDaysSet.has(todayKey),
    todayTasksDone: todayTasks.filter((t) => t.done).length,
    todayTasksTotal: todayTasks.length,
    dailyGoalMinutes: planner.dailyGoalMinutes,
    weekDays,
    heatmap28,
  };
}

function readPlanner(uid) {
  const key = cleanUid(uid);
  const database = db();
  const row = database.prepare('SELECT payload_json FROM study_planner WHERE uid = ?').get(key);
  if (!row) return null;
  try {
    return normalizePlanner(JSON.parse(row.payload_json));
  } catch (_) {
    return null;
  }
}

function getPlanner(uid) {
  return readPlanner(uid) || normalizePlanner({});
}

function savePlanner(uid, payload, { replace = false } = {}) {
  const key = cleanUid(uid);
  const database = db();
  const current = replace ? null : readPlanner(key);
  const next = current ? mergePlannerPayloads(payload, current) : normalizePlanner(payload);
  const now = Date.now();
  database.prepare(`
    INSERT INTO study_planner (uid, payload_json, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(uid) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at
  `).run(key, JSON.stringify(next), now);
  return next;
}

function recordCheckIn(uid, { date } = {}) {
  const key = cleanUid(uid);
  const current = getPlanner(key);
  const dk = /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) ? String(date) : formatDateKey();
  const prev = current.studyDays[dk] || { minutes: 0, sessions: 0, checkedIn: false };
  if (prev.checkedIn) return current;
  const next = normalizePlanner({
    ...current,
    studyDays: {
      ...current.studyDays,
      [dk]: {
        minutes: prev.minutes || 0,
        sessions: (prev.sessions || 0) + 1,
        checkedIn: true,
        updatedAt: Date.now(),
      },
    },
    updatedAt: new Date().toISOString(),
  });
  return savePlanner(key, next, { replace: true });
}

function recordActiveMinutes(uid, { date, deltaMinutes = 1 } = {}) {
  const key = cleanUid(uid);
  const current = getPlanner(key);
  const dk = /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) ? String(date) : formatDateKey();
  const prev = current.studyDays[dk] || { minutes: 0, sessions: 0, checkedIn: false };
  const addMin = clampInt(deltaMinutes, 1, 30, 1);
  const nextMinutes = Math.min(1440, (prev.minutes || 0) + addMin);
  const next = normalizePlanner({
    ...current,
    studyDays: {
      ...current.studyDays,
      [dk]: {
        minutes: nextMinutes,
        sessions: Math.max(1, prev.sessions || 0),
        checkedIn: Boolean(prev.checkedIn || nextMinutes >= 1),
        updatedAt: Date.now(),
      },
    },
    updatedAt: new Date().toISOString(),
  });
  return savePlanner(key, next, { replace: true });
}

module.exports = {
  readPlanner,
  getPlanner,
  savePlanner,
  recordCheckIn,
  recordActiveMinutes,
  normalizePlanner,
  mergePlannerPayloads,
  computePlannerStats,
  formatDateKey,
};
