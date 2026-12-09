/* EduPilot Mobile App Controller (Android & iOS Touch Workspace) */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const I18N = {
    zh: {
      homeEyebrow: 'PERSONAL LEARNING HOME',
      serverBtn: '服务器',
      statCourses: '课程',
      statStudied: '已学知识点',
      statMastered: '已掌握',
      continueChat: '进入 AI 对话',
      continuePractice: '做题检验',
      courseListTitle: '我的课程',
      newChat: '新对话',
      chatPlaceholder: '输入你的学习问题…',
      nextQuiz: '下一题',
      graphSearchPh: '搜索知识点或笔记…',
      loginRegister: '登录 / 注册',
      logout: '退出登录',
      cloudSyncTitle: '云端服务器与双向同步',
      serverAddr: '云端地址',
      syncStatus: '同步状态',
      pendingQueue: '离线队列',
      lastSyncTime: '最近同步',
      configServer: '配置服务器',
      syncNow: '立即同步',
      resolveConflicts: '处理冲突',
      manageDevices: '设备与安全',
      exportBackup: '导出备份',
      appPrefsTitle: '应用偏好与多端支持',
      langLabel: '界面语言',
      platformLabel: '当前运行端',
      versionLabel: '版本',
      tabHome: '主页',
      tabChat: '对话',
      tabPractice: '练习',
      tabGraph: '图谱',
      tabAccount: '我的',
      serverSheetTitle: '连接 EduPilot 云端服务器',
      serverSheetNote: '输入你的 EduPilot 云端部署地址（支持 https:// 域名或局域网 http:// 地址），连接后可注册登录并跨端同步。',
      testAndSave: '检测并连接',
      authTabLogin: '登录',
      authTabRegister: '注册',
      authTabReset: '重置密码',
      conflictTitle: '解决同步冲突',
      securityTitle: '在线设备与账号安全',
      revokeOthers: '下线其他所有设备',
    },
    en: {
      homeEyebrow: 'PERSONAL LEARNING HOME',
      serverBtn: 'Server',
      statCourses: 'Courses',
      statStudied: 'Studied',
      statMastered: 'Mastered',
      continueChat: 'AI Chat',
      continuePractice: 'Practice',
      courseListTitle: 'My Courses',
      newChat: 'New Chat',
      chatPlaceholder: 'Ask a study question…',
      nextQuiz: 'Next',
      graphSearchPh: 'Search concepts or notes…',
      loginRegister: 'Sign in / Register',
      logout: 'Sign out',
      cloudSyncTitle: 'Cloud Server & Bidirectional Sync',
      serverAddr: 'Server URL',
      syncStatus: 'Sync Status',
      pendingQueue: 'Offline Queue',
      lastSyncTime: 'Last Sync',
      configServer: 'Server Setup',
      syncNow: 'Sync Now',
      resolveConflicts: 'Conflicts',
      manageDevices: 'Devices',
      exportBackup: 'Export Backup',
      appPrefsTitle: 'App Preferences',
      langLabel: 'Language',
      platformLabel: 'Client',
      versionLabel: 'Version',
      tabHome: 'Home',
      tabChat: 'Chat',
      tabPractice: 'Practice',
      tabGraph: 'Graph',
      tabAccount: 'Account',
      serverSheetTitle: 'Connect EduPilot Cloud Server',
      serverSheetNote: 'Enter your EduPilot cloud server origin (https:// or LAN http://) to sign in and sync across devices.',
      testAndSave: 'Test & Connect',
      authTabLogin: 'Sign in',
      authTabRegister: 'Register',
      authTabReset: 'Reset',
      conflictTitle: 'Resolve Sync Conflicts',
      securityTitle: 'Active Devices & Security',
      revokeOthers: 'Sign out other devices',
    },
  };

  const appState = {
    auth: null,
    courses: [],
    activeCourseId: 'python-intro',
    courseDetail: null,
    quizzes: {},
    codingProblems: {},
    graph: { nodes: [], edges: [] },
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
    $('mPlatformVal').textContent = p === 'android' ? 'Android (Capacitor)' : p === 'ios' ? 'iOS (Capacitor)' : 'Mobile Web';
  }

  function toast(msg) {
    const el = $('mToast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.add('hidden'), 2800);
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
    pill.className = 'm-sync-pill is-' + (st.status || 'guest');
    const labels = {
      guest: tr('tabAccount') === 'Account' ? 'Guest' : '未登录',
      synced: tr('tabAccount') === 'Account' ? 'Synced' : '已同步',
      syncing: tr('tabAccount') === 'Account' ? 'Syncing…' : '同步中…',
      offline: tr('tabAccount') === 'Account' ? 'Offline' : '离线',
      pending: `${st.pendingCount || 0} 待传`,
      conflict: `${(st.conflicts || []).length} 冲突`,
      error: '异常',
      auth_expired: '需重登',
    };
    txt.textContent = labels[st.status] || labels.guest;
    $('mSyncDetailVal').textContent = labels[st.status] || st.status;
    $('mPendingVal').textContent = `${st.pendingCount || 0}`;
    $('mLastSyncVal').textContent = st.lastSyncedAt ? new Date(st.lastSyncedAt).toLocaleTimeString() : '—';
    $('mConflictBtn').classList.toggle('hidden', !(st.conflicts && st.conflicts.length));
  }

  async function refreshWorkspaceData() {
    const apiState = window.EduMobileApi.getState();
    $('mServerUrlVal').textContent = apiState.serverUrl || '未设置';

    if (!apiState.serverUrl) {
      renderFallbackCatalog();
      return;
    }

    const meRes = await window.EduMobileApi.request('/api/auth/me');
    if (meRes.ok && meRes.data?.ok) {
      appState.auth = meRes.data;
    } else {
      appState.auth = null;
    }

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
    appState.courses = [{ id: 'python-intro', title: 'Python 编程入门', totalTopics: 3, studiedTopics: 0, masteredTopics: 0 }];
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
    const nick = home?.profile?.nickname || appState.auth?.user?.displayName || '';
    $('mGreeting').textContent = nick ? `${nick}，继续你的学习` : (window.EduMobileApi.getState().lang === 'en' ? 'Continue learning' : '继续你的学习');
    $('mStatCourses').textContent = String((home?.courses || []).length || 1);
    $('mStatStudied').textContent = String(home?.summary?.studiedTopics || 0);
    $('mStatMastered').textContent = String(home?.summary?.masteredTopics || 0);
    $('mModeHint').textContent = appState.auth?.cloudSyncEnabled ? '云端同步已开启' : '体验模式';

    const list = $('mCourseList');
    list.innerHTML = '';
    for (const c of home?.courses || []) {
      const card = document.createElement('div');
      card.className = 'm-card';
      card.innerHTML = `
        <div class="m-kv"><strong>${escapeHtml(c.title || c.id)}</strong><span class="m-badge">${Number(c.masteredTopics || 0)}/${Number(c.totalTopics || 0)}</span></div>
        <p class="m-muted" style="margin:6px 0 10px">${c.source === 'builtin' ? '内置课程' : '自建课程'}</p>
        <button class="m-btn m-btn-secondary" type="button">切换到此课程</button>
      `;
      card.querySelector('button').onclick = async () => {
        appState.activeCourseId = c.id;
        appState.conversationSuffix = '';
        await refreshWorkspaceData();
        switchTab('chat');
      };
      list.appendChild(card);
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
    box.innerHTML = '';
    if (!appState.messages.length) {
      const empty = document.createElement('div');
      empty.className = 'm-card m-muted';
      empty.textContent = appState.auth?.cloudSyncEnabled
        ? '输入问题即可开始 AI 辅导，对话进度会自动同步到你的所有设备。'
        : '请先在“我的”中连接云端服务器并登录账号，即可使用完整 AI 对话与跨端同步。';
      box.appendChild(empty);
      return;
    }
    for (const m of appState.messages) {
      const div = document.createElement('div');
      div.className = 'm-msg ' + (m.role === 'user' ? 'm-msg-user' : 'm-msg-assistant');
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
    if (!list.length) {
      quizCard.innerHTML = '<p class="m-muted">当前知识点暂无选择题，请切换知识点或先连接云端课程。</p>';
    } else {
      const q = list[appState.quizIndex % list.length];
      quizCard.innerHTML = `
        <div class="m-kv"><span class="m-badge">选择题</span><span class="m-muted">${(appState.quizIndex % list.length) + 1} / ${list.length}</span></div>
        <p style="font-weight:600;margin:10px 0">${escapeHtml(q.question || q.prompt || '')}</p>
        <div id="mQuizOpts"></div>
        <p id="mQuizExplain" class="m-muted hidden" style="margin-top:10px"></p>
      `;
      const optsWrap = quizCard.querySelector('#mQuizOpts');
      (q.options || []).forEach((opt, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'm-quiz-opt';
        btn.textContent = typeof opt === 'string' ? opt : (opt.text || opt.label || '');
        btn.onclick = async () => {
          const correctIdx = typeof q.answer === 'number' ? q.answer : (q.correctIndex ?? 0);
          const ok = idx === correctIdx;
          btn.classList.add(ok ? 'is-correct' : 'is-wrong');
          const exp = quizCard.querySelector('#mQuizExplain');
          exp.textContent = (ok ? '回答正确！' : '暂未答对。') + (q.explanation ? ' ' + q.explanation : '');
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
    }

    const diagCard = $('mDiagnosticCard');
    const probs = appState.codingProblems[kpId] || [];
    diagCard.innerHTML = probs.length
      ? `<div class="m-kv"><span class="m-badge">编程诊断</span><span class="m-muted">${probs.length} 题</span></div>
         <p style="margin:8px 0 0">${escapeHtml(probs[0].title || 'Python 诊断练习')}</p>
         <p class="m-muted" style="margin:4px 0 0">${escapeHtml(probs[0].description || '可在 AI 对话中让老师带你拆解思路')}</p>`
      : '<p class="m-muted" style="margin:0">该知识点暂无编程诊断题。</p>';
  }

  function renderGraph() {
    const q = ($('mGraphSearch').value || '').trim().toLowerCase();
    const nodes = (appState.graph?.nodes || []).filter((n) => n.kind === 'concept');
    const filtered = q ? nodes.filter((n) => (n.title || '').toLowerCase().includes(q) || (n.note || '').toLowerCase().includes(q)) : nodes;
    const sum = $('mGraphSummary');
    sum.innerHTML = `<span class="m-chip-btn">概念 ${nodes.length}</span><span class="m-chip-btn">关系 ${(appState.graph?.edges || []).length}</span>`;

    const list = $('mGraphList');
    list.innerHTML = '';
    if (!filtered.length) {
      list.innerHTML = '<div class="m-card m-muted">暂无匹配的知识点。</div>';
      return;
    }
    for (const n of filtered.slice(0, 40)) {
      const card = document.createElement('div');
      card.className = 'm-card';
      card.innerHTML = `
        <div class="m-kv"><strong>${escapeHtml(n.title || n.id)}</strong><span class="m-badge">${escapeHtml(n.status || 'active')}</span></div>
        <textarea class="m-input" rows="2" style="margin-top:8px" placeholder="添加个人学习笔记…">${escapeHtml(n.note || '')}</textarea>
        <button class="m-btn m-btn-secondary" type="button" style="margin-top:8px">保存笔记并同步</button>
      `;
      const ta = card.querySelector('textarea');
      card.querySelector('button').onclick = async () => {
        if (!appState.auth?.cloudSyncEnabled) {
          toast('请先登录后保存同步笔记');
          switchTab('account');
          return;
        }
        await window.EduMobileSync.enqueue('knowledge_note', n.id, {
          nodeId: n.id,
          courseId: n.courseId || appState.activeCourseId,
          text: ta.value,
          updatedAt: Date.now(),
        });
        toast('笔记已加入同步队列');
      };
      list.appendChild(card);
    }
  }

  function renderAccountCard() {
    const user = appState.auth?.user;
    const loggedIn = Boolean(appState.auth?.cloudSyncEnabled && user?.uid);
    $('mAvatarCircle').textContent = (user?.displayName || user?.username || 'E').slice(0, 1).toUpperCase();
    $('mAccountName').textContent = loggedIn ? (user.displayName || user.username) : '未登录体验模式';
    $('mAccountSub').textContent = loggedIn ? `UID: ${user.uid}` : '连接云端服务器并登录后可跨设备同步';
    $('mOpenAuthBtn').classList.toggle('hidden', loggedIn);
    $('mAccountLogoutBtn').classList.toggle('hidden', !loggedIn);
    $('mDevicesBtn').classList.toggle('hidden', !loggedIn);
    $('mExportBackupBtn').classList.toggle('hidden', !loggedIn);
  }

  function setAuthMode(mode) {
    appState.authMode = mode;
    document.querySelectorAll('.m-seg-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.authMode === mode));
    $('mAuthIdentifier').classList.toggle('hidden', mode !== 'login');
    $('mAuthEmail').classList.toggle('hidden', mode === 'login');
    $('mAuthCodeRow').classList.toggle('hidden', mode === 'login');
    $('mAuthDisplayName').classList.toggle('hidden', mode !== 'register');
    $('mAuthInvite').classList.toggle('hidden', !(mode === 'register' && appState.auth?.inviteRequired));
    $('mAuthTitle').textContent = mode === 'register' ? '注册云端账号' : mode === 'reset' ? '通过邮箱重置密码' : '登录 EduPilot 云端账号';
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

    document.querySelectorAll('.m-seg-btn').forEach((b) => {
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
      toast('登录成功，已开启云端双向同步');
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
      const r = await window.EduMobileSync.syncNow();
      if (r.ok) toast(`同步完成（更新 ${r.applied} 条）`);
      else toast(r.error || '同步失败');
    };

    $('mConflictBtn').onclick = () => {
      const list = $('mConflictList');
      list.innerHTML = '';
      for (const c of window.EduMobileSync.getState().conflicts || []) {
        const card = document.createElement('div');
        card.className = 'm-card';
        card.innerHTML = `
          <strong>${escapeHtml(c.entityType)} · ${escapeHtml(c.entityKey)}</strong>
          <div class="m-btn-row" style="margin-top:10px">
            <button class="m-btn m-btn-secondary" type="button" data-s="keep_server">保留云端</button>
            <button class="m-btn m-btn-primary" type="button" data-s="keep_client">保留本机</button>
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
        const card = document.createElement('div');
        card.className = 'm-card';
        card.innerHTML = `
          <div class="m-kv"><strong>${escapeHtml(s.deviceName || '未知设备')}</strong><span class="m-badge">${s.isCurrent ? '当前设备' : '在线'}</span></div>
          <p class="m-muted" style="margin:6px 0 0">${escapeHtml(s.ip || '')}</p>
        `;
        list.appendChild(card);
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
      const map = { auto: '联网: 自动', on: '联网: 开启', off: '联网: 关闭' };
      $('mWebToggleBtn').textContent = map[appState.webMode];
    };

    $('mNewChatBtn').onclick = () => {
      appState.conversationSuffix = 'm' + Date.now().toString(36);
      appState.messages = [];
      renderChatMessages();
    };

    document.querySelectorAll('.m-prompt-chip').forEach((b) => {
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
    $('mNextQuizBtn').onclick = () => {
      appState.quizIndex += 1;
      renderPractice();
    };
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
