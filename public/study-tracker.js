/* Automatic 90s-idle-aware active study time tracker for Desktop Orikite */
(function () {
  'use strict';
  if (window !== window.top) return;

  const IDLE_MS = 90 * 1000;
  const TICK_MS = 30 * 1000;
  let lastActiveAt = Date.now();
  let activeSecondsAcc = 0;
  let pendingMinutes = 0;
  let ticksSinceFlush = 0;

  function isEnabled() {
    try {
      return localStorage.getItem('edupilot_auto_track') !== '0';
    } catch (_) {
      return true;
    }
  }

  function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  let pageUid;
  Promise.resolve(window.eduSessionReady).then(() => { pageUid = localStorage.getItem('eduowl_uid'); });

  function markActive() {
    lastActiveAt = Date.now();
  }

  async function flush({ keepalive = false } = {}) {
    if (!pageUid || pendingMinutes <= 0 || !isEnabled()) return;
    const delta = Math.min(30, pendingMinutes);
    pendingMinutes -= delta;
    try {
      const fetchFn = window.eduFetch || fetch;
      const res = await fetchFn('/api/study-planner/activity', {
        method: 'POST',
        keepalive,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: pageUid, date: todayKey(), deltaMinutes: delta }),
      });
      if (!res.ok) pendingMinutes += delta;
      else {
        const data = await res.json().catch(() => null);
        if (data?.ok && data.planner) {
          window.dispatchEvent(new CustomEvent('edupilot-planner-synced', { detail: data.planner }));
        }
      }
    } catch (_) {
      pendingMinutes += delta;
    }
  }

  function tick() {
    if (!isEnabled()) return;
    if (document.visibilityState !== 'visible') return;
    if (Date.now() - lastActiveAt > IDLE_MS) return;

    activeSecondsAcc += 30;
    if (activeSecondsAcc >= 60) {
      const mins = Math.floor(activeSecondsAcc / 60);
      activeSecondsAcc -= mins * 60;
      pendingMinutes += mins;
      window.dispatchEvent(new CustomEvent('edupilot-active-minute-tick', { detail: { addedMinutes: mins } }));
    }

    ticksSinceFlush += 1;
    if (ticksSinceFlush >= 4 && pendingMinutes > 0) {
      ticksSinceFlush = 0;
      flush();
    }
  }

  for (const evt of ['pointerdown', 'keydown', 'scroll', 'wheel', 'touchstart', 'input']) {
    window.addEventListener(evt, markActive, { passive: true });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush({ keepalive: true });
    else markActive();
  });

  window.addEventListener('pagehide', () => flush({ keepalive: true }));

  setInterval(tick, TICK_MS);

  window.EduStudyTracker = {
    isEnabled,
    flush,
    getPendingMinutes: () => pendingMinutes,
  };
})();
