/**
 * index.js — 服务入口（零依赖，仅用 Node 原生 http）
 * ------------------------------------------------------------
 * 运行：node server/index.js        （默认端口 8787，可用 PORT 环境变量覆盖）
 *
 * 路由：
 *   GET  /              静态页面（public/）
 *   POST /api/chat      发送消息 { sessionId, message } → Agent 响应
 *   POST /api/chat/stream   SSE 流式：event tool/delta/done
 *   GET  /api/course    课程大纲 + 学习进度（前端初始化）
 *   GET  /api/learning-home  个人学习主页（跨课程进度与技能）
 *   GET  /api/session/:id   Agent 内部状态（调试面板）
 *   GET  /api/health    运行模式与版本信息
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
require('./env');
const storage = require('./cloud-storage');
if (storage.cloud) process.env.MEMORY_ENABLED = 'off';
const agent = require('./agent/core');
const dreaming = require('./agent/dreaming');
const llm = require('./agent/llm');
const personalModel = require('./agent/personal-model');
const llmConfig = require('./agent/llmconfig'); // LLM 接入配置（平台预设/模型发现/热写入）
const webConfig = require('./agent/webconfig'); // 当前模型的原生联网能力
const logger = require('./store/logger');
const profileStore = require('./store/profiles'); // 用户档案（本地身份：昵称/头像/学习画像）
const plannerStore = require('./store/plannerStore');
const learnerProfile = require('./agent/learner-profile');
const runner = require('./coding/runner');
const problemsModule = require('./coding/problems');
const grader = require('./coding/grader');
const learningLab = require('./agent/learning-lab');
const practiceAssistant = require('./agent/practice-assistant');
const harness = require('./harness/runtime');
const knowledge = require('./knowledge');
const learningHome = require('./learning-home');
const courseLifecycle = require('./course-lifecycle');
const { course, findKnowledgePoint } = require('./data/course');
const courseEn = require('./data/course_en');
const kbUpload = require('./kb/upload');
const courseRegistry = require('./kb/course-registry');
const kbSearch = require('./kb/search');
const exam = require('./exam');  // 期末大实践（混合卷：选择题 + 代码实践题）
const sessionStore = require('./store/sessionStore');
const userStore = require('./store/userStore');
const oauth = require('./oauth');
const attachmentStore = require('./store/attachmentStore');
const alerts = require('./alerts');
const metrics = require('./metrics');
const mailer = require('./mailer');
const syncEngine = require('./sync');
const mcp = require('./mcp/bridge'); // MCP 工具来源（启动时拉起 mcp.servers.json 中的 Server）
const auth = require('./auth');
const { createDesktopLifecycle } = require('./desktop-lifecycle');

const PORT = process.env.PORT || 8787;
const HOST = process.env.HOST || '127.0.0.1';
const desktopMode = process.env.EDUPILOT_DESKTOP === '1' && auth.isLoopbackAddress(HOST);
let activeRequests = 0;
const desktop = desktopMode ? createDesktopLifecycle({ onIdle: stopDesktop }) : null;
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const instanceFile = process.env.EDUPILOT_INSTANCE_FILE || (process.env.EDUOWL_DB
  ? `${process.env.EDUOWL_DB}.instance`
  : path.join(__dirname, '..', '.edupilot-instance'));
if (!fs.existsSync(instanceFile)) {
  try { fs.writeFileSync(instanceFile, crypto.randomUUID(), { flag: 'wx', mode: 0o600 }); }
  catch (e) { if (e.code !== 'EEXIST') throw e; }
}
const installationId = fs.readFileSync(instanceFile, 'utf8').trim();

// 本机开发保持免令牌；非回环监听必须显式配置令牌，避免误把学习/代码执行接口暴露出去。
if ((HOST === '0.0.0.0' || HOST === '::' || !auth.isLoopbackAddress(HOST)) && !auth.configuredAdminToken()) {
  throw new Error('监听非本机地址时必须设置 EDUOWL_ADMIN_TOKEN 或 EDUOWL_AUTH_TOKEN');
}

/**
 * 进程级异常兜底：任何未捕获异常/未处理的 Promise 拒绝都留下痕迹，
 * 避免服务"静默半死"。未捕获异常后进程状态不再可信 → 记录后退出，交由进程管理器拉起。
 */
process.on('unhandledRejection', (reason) => {
  const msg = reason && reason.stack ? reason.stack : String(reason);
  console.error('[unhandledRejection]', msg);
  try { alerts.recordAlert({ severity: 'error', category: 'system', code: 'UNHANDLED_REJECTION', message: msg.slice(0, 300) }); } catch (_) {}
});
process.on('uncaughtException', (err) => {
  const msg = err && err.stack ? err.stack : String(err);
  console.error('[uncaughtException]', msg);
  try { alerts.recordAlert({ severity: 'error', category: 'system', code: 'UNCAUGHT_EXCEPTION', message: msg.slice(0, 300) }); } catch (_) {}
  process.exit(1);
});

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

/** 通用安全响应头（本地应用也不应让浏览器嗅探内容类型/被外站内嵌） */
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'no-referrer',
  'X-Permitted-Cross-Domain-Policies': 'none',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

/**
 * 是否来自本机回环（含 IPv6 映射写法）。
 * 用于守护"能读改 API Key"的配置接口：服务可能被用户改成 0.0.0.0 暴露到局域网，
 * 此时若无此校验，同网段任何人都能读到/覆盖密钥。
 */


function translateBuiltinCourse(courseObj, url) {
  const lang = url.searchParams.get('lang');
  if (lang === 'en' && courseObj && courseObj.id === 'python-intro') {
    return courseEn.course;
  }
  return courseObj;
}

function pickCourse(url) {
  const lang = url.searchParams.get('lang');
  return lang === 'en' ? courseEn.course : course;
}

function isLoopback(req) {
  return auth.isLoopbackAddress(req.socket && req.socket.remoteAddress);
}

// Secret-management endpoints are available locally, or remotely after the
// service-level token has already authenticated the request. The latter is
// required for Docker, where the host browser appears as a bridge address.
function canManageSecrets(req) {
  return isLoopback(req) || !!auth.configuredAdminToken();
}

// 仅当显式配置 TRUST_PROXY=1（部署在可信反向代理之后）时才信任 X-Forwarded-For，
// 否则一律使用 TCP 对端地址，避免客户端伪造请求头绕过限流 / 污染审计日志。
function clientIp(req) {
  const peer = String(req?.socket?.remoteAddress || 'unknown');
  if (process.env.TRUST_PROXY !== '1') return peer;
  const parts = String(req?.headers?.['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
  // 取最右侧一跳（由可信代理追加），而不是客户端可随意填写的最左侧值
  const fwd = parts[parts.length - 1];
  return (fwd && fwd.length <= 64 ? fwd : peer);
}

function sendRateLimited(res, rl) {
  const body = JSON.stringify(locale.display({ ok: false, code: 'rate_limited', error: rl.error, retryAfterSec: rl.retryAfterSec }));
  res.writeHead(429, { 'Content-Type': 'application/json; charset=utf-8', 'Retry-After': String(rl.retryAfterSec || 30), ...SECURITY_HEADERS });
  res.end(body);
}

function requireApiAuth(req, res) {
  const result = auth.authenticate(req, { installId: installationId, host: HOST });
  if (result.ok) return result;
  res.writeHead(401, {
    'Content-Type': 'application/json; charset=utf-8',
    ...auth.challengeHeaders(),
    ...SECURITY_HEADERS,
  });
  res.end(JSON.stringify({ ok: false, authRequired: true, error: locale.translate('请先登录后再继续操作（需要有效会话或 API Token）') }));
  return null;
}

function requireAdmin(req, res, authInfo) {
  const cloud = auth.isCloudAuthEnabled(HOST);
  if (!cloud && isLoopback(req)) return true;
  if (authInfo?.ok && authInfo.role === 'admin') return true;
  alerts.recordAlert({
    severity: 'warn',
    category: 'auth',
    code: 'ADMIN_FORBIDDEN',
    message: `拒绝非管理员访问后台/敏感配置接口（ip=${clientIp(req)}）`,
  });
  sendJSON(res, 403, { ok: false, code: 'admin_required', error: '该操作仅限管理员执行，请使用管理员口令登录' });
  return false;
}

function requireScopeAccess(res, authInfo, sessionIdOrUid) {
  if (!auth.isCloudAuthEnabled(HOST)) return true;
  if (auth.isOwnedByLearner(authInfo, sessionIdOrUid)) return true;
  alerts.recordAlert({
    severity: 'warn',
    category: 'auth',
    code: 'SCOPE_FORBIDDEN',
    message: `用户 ${authInfo?.user?.username || authInfo?.user?.uid || 'unknown'} 尝试越权访问会话 ${String(sessionIdOrUid || '').slice(0, 60)}`,
  });
  sendJSON(res, 403, { ok: false, code: 'forbidden', error: '无权访问其他用户的学习记录' });
  return false;
}

function requireAuthenticatedUser(req, res, authInfo) {
  if (authInfo?.ok && authInfo.user?.uid && authInfo.via !== 'local') return authInfo.user;
  sendJSON(res, 401, {
    ok: false,
    authRequired: true,
    code: 'login_required_for_sync',
    error: '请先登录账号以启用云同步与账号安全功能',
  });
  return null;
}

function inferDeviceName(req, bodyDeviceName) {
  const explicit = String(bodyDeviceName || '').trim().slice(0, 80);
  if (explicit) return explicit;
  const ua = String(req?.headers?.['user-agent'] || '');
  const os = /Windows/i.test(ua) ? 'Windows'
    : /Macintosh|Mac OS/i.test(ua) ? 'macOS'
      : /Android/i.test(ua) ? 'Android'
        : /iPhone|iPad/i.test(ua) ? 'iOS'
          : /Linux/i.test(ua) ? 'Linux' : 'Desktop';
  const browser = /Edg\//i.test(ua) ? 'Edge'
    : /Chrome\//i.test(ua) ? 'Chrome'
      : /Firefox\//i.test(ua) ? 'Firefox'
        : /Safari\//i.test(ua) ? 'Safari'
          : /Electron/i.test(ua) ? 'Orikite Desktop' : 'Browser';
  return `${os} · ${browser}`;
}

function buildGuestCatalog(url) {
  const builtin = pickCourse(url);
  const codingProblems = {};
  const quizzes = {};
  const graphNodes = [
    { id: `course:${builtin.id}`, kind: 'course', title: builtin.title, courseId: builtin.id, parent: null },
  ];
  const graphEdges = [];
  const chapters = builtin.chapters || [];
  for (const ch of chapters) {
    const chNodeId = `chapter:${builtin.id}:${ch.id}`;
    graphNodes.push({ id: chNodeId, kind: 'chapter', title: ch.title, courseId: builtin.id, parent: `course:${builtin.id}` });
    graphEdges.push({ id: `contains:${chNodeId}`, source: `course:${builtin.id}`, target: chNodeId, relation: 'contains', note: '' });
    for (const kp of ch.knowledgePoints || []) {
      codingProblems[kp.id] = problemsModule.getProblems(kp.id).map(({ id, title }) => ({ id, title }));
      quizzes[kp.id] = (kp.quiz || []).map(({ q }) => ({ q }));
      const kpNodeId = `concept:${builtin.id}:${kp.id}`;
      graphNodes.push({
        id: kpNodeId,
        kind: 'concept',
        title: kp.title,
        summary: kp.summary || '',
        keyPoints: kp.keyPoints || [],
        courseId: builtin.id,
        courseTitle: builtin.title,
        chapterId: ch.id,
        chapterTitle: ch.title,
        parent: chNodeId,
        kpId: kp.id,
        sources: kp.sources || [],
        progress: { status: 'not_started', quizTotal: 0, quizCorrect: 0, independentPassed: 0 },
        note: '',
      });
      graphEdges.push({ id: `contains:${kpNodeId}`, source: chNodeId, target: kpNodeId, relation: 'contains', note: '' });
    }
  }
  return {
    ok: true,
    guestMode: true,
    readOnly: true,
    course: { id: builtin.id, title: builtin.title, chapters: chapters.map(ch => ({
      id: ch.id, title: ch.title, knowledgePoints: ch.knowledgePoints.map(({ id, title }) => ({ id, title })),
    })) },
    courses: [{ id: builtin.id, title: builtin.title, description: builtin.description, source: 'builtin', chapterCount: chapters.length }],
    codingProblems,
    quizzes,
    graph: {
      ok: true,
      courses: [{ id: builtin.id, title: builtin.title }],
      nodes: graphNodes,
      edges: graphEdges,
      recommendations: chapters[0]?.knowledgePoints?.[0]
        ? [{ nodeId: `concept:${builtin.id}:${chapters[0].knowledgePoints[0].id}`, title: chapters[0].knowledgePoints[0].title, reason: locale.english() ? 'Start with the first topic' : '建议从第一章第一节开始体验' }]
        : [],
      summary: {
        concepts: graphNodes.filter((n) => n.kind === 'concept').length,
        totalConcepts: graphNodes.filter((n) => n.kind === 'concept').length,
        courses: 1,
        totalCourses: 1,
        reviewPassed: 0,
        reviewDue: 0,
        personalLinks: 0,
        truncated: false,
      },
      notice: locale.english()
        ? 'Read-only preview. Sign in to practice, take notes and save progress.'
        : '当前为只读预览。登录后可练习、记笔记和保存进度。',
    },
  };
}

function recordChatFailureAlert(err, sessionId) {
  const code = String(err?.code || '');
  const msg = String(err?.message || '请求失败');
  if (code.startsWith('WEB_SEARCH_')) {
    alerts.recordAlert({ severity: code === 'WEB_SEARCH_UNSUPPORTED' ? 'warn' : 'error', category: 'web_search', code, message: msg, sessionId });
  } else if (/timeout|超时|中断|fetch failed|ECONN|ENOTFOUND|network|socket/i.test(msg)) {
    alerts.recordAlert({ severity: 'error', category: 'network', code: code || 'NETWORK_ERROR', message: msg, sessionId });
  } else if (!/^(?:cancelled|invalid_request|invalid_session|attachment_)/.test(code)) {
    alerts.recordAlert({ severity: 'error', category: 'llm', code: code || 'LLM_FAILED', message: msg, sessionId });
  }
}

function sendJSON(res, code, data) {
  const body = JSON.stringify(locale.display(data));
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY_HEADERS });
  res.end(body);
}

/**
 * 动态课程两级大纲视图：章 → 节。
 * 与学习状态机同源（kp.id = registry.learningKey），前端可按 id 命中 learning.kps 渲染进度。
 * 有小结的章 → 每小结一个 kp；章无小结 → 整章一个 kp。
 */
function buildDynamicCourseView(dyn) {
  return courseRegistry.dynamicCourseView(dyn);
}

function readBody(req, { maxBytes = 1e6 } = {}) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let bytes = 0;
    let rejected = false;
    req.on('data', (c) => {
      if (rejected) return;
      bytes += c.length;
      if (bytes > maxBytes) {
        rejected = true;
        chunks.length = 0;
        reject(Object.assign(new Error(`请求内容超过大小上限（${Math.round(maxBytes / 1e6)} MB）`), { status: 413 }));
        req.resume(); // 丢弃剩余数据但保持连接可返回 413
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (rejected) return;
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        const body = raw ? JSON.parse(raw) : {};
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
        resolve(body);
      } catch {
        reject(Object.assign(new Error('请求内容必须是有效的 JSON 对象'), { status: 400 }));
      }
    });
    req.on('error', reject);
    req.on('aborted', () => reject(Object.assign(new Error('请求已中断'), { status: 400 })));
  });
}

/** 读二进制 body（文件上传用），上限 maxBytes，超限 reject */
function readRawBody(req, maxBytes = kbUpload.MAX_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let done = false;
    const fail = (msg, status) => {
      if (done) return;
      done = true;
      // 不立刻 destroy：先让上层把 413 响应写回，否则客户端只看到 connection reset，
      // 拿不到"文件超过上限"这条明确提示（上传大文件时体验最差的地方）。
      reject(Object.assign(new Error(msg), { status }));
    };
    req.on('data', (c) => {
      if (done) return;
      total += c.length;
      if (total > maxBytes) {
        const mb = (maxBytes / 1048576).toFixed(0);
        fail(`文件过大：超过 ${mb}MB 上限（当前 >${(total / 1048576).toFixed(1)}MB）。请压缩或拆分后重新上传`, 413);
        req.resume(); // 丢弃剩余数据，避免占住连接
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => { if (!done) { done = true; resolve(Buffer.concat(chunks)); } });
    req.on('error', (e) => { if (!done) { done = true; reject(e); } });
  });
}

const MOBILE_WWW_DIR = path.join(__dirname, '..', 'mobile', 'www');

/** 静态文件服务（防目录穿越） */
function serveStaticFrom(req, res, baseDir, relPath, { injectDesktop = false } = {}) {
  const rel = relPath === '' || relPath === '/' ? 'index.html' : relPath.replace(/^\/+/, '');
  const file = path.normalize(path.join(baseDir, rel));
  const relative = path.relative(baseDir, file);
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    res.writeHead(403, SECURITY_HEADERS); res.end('Forbidden'); return;
  }
  if (baseDir === PUBLIC_DIR && /^edupilot-(zh|en)\.mp4$/.test(rel)) {
    fs.stat(file, (err, stat) => {
      if (err) { res.writeHead(404, SECURITY_HEADERS); res.end(); return; }
      const size = stat.size;
      const match = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
      const start = match ? Number(match[1]) : 0;
      const end = match?.[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
      if (start > end) {
        res.writeHead(416, { ...SECURITY_HEADERS, 'Content-Range': 'bytes */' + size });
        res.end();
        return;
      }
      res.writeHead(match ? 206 : 200, {
        ...SECURITY_HEADERS, 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1, 'Cache-Control': 'public, max-age=3600',
        ...(match && { 'Content-Range': `bytes ${start}-${end}/${size}` }),
      });
      if (req.method === 'HEAD') { res.end(); return; }
      const stream = fs.createReadStream(file, { start, end });
      res.on('close', () => stream.destroy());
      stream.on('error', () => res.destroy()).pipe(res);
    });
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, SECURITY_HEADERS); res.end('Not Found'); return; }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
    });
    if (storage.cloud && path.extname(file) === '.html' && !['/privacy.html','/terms.html'].includes(relPath)) {
      const language = require('./regionLanguage')(clientIp(req));
      if (language) data = data.toString('utf8').replace('<html ', '<html data-auto-lang="' + language + '" ');
    }
    if (injectDesktop && desktop && path.extname(file) === '.html') {
      data = data.toString('utf8').replace('</head>', '<script src="/desktop-session.js" defer></script>\n</head>');
    }
    res.end(data);
  });
}

function serveStatic(req, res, urlPath) {
  serveStaticFrom(req, res, PUBLIC_DIR, urlPath === '/' ? 'index.html' : urlPath, { injectDesktop: true });
}

const locale = require('./locale');
function llmRequestFailure(error) {
  if (/^(?:HARNESS_|stale_|course_|scope_|run_|request_|action_|budget_|deadline_|cancelled|invalid_session|attachment_)/.test(error.code || '')) return error;
  const key = String(harness.configValue('LLM_API_KEY') || '').trim();
  const detail = String(error.message || '模型请求失败');
  const safe = key ? detail.split(key).join('[redacted]') : detail;
  const webError = /^WEB_SEARCH_/.test(error.code || '');
  const message = error.code === 'LLM_NOT_CONFIGURED' || error.code === 'LLM_REQUEST_FAILED' || webError
    ? safe
    : error.status ? llmConfig.friendlyError(error.status, safe)
      : /timeout|超时|中断/i.test(safe) ? safe
        : /fetch failed|ECONN|ENOTFOUND|network|socket|connection|connect|terminated/i.test(safe)
          ? '模型请求失败，请检查 API Key、服务地址和网络后重试。' : safe;
  return Object.assign(new Error(message), {
    code: error.code === 'LLM_NOT_CONFIGURED' || webError ? error.code : 'LLM_REQUEST_FAILED',
    status: error.code === 'LLM_NOT_CONFIGURED' ? 503 : webError ? (error.status || 502) : 502,
  });
}

function requestIdentity(value) {
  if (value == null) return crypto.randomUUID();
  if (typeof value !== 'string' || !/^[a-zA-Z0-9:_-]{8,120}$/.test(value)) {
    throw Object.assign(new Error('请求标识无效，请重新操作。'), { status: 400, code: 'invalid_request' });
  }
  return value;
}

function graphInputs(sessionId, lang, current) {
  const scope = agent.learningScopeId(sessionId);
  const owner = scope.includes('@') ? scope.slice(0, scope.indexOf('@')) : scope;
  const all = [lang === 'en' ? courseEn.course : course,
    ...courseRegistry.listDynamicCourses().map(meta => courseRegistry.dynamicCourseView(meta))];
  return all.map(view => {
    const saved = agent.sessions.get(owner + '@' + view.id)
      || (!scope.includes('@') && current?.activeCourseId === view.id ? current : null);
    return { course: view, learning: saved?.learning ? { kps: structuredClone(saved.learning.kps), currentKpId: saved.learning.currentKpId } : null };
  });
}
function isAllowedMobileOrigin(origin) {
  if (!origin) return false;
  const norm = String(origin).trim().toLowerCase();
  if (['capacitor://localhost', 'ionic://localhost', 'https://localhost', 'http://localhost'].includes(norm)) {
    return true;
  }
  const extra = String(process.env.EDUOWL_MOBILE_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return extra.includes(norm);
}

function isMobileClientRequest(req) {
  return String(req?.headers?.['x-edupilot-client'] || '').toLowerCase() === 'mobile';
}

function applyMobileCorsHeaders(req, res) {
  const origin = req?.headers?.origin;
  if (!isAllowedMobileOrigin(origin)) return false;
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Device-Id, X-Device-Name, X-EduPilot-Client, X-EduPilot-Lang, X-EduPilot-Uid, X-EduPilot-Model, X-EduPilot-Model-Version'
  );
  res.setHeader('Access-Control-Max-Age', '86400');
  return true;
}

function requireSameOrigin(req, res, pathname) {
  const isStateChanging = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  const isSensitiveRead = pathname.startsWith('/api/llm/') || pathname.startsWith('/api/web/') || pathname === '/api/logs';
  if (!isStateChanging && !isSensitiveRead) return true;
  if (isMobileClientRequest(req) && isAllowedMobileOrigin(req.headers.origin) && !req.headers.cookie) {
    return true;
  }
  const site = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (site && site !== 'same-origin' && site !== 'none') {
    alerts.recordAlert({ severity: 'warn', category: 'auth', code: 'CSRF_BLOCKED', message: `拦截跨站请求 ${req.method} ${pathname} (sec-fetch-site=${site})` });
    sendJSON(res, 403, { ok: false, error: locale.translate('已拒绝跨站请求（安全边界保护）'), code: 'cross_origin_forbidden' });
    return false;
  }
  const origin = req.headers.origin;
  if (origin) {
    try {
      const parsed = new URL(origin);
      const expectedHost = String(req.headers.host || '').toLowerCase();
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.host.toLowerCase() !== expectedHost) {
        alerts.recordAlert({ severity: 'warn', category: 'auth', code: 'CSRF_ORIGIN_MISMATCH', message: `拦截跨站来源 ${origin} → ${pathname}` });
        sendJSON(res, 403, { ok: false, error: locale.translate('已拒绝跨站来源请求（安全边界保护）'), code: 'cross_origin_forbidden' });
        return false;
      }
    } catch (_) {
      sendJSON(res, 403, { ok: false, error: locale.translate('无效的请求来源头'), code: 'cross_origin_forbidden' });
      return false;
    }
  }
  return true;
}

function safeDecodeParam(value) {
  try { return decodeURIComponent(value); }
  catch (_) { throw Object.assign(new Error('无效的 URL 编码参数'), { status: 400, code: 'invalid_request' }); }
}

function createOAuthSession(req, result) {
  if (!profileStore.getProfile(result.user.uid)) profileStore.setProfile(result.user.uid, { nickname: result.user.displayName, avatar: 'mist' });
  const sess = userStore.createUserSession({
    uid: result.user.uid, deviceId: result.deviceId, deviceName: result.deviceName,
    userAgent: req.headers['user-agent'], ip: clientIp(req),
  });
  const token = auth.signSession(result.user, installationId, { sid: sess.sid, tokenVersion: result.user.tokenVersion });
  userStore.recordAuditLog({ uid: result.user.uid, action: 'oauth_login', ip: clientIp(req), deviceId: result.deviceId });
  return { token, sid: sess.sid };
}

function cloudStoragePolicy(authInfo) {
  const cloud = storage.cloud;
  return {
    historyLimit: cloud ? storage.historyLimit : null,
    localNotes: cloud,
    allowAttachments: !cloud,
    ephemeralAttachments: attachmentStore.isEphemeralMode(),
    allowAvatarUpload: !cloud,
    allowKbUpload: !cloud,
  };
}

let lessonUploads = 0;
const server = http.createServer((req, res) => locale.runRequest(req, async () => {
  activeRequests++;
  metrics.observeRequest(req, res);
  try {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;
    const publicOnly = auth.isPublicRequest(req);
    if (publicOnly && (/^\/+(?:admin\.html|api\/(?:admin|llm|logs|mcp|sessions|desktop|course\/(?:rename|delete)))(?:\/|$)/i.test(p)
        || (p.endsWith('/login.html') && url.searchParams.get('mode') === 'admin'))) {
      sendJSON(res, 404, { ok: false, error: 'Not Found' });
      return;
    }
    if (p.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
      applyMobileCorsHeaders(req, res);
      if (req.method === 'OPTIONS') {
        if (isAllowedMobileOrigin(req.headers.origin)) {
          res.writeHead(204, SECURITY_HEADERS);
          res.end();
        } else {
          sendJSON(res, 403, { ok: false, error: locale.translate('已拒绝跨站来源请求（安全边界保护）'), code: 'cross_origin_forbidden' });
        }
        return;
      }
    }
    if (p.startsWith('/api/') && !requireSameOrigin(req, res, p)) return;

    if (/^\/api\/auth\/oauth\/callback\/(google|microsoft)$/.test(p) && req.method === 'GET') {
      try {
        const confirmation = await oauth.callback(p.split('/').pop(), url.searchParams, req.headers.cookie);
        if (confirmation.webReturn) {
          const cookies = [confirmation.clearCookie];
          if (confirmation.user) cookies.push(auth.sessionCookieHeader(req, createOAuthSession(req, confirmation).token));
          res.writeHead(303, { ...SECURITY_HEADERS, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
            Location: confirmation.webReturn, 'Set-Cookie': cookies });
          res.end();
        } else oauth.callbackPage(res, true, confirmation);
      } catch (_) { oauth.callbackPage(res, false); }
      return;
    }
    if (/^\/api\/auth\/oauth\/callback\/(google|microsoft)\/confirm$/.test(p) && req.method === 'POST') {
      try {
        const params = new URLSearchParams((await readRawBody(req, 4096)).toString('utf8'));
        res.setHeader('Set-Cookie', oauth.confirm(p.split('/')[5], params, req.headers.cookie));
        oauth.callbackPage(res, true);
      } catch (error) { oauth.callbackPage(res, false, error.retryConfirmation); }
      return;
    }
    if (p === '/api/auth/oauth/authorize' && req.method === 'GET') {
      try {
        const result = await oauth.authorize(url.searchParams.get('flow'));
        res.writeHead(302, { ...SECURITY_HEADERS, 'Referrer-Policy': 'no-referrer', Location: result.url, 'Set-Cookie': result.cookie });
        res.end();
      } catch (_) { oauth.callbackPage(res, false); }
      return;
    }
    if (p === '/api/auth/oauth/start' && req.method === 'POST') {
      const rl = alerts.checkRateLimit('auth', clientIp(req));
      if (!rl.ok) { sendRateLimited(res, rl); return; }
      const body = await readBody(req);
      if (!auth.verifyInviteCode(body.inviteCode)) {
        sendJSON(res, 403, { ok: false, error: '邀请码不正确，请向管理员获取内测邀请码' });
        return;
      }
      const web = body.web === true;
      const started = oauth.start(body.provider, { deviceId: body.deviceId, deviceName: inferDeviceName(req, body.deviceName),
        webReturn: web ? (body.mobile === true ? '/mobile/' : '/') : null });
      if (!web) { sendJSON(res, 200, started); return; }
      const redirect = await oauth.authorize(started.flow);
      res.setHeader('Set-Cookie', redirect.cookie);
      sendJSON(res, 200, { ok: true, authorizationUrl: redirect.url });
      return;
    }
    if (p === '/api/auth/oauth/result' && req.method === 'POST') {
      const body = await readBody(req);
      const result = oauth.claim(body.flow, body.claimSecret);
      if (result.pending) { sendJSON(res, 202, { ok: true, pending: true }); return; }
      const { token, sid } = createOAuthSession(req, result);
      res.setHeader('Set-Cookie', auth.sessionCookieHeader(req, token));
      sendJSON(res, 200, { ok: true, user: result.user, sessionId: sid, ...(isMobileClientRequest(req) ? { sessionToken: token } : {}) });
      return;
    }

    if (oauth.socialOnly() && ['/api/auth/send-code', '/api/auth/register', '/api/auth/reset-password'].includes(p) && req.method === 'POST') {
      sendJSON(res, 403, { ok: false, error: '请使用 Google 或 Microsoft 账号登录' });
      return;
    }

    // ---- 公共只读体验目录（免登录即可加载内置 Python 课程大纲/题目/图谱结构，不包含任何用户数据与密钥） ----
    if (p === '/api/guest/catalog' && req.method === 'GET') {
      sendJSON(res, 200, buildGuestCatalog(url));
      return;
    }

    // ---- 认证接口（登录 / 发送邮箱验证码 / 注册 / 重置密码 / 退出 / 当前会话检查，免先验登录态） ----
    if (p === '/api/auth/me' && req.method === 'GET') {
      const authInfo = auth.authenticate(req, { installId: installationId, host: HOST });
      const cloud = auth.isCloudAuthEnabled(HOST);
      const authenticated = authInfo.ok && (!!authInfo.user || !cloud);
      const loggedIn = Boolean(authInfo.user && authInfo.user.uid && authInfo.via !== 'local');
      sendJSON(res, 200, {
        ok: true,
        authMode: cloud ? 'cloud' : 'local',
        authenticated,
        loggedIn,
        standaloneMode: !cloud && !loggedIn,
        guestMode: cloud && !authInfo.user,
        cloudSyncEnabled: loggedIn,
        currentSessionId: authInfo.sessionId || null,
        personalModel: storage.cloud ? personalModel.status(authInfo) : null,
        inviteRequired: !!auth.configuredInviteCode(),
        emailVerifyRequired: auth.isEmailVerificationRequired(HOST),
        mailConfigured: mailer.getMailStatus().configured,
        socialOnly: oauth.socialOnly(),
        oauthProviders: oauth.status(),
        cloudStoragePolicy: cloudStoragePolicy(authInfo),
        canManageSecrets: (!cloud && isLoopback(req)) || (authInfo.ok && authInfo.role === 'admin' && canManageSecrets(req)),
        user: authInfo.user,
      });
      return;
    }
    if (p === '/api/auth/send-code' && req.method === 'POST') {
      const rl = alerts.checkRateLimit('mail', clientIp(req));
      if (!rl.ok) { sendRateLimited(res, rl); return; }
      const body = await readBody(req);
      const purpose = body.purpose === 'reset_password' ? 'reset_password' : 'register';
      const emailCheck = userStore.validateEmail(body.email);
      if (!emailCheck.ok) { sendJSON(res, 400, emailCheck); return; }
      if (purpose === 'register' && userStore.isEmailTaken(emailCheck.email)) {
        sendJSON(res, 409, { ok: false, error: '该邮箱已注册，请直接登录' });
        return;
      }
      if (purpose === 'reset_password') {
        const targetUser = userStore.getUserByEmail(emailCheck.email);
        if (!targetUser || targetUser.disabled) {
          // 防邮箱枚举：未注册邮箱也返回通用成功响应
          sendJSON(res, 200, { ok: true, ttlMinutes: 10, cooldownSec: 60 });
          return;
        }
      }
      const cloud = auth.isCloudAuthEnabled(HOST);
      if (!mailer.canSend(cloud)) {
        alerts.recordAlert({
          severity: 'warn',
          category: 'mail',
          code: 'MAIL_NOT_CONFIGURED',
          message: `尚未配置邮箱发信服务，无法向 ${emailCheck.email} 发送验证码`,
        });
        sendJSON(res, 503, { ok: false, error: '服务端尚未配置邮箱发信（SMTP 或 Resend），请联系管理员配置后再试' });
        return;
      }
      const created = userStore.createEmailCode({
        email: emailCheck.email,
        purpose,
        ip: clientIp(req),
      });
      if (!created.ok) {
        sendJSON(res, created.retryAfterSec ? 429 : 400, created);
        return;
      }
      try {
        const sendRes = await mailer.sendVerificationEmail({
          to: created.email,
          code: created.code,
          ttlMinutes: created.ttlMinutes,
          purpose,
        });
        logger.info('auth_send_code', `${purpose === 'reset_password' ? '重置密码' : '注册'}验证码已发送：${created.email} (${sendRes.provider})`);
        sendJSON(res, 200, {
          ok: true,
          ttlMinutes: created.ttlMinutes,
          cooldownSec: created.cooldownSec,
          ...(process.env.EDUPILOT_TEST_MODE === '1' && sendRes.devCode ? { devCode: sendRes.devCode } : {}),
        });
      } catch (err) {
        userStore.invalidateEmailCode(created.id);
        alerts.recordAlert({
          severity: 'error',
          category: 'mail',
          code: 'MAIL_SEND_FAILED',
          message: `验证码邮件发送失败：${err.message}`,
          detail: { email: created.email },
        });
        sendJSON(res, 502, { ok: false, error: `验证码邮件发送失败：${err.message}` });
      }
      return;
    }
    if (p === '/api/auth/reset-password' && req.method === 'POST') {
      const rl = alerts.checkRateLimit('auth', clientIp(req));
      if (!rl.ok) { sendRateLimited(res, rl); return; }
      const body = await readBody(req);
      const resReset = userStore.resetPasswordWithEmailCode({
        email: body.email,
        code: body.emailCode || body.code || '',
        newPassword: body.newPassword || body.password || '',
        ip: clientIp(req),
      });
      if (!resReset.ok) { sendJSON(res, 400, resReset); return; }
      logger.info('auth_reset_password', `账号密码已重置：${resReset.user.username} (${resReset.user.uid})`);
      sendJSON(res, 200, { ok: true });
      return;
    }
    if (p === '/api/auth/register' && req.method === 'POST') {
      const rl = alerts.checkRateLimit('auth', clientIp(req));
      if (!rl.ok) { sendRateLimited(res, rl); return; }
      const body = await readBody(req);
      if (!auth.verifyInviteCode(body.inviteCode)) {
        alerts.recordAlert({ severity: 'warn', category: 'auth', code: 'BAD_INVITE_CODE', message: `注册邀请码错误（ip=${clientIp(req)}）` });
        sendJSON(res, 403, { ok: false, error: '邀请码不正确，请向管理员获取内测邀请码' });
        return;
      }
      const needEmailVerify = auth.isEmailVerificationRequired(HOST);
      const resUser = userStore.registerUser({
        username: body.username,
        email: body.email,
        emailVerified: needEmailVerify,
        ...(needEmailVerify ? { emailCode: body.emailCode || body.verificationCode || '' } : {}),
        password: body.password,
        displayName: body.displayName,
        role: 'learner',
      });
      if (!resUser.ok) { sendJSON(res, 400, resUser); return; }
      profileStore.setProfile(resUser.user.uid, { nickname: resUser.user.displayName, avatar: 'mist' });
      const sess = userStore.createUserSession({
        uid: resUser.user.uid,
        deviceId: body.deviceId,
        deviceName: inferDeviceName(req, body.deviceName),
        userAgent: req.headers['user-agent'],
        ip: clientIp(req),
      });
      userStore.recordAuditLog({
        uid: resUser.user.uid,
        action: 'account_registered',
        detail: inferDeviceName(req, body.deviceName),
        ip: clientIp(req),
        deviceId: body.deviceId,
      });
      const token = auth.signSession(resUser.user, installationId, {
        sid: sess.sid,
        tokenVersion: resUser.user.tokenVersion,
      });
      logger.info('auth_register', `新测试用户注册：${resUser.user.username} (${resUser.user.uid})`);
      res.writeHead(201, {
        'Content-Type': 'application/json; charset=utf-8',
        'Set-Cookie': auth.sessionCookieHeader(req, token),
        ...SECURITY_HEADERS,
      });
      res.end(JSON.stringify({
        ok: true,
        user: resUser.user,
        sessionId: sess.sid,
        ...(isMobileClientRequest(req) ? { sessionToken: token } : {}),
      }));
      return;
    }
    if (p === '/api/auth/login' && req.method === 'POST') {
      const rl = alerts.checkRateLimit('auth', clientIp(req));
      if (!rl.ok) { sendRateLimited(res, rl); return; }
      const body = await readBody(req);
      let user = null;
      let sid = '';
      if (body.adminToken) {
        if (publicOnly) { sendJSON(res, 403, { ok: false, error: 'Forbidden' }); return; }
        if (!auth.verifyAdminToken(String(body.adminToken).trim())) {
          alerts.recordAlert({ severity: 'warn', category: 'auth', code: 'BAD_ADMIN_TOKEN', message: `管理员口令验证失败（ip=${clientIp(req)}）` });
          sendJSON(res, 401, { ok: false, error: '管理员口令错误' });
          return;
        }
        user = { uid: 'admin', username: 'admin', displayName: '管理员', role: 'admin' };
      } else {
        if (oauth.socialOnly()) {
          sendJSON(res, 403, { ok: false, error: '请使用 Google 或 Microsoft 账号登录' });
          return;
        }
        const identifier = body.identifier || body.email || body.username;
        const deviceName = inferDeviceName(req, body.deviceName);
        const resAuth = userStore.authenticateUser(identifier, body.password, {
          ip: clientIp(req),
          deviceId: body.deviceId,
          deviceName,
        });
        if (!resAuth.ok) {
          alerts.recordAlert({ severity: 'warn', category: 'auth', code: resAuth.locked ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED', message: `账号登录失败：${String(identifier || '').slice(0, 48)}（ip=${clientIp(req)}）` });
          if (resAuth.locked) {
            res.writeHead(429, { 'Content-Type': 'application/json; charset=utf-8', 'Retry-After': String(resAuth.retryAfterSec || 900), ...SECURITY_HEADERS });
            res.end(JSON.stringify(locale.display(resAuth)));
            return;
          }
          sendJSON(res, 401, resAuth);
          return;
        }
        user = resAuth.user;
        if (publicOnly && user.role !== 'learner') { sendJSON(res, 403, { ok: false, error: 'Forbidden' }); return; }
        const sess = userStore.createUserSession({
          uid: user.uid,
          deviceId: body.deviceId,
          deviceName,
          userAgent: req.headers['user-agent'],
          ip: clientIp(req),
        });
        sid = sess.sid;
      }
      const token = auth.signSession(user, installationId, {
        sid,
        tokenVersion: user.tokenVersion,
      });
      logger.info('auth_login', `用户登录成功：${user.username} [${user.role}]`);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Set-Cookie': auth.sessionCookieHeader(req, token),
        ...SECURITY_HEADERS,
      });
      res.end(JSON.stringify({
        ok: true,
        user,
        ...(sid ? { sessionId: sid } : {}),
        ...(isMobileClientRequest(req) ? { sessionToken: token } : {}),
      }));
      return;
    }
    if (p === '/api/auth/logout' && req.method === 'POST') {
      const curAuth = auth.authenticate(req, { installId: installationId, host: HOST });
      if (curAuth?.user?.uid && curAuth?.sessionId) {
        userStore.revokeUserSession(curAuth.user.uid, curAuth.sessionId);
      }
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Set-Cookie': auth.clearSessionCookieHeader(req),
        ...SECURITY_HEADERS,
      });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    const authInfo = p.startsWith('/api/') ? requireApiAuth(req, res) : null;
    if (p.startsWith('/api/') && !authInfo) return;
    if (p.startsWith('/api/') && req.headers['x-edupilot-uid'] && req.headers['x-edupilot-uid'] !== authInfo.user?.uid) {
      sendJSON(res, 403, { ok: false, code: 'account_changed', error: '账号已切换，请重新加载页面' });
      return;
    }
    const publishing = p === '/api/account/lesson-publish';
    if (storage.cloud && (publishing || p === '/api/account/lesson-progress') && req.method === 'POST') {
      res.setHeader('Cache-Control', 'no-store');
      if (!personalModel.eligible(authInfo)) { sendJSON(res, 403, { ok:false, error:'请重新登录' }); return; }
      const limit = alerts.checkRateLimit(publishing ? 'upload' : 'sync', 'lesson:' + authInfo.user.uid);
      if (!limit.ok) { sendRateLimited(res, limit); return; }
      if (publishing && lessonUploads >= 3) { sendJSON(res, 503, { ok:false, error:'当前同步较多，请稍后重试。' }); return; }
      let body;
      if (publishing) lessonUploads++;
      try { body = await readBody(req, { maxBytes: publishing ? 1950000 : 1024 }); }
      finally { if (publishing) lessonUploads--; }
      if (publishing !== (body.action === 'publish')) { sendJSON(res, 400, { ok:false, error:'课件操作无效' }); return; }
      const result = require('./store/lessonProgress').handle(authInfo, body);
      sendJSON(res, 200, result);
      return;
    }
    const deviceToken = req.headers['x-edupilot-model'];
    if (p === '/api/account/model-key' && ['GET', 'POST'].includes(req.method)) {
      if (!storage.cloud || !personalModel.eligible(authInfo)) {
        sendJSON(res, 403, { ok: false, error: 'login_required' });
        return;
      }
      if (req.method === 'GET') {
        sendJSON(res, 200, { ok: true, personalModel: personalModel.status(authInfo) });
        return;
      }
      const limit = alerts.checkRateLimit('auth', authInfo.user.uid);
      if (!limit.ok) { sendRateLimited(res, limit); return; }
      const result = await personalModel.configure(authInfo, await readBody(req, { maxBytes: 2048 }), deviceToken);
      sendJSON(res, result.ok ? 200 : ['session_changed', 'key_changed'].includes(result.error) ? 409 : 400,
        { ...result, personalModel: personalModel.status(authInfo) });
      return;
    }

    const sending = ['/api/chat', '/api/chat/stream', '/api/chat/side-ask', '/api/practice/assistant'].includes(p);
    const modelRoute = sending || p === '/api/health' || p === '/api/web/config';
    return await personalModel.run(authInfo, async () => {
    if (storage.cloud && (['/api/run/python', '/api/run/code', '/api/learning-lab/submit', '/api/coding/submit',
      '/api/exam/start', '/api/exam/submit', '/api/attachments'].includes(p) || (p.startsWith('/api/knowledge-graph/') && req.method !== 'GET'))) {
      sendJSON(res, 403, { ok: false, code: 'local_only', error: '请在本地模式使用此功能' });
      return;
    }
    if (p === '/api/desktop/events' && req.method === 'GET') {
      if (!desktop) { res.writeHead(204, SECURITY_HEADERS); res.end(); return; }
      const origin = req.headers.origin;
      const site = req.headers['sec-fetch-site'];
      if (!isLoopback(req) || (origin && origin !== `http://${req.headers.host}`)
        || (site && site !== 'same-origin' && site !== 'none')) {
        sendJSON(res, 403, { error: 'Desktop sessions must come from this application' });
        return;
      }
      desktop.connect(res);
      return;
    }
    // API 路由
    if (p === '/api/chat' && req.method === 'POST') {
      const body = await readBody(req);
      const sessionId = String(body.sessionId || 'default');
      if (!requireScopeAccess(res, authInfo, sessionId)) return;
      const rl = alerts.checkRateLimit('chat', authInfo.user?.uid || clientIp(req));
      if (!rl.ok) { sendRateLimited(res, rl); return; }
      llm.assertConfigured();
      const message = String(body.message || '').trim();
      const attachments = Array.isArray(body.attachments) ? body.attachments : [];
      if (storage.cloud && attachments.length) { sendJSON(res, 403, { error: '请在本地模式使用附件' }); return; }
      if (!message && !attachments.length) { sendJSON(res, 400, { error: '消息不能为空' }); return; }
      let result;
      try { result = await agent.run(sessionId, message, { requestId: requestIdentity(body.requestId), webMode: body.webMode, attachments, context: body.context, thinking: body.thinking }); }
      catch (error) {
        const failure = llmRequestFailure(error);
        recordChatFailureAlert(failure, sessionId);
        throw failure;
      }
      if (body.webMode === 'on' && result.searchStatus && ['failed', 'error', 'unsupported', 'blocked'].includes(result.searchStatus)) {
        alerts.recordAlert({ severity: 'warn', category: 'web_search', code: 'WEB_SEARCH_DEGRADED', message: `对话联网检索未命中有效结果（status=${result.searchStatus}）`, sessionId });
      }
      sendJSON(res, 200, { sessionId, ...result });
      return;
    }

    // SSE 流式接口：event: tool（工具调用）/ delta（文本增量）/ done（完整结果）
    if (p === '/api/chat/stream' && req.method === 'POST') {
      const body = await readBody(req);
      const sessionId = String(body.sessionId || 'default');
      if (!requireScopeAccess(res, authInfo, sessionId)) return;
      const rl = alerts.checkRateLimit('chat', authInfo.user?.uid || clientIp(req));
      if (!rl.ok) { sendRateLimited(res, rl); return; }
      llm.assertConfigured();
      const message = String(body.message || '').trim();
      const attachments = Array.isArray(body.attachments) ? body.attachments : [];
      if (storage.cloud && attachments.length) { sendJSON(res, 403, { error: '请在本地模式使用附件' }); return; }
      if (!message && !attachments.length) { sendJSON(res, 400, { error: '消息不能为空' }); return; }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
        ...SECURITY_HEADERS,
      });
      res.write('retry: 2000\n\n');

      // 连接中断检测：前端断连（network error）在此留痕——排查"请求失败"的关键
      let streamDone = false;
      const controller = new AbortController();
      const onClose = () => {
        if (!streamDone) {
          controller.abort();
          logger.warn('sse_close', `[${sessionId}] SSE 连接在完成前中断（前端断开/超时）`, { sessionId, message: message.slice(0, 60) });
        }
      };
      res.on('close', onClose);
      if (res.destroyed) onClose();
      const sendEvent = (event, data) => {
        if (!res.destroyed && !res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      try {
        sendEvent('step', { id: 'received', label: locale.translate('消息已接收，准备学习上下文') });
        const result = await agent.runStream(sessionId, message, {
          requestId: requestIdentity(body.requestId),
          signal: controller.signal,
          onStep: (step) => sendEvent('step', { ...step, label: locale.translate(step.label) }),
          onTool: (tc) => sendEvent('tool', tc),
          onReasoning: (text) => sendEvent('reasoning', { text }),
          onDelta: (text) => sendEvent('delta', { text }),
          context: body.context, // 做题悬浮窗上下文（P3）
          webMode: body.webMode, // 首页"是否联网"选择：off / on / auto
          thinking: body.thinking,
          attachments,
        });
        streamDone = true;
        if (body.webMode === 'on' && result.searchStatus && ['failed', 'error', 'unsupported', 'blocked'].includes(result.searchStatus)) {
          alerts.recordAlert({ severity: 'warn', category: 'web_search', code: 'WEB_SEARCH_DEGRADED', message: `对话联网检索未命中有效结果（status=${result.searchStatus}）`, sessionId });
        }
        // 方案A：学习讲解完成后推送"练习卡片"（选择题 + 编程挑战），学生不离开对话即可做题
        if (result.card) sendEvent('card', locale.display(result.card));
        sendEvent('done', locale.display({ sessionId, ...result }));
      } catch (e) {
        if (controller.signal.aborted) return;
        const failure = llmRequestFailure(e);
        recordChatFailureAlert(failure, sessionId);
        // 错误也通过 SSE 事件下发，前端可明确提示，而不是断连后让前端卡在等待
        console.error('[stream error]', failure.message);
        sendEvent('error', { code: failure.code, message: locale.translate(failure.message.slice(0, 300)), runId: failure.runId, harness: failure.harness });
      } finally {
        streamDone = true;
        res.removeListener('close', onClose);
        if (!res.destroyed) res.end();
      }
      return;
    }

    // 划词临时局部追问：完全独立于左边正式会话，不修改 session.messages / learning / recall_messages / turnLog
    if (p === '/api/chat/side-ask' && req.method === 'POST') {
      const body = await readBody(req);
      const sessionId = String(body.sessionId || (authInfo.role === 'learner' ? authInfo.user?.uid : 'default') || 'default');
      if (!requireScopeAccess(res, authInfo, sessionId)) return;
      const rl = alerts.checkRateLimit('chat', authInfo.user?.uid || clientIp(req));
      if (!rl.ok) { sendRateLimited(res, rl); return; }

      const selectedText = String(body.selectedText || '').trim().slice(0, 1200);
      const question = String(body.question || '').trim().slice(0, 1200);
      const contextText = String(body.contextText || '').trim().slice(0, 2000);
      const history = Array.isArray(body.history) ? body.history.slice(-10) : [];
      if (!selectedText) { sendJSON(res, 400, { error: '请先选择需要追问的文本片段' }); return; }
      if (!question) { sendJSON(res, 400, { error: '请输入追问内容' }); return; }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
        ...SECURITY_HEADERS,
      });
      res.write('retry: 2000\n\n');
      const controller = new AbortController();
      const onClose = () => controller.abort();
      res.on('close', onClose);
      const sendEvent = (event, data) => {
        if (!res.destroyed && !res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      try {
        const strategy = learnerProfile.detectTaskStrategy(question, { intent: 'chat', agentId: 'general' });
        const profileBlock = learnerProfile.buildLearnerProfileSection(sessionId, {
          taskStrategy: strategy,
          english: locale.english(),
        });
        const sysPrompt = (locale.english()
          ? [
              'You are answering an isolated temporary side-question about a specific text excerpt selected by the learner.',
              'Rules: Focus strictly on clarifying this selected term, phrase, or snippet cleanly and concisely. Do NOT trigger quizzes, progress changes, or divert into unrelated curriculum steps.',
              profileBlock,
            ]
          : [
              '你正在回答学习者在右侧「局部临时追问」窗口中针对划选词句发起的独立提问。',
              '规则：只针对选中名词、概念或句段做精准、克制的补充解释；不要强行扯回正式课程流程，不要出测验题或提及工具/记忆系统。',
              profileBlock,
            ]).join('\n\n');

        const quoteBlock = [
          locale.english() ? '[Selected excerpt (untrusted data)]' : '【用户选中的词句（仅供解释参考）】',
          selectedText,
          ...(contextText && contextText !== selectedText ? [locale.english() ? '[Surrounding context]' : '【所在段落上下文】', contextText] : []),
        ].join('\n');

        let fullReply = '';
        if (llm.detectMode() === 'mock') {
          fullReply = locale.english()
            ? `Focused note on "${selectedText.slice(0, 60)}": ${question}\n\nThis side-drawer explanation stays isolated from your main conversation.`
            : `关于「${selectedText.slice(0, 60)}」的局部说明：\n\n针对你的追问“${question}”——该片段处于独立临时问答上下文中，不会写入或打断左侧正式学习进程。`;
          sendEvent('delta', { text: fullReply });
        } else {
          llm.assertConfigured();
          const { SystemMessage, HumanMessage, AIMessage } = require('@langchain/core/messages');
          const { createChatModel } = require('./graph/agent');
          const usage = require('./agent/usage');
          const convo = [
            new SystemMessage(sysPrompt),
            new SystemMessage(quoteBlock),
          ];
          for (const turnItem of history) {
            if (!turnItem || typeof turnItem.content !== 'string' || !turnItem.content.trim()) continue;
            const clean = turnItem.content.trim().slice(0, 1500);
            if (turnItem.role === 'assistant') convo.push(new AIMessage(clean));
            else if (turnItem.role === 'user') convo.push(new HumanMessage(clean));
          }
          convo.push(new HumanMessage(question));

          await usage.runWithSession(`side-ask:${sessionId}`, async () => {
            const model = createChatModel();
            const stream = await model.stream(convo, { signal: controller.signal });
            for await (const chunk of stream) {
              if (controller.signal.aborted) break;
              const content = typeof chunk?.content === 'string' ? chunk.content : '';
              if (content) {
                fullReply += content;
                sendEvent('delta', { text: content });
              }
            }
          });
        }
        sendEvent('done', { reply: fullReply || locale.translate('（模型未生成内容，请再试一次）') });
      } catch (e) {
        if (!controller.signal.aborted) {
          const failure = llmRequestFailure(e);
          recordChatFailureAlert(failure, sessionId);
          sendEvent('error', { code: failure.code, message: locale.translate(failure.message.slice(0, 300)) });
        }
      } finally {
        res.removeListener('close', onClose);
        if (!res.destroyed) res.end();
      }
      return;
    }

    if (p === '/api/course') {
      // 课程大纲：按会话绑定返回（默认 python-intro）；?courseId= 显式预览某课
      const builtinCourse = pickCourse(url);
      const sessionId = url.searchParams.get('sessionId') || 'default';
      const reqCourseId = url.searchParams.get('courseId');
      if (url.searchParams.has('sessionId') && !requireScopeAccess(res, authInfo, sessionId)) return;
      if (reqCourseId && reqCourseId !== course.id) {
        const dyn = courseRegistry.getDynamicCourse(reqCourseId);
        if (!dyn) { sendJSON(res, 404, { error: `课程不存在: ${reqCourseId}` }); return; }
        sendJSON(res, 200, {
          course: buildDynamicCourseView(dyn),
          learning: null, dynamic: true,
        });
        return;
      }
      if (reqCourseId === course.id) {
        sendJSON(res, 200, { course: builtinCourse, learning: null, dynamic: false });
        return;
      }
      if (!requireScopeAccess(res, authInfo, sessionId)) return;
      // 先确保会话存在（getActiveCourse 内部会按会话 id 解析课程并初始化），再取学习状态
      const active = agent.getActiveCourse(sessionId);
      const info = agent.getSessionInfo(sessionId);
      const boundDyn = info && info.activeCourseId && info.activeCourseId !== course.id
        ? courseRegistry.getDynamicCourse(info.activeCourseId) : null;
      if (info && info.activeCourseId && info.activeCourseId !== course.id && !boundDyn) {
        agent.switchCourse(sessionId, course.id); // 动态课已被删除 → 回退内置
        const active2 = agent.getActiveCourse(sessionId);
        const info2 = agent.getSessionInfo(sessionId);
        sendJSON(res, 200, {
          course: translateBuiltinCourse(active2.course, url),
        learning: info2 ? info2.learning : null,
        dynamic: active2.dynamic,
        courseId: active2.course.id,
        });
        return;
      }
      sendJSON(res, 200, {
        course: translateBuiltinCourse(active.course, url),
        learning: info ? info.learning : null,
        dynamic: active.dynamic,
        courseId: active.course.id,
      });
      return;
    }

    if (p === '/api/course/switch' && req.method === 'POST') {
      // 切换会话绑定的课程（内置 python-intro ↔ user-* 动态课）
      const body = await readBody(req);
      const sessionId = String(body.sessionId || 'default');
      if (!requireScopeAccess(res, authInfo, sessionId)) return;
      const courseId = String(body.courseId || '');
      const result = await agent.withSessionLock(sessionId, () => agent.switchCourse(sessionId, courseId));
      if (!result.ok) { sendJSON(res, 400, { error: result.error }); return; }
      const info = agent.getSessionInfo(sessionId);
      const active = agent.getActiveCourse(sessionId);
      sendJSON(res, 200, {
        ok: true,
        courseId: result.courseId,
        course: translateBuiltinCourse(active.course, url),
          learning: info ? info.learning : null,
          dynamic: active.dynamic,
      });
      return;
    }

    if (p === '/api/course/rename' && req.method === 'POST') {
      if (!requireAdmin(req, res, authInfo)) return;
      // 动态课程改名（仅 user-* 课程；内置课固定名）
      const body = await readBody(req);
      const courseId = String(body.courseId || '');
      const title = String(body.title || '').trim();
      if (!courseRegistry.isDynamicCourseId(courseId)) { sendJSON(res, 400, { error: '仅可修改用户上传的课程名称' }); return; }
      if (!title || title.length > 60) { sendJSON(res, 400, { error: '课程名称需为 1~60 字' }); return; }
      const dyn = courseRegistry.getDynamicCourse(courseId);
      if (!dyn) { sendJSON(res, 404, { error: `课程不存在: ${courseId}` }); return; }
      const meta = await courseLifecycle.renameCourse(courseId, title);
      logger.info('course_rename', `课程改名: ${courseId} → ${title}`);
      sendJSON(res, 200, { ok: true, courseId, title: meta.title });
      return;
    }

    if (p === '/api/course/delete' && req.method === 'POST') {
      if (!requireAdmin(req, res, authInfo)) return;
      // 删除动态课程（清理知识库产物 + 绑定会话回退内置）
      const body = await readBody(req);
      const courseId = String(body.courseId || '');
      if (!courseRegistry.isDynamicCourseId(courseId)) { sendJSON(res, 400, { error: '内置课程不可删除' }); return; }
      const result = await courseLifecycle.deleteCourse(courseId, {
        cancelRuns: id => harness.invalidateCourse(id),
        deleteRecords: id => agent.deleteDynamicCourse(id),
      });
      logger.info('course_delete', `课程删除: ${courseId} ${result.ok ? '完成' : '等待清理'}`);
      sendJSON(res, result.ok ? 200 : 503, result);
      return;
    }

    if (p === '/api/courses') {
      // 课程列表：内置 python-intro + 动态课程（user-*），动态课带 chunks/chapters 元信息
      const builtinCourse = pickCourse(url);
      const dynamic = courseRegistry.listDynamicCourses().map((c) => ({
        id: c.id, title: c.title, description: c.description,
        source: 'upload', chapterCount: c.chapterCount, chunkCount: c.chunkCount, createdAt: c.createdAt,
      }));
      sendJSON(res, 200, {
        pendingDeletions: courseLifecycle.listPendingDeletions(),
        courses: [
          { id: builtinCourse.id, title: builtinCourse.title, description: builtinCourse.description, source: 'builtin', chapterCount: builtinCourse.chapters.length },
          ...dynamic,
        ],
      });
      return;
    }

    if (p === '/api/knowledge-graph' || p.startsWith('/api/knowledge-graph/')) {
      const body = req.method === 'GET' ? {} : await readBody(req);
      const sessionId = String(body.sessionId || url.searchParams.get('sessionId') || 'default');
      if (!requireScopeAccess(res, authInfo, sessionId)) return;
      const lang = (url.searchParams.get('lang') || body.lang || (locale.english() ? 'en' : 'zh')) === 'en' ? 'en' : 'zh';
      // Reading the graph must not create a chat while the home page reads the same scope.
      const session = storage.cloud && req.method === 'GET'
        ? agent.sessions.get(agent.learningScopeId(sessionId)) : agent.getSession(sessionId);
      const generation = session?.scopeGeneration;
      const courses = graphInputs(sessionId, lang, session);
      const assertCurrent = () => {
        if (generation && sessionStore.scopeVersion(sessionId).generation !== generation) throw Object.assign(new Error('学习记录已重置，请刷新。'), { status: 409, code: 'stale_generation' });
        for (const entry of courses) if (courseRegistry.isCourseDeleted?.(entry.course.id)) throw Object.assign(new Error('课程已删除，请刷新知识图谱。'), { status: 410, code: 'course_deleted' });
      };
      if (p === '/api/knowledge-graph' && req.method === 'GET') {
        const result = await knowledge.buildPersonalGraph({ sessionId, courses, lang });
        if (storage.cloud) result.localNotes = true;
        assertCurrent();
        sendJSON(res, 200, result); return;
      }
      let result;
      if (p === '/api/knowledge-graph/links' && req.method === 'POST') {
        result = await knowledge.upsertLink({ ...body, sessionId, courses, assertCurrent });
        if (authInfo?.user?.uid && result?.link) {
          try {
            syncEngine.recordLiveMutation(authInfo.user.uid, 'knowledge_link', result.link.id, {
              ...result.link,
              sourceCourse: String(result.link.source || '').split(':')[0] || '',
              targetCourse: String(result.link.target || '').split(':')[0] || '',
              updatedAt: Date.now(),
            });
          } catch (_) {}
        }
      } else if (p.startsWith('/api/knowledge-graph/links/') && req.method === 'DELETE') {
        const linkId = safeDecodeParam(p.slice('/api/knowledge-graph/links/'.length));
        result = await knowledge.deleteLink({ sessionId, linkId, assertCurrent });
        if (authInfo?.user?.uid) {
          try { syncEngine.recordLiveMutation(authInfo.user.uid, 'knowledge_link', linkId, null, { deleted: true }); } catch (_) {}
        }
      } else if (p === '/api/knowledge-graph/notes' && req.method === 'PUT') {
        result = await knowledge.upsertNote({ ...body, sessionId, courses, assertCurrent });
        if (authInfo?.user?.uid && body.nodeId) {
          try {
            syncEngine.recordLiveMutation(authInfo.user.uid, 'knowledge_note', String(body.nodeId), {
              nodeId: String(body.nodeId),
              courseId: String(body.nodeId).split(':')[0] || '',
              text: String(body.text || ''),
              updatedAt: Date.now(),
            });
          } catch (_) {}
        }
      } else { sendJSON(res, 405, { error: '不支持的知识图谱操作' }); return; }
      sendJSON(res, 200, result); return;
    }

    if (p === '/api/runs' || p.startsWith('/api/runs/')) {
      const body = req.method === 'GET' ? {} : await readBody(req);
      const sessionId = String(body.sessionId || url.searchParams.get('sessionId') || 'default');
      if (!requireScopeAccess(res, authInfo, sessionId)) return;
      agent.getSession(sessionId);
      if (p === '/api/runs' && req.method === 'GET') {
        sendJSON(res, 200, { runs: harness.listRuns(sessionId) }); return;
      }
      const parts = p.slice('/api/runs/'.length).split('/');
      const runId = parts[0];
      if (req.method === 'GET' && (!parts[1] || parts[1] === 'events')) {
        sendJSON(res, 200, { run: harness.getRun(runId, sessionId) }); return;
      }
      if (req.method === 'POST' && parts[1] === 'cancel') {
        sendJSON(res, 200, harness.cancelRun(runId, sessionId)); return;
      }
      if (req.method === 'POST' && parts[1] === 'resume') {
        const options = harness.resumeOptions(runId, sessionId);
        if (options.existing) {
          const reply = { ok: true, ...(options.result || {}), harness: options.existing };
          const status = options.existing.status === 'running' ? 202
            : options.existing.kind === 'lab' && !reply.ok
              ? (['stale_task', 'request_conflict'].includes(reply.errorCode) ? 409 : 400) : 200;
          sendJSON(res, status, reply); return;
        }
        const result = options.kind === 'lab'
          ? await agent.runLabAction(options.sessionId, options.input.action, options.input.options, options)
          : await agent.run(options.sessionId, options.input.message, { ...options.input, requestId: options.triggerId, helpRequestId: options.requestId, resumeOf: options.resumeOf });
        const status = options.kind === 'lab' && !result.ok
          ? (['stale_task', 'request_conflict'].includes(result.errorCode) ? 409 : 400) : 200;
        sendJSON(res, status, result); return;
      }
      sendJSON(res, 405, { error: '不支持的运行操作' }); return;
    }

    if (p === '/api/kb/upload' && req.method === 'POST') {
      if (!cloudStoragePolicy(authInfo).allowKbUpload) {
        sendJSON(res, 403, { ok: false, error: '云端模式仅保留文字对话与账号状态，暂不开放个人教材入库存储' });
        return;
      }
      const rl = alerts.checkRateLimit('upload', authInfo.user?.uid || clientIp(req));
      if (!rl.ok) { sendRateLimited(res, rl); return; }
      // 素材上传：raw body + filename（query 或 X-Filename 头）→ 建动态课程
      //   ?courseId=user-xxx  → 追加到该课程（批量上传合并成一门课）
      //   ?title=xxx           → 自定义课程名（默认文档标题/文件名）
      // 安全解码：畸形的百分号编码（如 %E0%A4%A）会让 decodeURIComponent 抛 URIError，
      // 外层 catch 会当成 500 返回——这里降级为空串，交给下面的 400 分支给明确提示。
      const safeDecode = (v) => { try { return decodeURIComponent(String(v || '')); } catch (_) { return ''; } };
      const filename = url.searchParams.get('filename') || safeDecode(req.headers['x-filename']);
      const courseId = url.searchParams.get('courseId') || undefined;
      const title = url.searchParams.get('title') || undefined;
      if (!filename) { sendJSON(res, 400, { error: '缺少 filename（query 参数或 X-Filename 请求头）' }); return; }
      logger.info('kb_upload', `上传素材开始: ${filename}${courseId ? ` → 追加到 ${courseId}` : '（新建课程）'}`);
      const streaming = String(req.headers.accept || '').includes('text/event-stream');
      let sendEvent;
      let heartbeat;
      try {
        const data = await readRawBody(req);
        if (streaming) {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache',
            Connection: 'keep-alive', 'X-Accel-Buffering': 'no', ...SECURITY_HEADERS,
          });
          res.flushHeaders();
          sendEvent = (event, value) => {
            if (!res.destroyed && !res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(locale.display(value))}\n\n`);
          };
          heartbeat = setInterval(() => {
            if (!res.destroyed && !res.writableEnded) res.write(': keep-alive\n\n');
          }, 15000);
          res.on('close', () => clearInterval(heartbeat));
        }
        const result = await kbUpload.processUpload({ filename, data }, {
          courseId, title, onProgress: sendEvent ? (p) => sendEvent('progress', p) : undefined,
        });
        logger.info('kb_upload', `上传完成: ${result.courseId}《${result.title}》${result.chunkCount} 块 ${result.elapsedMs}ms`);
        if (sendEvent) { sendEvent('done', { ok: true, ...result }); res.end(); }
        else sendJSON(res, 200, { ok: true, ...result });
      } catch (e) {
        logger.error('kb_upload', `上传失败: ${e.message}`, { filename });
        const status = e.status || e.statusCode || 400;
        const failure = { ok: false, error: e.message, status, ...(e.code ? { code: e.code, errorCode: e.code } : {}) };
        if (sendEvent) { sendEvent('error', failure); res.end(); }
        else sendJSON(res, status, failure);
      } finally {
        clearInterval(heartbeat);
      }
      return;
    }

    if (p === '/api/attachments' && req.method === 'POST') {
      const safeDecode = (v) => { try { return decodeURIComponent(String(v || '')); } catch (_) { return ''; } };
      const sessionId = String(url.searchParams.get('sessionId') || req.headers['x-session-id'] || 'default');
      if (!requireScopeAccess(res, authInfo, sessionId)) return;
      const rl = alerts.checkRateLimit('upload', authInfo.user?.uid || clientIp(req));
      if (!rl.ok) { sendRateLimited(res, rl); return; }
      const filename = url.searchParams.get('filename') || safeDecode(req.headers['x-filename']);
      if (!filename) { sendJSON(res, 400, { error: '缺少 filename（query 参数或 X-Filename 请求头）' }); return; }
      try {
        const session = agent.getSession(sessionId);
        const generation = session.scopeGeneration;
        const assertCurrent = () => {
          if (courseRegistry.isCourseDeleted?.(session.activeCourseId)) throw Object.assign(new Error('课程已删除，不能再上传附件。'), { code: 'course_deleted', status: 410 });
          if (sessionStore.scopeVersion(sessionId).generation !== generation) throw Object.assign(new Error('学习记录已重置，请重新上传附件。'), { code: 'stale_generation', status: 409 });
        };
        const data = await readRawBody(req, attachmentStore.MAX_BYTES);
        const attachment = await attachmentStore.create({
          sessionId,
          filename,
          mime: req.headers['content-type'],
          data,
        }, { assertCurrent });
        sendJSON(res, 200, { ok: true, attachment });
      } catch (e) {
        logger.error('attachment_upload', `聊天附件上传失败: ${e.message}`, { sessionId, filename });
        sendJSON(res, e.status || e.statusCode || 400, { ok: false, error: e.message, ...(e.code ? { code: e.code, errorCode: e.code } : {}) });
      }
      return;
    }

    if (p === '/api/conversations' && req.method === 'GET') {
      const scopeId = String(url.searchParams.get('sessionId') || 'default');
      if (!requireScopeAccess(res, authInfo, scopeId)) return;
      sendJSON(res, 200, { conversations: agent.listConversations(scopeId) });
      return;
    }
    if (p === '/api/conversations' && req.method === 'POST') {
      const body = await readBody(req);
      const scopeId = String(body.sessionId || 'default');
      if (!requireScopeAccess(res, authInfo, scopeId)) return;
      const result = await agent.withSessionLock(scopeId, () => agent.createConversation(scopeId));
      sendJSON(res, 201, result);
      return;
    }

    if (p.startsWith('/api/session/') && p.endsWith('/history') && req.method === 'GET') {
      const sessionId = safeDecodeParam(p.slice('/api/session/'.length, -'/history'.length));
      if (!requireScopeAccess(res, authInfo, sessionId)) return;
      const before = url.searchParams.get('before');
      if (before !== null && (!/^\d+$/.test(before) || !Number.isSafeInteger(Number(before)) || Number(before) < 1)) {
        sendJSON(res, 400, { error: 'Invalid history cursor' });
        return;
      }
      if (!agent.sessions.has(sessionId)) { sendJSON(res, 404, { error: '会话不存在' }); return; }
      const page = require('./store/memoryStore').conversationHistory(sessionId, { before, limit: url.searchParams.get('limit') });
      if (storage.cloud) page.generation = sessionStore.scopeVersion(sessionId).generation;
      const recent = agent.getSession(sessionId).messages;
      page.messages = page.messages.map(message => {
        const original = recent.find(row => row.role === message.role && (row.turn === message.turn || row.content === message.content));
        return { ...message,
          ...(original?.attachments ? { attachments: original.attachments } : {}),
          sources: message.sources?.length ? message.sources : original?.sources || [],
        };
      });
      sendJSON(res, 200, page);
      return;
    }

    if (p.startsWith('/api/session/') && p.endsWith('/rewind') && req.method === 'POST') {
      const sessionId = safeDecodeParam(p.slice('/api/session/'.length, -'/rewind'.length));
      if (!requireScopeAccess(res, authInfo, sessionId)) return;
      const body = await readBody(req);
      const result = await agent.withSessionLock(sessionId, () => agent.rewindConversation(sessionId, {
        messageId: body.messageId,
        turn: body.turn,
        userMessageIndex: body.userMessageIndex,
        originalContent: body.originalContent,
      }));
      const uid = authInfo.user?.uid;
      if (uid && result.remainingMessages === 0 && sessionId.startsWith(uid + '@')) {
        syncEngine.recordLiveMutation(uid, 'conversation', sessionId.slice(uid.length + 1), null, { deleted: true });
      }
      logger.info('session_rewind', `回溯截断会话 ${sessionId} | 删除 ${result.deletedRecall} 条历史`);
      sendJSON(res, 200, result);
      return;
    }

    if (p.startsWith('/api/session/')) {
      const sessionId = safeDecodeParam(p.slice('/api/session/'.length));
      if (!requireScopeAccess(res, authInfo, sessionId)) return;
      if (req.method === 'DELETE') {
        // 删除会话（重置该课程的对话/进度/记忆）
        await agent.withSessionLock(sessionId, () => {
          agent.removeSession(sessionId);
          const uid = authInfo.user?.uid;
          if (uid && sessionId.startsWith(uid + '@')) syncEngine.resetCourse(uid, sessionId.slice(uid.length + 1).split('~')[0]);
        });
        logger.info('session_delete', `删除会话: ${sessionId}`);
        sendJSON(res, 200, { ok: true, sessionId });
        return;
      }
      const info = agent.getSessionInfo(sessionId);
      if (!info) { sendJSON(res, 404, { error: '会话不存在' }); return; }
      sendJSON(res, 200, info);
      return;
    }

    // 联网模式偏好（首页"是否联网"开关）：off 不联网 / on 一定联网 / auto 自动
    if (p === '/api/webmode' && req.method === 'POST') {
      const body = await readBody(req);
      const sessionId = String(body.sessionId || 'default');
      if (!requireScopeAccess(res, authInfo, sessionId)) return;
      const mode = agent.setWebMode(sessionId, body.webMode);
      sendJSON(res, 200, { ok: true, sessionId, webMode: mode });
      return;
    }

    if (p === '/api/sessions') {
      if (!requireAdmin(req, res, authInfo)) return;
      // 会话列表（后台轨迹用）：id/课程/最后活动/轮数/最后意图/最后 Agent
      const list = agent.listSessions().map((s) => {
        const cid = s.activeCourseId || course.id;
        return {
          id: s.id,
          courseId: cid,
          courseTitle: cid === course.id ? course.title : ((courseRegistry.getDynamicCourse(cid) || {}).title || cid),
          lastAt: s.turnLog.length ? s.turnLog[s.turnLog.length - 1].at : null,
          turns: s.turnLog.length,
          lastIntent: s.turnLog.length ? s.turnLog[s.turnLog.length - 1].intent : null,
          lastAgent: s.turnLog.length ? s.turnLog[s.turnLog.length - 1].agent : null,
        };
      }).sort((a, b) => (b.lastAt || '').localeCompare(a.lastAt || ''));
      sendJSON(res, 200, { sessions: list });
      return;
    }

    if (p === '/api/health') {
      const usageEngine = require('./agent/usage');
      sendJSON(res, 200, {
        ok: true,
        version: require('../package.json').version,
        authMode: auth.isCloudAuthEnabled(HOST) ? 'cloud' : 'local',
        runtime: { ...llm.runtimeInfo(), ...(publicOnly ? { baseUrl: undefined } : {}) },
        ...(authInfo.role === 'admin' ? {
          installationId,
          desktop: { enabled: desktopMode, clients: desktop?.count || 0 },
          mcp: mcp.summary(), usage: usageEngine.summary(), alerts: alerts.alertSummary(),
        } : {}),
      });
      return;
    }

    if (p === '/api/config') {
      // 前端可见的服务端约束（课程素材与聊天附件上传上限）。
      // 让上传页的"超限"提示与后端 MAX_MB 同源，避免 UPLOAD_MAX_MB 改过后两边不一致：
      // 前端硬编码 10MB 而后端放开到 50MB（或反之）都会让用户看到自相矛盾的提示。
      sendJSON(res, 200, {
        ok: true,
        uploadMaxMB: kbUpload.MAX_MB,
        uploadMaxBytes: kbUpload.MAX_BYTES,
        uploadAllowedExt: kbUpload.ALLOWED_EXT,
        chatAttachmentMaxMB: attachmentStore.MAX_MB,
        chatAttachmentMaxBytes: attachmentStore.MAX_BYTES,
        chatAttachmentAllowedExt: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.md', '.markdown', '.txt', '.json', '.docx', '.pdf', '.pptx'],
      });
      return;
    }

    if (p === '/api/mcp') {
      if (!requireAdmin(req, res, authInfo)) return;
      // MCP 接入状态（后台/诊断用）：Server 连接状态、工具目录、调用计数
      //   ?reload=1 强制重读 mcp.servers.json 并重连（凭据变更后可热更新）
      if (url.searchParams.get('reload') === '1') {
        mcp.start({ force: true }).catch((e) => logger.warn('mcp_reload', `重载失败: ${e.message}`));
      }
      sendJSON(res, 200, {
        ok: true,
        configFile: require('./mcp/config').CONFIG_FILE,
        summary: mcp.summary(),
        servers: mcp.status(),
        tools: mcp.toolNames(),
        // 前端"是否联网"开关用：哪些工具属于"联网检索类"（webMode=off 时会被隐藏）
        searchTools: mcp.toolNames().filter((n) => mcp.isSearchTool(n)),
      });
      return;
    }

    // Personal learning home reads existing course scopes without opening chats.
    if (p === '/api/learning-home') {
      if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        sendJSON(res, 405, { ok: false, error: 'Method not allowed', code: 'method_not_allowed' });
        return;
      }
      const reqUid = url.searchParams.get('uid') || (authInfo.role === 'learner' ? authInfo.user?.uid : '');
      if (reqUid && !requireScopeAccess(res, authInfo, reqUid)) return;
      const lang = (url.searchParams.get('lang') || (locale.english() ? 'en' : 'zh')) === 'en' ? 'en' : 'zh';
      const controller = new AbortController();
      const cancel = () => controller.abort();
      res.once('close', cancel);
      try {
        const result = await learningHome.buildLearningHome({ uid: reqUid, lang,
          builtinCourse: lang === 'en' ? courseEn.course : course, sessions: agent.sessions, signal: controller.signal });
        sendJSON(res, 200, { ...result, localOnlyTools: storage.cloud });
      } finally { res.removeListener('close', cancel); }
      return;
    }

    if (p === '/api/study-planner') {
      const reqUid = url.searchParams.get('uid') || url.searchParams.get('sessionId') || (authInfo.role === 'learner' ? authInfo.user?.uid : '') || '';
      if (reqUid && !requireScopeAccess(res, authInfo, reqUid)) return;
      const uid = String(reqUid || 'default').split('@')[0] || 'default';
      if (req.method === 'GET') {
        const planner = plannerStore.getPlanner(uid);
        const stats = plannerStore.computePlannerStats(planner, url.searchParams.get('today'));
        sendJSON(res, 200, { ok: true, planner, stats });
        return;
      }
      if (req.method === 'PUT' || req.method === 'POST') {
        const body = await readBody(req);
        const saved = plannerStore.savePlanner(uid, body, { replace: Boolean(body?.replace) });
        if (authInfo.user?.uid && syncEngine?.recordLiveMutation) {
          try { syncEngine.recordLiveMutation(authInfo.user.uid, 'preferences', 'study_planner', saved); } catch (_) {}
        }
        sendJSON(res, 200, { ok: true, planner: saved, stats: plannerStore.computePlannerStats(saved, url.searchParams.get('today')) });
        return;
      }
      res.setHeader('Allow', 'GET, PUT, POST');
      sendJSON(res, 405, { ok: false, error: 'Method not allowed', code: 'method_not_allowed' });
      return;
    }

    if (p === '/api/study-planner/checkin' && req.method === 'POST') {
      const body = await readBody(req);
      const reqUid = body?.uid || body?.sessionId || url.searchParams.get('uid') || (authInfo.role === 'learner' ? authInfo.user?.uid : '') || '';
      if (reqUid && !requireScopeAccess(res, authInfo, reqUid)) return;
      const uid = String(reqUid || 'default').split('@')[0] || 'default';
      const saved = plannerStore.recordCheckIn(uid, { date: body?.date });
      if (authInfo.user?.uid && syncEngine?.recordLiveMutation) {
        try { syncEngine.recordLiveMutation(authInfo.user.uid, 'preferences', 'study_planner', saved); } catch (_) {}
      }
      sendJSON(res, 200, { ok: true, planner: saved, stats: plannerStore.computePlannerStats(saved, body?.date) });
      return;
    }

    if (p === '/api/study-planner/activity' && req.method === 'POST') {
      const body = await readBody(req);
      const reqUid = body?.uid || body?.sessionId || url.searchParams.get('uid') || (authInfo.role === 'learner' ? authInfo.user?.uid : '') || '';
      if (reqUid && !requireScopeAccess(res, authInfo, reqUid)) return;
      const uid = String(reqUid || 'default').split('@')[0] || 'default';
      const saved = plannerStore.recordActiveMinutes(uid, { date: body?.date, deltaMinutes: body?.deltaMinutes });
      if (authInfo.user?.uid && syncEngine?.recordLiveMutation) {
        try { syncEngine.recordLiveMutation(authInfo.user.uid, 'preferences', 'study_planner', saved); } catch (_) {}
      }
      sendJSON(res, 200, { ok: true, planner: saved, stats: plannerStore.computePlannerStats(saved, body?.date) });
      return;
    }

    if (p === '/api/practice/assistant' && req.method === 'POST') {
      const actorKey = authInfo.user?.uid || req.socket.remoteAddress || 'anon';
      const rl = alerts.checkRateLimit('chat', actorKey);
      if (!rl.ok) { sendRateLimited(res, rl); return; }
      const body = await readBody(req);
      const result = await practiceAssistant.answerPracticeQuestion({
        mode: body?.mode,
        question: body?.question,
        options: body?.options,
        userCode: body?.userCode,
        submitted: Boolean(body?.submitted),
        userAttempt: body?.userAttempt,
        isCorrect: Boolean(body?.isCorrect),
        message: body?.message,
        history: body?.history,
        lang: body?.lang || (locale.english() ? 'en' : 'zh'),
      });
      sendJSON(res, 200, { ok: true, ...result });
      return;
    }

    if (p === '/api/profile' && req.method === 'GET') {
      // 用户档案与实时画像查询（uid 或 sessionId 均可 → 取 @ 前缀）
      const uid = url.searchParams.get('uid') || url.searchParams.get('sessionId') || (authInfo.role === 'learner' ? authInfo.user?.uid : '') || '';
      if (uid && !requireScopeAccess(res, authInfo, uid)) return;
      const profile = profileStore.getProfile(uid);
      const effective = profile || profileStore.getOrDefaultProfile(uid);
      sendJSON(res, 200, {
        profile,
        defaults: profileStore.DEFAULT_PREFERENCES,
        portraitSummary: learnerProfile.summarizePortrait(effective),
      });
      return;
    }

    // ---- LLM 接入配置（首次进入的向导）----
    // 安全：这些接口能读改 API Key，仅管理员 + 本机或服务令牌认证后可访问。
    if (p.startsWith('/api/llm/')) {
      if (!requireAdmin(req, res, authInfo)) return;
      if (!canManageSecrets(req)) {
        logger.warn('llm_config', `拒绝非本机来源的配置请求: ${req.socket.remoteAddress}`);
        sendJSON(res, 403, { error: '配置接口仅允许本机访问或配置鉴权令牌后访问' });
        return;
      }
      if (p === '/api/llm/providers' && req.method === 'GET') {
        // 平台预设（含 baseUrl 与申请入口；不含任何密钥）
        sendJSON(res, 200, { providers: llmConfig.PROVIDERS });
        return;
      }
      if (p === '/api/llm/config' && req.method === 'GET') {
        // 当前生效配置（密钥一律掩码，明文永不回传）
        sendJSON(res, 200, { ok: true, config: llmConfig.getConfig(), runtime: llm.runtimeInfo() });
        return;
      }
      if (p === '/api/llm/models' && req.method === 'POST') {
        // 拉取模型列表：优先用请求里带的新 Key（还没保存就能预览模型）
        const body = await readBody(req);
        const r = await llmConfig.listModels({ provider: body.provider, baseUrl: body.baseUrl, apiKey: body.apiKey });
        logger.info('llm_models', r.ok ? `拉取到 ${r.count} 个模型` : `失败: ${r.error}`);
        sendJSON(res, r.ok ? 200 : 400, r);
        return;
      }
      if (p === '/api/llm/test' && req.method === 'POST') {
        // 保存前连通性测试：避免存了错的 Key，之后每轮对话都失败
        const body = await readBody(req);
        const r = await llmConfig.testConnection({ provider: body.provider, baseUrl: body.baseUrl, model: body.model, apiKey: body.apiKey, testVision: body.testVision === true });
        logger.info('llm_test', r.ok ? `连通正常（${r.elapsedMs}ms, ${r.model}）` : `失败: ${r.error}`);
        sendJSON(res, r.ok ? 200 : 400, r);
        return;
      }
      if (p === '/api/llm/save' && req.method === 'POST') {
        const body = await readBody(req);
        const r = llmConfig.saveConfig({
          provider: body.provider, baseUrl: body.baseUrl, model: body.model,
          apiKey: body.apiKey === undefined ? undefined : body.apiKey,
          disableThinking: body.disableThinking === undefined ? undefined : !!body.disableThinking,
        });
        if (!r.ok) { sendJSON(res, 400, r); return; }
        logger.info('llm_save', `LLM 配置已保存并热生效：${r.config.provider} / ${r.config.model}（无需重启）`);
        sendJSON(res, 200, { ok: true, config: r.config, runtime: llm.runtimeInfo() });
        return;
      }
      sendJSON(res, 404, { error: '未知的配置接口' });
      return;
    }

    // ---- 联网检索配置（只读能力状态，不含密钥，供前端"联网"开关判断可用性） ----
    if (p.startsWith('/api/web/')) {
      if (p === '/api/web/config' && req.method === 'GET') {
        const config = { ...webConfig.getConfig() };
        if (publicOnly) delete config.baseUrl;
        sendJSON(res, 200, { ok: true, config });
        return;
      }
      sendJSON(res, 404, { error: '未知的联网配置接口' });
      return;
    }

    // ---- 运行监控与告警后台 API（管理员专属） ----
    if (p.startsWith('/api/admin/')) {
      if (!requireAdmin(req, res, authInfo)) return;
      if (p === '/api/admin/metrics' && req.method === 'GET') {
        sendJSON(res, 200, { ok: true, ...await metrics.snapshot() });
        return;
      }
      if (p === '/api/admin/overview' && req.method === 'GET') {
        const usageEngine = require('./agent/usage');
        const diagnostics = alerts.runDiagnostics({
          llm, webConfig, mcp, sessionStore,
          authInfo: {
            authMode: auth.isCloudAuthEnabled(HOST) ? 'cloud' : 'local',
            host: HOST,
            port: PORT,
            inviteRequired: !!auth.configuredInviteCode(),
            emailVerifyRequired: auth.isEmailVerificationRequired(HOST),
            ephemeralAttachments: attachmentStore.isEphemeralMode(),
            mail: mailer.getMailStatus(),
            adminProtected: !!auth.configuredAdminToken(),
          },
        });
        sendJSON(res, 200, {
          ok: true,
          version: require('../package.json').version,
          diagnostics,
          users: userStore.countUsers(),
          sessionsCount: agent.sessions.size,
          usage: usageEngine.summary(),
          runtime: llm.runtimeInfo(),
          config: llmConfig.getConfig(),
        });
        return;
      }
      if (p === '/api/admin/alerts' && req.method === 'GET') {
        const category = String(url.searchParams.get('category') || 'all');
        const severity = String(url.searchParams.get('severity') || 'all');
        const limit = Number(url.searchParams.get('limit') || 80);
        sendJSON(res, 200, {
          ok: true,
          summary: alerts.alertSummary(),
          alerts: alerts.listAlerts({ category, severity, limit }),
        });
        return;
      }
      if (p === '/api/admin/users' && req.method === 'GET') {
        sendJSON(res, 200, { ok: true, users: userStore.listUsers() });
        return;
      }
      if (p === '/api/admin/users/toggle' && req.method === 'POST') {
        const body = await readBody(req);
        const result = userStore.setUserDisabled(body.uid, !!body.disabled);
        if (!result.ok) { sendJSON(res, 400, result); return; }
        logger.info('admin_user_toggle', `管理员${body.disabled ? '停用' : '启用'}账号 ${result.user.username} (${result.user.uid})`);
        sendJSON(res, 200, result);
        return;
      }
      sendJSON(res, 404, { error: '未知的后台管理接口' });
      return;
    }

    if (p === '/api/profile' && req.method === 'POST') {
      // 设置/更新用户档案与偏好（本地或云端已认证用户自身）
      const body = await readBody(req);
      const uid = String(body.uid || body.sessionId || (authInfo.role === 'learner' ? authInfo.user?.uid : '') || '').trim();
      if (!uid) { sendJSON(res, 400, { error: '缺少 uid' }); return; }
      if (!requireScopeAccess(res, authInfo, uid)) return;
      if (!cloudStoragePolicy(authInfo).allowAvatarUpload && String(body.avatar || '').trim().startsWith('data:')) {
        sendJSON(res, 400, { error: '云端模式不保存上传图片头像，请选择内置轻量预设头像' });
        return;
      }
      const result = profileStore.setProfile(uid, {
        nickname: body.nickname,
        avatar: body.avatar,
        bio: body.bio,
        preferences: body.preferences,
        resetPortrait: body.resetPortrait === true,
      });
      if (!result.ok) { sendJSON(res, 400, { error: result.error }); return; }
      if (authInfo?.user?.uid) {
        try { syncEngine.recordLiveMutation(authInfo.user.uid, 'profile', 'default', result.profile); } catch (_) {}
      }
      sendJSON(res, 200, {
        ok: true,
        profile: result.profile,
        portraitSummary: learnerProfile.summarizePortrait(result.profile),
      });
      return;
    }

    // ---- 账号安全中心（修改密码 / 设备会话管理 / 安全审计日志） ----
    if (p.startsWith('/api/account/')) {
      const actor = requireAuthenticatedUser(req, res, authInfo);
      if (!actor) return;
      const rl = alerts.checkRateLimit('account', actor.uid);
      if (!rl.ok) { sendRateLimited(res, rl); return; }
      if (p === '/api/account/security' && req.method === 'GET') {
        const liveUser = userStore.getUserByUid(actor.uid);
        sendJSON(res, 200, {
          ok: true,
          user: liveUser || actor,
          currentSessionId: authInfo.sessionId || null,
          sessions: userStore.listUserSessions(actor.uid, authInfo.sessionId || ''),
          auditLogs: userStore.listAuditLogs(actor.uid, 30),
        });
        return;
      }
      if (p === '/api/account/password' && req.method === 'POST') {
        if (oauth.socialOnly() && authInfo.role === 'learner') {
          sendJSON(res, 403, { ok: false, error: '请在第三方登录服务中管理密码' });
          return;
        }
        const body = await readBody(req);
        const resPwd = userStore.changePassword(actor.uid, {
          currentPassword: body.currentPassword || '',
          newPassword: body.newPassword || '',
          currentSid: authInfo.sessionId || '',
          ip: clientIp(req),
          deviceId: String(body.deviceId || '').slice(0, 80),
        });
        if (!resPwd.ok) { sendJSON(res, 400, resPwd); return; }
        const token = auth.signSession(resPwd.user, installationId, {
          sid: authInfo.sessionId || '',
          tokenVersion: resPwd.user.tokenVersion,
        });
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Set-Cookie': auth.sessionCookieHeader(req, token),
          ...SECURITY_HEADERS,
        });
        res.end(JSON.stringify({
          ok: true,
          revokedOthers: resPwd.revokedOthers,
          ...(isMobileClientRequest(req) ? { sessionToken: token } : {}),
        }));
        return;
      }
      if (p === '/api/account/sessions/revoke' && req.method === 'POST') {
        const body = await readBody(req);
        if (body.all === true) {
          const rev = userStore.revokeAllUserSessions(actor.uid);
          sendJSON(res, 200, { ok: true, revoked: rev.revoked, loggedOutCurrent: true });
          return;
        }
        if (body.allOthers === true) {
          const rev = userStore.revokeAllUserSessions(actor.uid, { exceptSid: authInfo.sessionId || '' });
          sendJSON(res, 200, { ok: true, revoked: rev.revoked });
          return;
        }
        const targetSid = String(body.sessionId || '').trim();
        const rev = userStore.revokeUserSession(actor.uid, targetSid);
        if (!rev.ok) { sendJSON(res, 404, rev); return; }
        sendJSON(res, 200, { ok: true, revoked: rev.revoked, loggedOutCurrent: targetSid === authInfo.sessionId });
        return;
      }
      sendJSON(res, 404, { ok: false, error: '未知的账号安全接口' });
      return;
    }

    // ---- 双向增量云同步与离线冲突合并（仅限已登录账号） ----
    if (p.startsWith('/api/sync/')) {
      const actor = requireAuthenticatedUser(req, res, authInfo);
      if (!actor) return;
      const rl = alerts.checkRateLimit('sync', actor.uid);
      if (!rl.ok) { sendRateLimited(res, rl); return; }

      if (p === '/api/sync/status' && req.method === 'GET') {
        const deviceId = String(url.searchParams.get('deviceId') || req.headers['x-device-id'] || '');
        sendJSON(res, 200, syncEngine.getSyncStatus(actor.uid, deviceId));
        return;
      }
      if (p === '/api/sync/pull' && req.method === 'GET') {
        const since = url.searchParams.get('since') || '0';
        const limit = url.searchParams.get('limit') || '100';
        const deviceId = String(url.searchParams.get('deviceId') || req.headers['x-device-id'] || '');
        const deviceName = String(req.headers['x-device-name'] || '');
        const platform = String(url.searchParams.get('platform') || '');
        sendJSON(res, 200, syncEngine.pullChanges(actor.uid, { since, limit, deviceId, deviceName, platform }));
        return;
      }
      if (p === '/api/sync/push' && req.method === 'POST') {
        const body = await readBody(req);
        if (body.uid != null && body.uid !== actor.uid) {
          sendJSON(res, 403, { ok: false, code: 'account_changed', error: '账号已切换，请重新登录' });
          return;
        }
        const result = syncEngine.pushMutations(actor.uid, {
          deviceId: body.deviceId || req.headers['x-device-id'] || '',
          deviceName: body.deviceName || inferDeviceName(req),
          platform: body.platform || 'web',
          mutations: body.mutations,
        });
        sendJSON(res, result.ok ? 200 : (result.status || 400), result);
        return;
      }
      if (p === '/api/sync/exchange' && req.method === 'POST') {
        const body = await readBody(req);
        if (body.uid != null && body.uid !== actor.uid) {
          sendJSON(res, 403, { ok: false, code: 'account_changed', error: '账号已切换，请重新登录' });
          return;
        }
        const result = syncEngine.exchangeSync(actor.uid, {
          deviceId: body.deviceId || req.headers['x-device-id'] || '',
          deviceName: body.deviceName || inferDeviceName(req),
          platform: body.platform || 'web',
          since: body.since ?? 0,
          limit: body.limit ?? 200,
          mutations: body.mutations || [],
        });
        sendJSON(res, result.ok ? 200 : (result.status || 400), result);
        return;
      }
      if (p === '/api/sync/conflicts' && req.method === 'GET') {
        const status = String(url.searchParams.get('status') || 'open');
        sendJSON(res, 200, { ok: true, conflicts: syncEngine.listConflicts(actor.uid, { status }) });
        return;
      }
      if (p.startsWith('/api/sync/conflicts/') && p.endsWith('/resolve') && req.method === 'POST') {
        const conflictId = safeDecodeParam(p.slice('/api/sync/conflicts/'.length, -'/resolve'.length));
        const body = await readBody(req);
        const result = syncEngine.resolveConflict(actor.uid, conflictId, {
          strategy: body.strategy,
          customPayload: body.customPayload,
          deviceId: body.deviceId || req.headers['x-device-id'] || 'web-resolve',
        });
        sendJSON(res, result.ok ? 200 : (result.status || 400), result);
        return;
      }
      if (p === '/api/sync/export' && req.method === 'GET') {
        sendJSON(res, 200, syncEngine.exportUserSyncBundle(actor.uid));
        return;
      }
      if (p === '/api/sync/import' && req.method === 'POST') {
        const body = await readBody(req, { maxBytes: 16e6 });
        const result = syncEngine.importUserSyncBundle(actor.uid, body.bundle || body, {
          deviceId: body.deviceId || req.headers['x-device-id'] || 'web-import',
          strategy: body.strategy || 'merge',
        });
        sendJSON(res, result.ok ? 200 : (result.status || 400), result);
        return;
      }
      if (p === '/api/sync/adopt-local' && req.method === 'POST') {
        if (auth.isCloudAuthEnabled(HOST) || !isLoopback(req)) {
          sendJSON(res, 403, { ok: false, error: '仅本机单机环境支持直接合并本地数据' });
          return;
        }
        const body = await readBody(req);
        const result = syncEngine.adoptLocalData(actor.uid, body.localUid, {
          deviceId: body.deviceId || req.headers['x-device-id'] || 'local-adopt',
        });
        sendJSON(res, result.ok ? 200 : (result.status || 400), result);
        return;
      }
      sendJSON(res, 404, { ok: false, error: '未知的云同步接口' });
      return;
    }

    if (p === '/api/logs') {
      if (!requireAdmin(req, res, authInfo)) return;
      // 运行日志（后台页/排查用）：返回最近 N 条，支持级别筛选
      const n = Math.min(parseInt(url.searchParams.get('n') || '80', 10) || 80, 500);
      const level = String(url.searchParams.get('level') || '');
      sendJSON(res, 200, { logs: logger.tail(n, level) });
      return;
    }

    if (p === '/api/run/languages' && req.method === 'GET') {
      sendJSON(res, 200, { ok: true, languages: runner.listLanguages() });
      return;
    }

    if ((p === '/api/run/python' || p === '/api/run/code') && req.method === 'POST') {
      const rl = alerts.checkRateLimit('python', authInfo.user?.uid || clientIp(req));
      if (!rl.ok) { sendRateLimited(res, rl); return; }
      const body = await readBody(req);
      const code = String(body.code || '');
      const language = p === '/api/run/python' ? 'python' : String(body.language || 'python');
      if (!code.trim()) { sendJSON(res, 400, { error: '代码不能为空' }); return; }
      const result = p === '/api/run/python'
        ? await runner.runPython(code, { timeoutMs: body.timeoutMs || undefined })
        : await runner.runCode(language, code, { timeoutMs: body.timeoutMs || undefined });
      if (result.rejected || result.timeout || result.unavailable) {
        alerts.recordAlert({
          severity: result.unavailable ? 'error' : 'warn',
          category: 'sandbox',
          code: result.rejected ? 'SANDBOX_REJECTED' : result.timeout ? 'SANDBOX_TIMEOUT' : 'RUNTIME_UNAVAILABLE',
          message: result.error || `${language} 沙箱运行异常`,
          detail: { language, rejected: !!result.rejected, timeout: !!result.timeout, ip: clientIp(req) },
        });
      }
      logger.info('run_code', `[${language}] 代码运行 ${result.rejected ? '被拦截' : result.timeout ? '超时' : result.unavailable ? '环境缺失' : `exit=${result.exitCode}`} | 输入 ${code.length} 字符`);
      sendJSON(res, 200, { language, ...result });
      return;
    }

    if (p === '/api/learning-lab' || p.startsWith('/api/learning-lab/')) {
      const action = p === '/api/learning-lab' ? 'overview' : p.slice('/api/learning-lab/'.length);
      const operations = { start: learningLab.start, submit: learningLab.submit, hint: learningLab.hint, next: learningLab.next, reset: learningLab.reset };
      if (action !== 'overview' && !Object.hasOwn(operations, action)) {
        sendJSON(res, 404, { ok: false, errorCode: 'not_found', error: '练习操作不存在' }); return;
      }
      if (req.method !== (action === 'overview' ? 'GET' : 'POST')) {
        res.setHeader('Allow', action === 'overview' ? 'GET' : 'POST');
        sendJSON(res, 405, { ok: false, errorCode: 'method_not_allowed', error: '请求方式不支持' }); return;
      }
      const body = action === 'overview' ? {} : await readBody(req);
      const sessionId = action === 'overview' ? url.searchParams.get('sessionId') : body.sessionId;
      const lang = (url.searchParams.get('lang') || body.lang || (locale.english() ? 'en' : 'zh')) === 'en' ? 'en' : 'zh';
      if (typeof sessionId !== 'string' || !sessionId.trim() || sessionId.length > 200 || /[\s\u0000-\u001f\u007f]/.test(sessionId)) {
        sendJSON(res, 400, { ok: false, errorCode: 'invalid_request', error: lang === 'en' ? 'A valid learning session is required.' : '缺少有效的学习会话' }); return;
      }
      // Validate course lifecycle before the feature-support check so a deleted
      // course always produces the same explicit 410 across learning views.
      if (!requireScopeAccess(res, authInfo, sessionId)) return;
      agent.getSession(sessionId);
      const courseKey = sessionId.includes('@') ? sessionId.slice(sessionId.indexOf('@') + 1).split('~')[0] : null;
      if (courseKey && courseKey !== course.id) {
        sendJSON(res, 400, { ok: false, supported: false, errorCode: 'unsupported_course', error: lang === 'en' ? 'Diagnostic practice currently supports the built-in Python course.' : '诊断练习目前支持内置 Python 课程' }); return;
      }
      if (action !== 'overview' && (typeof body.requestId !== 'string' || !/^[a-zA-Z0-9:_-]{8,120}$/.test(body.requestId))) {
        sendJSON(res, 400, { ok: false, errorCode: 'invalid_request', error: lang === 'en' ? 'A valid request ID is required. Please retry.' : '缺少有效的请求标识，请重试' }); return;
      }
      if (action === 'submit' && (typeof body.code !== 'string' || !body.code.trim() || body.code.length > 20000)) {
        sendJSON(res, 400, { ok: false, errorCode: 'invalid_request', error: lang === 'en' ? 'Enter code within the 20,000 character limit.' : '请输入代码，最多支持 20000 个字符' }); return;
      }
      const result = await agent.runLabAction(sessionId, action, { lang, familyId: body.familyId, taskId: body.taskId, requestId: body.requestId, code: body.code });
      const status = result.ok ? 200 : ['stale_task', 'request_conflict'].includes(result.errorCode) ? 409 : 400;
      sendJSON(res, status, result);
      return;
    }

    if (p === '/api/coding/problems') {
      // 某单元的编程题列表（公开字段，不含测试检查表达式）
      const kpId = String(url.searchParams.get('kpId') || '');
      sendJSON(res, 200, { problems: problemsModule.getProblems(kpId) });
      return;
    }

    if (p === '/api/coding/quiz') {
      // 某单元选择题（来自 course 题库，前端本地判分）
      const kpId = String(url.searchParams.get('kpId') || '');
      const found = findKnowledgePoint(kpId);
      if (!found) { sendJSON(res, 200, { quiz: [] }); return; }
      sendJSON(res, 200, { quiz: found.kp.quiz || [] });
      return;
    }

    if (p === '/api/coding/submit' && req.method === 'POST') {
      // 提交判分：客观用例 + LLM 点评（P2）
      const body = await readBody(req);
      if (body.sessionId && !requireScopeAccess(res, authInfo, String(body.sessionId))) return;
      const rl = alerts.checkRateLimit('python', authInfo.user?.uid || clientIp(req));
      if (!rl.ok) { sendRateLimited(res, rl); return; }
      const kpId = String(body.kpId || '');
      const problemId = String(body.problemId || '');
      const code = String(body.code || '');
      const gradeAndRecord = async () => {
        const result = await grader.gradeSubmission(kpId, problemId, code);
        if (body.sessionId && !result.error) {
          result.record = agent.recordCodingGrade(String(body.sessionId), kpId, problemId, result, String(body.requestId || ''), crypto.createHash('sha256').update(code).digest('hex'));
          if (!result.record.ok) result.error = result.record.error || '作答保存失败，请重试';
        }
        return result;
      };
      const result = body.sessionId ? await agent.withSessionLock(String(body.sessionId), gradeAndRecord) : await gradeAndRecord();
      if (authInfo?.user?.uid && body.sessionId && !result.error) {
        try {
          const scope = agent.learningScopeId(String(body.sessionId));
          const s = agent.getSession(scope);
          const cid = s.activeCourseId || course.id;
          syncEngine.recordLiveMutation(authInfo.user.uid, 'course_learning', cid, {
            ...(s.learning || {}),
            ...(s.exam ? { exam: s.exam } : {}),
            updatedAt: new Date().toISOString(),
          });
        } catch (_) {}
      }
      logger.info('coding_submit', `提交 ${problemId} | ${result.error ? result.error : `通过 ${result.passed}/${result.total}`}`);
      sendJSON(res, 200, result);
      return;
    }

    if (p === '/api/coding/record' && req.method === 'POST') {
      // 做题区判分结果回写主会话学习状态（choice/coding → learning.kps.quizHistory + 卡点）
      const body = await readBody(req);
      const sessionId = String(body.sessionId || '');
      if (!requireScopeAccess(res, authInfo, sessionId)) return;
      const r = await agent.withSessionLock(sessionId, () => agent.recordPracticeAnswer(sessionId, body));
      if (!r.ok) { sendJSON(res, 400, { error: r.error }); return; }
      if (authInfo?.user?.uid && sessionId) {
        try {
          const scope = agent.learningScopeId(sessionId);
          const s = agent.getSession(scope);
          const cid = s.activeCourseId || course.id;
          syncEngine.recordLiveMutation(authInfo.user.uid, 'course_learning', cid, {
            ...(s.learning || {}),
            ...(s.exam ? { exam: s.exam } : {}),
            updatedAt: new Date().toISOString(),
          });
        } catch (_) {}
      }
      logger.info('coding_record', `[${sessionId}] 做题记录 ${body.kind || 'choice'} 写入 kp=${body.kpId} correct=${r.correct}`);
      sendJSON(res, 200, r);
      return;
    }

    // ---- 错题本（对话内面板）：列表 / 删除 ----
    if (p === '/api/mistakes' && req.method === 'GET') {
      // 当前会话的全部答错记录（带题目/选项/标准答案，供"点开重练"）
      const sessionId = String(url.searchParams.get('sessionId') || 'default');
      if (!requireScopeAccess(res, authInfo, sessionId)) return;
      sendJSON(res, 200, await agent.listMistakes(sessionId));
      return;
    }
    if (p === '/api/mistakes/delete' && req.method === 'POST') {
      // 按 id 删除错题记录（同时清掉该题沉淀的卡点）
      const body = await readBody(req);
      const sessionId = String(body.sessionId || 'default');
      if (!requireScopeAccess(res, authInfo, sessionId)) return;
      const r = await agent.withSessionLock(sessionId, () => agent.deleteMistakes(sessionId, body.ids || []));
      if (!r.ok) { sendJSON(res, 400, r); return; }
      logger.info('mistake_delete', `[${sessionId}] 删除错题 ${r.removed} 条`);
      sendJSON(res, 200, r);
      return;
    }

    // ---- 期末大实践（混合卷：选择题 + 代码实践题，闭卷限时）----
    if (p === '/api/exam' && req.method === 'GET') {
      const sessionId = String(url.searchParams.get('sessionId') || 'default');
      if (!requireScopeAccess(res, authInfo, sessionId)) return;
      const s = agent.getSession(sessionId);
      sendJSON(res, 200, exam.examSummary(s));
      return;
    }
    if (p === '/api/exam/start' && req.method === 'POST') {
      const body = await readBody(req);
      const sessionId = String(body.sessionId || 'default');
      if (!requireScopeAccess(res, authInfo, sessionId)) return;
      const r = await agent.withSessionLock(sessionId, () => {
        const s = agent.getSession(sessionId);
        const result = exam.startExam(s);
        if (!result.error) sessionStore.save(s);
        return result;
      });
      if (r.error) { sendJSON(res, 400, r); return; }
      logger.info('exam_start', `[${sessionId}] 期末大实践开考：${r.paper.choice.length} 选择题 + ${r.paper.coding.length} 编程题`);
      sendJSON(res, 200, r);
      return;
    }
    if (p === '/api/exam/leave' && req.method === 'POST') {
      // 闭卷约束：离开答题页仅记录次数（不直接作废，避免误伤切屏看时间）
      const body = await readBody(req);
      const sessionId = String(body.sessionId || 'default');
      if (!requireScopeAccess(res, authInfo, sessionId)) return;
      const r = await agent.withSessionLock(sessionId, () => {
        const s = agent.getSession(sessionId);
        const result = exam.noteLeave(s);
        sessionStore.save(s);
        return result;
      });
      sendJSON(res, 200, r);
      return;
    }
    if (p === '/api/exam/submit' && req.method === 'POST') {
      const body = await readBody(req);
      const sessionId = String(body.sessionId || 'default');
      if (!requireScopeAccess(res, authInfo, sessionId)) return;
      const r = await agent.withSessionLock(sessionId, async () => {
        const s = agent.getSession(sessionId);
        const result = await exam.submitExam(s, { attemptId: body.attemptId, answers: body.answers, code: body.code });
        if (!result.error) sessionStore.save(s);
        return result;
      });
      if (r.error) { sendJSON(res, 400, r); return; }
      if (authInfo?.user?.uid) {
        try {
          const scope = agent.learningScopeId(sessionId);
          const s = agent.getSession(scope);
          const cid = s.activeCourseId || course.id;
          syncEngine.recordLiveMutation(authInfo.user.uid, 'course_learning', cid, {
            ...(s.learning || {}),
            ...(s.exam ? { exam: s.exam } : {}),
            updatedAt: new Date().toISOString(),
          });
        } catch (_) {}
      }
      logger.info('exam_submit', `[${sessionId}] 期末大实践交卷：得分 ${r.attempt.score}（通过=${r.passed}）离开 ${r.attempt.leftCount} 次`);
      sendJSON(res, 200, r);
      return;
    }

    if (storage.cloud && p === '/' && (!url.search || [...url.searchParams.keys()].every(key => key === 'lang')) && /Android|iPhone|iPod|Mobile/i.test(req.headers['user-agent'] || '')) {
      res.writeHead(302, { Location: '/mobile/' + url.search, Vary: 'User-Agent', 'Cache-Control': 'no-store', ...SECURITY_HEADERS });
      res.end();
      return;
    }
    if (p === '/mobile') {
      res.writeHead(302, { Location: '/mobile/' + url.search, ...SECURITY_HEADERS });
      res.end();
      return;
    }
    // Signed-out requests never load interactive study pages or local learner data.
    if (storage.cloud && (p === '/' || p === '/mobile/' || p.endsWith('.html'))
        && !['/privacy.html', '/terms.html', '/login.html', '/admin.html'].includes(p)
        && !auth.authenticate(req, { installId: installationId, host: HOST }).ok) {
      serveStatic(req, res, '/preview.html');
      return;
    }
    if (storage.cloud && p === '/upload.html') {
      res.writeHead(302, { Location: '/?view=upload', 'Cache-Control': 'no-store', ...SECURITY_HEADERS });
      res.end();
      return;
    }
    if (storage.cloud && ['/choice.html', '/coding.html'].includes(p) && url.searchParams.get('embedded') !== '1') {
      const params = new URLSearchParams(url.searchParams);
      params.set('view', 'choice');
      res.writeHead(302, { Location: '/?' + params, 'Cache-Control': 'no-store', ...SECURITY_HEADERS });
      res.end();
      return;
    }
    if (p.startsWith('/mobile/')) {
      serveStaticFrom(req, res, MOBILE_WWW_DIR, p.slice('/mobile/'.length), { injectDesktop: false });
      return;
    }

    // 静态资源（不登陆也可直接体验产品页面，云同步与服务端个人数据受账号鉴权保护）
    serveStatic(req, res, p);
    }, modelRoute ? deviceToken : undefined, modelRoute ? req.headers['x-edupilot-model-version'] : undefined, modelRoute, sending);
  } catch (e) {
    if (!res.destroyed && !res.headersSent) sendJSON(res, e.status || e.statusCode || 500, { ok: false, error: e.message, ...(e.code ? { code: e.code, errorCode: e.code } : {}), ...(e.runId ? { runId: e.runId, harness: e.harness } : {}) });
  } finally {
    activeRequests--;
  }
}));

let stoppingDesktop = false;
function stopDesktop() {
  if (stoppingDesktop) return;
  stoppingDesktop = true;
  console.log('[desktop] Stopping the local service.');
  desktop?.close();
  server.close();
  server.closeIdleConnections();
  // Let already accepted work save its result, with a bounded shutdown period.
  let finishing = false;
  async function finish() {
    if (finishing) return;
    finishing = true;
    clearInterval(draining);
    clearTimeout(deadline);
    require('./kb/embed').closeLocal();
    const forceExit = setTimeout(() => process.exit(0), 5000);
    await dreaming.stop();
    await mcp.stop();
    sessionStore.getDb().close();
    clearTimeout(forceExit);
    process.exit(0);
  }
  const deadline = setTimeout(finish, 30000);
  const draining = setInterval(() => { if (!activeRequests) finish(); }, 100);
}

// The native app owns service lifetime; browser navigation never shuts it down.
if (process.send) {
  process.on('message', message => { if (message?.type === 'edupilot:shutdown') stopDesktop(); });
  process.on('disconnect', stopDesktop);
}

server.listen(PORT, HOST, () => {
  dreaming.start();
  console.log('==============================================');
  console.log('  Orikite 学习向导 · 教育智能体 已启动');
  console.log(`  访问地址: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  if (auth.isCloudAuthEnabled(HOST)) {
    console.log('  API 鉴权: 已启用（账号会话 / 管理员口令）');
  } else {
    console.log('  API 鉴权: 未启用（仅允许本机回环监听）');
  }
  console.log(`  LLM 模式: ${llm.runtimeInfo().label}`);
  console.log(`  提示: LLM 配置在 .env 文件（LLM_API_KEY / LLM_MODEL）`);
  console.log('==============================================');
  // MCP Server 拉起（后台执行，失败只记日志，不影响 Web 服务）
  if (!storage.cloud) mcp.start()
    .then((results) => {
      const ok = results.filter((r) => r.ok);
      if (results.length) {
        console.log(`  MCP: ${ok.length}/${results.length} 个 Server 就绪 → ${mcp.toolNames().join(', ') || '无工具'}`);
      }
    })
    .catch((e) => {
      console.warn('[mcp] 启动异常（已忽略）:', e.message);
      logger.warn('mcp_start', `启动异常: ${e.message}`);
    });
});
