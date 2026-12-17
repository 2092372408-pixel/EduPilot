/**
 * store/logger.js — 运行日志留存（文件型，JSONL，自动密钥脱敏）
 * ------------------------------------------------------------
 * 目的：前端断开/network error/工具被拒等任何异常都可追溯。
 * 每行一条 JSON：{ at, level, tag, sessionId?, msg, data? }
 * 文件：data/logs/runtime-YYYY-MM-DD.jsonl（按天滚动，追加写）
 */

const fs = require('fs');
const path = require('path');

const LOG_DIR = path.join(__dirname, '..', '..', 'data', 'logs');

function redactSecrets(text) {
  let out = String(text || '');
  out = out.replace(/(Bearer\s+)[A-Za-z0-9._-]{8,}/gi, '$1[REDACTED]');
  out = out.replace(/\bsk-[A-Za-z0-9._-]{10,}\b/g, '[REDACTED]');
  for (const envName of ['LLM_API_KEY', 'EDUOWL_AUTH_TOKEN', 'EDUOWL_ADMIN_TOKEN', 'EDUOWL_SESSION_SECRET', 'DASHSCOPE_API_KEY', 'SILICONFLOW_API_KEY']) {
    const val = String(process.env[envName] || '').trim();
    if (val && val.length >= 6 && out.includes(val)) {
      out = out.split(val).join('[REDACTED]');
    }
  }
  return out;
}

function sanitizeData(value) {
  if (value === undefined) return undefined;
  try {
    const raw = JSON.stringify(value);
    return JSON.parse(redactSecrets(raw));
  } catch (_) {
    return redactSecrets(String(value)).slice(0, 400);
  }
}

function logFile() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return path.join(LOG_DIR, `runtime-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.jsonl`);
}

function write(level, tag, msg, data) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    const entry = {
      at: new Date().toISOString(),
      level,
      tag,
      ...(require('../cloud-storage').cloud ? {} : { msg: redactSecrets(msg), data: sanitizeData(data) }),
    };
    for (const k of Object.keys(entry)) if (entry[k] === undefined) delete entry[k];
    fs.appendFileSync(logFile(), JSON.stringify(entry) + '\n', 'utf8');
  } catch (e) {
    console.error('[logger] 写日志失败:', e.message);
  }
}

const logger = {
  info: (tag, msg, data) => write('info', tag, msg, data),
  warn: (tag, msg, data) => write('warn', tag, msg, data),
  error: (tag, msg, data) => write('error', tag, msg, data),
  /** 读取最近 N 条（后台页查看用，支持按级别过滤） */
  tail(n = 50, level = '') {
    try {
      const f = logFile();
      if (!fs.existsSync(f)) return [];
      const lines = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean);
      const parsed = lines.map((l) => { try { return JSON.parse(l); } catch (_) { return { raw: l }; } });
      const filtered = level && ['info', 'warn', 'error'].includes(level)
        ? parsed.filter((item) => item.level === level)
        : parsed;
      return filtered.slice(-n);
    } catch (_) { return []; }
  },
};

module.exports = logger;
