/* Cross-device synced Study Streak & Daily Planner widget for Desktop Home */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const root = () => $('homePlannerSection');

  const state = {
    planner: null,
    stats: null,
    selectedDate: null,
    busy: false,
  };

  const pageUid = localStorage.getItem('eduowl_uid') || 'default';
  function getUid() { return pageUid; }

  function lang() {
    return window.eduLanguage?.() === 'en' ? 'en' : 'zh';
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fetchFn(url, opts) {
    return (window.eduFetch || fetch)(url, opts);
  }

  const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0,10);
  const route = () => '/api/study-planner?uid=' + encodeURIComponent(getUid()) + '&today=' + today();
  let revision = 0;

  async function update(method, body, adding = false) {
    if (!root() || state.busy) return;
    const check = method === 'POST';
    const current = ++revision;
    state.busy = method !== 'GET';
    try {
      const res = await fetchFn(check ? '/api/study-planner/checkin' : route(), {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const data = await res.json();
      if (current !== revision) return;
      if (!res.ok || !data.ok || !data.planner || !data.stats) throw new Error();
      if (!state.selectedDate || state.selectedDate === state.stats?.todayKey) state.selectedDate = data.stats.todayKey;
      state.planner = data.planner;
      state.stats = data.stats;
      const draft = $('plannerTitleInput');
      const keep = draft && (!adding || draft.value.trim() !== body.tasks.at(-1).title);
      const values = keep && [draft.value, $('plannerTimeInput').value, $('plannerDurInput').value];
      const editing = draft === document.activeElement;
      render();
      if (values) {
        [$('plannerTitleInput').value, $('plannerTimeInput').value, $('plannerDurInput').value] = values;
        if (editing) $('plannerTitleInput').focus({preventScroll:true});
      }
      if (check && data.stats.todayCheckedIn) EduHomeShare.celebrate($('plannerCheckInBtn'));
    } catch {
      if (current !== revision) return;
      const retry = $('plannerRetry') || document.createElement('button');
      retry.id = 'plannerRetry';
      retry.className = 'home-button';
      retry.textContent = lang() === 'en' ? 'Planner update failed. Retry' : '日程更新失败，点击重试';
      retry.onclick = () => update(method, body, adding);
      root().append(retry);
    } finally {
      if (current === revision) state.busy = false;
    }
  }

  const loadPlanner = () => update('GET');
  const savePlanner = (planner, adding) => update('PUT', { ...planner, replace: false }, adding);
  const checkInToday = () => update('POST', { uid: getUid(), date: today(), minutes: 0 });

  function toggleTask(taskId) {
    if (!state.planner) return;
    const now = Date.now();
    const tasks = (state.planner.tasks || []).map((t) =>
      t.id === taskId ? { ...t, done: !t.done, updatedAt: now } : t
    );
    savePlanner({ ...state.planner, tasks, updatedAt: new Date(now).toISOString() });
  }

  function deleteTask(taskId) {
    if (!state.planner) return;
    const now = Date.now();
    const tasks = (state.planner.tasks || []).map((t) =>
      t.id === taskId ? { ...t, deleted: true, updatedAt: now } : t
    );
    savePlanner({ ...state.planner, tasks, updatedAt: new Date(now).toISOString() });
  }

  function addTask(title, startTime, durationMin, tag) {
    if (!state.planner || !title.trim()) return;
    const now = Date.now();
    const newTask = {
      id: 'plan-' + now.toString(36) + '-' + Math.random().toString(36).slice(2, 6),
      date: state.selectedDate || state.stats?.todayKey || new Date().toISOString().slice(0, 10),
      startTime: startTime || '19:30',
      durationMin: Number(durationMin) || 30,
      title: title.trim(),
      tag: tag || 'learn',
      done: false,
      deleted: false,
      updatedAt: now,
    };
    const tasks = [...(state.planner.tasks || []), newTask];
    savePlanner({ ...state.planner, tasks, updatedAt: new Date(now).toISOString() }, true);
  }

  function render() {
    const el = root();
    if (!el || !state.planner || !state.stats) return;
    const isEn = lang() === 'en';
    const s = state.stats;
    const month = EduHomeShare.monthData(state.planner);
    const checked = month.days.some(d=>d.today && d.active);
    const selDate = state.selectedDate || s.todayKey;
    const dayTasks = (state.planner.tasks || [])
      .filter((t) => !t.deleted && t.date === selDate)
      .sort((a, b) => String(a.startTime).localeCompare(String(b.startTime)));

    const goalPct = Math.min(100, Math.round(((s.todayMinutes || 0) / Math.max(10, s.dailyGoalMinutes || 45)) * 100));

    el.innerHTML = `
      <div class="home-section-heading">
        <div>
          <h2>${isEn ? 'Study Streak & Daily Planner' : '学习天数与日程规划'}</h2>
          <p>${isEn ? 'Check in daily and plan your next session.' : '每天打卡，看看坚持了多久，再安排下一次学习。'}</p>
        </div>
        <button type="button" class="home-button home-primary" id="plannerCheckInBtn" ${checked ? 'disabled' : ''}>
          ${checked ? (isEn ? '✓ Checked in' : '✓ 今日已打卡') : (isEn ? 'Check In Today' : '今日学习打卡')}
        </button>
      </div>
      <div class="planner-grid">
        <div class="planner-card planner-streak-card">
          <div class="planner-streak-top">
            <div>
              <div class="planner-kicker">${isEn ? 'CURRENT STREAK' : '连续学习'}</div>
              <div class="planner-streak-num"><strong>${month.streak}</strong><span>${isEn ? (month.streak === 1 ? 'day' : 'days') : '天'}</span></div>
            </div>
            <div class="planner-mini-stats">
              <div><strong>${s.totalStudyDays}</strong><span>${isEn ? 'Total Days' : '累计天数'}</span></div>
              <div><strong>${s.longestStreak}</strong><span>${isEn ? 'Best Streak' : '最长连续'}</span></div>
            </div>
          </div>
          <div class="planner-goal-row">
            <span>${isEn ? 'Today' : '今日专注'} ${s.todayMinutes} / ${s.dailyGoalMinutes} min · ${localStorage.getItem('edupilot_auto_track') !== '0' ? (isEn ? 'Auto-tracking' : '自动计时中') : (isEn ? 'Manual' : '手动打卡')}</span>
            <strong>${goalPct}%</strong>
          </div>
          <div class="planner-goal-bar"><div style="width:${goalPct}%"></div></div>
          <div class="ep-month" id="plannerMonth"></div>
        </div>

        <div class="planner-card planner-schedule-card">
          <div class="planner-week-strip">
            ${(s.weekDays || []).map((w,i) => `
              <button type="button" class="week-day-pill ${w.date === selDate ? 'active' : ''} ${w.isToday ? 'is-today' : ''}" data-plan-date="${esc(w.date)}">
                <span class="wd-name">${isEn ? 'MTWTFSS'[i] : esc(w.weekdayZh)}</span>
                <span class="wd-num">${w.dayNum}</span>
                <span class="wd-dot ${w.checkedIn ? 'on' : (w.taskCount > 0 ? 'has-task' : '')}"></span>
              </button>
            `).join('')}
          </div>

          <div class="planner-timeline">
            ${dayTasks.length ? dayTasks.map((t) => `
              <div class="planner-task-row ${t.done ? 'done' : ''}">
                <div class="planner-time-col">
                  <span>${esc(t.startTime)}</span>
                  <small>${t.durationMin}m</small>
                </div>
                <div class="planner-task-body">
                  <strong>${esc(t.title)}</strong>
                  <span class="planner-tag">${esc(t.tag === 'review' ? (isEn ? 'Review' : '复习') : (t.tag === 'practice' ? (isEn ? 'Practice' : '练习') : (isEn ? 'Learn' : '学习')))}</span>
                </div>
                <div class="planner-task-actions">
                  <button type="button" class="planner-check-btn ${t.done ? 'checked' : ''}" data-toggle-task="${esc(t.id)}" aria-label="Toggle task">${t.done ? '✓' : ''}</button>
                  <button type="button" class="planner-del-btn" data-del-task="${esc(t.id)}" aria-label="Delete">×</button>
                </div>
              </div>
            `).join('') : `<div class="planner-empty"><img src="/flight.svg" alt=""><strong>${isEn?'No plans for this day':'这一天还没有安排'}</strong>${isEn?'Choose a time and add a study goal below.':'选个时间，在下方写下想学的内容。'}</div>`}
          </div>

          <form class="planner-add-form" id="plannerAddForm">
            <input type="time" id="plannerTimeInput" value="19:30" required />
            <select id="plannerDurInput">
              <option value="20">20m</option>
              <option value="30" selected>30m</option>
              <option value="45">45m</option>
              <option value="60">60m</option>
            </select>
            <input type="text" id="plannerTitleInput" maxlength="80" placeholder="${isEn ? 'Add study block...' : '添加学习计划（如：动态规划刷题）'}" required />
            <button type="submit" class="home-button home-primary">${isEn ? 'Add' : '添加'}</button>
          </form>
        </div>
      </div>
    `;

    EduHomeShare.calendar($('plannerMonth'), state.planner, isEn, () => $('homeShare').click());
    $('plannerCheckInBtn')?.addEventListener('click', checkInToday);
    el.querySelectorAll('[data-plan-date]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedDate = btn.getAttribute('data-plan-date');
        render();
      });
    });
    el.querySelectorAll('[data-toggle-task]').forEach((btn) => {
      btn.addEventListener('click', () => toggleTask(btn.getAttribute('data-toggle-task')));
    });
    el.querySelectorAll('[data-del-task]').forEach((btn) => {
      btn.addEventListener('click', () => deleteTask(btn.getAttribute('data-del-task')));
    });
    $('plannerAddForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = $('plannerTitleInput')?.value || '';
      const time = $('plannerTimeInput')?.value || '19:30';
      const dur = $('plannerDurInput')?.value || '30';
      addTask(title, time, dur, 'learn');
    });
  }

  window.addEventListener('edu:planner-refresh', loadPlanner);
  window.addEventListener('edu:activate', e => {
    if (e.detail?.active && e.detail.refresh) loadPlanner();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.stats?.todayKey !== today()) loadPlanner();
  });

  document.addEventListener('DOMContentLoaded', () => {
    loadPlanner();
  });
})();
