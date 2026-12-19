/**
 * server/alerts.js — 轻量级限流器、结构化告警中心与实时依赖健康诊断
 * ----------------------------------------------------------------------------
 * 面向小批量云端部署：
 *   1) 按 IP/用户分桶滑动窗口限流（防暴力登录、防死循环耗尽模型额度或 CPU）
 *   2) 结构化告警环形缓冲（联网异常 / 模型超时 / 429 / 401 / 沙箱拦截 / 鉴权失败）
 *   3) 实时健康诊断（SQLite / Python 沙箱 / LLM 配置 / 原生联网能力 / MCP / 内存）
 */

const { execFileSync } = require('child_process');
const logger = require('./store/logger');

const MAX_ALERTS = 200;
const alerts = [];
let alertSeq = 0;

/* ----------------------------- 1. 滑动窗口限流 ----------------------------- */
const RATE_BUCKETS = {
  trial: { windowMs: 60000, max: 240, label: '试学计数' },
  auth: { windowMs: 5 * 60 * 1000, max: 25, label: '登录/注册' },
  mail: { windowMs: 10 * 60 * 1000, max: 6, label: '邮箱验证码' },
  python: { windowMs: 60 * 1000, max: 30, label: '代码运行' },
  upload: { windowMs: 5 * 60 * 1000, max: 15, label: '文件上传' },
  sync: { windowMs: 60 * 1000, max: 90, label: '云同步请求' },
  account: { windowMs: 5 * 60 * 1000, max: 20, label: '账号安全操作' },
};

const hitStore = new Map();
const rateStats = { totalBlocked: 0, byBucket: { trial: 0, auth: 0, mail: 0, chat: 0, python: 0, upload: 0, sync: 0, account: 0 } };

function checkRateLimit(bucket, key) {
  const cfg = RATE_BUCKETS[bucket];
  if (!cfg) return { ok: true };
  if (process.env.EDUOWL_DISABLE_RATE_LIMIT === '1') return { ok: true };
  const now = Date.now();
  const composite = `${bucket}:${key || 'anon'}`;
  const list = (hitStore.get(composite) || []).filter((ts) => now - ts < cfg.windowMs);
  if (list.length >= cfg.max) {
    hitStore.set(composite, list);
    const retryAfterSec = Math.max(1, Math.ceil((cfg.windowMs - (now - list[0])) / 1000));
    rateStats.totalBlocked += 1;
    rateStats.byBucket[bucket] = (rateStats.byBucket[bucket] || 0) + 1;
    recordAlert({
      severity: 'warn',
      category: 'rate_limit',
      code: 'RATE_LIMITED',
      message: `${cfg.label}触发限流（${cfg.max}次/${Math.round(cfg.windowMs / 1000)}s），已拦截`,
      detail: { bucket, key: String(key || '').slice(0, 64), retryAfterSec },
      hint: '若是正常高并发测试，可适当调大限流阈值或分散请求频率。',
    });
    return {
      ok: false,
      retryAfterSec,
      error: `操作过于频繁（${cfg.label}），请 ${retryAfterSec} 秒后再试`,
    };
  }
  list.push(now);
  hitStore.set(composite, list);
  if (hitStore.size > 4000) {
    for (const [k, arr] of hitStore) {
      if (!arr.length || now - arr[arr.length - 1] > 10 * 60 * 1000) hitStore.delete(k);
    }
  }
  return { ok: true, remaining: cfg.max - list.length };
}

/* ----------------------------- 2. 结构化告警中心 ----------------------------- */
const CATEGORY_HINTS = {
  web_search: '请检查当前模型是否支持原生联网，以及服务器出网与上游供应商配额是否正常。',
  llm: '请检查 API Key 是否有效、余额是否充足、网络是否可直连目标模型服务地址。',
  network: '请检查云服务器出口网络、DNS 解析及上游接口连通性。',
  sandbox: '检测到不允许的 Python 操作或代码超时，系统沙箱已安全拦截。',
  auth: '检测到无效凭据或跨站请求，已按安全边界拦截。',
  mail: '请检查 SMTP / Resend 配置及发信域名状态，避免高频发送触发限流。',
  rate_limit: '触发频率保护，可确认是否为异常脚本或集中并发测试。',
  system: '请查看运行日志排查服务端异常堆栈。',
};

function recordAlert({ severity = 'warn', category = 'system', code = '', message = '', sessionId = '', detail = null, hint = '' } = {}) {
  const sev = severity === 'error' ? 'error' : 'warn';
  const cat = String(category || 'system');
  const item = {
    id: ++alertSeq,
    at: new Date().toISOString(),
    ts: Date.now(),
    severity: sev,
    category: cat,
    code: String(code || '').slice(0, 64),
    message: String(message || '').slice(0, 320),
    sessionId: sessionId ? String(sessionId).slice(0, 120) : '',
    hint: String(hint || CATEGORY_HINTS[cat] || '').slice(0, 240),
    detail: detail ? JSON.parse(JSON.stringify(detail)) : null,
  };
  alerts.push(item);
  if (alerts.length > MAX_ALERTS) alerts.splice(0, alerts.length - MAX_ALERTS);
  if (sev === 'error') logger.error(`alert:${cat}`, item.message, { code: item.code, sessionId: item.sessionId || undefined });
  else logger.warn(`alert:${cat}`, item.message, { code: item.code, sessionId: item.sessionId || undefined });
  return item;
}

function listAlerts({ category = '', severity = '', limit = 80 } = {}) {
  let out = alerts;
  if (category && category !== 'all') out = out.filter((a) => a.category === category);
  if (severity && severity !== 'all') out = out.filter((a) => a.severity === severity);
  const max = Math.min(MAX_ALERTS, Math.max(1, Number(limit) || 80));
  return out.slice(-max).reverse();
}

function alertSummary() {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const recent = alerts.filter((a) => a.ts >= cutoff);
  const byCategory = {};
  let errors = 0;
  let warnings = 0;
  for (const a of recent) {
    if (a.severity === 'error') errors += 1;
    else warnings += 1;
    byCategory[a.category] = (byCategory[a.category] || 0) + 1;
  }
  return {
    last24hTotal: recent.length,
    errors,
    warnings,
    byCategory,
    latest: alerts.length ? alerts[alerts.length - 1] : null,
  };
}

/* ----------------------------- 3. 实时依赖诊断 ----------------------------- */
let cachedPython = null;
let cachedPythonAt = 0;

function checkPythonHealth() {
  const now = Date.now();
  if (cachedPython && now - cachedPythonAt < 60000) return cachedPython;
  try {
    const { resolvePython } = require('./python');
    const bin = resolvePython();
    const version = execFileSync(bin, ['--version'], { encoding: 'utf8', timeout: 3000, windowsHide: true }).trim();
    cachedPython = { ok: true, binary: bin, version };
  } catch (e) {
    cachedPython = { ok: false, error: e.message || 'Python 不可用' };
  }
  cachedPythonAt = now;
  return cachedPython;
}

function runDiagnostics({ llm, webConfig, mcp, sessionStore, authInfo = {} } = {}) {
  const runtime = llm.runtimeInfo();
  const web = webConfig.getConfig();
  const mcpSummary = mcp.summary();
  const py = checkPythonHealth();
  let sqliteOk = false;
  try {
    sessionStore.getDb().prepare('SELECT 1').get();
    sqliteOk = true;
  } catch (_) {}
  const mem = process.memoryUsage();
  const mailStatus = authInfo.mail || require('./mailer').getMailStatus();
  const mailDiagStatus = mailStatus.configured
    ? 'ok'
    : (authInfo.authMode === 'cloud' && authInfo.emailVerifyRequired ? 'warn' : 'ok');
  const mailDiagDetail = mailStatus.configured
    ? `${mailStatus.provider} 已就绪${mailStatus.host ? ` (${mailStatus.host}:${mailStatus.port})` : ''}`
    : (authInfo.authMode === 'cloud' && authInfo.emailVerifyRequired
      ? '尚未配置 SMTP 或 Resend，云端用户无法收到注册验证码'
      : '本地模式无需配置');
  const checks = [
    {
      id: 'sqlite',
      name: 'SQLite 持久化存储',
      status: sqliteOk ? 'ok' : 'error',
      detail: sqliteOk ? '数据库连接正常' : 'SQLite 不可用',
    },
    {
      id: 'mail',
      name: '邮箱验证码服务',
      status: mailDiagStatus,
      detail: mailDiagDetail,
    },
    {
      id: 'llm',
      name: 'AI 大模型接入',
      status: runtime.mode === 'api' ? 'ok' : 'warn',
      detail: runtime.mode === 'api' ? `${runtime.provider} · ${runtime.model} (${runtime.engine})` : '尚未配置 API Key，无法发起对话',
    },
    {
      id: 'web_search',
      name: '模型原生联网能力',
      status: web.supported && web.hasKey ? 'ok' : 'warn',
      detail: web.supported && web.hasKey ? `已就绪（${web.provider} / ${web.protocol}）` : (web.reason || '当前模型未启用原生联网'),
    },
    {
      id: 'python',
      name: 'Python 代码沙箱与规则内核',
      status: py.ok ? 'ok' : 'error',
      detail: py.ok ? py.version : `异常：${py.error}`,
    },
    {
      id: 'mcp',
      name: 'MCP 工具服务',
      status: (mcpSummary.ready || 0) > 0 || (mcpSummary.enabled ?? 0) === 0 ? 'ok' : 'warn',
      detail: `${mcpSummary.ready || 0}/${mcpSummary.enabled ?? 0} 个 Server 就绪（${mcpSummary.tools ?? 0} 个工具）`,
    },
  ];
  return {
    ok: checks.every((c) => c.status !== 'error'),
    uptimeSec: Math.round(process.uptime()),
    memoryMB: {
      rss: Math.round(mem.rss / 1048576),
      heapUsed: Math.round(mem.heapUsed / 1048576),
    },
    checks,
    rateLimit: { ...rateStats, rules: RATE_BUCKETS },
    alerts: alertSummary(),
    deployment: authInfo,
  };
}

module.exports = {
  checkRateLimit,
  recordAlert,
  listAlerts,
  alertSummary,
  runDiagnostics,
  rateStats,
};
