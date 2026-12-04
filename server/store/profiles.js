/* 用户档案与实时学习画像（昵称/头像/学习偏好/实时画像）：按 uid 持久化到 data/profiles.json
 * uid = 会话 id 的 @ 前缀（localStorage eduowl_uid 或云端登录 uid）
 * 用途：Agent 系统提示注入专业度/语气/表达规范/实时画像，页面头部与资料卡展示编辑
 */
const fs = require('fs');
const path = require('path');

const FILE = process.env.EDUOWL_PROFILE_FILE || path.join(__dirname, '..', '..', 'data', 'profiles.json');
const AVATARS = new Set([
  'mist', 'ice', 'sage', 'sand', 'rose', 'lavender', 'slate', 'edupilot',
  'ink', 'cobalt', 'emerald', 'amber', 'violet',
]);
const DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]{16,90000}$/;

const LEVELS = new Set(['auto', 'beginner', 'intermediate', 'advanced']);
const TONES = new Set(['professional', 'friendly', 'strict']);
const STYLES = new Set(['concise', 'balanced', 'detailed']);
const EMOJI_POLICIES = new Set(['none', 'minimal']);
const ANALOGY_MODES = new Set(['auto', 'rare', 'often']);

const DEFAULT_PREFERENCES = Object.freeze({
  level: 'auto',
  tone: 'professional',
  style: 'balanced',
  emojiPolicy: 'none',
  analogyMode: 'auto',
  background: '',
});

function defaultPortrait() {
  return {
    inferredLevel: null,
    levelScore: 0.55,
    turnsObserved: 0,
    communicationSignals: [],
    strongTopics: [],
    focusAreas: [],
    recentTaskTypes: {},
    updatedAt: null,
  };
}

let cache = null; // { uid: { nickname, avatar, bio, preferences, portrait, updatedAt } }

function ensureLoaded() {
  if (cache) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(FILE, 'utf8')) || {};
  } catch (_) {
    cache = {};
  }
  return cache;
}

function saveCache(map) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(map, null, 2), 'utf8');
  cache = map;
}

function normalizePreferences(raw, prev) {
  const base = { ...DEFAULT_PREFERENCES, ...(prev && typeof prev === 'object' ? prev : {}) };
  if (!raw || typeof raw !== 'object') return base;
  if (LEVELS.has(raw.level)) base.level = raw.level;
  if (TONES.has(raw.tone)) base.tone = raw.tone;
  if (STYLES.has(raw.style)) base.style = raw.style;
  if (EMOJI_POLICIES.has(raw.emojiPolicy)) base.emojiPolicy = raw.emojiPolicy;
  if (ANALOGY_MODES.has(raw.analogyMode)) base.analogyMode = raw.analogyMode;
  if (raw.background !== undefined) {
    base.background = String(raw.background || '').trim().replace(/\s+/g, ' ').slice(0, 120);
  }
  return base;
}

function normalizeStringList(list, maxItems = 8, maxLen = 80) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const s = String(item || '').trim().replace(/\s+/g, ' ').slice(0, maxLen);
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}

function normalizePortrait(raw, prev) {
  const base = { ...defaultPortrait(), ...(prev && typeof prev === 'object' ? prev : {}) };
  if (!raw || typeof raw !== 'object') raw = {};
  const level = raw.inferredLevel ?? base.inferredLevel;
  const score = Number(raw.levelScore ?? base.levelScore);
  const turns = Number(raw.turnsObserved ?? base.turnsObserved);
  const taskCounts = {};
  const srcCounts = raw.recentTaskTypes && typeof raw.recentTaskTypes === 'object' ? raw.recentTaskTypes : base.recentTaskTypes;
  if (srcCounts && typeof srcCounts === 'object') {
    for (const [k, v] of Object.entries(srcCounts)) {
      const key = String(k || '').trim().slice(0, 40);
      const val = Number(v);
      if (key && Number.isFinite(val) && val >= 0) taskCounts[key] = Math.floor(val);
    }
  }
  return {
    inferredLevel: ['beginner', 'intermediate', 'advanced'].includes(level) ? level : null,
    levelScore: Number.isFinite(score) ? Math.min(1, Math.max(0, Number(score.toFixed(3)))) : 0.55,
    turnsObserved: Number.isFinite(turns) && turns >= 0 ? Math.floor(turns) : 0,
    communicationSignals: normalizeStringList(raw.communicationSignals ?? base.communicationSignals, 8, 80),
    strongTopics: normalizeStringList(raw.strongTopics ?? base.strongTopics, 8, 60),
    focusAreas: normalizeStringList(raw.focusAreas ?? base.focusAreas, 6, 60),
    recentTaskTypes: taskCounts,
    updatedAt: raw.updatedAt ?? base.updatedAt ?? null,
  };
}

function normalizeProfile(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const rawAvatar = String(entry.avatar || '').trim();
  const avatar = AVATARS.has(rawAvatar) || DATA_IMAGE_RE.test(rawAvatar) ? rawAvatar : 'mist';
  return {
    nickname: String(entry.nickname || '').trim().replace(/\s+/g, ' ').slice(0, 20),
    avatar,
    bio: String(entry.bio || '').trim().replace(/\s+/g, ' ').slice(0, 60),
    preferences: normalizePreferences(entry.preferences, null),
    portrait: normalizePortrait(entry.portrait, null),
    updatedAt: entry.updatedAt || null,
  };
}

/** 解析会话/请求中的 uid（@ 前缀；无 @ 视为整串——兼容旧格式本地 uid） */
function uidOf(sessionIdOrUid) {
  const s = String(sessionIdOrUid || '');
  const idx = s.indexOf('@');
  return (idx >= 0 ? s.slice(0, idx) : s).trim().slice(0, 60) || null;
}

/** 取用户档案；无则 null */
function getProfile(uidKey) {
  const uid = uidOf(uidKey);
  if (!uid) return null;
  const raw = ensureLoaded()[uid];
  return raw ? normalizeProfile(raw) : null;
}

/** 始终返回规范化档案（未显式保存前提供系统默认画像与偏好） */
function getOrDefaultProfile(uidKey) {
  return getProfile(uidKey) || {
    nickname: '',
    avatar: 'mist',
    bio: '',
    preferences: { ...DEFAULT_PREFERENCES },
    portrait: defaultPortrait(),
    updatedAt: null,
  };
}

/** 昵称（无档案返回 ''） */
function nicknameOf(uidKey) {
  const p = getProfile(uidKey);
  return (p && p.nickname) || '';
}

/** 设置/更新档案（校验昵称、头像、学习签名、偏好设置与画像重置） */
function setProfile(uidKey, data = {}) {
  const uid = uidOf(uidKey);
  if (!uid) return { ok: false, error: '缺少用户标识' };
  const map = ensureLoaded();
  const prev = normalizeProfile(map[uid]) || getOrDefaultProfile(uid);

  let nickname = prev.nickname;
  if (data.nickname !== undefined) {
    const cleaned = String(data.nickname || '').trim().replace(/\s+/g, ' ').slice(0, 20);
    if (!cleaned) return { ok: false, error: '昵称不能为空（1~20 字）' };
    nickname = cleaned;
  } else if (!nickname) {
    nickname = '学习者';
  }

  let avatar = prev.avatar || 'mist';
  if (data.avatar !== undefined) {
    const rawAvatar = String(data.avatar || '').trim();
    avatar = AVATARS.has(rawAvatar) || DATA_IMAGE_RE.test(rawAvatar) ? rawAvatar : 'mist';
  }
  const bio = data.bio !== undefined ? String(data.bio || '').trim().replace(/\s+/g, ' ').slice(0, 60) : (prev.bio || '');
  const preferences = normalizePreferences(data.preferences, prev.preferences);
  const portrait = data.resetPortrait === true
    ? defaultPortrait()
    : normalizePortrait(data.portrait, prev.portrait);

  const next = {
    nickname,
    avatar,
    bio,
    preferences,
    portrait,
    updatedAt: new Date().toISOString(),
  };
  map[uid] = next;
  try {
    saveCache(map);
  } catch (e) {
    return { ok: false, error: '档案保存失败: ' + e.message };
  }
  return { ok: true, profile: next };
}

/** 实时更新画像字段（不影响现有昵称/头像；支持同轮写入显式偏好纠偏） */
function updatePortrait(uidKey, mutatorOrPatch) {
  const uid = uidOf(uidKey);
  if (!uid) return null;
  const map = ensureLoaded();
  const prev = normalizeProfile(map[uid]) || getOrDefaultProfile(uid);
  const draft = {
    preferences: { ...prev.preferences },
    portrait: {
      ...prev.portrait,
      communicationSignals: [...(prev.portrait.communicationSignals || [])],
      strongTopics: [...(prev.portrait.strongTopics || [])],
      focusAreas: [...(prev.portrait.focusAreas || [])],
      recentTaskTypes: { ...(prev.portrait.recentTaskTypes || {}) },
    },
  };
  if (typeof mutatorOrPatch === 'function') {
    mutatorOrPatch(draft, prev);
  } else if (mutatorOrPatch && typeof mutatorOrPatch === 'object') {
    if (mutatorOrPatch.preferences) Object.assign(draft.preferences, mutatorOrPatch.preferences);
    if (mutatorOrPatch.portrait) Object.assign(draft.portrait, mutatorOrPatch.portrait);
  }
  const next = {
    nickname: prev.nickname,
    avatar: prev.avatar || 'mist',
    bio: prev.bio || '',
    preferences: normalizePreferences(draft.preferences, prev.preferences),
    portrait: normalizePortrait({ ...draft.portrait, updatedAt: new Date().toISOString() }, prev.portrait),
    updatedAt: prev.updatedAt || new Date().toISOString(),
  };
  map[uid] = next;
  try {
    saveCache(map);
  } catch (e) {
    console.warn('[profile] 画像更新落盘失败:', e.message);
  }
  return next;
}

function resetPortrait(uidKey) {
  return setProfile(uidKey, { resetPortrait: true });
}

module.exports = {
  getProfile,
  getOrDefaultProfile,
  setProfile,
  updatePortrait,
  resetPortrait,
  nicknameOf,
  uidOf,
  DEFAULT_PREFERENCES,
  AVATARS: [...AVATARS],
};
