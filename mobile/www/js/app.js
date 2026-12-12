/* EduPilot Mobile App Controller (Mobbin-backed ground-up redesign matching desktop EduPilot) */
(function () {
  'use strict';

  const Api = window.EduMobileApi;
  const Sync = window.EduMobileSync;
  const $ = (id) => document.getElementById(id);

  const EYE_OPEN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/></svg>';
  const EYE_CLOSED = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2.5 2.5 0 0 0 3.5 3.5M9.9 5.2A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a16.8 16.8 0 0 1-3.3 4.1M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 4-.8"/></svg>';

  const appState = {
    lang: 'zh',
    activeTab: 'home',
    auth: {
      authenticated: false,
      cloudSyncEnabled: false,
      emailVerifyRequired: true,
      inviteRequired: false,
      authMode: 'cloud',
      user: null,
      storagePolicy: { allowKbUpload: true },
    },
    guestMode: false,
    uid: 'guest-local',
    courseId: 'python-intro',
    sessionId: 'guest-local@python-intro',
    activeKpId: '',
    webMode: 'auto',
    streaming: false,
    homeData: null,
    courseFilter: 'all',
    courseSearch: '',
    courseData: null,
    coursesList: [],
    conversations: [],
    chatMessages: [],
    practiceMode: 'choice',
    choiceQuestions: [],
    choiceIndex: 0,
    choiceAnswered: false,
    choiceSelected: -1,
    labOverview: null,
    labFamily: 'parity',
    labTab: 'code',
    labBusy: false,
    mistakes: [],
    graphData: { nodes: [], links: [], notes: {} },
    graphFilter: 'all',
    graphSearch: '',
    activeNode: null,
    authScreen: {
      view: 'login', // login | register | otp | reset
      otpCountdown: 0,
      otpTimer: null,
      resetCountdown: 0,
      resetTimer: null,
      pendingReg: null,
    },
  };

  const i18n = {
    zh: {
      statCourses: '在学课程', statStudied: '已学知识点', statMastered: '复习通过',
      nextStep: '继续学习', continueLearning: '继续学习', chapters: '章节大纲',
      quickPractice: 'Python 诊断编程', quickPracticeSub: '运行代码 · 定位错因',
      quickUpload: '导入教材 PDF', quickUploadSub: '从资料生成新课程',
      myCourses: '我的课程', viewReport: '学习报告', filterAll: '全部',
      filterLearning: '学习中', filterCompleted: '已完成', skillDomains: '技能领域',
      openGraph: '知识图谱', mistakes: '错题本', practiceTitle: '练习',
      modeChoice: '选择题', modeCoding: '诊断编程', modeMistakes: '错题本',
      tabCode: '题目与代码', tabResult: '诊断结果', hintBtn: '提示',
      newProblemBtn: '换新题', submitCodeBtn: '提交检查', hintsTitle: '分步提示',
      noLabResultYet: '提交代码后，这里会展示真实运行检查与反例定位。',
      mistakeTitle: '错题记录', refresh: '刷新', graphTitle: '知识图谱',
      mastered: '已掌握', inProgress: '学习中', accountTitle: '我的',
      editProfile: '编辑资料', signInSwitch: '登录 / 切换账号', groupSync: '云同步与数据',
      syncNow: '立即云同步', syncConflicts: '同步冲突处理', learningReport: '学习报告',
      exportBackup: '导出学习数据 (JSON)', importBackup: '从备份恢复',
      groupSecurity: '账号与安全', securityDevices: '修改密码与登录设备',
      groupApp: '应用设置', serverConfig: '云端服务器', languageLabel: '显示语言',
      logoutBtn: '退出当前账号', tabHome: '学习', tabChat: '对话',
      tabPractice: '练习', tabGraph: '图谱', tabAccount: '我的',
      coursesAndSessions: '课程与章节', uploadTitle: '导入教材生成课程',
    },
    en: {
      statCourses: 'Courses', statStudied: 'Studied', statMastered: 'Mastered',
      nextStep: 'Continue learning', continueLearning: 'Continue', chapters: 'Outline',
      quickPractice: 'Python Diagnostics', quickPracticeSub: 'Run code & find bugs',
      quickUpload: 'Import Material', quickUploadSub: 'Turn a PDF into a course',
      myCourses: 'My Courses', viewReport: 'Report', filterAll: 'All',
      filterLearning: 'In progress', filterCompleted: 'Completed', skillDomains: 'Skill Areas',
      openGraph: 'Graph', mistakes: 'Mistakes', practiceTitle: 'Practice',
      modeChoice: 'Quiz', modeCoding: 'Diagnostics', modeMistakes: 'Mistakes',
      tabCode: 'Code', tabResult: 'Result', hintBtn: 'Hint',
      newProblemBtn: 'New Problem', submitCodeBtn: 'Check Code', hintsTitle: 'Hints',
      noLabResultYet: 'Submit your code to inspect checks and failing inputs.',
      mistakeTitle: 'Mistakes', refresh: 'Refresh', graphTitle: 'Knowledge Graph',
      mastered: 'Mastered', inProgress: 'Learning', accountTitle: 'Account',
      editProfile: 'Edit Profile', signInSwitch: 'Sign in / Switch', groupSync: 'Cloud Sync & Data',
      syncNow: 'Sync Now', syncConflicts: 'Resolve Conflicts', learningReport: 'Learning Report',
      exportBackup: 'Export Data (JSON)', importBackup: 'Restore Backup',
      groupSecurity: 'Account & Security', securityDevices: 'Password & Devices',
      groupApp: 'App Settings', serverConfig: 'Cloud Server', languageLabel: 'Language',
      logoutBtn: 'Sign Out', tabHome: 'Learn', tabChat: 'Tutor',
      tabPractice: 'Practice', tabGraph: 'Graph', tabAccount: 'Account',
      coursesAndSessions: 'Courses & Outline', uploadTitle: 'Import Material',
    },
  };

  const t = (key) => i18n[appState.lang]?.[key] || i18n.zh[key] || key;

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  function applyLocalization() {
    document.documentElement.lang = appState.lang === 'en' ? 'en' : 'zh-CN';
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });
    $('homeCourseSearch').placeholder = appState.lang === 'en' ? 'Search courses' : '搜索课程';
    $('graphSearchInput').placeholder = appState.lang === 'en' ? 'Search concepts or notes' : '搜索知识点或笔记';
    $('chatInput').placeholder = appState.lang === 'en' ? 'Ask your AI tutor...' : '向 AI 导师提问...';
    $('languageValue').textContent = appState.lang === 'en' ? 'English' : '简体中文';
    $('authLangPill').textContent = appState.lang === 'en' ? '中文' : 'EN';
    updateWebModeLabel();
  }

  function openSheet(id) {
    $(id)?.classList.remove('hidden');
  }

  function closeSheet(id) {
    $(id)?.classList.add('hidden');
  }

  function closeAllSheets() {
    document.querySelectorAll('.sheet-backdrop').forEach((el) => el.classList.add('hidden'));
  }

  function switchTab(tab) {
    if (!['home', 'chat', 'practice', 'graph', 'account'].includes(tab)) return;
    appState.activeTab = tab;
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.dataset.view === tab));
    document.querySelectorAll('.tab-item').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    if (tab === 'home') loadHome();
    if (tab === 'chat') loadChatContext();
    if (tab === 'practice') loadPractice();
    if (tab === 'graph') loadGraph();
    if (tab === 'account') renderAccount();
  }

  /* ---------------- Auth Screen (Fabric / Play / Strava / Canva) ---------------- */
  function showAuthAlert(msg, ok = false) {
    const el = $('authMsg');
    el.textContent = msg;
    el.className = 'auth-alert' + (ok ? ' ok' : '');
  }

  function clearAuthAlert() {
    $('authMsg').className = 'auth-alert hidden';
  }

  function evalPassword(pw) {
    if (!pw) return { level: 0, text: appState.lang === 'en' ? '8+ chars with letters and numbers' : '需 8-100 位，包含字母、数字或符号中的至少两种' };
    const classes = [/[a-zA-Z]/.test(pw), /[0-9]/.test(pw), /[^a-zA-Z0-9\s]/.test(pw)].filter(Boolean).length;
    if (pw.length < 8 || classes < 2) return { level: 1, text: appState.lang === 'en' ? 'Too weak: use 8+ chars & 2 types' : '密码较弱：至少 8 位且包含两种字符类型' };
    if (pw.length >= 12 && classes === 3) return { level: 3, text: appState.lang === 'en' ? 'Strong password' : '密码强度：高' };
    return { level: 2, text: appState.lang === 'en' ? 'Medium strength (valid)' : '密码强度：中（符合要求）' };
  }

  function setAuthView(view) {
    clearAuthAlert();
    appState.authScreen.view = view;
    const isSub = view !== 'login';
    $('authTopLeft').classList.toggle('hidden', isSub);
    $('authBackBtn').classList.toggle('hidden', !isSub);

    $('authLoginForm').classList.toggle('hidden', view !== 'login');
    $('authRegisterForm').classList.toggle('hidden', view !== 'register');
    $('authOtpForm').classList.toggle('hidden', view !== 'otp');
    $('authResetForm').classList.toggle('hidden', view !== 'reset');

    const en = appState.lang === 'en';
    const titles = {
      login: [en ? 'Sign in to EduPilot' : '登录 EduPilot', en ? 'Enable multi-device cloud sync and progress backup' : '登录后自动开启多端增量云同步与学习备份'],
      register: [en ? 'Create account' : '创建学习账号', en ? 'Register to sync courses, notes, and practice across devices' : '注册后即可跨设备同步课程、笔记与练习进度'],
      otp: [en ? 'Verify your email' : '输入 6 位邮箱验证码', en ? 'Enter the code sent to your inbox' : '请查收邮件并输入验证码完成注册'],
      reset: [en ? 'Reset password' : '重置密码', en ? 'Verify your email address to set a new password' : '验证注册邮箱后重新设置登录密码'],
    };
    $('authMainTitle').textContent = titles[view][0];
    $('authMainSub').textContent = titles[view][1];

    const needEmail = appState.auth.emailVerifyRequired !== false;
    $('authRegEmailGroup').classList.toggle('hidden', !needEmail);
    $('authRegUsernameGroup').classList.toggle('hidden', needEmail);
    $('authRegInviteGroup').classList.toggle('hidden', !appState.auth.inviteRequired);
    $('authRegContinueBtn').textContent = needEmail
      ? (en ? 'Continue & Send Code' : '下一步 · 获取邮箱验证码')
      : (en ? 'Create Account' : '创建账号并登录');

    if (view === 'otp') {
      const boxes = [...document.querySelectorAll('#authOtpGrid .otp-box')];
      boxes.forEach((b) => { b.value = ''; });
      boxes[0]?.focus();
    }
  }

  function openAuthScreen(view = 'login') {
    setAuthView(view);
    const st = Api.getState();
    $('authServerPill').textContent = st.serverUrl ? new URL(st.serverUrl).host : (appState.lang === 'en' ? 'Server' : '配置服务器');
    $('authSheet').classList.remove('hidden');
  }

  function closeAuthScreen() {
    $('authSheet').classList.add('hidden');
  }

  function startOtpTimer(sec, btnEl, textEl, setter, getter) {
    if (getter()) clearInterval(getter());
    let left = Math.max(1, Number(sec) || 60);
    btnEl.disabled = true;
    const renderTick = () => {
      if (textEl) textEl.textContent = appState.lang === 'en' ? `${left}s` : `${left}s 后可重发`;
      else btnEl.textContent = `${left}s`;
    };
    renderTick();
    setter(setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(getter());
        setter(null);
        btnEl.disabled = false;
        if (textEl) textEl.textContent = '';
        else btnEl.textContent = appState.lang === 'en' ? 'Send code' : '获取验证码';
      } else {
        renderTick();
      }
    }, 1000));
  }

  function bindOtpGrid() {
    const boxes = [...document.querySelectorAll('#authOtpGrid .otp-box')];
    boxes.forEach((box, idx) => {
      box.addEventListener('input', () => {
        const digits = box.value.replace(/\D/g, '');
        if (digits.length > 1) {
          digits.slice(0, 6).split('').forEach((d, i) => {
            if (boxes[i]) boxes[i].value = d;
          });
          boxes[Math.min(digits.length, 5)].focus();
          return;
        }
        box.value = digits;
        if (digits && idx < boxes.length - 1) boxes[idx + 1].focus();
      });
      box.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !box.value && idx > 0) {
          boxes[idx - 1].value = '';
          boxes[idx - 1].focus();
        }
      });
      box.addEventListener('paste', (e) => {
        const pasted = (e.clipboardData?.getData('text') || '').replace(/\D/g, '').slice(0, 6);
        if (!pasted) return;
        e.preventDefault();
        pasted.split('').forEach((d, i) => { if (boxes[i]) boxes[i].value = d; });
        boxes[Math.min(pasted.length, 5)].focus();
      });
    });
  }

  function getOtpCode() {
    return [...document.querySelectorAll('#authOtpGrid .otp-box')].map((b) => b.value.trim()).join('');
  }

  async function ensureServerConfigured() {
    const st = Api.getState();
    if (st.serverUrl) return true;
    showAuthAlert(appState.lang === 'en' ? 'Configure your EduPilot server first.' : '请先点击右上角「配置服务器」连接后端');
    openSheet('serverSheet');
    return false;
  }

  async function handleLoginSubmit(e) {
    e.preventDefault();
    if (!(await ensureServerConfigured())) return;
    clearAuthAlert();
    const identifier = $('authLoginUser').value.trim();
    const password = $('authLoginPass').value;
    const btn = $('authLoginSubmit');
    btn.disabled = true;
    try {
      const apiState = Api.getState();
      const res = await Api.request('/api/auth/login', {
        method: 'POST',
        body: { identifier, username: identifier, password, deviceId: apiState.deviceId, deviceName: apiState.deviceName },
      });
      if (!res.ok || !res.data?.ok) {
        showAuthAlert(res.data?.error || res.error || `HTTP ${res.status}`);
        return;
      }
      if (res.data.sessionToken) await Api.setSessionToken(res.data.sessionToken);
      appState.guestMode = false;
      closeAuthScreen();
      await bootstrapSession();
      showToast(appState.lang === 'en' ? 'Signed in' : '登录成功');
    } finally {
      btn.disabled = false;
    }
  }

  async function handleRegisterSubmit(e) {
    e.preventDefault();
    if (!(await ensureServerConfigured())) return;
    clearAuthAlert();
    const pw = $('authRegPass').value;
    if (pw !== $('authRegPassConfirm').value) {
      showAuthAlert(appState.lang === 'en' ? 'Passwords do not match.' : '两次输入的密码不一致');
      return;
    }
    const email = $('authRegEmail').value.trim();
    const username = $('authRegUsername').value.trim();
    const displayName = $('authRegNick').value.trim();
    const inviteCode = $('authRegInvite').value.trim();
    const needEmail = appState.auth.emailVerifyRequired !== false;
    const btn = $('authRegContinueBtn');
    btn.disabled = true;

    try {
      if (needEmail) {
        if (!email || !email.includes('@')) {
          showAuthAlert(appState.lang === 'en' ? 'Enter a valid email address.' : '请输入有效的电子邮箱');
          return;
        }
        const sendRes = await Api.request('/api/auth/send-code', {
          method: 'POST',
          body: { email, purpose: 'register' },
        });
        if (!sendRes.ok || !sendRes.data?.ok) {
          showAuthAlert(sendRes.data?.error || sendRes.error || `HTTP ${sendRes.status}`);
          return;
        }
        appState.authScreen.pendingReg = { email, displayName, password: pw, inviteCode };
        $('authOtpRecipient').textContent = (appState.lang === 'en' ? 'Code sent to ' : '验证码已发送至 ') + email;
        setAuthView('otp');
        startOtpTimer(
          sendRes.data.cooldownSec || 60,
          $('authResendOtpBtn'),
          $('authOtpCountdown'),
          (tRef) => { appState.authScreen.otpTimer = tRef; },
          () => appState.authScreen.otpTimer
        );
      } else {
        const apiState = Api.getState();
        const res = await Api.request('/api/auth/register', {
          method: 'POST',
          body: { username, displayName, password: pw, inviteCode, deviceId: apiState.deviceId, deviceName: apiState.deviceName },
        });
        if (!res.ok || !res.data?.ok) {
          showAuthAlert(res.data?.error || res.error || `HTTP ${res.status}`);
          return;
        }
        if (res.data.sessionToken) await Api.setSessionToken(res.data.sessionToken);
        appState.guestMode = false;
        closeAuthScreen();
        await bootstrapSession();
        showToast(appState.lang === 'en' ? 'Account created' : '注册成功');
      }
    } finally {
      btn.disabled = false;
    }
  }

  async function handleOtpVerifySubmit(e) {
    e.preventDefault();
    const code = getOtpCode();
    if (code.length !== 6) {
      showAuthAlert(appState.lang === 'en' ? 'Enter the 6-digit code.' : '请输入完整的 6 位验证码');
      return;
    }
    const pending = appState.authScreen.pendingReg;
    if (!pending) { setAuthView('register'); return; }
    const btn = $('authOtpVerifyBtn');
    btn.disabled = true;
    try {
      const apiState = Api.getState();
      const res = await Api.request('/api/auth/register', {
        method: 'POST',
        body: { ...pending, emailCode: code, deviceId: apiState.deviceId, deviceName: apiState.deviceName },
      });
      if (!res.ok || !res.data?.ok) {
        showAuthAlert(res.data?.error || res.error || `HTTP ${res.status}`);
        return;
      }
      if (res.data.sessionToken) await Api.setSessionToken(res.data.sessionToken);
      appState.authScreen.pendingReg = null;
      appState.guestMode = false;
      closeAuthScreen();
      await bootstrapSession();
      showToast(appState.lang === 'en' ? 'Welcome to EduPilot!' : '注册成功，已开启云同步');
    } finally {
      btn.disabled = false;
    }
  }

  async function handleResetSubmit(e) {
    e.preventDefault();
    if (!(await ensureServerConfigured())) return;
    if ($('authResetPass').value !== $('authResetPassConfirm').value) {
      showAuthAlert(appState.lang === 'en' ? 'Passwords do not match.' : '两次输入的新密码不一致');
      return;
    }
    const btn = $('authResetSubmit');
    btn.disabled = true;
    try {
      const email = $('authResetEmail').value.trim();
      const res = await Api.request('/api/auth/reset-password', {
        method: 'POST',
        body: { email, emailCode: $('authResetCode').value.trim(), newPassword: $('authResetPass').value },
      });
      if (!res.ok || !res.data?.ok) {
        showAuthAlert(res.data?.error || res.error || `HTTP ${res.status}`);
        return;
      }
      setAuthView('login');
      $('authLoginUser').value = email;
      showAuthAlert(appState.lang === 'en' ? 'Password updated. Sign in now.' : '密码已重置，请使用新密码登录', true);
    } finally {
      btn.disabled = false;
    }
  }

  /* ---------------- Session & Data Bootstrap ---------------- */
  async function bootstrapSession() {
    await Api.init();
    const st = Api.getState();
    appState.lang = st.lang || 'zh';
    applyLocalization();

    if (!st.serverUrl) {
      appState.auth = { authenticated: false, cloudSyncEnabled: false, emailVerifyRequired: true, inviteRequired: false, user: null };
      appState.guestMode = true;
      await Sync.configure(null);
      renderHeaderIdentity();
      openAuthScreen('login');
      return;
    }

    const me = await Api.request('/api/auth/me');
    if (me.ok && me.data) {
      appState.auth = me.data;
      if (me.data.authenticated && me.data.user?.uid) {
        appState.guestMode = false;
        appState.uid = me.data.user.uid;
        appState.sessionId = `${appState.uid}@${appState.courseId}`;
        await Sync.configure(me.data);
        closeAuthScreen();
      } else {
        appState.uid = 'guest-' + st.deviceId;
        appState.sessionId = `${appState.uid}@${appState.courseId}`;
        await Sync.configure(null);
        if (!appState.guestMode) openAuthScreen('login');
      }
    } else {
      await Sync.configure(null);
      if (!appState.guestMode) openAuthScreen('login');
    }

    renderHeaderIdentity();
    await Promise.all([loadHome(), loadCourseData()]);
  }

  function renderHeaderIdentity() {
    const user = appState.auth?.user;
    const profile = appState.homeData?.profile;
    const name = profile?.nickname || user?.displayName || user?.username || (appState.lang === 'en' ? 'Guest' : '体验用户');
    const initial = String(name).trim().charAt(0).toUpperCase() || '学';
    $('homeAvatar').textContent = initial;
    $('accountAvatar').textContent = initial;
    $('homeGreeting').textContent = (appState.lang === 'en' ? 'Hi, ' : '你好，') + name;
    $('accountName').textContent = name;

    const st = Api.getState();
    const sync = Sync.getState();
    $('serverHostValue').textContent = st.serverUrl ? new URL(st.serverUrl).host : (appState.lang === 'en' ? 'Not set' : '未设置');
    $('guestBanner').hidden = Boolean(appState.auth?.authenticated);
    $('logoutGroup').hidden = !appState.auth?.authenticated;

    const dot = $('homeSyncDot');
    dot.className = 'status-dot';
    if (!appState.auth?.authenticated) {
      $('homeStatusLine').textContent = st.serverUrl ? (appState.lang === 'en' ? 'Guest preview' : '免登录体验模式') : (appState.lang === 'en' ? 'Offline local' : '未连接云端');
      $('homeSyncLabel').textContent = appState.lang === 'en' ? 'Local' : '本地';
      $('accountMeta').textContent = st.serverUrl ? (appState.lang === 'en' ? 'Guest mode · Local only' : '体验模式 · 进度仅存本机') : (appState.lang === 'en' ? 'Server not configured' : '未配置云端服务器');
    } else {
      $('homeStatusLine').textContent = user?.email || user?.username || '';
      $('accountMeta').textContent = (user?.email || user?.username || '') + (sync.status === 'synced' ? ' · 云同步已开启' : '');
      if (sync.status === 'synced') { dot.classList.add('ok'); $('homeSyncLabel').textContent = appState.lang === 'en' ? 'Synced' : '已同步'; }
      else if (sync.status === 'conflict' || sync.status === 'pending') { dot.classList.add('warn'); $('homeSyncLabel').textContent = `${sync.conflicts.length || sync.pendingCount}`; }
      else if (sync.status === 'offline' || sync.status === 'error') { dot.classList.add('err'); $('homeSyncLabel').textContent = appState.lang === 'en' ? 'Offline' : '离线'; }
      else { $('homeSyncLabel').textContent = appState.lang === 'en' ? 'Sync' : '同步'; }
    }
  }

  /* ---------------- Tab 1: Learning Home ---------------- */
  async function loadHome() {
    let data = null;
    if (appState.auth?.authenticated) {
      const res = await Api.request(`/api/learning-home?uid=${encodeURIComponent(appState.uid)}&lang=${appState.lang}`);
      if (res.ok && res.data?.ok) data = res.data;
    }
    if (!data && Api.getState().serverUrl) {
      const gRes = await Api.request(`/api/guest/catalog?lang=${appState.lang}`);
      if (gRes.ok && gRes.data?.course) {
        const c = gRes.data.course;
        const kps = (c.chapters || []).flatMap((ch) => ch.knowledgePoints || []);
        data = {
          ok: true,
          guestMode: true,
          profile: { nickname: appState.lang === 'en' ? 'Guest' : '体验用户', bio: '' },
          summary: { activeCourses: 1, studiedTopics: 0, masteredTopics: 0 },
          courses: [{
            id: c.id, title: c.title, description: c.description, source: 'builtin',
            chapterCount: (c.chapters || []).length, totalTopics: kps.length,
            studiedTopics: 0, masteredTopics: 0, dueCount: 0, status: 'learning',
            nextTopic: kps[0] ? { title: kps[0].title, kpId: kps[0].id } : null,
          }],
          domains: [],
        };
      }
    }
    if (!data) {
      data = {
        ok: true,
        profile: { nickname: appState.lang === 'en' ? 'Learner' : '学习者', bio: '' },
        summary: { activeCourses: 1, studiedTopics: 0, masteredTopics: 0 },
        courses: [{
          id: 'python-intro', title: appState.lang === 'en' ? 'Python Foundations' : 'Python 编程入门',
          chapterCount: 5, totalTopics: 15, studiedTopics: 0, masteredTopics: 0, dueCount: 0, status: 'not_started',
          nextTopic: { title: appState.lang === 'en' ? 'Variables & Types' : '变量与数据类型' },
        }],
        domains: [],
      };
    }
    appState.homeData = data;
    renderHeaderIdentity();
    renderHome();
  }

  function renderHome() {
    const d = appState.homeData;
    if (!d) return;
    $('statCourses').textContent = String(d.summary?.activeCourses ?? d.courses?.length ?? 0);
    $('statStudied').textContent = String(d.summary?.studiedTopics ?? 0);
    $('statMastered').textContent = String(d.summary?.masteredTopics ?? 0);

    const primary = (d.courses || []).find((c) => c.id === appState.courseId) || (d.courses || [])[0];
    if (primary) {
      const pct = primary.totalTopics ? Math.round((primary.masteredTopics || 0) / primary.totalTopics * 100) : 0;
      $('homeNextTitle').textContent = primary.title;
      $('homeNextSub').textContent = primary.nextTopic?.title
        ? `${appState.lang === 'en' ? 'Up next' : '下一步'} · ${primary.nextTopic.title}`
        : (primary.description || '');
      $('homeNextPct').textContent = `${pct}%`;
      $('homeNextBar').style.width = `${pct}%`;
    }

    const q = appState.courseSearch.trim().toLowerCase();
    const list = (d.courses || []).filter((c) => {
      if (appState.courseFilter === 'learning' && c.status !== 'learning') return false;
      if (appState.courseFilter === 'completed' && c.status !== 'completed') return false;
      if (q && !String(c.title || '').toLowerCase().includes(q)) return false;
      return true;
    });

    const listEl = $('homeCourseList');
    if (!list.length) {
      listEl.innerHTML = `<p class="muted-empty">${appState.lang === 'en' ? 'No matching courses.' : '没有找到匹配的课程'}</p>`;
    } else {
      listEl.innerHTML = list.map((c) => {
        const pct = c.totalTopics ? Math.round((c.masteredTopics || 0) / c.totalTopics * 100) : 0;
        const badge = c.dueCount > 0
          ? `<span class="tag-pill warn">${c.dueCount} ${appState.lang === 'en' ? 'due' : '待复习'}</span>`
          : (c.status === 'completed' ? `<span class="tag-pill ok">${appState.lang === 'en' ? 'Done' : '已完成'}</span>` : `<span class="tag-pill">${pct}%</span>`);
        return `
          <button class="course-card" type="button" data-open-course="${esc(c.id)}">
            <div class="course-card-top">
              <span class="course-card-title">${esc(c.title)}</span>
              ${badge}
            </div>
            <div class="progress-track thin"><div class="progress-fill" style="width:${pct}%"></div></div>
            <div class="course-card-meta">
              <span>${c.chapterCount || 0} ${appState.lang === 'en' ? 'chapters' : '章节'}</span>
              <span>${c.masteredTopics || 0}/${c.totalTopics || 0} ${appState.lang === 'en' ? 'mastered' : '已掌握'}</span>
            </div>
          </button>`;
      }).join('');
      listEl.querySelectorAll('[data-open-course]').forEach((btn) => {
        btn.addEventListener('click', () => openCourseInChat(btn.dataset.openCourse));
      });
    }

    const skills = d.domains || [];
    $('homeSkillsSection').hidden = skills.length === 0;
    $('homeSkillsList').innerHTML = skills.slice(0, 6).map((s) => `
      <div class="skill-chip">
        <strong>${esc(s.title || s.name)}</strong>
        <span>${s.mastered || 0}/${s.total || 0} ${appState.lang === 'en' ? 'mastered' : '已掌握'}</span>
      </div>`).join('');
  }

  /* ---------------- Tab 2: AI Tutor Chat ---------------- */
  async function openCourseInChat(courseId) {
    appState.courseId = courseId;
    appState.sessionId = `${appState.uid}@${courseId}`;
    if (appState.auth?.authenticated && Api.getState().serverUrl) {
      await Api.request('/api/course/switch', { method: 'POST', body: { sessionId: appState.sessionId, courseId } }).catch(() => {});
    }
    switchTab('chat');
  }

  async function loadCourseData() {
    if (!Api.getState().serverUrl) return;
    const cRes = await Api.request(`/api/course?sessionId=${encodeURIComponent(appState.sessionId)}&lang=${appState.lang}`);
    if (cRes.ok && cRes.data?.course) {
      appState.courseData = cRes.data.course;
      $('chatCourseLabel').textContent = cRes.data.course.title || appState.courseId;
      const kps = (cRes.data.course.chapters || []).flatMap((ch) => ch.knowledgePoints || []);
      if (!appState.activeKpId && kps[0]) appState.activeKpId = kps[0].id;
      const activeKp = kps.find((k) => k.id === appState.activeKpId) || kps[0];
      $('chatKpLabel').textContent = activeKp ? activeKp.title : (cRes.data.course.title || '');
    }
    const listRes = await Api.request(`/api/courses?lang=${appState.lang}`);
    if (listRes.ok && Array.isArray(listRes.data?.courses)) appState.coursesList = listRes.data.courses;
  }

  async function loadChatContext() {
    await loadCourseData();
    if (!appState.auth?.authenticated || !Api.getState().serverUrl) {
      renderChatMessages();
      return;
    }
    const [convRes, histRes] = await Promise.all([
      Api.request(`/api/conversations?sessionId=${encodeURIComponent(appState.sessionId)}`),
      Api.request(`/api/session/${encodeURIComponent(appState.sessionId)}/history?limit=40`),
    ]);
    if (convRes.ok && Array.isArray(convRes.data?.conversations)) appState.conversations = convRes.data.conversations;
    if (histRes.ok && Array.isArray(histRes.data?.messages)) {
      appState.chatMessages = histRes.data.messages.map((m) => ({ role: m.role, content: m.content }));
    }
    renderChatMessages();
  }

  function renderChatMessages() {
    const stream = $('chatMessages');
    const empty = $('chatEmpty');
    stream.querySelectorAll('.msg-row').forEach((n) => n.remove());
    if (!appState.chatMessages.length) {
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');
    for (const m of appState.chatMessages) {
      const row = document.createElement('div');
      row.className = `msg-row ${m.role === 'user' ? 'user' : 'assistant'}`;
      if (m.role === 'user') {
        const bubble = document.createElement('div');
        bubble.className = 'msg-bubble-user';
        bubble.textContent = m.content;
        row.appendChild(bubble);
      } else {
        const prose = document.createElement('div');
        prose.className = 'msg-prose';
        prose.innerHTML = window.renderMarkdown ? window.renderMarkdown(m.content || '') : esc(m.content || '');
        row.appendChild(prose);
      }
      stream.appendChild(row);
    }
    stream.scrollTop = stream.scrollHeight;
  }

  function updateWebModeLabel() {
    const labels = appState.lang === 'en'
      ? { auto: 'Search: Auto', on: 'Search: On', off: 'Search: Off' }
      : { auto: '联网: 自动', on: '联网: 开启', off: '联网: 关闭' };
    $('chatWebModeLabel').textContent = labels[appState.webMode] || labels.auto;
  }

  async function sendChatMessage(overrideText) {
    if (appState.streaming) return;
    const text = (overrideText != null ? overrideText : $('chatInput').value).trim();
    if (!text) return;
    if (!Api.getState().serverUrl) { openSheet('serverSheet'); return; }
    if (!appState.auth?.authenticated) {
      showToast(appState.lang === 'en' ? 'Sign in to chat with the AI tutor' : '请先登录后使用 AI 导师对话');
      openAuthScreen('login');
      return;
    }

    if (overrideText == null) {
      $('chatInput').value = '';
      $('chatInput').style.height = 'auto';
    }
    appState.chatMessages.push({ role: 'user', content: text });
    const assistantMsg = { role: 'assistant', content: '' };
    appState.chatMessages.push(assistantMsg);
    renderChatMessages();

    appState.streaming = true;
    $('chatSendBtn').disabled = true;
    try {
      await Api.streamChat({
        sessionId: appState.sessionId,
        message: text,
        kpId: appState.activeKpId || undefined,
        webMode: appState.webMode,
      }, (ev, data) => {
        if (ev === 'token' && data?.text) {
          assistantMsg.content += data.text;
          renderChatMessages();
        } else if (ev === 'done' && data?.reply && !assistantMsg.content) {
          assistantMsg.content = data.reply;
          renderChatMessages();
        } else if (ev === 'error') {
          assistantMsg.content = assistantMsg.content || (data?.error || '请求失败');
          renderChatMessages();
        }
      });
    } catch (err) {
      assistantMsg.content = assistantMsg.content || (err?.message || '连接失败');
      renderChatMessages();
    } finally {
      appState.streaming = false;
      $('chatSendBtn').disabled = false;
    }
  }

  function openCourseDrawer() {
    const course = appState.courseData;
    const courses = appState.coursesList.length ? appState.coursesList : (appState.homeData?.courses || []);
    const learningKps = {};
    const htmlCourses = courses.map((c) => `
      <button class="course-card" type="button" data-drawer-course="${esc(c.id)}">
        <div class="course-card-top">
          <span class="course-card-title">${esc(c.title)}</span>
          ${c.id === appState.courseId ? '<span class="tag-pill ok">当前</span>' : ''}
        </div>
      </button>`).join('');

    const htmlChapters = (course?.chapters || []).map((ch) => `
      <div class="section-block">
        <h4 class="sub-heading">${esc(ch.title)}</h4>
        <div class="card-list">
          ${(ch.knowledgePoints || []).map((kp) => `
            <button class="concept-row" type="button" data-drawer-kp="${esc(kp.id)}" data-kp-title="${esc(kp.title)}">
              <div class="concept-row-left">
                <span class="concept-dot ${learningKps[kp.id]?.phase === 'mastered' ? 'mastered' : ''}"></span>
                <div class="concept-copy">
                  <strong>${esc(kp.title)}</strong>
                  <small>${esc(kp.summary || '')}</small>
                </div>
              </div>
              <svg class="row-chevron" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>
            </button>`).join('')}
        </div>
      </div>`).join('');

    const htmlConvs = appState.conversations.slice(0, 6).map((cv) => `
      <button class="concept-row" type="button" data-drawer-conv="${esc(cv.id || cv.sessionId)}">
        <div class="concept-copy">
          <strong>${esc(cv.title || '新对话')}</strong>
          <small>${esc(cv.updatedAt ? new Date(cv.updatedAt).toLocaleString() : '')}</small>
        </div>
      </button>`).join('');

    $('courseDrawerBody').innerHTML = `
      <h4 class="sub-heading">${appState.lang === 'en' ? 'Switch Course' : '切换课程'}</h4>
      <div class="card-list">${htmlCourses}</div>
      ${htmlConvs ? `<div class="divider-line"></div><h4 class="sub-heading">${appState.lang === 'en' ? 'Conversations' : '最近会话'}</h4><div class="card-list">${htmlConvs}</div>` : ''}
      <div class="divider-line"></div>
      <h4 class="sub-heading">${appState.lang === 'en' ? 'Chapters & Topics' : '课程大纲'}</h4>
      ${htmlChapters || '<p class="muted-empty">暂无章节目录</p>'}`;

    $('courseDrawerBody').querySelectorAll('[data-drawer-course]').forEach((btn) => {
      btn.addEventListener('click', () => { closeSheet('courseDrawerSheet'); openCourseInChat(btn.dataset.drawerCourse); });
    });
    $('courseDrawerBody').querySelectorAll('[data-drawer-kp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        appState.activeKpId = btn.dataset.drawerKp;
        $('chatKpLabel').textContent = btn.dataset.kpTitle;
        closeSheet('courseDrawerSheet');
        sendChatMessage((appState.lang === 'en' ? 'Teach me: ' : '请给我讲解这个知识点：') + btn.dataset.kpTitle);
      });
    });
    $('courseDrawerBody').querySelectorAll('[data-drawer-conv]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        appState.sessionId = btn.dataset.drawerConv;
        closeSheet('courseDrawerSheet');
        await loadChatContext();
      });
    });
    openSheet('courseDrawerSheet');
  }

  /* ---------------- Tab 3: Practice Hub (Choice / Diagnostic Coding / Mistakes) ---------------- */
  function setPracticeMode(mode) {
    appState.practiceMode = mode;
    document.querySelectorAll('#practiceModeBar .seg-btn').forEach((b) => {
      const active = b.dataset.practiceMode === mode;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    });
    $('practiceChoicePanel').hidden = mode !== 'choice';
    $('practiceCodingPanel').hidden = mode !== 'coding';
    $('practiceMistakesPanel').hidden = mode !== 'mistakes';
    loadPractice();
  }

  async function loadPractice() {
    if (appState.practiceMode === 'choice') await loadChoiceQuiz();
    else if (appState.practiceMode === 'coding') await loadLabOverview();
    else if (appState.practiceMode === 'mistakes') await loadMistakes();
  }

  async function loadChoiceQuiz() {
    if (!appState.courseData) await loadCourseData();
    const kps = (appState.courseData?.chapters || []).flatMap((ch) => ch.knowledgePoints || []);
    const sel = $('choiceKpSelect');
    if (kps.length && !sel.options.length) {
      sel.innerHTML = kps.map((k) => `<option value="${esc(k.id)}">${esc(k.title)}</option>`).join('');
      if (appState.activeKpId) sel.value = appState.activeKpId;
    }
    const kpId = sel.value || appState.activeKpId || kps[0]?.id || '';
    if (!kpId || !Api.getState().serverUrl) {
      $('choiceStage').innerHTML = `<p class="muted-empty">${appState.lang === 'en' ? 'Connect server to load quiz questions.' : '连接服务器后即可加载随堂选择题'}</p>`;
      return;
    }
    const res = await Api.request(`/api/coding/quiz?kpId=${encodeURIComponent(kpId)}`);
    appState.choiceQuestions = Array.isArray(res.data?.quiz) ? res.data.quiz : [];
    appState.choiceIndex = 0;
    appState.choiceAnswered = false;
    appState.choiceSelected = -1;
    renderChoiceStage();
  }

  function renderChoiceStage() {
    const qs = appState.choiceQuestions;
    const stage = $('choiceStage');
    if (!qs.length) {
      $('choiceCounter').textContent = '0 / 0';
      $('choiceProgressBar').style.width = '0%';
      stage.innerHTML = `<p class="muted-empty">${appState.lang === 'en' ? 'No questions for this topic yet.' : '当前知识点暂无选择题'}</p>`;
      return;
    }
    const q = qs[appState.choiceIndex] || qs[0];
    $('choiceCounter').textContent = `${appState.choiceIndex + 1} / ${qs.length}`;
    $('choiceProgressBar').style.width = `${Math.round(((appState.choiceIndex + 1) / qs.length) * 100)}%`;

    const keys = ['A', 'B', 'C', 'D'];
    const optsHtml = (q.options || []).map((opt, idx) => {
      let cls = 'option-row';
      if (appState.choiceAnswered) {
        if (idx === q.answer) cls += ' correct';
        else if (idx === appState.choiceSelected) cls += ' wrong';
      }
      return `<button class="${cls}" type="button" data-opt-idx="${idx}" ${appState.choiceAnswered ? 'disabled' : ''}>
        <span class="opt-key">${keys[idx] || idx + 1}</span>
        <span>${esc(opt)}</span>
      </button>`;
    }).join('');

    const explainHtml = appState.choiceAnswered
      ? `<div class="explain-card"><strong>${appState.choiceSelected === q.answer ? (appState.lang === 'en' ? 'Correct' : '回答正确') : (appState.lang === 'en' ? 'Incorrect' : '再想一想')}</strong><p>${esc(q.explanation || '')}</p></div>
         <button class="btn-solid" id="choiceNextBtn" type="button">${appState.choiceIndex + 1 < qs.length ? (appState.lang === 'en' ? 'Next Question' : '下一题') : (appState.lang === 'en' ? 'Restart Quiz' : '重新练习')}</button>`
      : '';

    stage.innerHTML = `<div class="quiz-question">${esc(q.question || q.q)}</div><div class="option-list">${optsHtml}</div>${explainHtml}`;

    stage.querySelectorAll('[data-opt-idx]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (appState.choiceAnswered) return;
        const idx = Number(btn.dataset.optIdx);
        appState.choiceSelected = idx;
        appState.choiceAnswered = true;
        renderChoiceStage();
        if (appState.auth?.authenticated) {
          await Api.request('/api/coding/record', {
            method: 'POST',
            body: {
              sessionId: appState.sessionId,
              kind: 'choice',
              kpId: $('choiceKpSelect').value || appState.activeKpId,
              question: q.question || q.q,
              options: q.options,
              userAnswer: q.options[idx],
              correctAnswer: q.options[q.answer],
              correct: idx === q.answer,
              explanation: q.explanation || '',
            },
          }).catch(() => {});
        }
      });
    });

    $('choiceNextBtn')?.addEventListener('click', () => {
      appState.choiceIndex = (appState.choiceIndex + 1) % qs.length;
      appState.choiceAnswered = false;
      appState.choiceSelected = -1;
      renderChoiceStage();
    });
  }

  async function loadLabOverview() {
    if (!Api.getState().serverUrl) return;
    const labSid = `${appState.uid}@python-intro`;
    const res = await Api.request(`/api/learning-lab?sessionId=${encodeURIComponent(labSid)}&lang=${appState.lang}`);
    if (res.ok && res.data) {
      appState.labOverview = res.data;
      if (res.data.currentTask?.familyId) appState.labFamily = res.data.currentTask.familyId;
      renderLab();
    }
  }

  function renderLab() {
    document.querySelectorAll('#labFamilyPills .pill').forEach((p) => {
      p.classList.toggle('active', p.dataset.family === appState.labFamily);
    });
    const task = appState.labOverview?.currentTask;
    if (!task) {
      $('labProblemTitle').textContent = appState.lang === 'en' ? 'Python Diagnostic Practice' : 'Python 错因诊断练习';
      $('labTaskBadge').textContent = appState.lang === 'en' ? 'Ready' : '点击换新题开始';
      $('labProblemDesc').textContent = appState.lang === 'en' ? 'Tap New Problem to generate a diagnostic Python challenge.' : '点击下方「换新题」生成一道可真实运行并定位错因的 Python 练习。';
      $('labExamples').hidden = true;
      $('labHintsCard').hidden = true;
      return;
    }

    $('labProblemTitle').textContent = task.title || 'Python 诊断题';
    $('labTaskBadge').textContent = task.status === 'independent' ? '首次独立通过' : (task.purpose === 'transfer' ? '独立验证题' : '初练');
    $('labProblemDesc').textContent = task.prompt || task.description || '';

    const ex = task.examples || [];
    if (ex.length) {
      $('labExamples').hidden = false;
      $('labExamples').textContent = ex.map((item) => `输入: ${JSON.stringify(item.input)} -> 期望: ${JSON.stringify(item.expected)}`).join('\n');
    } else {
      $('labExamples').hidden = true;
    }

    if (!$('labCodeEditor').value.trim() && task.starterCode) {
      $('labCodeEditor').value = task.starterCode;
    }

    const hints = task.hints || [];
    $('labHintsCard').hidden = hints.length === 0;
    $('labHintsList').innerHTML = hints.map((h) => `<li>${esc(h)}</li>`).join('');

    const r = task.lastResult;
    if (r) {
      const ce = r.counterexample;
      $('labResultContent').innerHTML = `
        <div class="problem-head">
          <strong>${r.passed === r.total ? (appState.lang === 'en' ? 'All checks passed!' : '全部检查通过') : (appState.lang === 'en' ? 'Check results' : '检查未全部通过')}</strong>
          <span class="tag-pill ${r.passed === r.total ? 'ok' : 'warn'}">${r.passed || 0} / ${r.total || 0}</span>
        </div>
        ${r.diagnosis ? `<p class="problem-desc">${esc(r.diagnosis)}</p>` : ''}
        ${ce ? `<div class="counterexample-box">
          <span>输入: <code>${esc(JSON.stringify(ce.input))}</code></span>
          <span>期望: <code>${esc(JSON.stringify(ce.expected))}</code></span>
          <span>实际: <code>${esc(JSON.stringify(ce.actual))}</code></span>
        </div>` : ''}
        ${r.stderr ? `<pre class="example-strip">${esc(r.stderr)}</pre>` : ''}`;
    }
  }

  async function runLabAction(action) {
    if (appState.labBusy) return;
    if (!appState.auth?.authenticated) {
      showToast(appState.lang === 'en' ? 'Sign in to run Python diagnostics' : '请先登录后运行 Python 诊断练习');
      openAuthScreen('login');
      return;
    }
    const labSid = `${appState.uid}@python-intro`;
    const task = appState.labOverview?.currentTask;
    const body = {
      sessionId: labSid,
      requestId: 'mob-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
    };
    if (action === 'start' || action === 'reset') body.familyId = appState.labFamily;
    else if (task) body.taskId = task.taskId || task.id;
    if (action === 'submit') body.code = $('labCodeEditor').value;

    appState.labBusy = true;
    $('labSubmitBtn').disabled = true;
    try {
      const res = await Api.request(`/api/learning-lab/${action}?lang=${appState.lang}`, { method: 'POST', body, timeoutMs: 30000 });
      if (res.ok && res.data) {
        appState.labOverview = res.data;
        if (action === 'start' || action === 'reset' || action === 'next') {
          $('labCodeEditor').value = res.data.currentTask?.starterCode || '';
        }
        renderLab();
        if (action === 'submit') {
          document.querySelector('[data-lab-tab="result"]')?.click();
        }
      } else {
        showToast(res.data?.error || res.error || '操作失败');
      }
    } finally {
      appState.labBusy = false;
      $('labSubmitBtn').disabled = false;
    }
  }

  async function loadMistakes() {
    if (!appState.auth?.authenticated || !Api.getState().serverUrl) {
      $('mistakesList').innerHTML = `<p class="muted-empty">${appState.lang === 'en' ? 'Sign in to view recorded mistakes.' : '登录后查看你在测验中记录的错题'}</p>`;
      return;
    }
    const res = await Api.request(`/api/mistakes?sessionId=${encodeURIComponent(appState.sessionId)}`);
    appState.mistakes = Array.isArray(res.data?.mistakes) ? res.data.mistakes : [];
    if (!appState.mistakes.length) {
      $('mistakesList').innerHTML = `<p class="muted-empty">${appState.lang === 'en' ? 'No mistakes recorded yet.' : '当前课程暂无错题记录'}</p>`;
      return;
    }
    $('mistakesList').innerHTML = appState.mistakes.map((m) => `
      <div class="course-card">
        <div class="course-card-top">
          <span class="course-card-title">${esc(m.question)}</span>
          <button class="text-action-btn" type="button" data-del-mistake="${esc(m.id)}">移除</button>
        </div>
        <p class="hero-sub">你的答案：${esc(m.userAnswer || '')}</p>
        ${m.explanation ? `<p class="quick-sub">${esc(m.explanation)}</p>` : ''}
      </div>`).join('');
    $('mistakesList').querySelectorAll('[data-del-mistake]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await Api.request('/api/mistakes/delete', { method: 'POST', body: { sessionId: appState.sessionId, ids: [btn.dataset.delMistake] } });
        loadMistakes();
      });
    });
  }

  /* ---------------- Tab 4: Knowledge Graph, Notes & Report ---------------- */
  async function loadGraph() {
    if (!Api.getState().serverUrl || !appState.auth?.authenticated) {
      const kps = (appState.courseData?.chapters || []).flatMap((ch) =>
        (ch.knowledgePoints || []).map((k) => ({ id: `${appState.courseId}:${k.id}`, label: k.title, courseTitle: appState.courseData.title, phase: 'not_started' }))
      );
      appState.graphData = { nodes: kps, links: [], notes: {} };
      renderGraph();
      return;
    }
    const res = await Api.request(`/api/knowledge-graph?sessionId=${encodeURIComponent(appState.sessionId)}&lang=${appState.lang}`);
    if (res.ok && res.data) {
      appState.graphData = res.data;
      renderGraph();
    }
  }

  function renderGraph() {
    const nodes = (appState.graphData?.nodes || []).filter((n) => n.kind !== 'course');
    const notes = appState.graphData?.notes || {};
    const mastered = nodes.filter((n) => n.phase === 'mastered').length;
    const learning = nodes.filter((n) => ['preview', 'learning', 'reviewing'].includes(n.phase)).length;
    $('graphCountAll').textContent = String(nodes.length);
    $('graphCountMastered').textContent = String(mastered);
    $('graphCountLearning').textContent = String(learning);

    const q = appState.graphSearch.trim().toLowerCase();
    const filtered = nodes.filter((n) => {
      if (appState.graphFilter === 'mastered' && n.phase !== 'mastered') return false;
      if (appState.graphFilter === 'learning' && !['preview', 'learning', 'reviewing'].includes(n.phase)) return false;
      const noteText = (notes[n.id]?.text || '').toLowerCase();
      if (q && !String(n.label || n.title || '').toLowerCase().includes(q) && !noteText.includes(q)) return false;
      return true;
    });

    const el = $('graphNodeList');
    if (!filtered.length) {
      el.innerHTML = `<p class="muted-empty">${appState.lang === 'en' ? 'No matching concepts.' : '暂无匹配的知识点'}</p>`;
      return;
    }
    el.innerHTML = filtered.map((n) => {
      const dotCls = n.phase === 'mastered' ? 'mastered' : (['preview', 'learning', 'reviewing'].includes(n.phase) ? 'learning' : '');
      const hasNote = Boolean(notes[n.id]?.text);
      return `<button class="concept-row" type="button" data-node-id="${esc(n.id)}">
        <div class="concept-row-left">
          <span class="concept-dot ${dotCls}"></span>
          <div class="concept-copy">
            <strong>${esc(n.label || n.title)}</strong>
            <small>${esc(n.courseTitle || appState.courseId)}${hasNote ? ' · 已写笔记' : ''}</small>
          </div>
        </div>
        <svg class="row-chevron" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>
      </button>`;
    }).join('');
    el.querySelectorAll('[data-node-id]').forEach((btn) => {
      btn.addEventListener('click', () => openConceptDetail(btn.dataset.nodeId));
    });
  }

  function openConceptDetail(nodeId) {
    const node = (appState.graphData?.nodes || []).find((n) => n.id === nodeId);
    if (!node) return;
    appState.activeNode = node;
    const noteText = appState.graphData?.notes?.[nodeId]?.text || '';
    const relatedLinks = (appState.graphData?.links || []).filter((l) => l.source === nodeId || l.target === nodeId);
    $('conceptSheetTitle').textContent = node.label || node.title;
    $('conceptSheetBody').innerHTML = `
      <div class="problem-card">
        <div class="problem-head">
          <strong>${esc(node.courseTitle || '')}</strong>
          <span class="tag-pill ${node.phase === 'mastered' ? 'ok' : ''}">${esc(node.phase || 'not_started')}</span>
        </div>
        <p class="problem-desc">${esc(node.summary || '在 AI 对话或练习中继续深入掌握此知识点。')}</p>
      </div>
      <div class="sheet-form">
        <label class="field-label" for="conceptNoteInput">${appState.lang === 'en' ? 'Personal Note' : '我的学习笔记'}</label>
        <textarea class="code-editor" id="conceptNoteInput" style="min-height:110px;border:1px solid var(--border);border-radius:12px;">${esc(noteText)}</textarea>
        <button class="cta-primary" id="conceptNoteSaveBtn" type="button">${appState.lang === 'en' ? 'Save Note' : '保存笔记并同步'}</button>
      </div>
      ${relatedLinks.length ? `<div class="divider-line"></div><h4 class="sub-heading">跨课程关联</h4><div class="card-list">${relatedLinks.map((l) => `<div class="explain-card">${esc(l.note || `${l.source} -> ${l.target}`)}</div>`).join('')}</div>` : ''}`;

    $('conceptNoteSaveBtn').addEventListener('click', async () => {
      const text = $('conceptNoteInput').value;
      if (appState.auth?.authenticated && navigator.onLine !== false) {
        const res = await Api.request('/api/knowledge-graph/notes', {
          method: 'PUT',
          body: { sessionId: appState.sessionId, nodeId, text },
        });
        if (res.ok) {
          appState.graphData.notes[nodeId] = { text };
          showToast(appState.lang === 'en' ? 'Note saved' : '笔记已保存并同步');
          renderGraph();
          closeSheet('conceptSheet');
          return;
        }
      }
      await Sync.enqueue('knowledge_note', nodeId, { nodeId, courseId: nodeId.split(':')[0] || '', text, updatedAt: Date.now() });
      appState.graphData.notes[nodeId] = { text };
      showToast(appState.lang === 'en' ? 'Saved offline' : '已离线保存，联网后自动同步');
      renderGraph();
      closeSheet('conceptSheet');
    });
    openSheet('conceptSheet');
  }

  async function openReportSheet() {
    openSheet('reportSheet');
    const body = $('reportSheetBody');
    const d = appState.homeData;
    const courses = d?.courses || [];
    const labSum = appState.labOverview?.summary || {};
    body.innerHTML = `
      <div class="stats-strip">
        <div class="stat-cell"><strong>${d?.summary?.activeCourses ?? courses.length}</strong><span>在学课程</span></div>
        <div class="stat-cell"><strong>${d?.summary?.studiedTopics ?? 0}</strong><span>已学知识点</span></div>
        <div class="stat-cell"><strong>${d?.summary?.masteredTopics ?? 0}</strong><span>已验证掌握</span></div>
      </div>
      <h4 class="sub-heading">课程进度明细</h4>
      <div class="card-list">
        ${courses.map((c) => {
          const pct = c.totalTopics ? Math.round((c.masteredTopics || 0) / c.totalTopics * 100) : 0;
          return `<div class="course-card">
            <div class="course-card-top"><span class="course-card-title">${esc(c.title)}</span><span class="tag-pill">${pct}%</span></div>
            <div class="progress-track thin"><div class="progress-fill" style="width:${pct}%"></div></div>
            <div class="course-card-meta"><span>已学 ${c.studiedTopics || 0}/${c.totalTopics || 0}</span><span>待复习 ${c.dueCount || 0}</span></div>
          </div>`;
        }).join('')}
      </div>
      <h4 class="sub-heading">Python 独立作答证据</h4>
      <div class="stats-strip">
        <div class="stat-cell"><strong>${labSum.corrected || 0}</strong><span>完成订正</span></div>
        <div class="stat-cell"><strong>${labSum.independent || 0}</strong><span>首次独立通过</span></div>
        <div class="stat-cell"><strong>${labSum.submissions || 0}</strong><span>代码提交</span></div>
      </div>`;
  }

  /* ---------------- Tab 5: Account, Sync & Security ---------------- */
  function renderAccount() {
    renderHeaderIdentity();
    const sync = Sync.getState();
    $('syncTimeValue').textContent = sync.lastSyncedAt ? new Date(sync.lastSyncedAt).toLocaleTimeString() : (appState.lang === 'en' ? 'Never' : '未同步');
    $('syncConflictValue').textContent = `${(sync.conflicts || []).length} ${appState.lang === 'en' ? 'open' : '项'}`;
  }

  function openConflictsSheet() {
    const conflicts = Sync.getState().conflicts || [];
    const body = $('conflictListBody');
    if (!conflicts.length) {
      body.innerHTML = `<p class="muted-empty">${appState.lang === 'en' ? 'No open sync conflicts.' : '当前没有未解决的同步冲突'}</p>`;
    } else {
      body.innerHTML = conflicts.map((c) => `
        <div class="course-card">
          <div class="course-card-top"><strong>${esc(c.entityType)} · ${esc(c.entityKey)}</strong></div>
          <div class="hero-footer">
            <button class="btn-ghost-sm" type="button" data-res-c="${esc(c.id)}" data-strat="keep_server">保留云端</button>
            <button class="btn-ghost-sm" type="button" data-res-c="${esc(c.id)}" data-strat="keep_client">保留本机</button>
            <button class="btn-solid-sm" type="button" data-res-c="${esc(c.id)}" data-strat="smart_merge">智能合并</button>
          </div>
        </div>`).join('');
      body.querySelectorAll('[data-res-c]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const r = await Sync.resolveConflict(btn.dataset.resC, btn.dataset.strat);
          if (r.ok) { showToast('冲突已解决'); openConflictsSheet(); renderAccount(); }
          else showToast(r.error);
        });
      });
    }
    openSheet('conflictSheet');
  }

  async function openSecuritySheet() {
    if (!appState.auth?.authenticated) { openAuthScreen('login'); return; }
    openSheet('securitySheet');
    const res = await Api.request('/api/account/security');
    if (res.ok && res.data) {
      const sessions = res.data.sessions || [];
      $('secSessionsList').innerHTML = sessions.length
        ? sessions.map((s) => `<div class="course-card">
            <div class="course-card-top"><strong>${esc(s.deviceName || 'Device')}</strong>${s.current ? '<span class="tag-pill ok">当前设备</span>' : `<button class="text-action-btn" type="button" data-revoke-sid="${esc(s.sid)}">下线</button>`}</div>
            <small class="quick-sub">${esc(s.lastSeenAt ? new Date(s.lastSeenAt).toLocaleString() : '')}</small>
          </div>`).join('')
        : '<p class="muted-empty">暂无设备记录</p>';
      $('secSessionsList').querySelectorAll('[data-revoke-sid]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await Api.request('/api/account/sessions/revoke', { method: 'POST', body: { sid: btn.dataset.revokeSid } });
          showToast('设备已下线');
          openSecuritySheet();
        });
      });
      const logs = res.data.auditLogs || [];
      $('secAuditList').innerHTML = logs.slice(0, 8).map((l) => `<div class="explain-card"><strong>${esc(l.action || '')}</strong> · ${esc(l.at ? new Date(l.at).toLocaleString() : '')}</div>`).join('') || '<p class="muted-empty">暂无安全日志</p>';
    }
  }

  /* ---------------- Event Wiring ---------------- */
  function bindEvents() {
    document.querySelectorAll('.tab-item').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
    document.querySelectorAll('[data-close-sheet]').forEach((btn) => {
      btn.addEventListener('click', () => closeSheet(btn.dataset.closeSheet));
    });
    document.querySelectorAll('.sheet-backdrop').forEach((bg) => {
      bg.addEventListener('click', (e) => { if (e.target === bg) bg.classList.add('hidden'); });
    });

    // Eye toggles
    document.querySelectorAll('[data-eye]').forEach((btn) => {
      btn.innerHTML = EYE_OPEN;
      btn.addEventListener('click', () => {
        const inp = $(btn.dataset.eye);
        const show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        btn.innerHTML = show ? EYE_CLOSED : EYE_OPEN;
      });
    });

    // Password strength meter
    $('authRegPass').addEventListener('input', () => {
      const v = $('authRegPass').value;
      $('authRegPwMeter').classList.toggle('hidden', !v);
      const res = evalPassword(v);
      $('authRegPwMeter').dataset.level = String(res.level);
      $('authRegPwHint').textContent = res.text;
    });

    bindOtpGrid();

    // Auth navigation
    $('authToRegisterBtn').addEventListener('click', () => setAuthView('register'));
    $('authBackLoginFromRegBtn').addEventListener('click', () => setAuthView('login'));
    $('authToResetBtn').addEventListener('click', () => setAuthView('reset'));
    $('authBackBtn').addEventListener('click', () => {
      setAuthView(appState.authScreen.view === 'otp' ? 'register' : 'login');
    });
    $('authGuestBtn').addEventListener('click', () => {
      appState.guestMode = true;
      closeAuthScreen();
      loadHome();
    });
    $('authServerPill').addEventListener('click', () => openSheet('serverSheet'));
    $('authLangPill').addEventListener('click', async () => {
      appState.lang = appState.lang === 'en' ? 'zh' : 'en';
      await Api.setLang(appState.lang);
      applyLocalization();
      setAuthView(appState.authScreen.view);
    });

    $('authLoginForm').addEventListener('submit', handleLoginSubmit);
    $('authRegisterForm').addEventListener('submit', handleRegisterSubmit);
    $('authOtpForm').addEventListener('submit', handleOtpVerifySubmit);
    $('authResetForm').addEventListener('submit', handleResetSubmit);

    $('authResendOtpBtn').addEventListener('click', async () => {
      const email = appState.authScreen.pendingReg?.email;
      if (!email) return;
      const res = await Api.request('/api/auth/send-code', { method: 'POST', body: { email, purpose: 'register' } });
      if (res.ok && res.data?.ok) {
        startOtpTimer(res.data.cooldownSec || 60, $('authResendOtpBtn'), $('authOtpCountdown'), (tRef) => { appState.authScreen.otpTimer = tRef; }, () => appState.authScreen.otpTimer);
        showAuthAlert(appState.lang === 'en' ? 'Code resent.' : '验证码已重新发送', true);
      } else {
        showAuthAlert(res.data?.error || res.error || '发送失败');
      }
    });

    $('authSendResetCodeBtn').addEventListener('click', async () => {
      const email = $('authResetEmail').value.trim();
      if (!email || !email.includes('@')) { showAuthAlert('请输入有效的注册邮箱'); return; }
      const res = await Api.request('/api/auth/send-code', { method: 'POST', body: { email, purpose: 'reset_password' } });
      if (res.ok && res.data?.ok) {
        startOtpTimer(res.data.cooldownSec || 60, $('authSendResetCodeBtn'), null, (tRef) => { appState.authScreen.resetTimer = tRef; }, () => appState.authScreen.resetTimer);
        showAuthAlert('如果该邮箱已注册，验证码已发送', true);
      } else {
        showAuthAlert(res.data?.error || res.error || '发送失败');
      }
    });

    // Server config
    $('serverSaveBtn').addEventListener('click', async () => {
      const raw = $('serverUrlInput').value;
      const box = $('serverProbeStatus');
      box.className = 'probe-status';
      box.textContent = appState.lang === 'en' ? 'Checking server...' : '正在检测服务器连通性...';
      const probe = await Api.probeServer(raw);
      if (!probe.ok) {
        box.className = 'probe-status err';
        box.textContent = probe.error;
        return;
      }
      await Api.setServerUrl(probe.origin);
      box.className = 'probe-status ok';
      box.textContent = (appState.lang === 'en' ? 'Connected: ' : '已连接：') + probe.origin;
      setTimeout(async () => {
        closeSheet('serverSheet');
        await bootstrapSession();
      }, 450);
    });

    // Home actions
    $('guestSignInBtn').addEventListener('click', () => openAuthScreen('login'));
    $('homeReportBtn').addEventListener('click', openReportSheet);
    $('homeReportLinkBtn').addEventListener('click', openReportSheet);
    $('homeSyncChip').addEventListener('click', () => appState.auth?.authenticated ? Sync.syncNow() : openAuthScreen('login'));
    $('homeContinueBtn').addEventListener('click', () => openCourseInChat(appState.courseId));
    $('homeOpenCourseDrawerBtn').addEventListener('click', openCourseDrawer);
    $('quickDiagnosticBtn').addEventListener('click', () => { switchTab('practice'); setPracticeMode('coding'); });
    $('quickUploadBtn').addEventListener('click', () => openSheet('uploadSheet'));
    $('homeOpenGraphBtn').addEventListener('click', () => switchTab('graph'));
    $('homeCourseSearch').addEventListener('input', (e) => { appState.courseSearch = e.target.value; renderHome(); });
    $('homeCourseFilters').querySelectorAll('.pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        appState.courseFilter = btn.dataset.filter;
        $('homeCourseFilters').querySelectorAll('.pill').forEach((p) => p.classList.toggle('active', p === btn));
        renderHome();
      });
    });

    // Profile edit
    $('homeProfileBtn').addEventListener('click', () => {
      $('profileNickInput').value = appState.homeData?.profile?.nickname || '';
      $('profileBioInput').value = appState.homeData?.profile?.bio || '';
      openSheet('profileSheet');
    });
    $('editProfileBtn').addEventListener('click', () => $('homeProfileBtn').click());
    $('profileSaveBtn').addEventListener('click', async () => {
      if (!appState.auth?.authenticated) { openAuthScreen('login'); return; }
      const res = await Api.request('/api/profile', {
        method: 'POST',
        body: { uid: appState.uid, nickname: $('profileNickInput').value.trim(), bio: $('profileBioInput').value.trim() },
      });
      if (res.ok) {
        closeSheet('profileSheet');
        await loadHome();
        showToast(appState.lang === 'en' ? 'Profile updated' : '资料已保存');
      } else showToast(res.data?.error || '保存失败');
    });

    // Material upload
    $('uploadSubmitBtn').addEventListener('click', async () => {
      const file = $('uploadFileInput').files?.[0];
      if (!file) { showToast('请选择要上传的文件'); return; }
      if (!appState.auth?.authenticated) { openAuthScreen('login'); return; }
      const title = $('uploadCourseTitle').value.trim();
      const q = `?filename=${encodeURIComponent(file.name)}${title ? `&title=${encodeURIComponent(title)}` : ''}`;
      $('uploadSubmitBtn').disabled = true;
      try {
        const res = await Api.uploadRaw(`/api/kb/upload${q}`, file, { filename: file.name });
        if (res.ok && res.data?.ok) {
          closeSheet('uploadSheet');
          showToast('课程生成成功');
          await loadHome();
        } else {
          showToast(res.data?.error || res.error || '上传失败');
        }
      } finally {
        $('uploadSubmitBtn').disabled = false;
      }
    });

    // Chat actions
    $('chatDrawerBtn').addEventListener('click', openCourseDrawer);
    $('chatCourseBtn').addEventListener('click', openCourseDrawer);
    $('chatChapterQuickBtn').addEventListener('click', openCourseDrawer);
    $('chatMistakesBtn').addEventListener('click', () => { switchTab('practice'); setPracticeMode('mistakes'); });
    $('chatNewBtn').addEventListener('click', async () => {
      if (!appState.auth?.authenticated) { appState.chatMessages = []; renderChatMessages(); return; }
      const res = await Api.request('/api/conversations', { method: 'POST', body: { sessionId: appState.sessionId } });
      if (res.ok && res.data?.sessionId) appState.sessionId = res.data.sessionId;
      appState.chatMessages = [];
      renderChatMessages();
    });
    $('chatWebModeBtn').addEventListener('click', async () => {
      const order = ['auto', 'on', 'off'];
      appState.webMode = order[(order.indexOf(appState.webMode) + 1) % order.length];
      updateWebModeLabel();
      if (appState.auth?.authenticated) {
        await Api.request('/api/webmode', { method: 'POST', body: { sessionId: appState.sessionId, webMode: appState.webMode } }).catch(() => {});
      }
    });
    $('chatStarterPrompts').querySelectorAll('.prompt-chip').forEach((btn) => {
      btn.addEventListener('click', () => sendChatMessage(btn.dataset.prompt));
    });
    $('chatSendBtn').addEventListener('click', () => sendChatMessage());
    $('chatInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChatMessage(); }
    });
    $('chatInput').addEventListener('input', () => {
      const el = $('chatInput');
      el.style.height = 'auto';
      el.style.height = Math.min(el.scrollHeight, 112) + 'px';
    });

    // Practice actions
    document.querySelectorAll('#practiceModeBar .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => setPracticeMode(btn.dataset.practiceMode));
    });
    $('choiceKpSelect').addEventListener('change', () => loadChoiceQuiz());
    $('labFamilyPills').querySelectorAll('.pill').forEach((btn) => {
      btn.addEventListener('click', () => { appState.labFamily = btn.dataset.family; renderLab(); });
    });
    document.querySelectorAll('#labSubtabs .subtab').forEach((btn) => {
      btn.addEventListener('click', () => {
        appState.labTab = btn.dataset.labTab;
        document.querySelectorAll('#labSubtabs .subtab').forEach((b) => b.classList.toggle('active', b === btn));
        $('labCodePane').hidden = appState.labTab !== 'code';
        $('labResultPane').hidden = appState.labTab !== 'result';
      });
    });
    $('codeQuickKeys').querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ed = $('labCodeEditor');
        const ins = btn.dataset.insert || '';
        const start = ed.selectionStart ?? ed.value.length;
        ed.value = ed.value.slice(0, start) + ins + ed.value.slice(ed.selectionEnd ?? start);
        ed.focus();
        ed.selectionStart = ed.selectionEnd = start + ins.length;
      });
    });
    $('labHintBtn').addEventListener('click', () => runLabAction('hint'));
    $('labNextBtn').addEventListener('click', () => runLabAction(appState.labOverview?.currentTask ? 'next' : 'start'));
    $('labSubmitBtn').addEventListener('click', () => runLabAction('submit'));
    $('mistakesRefreshBtn').addEventListener('click', loadMistakes);

    // Graph actions
    $('graphReportBtn').addEventListener('click', openReportSheet);
    $('graphSearchInput').addEventListener('input', (e) => { appState.graphSearch = e.target.value; renderGraph(); });
    $('graphSummaryGrid').querySelectorAll('.mastery-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        appState.graphFilter = btn.dataset.gfilter;
        $('graphSummaryGrid').querySelectorAll('.mastery-chip').forEach((c) => c.classList.toggle('active', c === btn));
        renderGraph();
      });
    });

    // Account & Security actions
    $('accountAuthBtn').addEventListener('click', () => openAuthScreen('login'));
    $('rowSyncNow').addEventListener('click', async () => {
      const r = await Sync.syncNow();
      showToast(r.ok ? '同步完成' : (r.error || '同步失败'));
      renderAccount();
    });
    $('rowConflicts').addEventListener('click', openConflictsSheet);
    $('rowReport').addEventListener('click', openReportSheet);
    $('rowExportBackup').addEventListener('click', async () => {
      if (!appState.auth?.authenticated) { openAuthScreen('login'); return; }
      const bundle = await Sync.exportBackup();
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `edupilot-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('已导出 JSON 备份');
    });
    $('rowImportBackup').addEventListener('click', () => $('backupFileInput').click());
    $('backupFileInput').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const bundle = JSON.parse(await file.text());
        await Sync.importBackup(bundle, 'merge');
        showToast('备份已恢复并同步');
        await loadHome();
      } catch (err) {
        showToast(err?.message || '备份文件无效');
      } finally {
        e.target.value = '';
      }
    });
    $('rowSecurity').addEventListener('click', openSecuritySheet);
    $('secChangePassBtn').addEventListener('click', async () => {
      const res = await Api.request('/api/account/password', {
        method: 'POST',
        body: { currentPassword: $('secCurrentPass').value, newPassword: $('secNewPass').value },
      });
      if (res.ok && res.data?.ok) {
        if (res.data.sessionToken) await Api.setSessionToken(res.data.sessionToken);
        $('secCurrentPass').value = '';
        $('secNewPass').value = '';
        showToast('密码已更新');
      } else showToast(res.data?.error || '修改密码失败');
    });
    $('rowServer').addEventListener('click', () => {
      $('serverUrlInput').value = Api.getState().serverUrl || '';
      openSheet('serverSheet');
    });
    $('rowLanguage').addEventListener('click', async () => {
      appState.lang = appState.lang === 'en' ? 'zh' : 'en';
      await Api.setLang(appState.lang);
      applyLocalization();
      await Promise.all([loadHome(), loadCourseData()]);
    });
    $('rowLogout').addEventListener('click', async () => {
      await Api.request('/api/auth/logout', { method: 'POST', body: {} }).catch(() => {});
      await Api.setSessionToken('');
      appState.guestMode = false;
      await Sync.configure(null);
      renderHeaderIdentity();
      openAuthScreen('login');
    });

    window.addEventListener('edupilot-mobile-sync-changed', renderAccount);
    window.addEventListener('edupilot-mobile-auth-expired', () => {
      showToast('登录状态已过期，请重新登录');
      openAuthScreen('login');
    });

    const capApp = window.Capacitor?.Plugins?.App;
    if (capApp?.addListener) {
      capApp.addListener('backButton', () => {
        const anySheet = [...document.querySelectorAll('.sheet-backdrop')].some((el) => !el.classList.contains('hidden'));
        if (anySheet) { closeAllSheets(); return; }
        if (!$('authSheet').classList.contains('hidden') && appState.guestMode) { closeAuthScreen(); return; }
        if (appState.activeTab !== 'home') { switchTab('home'); return; }
        capApp.exitApp?.();
      });
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindEvents();
    bootstrapSession();
  });
})();
