/* Orikite Mobile API Client (Capacitor Android & iOS + Web Fallback) */
(function () {
  'use strict';

  const native = window.Capacitor?.isNativePlatform?.() === true;
  const KEY_SERVER = 'edupilot_mobile_server_url';
  const KEY_TOKEN = 'edupilot_mobile_session_token';
  const KEY_DEVICE_ID = 'edupilot_mobile_device_id';
  const KEY_LANG = 'edupilot_mobile_lang';

  const state = {
    serverUrl: '',
    sessionToken: '',
    deviceId: '',
    lang: 'zh',
    ready: false,
  };

  function capPlugin(name) {
    return window.Capacitor?.Plugins?.[name] || null;
  }

  async function prefGet(key) {
    const prefs = capPlugin('Preferences');
    if (prefs?.get) {
      try {
        const res = await prefs.get({ key });
        if (res && typeof res.value === 'string') return res.value;
      } catch (_) {}
    }
    if (key.startsWith(KEY_TOKEN)) return '';
    try { return localStorage.getItem(key) || ''; } catch (_) { return ''; }
  }

  async function prefSet(key, value) {
    const val = String(value || '');
    try {
      if (val && !key.startsWith(KEY_TOKEN)) localStorage.setItem(key, val);
      else localStorage.removeItem(key);
    } catch (_) {}
    const prefs = capPlugin('Preferences');
    if (prefs) {
      try {
        if (val) await prefs.set({ key, value: val });
        else await prefs.remove({ key });
      } catch (_) {}
    }
  }

  function getSimOs() {
    try {
      const sp = new URLSearchParams(location.search || '');
      const sim = (sp.get('sim_os') || '').toLowerCase();
      if (sim === 'ios' || sim === 'android') return sim;
    } catch (_) {}
    return '';
  }

  function detectPlatform() {
    const simOs = getSimOs();
    if (simOs) return simOs;
    const capPlatform = window.Capacitor?.getPlatform?.();
    if (capPlatform === 'android' || capPlatform === 'ios') return capPlatform;
    const ua = navigator.userAgent || '';
    if (/Android/i.test(ua)) return 'android';
    if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
    return 'web';
  }

  function getDeviceName() {
    const p = detectPlatform();
    if (p === 'android') return 'Android · Orikite App';
    if (p === 'ios') return 'iOS · Orikite App';
    return 'Mobile · Orikite';
  }

  function normalizeServerUrl(raw) {
    let v = String(raw || '').trim();
    if (!v) return { ok: false, error: '请输入云端服务器地址' };
    if (!/^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(v)) {
      const isLocal = /^(?:localhost|127\.0\.0\.1|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/i.test(v);
      v = (isLocal ? 'http://' : 'https://') + v;
    }
    try {
      const u = new URL(v);
      if (!['http:', 'https:'].includes(u.protocol)) return { ok: false, error: '仅支持 http:// 或 https:// 地址' };
      if (!u.hostname || u.username || u.password) return { ok: false, error: '服务器地址格式无效' };
      if (u.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) return { ok: false, error: '请使用 HTTPS 服务器地址' };
      if (!native && u.origin !== location.origin) return { ok: false, error: '网页版仅连接本站' };
      return { ok: true, origin: u.origin };
    } catch (_) {
      return { ok: false, error: '服务器地址格式无效，请检查后重试' };
    }
  }

  async function init() {
    if (state.ready) return state;
    const simOs = getSimOs();
    if (simOs) {
      document.documentElement.setAttribute('data-sim-os', simOs);
    }
    const saved = native ? normalizeServerUrl(await prefGet(KEY_SERVER) || 'https://edupilot.online') : null;
    state.serverUrl = native ? (saved.ok ? saved.origin : '') : location.origin;
    try { localStorage.removeItem(KEY_TOKEN); } catch (_) {}
    if (native && state.serverUrl) state.sessionToken = await prefGet(KEY_TOKEN + ':' + state.serverUrl);
    state.deviceId = await prefGet(KEY_DEVICE_ID);
    if (!state.deviceId) {
      state.deviceId = 'mob-' + (crypto.randomUUID ? crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)));
      await prefSet(KEY_DEVICE_ID, state.deviceId);
    }
    const savedLang = await prefGet(KEY_LANG);
    const requested = new URLSearchParams(location.search).get('lang');
    if (!native && ['en','zh'].includes(requested)) localStorage.setItem('eduowl_lang', requested);
    const language = native ? savedLang : localStorage.getItem('eduowl_lang') || savedLang ||
      document.documentElement.dataset.autoLang || navigator.language;
    state.lang = language && !/^zh/i.test(language) ? 'en' : 'zh';
    state.ready = true;
    return state;
  }

  async function setServerUrl(raw) {
    const norm = normalizeServerUrl(raw);
    if (!norm.ok) return norm;
    if (state.serverUrl !== norm.origin) await setSessionToken('');
    state.serverUrl = norm.origin;
    await prefSet(KEY_SERVER, norm.origin);
    return { ok: true, origin: norm.origin };
  }

  async function setSessionToken(token) {
    if (!native) return;
    state.sessionToken = String(token || '');
    await prefSet(KEY_TOKEN + ':' + state.serverUrl, state.sessionToken);
  }

  async function setLang(lang) {
    state.lang = lang === 'en' ? 'en' : 'zh';
    await prefSet(KEY_LANG, state.lang);
    if (!native) {
      localStorage.setItem('eduowl_lang', state.lang);
      const url = new URL(location.href);
      url.searchParams.delete('lang');
      history.replaceState(history.state, '', url);
    }
  }

  function buildHeaders(extra = {}) {
    const h = {
      'X-EduPilot-Client': native ? 'mobile' : 'mobile-web',
      'X-Device-Id': state.deviceId || 'mob-default',
      'X-Device-Name': getDeviceName(),
      'X-EduPilot-Lang': state.lang || 'zh',
      ...extra,
    };
    const uid = window.EduMobileSync?.getState()?.uid;
    if (uid) h['X-EduPilot-Uid'] = uid;
    if (state.sessionToken) h.Authorization = 'Bearer ' + state.sessionToken;
    return h;
  }

  async function request(route, { method, body, headers = {}, timeoutMs = 15000 } = {}) {
    await init();
    if (!state.serverUrl) {
      return { ok: false, status: 0, error: '未配置云端服务器地址' };
    }
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const res = await fetch(state.serverUrl + route, {
        credentials: native ? 'omit' : 'same-origin', redirect: 'error',
        method: method || (body ? 'POST' : 'GET'),
        headers: buildHeaders({ ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers, ...window.EduKeys.headers(route, state.serverUrl) }),
        ...(body ? { body: JSON.stringify(body) } : {}),
        ...(ctrl ? { signal: ctrl.signal } : {}),
      });
      const text = await res.text();
      let data = null;
      try { data = JSON.parse(text); } catch (_) { data = { error: text }; }
      if ((res.status === 401 && (state.sessionToken || window.EduMobileSync?.getState()?.enabled)) || data?.code === 'account_changed') {
        await setSessionToken('');
        window.dispatchEvent(new CustomEvent('edupilot-mobile-auth-expired'));
      }
      return { ok: res.ok, status: res.status, data };
    } catch (e) {
      return { ok: false, status: 0, error: e?.name === 'AbortError' ? '连接超时' : (e?.message || '网络不可达') };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function uploadRaw(route, binaryBody, { filename = 'material.pdf', headers = {}, timeoutMs = 120000 } = {}) {
    await init();
    if (!state.serverUrl) return { ok: false, status: 0, error: '未配置云端服务器地址' };
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const res = await fetch(state.serverUrl + route, {
        credentials: native ? 'omit' : 'same-origin', redirect: 'error',
        method: 'POST',
        headers: buildHeaders({ 'X-Filename': encodeURIComponent(filename), ...headers }),
        body: binaryBody,
        ...(ctrl ? { signal: ctrl.signal } : {}),
      });
      const text = await res.text();
      let data = null;
      try { data = JSON.parse(text); } catch (_) { data = { error: text }; }
      if ((res.status === 401 && (state.sessionToken || window.EduMobileSync?.getState()?.enabled)) || data?.code === 'account_changed') {
        await setSessionToken('');
        window.dispatchEvent(new CustomEvent('edupilot-mobile-auth-expired'));
      }
      return { ok: res.ok, status: res.status, data };
    } catch (e) {
      return { ok: false, status: 0, error: e?.name === 'AbortError' ? '上传超时' : (e?.message || '网络不可达') };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function streamChat(payload, onEvent) {
    await init();
    if (!state.serverUrl) throw new Error('未配置云端服务器地址');
    const res = await fetch(state.serverUrl + '/api/chat/stream', {
      credentials: native ? 'omit' : 'same-origin', redirect: 'error',
      method: 'POST',
      headers: buildHeaders({ 'Content-Type': 'application/json', ...window.EduKeys.headers('/api/chat/stream', state.serverUrl) }),
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err?.error || `HTTP ${res.status}`);
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const frames = buf.split('\n\n');
      buf = frames.pop() || '';
      for (const frame of frames) {
        let evName = 'message';
        const dataLines = [];
        for (const line of frame.split('\n')) {
          if (line.startsWith('event:')) evName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
        }
        if (!dataLines.length) continue;
        try {
          const parsed = JSON.parse(dataLines.join('\n'));
          onEvent(evName, parsed);
        } catch (_) {}
      }
    }
  }

  async function probeServer(rawUrl) {
    const norm = normalizeServerUrl(rawUrl);
    if (!norm.ok) return norm;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 7000) : null;
    try {
      const res = await fetch(norm.origin + '/api/auth/me', {
        method: 'GET',
        headers: { 'X-EduPilot-Client': 'mobile' },
        ...(ctrl ? { signal: ctrl.signal } : {}),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || data.ok !== true) {
        return { ok: false, error: `服务器响应异常（HTTP ${res.status}）` };
      }
      return { ok: true, origin: norm.origin, auth: data };
    } catch (e) {
      return { ok: false, error: e?.name === 'AbortError' ? '连接服务器超时' : (e?.message || '无法连接服务器') };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  window.EduMobileApi = {
    init,
    getState: () => ({ ...state, native, platform: detectPlatform(), deviceName: getDeviceName() }),
    detectPlatform,
    getDeviceName,
    normalizeServerUrl,
    setServerUrl,
    setSessionToken,
    setLang,
    probeServer,
    request,
    uploadRaw,
    streamChat,
  };
})();
