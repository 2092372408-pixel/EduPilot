const fs = require('node:fs');
const path = require('node:path');

const CONFIG_FILENAME = 'connection.json';

function normalizeCloudUrl(raw) {
  let value = String(raw || '').trim();
  if (!value) return { ok: false, error: '请输入云端服务器地址' };
  if (!/^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(value)) {
    const isLocalHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(value);
    value = (isLocalHost ? 'http://' : 'https://') + value;
  }
  let parsed;
  try {
    parsed = new URL(value);
  } catch (_) {
    return { ok: false, error: '服务器地址格式无效，请检查后重试' };
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { ok: false, error: '仅支持 http:// 或 https:// 服务器地址' };
  }
  if (parsed.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)) {
    return { ok: false, error: '远程服务器需要 HTTPS 地址' };
  }
  if (!parsed.hostname) {
    return { ok: false, error: '服务器地址缺少主机名' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: '服务器地址中不允许包含账号或密码参数' };
  }
  return {
    ok: true,
    origin: parsed.origin,
    isHttps: parsed.protocol === 'https:',
  };
}

function readConnectionConfig(defaultUserData, { env = process.env, hasExistingLocalData = false, defaultLocal = false } = {}) {
  const envUrl = String(env?.EDUPILOT_CLOUD_URL || '').trim();
  if (envUrl) {
    const norm = normalizeCloudUrl(envUrl);
    if (norm.ok) {
      return { mode: 'cloud', cloudUrl: norm.origin, lockedByEnv: true };
    }
  }
  const file = path.join(defaultUserData, CONFIG_FILENAME);
  if (fs.existsSync(file)) {
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (saved && saved.mode === 'cloud') {
        const norm = normalizeCloudUrl(saved.cloudUrl);
        if (norm.ok) return { mode: 'cloud', cloudUrl: norm.origin, lockedByEnv: false };
      } else if (saved && saved.mode === 'local') {
        return { mode: 'local', cloudUrl: '', lockedByEnv: false };
      }
    } catch (_) {}
  }
  if (hasExistingLocalData || defaultLocal || Boolean(env?.EDUPILOT_APP_DATA)) {
    return { mode: 'local', cloudUrl: '', lockedByEnv: false };
  }
  return { mode: 'unconfigured', cloudUrl: '', lockedByEnv: false };
}

function writeConnectionConfig(defaultUserData, { mode, cloudUrl = '' } = {}) {
  if (mode === 'cloud') {
    const norm = normalizeCloudUrl(cloudUrl);
    if (!norm.ok) throw new Error(norm.error);
    const payload = { mode: 'cloud', cloudUrl: norm.origin, updatedAt: new Date().toISOString() };
    fs.mkdirSync(defaultUserData, { recursive: true });
    fs.writeFileSync(path.join(defaultUserData, CONFIG_FILENAME), JSON.stringify(payload, null, 2), 'utf8');
    return { mode: 'cloud', cloudUrl: norm.origin, lockedByEnv: false };
  }
  const payload = { mode: 'local', cloudUrl: '', updatedAt: new Date().toISOString() };
  fs.mkdirSync(defaultUserData, { recursive: true });
  fs.writeFileSync(path.join(defaultUserData, CONFIG_FILENAME), JSON.stringify(payload, null, 2), 'utf8');
  return { mode: 'local', cloudUrl: '', lockedByEnv: false };
}

async function probeCloudServer(origin, { timeoutMs = 6000 } = {}) {
  const norm = normalizeCloudUrl(origin);
  if (!norm.ok) return { ok: false, error: norm.error };
  try {
    const res = await fetch(`${norm.origin}/api/auth/me`, {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      return { ok: false, error: `服务器返回异常状态（HTTP ${res.status}），请确认云端服务版本是否支持账号登录` };
    }
    const data = await res.json().catch(() => null);
    if (!data || data.ok !== true || !['cloud', 'local'].includes(data.authMode)) {
      return { ok: false, error: '目标地址不是有效的 Orikite 服务端，请核对地址后重试' };
    }
    return {
      ok: true,
      origin: norm.origin,
      authMode: data.authMode,
      authenticated: Boolean(data.authenticated),
      inviteRequired: Boolean(data.inviteRequired),
    };
  } catch (e) {
    const msg = e?.name === 'TimeoutError'
      ? '连接服务器超时，请检查服务器地址、端口及防火墙配置'
      : `无法连接服务器：${e?.message || '网络不可达'}`;
    return { ok: false, error: msg };
  }
}

module.exports = {
  CONFIG_FILENAME,
  normalizeCloudUrl,
  readConnectionConfig,
  writeConnectionConfig,
  probeCloudServer,
};
