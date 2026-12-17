/* Orikite Mobile Bidirectional Incremental Sync (Offline Queue + Conflict Merge) */
(function () {
  'use strict';

  const IDB_NAME = 'edupilot_mobile_sync_v1';
  const IDB_STORE = 'kv';
  const LS_PREFIX = 'edupilot_mobile_sync_store:';

  const syncState = {
    enabled: false,
    uid: null,
    status: 'guest', // guest | synced | syncing | offline | pending | conflict | error | auth_expired
    cursor: 0,
    lastSyncedAt: null,
    pendingCount: 0,
    conflicts: [],
    usedBytes: 0,
    quotaBytes: 15 * 1024 * 1024,
    entityCount: 0,
    devices: [],
    lastError: '',
  };

  let generation = 0;
  let storageKey = '';
  let minimal = false;
  function allowed({ entityType, entityKey }) {
    return !minimal || (entityType === 'preferences' && ['study_planner', 'ui'].includes(entityKey));
  }

  let store = { cursor: 0, lastSyncedAt: null, entities: {}, outbox: [], conflicts: [] };
  let syncingPromise = null;
  let listenersBound = false;
  let retryTimer, attempts = 0;
  const sendable = entry => entry && allowed(entry) &&
    (!minimal || (entry.op !== 'delete' && entry.payload && typeof entry.payload === 'object'));

  function notify() {
    window.dispatchEvent(new CustomEvent('edupilot-mobile-sync-changed', { detail: { ...syncState } }));
  }

  function refreshDerivedStatus() {
    if (!syncState.enabled) {
      syncState.status = 'guest';
    } else if ((store.conflicts || []).length > 0) {
      syncState.status = 'conflict';
    } else if (navigator.onLine === false) {
      syncState.status = 'offline';
    } else if (store.outbox.some(sendable)) {
      syncState.status = 'pending';
    } else if (syncState.status !== 'auth_expired' && syncState.status !== 'error') {
      syncState.status = 'synced';
    }
    syncState.cursor = Number(store.cursor || 0);
    syncState.lastSyncedAt = store.lastSyncedAt || null;
    syncState.pendingCount = store.outbox.filter(sendable).length;
    syncState.conflicts = store.conflicts || [];
    notify();
  }

  function openIdb() {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (_) { resolve(null); }
    });
  }

  async function readStore(uid) {
    const key = `sync:${uid}`;
    const db = await openIdb();
    if (db) {
      const val = await new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readonly');
          const req = tx.objectStore(IDB_STORE).get(key);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        } catch (_) { resolve(null); }
      });
      if (val && typeof val === 'object') return val;
    }
    try {
      const ls = localStorage.getItem(LS_PREFIX + uid);
      if (ls) return JSON.parse(ls);
    } catch (_) {}
    return { cursor: 0, lastSyncedAt: null, entities: {}, outbox: [], conflicts: [] };
  }

  async function writeStore(uid, data) {
    try { localStorage.setItem(LS_PREFIX + uid, JSON.stringify(data)); } catch (_) {}
    const db = await openIdb();
    if (db) {
      await new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).put(data, `sync:${uid}`);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch (_) { resolve(); }
      });
    }
  }

  function bindNativeListeners() {
    if (listenersBound) return;
    listenersBound = true;
    setInterval(() => {
      if (syncState.enabled && !document.hidden && navigator.onLine !== false) syncNow({ silent: true });
    }, 60000);
    window.addEventListener('online', () => {
      refreshDerivedStatus();
      if (syncState.enabled) syncNow().catch(() => {});
    });
    window.addEventListener('offline', () => refreshDerivedStatus());
    window.addEventListener('edupilot-mobile-auth-expired', () => {
      configure(null);
      syncState.status = 'auth_expired';
      notify();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && syncState.enabled) syncNow({ silent: true });
    });
    const net = window.Capacitor?.Plugins?.Network;
    if (net?.addListener) {
      net.addListener('networkStatusChange', (st) => {
        if (st?.connected && syncState.enabled) syncNow().catch(() => {});
        else refreshDerivedStatus();
      });
    }
    const capApp = window.Capacitor?.Plugins?.App;
    if (capApp?.addListener) {
      capApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive && syncState.enabled) syncNow().catch(() => {});
      });
    }
  }

  async function configure(authData) {
    bindNativeListeners();
    const revision = ++generation;
    clearTimeout(retryTimer);
    attempts = 0;
    syncingPromise = null;
    minimal = authData?.authMode === 'cloud';
    Object.assign(syncState, { enabled: false, devices: [], usedBytes: 0, entityCount: 0, lastError: '' });
    if (!authData?.cloudSyncEnabled || !authData?.user?.uid) {
      syncState.enabled = false;
      syncState.uid = null;
      store = { cursor: 0, lastSyncedAt: null, entities: {}, outbox: [], conflicts: [] };
      refreshDerivedStatus();
      return { enabled: false };
    }
    syncState.enabled = false;
    syncState.uid = authData.user.uid;
    syncState.status = 'synced';
    storageKey = window.EduMobileApi.getState().serverUrl + ':' + syncState.uid;
    const loaded = await readStore(storageKey);
    if (revision !== generation) return { enabled: false };
    store = loaded;
    syncState.enabled = true;
    if (!store.entities) store.entities = {};
    store.outbox = Array.isArray(store.outbox) ? store.outbox.filter(Boolean) : [];
    if (!store.conflicts) store.conflicts = [];
    refreshDerivedStatus();
    await syncNow({ silent: true });
    await refreshStatusMeta().catch(() => {});
    return { enabled: true, uid: syncState.uid };
  }

  async function enqueue(entityType, entityKey, payload, { op = 'upsert' } = {}) {
    if (!syncState.enabled || !syncState.uid) return false;
    if (!allowed({ entityType, entityKey })) return false;
    const compound = `${entityType}:${entityKey}`;
    const existing = store.entities[compound];
    const baseVersion = existing ? Number(existing.version || 0) : null;
    const mut = {
      mutationId: 'mob-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
      entityType,
      entityKey,
      op,
      payload,
      updatedAt: Date.now(),
      ...(baseVersion != null ? { baseVersion } : {}),
    };
    const idx = store.outbox.findIndex((m) => m.entityType === entityType && m.entityKey === entityKey);
    if (idx >= 0) store.outbox[idx] = { ...store.outbox[idx], ...mut, baseVersion: store.outbox[idx].baseVersion ?? baseVersion };
    else store.outbox.push(mut);
    await writeStore(storageKey, store);
    refreshDerivedStatus();
    if (navigator.onLine !== false) syncNow({ silent: true }).catch(() => {});
    return true;
  }

  async function syncNow({ silent = false } = {}) {
    if (!syncState.enabled || !syncState.uid) return { ok: false, error: '未登录' };
    if (syncingPromise) return syncingPromise;

    const revision = generation;
    syncingPromise = (async () => {
      const apiState = window.EduMobileApi.getState();
      syncState.status = 'syncing';
      syncState.lastError = '';
      notify();

      const outboxBatch = (store.outbox || []).filter(sendable).slice(0, 80);
      const res = await window.EduMobileApi.request('/api/sync/exchange', {
        method: 'POST',
        body: {
          deviceId: apiState.deviceId,
          deviceName: apiState.deviceName,
          platform: apiState.platform === 'web' ? 'android' : apiState.platform,
          uid: syncState.uid,
          since: store.cursor || 0,
          limit: 200,
          mutations: outboxBatch,
        },
      });

      if (revision !== generation) return { ok: false };
      clearTimeout(retryTimer);
      if (!res.ok || !res.data?.ok) {
        if (navigator.onLine !== false && (res.status === 0 || res.status === 429 || res.status >= 500) && attempts < 3) {
          retryTimer = setTimeout(() => syncNow({ silent: true }), 2000 * 2 ** attempts++);
          syncState.status = 'retrying';
          notify();
          return { ok: false, retrying: true };
        }
        if (res.status === 401 || res.status === 403) syncState.status = 'auth_expired';
        else if (res.status === 0) syncState.status = 'offline';
        else syncState.status = 'error';
        syncState.lastError = res.data?.error || res.error || `HTTP ${res.status}`;
        if (!silent) notify();
        else refreshDerivedStatus();
        return { ok: false, error: syncState.lastError };
      }

      attempts = 0;
      const data = res.data;
      const doneIds = new Set();
      for (const r of data.results || []) {
        if (r.entity) store.entities[r.entityType + ':' + r.entityKey] = r.entity;
        if (r.ok || r.status === 'conflict') doneIds.add(r.mutationId);
      }
      store.outbox = (store.outbox || []).filter((m) => !doneIds.has(m.mutationId));

      for (const ch of data.changes || []) {
        const key = `${ch.entityType}:${ch.entityKey}`;
        if (ch.deleted) delete store.entities[key];
        else store.entities[key] = ch;
        if (ch.entityType === 'preferences' && ch.entityKey === 'ui' && !ch.deleted && ch.payload) {
          window.dispatchEvent(new CustomEvent('edupilot-mobile-prefs-synced', { detail: ch.payload }));
        }
        if (ch.entityType === 'preferences' && ch.entityKey === 'study_planner' && !ch.deleted && ch.payload) {
          window.dispatchEvent(new CustomEvent('edupilot-mobile-planner-synced', { detail: ch.payload }));
        }
      }
      store.cursor = Number(data.cursor || store.cursor || 0);
      store.lastSyncedAt = new Date().toISOString();

      const cRes = await window.EduMobileApi.request('/api/sync/conflicts?status=open');
      if (revision !== generation) return { ok: false };
      if (cRes.ok && Array.isArray(cRes.data?.conflicts)) {
        store.conflicts = cRes.data.conflicts;
      }
      await writeStore(storageKey, store);
      if (revision !== generation) return { ok: false };
      const rejected = (data.results || []).find(r => !r.ok && r.status !== 'conflict');
      if (rejected) {
        syncState.status = 'error';
        syncState.lastError = rejected.error;
        notify();
        return { ok: false, error: rejected.error };
      }
      if (data.hasMore || store.outbox.some(sendable)) setTimeout(() => syncNow({ silent: true }), 250);
      syncState.status = 'synced';
      refreshDerivedStatus();
      window.dispatchEvent(new CustomEvent('edupilot-mobile-remote-applied', { detail: { changes: data.changes || [] } }));
      return { ok: true, applied: (data.changes || []).length, conflicts: store.conflicts.length };
    })().finally(() => { if (revision === generation) syncingPromise = null; });

    return syncingPromise;
  }

  async function refreshStatusMeta() {
    if (!syncState.enabled) return null;
    const apiState = window.EduMobileApi.getState();
    const revision = generation;
    const res = await window.EduMobileApi.request(`/api/sync/status?deviceId=${encodeURIComponent(apiState.deviceId)}`);
    if (revision !== generation || !res.ok || !res.data?.ok) return null;
    syncState.usedBytes = Number(res.data.usedBytes || 0);
    syncState.quotaBytes = Number(res.data.quotaBytes || 15 * 1024 * 1024);
    syncState.entityCount = Number(res.data.entityCount || 0);
    syncState.devices = res.data.devices || [];
    notify();
    return res.data;
  }

  async function resolveConflict(conflictId, strategy) {
    const apiState = window.EduMobileApi.getState();
    const res = await window.EduMobileApi.request(`/api/sync/conflicts/${encodeURIComponent(conflictId)}/resolve`, {
      method: 'POST',
      body: { strategy, deviceId: apiState.deviceId },
    });
    if (!res.ok || !res.data?.ok) return { ok: false, error: res.data?.error || '解决冲突失败' };
    await syncNow({ silent: true });
    return { ok: true };
  }

  async function exportBackup() {
    const res = await window.EduMobileApi.request('/api/sync/export');
    if (!res.ok || !res.data) throw new Error(res.data?.error || '导出失败');
    return res.data;
  }

  async function importBackup(bundle, strategy = 'merge') {
    const apiState = window.EduMobileApi.getState();
    const res = await window.EduMobileApi.request('/api/sync/import', {
      method: 'POST',
      body: { bundle, strategy, deviceId: apiState.deviceId },
      timeoutMs: 30000,
    });
    if (!res.ok || !res.data?.ok) throw new Error(res.data?.error || '恢复备份失败');
    await syncNow({ silent: true });
    return res.data;
  }

  window.EduMobileSync = {
    configure,
    enqueue,
    syncNow,
    refreshStatusMeta,
    resolveConflict,
    exportBackup,
    importBackup,
    getState: () => ({ ...syncState }),
    getEntities: () => ({ ...(store.entities || {}) }),
  };
})();
