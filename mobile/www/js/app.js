/* EduPilot Mobile App Controller (Minimalist Commercial UI) */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const I18N = {
    zh: {
      serverBtn: '服务器',
      continueLearning: '继续学习',
      statCourses: '课程',
      statStudied: '已学',
      statMastered: '已掌握',
      quickChatTitle: 'AI 辅导',
      quickChatSub: '随时提问答疑',
      quickPracticeTitle: '刷题自测',
      quickPracticeSub: '检验章节掌握',
      courseListTitle: '全部课程',
      chatEmptyTitle: '有什么想学的？',
      chatEmptySub: '结合当前课程进度为你讲解概念、出题自测或梳理易错点',
      chatPlaceholder: '给 EduPilot 发消息…',
      graphSearchPh: '搜索知识点或笔记…',
      filterAll: '全部',
      filterMastered: '已掌握',
      filterLearning: '学习中',
      loginShort: '登录',
      logout: '退出登录',
      cloudSyncTitle: '云端同步与数据',
      syncNow: '立即云端同步',
      resolveConflicts: '同步冲突',
      manageDevices: '在线设备与安全',
      exportBackup: '导出学习备份',
      appPrefsTitle: '连接与偏好',
      serverAddr: '云端服务器',
      langLabel: '界面语言',
      versionLabel: '版本与平台',
      tabHome: '学习',
      tabChat: '对话',
      tabPractice: '练习',
      tabGraph: '图谱',
      tabAccount: '我的',
      serverSheetTitle: '连接云端服务器',
      serverSheetNote: '输入你的 EduPilot 云端地址（支持 https:// 域名或局域网 http:// 地址），连接后可注册登录并跨端同步。',
      testAndSave: '检测并连接',
      authTabLogin: '登录',
      authTabRegister: '注册',
      authTabReset: '重置密码',
      conflictTitle: '解决同步冲突',
      securityTitle: '在线设备与安全',
      revokeOthers: '下线其他所有设备',
      saveNoteSync: '保存并同步',
    },
    en: {
      serverBtn: 'Server',
      continueLearning: 'Continue Learning',
      statCourses: 'Courses',
      statStudied: 'Studied',
      statMastered: 'Mastered',
      quickChatTitle: 'AI Tutor',
      quickChatSub: 'Ask anything',
      quickPracticeTitle: 'Practice',
      quickPracticeSub: 'Check mastery',
      courseListTitle: 'All Courses',
      chatEmptyTitle: 'What would you like to learn?',
      chatEmptySub: 'Get clear explanations, practice questions, and key takeaways for your course.',
      chatPlaceholder: 'Message EduPilot…',
      graphSearchPh: 'Search concepts or notes…',
      filterAll: 'All',
      filterMastered: 'Mastered',
      filterLearning: 'Learning',
      loginShort: 'Sign in',
      logout: 'Sign out',
      cloudSyncTitle: 'Cloud Sync & Data',
      syncNow: 'Sync Now',
      resolveConflicts: 'Conflicts',
      manageDevices: 'Devices & Security',
      exportBackup: 'Export Backup',
      appPrefsTitle: 'Connection & Preferences',
      serverAddr: 'Cloud Server',
      langLabel: 'Language',
      versionLabel: 'Version & Platform',
      tabHome: 'Learn',
      tabChat: 'Chat',
      tabPractice: 'Practice',
      tabGraph: 'Graph',
      tabAccount: 'Me',
      serverSheetTitle: 'Connect Cloud Server',
      serverSheetNote: 'Enter your EduPilot server URL (https:// or LAN http://) to sign in and sync across devices.',
      testAndSave: 'Test & Connect',
      authTabLogin: 'Sign in',
      authTabRegister: 'Register',
      authTabReset: 'Reset',
      conflictTitle: 'Resolve Sync Conflicts',
      securityTitle: 'Active Devices & Security',
      revokeOthers: 'Sign out other devices',
      saveNoteSync: 'Save & Sync',
    },
  };

  const ENTITY_LABELS = {
    knowledge_note: '学习笔记',
    knowledge_link: '知识关联',
    course_learning: '课程进度',
    conversation: '对话记录',
    profile: '个人资料',
  };

  const appState = {
    auth: null,
    courses: [],
    activeCourseId: 'python-intro',
    courseDetail: null,
    quizzes: {},
    codingProblems: {},
    graph: { nodes: [], edges: [] },
    graphFilter: 'all',
    editingNode: null,
    messages: [],
    webMode: 'auto',
    conversationSuffix: '',
    authMode: 'login',
    codeCooldown: 0,
    quizIndex: 0,
  };

  function tr(key) {
    const lang = window.EduMobileApi.getState().lang || 'zh';
    return (I18N[lang] && I18N[lang][key]) || I18N.zh[key] || key;
  }

  function applyI18n() {
    const lang = window.EduMobileApi.getState().lang || 'zh';
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = tr(el.dataset.i18n);
    });
    document.querySelectorAll('[data-i18n-ph]').forEach((el) => {
      el.placeholder = tr(el.dataset.i18nPh);
    });
    const p = window.EduMobileApi.detectPlatform();
    const pLabel = p === 'android' ? 'Android' : p === 'ios' ? 'iOS' : 'Web';
    $('mPlatformVal').textContent = `v2.3.0 · ${pLabel}`;
    $('mLangVal').textContent = lang === 'en' ? 'English' : '简体中文';
  }

  function toast(msg) {
    const el = $('mToast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  function openSheet(id) { $(id)?.classList.remove('hidden'); }
  function closeSheet(id) { $(id)?.classList.add('hidden'); }

  function switchTab(tab) {
    document.querySelectorAll('.m-tab').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === tab));
    document.querySelectorAll('.m-view').forEach((v) => v.classList.toggle('is-active', v.dataset.view === tab));
  }

  function scopedSessionId() {
    const uid = appState.auth?.user?.uid || 'mobile-guest';
    const cid = appState.activeCourseId || 'python-intro';
    return appState.conversationSuffix ? `${uid}@${cid}~${appState.conversationSuffix}` : `${uid}@${cid}`;
  }

  function renderSyncUI(sync) {
    const pill = $('mSyncPill');
    const txt = $('mSyncText');
    const st = sync || window.EduMobileSync.getState();
    const isEn = window.EduMobileApi.getState().lang === 'en';
    pill.className = 'm-sync-pill is-' + (st.status || 'guest');
    const labels = isEn ? {
      guest: 'Guest',
      synced: 'Synced',
      syncing: 'Syncing',
      offline: 'Offline',
      pending: `${st.pendingCount || 0} queued`,
      conflict: `${(st.conflicts || []).length} conflicts`,
      error: 'Error',
      auth_expired: 'Re-login',
    } : {
      guest: '未登录',
      synced: '已同步',
      syncing: '同步中',
      offline: '离线',
      pending: `${st.pendingCount || 0} 待传`,
      conflict: `${(st.conflicts || []).length} 冲突`,
      error: '异常',
      auth_expired: '需重登',
    };
    txt.textContent = labels[st.status] || labels.guest;
    $('mSyncDetailVal').textContent = labels[st.status] || st.status;
    $('mPendingVal').textContent = isEn ? `${st.pendingCount || 0} queued` : `${st.pendingCount || 0} 待传`;
    $('mLastSyncVal').textContent = st.lastSyncedAt ? new Date(st.lastSyncedAt).toLocaleTimeString() : '—';
    const cCount = (st.conflicts || []).length;
    $('mConflictCountVal').textContent = String(cCount);
    $('mConflictBtn').classList.toggle('hidden', cCount === 0);
  }

  async function refreshWorkspaceData() {
    const apiState = window.EduMobileApi.getState();
    $('mServerUrlVal').textContent = apiState.serverUrl ? apiState.serverUrl.replace(/^https?:\/\//, '') : '未配置';

    if (!apiState.serverUrl) {
      renderFallbackCatalog();
      return;
    }

    const meRes = await window.EduMobileApi.request('/api/auth/me');
    appState.auth = (meRes.ok && meRes.data?.ok) ? meRes.data : null;

    await window.EduMobileSync.configure(appState.auth);
    renderAccountCard();

    if (appState.auth?.cloudSyncEnabled && appState.auth?.user?.uid) {
      const uid = appState.auth.user.uid;
      const [homeRes, courseRes, graphRes] = await Promise.all([
        window.EduMobileApi.request(`/api/learning-home?uid=${encodeURIComponent(uid)}&lang=${encodeURIComponent(apiState.lang)}`),
        window.EduMobileApi.request(`/api/course?sessionId=${encodeURIComponent(uid + '@' + appState.activeCourseId)}&courseId=${encodeURIComponent(appState.activeCourseId)}&lang=${encodeURIComponent(apiState.lang)}`),
        window.EduMobileApi.request(`/api/knowledge-graph?sessionId=${encodeURIComponent(uid + '@' + appState.activeCourseId)}&lang=${encodeURIComponent(apiState.lang)}`),
      ]);
      if (homeRes.ok && homeRes.data?.ok) {
        appState.courses = homeRes.data.courses || [];
        renderHome(homeRes.data);
      }
      if (courseRes.ok && courseRes.data?.course) {
        applyCoursePayload(courseRes.data.course, courseRes.data.quizzes || {}, courseRes.data.codingProblems || {});
      }
      if (graphRes.ok && graphRes.data?.ok) {
        appState.graph = { nodes: graphRes.data.nodes || [], edges: graphRes.data.edges || [] };
        renderGraph();
      }
      return;
    }

    const catRes = await window.EduMobileApi.request(`/api/guest/catalog?lang=${encodeURIComponent(apiState.lang)}`);
    if (catRes.ok && catRes.data?.ok) {
      appState.courses = [{
        id: catRes.data.course.id,
        title: catRes.data.course.title,
        source: 'builtin',
        totalTopics: (catRes.data.course.chapters || []).reduce((n, c) => n + (c.knowledgePoints || []).length, 0),
        studiedTopics: 0,
        masteredTopics: 0,
      }];
      renderHome({
        profile: { nickname: '' },
        summary: { totalCourses: 1, studiedTopics: 0, masteredTopics: 0 },
        courses: appState.courses,
      });
      applyCoursePayload(catRes.data.course, catRes.data.quizzes || {}, catRes.data.codingProblems || {});
      appState.graph = catRes.data.graph || { nodes: [], edges: [] };
      renderGraph();
    } else {
      renderFallbackCatalog();
    }
  }

  function renderFallbackCatalog() {
    appState.courses = [{ id: 'python-intro', title: 'Python 编程入门', source: 'builtin', totalTopics: 8, studiedTopics: 0, masteredTopics: 0 }];
    renderHome({
      profile: { nickname: '' },
      summary: { totalCourses: 1, studiedTopics: 0, masteredTopics: 0 },
      courses: appState.courses,
    });
    renderAccountCard();
    renderCourseSelectors();
    renderPractice();
    renderGraph();
  }

  function applyCoursePayload(course, quizzes, codingProblems) {
    appState.courseDetail = course;
    appState.quizzes = quizzes || {};
    appState.codingProblems = codingProblems || {};
    $('mCourseBadge').textContent = course.title || course.id;
    renderCourseSelectors();
    renderPractice();
  }

  function renderHome(home) {
    const active = (home?.courses || appState.courses).find((c) => c.id === appState.activeCourseId) || (home?.courses || appState.courses)[0];
    const total = Number(active?.totalTopics || 0);
    const mastered = Number(active?.masteredTopics || 0);
    const pct = total > 0 ? Math.min(100, Math.round((mastered / total) * 100)) : 0;

    $('mGreeting').textContent = active?.title || 'Python 编程入门';
    $('mHeroProgressBar').style.width = `${pct}%`;
    $('mHeroProgressText').textContent = `${mastered} / ${total} 已掌握 (${pct}%)`;
    $('mModeHint').textContent = appState.auth?.cloudSyncEnabled ? '云端同步已开启' : '体验模式';
    $('mStatCourses').textContent = String((home?.courses || []).length || 1);
    $('mStatStudied').textContent = String(home?.summary?.studiedTopics || 0);
    $('mStatMastered').textContent = String(home?.summary?.masteredTopics || 0);

    const list = $('mCourseList');
    list.innerHTML = '';
    for (const c of home?.courses || []) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'm-list-row';
      row.innerHTML = `
        <span class="m-row-icon"><svg viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg></span>
        <span class="m-row-main">
          <span class="m-row-title">${escapeHtml(c.title || c.id)}</span>
          <span class="m-row-sub">${c.source === 'builtin' ? '内置课程' : '自建课程'} · ${Number(c.masteredTopics || 0)}/${Number(c.totalTopics || 0)}</span>
        </span>
        <span class="m-chevron">›</span>
      `;
      row.onclick = async () => {
        appState.activeCourseId = c.id;
        appState.conversationSuffix = '';
        await refreshWorkspaceData();
        switchTab('chat');
      };
      list.appendChild(row);
    }
  }

  function renderCourseSelectors() {
    const sel = $('mChatCourseSelect');
    sel.innerHTML = '';
    for (const c of appState.courses) {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.title || c.id;
      if (c.id === appState.activeCourseId) opt.selected = true;
      sel.appendChild(opt);
    }

    const kpSel = $('mPracticeKpSelect');
    kpSel.innerHTML = '';
    for (const ch of appState.courseDetail?.chapters || []) {
      for (const kp of ch.knowledgePoints || []) {
        const opt = document.createElement('option');
        opt.value = kp.id;
        opt.textContent = `${ch.title} · ${kp.title}`;
        kpSel.appendChild(opt);
      }
    }
  }

  function renderChatMessages() {
    const box = $('mChatMessages');
    const empty = $('mChatEmptyPrompts');
    box.innerHTML = '';
    const hasMsgs = appState.messages.length > 0;
    box.classList.toggle('hidden', !hasMsgs);
    empty.classList.toggle('hidden', hasMsgs);
    if (!hasMsgs) return;

    for (const m of appState.messages) {
      const div = document.createElement('div');
      div.className = m.role === 'user' ? 'm-msg-user' : 'm-msg-ai';
      if (m.role === 'assistant' && window.renderMarkdown) div.innerHTML = window.renderMarkdown(m.content || '');
      else div.textContent = m.content || '';
      box.appendChild(div);
    }
    box.scrollTop = box.scrollHeight;
  }

  async function sendChatMessage(text) {
    const msg = String(text || '').trim();
    if (!msg) return;
    if (!appState.auth?.cloudSyncEnabled) {
      toast('请先连接云端服务器并登录账号');
      switchTab('account');
      return;
    }
    appState.messages.push({ role: 'user', content: msg });
    const assistantMsg = { role: 'assistant', content: '正在思考…' };
    appState.messages.push(assistantMsg);
    renderChatMessages();
    $('mChatSendBtn').disabled = true;

    try {
      let streamed = '';
      await window.EduMobileApi.streamChat({
        sessionId: scopedSessionId(),
        message: msg,
        webMode: appState.webMode,
      }, (evName, payload) => {
        if (evName === 'delta' && payload?.text) {
          streamed += payload.text;
          assistantMsg.content = streamed;
          renderChatMessages();
        } else if (evName === 'done') {
          if (payload?.reply) assistantMsg.content = payload.reply;
          renderChatMessages();
        } else if (evName === 'error') {
          assistantMsg.content = '请求失败：' + (payload?.error || '未知错误');
          renderChatMessages();
        }
      });
      await window.EduMobileSync.enqueue('conversation', `${appState.activeCourseId}${appState.conversationSuffix ? '~' + appState.conversationSuffix : ''}`, {
        id: `${appState.activeCourseId}${appState.conversationSuffix ? '~' + appState.conversationSuffix : ''}`,
        activeCourseId: appState.activeCourseId,
        messages: appState.messages.slice(-40),
        updatedAt: new Date().toISOString(),
      });
    } catch (e) {
      assistantMsg.content = '发送失败：' + (e?.message || '网络异常');
      renderChatMessages();
    } finally {
      $('mChatSendBtn').disabled = false;
    }
  }

  function renderPractice() {
    const kpId = $('mPracticeKpSelect').value || Object.keys(appState.quizzes)[0] || '';
    const quizCard = $('mQuizCard');
    const list = appState.quizzes[kpId] || [];
    const total = list.length || 1;
    const curIdx = list.length ? (appState.quizIndex % list.length) : 0;
    $('mQuizCounter').textContent = `${list.length ? curIdx + 1 : 0} / ${list.length}`;
    $('mPracticeProgressBar').style.width = `${list.length ? Math.round(((curIdx + 1) / total) * 100) : 0}%`;

    if (!list.length) {
      quizCard.innerHTML = '<p class="m-sheet-note" style="margin:0">当前知识点暂无选择题，请切换知识点或先连接云端课程。</p>';
    } else {
      const q = list[curIdx];
      quizCard.innerHTML = `
        <p class="m-quiz-question">${escapeHtml(q.question || q.prompt || '')}</p>
        <div id="mQuizOpts"></div>
        <div id="mQuizExplain" class="m-explain-box hidden"></div>
        <button id="mNextQuizBtn" class="m-btn m-btn-soft" type="button" style="margin-top:12px">下一题</button>
      `;
      const optsWrap = quizCard.querySelector('#mQuizOpts');
      const letters = ['A', 'B', 'C', 'D', 'E'];
      (q.options || []).forEach((opt, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'm-quiz-opt';
        const label = typeof opt === 'string' ? opt : (opt.text || opt.label || '');
        btn.innerHTML = `<span class="m-opt-badge">${letters[idx] || idx + 1}</span><span>${escapeHtml(label)}</span>`;
        btn.onclick = async () => {
          const correctIdx = typeof q.answer === 'number' ? q.answer : (q.correctIndex ?? 0);
          const ok = idx === correctIdx;
          btn.classList.add(ok ? 'is-correct' : 'is-wrong');
          const exp = quizCard.querySelector('#mQuizExplain');
          exp.textContent = (ok ? '回答正确。' : '暂未答对。') + (q.explanation ? ' ' + q.explanation : '');
          exp.classList.remove('hidden');
          if (appState.auth?.cloudSyncEnabled) {
            await window.EduMobileSync.enqueue('course_learning', appState.activeCourseId, {
              currentKpId: kpId,
              updatedAt: new Date().toISOString(),
            });
          }
        };
        optsWrap.appendChild(btn);
      });
      quizCard.querySelector('#mNextQuizBtn').onclick = () => {
        appState.quizIndex += 1;
        renderPractice();
      };
    }

    const diagCard = $('mDiagnosticCard');
    const probs = appState.codingProblems[kpId] || [];
    diagCard.innerHTML = probs.length
      ? `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><strong style="font-size:14px">${escapeHtml(probs[0].title || 'Python 编程诊断')}</strong><span class="m-status-tag">${probs.length} 题</span></div>
         <p class="m-sheet-note" style="margin:0">${escapeHtml(probs[0].description || '可在 AI 对话中让老师带你拆解思路')}</p>`
      : '<p class="m-sheet-note" style="margin:0">该知识点暂无编程诊断题。</p>';
  }

  function statusLabel(status) {
    if (status === 'mastered') return { text: '已掌握', cls: 'is-mastered' };
    if (status === 'learning') return { text: '学习中', cls: 'is-learning' };
    return { text: '待学习', cls: '' };
  }

  function renderGraph() {
    const q = ($('mGraphSearch').value || '').trim().toLowerCase();
    const nodes = (appState.graph?.nodes || []).filter((n) => n.kind === 'concept');
    const filtered = nodes.filter((n) => {
      if (appState.graphFilter === 'mastered' && n.status !== 'mastered') return false;
      if (appState.graphFilter === 'learning' && n.status !== 'learning') return false;
      if (!q) return true;
      return (n.title || '').toLowerCase().includes(q) || (n.note || '').toLowerCase().includes(q);
    });

    $('mGraphSummary').textContent = `共 ${nodes.length} 个知识点 · ${(appState.graph?.edges || []).length} 条关联`;
    const list = $('mGraphList');
    list.innerHTML = '';
    if (!filtered.length) {
      list.innerHTML = '<div class="m-list-row is-static"><span class="m-row-sub">暂无匹配的知识点</span></div>';
      return;
    }

    for (const n of filtered.slice(0, 50)) {
      const st = statusLabel(n.status);
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'm-list-row';
      row.innerHTML = `
        <span class="m-row-main">
          <span class="m-row-title">${escapeHtml(n.title || n.id)}</span>
          <span class="m-row-sub">${escapeHtml(n.note ? n.note : '点击添加学习笔记')}</span>
        </span>
        <span class="m-status-tag ${st.cls}">${st.text}</span>
        <span class="m-chevron">›</span>
      `;
      row.onclick = () => {
        appState.editingNode = n;
        $('mNoteSheetTitle').textContent = n.title || '知识点笔记';
        $('mNoteSheetInput').value = n.note || '';
        openSheet('noteSheet');
      };
      list.appendChild(row);
    }
  }

  function renderAccountCard() {
    const user = appState.auth?.user;
    const loggedIn = Boolean(appState.auth?.cloudSyncEnabled && user?.uid);
    $('mAvatarCircle').textContent = (user?.displayName || user?.username || 'E').slice(0, 1).toUpperCase();
    $('mAccountName').textContent = loggedIn ? (user.displayName || user.username) : '未登录体验模式';
    $('mAccountSub').textContent = loggedIn ? `已开启云端同步 · ${user.username || user.uid}` : '登录后可多端同步学习进度';
    $('mOpenAuthBtn').textContent = loggedIn ? '切换账号' : tr('loginShort');
    $('mAccountLogoutBtn').classList.toggle('hidden', !loggedIn);
    $('mDevicesBtn').classList.toggle('hidden', !loggedIn);
    $('mExportBackupBtn').classList.toggle('hidden', !loggedIn);
  }

  function setAuthMode(mode) {
    appState.authMode = mode;
    document.querySelectorAll('#authSheet .m-seg-item').forEach((b) => b.classList.toggle('is-active', b.dataset.authMode === mode));
    $('mAuthIdentifier').classList.toggle('hidden', mode !== 'login');
    $('mAuthEmail').classList.toggle('hidden', mode === 'login');
    $('mAuthCodeRow').classList.toggle('hidden', mode === 'login');
    $('mAuthDisplayName').classList.toggle('hidden', mode !== 'register');
    $('mAuthInvite').classList.toggle('hidden', !(mode === 'register' && appState.auth?.inviteRequired));
    $('mAuthTitle').textContent = mode === 'register' ? '注册云端账号' : mode === 'reset' ? '重置账号密码' : '登录云端账号';
    $('mAuthSubmitBtn').textContent = mode === 'register' ? '注册并开启同步' : mode === 'reset' ? '重置密码' : '登录并开启同步';
    $('mAuthError').classList.add('hidden');
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function bindEvents() {
    document.querySelectorAll('.m-tab').forEach((b) => {
      b.onclick = () => switchTab(b.dataset.tab);
    });
    document.querySelectorAll('[data-close-sheet]').forEach((b) => {
      b.onclick = () => closeSheet(b.dataset.closeSheet);
    });
    document.querySelectorAll('.m-sheet-backdrop').forEach((bd) => {
      bd.onclick = (e) => { if (e.target === bd) bd.classList.add('hidden'); };
    });

    $('mSyncPill').onclick = () => switchTab('account');
    $('mOpenServerBtn').onclick = () => {
      $('mServerInput').value = window.EduMobileApi.getState().serverUrl || '';
      openSheet('serverSheet');
    };
    $('mConfigServerBtn').onclick = () => {
      $('mServerInput').value = window.EduMobileApi.getState().serverUrl || '';
      openSheet('serverSheet');
    };
    $('mContinueChatBtn').onclick = () => switchTab('chat');
    $('mQuickChatBtn').onclick = () => switchTab('chat');
    $('mContinuePracticeBtn').onclick = () => switchTab('practice');

    $('mSaveServerBtn').onclick = async () => {
      const btn = $('mSaveServerBtn');
      const err = $('mServerError');
      err.classList.add('hidden');
      btn.disabled = true;
      const probe = await window.EduMobileApi.probeServer($('mServerInput').value);
      btn.disabled = false;
      if (!probe.ok) {
        err.textContent = probe.error || '连接失败';
        err.classList.remove('hidden');
        return;
      }
      await window.EduMobileApi.setServerUrl(probe.origin);
      closeSheet('serverSheet');
      toast('已连接云端服务器');
      await refreshWorkspaceData();
    };

    $('mOpenAuthBtn').onclick = () => {
      if (!window.EduMobileApi.getState().serverUrl) {
        openSheet('serverSheet');
        toast('请先配置云端服务器地址');
        return;
      }
      setAuthMode('login');
      openSheet('authSheet');
    };

    document.querySelectorAll('#authSheet .m-seg-item').forEach((b) => {
      b.onclick = () => setAuthMode(b.dataset.authMode);
    });

    $('mSendCodeBtn').onclick = async () => {
      if (appState.codeCooldown > 0) return;
      const email = $('mAuthEmail').value.trim();
      const purpose = appState.authMode === 'reset' ? 'reset_password' : 'register';
      const res = await window.EduMobileApi.request('/api/auth/send-code', { method: 'POST', body: { email, purpose } });
      if (!res.ok || !res.data?.ok) {
        $('mAuthError').textContent = res.data?.error || res.error || '发送失败';
        $('mAuthError').classList.remove('hidden');
        return;
      }
      toast('验证码已发送，请查收邮箱');
      appState.codeCooldown = Number(res.data.cooldownSec || 60);
      const timer = setInterval(() => {
        appState.codeCooldown -= 1;
        $('mSendCodeBtn').textContent = appState.codeCooldown > 0 ? `${appState.codeCooldown}s` : '发送验证码';
        if (appState.codeCooldown <= 0) clearInterval(timer);
      }, 1000);
    };

    $('mAuthForm').onsubmit = async (e) => {
      e.preventDefault();
      const err = $('mAuthError');
      err.classList.add('hidden');
      const mode = appState.authMode;
      const password = $('mAuthPassword').value;
      let res;
      if (mode === 'login') {
        res = await window.EduMobileApi.request('/api/auth/login', {
          method: 'POST',
          body: {
            identifier: $('mAuthIdentifier').value.trim(),
            password,
            deviceId: window.EduMobileApi.getState().deviceId,
            deviceName: window.EduMobileApi.getDeviceName(),
          },
        });
      } else if (mode === 'register') {
        res = await window.EduMobileApi.request('/api/auth/register', {
          method: 'POST',
          body: {
            email: $('mAuthEmail').value.trim(),
            emailCode: $('mAuthCode').value.trim(),
            displayName: $('mAuthDisplayName').value.trim(),
            inviteCode: $('mAuthInvite').value.trim(),
            password,
            deviceId: window.EduMobileApi.getState().deviceId,
            deviceName: window.EduMobileApi.getDeviceName(),
          },
        });
      } else {
        res = await window.EduMobileApi.request('/api/auth/reset-password', {
          method: 'POST',
          body: {
            email: $('mAuthEmail').value.trim(),
            emailCode: $('mAuthCode').value.trim(),
            newPassword: password,
          },
        });
      }
      if (!res.ok || !res.data?.ok) {
        err.textContent = res.data?.error || res.error || '操作失败';
        err.classList.remove('hidden');
        return;
      }
      if (mode === 'reset') {
        toast('密码已重置，请使用新密码登录');
        setAuthMode('login');
        return;
      }
      if (res.data.sessionToken) {
        await window.EduMobileApi.setSessionToken(res.data.sessionToken);
      }
      closeSheet('authSheet');
      toast('登录成功，已开启云端同步');
      await refreshWorkspaceData();
    };

    $('mAccountLogoutBtn').onclick = async () => {
      await window.EduMobileApi.request('/api/auth/logout', { method: 'POST' });
      await window.EduMobileApi.setSessionToken('');
      appState.auth = null;
      await window.EduMobileSync.configure(null);
      renderAccountCard();
      toast('已退出登录');
    };

    $('mSyncNowBtn').onclick = async () => {
      if (!appState.auth?.cloudSyncEnabled) {
        $('mOpenAuthBtn').click();
        return;
      }
      const r = await window.EduMobileSync.syncNow();
      if (r.ok) toast(`同步完成（更新 ${r.applied} 条）`);
      else toast(r.error || '同步失败');
    };

    $('mConflictBtn').onclick = () => {
      const list = $('mConflictList');
      list.innerHTML = '';
      for (const c of window.EduMobileSync.getState().conflicts || []) {
        const card = document.createElement('div');
        card.className = 'm-surface-card';
        card.innerHTML = `
          <strong style="font-size:14px">${escapeHtml(ENTITY_LABELS[c.entityType] || c.entityType)}</strong>
          <p class="m-sheet-note" style="margin:4px 0 10px">${escapeHtml(c.entityKey)}</p>
          <div class="m-code-row">
            <button class="m-btn m-btn-soft" type="button" data-s="keep_server" style="flex:1">保留云端</button>
            <button class="m-btn m-btn-ink" type="button" data-s="keep_client" style="flex:1">保留本机</button>
          </div>
        `;
        card.querySelectorAll('button').forEach((btn) => {
          btn.onclick = async () => {
            const res = await window.EduMobileSync.resolveConflict(c.id, btn.dataset.s);
            if (res.ok) {
              closeSheet('conflictSheet');
              toast('冲突已解决');
            }
          };
        });
        list.appendChild(card);
      }
      openSheet('conflictSheet');
    };

    $('mDevicesBtn').onclick = async () => {
      const res = await window.EduMobileApi.request('/api/account/security');
      if (!res.ok || !res.data?.ok) return;
      const list = $('mDeviceList');
      list.innerHTML = '';
      for (const s of res.data.sessions || []) {
        const row = document.createElement('div');
        row.className = 'm-list-row is-static';
        row.innerHTML = `
          <span class="m-row-main">
            <span class="m-row-title">${escapeHtml(s.deviceName || '未知设备')}</span>
            <span class="m-row-sub">${escapeHtml(s.ip || '未知 IP')}</span>
          </span>
          <span class="m-status-tag ${s.isCurrent ? 'is-mastered' : ''}">${s.isCurrent ? '当前设备' : '在线'}</span>
        `;
        list.appendChild(row);
      }
      openSheet('securitySheet');
    };

    $('mRevokeOthersBtn').onclick = async () => {
      const res = await window.EduMobileApi.request('/api/account/sessions/revoke', { method: 'POST', body: { allOthers: true } });
      if (res.ok) {
        closeSheet('securitySheet');
        toast('已下线其他所有设备');
      }
    };

    $('mExportBackupBtn').onclick = async () => {
      try {
        const bundle = await window.EduMobileSync.exportBackup();
        const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `edupilot-mobile-backup-${Date.now()}.json`;
        a.click();
        toast('备份已导出');
      } catch (e) { toast(e.message || '导出失败'); }
    };

    $('mNoteSaveBtn').onclick = async () => {
      if (!appState.auth?.cloudSyncEnabled) {
        closeSheet('noteSheet');
        toast('请先登录后保存同步笔记');
        switchTab('account');
        return;
      }
      const n = appState.editingNode;
      if (!n) return;
      const text = $('mNoteSheetInput').value;
      n.note = text;
      await window.EduMobileSync.enqueue('knowledge_note', n.id, {
        nodeId: n.id,
        courseId: n.courseId || appState.activeCourseId,
        text,
        updatedAt: Date.now(),
      });
      closeSheet('noteSheet');
      renderGraph();
      toast('笔记已加入同步队列');
    };

    $('mLangToggleBtn').onclick = async () => {
      const next = window.EduMobileApi.getState().lang === 'en' ? 'zh' : 'en';
      await window.EduMobileApi.setLang(next);
      applyI18n();
      await refreshWorkspaceData();
    };

    $('mChatCourseSelect').onchange = async (e) => {
      appState.activeCourseId = e.target.value;
      appState.conversationSuffix = '';
      appState.messages = [];
      renderChatMessages();
      await refreshWorkspaceData();
    };

    $('mWebToggleBtn').onclick = () => {
      const order = ['auto', 'on', 'off'];
      appState.webMode = order[(order.indexOf(appState.webMode) + 1) % order.length];
      $('mWebToggleBtn').classList.toggle('is-on', appState.webMode === 'on');
      const labels = { auto: '联网检索：自动', on: '联网检索：开启', off: '联网检索：关闭' };
      toast(labels[appState.webMode]);
    };

    $('mNewChatBtn').onclick = () => {
      appState.conversationSuffix = 'm' + Date.now().toString(36);
      appState.messages = [];
      renderChatMessages();
    };

    document.querySelectorAll('.m-prompt-item').forEach((b) => {
      b.onclick = () => sendChatMessage(b.dataset.prompt);
    });

    $('mChatForm').onsubmit = (e) => {
      e.preventDefault();
      const input = $('mChatInput');
      const txt = input.value;
      input.value = '';
      sendChatMessage(txt);
    };

    $('mPracticeKpSelect').onchange = () => {
      appState.quizIndex = 0;
      renderPractice();
    };

    document.querySelectorAll('#mGraphFilter .m-seg-item').forEach((b) => {
      b.onclick = () => {
        appState.graphFilter = b.dataset.gfilter || 'all';
        document.querySelectorAll('#mGraphFilter .m-seg-item').forEach((x) => x.classList.toggle('is-active', x === b));
        renderGraph();
      };
    });
    $('mGraphSearch').oninput = renderGraph;

    window.addEventListener('edupilot-mobile-sync-changed', (e) => renderSyncUI(e.detail));
    window.addEventListener('edupilot-mobile-auth-expired', () => {
      toast('登录已失效，请重新登录');
      renderAccountCard();
    });
  }

  async function boot() {
    await window.EduMobileApi.init();
    applyI18n();
    bindEvents();
    renderChatMessages();
    await refreshWorkspaceData();
  }

  boot();
})();
