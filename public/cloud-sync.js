/* Orikite Client Cloud Sync & Guest Experience Runtime */
(function () {
  'use strict';

  const GUEST_KEY = 'edupilot_guest_state_v1';
  const DEVICE_ID_KEY = 'edupilot_device_id';
  const IDB_NAME = 'edupilot_sync_v1';
  const IDB_STORE = 'kv';
  const LS_PREFIX = 'edupilot_sync_store:';

  function getDeviceId() {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = 'dev-' + (crypto.randomUUID ? crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)));
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  }

  function getDeviceName() {
    const ua = navigator.userAgent || '';
    const os = /Windows/i.test(ua) ? 'Windows' : /Mac/i.test(ua) ? 'macOS' : /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iOS' : 'Linux';
    const br = /Edg\//i.test(ua) ? 'Edge' : /Chrome\//i.test(ua) ? 'Chrome' : /Firefox\//i.test(ua) ? 'Firefox' : /Safari\//i.test(ua) ? 'Safari' : 'Browser';
    return `${os} · ${br}`;
  }

  /* ---------------- Guest Local Trial Store ---------------- */
  const catalogCache = new Map();

  function emptyGuestState() {
    return {
      profile: { nickname: '', avatar: 'mist', bio: '' },
      courseLearning: {},
      notes: {},
      links: [],
      updatedAt: null,
    };
  }

  function readGuestState() {
    try {
      const raw = localStorage.getItem(GUEST_KEY);
      if (!raw) return emptyGuestState();
      const parsed = JSON.parse(raw);
      return { ...emptyGuestState(), ...(parsed && typeof parsed === 'object' ? parsed : {}) };
    } catch (_) {
      return emptyGuestState();
    }
  }

  function writeGuestState(next) {
    next.updatedAt = new Date().toISOString();
    localStorage.setItem(GUEST_KEY, JSON.stringify(next));
    return next;
  }

  const EduGuest = {
    async getCatalog(lang) {
      const l = lang || (window.eduLanguage?.() === 'en' ? 'en' : 'zh');
      if (catalogCache.has(l)) return catalogCache.get(l);
      const res = await (window.eduFetch || fetch)(`/api/guest/catalog?lang=${encodeURIComponent(l)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      catalogCache.set(l, data);
      return data;
    },
    getState: readGuestState,
    setProfile(patch) {
      const st = readGuestState();
      st.profile = { ...(st.profile || {}), ...patch, updatedAt: new Date().toISOString() };
      return writeGuestState(st).profile;
    },
    recordChoiceAnswer(courseId, kpId, question, userAnswer, correct, explanation) {
      const st = readGuestState();
      const cid = courseId || 'python-intro';
      if (!st.courseLearning[cid]) st.courseLearning[cid] = { progressVersion: 3, kps: {}, quizzes: {} };
      const kps = st.courseLearning[cid].kps;
      if (!kps[kpId]) {
        kps[kpId] = { phase: 'learning', quizTotal: 0, quizCorrect: 0, quizHistory: [], checks: { preview: null, learn: null, review: null } };
      }
      const rec = kps[kpId];
      rec.quizTotal = (Number(rec.quizTotal) || 0) + 1;
      if (correct) rec.quizCorrect = (Number(rec.quizCorrect) || 0) + 1;
      rec.quizHistory = [...(rec.quizHistory || []), {
        id: 'guest-' + Date.now().toString(36),
        question,
        userAnswer,
        correct: Boolean(correct),
        explanation: explanation || '',
        at: new Date().toISOString(),
      }];
      rec.lastActivity = new Date().toISOString();
      if (rec.phase === 'not_started') rec.phase = 'learning';
      writeGuestState(st);
      return rec;
    },
    upsertNote(nodeId, courseId, text) {
      const st = readGuestState();
      st.notes[nodeId] = { nodeId, courseId: courseId || String(nodeId).split(':')[0], text: String(text || ''), updatedAt: Date.now() };
      writeGuestState(st);
      return st.notes[nodeId];
    },
    upsertLink(link) {
      const st = readGuestState();
      const id = link.id || `guest-${link.source}->${link.target}:${link.relation || 'related'}`;
      const entry = { ...link, id, provenance: 'personal', confirmed: true, editable: true, updatedAt: Date.now() };
      const idx = st.links.findIndex((l) => l.id === id);
      if (idx >= 0) st.links[idx] = entry;
      else st.links.push(entry);
      writeGuestState(st);
      return entry;
    },
    deleteLink(linkId) {
      const st = readGuestState();
      st.links = st.links.filter((l) => l.id !== linkId);
      writeGuestState(st);
    },
    hasData() {
      const st = readGuestState();
      const hasNotes = Object.values(st.notes || {}).some((n) => n && String(n.text || '').trim());
      const hasLinks = (st.links || []).length > 0;
      const hasLearning = Object.values(st.courseLearning || {}).some((c) => Object.keys(c?.kps || {}).length > 0);
      const hasProfile = Boolean(st.profile?.nickname);
      return hasNotes || hasLinks || hasLearning || hasProfile;
    },
    exportMutations() {
      const st = readGuestState();
      const out = [];
      if (st.profile?.nickname) {
        out.push({
          entityType: 'profile',
          entityKey: 'default',
          op: 'upsert',
          payload: st.profile,
          updatedAt: Date.parse(st.profile.updatedAt || '') || Date.now(),
        });
      }
      for (const [cid, learning] of Object.entries(st.courseLearning || {})) {
        if (!learning || !Object.keys(learning.kps || {}).length) continue;
        out.push({
          entityType: 'course_learning',
          entityKey: cid,
          op: 'upsert',
          payload: { ...learning, updatedAt: st.updatedAt || new Date().toISOString() },
          updatedAt: Date.now(),
        });
      }
      for (const [nodeId, note] of Object.entries(st.notes || {})) {
        if (!note || !String(note.text || '').trim()) continue;
        out.push({
          entityType: 'knowledge_note',
          entityKey: nodeId,
          op: 'upsert',
          payload: note,
          updatedAt: note.updatedAt || Date.now(),
        });
      }
      for (const link of st.links || []) {
        if (!link || !link.id) continue;
        out.push({
          entityType: 'knowledge_link',
          entityKey: link.id,
          op: 'upsert',
          payload: link,
          updatedAt: link.updatedAt || Date.now(),
        });
      }
      return out;
    },
    clear() {
      localStorage.removeItem(GUEST_KEY);
    },
  };

  /* ---------------- Persistent Sync Mirror (IndexedDB + LS fallback) ---------------- */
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
      } catch (_) {
        resolve(null);
      }
    });
  }

  async function readUserSyncStore(uid) {
    const key = `sync:${uid}`;
    const db = await openIdb();
    if (db) {
      const val = await new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readonly');
          const req = tx.objectStore(IDB_STORE).get(key);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        } catch (_) {
          resolve(null);
        }
      });
      if (val && typeof val === 'object') return val;
    }
    try {
      const ls = localStorage.getItem(LS_PREFIX + uid);
      if (ls) return JSON.parse(ls);
    } catch (_) {}
    return { cursor: 0, lastSyncedAt: null, entities: {}, outbox: [], conflicts: [] };
  }

  async function writeUserSyncStore(uid, data) {
    const key = `sync:${uid}`;
    try {
      localStorage.setItem(LS_PREFIX + uid, JSON.stringify(data));
    } catch (_) {}
    const db = await openIdb();
    if (db) {
      await new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).put(data, key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch (_) {
          resolve();
        }
      });
    }
  }

  /* ---------------- Cloud Sync State Machine ---------------- */
  const syncState = {
    enabled: false,
    standaloneMode: false,
    guestMode: false,
    uid: null,
    status: 'standalone', // standalone | guest | synced | syncing | offline | pending | conflict | error | auth_expired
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

  function sendable(entry) {
    return entry && allowed(entry) && (!minimal || (entry.op !== 'delete' && entry.payload && typeof entry.payload === 'object'));
  }

  let store = { cursor: 0, lastSyncedAt: null, entities: {}, outbox: [], conflicts: [] };
  let activeSyncPromise = null;
  let debounceTimer = null;
  let pollTimer = null;
  let backoffMs = 2000;
  let listenersBound = false;

  function emitState() {
    syncState.cursor = store.cursor || 0;
    syncState.lastSyncedAt = store.lastSyncedAt || null;
    syncState.pendingCount = store.outbox.filter(sendable).length;
    syncState.conflicts = store.conflicts || [];
    window.dispatchEvent(new CustomEvent('edu-sync-state', { detail: { ...syncState } }));
  }

  function entityKeyOf(type, key) {
    return `${type}:${key}`;
  }

  function refreshDerivedStatus() {
    if (!syncState.enabled) {
      syncState.status = syncState.standaloneMode ? 'standalone' : 'guest';
    } else if ((store.conflicts || []).length > 0) {
      syncState.status = 'conflict';
    } else if (navigator.onLine === false) {
      syncState.status = 'offline';
    } else if (store.outbox.some(sendable)) {
      syncState.status = 'pending';
    } else {
      syncState.status = 'synced';
    }
    emitState();
  }

  async function apiJson(url, opts = {}) {
    const fetchFn = window.eduFetch || fetch;
    const headers = new Headers(opts.headers || {});
    if (syncState.uid) headers.set('X-EduPilot-Uid', syncState.uid);
    headers.set('X-Device-Id', getDeviceId());
    headers.set('X-Device-Name', encodeURIComponent(getDeviceName()));
    if (opts.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    const res = await fetchFn(url, { ...opts, headers });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  }

  function bindGlobalListeners() {
    if (listenersBound) return;
    listenersBound = true;
    window.addEventListener('online', () => {
      if (syncState.enabled) EduCloudSync.syncNow().catch(() => {});
      else refreshDerivedStatus();
    });
    window.addEventListener('offline', () => {
      refreshDerivedStatus();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && syncState.enabled && navigator.onLine !== false) {
        EduCloudSync.syncNow().catch(() => {});
      }
    });
  }

  const EduCloudSync = {
    getDeviceId,
    getDeviceName,
    getState: () => ({ ...syncState }),
    getLocalEntities: () => ({ ...(store.entities || {}) }),

    async init(authInfo) {
      bindGlobalListeners();
      const revision = ++generation;
      activeSyncPromise = null;
      minimal = authInfo?.authMode === 'cloud';
      Object.assign(syncState, { enabled: false, devices: [], usedBytes: 0, entityCount: 0, lastError: '' });
      clearTimeout(debounceTimer);
      backoffMs = 2000;
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }

      if (!authInfo?.cloudSyncEnabled || !authInfo?.user?.uid) {
        syncState.enabled = false;
        syncState.standaloneMode = Boolean(authInfo?.standaloneMode);
        syncState.guestMode = !syncState.standaloneMode;
        syncState.uid = null;
        store = { cursor: 0, lastSyncedAt: null, entities: {}, outbox: [], conflicts: [] };
        refreshDerivedStatus();
        return { enabled: false, standaloneMode: syncState.standaloneMode, guestMode: syncState.guestMode };
      }

      syncState.enabled = false;
      syncState.standaloneMode = false;
      syncState.guestMode = false;
      syncState.uid = authInfo.user.uid;
      storageKey = syncState.uid;
      const loaded = await readUserSyncStore(storageKey);
      if (revision !== generation) return { enabled: false };
      store = {
        cursor: Number(loaded?.cursor) || 0, lastSyncedAt: loaded?.lastSyncedAt || null,
        entities: loaded?.entities && typeof loaded.entities === 'object' && !Array.isArray(loaded.entities) ? loaded.entities : {},
        outbox: Array.isArray(loaded?.outbox) ? loaded.outbox.filter(Boolean) : [],
        conflicts: Array.isArray(loaded?.conflicts) ? loaded.conflicts : [],
      };
      syncState.enabled = true;
      refreshDerivedStatus();

      const localUid = localStorage.getItem('edupilot_local_uid');
      const adoptedFlag = localStorage.getItem(`edupilot_local_adopted:${syncState.uid}`);
      if (authInfo.authMode === 'local' && localUid && localUid !== syncState.uid && !adoptedFlag) {
        window.dispatchEvent(new CustomEvent('edu-guest-merge-available', {
          detail: { kind: 'local', localUid },
        }));
      } else if (!minimal && EduGuest.hasData()) {
        window.dispatchEvent(new CustomEvent('edu-guest-merge-available', {
          detail: { kind: 'guest', count: EduGuest.exportMutations().length },
        }));
      }

      pollTimer = setInterval(() => {
        if (syncState.enabled && document.visibilityState === 'visible' && navigator.onLine !== false) {
          this.syncNow().catch(() => {});
        }
      }, 60000);

      await this.syncNow().catch(() => {});
      return { enabled: true, guestMode: false };
    },

    async enqueueMutation(entityType, entityKey, payload, { op = 'upsert' } = {}) {
      if (!syncState.enabled || !syncState.uid) return { queued: false, guest: true };
      if (!allowed({ entityType, entityKey })) return { queued: false, localOnly: true };
      const k = entityKeyOf(entityType, entityKey);
      const existing = store.entities[k];
      const mutationId = 'mut-' + (crypto.randomUUID ? crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)));
      const now = Date.now();
      const idx = store.outbox.findIndex((m) => m.entityType === entityType && m.entityKey === entityKey);
      const entry = {
        mutationId,
        entityType,
        entityKey,
        op,
        baseVersion: existing ? existing.version : null,
        basePayload: existing ? existing.payload : undefined,
        payload: op === 'delete' ? null : payload,
        updatedAt: now,
      };
      if (idx >= 0) {
        entry.baseVersion = store.outbox[idx].baseVersion;
        entry.basePayload = store.outbox[idx].basePayload;
        store.outbox[idx] = entry;
      } else {
        store.outbox.push(entry);
      }
      await writeUserSyncStore(storageKey, store);
      refreshDerivedStatus();

      if (navigator.onLine !== false) {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => { this.syncNow().catch(() => {}); }, 1500);
      }
      return { queued: true, pendingCount: store.outbox.length };
    },

    async syncNow() {
      if (!syncState.enabled || !syncState.uid) return { ok: false, guest: true };
      if (navigator.onLine === false) {
        syncState.status = 'offline';
        emitState();
        return { ok: false, offline: true };
      }
      if (activeSyncPromise) return activeSyncPromise;

      const revision = generation;
      activeSyncPromise = (async () => {
        syncState.status = 'syncing';
        syncState.lastError = '';
        emitState();
        try {
          const batch = (store.outbox || []).filter(sendable).slice(0, 50);
          const { ok, status, data } = await apiJson('/api/sync/exchange', {
            method: 'POST',
            body: JSON.stringify({
              deviceId: getDeviceId(),
              deviceName: getDeviceName(),
              platform: 'web',
              uid: syncState.uid,
              since: store.cursor || 0,
              mutations: batch,
            }),
          });

          if (revision !== generation) return { ok: false };
          if (status === 401 || status === 403) {
            syncState.enabled = false;
            syncState.status = 'auth_expired';
            syncState.lastError = data?.error || '登录状态已失效，请重新登录';
            emitState();
            return { ok: false, authExpired: true };
          }
          if (!ok || !data?.ok) {
            throw Object.assign(new Error(data?.error || `HTTP ${status}`), { status });
          }

          const sentIds = new Set((data.results || []).filter(r => r.ok || r.status === 'conflict').map(r => r.mutationId));
          store.outbox = (store.outbox || []).filter((m) => !sentIds.has(m.mutationId));
          for (const res of data.results || []) {
            if (res.entity) {
              store.entities[entityKeyOf(res.entityType, res.entityKey)] = res.entity;
            }
          }
          for (const ch of data.changes || []) {
            store.entities[entityKeyOf(ch.entityType, ch.entityKey)] = ch;
            if (ch.entityType === 'preferences' && ch.entityKey === 'ui' && !ch.deleted && ch.payload) {
              const p = ch.payload;
              if (p.fontSize) localStorage.setItem('eduowl_font_size', p.fontSize);
              if (p.density) localStorage.setItem('eduowl_density', p.density);
              if (p.layoutWidth) localStorage.setItem('eduowl_layout_width', p.layoutWidth);
              if (p.startPage) localStorage.setItem('eduowl_start_page', p.startPage);
              if (p.sendKey) localStorage.setItem('eduowl_send_key', p.sendKey);
              if (p.theme) localStorage.setItem('edupilot_theme', p.theme);
              if (p.autoTrackMinutes !== undefined) localStorage.setItem('edupilot_auto_track', p.autoTrackMinutes ? '1' : '0');
              if (p.showQuickChips !== undefined) localStorage.setItem('eduowl_show_quick_chips', p.showQuickChips ? '1' : '0');
              if (p.fieldUpdatedAt) localStorage.setItem('edupilot_pref_ts', JSON.stringify(p.fieldUpdatedAt));
              window.applySettings?.();
            }
            if (ch.entityType === 'preferences' && ch.entityKey === 'study_planner' && !ch.deleted && ch.payload) {
              window.dispatchEvent(new CustomEvent('edupilot-planner-synced', { detail: ch.payload }));
            }
          }
          store.cursor = Math.max(store.cursor || 0, Number(data.cursor || 0));
          store.lastSyncedAt = Date.now();

          // Refresh open conflicts list if any exist
          if (Number(data.openConflictsCount || 0) > 0 || (data.conflicts || []).length > 0) {
            const cRes = await apiJson('/api/sync/conflicts?status=open');
            if (revision !== generation) return { ok: false };
            if (cRes.ok && cRes.data?.ok) store.conflicts = cRes.data.conflicts || [];
          } else {
            store.conflicts = [];
          }

          await writeUserSyncStore(storageKey, store);
          if (revision !== generation) return { ok: false };
          const rejected = (data.results || []).find(r => !r.ok && r.status !== 'conflict');
          if (rejected) throw new Error(rejected.error || '同步失败');
          clearTimeout(debounceTimer);
          backoffMs = 2000;
          await this.refreshStatusMeta().catch(() => {});
          refreshDerivedStatus();

          if (store.outbox.some(sendable) || data.hasMore) {
            setTimeout(() => { this.syncNow().catch(() => {}); }, 250);
          }
          return { ok: true, changes: data.changes || [], conflicts: store.conflicts };
        } catch (e) {
          if (revision !== generation) return { ok: false };
          const transient = e instanceof TypeError || e.status >= 500 || e.status === 429;
          if (transient && navigator.onLine !== false && backoffMs <= 8000) {
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(() => {
              if (revision === generation) this.syncNow().catch(() => {});
            }, backoffMs);
            backoffMs *= 2;
            syncState.status = 'retrying';
            emitState();
            return { ok: false, retrying: true };
          }
          syncState.status = navigator.onLine === false ? 'offline' : 'error';
          syncState.lastError = e?.message || '同步失败';
          emitState();
          backoffMs = 2000;
          return { ok: false, error: syncState.lastError };
        } finally {
          if (revision === generation) activeSyncPromise = null;
        }
      })();

      return activeSyncPromise;
    },

    async refreshStatusMeta() {
      if (!syncState.enabled) return null;
      const revision = generation;
      const { ok, data } = await apiJson(`/api/sync/status?deviceId=${encodeURIComponent(getDeviceId())}`);
      if (revision === generation && ok && data?.ok) {
        syncState.usedBytes = Number(data.usedBytes || 0);
        syncState.quotaBytes = Number(data.quotaBytes || (15 * 1024 * 1024));
        syncState.entityCount = Number(data.entityCount || 0);
        syncState.devices = data.devices || [];
        if (!store.lastSyncedAt && data.lastSyncedAt) store.lastSyncedAt = data.lastSyncedAt;
      }
      return data;
    },

    async resolveConflict(conflictId, strategy, customPayload) {
      if (!syncState.enabled) return { ok: false, error: '未登录账号' };
      const { ok, data } = await apiJson(`/api/sync/conflicts/${encodeURIComponent(conflictId)}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ strategy, customPayload, deviceId: getDeviceId() }),
      });
      if (!ok || !data?.ok) return { ok: false, error: data?.error || '解决冲突失败' };
      if (data.entity) {
        store.entities[entityKeyOf(data.entity.entityType, data.entity.entityKey)] = data.entity;
      }
      store.conflicts = (store.conflicts || []).filter((c) => c.id !== conflictId);
      store.cursor = Math.max(store.cursor || 0, Number(data.cursor || 0));
      await writeUserSyncStore(storageKey, store);
      refreshDerivedStatus();
      return data;
    },

    async mergeGuestData() {
      if (minimal || !syncState.enabled || !EduGuest.hasData()) return { ok: true, merged: 0 };
      const muts = EduGuest.exportMutations();
      for (const m of muts) {
        await this.enqueueMutation(m.entityType, m.entityKey, m.payload, { op: m.op });
      }
      const res = await this.syncNow();
      if (res.ok) EduGuest.clear();
      return { ok: res.ok, merged: muts.length };
    },

    async adoptLocalData(localUid) {
      if (!syncState.enabled || !localUid || localUid === syncState.uid) return { ok: true, adopted: 0 };
      const { ok, data } = await apiJson('/api/sync/adopt-local', {
        method: 'POST',
        body: JSON.stringify({ localUid, deviceId: getDeviceId() }),
      });
      if (!ok || !data?.ok) return { ok: false, error: data?.error || '合并单机数据失败' };
      localStorage.setItem(`edupilot_local_adopted:${syncState.uid}`, '1');
      await this.syncNow();
      return data;
    },

    async exportBackup() {
      const { ok, data } = await apiJson('/api/sync/export');
      if (!ok) throw new Error(data?.error || '导出云同步备份失败');
      return data;
    },

    async importBackup(bundle, strategy = 'merge') {
      const { ok, data } = await apiJson('/api/sync/import', {
        method: 'POST',
        body: JSON.stringify({ bundle, strategy, deviceId: getDeviceId() }),
      });
      if (!ok || !data?.ok) throw new Error(data?.error || '导入云同步备份失败');
      await this.syncNow();
      return data;
    },

    async loadSecurityOverview() {
      const { ok, data } = await apiJson('/api/account/security');
      if (!ok || !data?.ok) throw new Error(data?.error || '获取账号安全信息失败');
      return data;
    },

    async changePassword(currentPassword, newPassword) {
      const { ok, data } = await apiJson('/api/account/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword, deviceId: getDeviceId() }),
      });
      if (!ok || !data?.ok) throw new Error(data?.error || '修改密码失败');
      return data;
    },

    async revokeSession(opts) {
      const { ok, data } = await apiJson('/api/account/sessions/revoke', {
        method: 'POST',
        body: JSON.stringify(opts || {}),
      });
      if (!ok || !data?.ok) throw new Error(data?.error || '下线设备失败');
      return data;
    },
  };

  window.EduGuest = EduGuest;
  window.EduCloudSync = EduCloudSync;
})();
