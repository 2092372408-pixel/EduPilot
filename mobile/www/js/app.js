/* Orikite Mobile App Controller (Mobbin-backed ground-up redesign matching desktop Orikite) */
(function () {
  'use strict';

  const Api = window.EduMobileApi;
  const Sync = window.EduMobileSync;
  const $ = (id) => document.getElementById(id);
  let socialController = null;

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
    choiceCorrectCount: 0,
    choiceFinished: false,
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
      todayHeading: '今日学习', todayFocus: '今日焦点', nextStep: '继续学习', continueLearning: '继续学习', chapters: '大纲',
      planHeading: '添加学习规划', planClose: '关闭', planTitle: '学习内容',
      planDate: '日期', planTime: '开始时间', planDuration: '时长', planType: '类型',
      planLearn: '新知学习', planPractice: '编程实战', planReview: '复习巩固', planSave: '保存到日程',
      streakPrefix: '连续学习', daysUnit: '天', addPlan: '+ 添加规划', checkIn: '今日打卡',
      quickPractice: 'Python 诊断编程', quickPracticeSub: '运行代码 · 定位错因',
      quickUpload: '导入教材 PDF', quickUploadSub: '从资料生成新课程',
      myCourses: '我的课程', viewReport: '学习报告', filterAll: '全部',
      filterLearning: '学习中', filterCompleted: '已完成', skillDomains: '技能领域',
      dailyGoalTitle: '每日学习目标', graphMapLabel: '建议学习路线',
      openGraph: '知识图谱', mistakes: '错题本', practiceTitle: '练习',
      modeChoice: '选择题', modeCoding: '诊断编程', modeMistakes: '错题本',
      tabCode: '题目与代码', tabResult: '诊断结果', hintBtn: '提示',
      newProblemBtn: '换新题', submitCodeBtn: '提交检查', hintsTitle: '分步提示',
      noLabResultYet: '提交代码后，这里会展示真实运行检查与反例定位。',
      mistakeTitle: '错题记录', refresh: '刷新', graphTitle: '知识图谱',
      mastered: '已掌握', inProgress: '学习中', notStarted: '未开始', accountTitle: '我的',
      editProfile: '编辑资料', signInSwitch: '登录 / 注册',
      streakDaysLabel: '连续天数', totalDaysLabel: '累计学习天', masteredNodesLabel: '已掌握节点',
      profileFootprint: '打卡日历', viewPlannerBtn: '查看日程规划',
      themeStudioTitle: '界面主题配色', themeStudioSub: '选择喜欢的视觉风格，支持跨端同步',
      groupStudyPrefs: '学习偏好与显示', dailyGoalLabel: '每日学习目标', autoTrackLabel: '后台记录学习时长',
      fontSizeLabel: '界面字体大小', clearCacheLabel: '清理本地缓存', aboutLabel: '关于 Orikite',
      graphHint: '沿箭头从上往下学，点知识点查看先学理由。',
      rankExplorer: 'Lv.1 探索者',
      shareCaption: '将坚持天数、今日时长与进度化为精美卡片',
      themeOcean: '静谧海湾',
      themeForest: '森屿青岚',
      themeAmber: '暮光琥珀',
      themeViolet: '星夜紫罗',
      themeNight: '深空暗夜',
      policyPrivacy: '隐私政策',
      policyTerms: '服务条款',
      viewDetails: '查看',
      groupSync: '云同步与数据', syncNow: '立即云同步', syncConflicts: '同步冲突处理', learningReport: '学习报告',
      exportBackup: '导出学习数据 (JSON)', importBackup: '从备份恢复',
      groupSecurity: '账号与安全', securityDevices: '登录设备与安全日志', personalModel: 'API 密钥管理', quickTour: '使用引导',
      groupApp: '应用与连接', serverConfig: '云端服务器', languageLabel: '显示语言',
      logoutBtn: '退出当前账号', tabHome: '学习', tabChat: '对话',
      sharePosterTitle: '生成学习分享海报', tabPractice: '练习', tabGraph: '图谱', tabAccount: '我的',
      coursesAndSessions: '课程与章节', uploadTitle: '导入教材生成课程',
    },
    en: {
      statCourses: 'Courses', statStudied: 'Studied', statMastered: 'Mastered',
      todayHeading: 'Today', todayFocus: "TODAY'S FOCUS", nextStep: 'Continue learning', continueLearning: 'Resume', chapters: 'Outline',
      planHeading: 'Add a study session', planClose: 'Close', planTitle: 'Topic',
      planDate: 'Date', planTime: 'Start time', planDuration: 'Duration', planType: 'Activity',
      planLearn: 'Learn', planPractice: 'Practice', planReview: 'Review', planSave: 'Save to calendar',
      streakPrefix: 'Streak', daysUnit: 'days', addPlan: '+ Plan', checkIn: 'Check In',
      quickPractice: 'Python Diagnostics', quickPracticeSub: 'Run code & find bugs',
      quickUpload: 'Import Material', quickUploadSub: 'Turn a PDF into a course',
      myCourses: 'My Courses', viewReport: 'Report', filterAll: 'All',
      filterLearning: 'In progress', filterCompleted: 'Completed', skillDomains: 'Skill Areas',
      dailyGoalTitle: 'Daily Goal', graphMapLabel: 'Study path',
      openGraph: 'Graph', mistakes: 'Mistakes', practiceTitle: 'Practice',
      modeChoice: 'Quiz', modeCoding: 'Diagnostics', modeMistakes: 'Mistakes',
      tabCode: 'Code', tabResult: 'Result', hintBtn: 'Hint',
      newProblemBtn: 'New Problem', submitCodeBtn: 'Check Code', hintsTitle: 'Hints',
      noLabResultYet: 'Submit your code to inspect checks and failing inputs.',
      mistakeTitle: 'Mistakes', refresh: 'Refresh', graphTitle: 'Concept map',
      mastered: 'Mastered', inProgress: 'Learning', notStarted: 'Not Started', accountTitle: 'Account',
      editProfile: 'Edit Profile', signInSwitch: 'Sign In / Up',
      streakDaysLabel: 'Streak', totalDaysLabel: 'Study Days', masteredNodesLabel: 'Mastered',
      profileFootprint: 'Study calendar', viewPlannerBtn: 'View Planner',
      themeStudioTitle: 'Theme Studio', themeStudioSub: 'Synced across desktop and mobile',
      groupStudyPrefs: 'Study & Display', dailyGoalLabel: 'Daily Study Goal', autoTrackLabel: 'Auto-Track Study Time',
      fontSizeLabel: 'Font Size', clearCacheLabel: 'Clear Local Cache', aboutLabel: 'About Orikite',
      graphHint: 'Follow the arrows. Tap a topic to see why it comes first.',
      rankExplorer: 'Lv.1 Explorer',
      shareCaption: 'Share your streak, study time and progress.',
      themeOcean: 'Ocean',
      themeForest: 'Forest',
      themeAmber: 'Amber',
      themeViolet: 'Violet',
      themeNight: 'Midnight',
      policyPrivacy: 'Privacy',
      policyTerms: 'Terms',
      viewDetails: 'View',
      groupSync: 'Cloud Sync & Data', syncNow: 'Sync Now', syncConflicts: 'Resolve Conflicts', learningReport: 'Learning Report',
      exportBackup: 'Export Data (JSON)', importBackup: 'Restore Backup',
      groupSecurity: 'Account & Security', securityDevices: 'Devices & activity', personalModel: 'Manage API keys', quickTour: 'Quick tour',
      groupApp: 'App & Server', serverConfig: 'Cloud Server', languageLabel: 'Language',
      logoutBtn: 'Sign Out', tabHome: 'Learn', tabChat: 'Tutor',
      sharePosterTitle: 'Share your study progress', tabPractice: 'Practice', tabGraph: 'Graph', tabAccount: 'Account',
      coursesAndSessions: 'Courses & Outline', uploadTitle: 'Import Material',
    },
  };

  const currentSkill = OrikiteLibrary.bind({ mobile: true, user: () => appState.uid, session: () => appState.sessionId, english: () => appState.lang === 'en' });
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
    const en = appState.lang === 'en';
    $('lessonLibrary').querySelector('strong').textContent = en ? 'My courses' : '我的课件';
    $('lessonLibrary').querySelector('small').textContent = en ? 'Pick up a course you created on your computer' : '查看电脑上创建的课程，接着上次的进度学';
    $('graphLessons').textContent = en ? 'Outline' : '课件结构';
    $('chatChapterQuickBtn').ariaLabel = en ? 'Chapters' : '大纲';
    $('chatDismiss').setAttribute('aria-label', en ? 'Hide keyboard' : '收起键盘');
    $('chatSendBtn').setAttribute('aria-label', en ? 'Send' : '发送');
    document.documentElement.lang = appState.lang === 'en' ? 'en' : 'zh-CN';
    OrikiteLibrary.shelf(document.querySelector('.discover'));
    document.querySelectorAll('[data-label-en]').forEach(el => {
      el.dataset.labelZh ||= el.getAttribute('aria-label');
      el.setAttribute('aria-label', en ? el.dataset.labelEn : el.dataset.labelZh);
    });
    if (!$('chatCourseLabel').dataset.ready && en) {
      $('chatCourseLabel').textContent = 'Loading course…';
      $('chatKpLabel').textContent = 'Getting ready…';
      $('chatEmptyTitle').textContent = 'Orikite AI tutor';
      $('chatStarterPrompts').querySelectorAll('button').forEach((btn,i) => {
        btn.textContent = ['Explain with an example', 'Practice this topic', 'Summarize key points'][i];
        btn.dataset.prompt = btn.textContent;
      });
    }
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });
    if (en && !appState.courseData) {
      $('homeNextTitle').textContent = 'Loading course…';
      $('homeNextSub').textContent = 'Finding your next topic…';
    }
    $('plannerTitleInput').placeholder = en ? 'For example, review Python variables' : '例如：动态规划状态转移专题练习';
    for (const option of $('plannerDurationSelect').options) option.textContent = option.value + (en ? ' min' : ' 分钟');
    $('homeCourseSearch').placeholder = appState.lang === 'en' ? 'Search courses' : '搜索课程';
    $('graphSearchInput').placeholder = appState.lang === 'en' ? 'Search concepts or notes' : '搜索知识点或笔记';
    $('chatInput').placeholder = appState.lang === 'en' ? 'Ask your AI tutor...' : '向 AI 导师提问...';
    $('fontSizeValue').textContent = document.body.classList.contains('font-small') ? (en ? 'Small' : '小')
      : document.body.classList.contains('font-large') ? (en ? 'Large' : '大') : (en ? 'Medium' : '标准');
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
    const order = ['home', 'chat', 'practice', 'account'];
    const idx = order.indexOf(tab);
    if (idx < 0) return;
    appState.activeTab = tab;
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.dataset.view === tab));
    document.querySelectorAll('.tab-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.tab === tab);
      b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false');
    });
    document.querySelectorAll('.view').forEach(v => { v.inert = v.dataset.view !== tab; });
    window.placeOrikiteReport?.();
    const glider = $('tabGlider');
    const activeBtn = document.querySelector(`.bottom-tab-bar [data-tab="${tab}"]`);
    if (glider && activeBtn && activeBtn.offsetWidth) {
      glider.style.width = `${activeBtn.offsetWidth}px`;
      glider.style.transform = `translateX(${activeBtn.offsetLeft - 5}px)`;
    } else if (glider) {
      glider.style.width = '24%';
      glider.style.transform = `translateX(${idx * 100}%)`;
    }
    if (tab === 'home') { loadHome(); loadGraph().catch(() => {}); }
    if (tab === 'chat') loadChatContext();
    if (tab === 'practice') loadPractice();
    if (tab === 'account') { renderAccount(); loadHome(); }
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
    if (appState.auth.socialOnly) view = 'login';
    clearAuthAlert();
    appState.authScreen.view = view;
    const isSub = view !== 'login';
    $('authTopLeft').classList.toggle('hidden', isSub);
    $('authBackBtn').classList.toggle('hidden', !isSub);

    $('authLoginForm').classList.toggle('hidden', view !== 'login' || appState.auth.socialOnly);
    $('authSocialLogin').classList.toggle('hidden', view !== 'login' || !appState.auth.oauthProviders);
    document.querySelectorAll('[data-oauth-provider]').forEach(button => {
      const provider = appState.auth.oauthProviders?.find(p => p.id === button.dataset.oauthProvider);
      button.hidden = !provider?.enabled;
      button.disabled = !!socialController || !provider?.enabled;
      button.textContent = appState.lang === 'en' ? `Continue with ${provider?.label || button.dataset.oauthProvider}` : `使用 ${provider?.label || button.dataset.oauthProvider} 账号继续`;
    });
    $('authSocialInvite').classList.toggle('hidden', !appState.auth.inviteRequired);
    $('authSocialHint').textContent = appState.auth.oauthProviders?.some(p => p.enabled)
      ? (appState.lang === 'en' ? 'First sign-in creates your account. Different providers have separate accounts.' : '首次登录自动创建账号；不同登录平台的账号分别保存。')
      : (appState.lang === 'en' ? 'Account sign-in is being configured. You can explore as a guest.' : '账号登录正在配置中，可先体验课程。');
    $('authRegisterForm').classList.toggle('hidden', view !== 'register');
    $('authOtpForm').classList.toggle('hidden', view !== 'otp');
    $('authResetForm').classList.toggle('hidden', view !== 'reset');

    const en = appState.lang === 'en';
    const titles = {
      login: [en ? 'Sign in to Orikite' : '登录 Orikite', en ? 'Sync progress and the last 10 messages per chat. Notes stay on this device.' : '同步学习进度和每个会话最近 10 条消息。笔记只留在本机。'],
      register: [en ? 'Create account' : '创建学习账号', en ? 'Sync your study plan and progress across devices' : '注册后即可跨设备同步学习计划与练习进度'],
      otp: [en ? 'Verify your email' : '输入 6 位邮箱验证码', en ? 'Enter the code sent to your inbox' : '请查收邮件并输入验证码完成注册'],
      reset: [en ? 'Reset password' : '重置密码', en ? 'Verify your email address to set a new password' : '验证注册邮箱后重新设置登录密码'],
    };
    $('authMainTitle').textContent = titles[view][0];
    $('authMainSub').textContent = titles[view][1];
    if (view === 'login' && appState.auth.emailVerifyRequired && appState.auth.mailConfigured === false) {
      $('authMainSub').textContent = en ? 'Email sign-up is unavailable. Sign in or explore as a guest.' : '邮箱注册暂未开放。已有账号可登录，也可以先体验课程。';
    }
    if (appState.auth.socialOnly) $('authMainSub').textContent = en ? 'Sign in with Google or Microsoft' : '使用 Google 或 Microsoft 账号登录';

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
    const st = Api.getState();
    if (!st.native && appState.auth.socialOnly && appState.guestMode && !$('rowTour').hidden) return EduStart.welcome();
    setAuthView(view);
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
    showAuthAlert(appState.lang === 'en' ? 'Configure your Orikite server first.' : '请先点击右上角「配置服务器」连接后端');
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

  async function handleSocialLogin(provider) {
    if (!(await ensureServerConfigured()) || socialController) return;
    const state = Api.getState();
    const popup = state.native ? null : window.open('about:blank', '_blank');
    if (popup) popup.opener = null;
    socialController = new AbortController();
    setAuthView('login');
    $('authSocialCancel').classList.remove('hidden');
    let failure = '';
    try {
      const result = await window.EduOAuth.login({
        provider, deviceId: state.deviceId, deviceName: state.deviceName,
        inviteCode: $('authSocialInvite').value.trim(), signal: socialController.signal,
        request: async (route, body) => {
          const response = await Api.request(route, { method: 'POST', body });
          return response.data || { ok: false, error: response.error };
        },
        openBrowser: async (url, code) => {
          if (new URL(url).origin !== new URL(state.serverUrl).origin) throw new Error('登录服务地址与当前服务器不一致');
          if (state.native) {
            const browser = window.Capacitor?.Plugins?.Browser;
            if (!browser) throw new Error('请更新 App 以使用第三方登录');
            if (!window.confirm(appState.lang === 'en' ? `Your device code is ${code}. Remember it and enter it after browser sign-in. Open browser?` : `本机确认码：${code}。请记住此码，在浏览器授权后的确认页面输入。现在打开浏览器？`)) throw new DOMException('Cancelled', 'AbortError');
            await browser.open({ url });
          } else {
            if (!popup || popup.closed) throw new Error('请允许弹出窗口后重试');
            popup.location.replace(url);
          }
        },
        onWaiting: code => showAuthAlert(appState.lang === 'en' ? `Complete browser sign-in, then enter this device code there: ${code}.` : `请在浏览器完成授权，并在确认页面输入本机确认码：${code}。`),
      });
      if (socialController.signal.aborted) return;
      if (result.sessionToken) await Api.setSessionToken(result.sessionToken);
      if (popup && !popup.closed) popup.close();
      if (state.native) await window.Capacitor.Plugins.Browser.close().catch(() => {});
      appState.guestMode = false;
      closeAuthScreen();
      await bootstrapSession();
    } catch (error) {
      if (popup && !popup.closed) popup.close();
      failure = error.name === 'AbortError' ? (appState.lang === 'en' ? 'Sign-in cancelled.' : '已取消登录。') : error.message;
    } finally {
      socialController = null;
      $('authSocialCancel').classList.add('hidden');
      setAuthView('login');
      if (failure) showAuthAlert(failure);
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
      showToast(appState.lang === 'en' ? 'Welcome to Orikite!' : '注册成功，已开启云同步');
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
  function showPreview() {
    $('appShell').hidden = true;
    $('appShell').inert = true;
    closeAllSheets();
    EduPreview.show(appState.auth, true, Api.getState().native ? (provider, invite) => {
      openAuthScreen('login');
      $('authSocialInvite').value = invite;
      return handleSocialLogin(provider);
    } : null);
  }

  async function bootstrapSession() {
    await Api.init();
    $('appShell').inert = true;
    await EduKeys.bind(null);
    EduLessons.bind(null);
    $('graphLessons').hidden = $('lessonLibrary').hidden = true;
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

    $('authServerPill').hidden = $('rowServer').hidden = !st.native;
    const me = await Api.request('/api/auth/me');
    if (me.ok && me.data) {
      if (appState.auth?.user?.uid !== me.data.user?.uid) {
        appState.chatMessages = [];
        appState.conversations = [];
        appState.homeData = appState.courseData = appState.learning = appState.graphData = null;
        appState.activeKpId = appState.choiceSession = null;
        $('chatInput').value = '';
        $('choiceStage').replaceChildren();
        renderChatMessages();
      }
      appState.auth = me.data;
      if (!st.native || st.serverUrl === 'https://edupilot.online') {
        const origin = st.serverUrl;
        await EduKeys.bind(me.data, origin, async (data, headers) => {
          if (Api.getState().serverUrl !== origin) return;
          return (await Api.request('/api/account/model-key', data ? { method: 'POST', body: data, headers, timeoutMs: 35000 } : {})).data;
        }, updateModelLabel);
        if (me.data.personalModel?.available) {
          EduLessons.bind({ origin, uid: me.data.user.uid, sid: me.data.currentSessionId,
            async request(data) {
              if (Api.getState().serverUrl !== origin) return;
              const route = data.action === 'publish' ? '/api/account/lesson-publish' : '/api/account/lesson-progress';
              return (await Api.request(route, { method: 'POST', body: data, timeoutMs: 45000,
                headers: { 'X-EduPilot-Uid': data.uid } })).data;
            },
            ask(text) {
              if (appState.streaming || $('chatInput').value.trim()) return false;
              switchTab('chat');
              $('chatInput').value = text;
              $('chatInput').dispatchEvent(new Event('input'));
              return true;
            },
          });
          $('graphLessons').hidden = $('lessonLibrary').hidden = false;
          $('graphLessons').onclick = () => EduLessons.open(true);
          $('lessonLibrary').onclick = EduLessons.open;
        }
      }
      const password = $('secCurrentPass').closest('.sheet-form');
      password.hidden = password.nextElementSibling.hidden = !!me.data.socialOnly;
      const cloud = me.data.cloudStoragePolicy?.localNotes;
      $('quickUploadBtn').hidden = $('chatAttachBtn').hidden = cloud;
      $('quickDiagnosticBtn').closest('.quick-grid').hidden = cloud;
      document.querySelector('[data-practice-mode="coding"]').hidden = cloud;
      $('practiceModeBar').style.gridTemplateColumns = cloud ? '1fr 1fr' : '';
      const mailUnavailable = me.data.emailVerifyRequired && me.data.mailConfigured === false;
      $('authToRegisterBtn').hidden = $('authToResetBtn').hidden = mailUnavailable || me.data.socialOnly;
      if (!st.native && me.data.user?.uid && localStorage.getItem('eduowl_uid') !== me.data.user.uid) {
        localStorage.setItem('eduowl_uid', me.data.user.uid);
      }
      if (me.data.authenticated && me.data.user?.uid) {
        $('appShell').inert = false;
        $('appShell').hidden = false;
        $('previewRoot').hidden = true;
        $('previewRoot').replaceChildren();
        appState.guestMode = false;
        appState.uid = me.data.user.uid;
        appState.sessionId = `${appState.uid}@${appState.courseId}`;
        await Sync.configure(me.data);
        closeAuthScreen();
      } else {
        appState.uid = 'guest-' + st.deviceId;
        appState.sessionId = `${appState.uid}@${appState.courseId}`;
        await Sync.configure(null);
        appState.guestMode = true;
        closeAuthScreen();
        showPreview();
        return;
      }
    } else {
      await Sync.configure(null);
      if (st.native && st.serverUrl === 'https://edupilot.online') {
        appState.auth = { authenticated: false, guestMode: true, socialOnly: true, oauthProviders: [] };
        appState.guestMode = true;
        showPreview();
        const retry = $('previewRoot').querySelector('#previewLogin');
        retry.textContent = '重新连接';
        retry.onclick = () => location.replace('?signin=1');
        return;
      }
      if (!appState.guestMode) openAuthScreen('login');
    }

    renderHeaderIdentity();
    if (me.ok && me.data.personalModel && (!st.native || st.serverUrl === 'https://edupilot.online')) {
      $('rowTour').hidden = false;
      $('rowModel').hidden = !me.data.personalModel;
      EduStart.init({
        auth: appState.auth, mobile: true, language: () => appState.lang, origin: st.serverUrl,
        account: () => openAuthScreen('login'),
        go(target) {
          if (target === 'library') return $('lessonLibrary').click();
          if (target === 'report') return openReportSheet();
          if (target === 'practice') setPracticeMode('choice', false);
          switchTab(target === 'map' ? 'home' : target);
          if (target === 'map') $('homeGraphSection').scrollIntoView({ block: 'start' });
        },
      });
      updateModelLabel();
    } else {
      $('rowTour').hidden = $('rowModel').hidden = true;
    }
    window.dispatchEvent(new CustomEvent('edupilot-mobile-planner-synced'));
    if (!appState.auth?.authenticated) await loadCourseData();
    else OrikiteStudy.openShared();
    await Promise.all([loadHome(), loadGraph()]);
  }

  function deviceKey(name) {
    return JSON.stringify([Api.getState().serverUrl, appState.uid, name]);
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
    const guest = !appState.auth?.authenticated;
    document.body.classList.toggle('guest-session', guest);
    $('guestBanner').hidden = !guest;
    $('guestBannerText').textContent = appState.lang === 'en' ? 'Guest · Saved on this device' : '体验模式 · 进度仅在本机';
    $('guestSignInBtn').textContent = appState.lang === 'en' ? 'Sign in' : '登录';
    const en = appState.lang === 'en';
    $('pracDoneCount').nextElementSibling.textContent = en ? 'Answered' : '本轮已答';
    $('pracAccRate').nextElementSibling.textContent = en ? 'Accuracy' : '正确率';
    $('practiceHelperFab').querySelector('span').textContent = en ? 'Tutor' : '小助手';
    $('guestChatLogin').textContent = appState.lang === 'en' ? 'Sign in to chat' : '登录后提问';
    $('guestChatPractice').textContent = appState.lang === 'en' ? 'Practice questions' : '做随堂测验';
    $('chatEmptySub').textContent = guest
      ? (appState.lang === 'en' ? 'Sign in to ask your AI tutor, or try a practice question.' : '登录后可以向 AI 导师提问，也可以直接开始练习。')
      : (appState.lang === 'en' ? 'Ask about any subject. Select Skill to learn step by step.' : '语言、科学、写作都能学。点 Skill 选择学习方式。');
    $('logoutGroup').hidden = !appState.auth?.authenticated;
    $('accountAuthBtn').textContent = guest ? (en ? 'Sign in' : '登录') : (en ? 'Study report' : '学习报告');
    $('accMasteredVal').textContent = String(appState.homeData?.summary?.masteredTopics || 0);

    const dot = $('homeSyncDot');
    dot.className = 'status-dot';
    if (!appState.auth?.authenticated) {
      $('homeStatusLine').textContent = st.serverUrl ? (appState.lang === 'en' ? 'Guest preview' : '免登录体验模式') : (appState.lang === 'en' ? 'Offline local' : '未连接云端');
      $('homeSyncLabel').textContent = appState.lang === 'en' ? 'Local' : '本地';
      $('accountMeta').textContent = st.serverUrl ? (appState.lang === 'en' ? 'Guest mode · Local only' : '体验模式 · 进度仅存本机') : (appState.lang === 'en' ? 'Server not configured' : '未配置云端服务器');
    } else {
      $('homeStatusLine').textContent = appState.lang === 'en' ? 'Your learning plan' : '今日学习计划';
      $('accountMeta').textContent = (user?.email || user?.displayName || user?.username || '') + (sync.status === 'synced' ? (appState.lang === 'en' ? ' · Cloud sync on' : ' · 云同步已开启') : '');
      if (sync.status === 'synced') { dot.classList.add('ok'); $('homeSyncLabel').textContent = appState.lang === 'en' ? 'Synced' : '已同步'; }
      else if (sync.status === 'conflict' || sync.status === 'pending') { dot.classList.add('warn'); $('homeSyncLabel').textContent = `${sync.conflicts.length || sync.pendingCount}`; }
      else if (sync.status === 'retrying') $('homeSyncLabel').textContent = appState.lang === 'en' ? 'Reconnecting…' : '正在重连…';
      else if (sync.status === 'auth_expired') $('homeSyncLabel').textContent = appState.lang === 'en' ? 'Sign in again' : '请重新登录';
      else if (sync.status === 'offline' || sync.status === 'error') { dot.classList.add('err'); $('homeSyncLabel').textContent = appState.lang === 'en' ? 'Offline' : '离线'; }
      else { $('homeSyncLabel').textContent = appState.lang === 'en' ? 'Sync' : '同步'; }
    }
  }

  /* ---------------- Tab 1: Learning Home ---------------- */
  const practiceKey = () => Api.getState().native ? deviceKey('guest-practice') : undefined;

  let homeRevision = 0;
  window.addEventListener('orikite:discuss', e => openCourseInChat(e.detail.id, e.detail.topic));
  window.addEventListener('orikite:practice', async () => { await loadHome(); await loadGraph(); });
  async function loadHome() {
    const revision = ++homeRevision;
    const owner = deviceKey('home');
    const outdated = () => revision !== homeRevision || owner !== deviceKey('home');
    let data = null;
    if (appState.auth?.authenticated) {
      const path = `/api/learning-home?uid=${encodeURIComponent(appState.uid)}&lang=${appState.lang}`;
      let res = await Api.request(path);
      if (res.status === 409 && !outdated()) res = await Api.request(path);
      if (outdated()) return;
      if (res.ok && res.data?.ok) data = res.data;
    }
    if (!data && appState.auth?.authenticated) {
      showToast(appState.lang === 'en' ? 'Could not refresh progress' : '暂时无法刷新进度');
      return;
    }
    if (!data && Api.getState().serverUrl) {
      const gRes = await Api.request(`/api/guest/catalog?lang=${appState.lang}`);
      if (gRes.ok && gRes.data?.course) {
        const c = gRes.data.course;
        const { studied, mastered, next, topics } = GuestPractice.progress(c, gRes.data.quizzes, practiceKey());
        const kps = (c.chapters || []).flatMap((ch) => ch.knowledgePoints || []);
        data = {
          ok: true,
          guestMode: true,
          profile: { nickname: appState.lang === 'en' ? 'Guest' : '体验用户', bio: '' },
          summary: { activeCourses: studied ? 1 : 0, studiedTopics: studied, masteredTopics: mastered },
          attempted: topics.reduce((n, t) => n + t.answered, 0),
          totalQuestions: topics.reduce((n, t) => n + t.count, 0),
          courses: [{
            id: c.id, title: c.title, description: c.description, source: 'builtin',
            chapterCount: (c.chapters || []).length, totalTopics: kps.length,
            studiedTopics: studied, masteredTopics: mastered, dueCount: 0, status: studied ? 'learning' : 'not_started',
            nextTopic: next ? { title: next.title, kpId: next.id } : null,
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
    if (data.courses?.length && appState.auth?.authenticated) {
      const main = data.courses[0];
      const scope = appState.uid + '@' + main.id;
      const params = new URLSearchParams({ sessionId: scope, lang: appState.lang });
      const [snapshot, list] = await Promise.all([Api.request('/api/course?' + params), Api.request('/api/conversations?' + params)]);
      if (outdated()) return;
      if (snapshot.ok && list.ok) {
        main.resume = StudyResume.checkpoint(snapshot.data, list.data.conversations, scope);
        if (appState.courseId === main.id && appState.activeTab === 'account') appState.learning = snapshot.data.learning;
        if (appState.activeTab === 'home' && !appState.streaming && !$('chatInput').value.trim()) {
          appState.courseId = main.id;
          appState.courseData = snapshot.data.course;
          appState.learning = snapshot.data.learning;
          appState.conversations = list.data.conversations;
          appState.sessionId = main.resume.chat?.id || scope;
          appState.activeKpId = main.resume.topic?.id || main.nextTopic?.id;
        }
      }
    }
    if (outdated()) return;
    appState.homeData = data;
    if (appState.graphData?.nodes?.length) renderGraph();
    renderHeaderIdentity();
    renderHome();
  }

  function courseCoverMeta(c, idx) {
    const id = String(c?.id || '');
    if (id.includes('python')) return { cls: 'py', svg: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6"/>' };
    if (c?.source === 'upload') return { cls: 'doc', svg: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>' };
    if (idx % 2 === 1) return { cls: 'ds', svg: '<circle cx="6" cy="7" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="17" cy="18" r="2.5"/><path d="M8.4 6.8 15.5 6.2M7.8 8.9l7.4 7.2"/>' };
    return { cls: 'ml', svg: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z"/>' };
  }

  function renderHome() {
    const d = appState.homeData;
    if (!d) return;
    $('statCourses').textContent = String(d.summary?.activeCourses ?? d.courses?.length ?? 0);
    $('statStudied').textContent = String(d.summary?.studiedTopics ?? 0);
    $('statMastered').textContent = String(d.summary?.masteredTopics ?? 0);

    const primary = d.courses?.find(c => c.resume) || (d.courses || []).find((c) => c.id === appState.courseId) || (d.courses || [])[0];
    if (primary) {
      const pct = primary.totalTopics ? Math.round((primary.masteredTopics || 0) / primary.totalTopics * 100) : 0;
      $('homeNextTitle').textContent = primary.title;
      $('homeNextSub').textContent = primary.nextTopic?.title
        ? `${appState.lang === 'en' ? 'Up next' : '下一步'} · ${primary.nextTopic.title}`
        : (primary.description || '');
      $('homeNextPct').textContent = `${appState.lang === 'en' ? 'Mastered ' : '已掌握 '}${pct}%`;
      $('homeNextBar').style.width = `${pct}%`;
    }

    const en = appState.lang === 'en';
    if (d.guestMode) {
      $('homeNextPct').textContent = (en ? 'Tried ' : '已练 ') + d.attempted + ' / ' + d.totalQuestions;
      $('homeNextBar').style.width = (d.attempted / (d.totalQuestions || 1) * 100) + '%';
      $('homeContinueBtn').textContent = d.attempted ? (en ? 'Continue practice' : '继续练习') : (en ? 'Start practice' : '开始练习');
    } else {
      $('homeContinueBtn').textContent = en ? 'Continue learning' : '继续学习';
    }
    if (primary?.resume?.practice) {
      const { topic, practice } = primary.resume;
      $('homeNextSub').textContent = topic.title + ' · ' + (practice.index + 1) + ' / ' + topic.quiz.length;
      $('homeContinueBtn').textContent = en ? 'Resume practice' : '继续练习';
    } else if (primary?.resume?.chat) {
      $('homeNextSub').textContent = primary.resume.chat.title;
      $('homeContinueBtn').textContent = en ? 'Continue chat' : '继续对话';
    }

    const dateEl = $('homeTodayDate');
    if (dateEl) {
      dateEl.textContent = new Intl.DateTimeFormat(appState.lang === 'en' ? 'en-US' : 'zh-CN', { month: 'short', day: 'numeric' }).format(new Date());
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
      listEl.innerHTML = list.map((c, idx) => {
        const pct = c.totalTopics ? Math.round((c.masteredTopics || 0) / c.totalTopics * 100) : 0;
        const cover = courseCoverMeta(c, idx);
        const pillText = c.id === appState.courseId ? (appState.lang === 'en' ? 'Resume' : '继续') : (appState.lang === 'en' ? 'Open' : '打开');
        return `
          <button class="course-card" type="button" data-open-course="${esc(c.id)}">
            <div class="course-card-row">
              <span class="course-cover-badge ${cover.cls}"><svg viewBox="0 0 24 24" aria-hidden="true">${cover.svg}</svg></span>
              <div class="course-card-main">
                <span class="course-card-title">${esc(c.title)}</span>
                <div class="course-card-meta">
                  <span>${c.chapterCount || 0} ${appState.lang === 'en' ? 'chapters' : '章节'}</span>
                  <span>${c.masteredTopics || 0}/${c.totalTopics || 0} ${appState.lang === 'en' ? 'mastered' : '已掌握'}</span>
                </div>
                <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
              </div>
              <span class="appstore-get-pill">${pillText}</span>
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
  function practiceTopic(kpId) {
    appState.activeKpId = kpId;
    $('choiceKpSelect').replaceChildren();
    if (appState.practiceMode !== 'choice') setPracticeMode('choice', false);
    switchTab('practice');
  }

  async function openCourseInChat(courseId, topicId) {
    if (appState.streaming) { switchTab('chat'); return; }
    if (appState.homeData?.guestMode && !appState.auth?.authenticated) {
      practiceTopic(appState.homeData.courses.find(c => c.id === courseId)?.nextTopic?.kpId);
      return;
    }
    if (appState.courseId !== courseId) {
      appState.activeKpId = null;
      appState.courseData = null;
      $('choiceKpSelect').replaceChildren();
    }
    appState.courseId = courseId;
    const selected = appState.homeData?.courses.find(c => c.id === courseId);
    appState.sessionId = selected?.resume?.chat?.id || appState.uid + '@' + courseId;
    appState.activeKpId = topicId || selected?.resume?.topic?.id || selected?.nextTopic?.id;
    if (appState.auth?.authenticated && Api.getState().serverUrl) {
      await Api.request('/api/course/switch', { method: 'POST', body: { sessionId: appState.sessionId, courseId } }).catch(() => {});
    }
    switchTab('chat');
  }

  async function loadCourseData() {
    if (!Api.getState().serverUrl) return;
    if (!appState.auth?.authenticated) {
      const guest = await Api.request('/api/guest/catalog?lang=' + appState.lang);
      if (guest.data?.course) {
        appState.courseData = guest.data.course;
        appState.guestQuizzes = guest.data.quizzes;
        appState.activeKpId = appState.courseData.chapters?.[0]?.knowledgePoints?.[0]?.id;
      }
      return;
    }
    const requestSid = appState.sessionId;
    const cRes = await Api.request(`/api/course?sessionId=${encodeURIComponent(appState.sessionId)}&lang=${appState.lang}`);
    if (requestSid !== appState.sessionId) return;
    if (cRes.ok && cRes.data?.course) {
      appState.learning = cRes.data.learning;
      appState.courseData = cRes.data.course;
      $('chatCourseLabel').dataset.ready = 'true';
      $('chatCourseLabel').textContent = cRes.data.course.title || appState.courseId;
      const kps = (cRes.data.course.chapters || []).flatMap((ch) => ch.knowledgePoints || []);
      if (!appState.activeKpId && kps[0]) appState.activeKpId = kps[0].id;
      const activeKp = kps.find((k) => k.id === appState.activeKpId) || kps[0];
      $('chatKpLabel').textContent = activeKp ? activeKp.title : (cRes.data.course.title || '');
      const title = $('chatKpLabel').textContent;
      const en = appState.lang === 'en';
      $('chatEmptyTitle').textContent = en ? 'What would you like to learn?' : '今天想学什么？';
      const chips = $('chatStarterPrompts').querySelectorAll('button');
      chips[0].textContent = en ? 'Explain with an example' : '用例子讲解';
      chips[0].dataset.prompt = en ? 'Explain ' + title + ' with an example.' : '请用一个生活中的例子讲解「' + title + '」。';
      chips[1].textContent = en ? 'Practice this topic' : '练习这个知识点';
      chips[1].dataset.prompt = en ? 'Give me a quiz on ' + title + '.' : '出一道针对当前知识点的随堂小测题';
      chips[2].textContent = en ? 'Practice a conversation' : '练习英语会话';
      chips[2].dataset.prompt = en ? 'Role-play asking for directions in Spanish with me.' : '我想练习用英语问路。请扮演路人，每次和我说一句话，等我回答后再纠正。';
    }
    const listRes = await Api.request(`/api/courses?lang=${appState.lang}`);
    if (requestSid === appState.sessionId && listRes.ok && Array.isArray(listRes.data?.courses)) appState.coursesList = listRes.data.courses;
  }

  let earlierCursor, chatGeneration, cloudHistoryStart;
  function rememberChatWindow(page) {
    chatGeneration = page.generation;
    cloudHistoryStart = chatGeneration ? page.messages[0]?.turn || 0 : 0;
  }

  function editChatMessage(message) {
    if (appState.streaming) return;
    if (EduStart.needsKey()) return EduStart.model();
    const sessionId = appState.sessionId;
    const localOnly = message.turn < cloudHistoryStart;
    const fork = { messageId: message.id, turn: message.turn, localOnly, generation: chatGeneration };
    $('chatInput').blur();
    OrikiteLibrary.editMessage(message, localOnly, async text => {
      const en = appState.lang === 'en';
      if (appState.streaming || sessionId !== appState.sessionId) throw new Error(en ? 'Reopen the chat' : '请重新打开对话');
      const skill = currentSkill(appState.webMode === 'on' ? '' : text);
      const res = await Api.request('/api/conversations', { method: 'POST', body: { sessionId, fork } });
      if (!res.ok || res.data?.parentId !== sessionId || sessionId !== appState.sessionId) {
        throw new Error(res.data?.error || (en ? 'Reload this chat' : '请刷新对话'));
      }
      appState.sessionId = res.data.id;
      await loadChatContext();
      if (appState.sessionId === res.data.id) sendChatMessage(text, skill);
    });
  }

  $('parentChat').onclick = () => {
    const parent = appState.conversations.find(c => c.id === appState.sessionId)?.parentId;
    if (!parent || appState.streaming) return;
    appState.sessionId = parent;
    loadChatContext();
  };
  $('earlierChat').onclick = async function () {
    const sid = appState.sessionId, cursor = earlierCursor;
    if (!cursor || appState.streaming) return;
    this.disabled = true;
    try {
      const result = await Api.request('/api/session/' + encodeURIComponent(sid) + '/history?limit=40&before=' + cursor);
      if (sid !== appState.sessionId || cursor !== earlierCursor) return;
      if (!result.ok) return showToast(appState.lang === 'en' ? 'Could not load messages' : '加载失败，请重试');
      const stream = $('chatMessages');
      const bottom = stream.scrollHeight - stream.scrollTop;
      appState.chatMessages.unshift(...result.data.messages);
      earlierCursor = result.data.nextBefore;
      renderChatMessages();
      stream.scrollTop = stream.scrollHeight - bottom;
    } finally { this.disabled = false; }
  };

  async function loadChatContext() {
    await loadCourseData();
    if (!appState.auth?.authenticated || !Api.getState().serverUrl) {
      renderChatMessages();
      return;
    }
    const sid = appState.sessionId;
    if (appState.streaming) return;
    appState.chatMessages = [];
    renderChatMessages();
    const [convRes, histRes] = await Promise.all([
      Api.request(`/api/conversations?sessionId=${encodeURIComponent(appState.sessionId)}`),
      Api.request(`/api/session/${encodeURIComponent(appState.sessionId)}/history?limit=40`),
    ]);
    if (sid !== appState.sessionId) return;
    if (convRes.ok && Array.isArray(convRes.data?.conversations)) appState.conversations = convRes.data.conversations;
    if (histRes.ok && Array.isArray(histRes.data?.messages)) {
      const messages = await window.EduDeviceHistory(Api.getState().serverUrl, sid, histRes.data);
      if (sid !== appState.sessionId) return;
      earlierCursor = histRes.data.nextBefore;
      rememberChatWindow(histRes.data);
      appState.chatMessages = messages;
    }
    renderChatMessages();
  }

  function renderChatMessages() {
    currentSkill();
    const parent = appState.conversations.find(c => c.id === appState.sessionId)?.parentId;
    $('parentChat').hidden = !parent || !appState.conversations.some(c => c.id === parent);
    $('parentChat').textContent = appState.lang === 'en' ? '↩ Original' : '↩ 原对话';
    if (!appState.chatMessages.length) earlierCursor = null;
    $('earlierChat').hidden = !earlierCursor;
    $('earlierChat').textContent = appState.lang === 'en' ? 'Load earlier messages' : '加载更早的消息';
    const stream = $('chatMessages');
    const atBottom = stream.scrollHeight - stream.clientHeight - stream.scrollTop < 70;
    const offset = stream.scrollTop;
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
        bubble.className = 'msg-bubble';
        bubble.textContent = m.content;
        if (m.autoSkill) {
          const label = document.createElement('small');
          label.className = 'skill-used';
          label.textContent = (appState.lang === 'en' ? 'Auto · ' : '自动 · ') + m.autoSkill;
          bubble.prepend(label);
        }
        row.appendChild(bubble);
        if (m.turn) {
          const edit = document.createElement('button');
          edit.type = 'button';
          edit.className = 'chat-edit';
          edit.textContent = appState.lang === 'en' ? 'Edit' : '编辑';
          edit.onclick = () => editChatMessage(m);
          row.appendChild(edit);
        }
      } else {
        const card = document.createElement('div');
        card.className = 'msg-bubble';
        const prose = document.createElement('div');
        prose.className = 'msg-prose';
        prose.innerHTML = window.EduMarkdown ? window.EduMarkdown.renderMarkdown(m.content || '') : esc(m.content || '');
        if (!m.content) {
          prose.textContent = appState.lang === 'en' ? 'Thinking…' : '正在思考…';
          prose.setAttribute('role', 'status');
        }
        card.appendChild(prose);
        if (m.content) {
          const actions = document.createElement('div');
          actions.className = 'msg-actions-row';
          const copyBtn = document.createElement('button');
          copyBtn.className = 'msg-mini-action';
          copyBtn.type = 'button';
          copyBtn.textContent = appState.lang === 'en' ? 'Copy' : '复制';
          copyBtn.addEventListener('click', async () => {
            try { await navigator.clipboard.writeText(m.content); }
            catch { showToast(appState.lang === 'en' ? 'Select the text to copy it' : '请长按文字复制'); return; }
            showToast(appState.lang === 'en' ? 'Copied' : '已复制回复');
          });
          const quizBtn = document.createElement('button');
          quizBtn.className = 'msg-mini-action';
          quizBtn.type = 'button';
          quizBtn.textContent = appState.lang === 'en' ? 'Practice' : '出题巩固';
          quizBtn.addEventListener('click', () => practiceTopic(appState.activeKpId));
          const report = document.createElement('button');
          report.type = 'button';
          report.className = 'msg-mini-action';
          report.textContent = appState.lang === 'en' ? 'Report' : '错误反馈';
          report.onclick = window.orikiteReport;
          actions.append(copyBtn, quizBtn, report);
          card.appendChild(actions);
        }
        row.appendChild(card);
      }
      stream.appendChild(row);
    }
    stream.scrollTop = !appState.streaming || atBottom ? stream.scrollHeight : offset;
  }

  function updateWebModeLabel() {
    const labels = appState.lang === 'en'
      ? { auto: 'Search: Auto', on: 'Search: On', off: 'Search: Off' }
      : { auto: '联网: 自动', on: '联网: 开启', off: '联网: 关闭' };
    $('chatWebModeBtn').ariaLabel = labels[appState.webMode] || labels.auto;
    $('chatWebModeLabel').textContent = labels[appState.webMode] || labels.auto;
  }

  async function sendChatMessage(overrideText, editedSkill) {
    if (appState.streaming) return;
    const text = (overrideText != null ? overrideText : $('chatInput').value).trim();
    if (!text) return;
    if (!Api.getState().serverUrl) { openSheet('serverSheet'); return; }
    if (!appState.auth?.authenticated) {
      showToast(appState.lang === 'en' ? 'Sign in to chat with the AI tutor' : '请先登录后使用 AI 导师对话');
      openAuthScreen('login');
      return;
    }

    if (EduStart.needsKey()) {
      if (overrideText != null) $('chatInput').value = text;
      $('chatInput').blur();
      return EduStart.model();
    }
    if (overrideText == null) {
      $('chatInput').value = '';
      $('chatInput').style.height = 'auto';
    }
    const skill = editedSkill || currentSkill(appState.webMode === 'on' ? '' : text);
    const userMsg = { role: 'user', content: text, autoSkill: skill?.auto ? skill.name : null };
    appState.chatMessages.push(userMsg);
    const assistantMsg = { role: 'assistant', content: '' };
    appState.chatMessages.push(assistantMsg);
    renderChatMessages();

    const sid = appState.sessionId;
    appState.streaming = true;
    $('chatSendBtn').disabled = true;
    try {
      await Api.streamChat({
        sessionId: appState.sessionId,
        message: text,
        kpId: appState.activeKpId || undefined,
        skill, webMode: skill ? 'off' : appState.webMode,
      }, (ev, data) => {
        if (sid !== appState.sessionId) return;
        if ((ev === 'delta' || ev === 'token') && data?.text) {
          assistantMsg.content += data.text;
          renderChatMessages();
        } else if (ev === 'done' && data?.reply) {
          userMsg.turn = data.userTurn;
          assistantMsg.content = data.reply;
          renderChatMessages();
        } else if (ev === 'error') {
          assistantMsg.content = assistantMsg.content || (data?.message || data?.error || '请求失败');
          renderChatMessages();
        }
      });
    } catch (err) {
      assistantMsg.content = assistantMsg.content || (err?.message || '连接失败');
      renderChatMessages();
    } finally {
      if (appState.auth?.cloudStoragePolicy?.historyLimit) {
        await Api.request('/api/session/' + encodeURIComponent(sid) + '/history')
          .then(r => {
            if (!r.ok) return;
            if (sid === appState.sessionId) rememberChatWindow(r.data);
            return window.EduDeviceHistory(Api.getState().serverUrl, sid, r.data);
          }).catch(() => {});
      }
      appState.streaming = false;
      $('chatSendBtn').disabled = false;
      const thread = appState.conversations.find(item => item.id === sid);
      if (thread && userMsg.turn) {
        if (!thread.title) thread.title = text.slice(0, 60);
        thread.lastAt = new Date().toISOString();
        appState.conversations = [thread, ...appState.conversations.filter(item => item !== thread)];
      }
    }
  }

  function openCourseDrawer() {
    const course = appState.courseData;
    const courses = appState.coursesList.length ? appState.coursesList : (appState.homeData?.courses || []);
    const learningKps = appState.learning?.kps || {};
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

    const htmlConvs = appState.conversations.map((cv) => `
      <button class="concept-row" type="button" data-drawer-conv="${esc(cv.id || cv.sessionId)}">
        <div class="concept-copy">
          <strong>${esc((cv.parentId ? (appState.lang === 'en' ? 'Branch · ' : '分支 · ') : '') + (cv.title || (appState.lang === 'en' ? 'New chat' : '新对话')))}</strong>
          <small>${esc(cv.lastAt ? new Date(cv.lastAt).toLocaleString() : '')}</small>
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
        if (!appState.auth?.authenticated) return practiceTopic(appState.activeKpId);
        switchTab('chat');
        sendChatMessage((appState.lang === 'en' ? 'Teach me: ' : '请给我讲解这个知识点：') + btn.dataset.kpTitle);
      });
    });
    $('courseDrawerBody').querySelectorAll('[data-drawer-conv]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (appState.streaming) return;
        appState.sessionId = btn.dataset.drawerConv;
        closeSheet('courseDrawerSheet');
        switchTab('chat');
      });
    });
    openSheet('courseDrawerSheet');
  }

  /* ---------------- Tab 3: Practice Hub (Choice / Diagnostic Coding / Mistakes) ---------------- */
  function setPracticeMode(mode, load = true) {
    appState.practiceMode = mode;
    $('practiceSummaryBar').hidden = mode !== 'choice';
    document.querySelectorAll('#practiceModeBar .seg-btn').forEach((b) => {
      const active = b.dataset.practiceMode === mode;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    });
    $('practiceChoicePanel').hidden = mode !== 'choice';
    $('practiceCodingPanel').hidden = mode !== 'coding';
    $('practiceMistakesPanel').hidden = mode !== 'mistakes';
    if (load) loadPractice();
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
    if (kps.length) {
      sel.innerHTML = kps.map((k) => `<option value="${esc(k.id)}">${esc(k.title)}</option>`).join('');
      if (kps.some(k => k.id === appState.activeKpId)) sel.value = appState.activeKpId;
    }
    const kpId = sel.value || appState.activeKpId || kps[0]?.id || '';
    if (!kpId || !Api.getState().serverUrl) {
      $('choiceStage').innerHTML = `<p class="muted-empty">${appState.lang === 'en' ? 'Connect server to load quiz questions.' : '连接服务器后即可加载随堂选择题'}</p>`;
      return;
    }
    const session = JSON.stringify([appState.uid, appState.courseId, appState.lang, kpId]);
    if (appState.choiceSession === session && appState.choiceQuestions.length && !appState.choiceFinished) return;
    appState.choiceSession = session;
    appState.choiceQuestions = [];
    $('choiceStage').replaceChildren();
    const topic = kps.find(k => k.id === kpId);
    const quiz = appState.auth?.authenticated
      ? topic?.quiz || []
      : GuestPractice.remaining(appState.courseData.id, kpId, appState.guestQuizzes?.[kpId] || [], practiceKey());
    if (appState.choiceSession !== session) return;
    appState.choiceQuestions = quiz.map(q => ({ ...q, answer: typeof q.answer === 'string' ? 'ABCD'.indexOf(q.answer) : q.answer }));
    const resume = appState.auth?.authenticated && StudyResume.round(topic, appState.learning);
    appState.choiceIndex = resume?.index || 0;
    appState.choiceAnswered = false;
    appState.choiceSelected = -1;
    appState.choiceCorrectCount = resume?.correct || 0;
    appState.choiceFinished = false;
    renderChoiceStage();
  }

  function renderChoiceStage() {
    const qs = appState.choiceQuestions;
    const stage = $('choiceStage');
    const done = appState.choiceIndex + Number(appState.choiceAnswered);
    $('pracDoneCount').textContent = String(done);
    $('pracAccRate').textContent = done ? Math.round(appState.choiceCorrectCount / done * 100) + '%' : '—';
    if (!appState.choiceAnswered || appState.choiceFinished) stage.closest('.scroll-body').scrollTop = 0;
    if (!qs.length) {
      $('choiceCounter').textContent = '0 / 0';
      $('choiceProgressBar').style.width = '0%';
      stage.innerHTML = `<p class="muted-empty">${appState.lang === 'en' ? 'No questions for this topic yet.' : '当前知识点暂无选择题'}</p>`;
      return;
    }
    if (appState.choiceFinished) {
      const pct = Math.round((appState.choiceCorrectCount / qs.length) * 100);
      const offset = Math.round(188 * (1 - pct / 100));
      stage.innerHTML = `
        <div class="result-stage" style="align-items:center;text-align:center;padding:24px 16px;">
          <svg width="140" height="84" viewBox="0 0 140 84" aria-hidden="true">
            <path d="M 14 74 A 56 56 0 0 1 126 74" fill="none" stroke="#e2e8f0" stroke-width="11" stroke-linecap="round"/>
            <path d="M 14 74 A 56 56 0 0 1 126 74" fill="none" stroke="${pct >= 60 ? '#10b981' : '#d97706'}" stroke-width="11" stroke-linecap="round" stroke-dasharray="176" stroke-dashoffset="${Math.round(176 * (1 - pct / 100))}"/>
            <text x="70" y="64" text-anchor="middle" font-size="24" font-weight="750" fill="#0f172a">${pct}%</text>
          </svg>
          <strong style="font-size:18px;">${pct >= 80 ? (appState.lang === 'en' ? 'Great work!' : '本节练习表现出色') : (appState.lang === 'en' ? 'Keep practicing!' : '完成本轮随堂检测')}</strong>
          <p class="problem-desc">${appState.choiceCorrectCount} / ${qs.length} ${appState.lang === 'en' ? 'correct' : '题答对'}</p>
          <button class="btn-solid" id="choiceRestartBtn" type="button" style="width:100%;margin-top:6px;">${appState.lang === 'en' ? 'Practice Again' : '再练一轮'}</button>
        </div>`;
      const select = $('choiceKpSelect');
      const upcoming = select.options[select.selectedIndex + 1];
      const next = document.createElement('button');
      next.type = 'button';
      next.className = 'btn-solid';
      next.id = 'choiceTopicNext';
      next.textContent = upcoming ? (appState.lang === 'en' ? 'Next: ' : '下一节 · ') + upcoming.textContent
        : (appState.lang === 'en' ? 'Back to home' : '返回首页');
      next.onclick = () => upcoming ? practiceTopic(upcoming.value) : switchTab('home');
      $('choiceRestartBtn').before(next);
      $('choiceRestartBtn')?.addEventListener('click', () => {
        if (!appState.auth?.authenticated) {
          appState.choiceSession = null;
          loadChoiceQuiz();
          return;
        }
        appState.choiceIndex = 0;
        appState.choiceCorrectCount = 0;
        appState.choiceFinished = false;
        appState.choiceAnswered = false;
        appState.choiceSelected = -1;
        renderChoiceStage();
      });
      return;
    }

    const q = qs[appState.choiceIndex] || qs[0];
    $('choiceCounter').textContent = `${appState.choiceIndex + 1} / ${qs.length}`;
    $('choiceProgressBar').style.width = `${Math.round(((appState.choiceIndex + Number(appState.choiceAnswered)) / qs.length) * 100)}%`;

    const keys = ['A', 'B', 'C', 'D'];
    const optsHtml = (q.options || []).map((opt, idx) => {
      let cls = 'option-row';
      if (appState.choiceAnswered) {
        if (idx === q.answer) cls += ' correct';
        else if (idx === appState.choiceSelected) cls += ' wrong';
      }
      return `<button class="${cls}" type="button" data-opt-idx="${idx}" ${appState.choiceAnswered ? 'disabled' : ''}>
        <span class="opt-key">${cls.includes('correct') ? '✓' : cls.includes('wrong') ? '✕' : keys[idx] || idx + 1}</span>
        <span>${esc(opt)}</span>
      </button>`;
    }).join('');

    const isRight = appState.choiceSelected === q.answer;
    const explainHtml = appState.choiceAnswered
      ? `<div class="verdict-card ${isRight ? '' : 'wrong'}">
           <div class="verdict-head">
             <span>${isRight ? '✓' : '✕'}</span>
             <span>${isRight ? (appState.lang === 'en' ? 'Correct!' : '回答正确') : (appState.lang === 'en' ? 'Not quite right' : '再对照解析看看')}</span>
           </div>
           <p class="verdict-body">${esc(q.explanation || '')}</p>
           <button class="btn-solid btn-verdict" id="choiceNextBtn" type="button">${appState.choiceIndex + 1 < qs.length ? (appState.lang === 'en' ? 'Continue' : '继续下一题') : (appState.lang === 'en' ? 'View Score' : '查看本轮成绩')}</button>
         </div>`
      : '';

    stage.innerHTML = `<div class="quiz-question">${esc(q.question || q.q)}</div><div class="option-list">${optsHtml}</div>${explainHtml}`;

    stage.querySelectorAll('[data-opt-idx]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (appState.choiceAnswered) return;
        const idx = Number(btn.dataset.optIdx);
        appState.choiceSelected = idx;
        appState.choiceAnswered = true;
        if (idx === q.answer) appState.choiceCorrectCount += 1;
        renderChoiceStage();
        if (!appState.auth?.authenticated) {
          try {
            GuestPractice.record(appState.courseData.id, $('choiceKpSelect').value,
              { ...q, q: q.question || q.q, answer: keys[q.answer] }, keys[idx], practiceKey());
          } catch {
            showToast(appState.lang === 'en' ? 'Progress was not saved' : '本次答题进度未保存');
          }
        } else {
          const saved = await Api.request('/api/coding/record', {
            method: 'POST',
            body: {
              sessionId: appState.sessionId,
              kind: 'choice',
              kpId: $('choiceKpSelect').value || appState.activeKpId,
              question: q.question || q.q,
              userAnswer: keys[idx],
              requestId: crypto.randomUUID(),
            },
          });
          if (!saved.ok) showToast(appState.lang === 'en' ? 'Progress was not saved' : '本次答题进度未保存');
        }
      });
    });

    if (appState.choiceAnswered) $('choiceNextBtn')?.scrollIntoView({ block: 'nearest' });
    $('choiceNextBtn')?.addEventListener('click', () => {
      if (appState.choiceIndex + 1 < qs.length) {
        appState.choiceIndex += 1;
        appState.choiceAnswered = false;
        appState.choiceSelected = -1;
      } else {
        appState.choiceFinished = true;
      }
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
      $('labCodeEditor').dispatchEvent(new Event('input'));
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
    const sessionId = appState.sessionId;
    const en = appState.lang === 'en';
    $('mistakesList').replaceChildren();
    const res = await Api.request(`/api/mistakes?sessionId=${encodeURIComponent(sessionId)}`);
    if (sessionId !== appState.sessionId) return;
    if (!res.ok) {
      $('mistakesList').textContent = en ? 'Refresh to try again.' : '暂时无法读取，请点刷新重试';
      return;
    }
    appState.mistakes = Array.isArray(res.data?.mistakes) ? res.data.mistakes : [];
    if (!appState.mistakes.length) {
      $('mistakesList').innerHTML = `<div class="muted-empty">${en ? 'No mistakes recorded yet.' : '当前课程还没有错题'}<button class="text-action-btn" type="button">${en ? 'Practice questions' : '去做选择题'} →</button></div>`;
      $('mistakesList').querySelector('button').onclick = () => setPracticeMode('choice');
      return;
    }
    $('mistakesList').innerHTML = appState.mistakes.map((m) => `
      <article class="mistake-review">
        <strong>${esc(m.question)}</strong>
        <p>${en ? 'Your answer' : '你的答案'} · ${esc(m.userAnswer || '')}${m.answer ? `　${en ? 'Correct' : '正确答案'} · ${esc(m.answer)}` : ''}</p>
        ${m.explanation ? `<p>${esc(m.explanation)}</p>` : ''}
        <div>${m.kpId ? `<button class="text-action-btn" type="button" data-practice-topic="${esc(m.kpId)}">${en ? 'Practice topic' : '练习这个知识点'} →</button>` : ''}
        <button class="text-action-btn" type="button" data-del-mistake="${esc(m.id)}">${en ? 'Remove' : '移除'}</button></div>
      </article>`).join('');
    $('mistakesList').querySelectorAll('[data-practice-topic]').forEach(btn => {
      btn.onclick = () => practiceTopic(btn.dataset.practiceTopic);
    });
    $('mistakesList').querySelectorAll('[data-del-mistake]').forEach(btn => {
      btn.onclick = async () => {
        if (!confirm(en ? 'Remove this mistake from your list?' : '从错题本移除这道题？')) return;
        const mistake = appState.mistakes.find(m => m.id === btn.dataset.delMistake);
        const result = await Api.request('/api/mistakes/delete', { method: 'POST', body: { sessionId, ids: mistake.ids || [mistake.id] } });
        if (!result.ok) return showToast(en ? 'Could not remove mistake.' : '移除失败，请重试');
        loadMistakes();
      };
    });
  }

  /* ---------------- Tab 4: Knowledge Graph, Notes & Report ---------------- */
  async function loadGraph() {
    if (!Api.getState().serverUrl || !appState.auth?.authenticated) {
      const records = GuestPractice.read(practiceKey()).courseLearning?.[appState.courseData?.id]?.kps;
      const kps = (appState.courseData?.chapters || []).flatMap((ch) =>
        (ch.knowledgePoints || []).map((k) => ({ id: `${appState.courseId}:${k.id}`, label: k.title, courseTitle: appState.courseData.title, phase: records?.[k.id]?.phase || 'not_started' }))
      );
      appState.graphData = { nodes: kps, links: [], notes: JSON.parse(localStorage.getItem(deviceKey('notes')) || '{}') };
      renderGraph();
      return;
    }
    const graphOwner = deviceKey('graph');
    const res = await Api.request(`/api/knowledge-graph?sessionId=${encodeURIComponent(appState.sessionId)}&lang=${appState.lang}`);
    if (graphOwner !== deviceKey('graph')) return;
    if (res.ok && res.data) {
      appState.graphData = res.data;
      appState.graphData.links = res.data.edges || [];
      appState.graphData.notes = {};
      for (const node of res.data.nodes || []) {
        node.phase = ({ review_passed: 'mastered', practicing: 'learning', review_due: 'reviewing' })[node.progress?.status] || node.phase || 'not_started';
        if (node.note) appState.graphData.notes[node.id] = { text: node.note };
      }
      if (res.data.localNotes) appState.graphData.notes = JSON.parse(localStorage.getItem(deviceKey('notes')) || '{}');
      renderGraph();
    }
  }

  function renderGraph() {
    const nodes = (appState.graphData?.nodes || []).filter(n => !n.kind || n.kind === 'concept');
    const notes = appState.graphData?.notes || {};
    const mastered = nodes.filter((n) => n.phase === 'mastered').length;
    const learning = nodes.filter((n) => ['preview', 'learning', 'reviewing'].includes(n.phase)).length;
    $('graphCountAll').textContent = String(nodes.length);
    $('graphCountMastered').textContent = String(mastered);
    $('graphCountLearning').textContent = String(learning);

    const total = Math.max(nodes.length, 1);
    const mArc = $('ringMasteredArc');
    const lArc = $('ringLearningArc');
    if (mArc) mArc.setAttribute('stroke-dashoffset', String(Math.round(113 * (1 - mastered / total))));
    if (lArc) lArc.setAttribute('stroke-dashoffset', String(Math.round(113 * (1 - learning / total))));

    const pctMastered = total ? Math.round((mastered / total) * 100) : 0;
    if ($('homeGraphMasteryPill')) $('homeGraphMasteryPill').textContent = appState.lang === 'en' ? `${pctMastered}% Mastered` : `已掌握 ${pctMastered}%`;

    const svgEl = $('graphConstellationSvg');
    if (svgEl) {
      const core = nodes.filter(n => n.courseId === appState.courseId && !n.courseId.startsWith('user-') && n.progress);
      const heading = svgEl.parentElement.querySelector('.constellation-title');
      if (heading && core.length) heading.textContent = core[0].courseTitle;
      svgEl.parentElement.hidden = !core.length;
      if (core.length) TopicPath.draw(svgEl, core, appState.graphData.links, {
        phone:true, choose:openConceptDetail, en:appState.lang === 'en',
      });
    }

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
      const isMastered = n.phase === 'mastered';
      const isLearning = ['preview', 'learning', 'reviewing'].includes(n.phase);
      const cls = isMastered ? 'mastered' : (isLearning ? 'learning' : '');
      const hasNote = Boolean(notes[n.id]?.text);
      const icon = isMastered
        ? '<svg viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg>'
        : (isLearning ? '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/></svg>' : '');
      return `<button class="uxcel-node-row" type="button" data-node-id="${esc(n.id)}">
        <div class="concept-copy">
          <strong>${esc(n.label || n.title)}</strong>
          <small>${esc(n.courseTitle || appState.courseId)}${hasNote ? ' · 已写笔记' : ''}</small>
        </div>
        <span class="uxcel-status-ring ${cls}">${icon}</span>
      </button>`;
    }).join('');
    el.querySelectorAll('[data-node-id]').forEach((btn) => {
      btn.addEventListener('click', () => openConceptDetail(btn.dataset.nodeId));
    });
  }

  function openConceptDetail(nodeId, drafts = new Map()) {
    const node = (appState.graphData?.nodes || []).find((n) => n.id === nodeId);
    if (!node) return;
    appState.activeNode = node;
    const noteText = drafts.get(nodeId) ?? appState.graphData?.notes?.[nodeId]?.text ?? '';
    const en = appState.lang === 'en';
    const topicId = node.kpId || node.id.split(':').at(-1);
    const courseId = node.courseId || appState.courseId;
    const phase = node.phase === 'mastered' ? (en ? 'Mastered' : '已掌握')
      : node.phase === 'not_started' ? (en ? 'Not started' : '未开始') : (en ? 'Learning' : '学习中');
    const relatedLinks = (appState.graphData.links || []).flatMap(link => {
      const id = link.source === nodeId ? link.target : link.target === nodeId ? link.source : null;
      const other = id && appState.graphData.nodes.find(n => n.id === id && n.kind === 'concept');
      const direction = link.relation === 'prerequisite'
        ? link.target === nodeId ? (en ? 'Study first' : '建议先学') : (en ? 'Up next' : '接下来学')
        : (en ? 'Related' : '内容相关');
      return other ? [{ id, title: direction + ' · ' + other.title, note: link.note }] : [];
    });
    $('conceptSheetTitle').textContent = node.label || node.title;
    $('conceptSheetBody').innerHTML = `
      <div class="problem-card">
        <div class="problem-head">
          <strong>${esc(node.courseTitle || '')}</strong>
          <span class="tag-pill ${node.phase === 'mastered' ? 'ok' : ''}">${phase}</span>
        </div>
        <p class="problem-desc">${esc(node.summary || (en ? 'Practice to check your understanding.' : '做一道练习，检查理解程度。'))}</p>
        ${node.progress?.quizTotal ? `<p class="concept-evidence">${en ? 'Correct answers' : '累计答对'} ${node.progress.quizCorrect} / ${node.progress.quizTotal}</p>` : ''}
        <div class="concept-actions">
          ${appState.auth?.authenticated ? `<button type="button" class="btn-solid" id="askConcept">${en ? 'Ask tutor' : '问 AI 导师'}</button>` : ''}
          ${!courseId.startsWith('user-') ? `<button type="button" class="btn-solid" id="practiceConcept">${en ? 'Practice' : '练习此知识点'}</button>` : ''}
        </div>
      </div>
      ${relatedLinks.length ? `<h4 class="sub-heading">${en ? 'Related concepts' : '关联知识点'}</h4><div class="card-list">${relatedLinks.map(l => `
        <button class="concept-row" type="button" data-related-id="${esc(l.id)}">
          <span class="concept-copy"><strong>${esc(l.title)}</strong>${l.note ? `<small>${esc(l.note)}</small>` : ''}</span>
          <svg class="row-chevron" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>
        </button>`).join('')}</div>` : ''}
      <div class="sheet-form">
        <label class="field-label" for="conceptNoteInput">${appState.lang === 'en' ? 'Personal Note' : '我的学习笔记'}</label>
        <textarea class="code-editor" id="conceptNoteInput" style="min-height:110px;border:1px solid var(--border);border-radius:12px;">${esc(noteText)}</textarea>
        <button class="cta-primary" id="conceptNoteSaveBtn" type="button">${appState.lang === 'en' ? 'Save Note' : appState.graphData.localNotes ? '保存到本机' : '保存笔记并同步'}</button>
      </div>`;

    $('conceptSheetBody').scrollTop = 0;
    $('conceptSheetBody').querySelectorAll('[data-related-id]').forEach(btn => {
      btn.onclick = () => {
        drafts.set(nodeId, $('conceptNoteInput').value);
        openConceptDetail(btn.dataset.relatedId, drafts);
      };
    });
    $('conceptSheetBody').querySelector('#askConcept')?.addEventListener('click', () => {
      closeSheet('conceptSheet');
      if (!$('chatInput').value) $('chatInput').value = (en ? 'Explain ' : '请帮我理解') + (node.label || node.title);
      openCourseInChat(courseId, topicId);
    });
    $('conceptSheetBody').querySelector('#practiceConcept')?.addEventListener('click', () => {
      closeSheet('conceptSheet');
      if (appState.courseId !== courseId) {
        appState.courseData = null;
        appState.courseId = courseId;
        appState.sessionId = appState.uid + '@' + courseId;
      }
      practiceTopic(topicId);
    });
    if (!appState.auth?.authenticated || appState.auth?.cloudStoragePolicy?.localNotes) {
      $('conceptNoteSaveBtn').textContent = appState.lang === 'en' ? 'Save on device' : '保存到本机';
    }
    $('conceptNoteSaveBtn').addEventListener('click', async () => {
      const text = $('conceptNoteInput').value;
      const local = !appState.auth?.authenticated || appState.auth?.cloudStoragePolicy?.localNotes;
      if (local) {
        const notes = { ...appState.graphData.notes, [nodeId]: { text } };
        try { localStorage.setItem(deviceKey('notes'), JSON.stringify(notes)); }
        catch (_) { showToast('本机存储空间不足，笔记未保存'); return; }
      } else {
        const res = await Api.request('/api/knowledge-graph/notes', {
          method: 'PUT', body: { sessionId: appState.sessionId, nodeId, text },
        });
        if (!res.ok) { showToast('保存失败，请重试'); return; }
      }
      appState.graphData.notes[nodeId] = { text };
      showToast(appState.lang === 'en' ? 'Saved on this device' : '笔记已保存在本机');
      renderGraph();
      closeSheet('conceptSheet');
    });
    openSheet('conceptSheet');
  }

  async function openReportSheet() {
    openSheet('reportSheet');
    const body = $('reportSheetBody');
    const owner = deviceKey('home');
    const en = appState.lang === 'en';
    body.textContent = en ? 'Refreshing progress…' : '正在更新学习进度…';
    await loadHome();
    if (owner !== deviceKey('home')) return;
    const d = appState.homeData;
    if (!d) { body.textContent = en ? 'Progress unavailable' : '暂无学习进度'; return; }
    const courses = d.courses || [];
    const total = courses.reduce((sum, c) => sum + Number(c.totalTopics || 0), 0);
    const studied = d.summary?.studiedTopics || 0;
    const mastered = d.summary?.masteredTopics || 0;
    const due = courses.reduce((sum, c) => sum + Number(c.reviewDue || c.dueCount || 0), 0);
    const lab = appState.labOverview?.summary;
    body.innerHTML = `
      <section class="coverage-block">
        <strong>${en ? 'Topics studied' : '学习覆盖'} <b>${studied} / ${total}</b></strong>
        <progress max="${total || 1}" value="${studied}" aria-label="${en ? 'Coverage' : '学习覆盖'}"></progress>
        <div>${en ? 'Verified mastery' : '已验证掌握'} ${mastered}<span>${en ? 'Due for review' : '待复习'} ${due}</span></div>
      </section>
      <h4 class="sub-heading">${en ? 'Your courses' : '各课程进度'}</h4>
      ${courses.map((c,i) => `<button class="report-course" type="button" data-report-course="${i}">
        <strong>${esc(c.title)}</strong>
        <span>${en ? 'Studied' : '已学'} ${c.studiedTopics}/${c.totalTopics} · ${en ? 'Mastered' : '已掌握'} ${c.masteredTopics}</span>
        <b>${en ? 'Continue' : '继续学习'} · ${esc(c.resume?.topic?.title || c.nextTopic?.title || c.title)} ›</b>
      </button>`).join('')}
      ${lab?.submissions ? `<p>${en ? 'Independent checks' : '独立通过'} ${lab.independent || 0} · ${en ? 'Corrections' : '完成订正'} ${lab.corrected || 0}</p>` : ''}
      <div class="concept-actions">
        <button class="btn-solid" type="button" id="reportToMap">${en ? 'Knowledge map' : '查看知识图谱'}</button>
        ${appState.auth?.authenticated ? `<button class="btn-solid" type="button" id="reportMistakes">${en ? 'Review mistakes' : '回顾错题'}</button>` : ''}
      </div>`;
    body.querySelector('#reportMistakes')?.addEventListener('click', () => {
      closeSheet('reportSheet');
      setPracticeMode('mistakes', false);
      switchTab('practice');
    });
    body.querySelectorAll('[data-report-course]').forEach(btn => btn.onclick = () => {
      const course = courses[Number(btn.dataset.reportCourse)];
      closeSheet('reportSheet');
      if (course.resume?.practice && appState.courseId === course.id) {
        appState.choiceSession = null;
        return practiceTopic(course.resume.topic.id);
      }
      openCourseInChat(course.id);
    });
    body.querySelector('#reportToMap').onclick = () => {
      closeSheet('reportSheet');
      switchTab('home');
      $('homeGraphSection').scrollIntoView({ block: 'start' });
    };
  }

  /* ---------------- Tab 5: Account, Sync & Security ---------------- */
  function updateModelLabel() {
    const info = appState.auth?.personalModel;
    if (!info) return;
    const en = appState.lang === 'en';
    $('modelValue').textContent = info.model || (info.deviceProvider ? (en ? 'Device' : '本机') : info.cloudProvider ? (en ? 'Cloud' : '云端')
      : info.required ? (en ? 'Set up' : '待配置') : (en ? 'Site model' : '站点模型'));
  }

  function renderAccount() {
    updateModelLabel();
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
    const en = appState.lang === 'en';
    const uid = appState.uid;
    $('secSessionsList').textContent = en ? 'Loading…' : '正在加载…';
    $('secAuditList').replaceChildren();
    openSheet('securitySheet');
    const res = await Api.request('/api/account/security');
    if (uid !== appState.uid || !appState.auth?.authenticated) return;
    if (!res.ok || !res.data) {
      $('secSessionsList').textContent = en ? 'Could not load devices.' : '无法加载设备，请稍后重试';
      return;
    }
    const sessions = res.data.sessions || [];
    $('secSessionsList').innerHTML = sessions.length
      ? sessions.map((s) => `<div class="device-row">
          <div><strong>${esc(s.deviceName || 'Device')}</strong><small>${esc(new Date(s.lastSeenAt).toLocaleString())}</small></div>
          ${s.isCurrent ? `<span class="tag-pill">${en ? 'This device' : '当前设备'}</span>` : `<button class="text-action-btn" type="button" data-revoke-sid="${esc(s.sessionId)}">${en ? 'Sign out' : '下线'}</button>`}
        </div>`).join('')
      : '<p class="muted-empty">暂无设备记录</p>';
    $('secSessionsList').querySelectorAll('[data-revoke-sid]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        const result = await Api.request('/api/account/sessions/revoke', { method: 'POST', body: { sessionId: btn.dataset.revokeSid } });
        btn.disabled = false;
        if (!result.ok) return showToast(en ? 'Sign out failed' : '设备下线失败，请重试');
        showToast(en ? 'Device signed out' : '设备已下线');
        openSecuritySheet();
      });
    });
    const logs = res.data.auditLogs || [];
    const actions = {
      login_success: '登录成功', login_failed: '登录失败', login_locked: '登录已锁定', oauth_login: '第三方登录',
      account_registered: '注册账号', password_changed: '已修改密码', password_reset: '已重置密码',
      password_change_denied: '修改密码失败', session_revoked: '设备下线', sessions_revoked_bulk: '多台设备下线',
      sync_conflict_resolved: '同步冲突已解决', sync_backup_imported: '已导入备份', sync_local_adopted: '已导入本地数据',
    };
    $('secAuditList').innerHTML = logs.slice(0, 8).map((l) => `<div class="audit-row"><span>${esc((!en && actions[l.action]) || l.action.replaceAll('_', ' '))}</span><small>${esc(new Date(l.createdAt).toLocaleString())}</small></div>`).join('') || '<p class="muted-empty">暂无安全日志</p>';
  }

  /* ---------------- Event Wiring ---------------- */
  function bindEvents() {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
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
      showPreview();
    });
    $('authServerPill').addEventListener('click', () => openSheet('serverSheet'));
    $('authLangPill').addEventListener('click', async () => {
      appState.lang = appState.lang === 'en' ? 'zh' : 'en';
      await Api.setLang(appState.lang);
      applyLocalization();
      setAuthView(appState.authScreen.view);
    });

    $('authLoginForm').addEventListener('submit', handleLoginSubmit);
    document.querySelectorAll('[data-oauth-provider]').forEach(button => button.addEventListener('click', () => handleSocialLogin(button.dataset.oauthProvider)));
    $('authSocialCancel').addEventListener('click', () => socialController?.abort());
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
      await Sync.configure(null);
      await Api.setServerUrl(probe.origin);
      box.className = 'probe-status ok';
      box.textContent = (appState.lang === 'en' ? 'Connected: ' : '已连接：') + probe.origin;
      setTimeout(async () => {
        location.reload();
      }, 450);
    });

    // Home actions
    $('guestSignInBtn').addEventListener('click', () => openAuthScreen('login'));
    $('homeReportBtn').addEventListener('click', openReportSheet);
    $('homeReportLinkBtn').addEventListener('click', openReportSheet);
    $('homeSyncChip').addEventListener('click', () => appState.auth?.authenticated ? Sync.syncNow() : openAuthScreen('login'));
    $('homeContinueBtn').addEventListener('click', () => {
      const courses = appState.homeData?.courses || [];
      const active = courses.find(c => c.resume);
      if (active?.resume.practice) {
        appState.choiceSession = null;
        return practiceTopic(active.resume.topic.id);
      }
      openCourseInChat((courses.find(c => c.id === appState.courseId) || courses[0])?.id || appState.courseId);
    });
    $('guestChatLogin').addEventListener('click', () => openAuthScreen('login'));
    $('guestChatPractice').addEventListener('click', () => switchTab('practice'));
    $('homeOpenCourseDrawerBtn').addEventListener('click', openCourseDrawer);
    $('quickDiagnosticBtn').addEventListener('click', () => { switchTab('practice'); setPracticeMode('coding'); });
    $('quickUploadBtn').addEventListener('click', () => openSheet('uploadSheet'));
    $('homeOpenGraphBtn').addEventListener('click', () => {
      $('homeGraphSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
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
      if (!appState.auth?.authenticated) return openAuthScreen('login');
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
      if (appState.streaming) return;
      const res = await Api.request('/api/conversations', { method: 'POST', body: { sessionId: appState.sessionId } });
      if (!res.ok || !res.data?.id) {
        showToast(appState.lang === 'en' ? 'Could not start a chat' : '新建对话失败，请重试');
        return;
      }
      appState.sessionId = res.data.id;
      appState.conversations.unshift({ id: res.data.id, lastAt: new Date().toISOString() });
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
      btn.addEventListener('click', () => {
        if (btn === $('chatStarterPrompts').children[1]) practiceTopic(appState.activeKpId);
        else sendChatMessage(btn.dataset.prompt);
      });
    });
    // Keep the send target in place until click, even when hiding the keyboard reflows the composer.
    for (const id of ['chatSendBtn', 'skillPicker', 'activeSkill']) $(id).addEventListener('mousedown', (event) => {
      if (document.activeElement === $('chatInput')) event.preventDefault();
    });
    $('chatSendBtn').addEventListener('click', () => sendChatMessage());
    // The software keyboard can shrink the visual viewport without resizing the page.
    const input = $('chatInput'), stream = $('chatMessages'), viewport = window.visualViewport;
    stream.addEventListener('mousedown', event => {
      if (document.activeElement === input && event.target.closest('button')) event.preventDefault();
    });
    let restHeight = window.innerHeight, keyboardSeen = false, pinned = true;
    const rememberScroll = () => { pinned = stream.scrollHeight - stream.clientHeight - stream.scrollTop < 48; };
    function sizeChat() {
      const focused = document.activeElement === input && appState.activeTab === 'chat';
      const height = viewport?.height || window.innerHeight;
      const shrunk = restHeight - height > 110;
      if (!focused) {
        if (!shrunk) restHeight = window.innerHeight;
        keyboardSeen = false;
      } else if (shrunk) keyboardSeen = true;
      const typing = focused && (!keyboardSeen || shrunk) && (viewport?.scale || 1) <= 1.05;
      const shell = $('appShell');
      shell.classList.toggle('chat-typing', typing);
      if (typing) {
        shell.style.setProperty('--chat-height', height + 'px');
        shell.style.setProperty('--chat-top', (viewport?.offsetTop || 0) + 'px');
      }
      if (pinned && appState.activeTab === 'chat') stream.scrollTop = stream.scrollHeight;
    }
    input.addEventListener('focus', () => { restHeight = Math.max(restHeight,window.innerHeight); rememberScroll(); sizeChat(); });
    input.addEventListener('blur', sizeChat);
    $('chatDismiss').onclick = () => input.blur();
    stream.addEventListener('scroll', rememberScroll, {passive:true});
    window.addEventListener('resize', sizeChat);
    viewport?.addEventListener('resize', sizeChat);
    viewport?.addEventListener('scroll', sizeChat);
    $('chatInput').addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChatMessage(); }
    });
    $('chatInput').addEventListener('input', () => {
      const el = $('chatInput');
      el.style.height = 'auto';
      el.style.height = Math.min(el.scrollHeight, 112) + 'px';
      if (pinned) stream.scrollTop = stream.scrollHeight;
    });

    // Practice actions
    document.querySelectorAll('#practiceModeBar .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => setPracticeMode(btn.dataset.practiceMode));
    });
    $('choiceKpSelect').addEventListener('change', () => {
      appState.activeKpId = $('choiceKpSelect').value;
      loadChoiceQuiz();
    });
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
        ed.dispatchEvent(new Event('input'));
      });
    });
    $('labCodeEditor')?.addEventListener('input', () => {
      const gutter = $('labCodeGutter');
      if (!gutter) return;
      const count = Math.max(7, $('labCodeEditor').value.split('\n').length);
      gutter.innerHTML = Array.from({ length: count }, (_, i) => i + 1).join('<br/>');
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
    $('accountAuthBtn').addEventListener('click', () => appState.auth?.authenticated ? openReportSheet() : openAuthScreen('login'));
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
    $('rowModel').addEventListener('click', () => EduStart.model());
    $('rowTour').addEventListener('click', () => EduStart.tour());
    $('rowLanguage').addEventListener('click', async () => {
      appState.lang = appState.lang === 'en' ? 'zh' : 'en';
      await Api.setLang(appState.lang);
      applyLocalization();
      renderMobilePlanner();
      await Promise.all([loadHome(), loadCourseData(), loadGraph()]);
    });
    $('rowLogout').addEventListener('click', async () => {
      await Api.request('/api/auth/logout', { method: 'POST', body: {} }).catch(() => {});
      await Api.setSessionToken('');
      appState.guestMode = false;
      await Sync.configure(null);
      if (!Api.getState().native) localStorage.removeItem('eduowl_uid');
      location.reload();
    });

    const THEMES = new Set(['ocean', 'sage', 'amber', 'iris', 'midnight']);
    const plannerKey = () => deviceKey('planner');
    const plannerOwner = () => plannerKey() + ':' + (appState.auth?.currentSessionId || '');
    const plannerUrl = () => '/api/study-planner?uid=' + encodeURIComponent(appState.uid || 'default') + '&today=' + fmtDateKey();
    let plannerRevision = 0;
    const plannerState = { planner: null, stats: null, selectedDate: '' };

    function fmtDateKey(d = new Date()) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }

    function applyMobileTheme(theme, { sync = true } = {}) {
      const next = THEMES.has(theme) ? theme : 'ocean';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('edupilot_theme', next); } catch (_) {}
      document.querySelectorAll('[data-mobile-theme]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.mobileTheme === next);
      });
      if (sync && appState.auth?.authenticated) {
        const now = Date.now();
        Sync.enqueue('preferences', 'ui', {
          theme: next,
          fieldUpdatedAt: { theme: now },
          updatedAt: new Date(now).toISOString(),
        }).catch(() => {});
      }
    }

    function computeLocalPlannerStats(planner) {
      const today = new Date();
      const todayKey = fmtDateKey(today);
      const studyDays = planner?.studyDays || {};
      const tasks = Array.isArray(planner?.tasks) ? planner.tasks : [];
      const activeSet = new Set(Object.keys(studyDays).filter((k) => studyDays[k]?.checkedIn || studyDays[k]?.minutes > 0));
      tasks.forEach((t) => { if (!t.deleted && t.done && t.date) activeSet.add(t.date); });
      let currentStreak = 0;
      const cur = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      if (!activeSet.has(todayKey)) cur.setDate(cur.getDate() - 1);
      while (activeSet.has(fmtDateKey(cur))) {
        currentStreak += 1;
        cur.setDate(cur.getDate() - 1);
      }
      const dow = today.getDay();
      const mondayOffset = dow === 0 ? -6 : 1 - dow;
      const weekStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() + mondayOffset);
      const wdNames = ['日', '一', '二', '三', '四', '五', '六'];
      const weekDays = [];
      for (let i = 0; i < 7; i += 1) {
        const d = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + i);
        const dk = fmtDateKey(d);
        const dayTasks = tasks.filter((t) => !t.deleted && t.date === dk);
        weekDays.push({
          date: dk,
          dayNum: d.getDate(),
          weekdayZh: wdNames[d.getDay()],
          isToday: dk === todayKey,
          checkedIn: activeSet.has(dk),
          taskCount: dayTasks.length,
        });
      }
      const heatmap28 = [];
      for (let i = 27; i >= 0; i -= 1) {
        const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
        const dk = fmtDateKey(d);
        const mins = studyDays[dk]?.minutes || 0;
        const active = activeSet.has(dk);
        const level = !active ? 0 : (mins >= (planner.dailyGoalMinutes || 45) ? 3 : (mins >= 20 ? 2 : 1));
        heatmap28.push({ date: dk, minutes: mins, active, level });
      }
      return {
        currentStreak,
        totalStudyDays: activeSet.size,
        todayKey,
        todayMinutes: studyDays[todayKey]?.minutes || 0,
        todayCheckedIn: activeSet.has(todayKey),
        dailyGoalMinutes: planner?.dailyGoalMinutes || 45,
        weekDays,
        heatmap28,
      };
    }

    function readLocalPlanner() {
      try {
        const raw = JSON.parse(localStorage.getItem(plannerKey()) || 'null');
        if (raw && typeof raw === 'object') return raw;
      } catch (_) {}
      return { dailyGoalMinutes: 45, studyDays: {}, tasks: [], updatedAt: new Date().toISOString() };
    }

    function writeLocalPlanner(planner) {
      try { localStorage.setItem(plannerKey(), JSON.stringify(planner)); } catch (_) {}
    }

    function renderMobilePlanner() {
      const planner = plannerState.planner || readLocalPlanner();
      const stats = plannerState.stats || computeLocalPlannerStats(planner);
      const selDate = plannerState.selectedDate || stats.todayKey;

      updateMobileTimerDisplay();
      const en = appState.lang === 'en';
      const weekEl = $('homeWeekStrip');
      if (weekEl) {
        weekEl.innerHTML = (stats.weekDays || []).map((w,i) => `
          <button type="button" class="week-pill ${w.date === selDate ? 'active' : ''}" data-mob-plan-date="${esc(w.date)}">
            <span class="week-pill-name">${en ? 'MTWTFSS'[i] : esc(w.weekdayZh)}</span>
            <span class="week-pill-num">${w.dayNum}</span>
            <span class="week-pill-dot ${w.checkedIn ? 'on' : (w.taskCount > 0 ? 'has-task' : '')}"></span>
          </button>
        `).join('');
        weekEl.querySelectorAll('[data-mob-plan-date]').forEach((b) => {
          b.addEventListener('click', () => {
            plannerState.selectedDate = b.getAttribute('data-mob-plan-date');
            renderMobilePlanner();
          });
        });
      }

      const listEl = $('homePlannerList');
      if (listEl) {
        const dayTasks = (planner.tasks || [])
          .filter((t) => !t.deleted && t.date === selDate)
          .sort((a, b) => String(a.startTime || '').localeCompare(String(b.startTime || '')));
        if (!dayTasks.length) {
          listEl.innerHTML = `<div class="planner-empty-line">${en ? 'No plans for this day' : '这一天还没有学习安排'}</div>`;
        } else {
          listEl.innerHTML = dayTasks.map((t) => `
            <div class="plan-task-row ${t.done ? 'done' : ''}">
              <div class="plan-time"><span>${esc(t.startTime || '19:30')}</span><small>${Number(t.durationMin) || 30}m</small></div>
              <div class="plan-task-main">
                <span class="plan-task-title">${esc(t.title)}</span>
                <span class="plan-task-meta">${i18n[appState.lang][t.tag === 'review' ? 'planReview' : t.tag === 'practice' ? 'planPractice' : 'planLearn']}</span>
              </div>
              <button type="button" class="plan-check ${t.done ? 'checked' : ''}" data-mob-toggle-task="${esc(t.id)}" aria-label="${en ? 'Complete task' : '完成任务'}">${t.done ? '✓' : ''}</button>
            </div>
          `).join('');
          listEl.querySelectorAll('[data-mob-toggle-task]').forEach((btn) => {
            btn.addEventListener('click', () => toggleMobileTask(btn.getAttribute('data-mob-toggle-task')));
          });
        }
      }

      if ($('accTotalDaysVal')) $('accTotalDaysVal').textContent = String(stats.totalStudyDays || 0);
      if ($('accMasteredVal')) $('accMasteredVal').textContent = String(appState.homeData?.summary?.masteredTopics || 0);
      const goalPct = Math.min(100, Math.round(((stats.todayMinutes || 0) / Math.max(10, stats.dailyGoalMinutes || 45)) * 100));
      if ($('accGoalPct')) $('accGoalPct').textContent = `${goalPct}%`;
      if ($('accGoalBar')) $('accGoalBar').style.width = `${goalPct}%`;
      const month = EduHomeShare.monthData(planner);
      const checked = month.days.some(day => day.today && day.active);
      for (const btn of [$('accCheckInBtn'),$('homeCheckInBtn')]) {
        btn.textContent = checked ? (en?'✓ Checked in':'✓ 今日已打卡') : (en?'Check in':'今日打卡');
        btn.disabled = checked;
      }
      $('homeMonth').querySelector('summary').textContent = en ? 'Study calendar' : '打卡日历';
      $('homeStreakDays').textContent = $('accStreakVal').textContent = month.streak;
      $('homeStreakDays').nextElementSibling.textContent = en && month.streak === 1 ? 'day' : t('daysUnit');
      $('accGoalText').textContent = (en?'Today ':'今日专注 ') + (stats.todayMinutes || 0) + ' / ' + (stats.dailyGoalMinutes || 45) + ' min';
      for(const id of ['accHeatmapGrid','homeCalendar']) EduHomeShare.calendar($(id),planner,en,openPoster);
    }

    async function loadMobilePlanner() {
      const revision = ++plannerRevision;
      const owner = plannerOwner();
      const local = readLocalPlanner();
      if (plannerState.owner !== owner || plannerState.selectedDate === plannerState.stats?.todayKey) plannerState.selectedDate = '';
      plannerState.owner = owner;
      plannerState.planner = local;
      plannerState.stats = computeLocalPlannerStats(local);
      if (!plannerState.selectedDate) plannerState.selectedDate = plannerState.stats.todayKey;
      renderMobilePlanner();

      if (appState.auth?.authenticated && Api.getState().serverUrl && navigator.onLine !== false) {
        const res = await Api.request(plannerUrl()).catch(() => null);
        if (owner !== plannerOwner() || revision !== plannerRevision) return;
        if (res?.ok && res.data?.ok && res.data.planner) {
          plannerState.planner = res.data.planner;
          plannerState.stats = res.data.stats || computeLocalPlannerStats(res.data.planner);
          writeLocalPlanner(res.data.planner);
          renderMobilePlanner();
        }
      }
    }

    async function saveMobilePlanner(nextPlanner) {
      const owner = plannerOwner();
      const revision = ++plannerRevision;
      plannerState.planner = nextPlanner;
      plannerState.stats = computeLocalPlannerStats(nextPlanner);
      writeLocalPlanner(nextPlanner);
      renderMobilePlanner();
      if (!appState.auth?.authenticated) return;
      if (Api.getState().serverUrl && navigator.onLine !== false) {
        const res = await Api.request(plannerUrl(), {
          method: 'PUT', body: { ...nextPlanner, replace: false },
        }).catch(() => null);
        if (owner !== plannerOwner()) return;
        if (res?.ok && res.data?.ok && res.data.planner) {
          if (revision === plannerRevision) {
            plannerState.planner = res.data.planner;
            plannerState.stats = res.data.stats;
            writeLocalPlanner(res.data.planner);
            renderMobilePlanner();
          }
          return;
        }
      }
      if (revision === plannerRevision) await Sync.enqueue('preferences', 'study_planner', nextPlanner);
    }

    async function toggleMobileTask(taskId) {
      const planner = plannerState.planner || readLocalPlanner();
      const now = Date.now();
      const tasks = (planner.tasks || []).map((t) => (t.id === taskId ? { ...t, done: !t.done, updatedAt: now } : t));
      await saveMobilePlanner({ ...planner, tasks, updatedAt: new Date(now).toISOString() });
    }

    async function checkInMobileToday() {
      const owner = plannerOwner();
      ++plannerRevision;
      const button = $('homeCheckInBtn').getClientRects().length ? $('homeCheckInBtn') : $('accCheckInBtn');
      const en = appState.lang === 'en';
      $('homeCheckInBtn').disabled = $('accCheckInBtn').disabled = true;
      const res = await Api.request('/api/study-planner/checkin', {
        method:'POST', body:{uid:appState.uid || 'default', date:fmtDateKey(), minutes:0}
      }).catch(()=>null);
      if (owner !== plannerOwner()) return;
      if (res?.ok && res.data?.planner) {
        plannerState.planner = res.data.planner;
        plannerState.stats = res.data.stats;
        writeLocalPlanner(res.data.planner);
        $('homeMonth').open = true;
        if (res.data.stats.todayCheckedIn) EduHomeShare.celebrate(button);
        showToast(en?'Checked in for today':'已点亮今天的学习记录');
      } else showToast(en?'Not saved. Check your connection.':'未能打卡，请检查网络再试。');
      renderMobilePlanner();
    }

    document.querySelectorAll('[data-mobile-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyMobileTheme(btn.dataset.mobileTheme, { sync: true });
        showToast('主题配色已切换');
      });
    });
    $('homeCheckInBtn')?.addEventListener('click', checkInMobileToday);
    $('accCheckInBtn')?.addEventListener('click', checkInMobileToday);
    $('accOpenPlannerBtn')?.addEventListener('click', () => switchTab('home'));
    $('homeAddPlanBtn')?.addEventListener('click', () => {
      if ($('plannerDateInput')) $('plannerDateInput').value = plannerState.selectedDate || fmtDateKey(new Date());
      openSheet('plannerSheet');
    });
    $('plannerSaveBtn')?.addEventListener('click', async () => {
      const owner = plannerOwner();
      const title = ($('plannerTitleInput')?.value || '').trim();
      if (!title) { showToast(appState.lang === 'en' ? 'Enter a topic' : '请输入学习内容'); return; }
      const date = $('plannerDateInput')?.value || plannerState.selectedDate || fmtDateKey(new Date());
      const startTime = $('plannerTimeInput')?.value || '19:30';
      const durationMin = Number($('plannerDurationSelect')?.value || 30);
      const tag = $('plannerTagSelect')?.value || 'learn';
      const planner = plannerState.planner || readLocalPlanner();
      const now = Date.now();
      const tasks = [...(planner.tasks || []), {
        id: 'plan-' + now.toString(36) + '-' + Math.random().toString(36).slice(2, 6),
        date,
        startTime,
        durationMin,
        title,
        tag,
        done: false,
        deleted: false,
        updatedAt: now,
      }];
      plannerState.selectedDate = date;
      $('plannerSaveBtn').disabled = true;
      try { await saveMobilePlanner({ ...planner, tasks, updatedAt: new Date(now).toISOString() }); }
      finally { $('plannerSaveBtn').disabled = false; }
      if (owner !== plannerOwner()) return;
      if ($('plannerTitleInput')) $('plannerTitleInput').value = '';
      closeSheet('plannerSheet');
      showToast(appState.lang === 'en' ? 'Added to your calendar' : '已添加到日程规划');
    });

    const GOAL_STEPS = [15, 30, 45, 60, 90];
    const FONT_STEPS = ['small', 'medium', 'large'];

    function isAutoTrackEnabled() {
      try { return localStorage.getItem('edupilot_auto_track') !== '0'; } catch (_) { return true; }
    }

    function applyMobileFontSize(size, { sync = true } = {}) {
      const next = FONT_STEPS.includes(size) ? size : 'medium';
      document.body.classList.remove('font-small', 'font-large');
      if (next === 'small') document.body.classList.add('font-small');
      if (next === 'large') document.body.classList.add('font-large');
      try { localStorage.setItem('eduowl_font_size', next); } catch (_) {}
      if ($('fontSizeValue')) {
        const labels = appState.lang === 'en'
          ? { small: 'Small', medium: 'Medium', large: 'Large' }
          : { small: '小', medium: '标准', large: '大' };
        $('fontSizeValue').textContent = labels[next];
      }
      if (sync && appState.auth?.authenticated) {
        const now = Date.now();
        Sync.enqueue('preferences', 'ui', {
          fontSize: next,
          fieldUpdatedAt: { fontSize: now },
          updatedAt: new Date(now).toISOString(),
        }).catch(() => {});
      }
    }

    function updateMobileTimerDisplay() {
      const stats = plannerState.stats || computeLocalPlannerStats(plannerState.planner || readLocalPlanner());
      const mins = stats.todayMinutes || 0;
      const goal = stats.dailyGoalMinutes || 45;
      const auto = isAutoTrackEnabled();
      if ($('dailyGoalValue')) $('dailyGoalValue').textContent = appState.lang === 'en' ? `${goal} min` : `${goal} 分钟`;
      if ($('autoTrackSwitch')) $('autoTrackSwitch').checked = auto;
      if ($('homeLiveTimerPill')) {
        $('homeLiveTimerPill').textContent = appState.lang === 'en'
          ? `Today ${mins} min · ${auto ? 'Auto-tracking' : 'Paused'}`
          : `今日专注 ${mins} / ${goal} 分钟`;
      }
    }

    $('chatAttachBtn')?.addEventListener('click', () => openSheet('uploadSheet'));

    $('rowDailyGoal')?.addEventListener('click', async () => {
      const planner = plannerState.planner || readLocalPlanner();
      const cur = Number(planner.dailyGoalMinutes) || 45;
      const nextGoal = GOAL_STEPS[(GOAL_STEPS.indexOf(cur) + 1) % GOAL_STEPS.length];
      await saveMobilePlanner({ ...planner, dailyGoalMinutes: nextGoal, updatedAt: new Date().toISOString() });
      updateMobileTimerDisplay();
      showToast(appState.lang === 'en' ? `Daily goal: ${nextGoal} min` : `每日学习目标已设为 ${nextGoal} 分钟`);
    });

    $('autoTrackSwitch')?.addEventListener('change', (e) => {
      const enabled = Boolean(e.target.checked);
      try { localStorage.setItem('edupilot_auto_track', enabled ? '1' : '0'); } catch (_) {}
      updateMobileTimerDisplay();
      if (appState.auth?.authenticated) {
        const now = Date.now();
        Sync.enqueue('preferences', 'ui', {
          autoTrackMinutes: enabled,
          fieldUpdatedAt: { autoTrackMinutes: now },
          updatedAt: new Date(now).toISOString(),
        }).catch(() => {});
      }
      showToast(enabled ? '已开启后台自动记录学习时长' : '已暂停后台记录学习时长');
    });

    $('rowFontSize')?.addEventListener('click', () => {
      let cur = 'medium';
      try { cur = localStorage.getItem('eduowl_font_size') || 'medium'; } catch (_) {}
      const next = FONT_STEPS[(FONT_STEPS.indexOf(cur) + 1) % FONT_STEPS.length];
      applyMobileFontSize(next, { sync: true });
    });

    $('rowClearCache')?.addEventListener('click', () => {
      try { localStorage.removeItem('edupilot_guest_state_v1'); } catch (_) {}
      showToast(appState.lang === 'en' ? 'Local cache cleared' : '本地缓存已清理');
    });

    $('rowAbout')?.addEventListener('click', () => {
      showToast('Orikite v2.5.1 · 跨端同步智能学习向导');
    });

    window.addEventListener('edupilot-mobile-prefs-synced', (e) => {
      const p = e?.detail;
      if (!p) return;
      if (p.theme) applyMobileTheme(p.theme, { sync: false });
      if (p.fontSize) applyMobileFontSize(p.fontSize, { sync: false });
      if (p.autoTrackMinutes !== undefined) {
        try { localStorage.setItem('edupilot_auto_track', p.autoTrackMinutes ? '1' : '0'); } catch (_) {}
        updateMobileTimerDisplay();
      }
    });
    window.addEventListener('edupilot-mobile-planner-synced', () => {
      loadMobilePlanner().then(updateMobileTimerDisplay);
    });

    try { applyMobileTheme(localStorage.getItem('edupilot_theme') || 'ocean', { sync: false }); } catch (_) { applyMobileTheme('ocean', { sync: false }); }
    try { applyMobileFontSize(localStorage.getItem('eduowl_font_size') || 'medium', { sync: false }); } catch (_) { applyMobileFontSize('medium', { sync: false }); }

    // 90s idle-aware active study time tracker (flushes +1 min increments)
    let mobLastActive = Date.now();
    let mobSecAcc = 0;
    let mobPendingMin = 0;
    let mobTicks = 0;
    const markMobActive = () => { mobLastActive = Date.now(); };
    for (const evt of ['pointerdown', 'touchstart', 'keydown', 'scroll', 'input']) {
      window.addEventListener(evt, markMobActive, { passive: true });
    }

    async function flushMobileActivity() {
      if (!appState.auth?.authenticated || mobPendingMin <= 0 || !isAutoTrackEnabled()) return;
      const delta = Math.min(30, mobPendingMin);
      mobPendingMin -= delta;
      const todayKey = fmtDateKey(new Date());
      if (appState.auth?.authenticated && Api.getState().serverUrl && navigator.onLine !== false) {
        const owner = plannerOwner();
        const revision = plannerRevision;
        const res = await Api.request('/api/study-planner/activity', {
          method: 'POST',
          body: { uid: appState.uid || 'default', date: todayKey, deltaMinutes: delta },
        }).catch(() => null);
        if (owner !== plannerOwner() || revision !== plannerRevision) return;
        if (res?.ok && res.data?.ok && res.data.planner) {
          plannerState.planner = res.data.planner;
          plannerState.stats = res.data.stats;
          writeLocalPlanner(res.data.planner);
          renderMobilePlanner();
          updateMobileTimerDisplay();
          return;
        }
      }
      const planner = plannerState.planner || readLocalPlanner();
      const prev = planner.studyDays?.[todayKey] || { minutes: 0, sessions: 0, checkedIn: false };
      const next = {
        ...planner,
        studyDays: {
          ...(planner.studyDays || {}),
          [todayKey]: {
            minutes: Math.min(1440, (prev.minutes || 0) + delta),
            sessions: Math.max(1, prev.sessions || 0),
            checkedIn: true,
            updatedAt: Date.now(),
          },
        },
        updatedAt: new Date().toISOString(),
      };
      plannerState.planner = next;
      plannerState.stats = computeLocalPlannerStats(next);
      writeLocalPlanner(next);
      Sync.enqueue('preferences', 'study_planner', next).catch(() => {});
      renderMobilePlanner();
      updateMobileTimerDisplay();
    }

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushMobileActivity();
      else markMobActive();
    });

    setInterval(() => {
      if (!isAutoTrackEnabled() || document.visibilityState !== 'visible') return;
      if (Date.now() - mobLastActive > 90 * 1000) return;
      mobSecAcc += 30;
      if (mobSecAcc >= 60) {
        const m = Math.floor(mobSecAcc / 60);
        mobSecAcc -= m * 60;
        mobPendingMin += m;
      }
      mobTicks += 1;
      if (mobTicks >= 4 && mobPendingMin > 0) {
        mobTicks = 0;
        flushMobileActivity();
      }
    }, 30 * 1000);

    // Preview and exported image use the same rendered canvas.
    const shareState = { theme:'aurora', motto:'', revision:0, blob:null };
    async function populateSharePoster() {
      const revision = ++shareState.revision;
      const en = appState.lang === 'en';
      const host = $('sharePosterCard');
      shareState.blob = null;
      $('shareSavePngBtn').disabled = $('shareNativeBtn').disabled = true;
      try {
        const courses = appState.homeData?.courses || [];
        const ordered = [...courses].sort((a,b)=>Number(b.id===appState.courseId)-Number(a.id===appState.courseId));
        const snapshot = EduHomeShare.buildSnapshot(appState.homeData,{
          courseIds:ordered.map(c=>c.id), lang:appState.lang, theme:shareState.theme, motto:shareState.motto,
          planner:plannerState.planner, showName:$('shareName').checked
        });
        const {canvas,blob} = await EduHomeShare.render(snapshot);
        if (revision !== shareState.revision) return;
        host.replaceChildren(canvas);
        shareState.blob = blob;
        $('shareSavePngBtn').disabled = $('shareNativeBtn').disabled = false;
      } catch {
        if (revision === shareState.revision) host.textContent=en?'Unable to create your poster. Reopen to retry.':'海报未能生成，请重新打开重试。';
      }
    }

    function openPoster() {
      const en = appState.lang === 'en';
      $('sharePosterCard').textContent = en?'Creating your poster…':'正在生成海报…';
      $('shareNameLabel').textContent=en?'Show my nickname':'显示我的昵称';
      $('shareMottoInput').placeholder=en?'Add a message (optional)':'写一句分享寄语（可选）';
      $('shareSavePngBtn').textContent=en?'Save image':'保存高清海报';
      $('shareNativeBtn').textContent=en?'Share':'分享海报';
      $('shareMottoChips').hidden=en;
      $('shareCardSheet').querySelector('.sheet-close').textContent=en?'Close':'关闭';
      document.querySelectorAll('[data-poster-pick]').forEach(btn=>{
        const theme=EduHomeShare.THEMES.find(t=>t.id===btn.dataset.posterPick);
        btn.lastElementChild.textContent=en?theme.nameEn:theme.nameZh;
        btn.firstElementChild.style.background=theme.swatch;
      });
      openSheet('shareCardSheet');
      populateSharePoster();
    }
    $('openShareCardBtn')?.addEventListener('click',openPoster);
    $('shareName').onchange = populateSharePoster;
    let mottoDelay;
    function updateMotto() {
      shareState.motto = $('shareMottoInput').value;
      clearTimeout(mottoDelay);
      $('shareSavePngBtn').disabled = $('shareNativeBtn').disabled = true;
      mottoDelay = setTimeout(populateSharePoster,180);
    }

    document.querySelectorAll('[data-poster-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        shareState.theme = btn.dataset.posterPick;
        document.querySelectorAll('[data-poster-pick]').forEach((b) => b.classList.toggle('active', b === btn));
        populateSharePoster();
      });
    });
    $('shareMottoInput').addEventListener('input',updateMotto);
    document.querySelectorAll('[data-motto]').forEach(btn => btn.onclick = () => {
      $('shareMottoInput').value=btn.dataset.motto;
      updateMotto();
    });
    $('shareSavePngBtn')?.addEventListener('click', async () => {
      const blob = shareState.blob;
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `edupilot-study-card-${Date.now()}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(appState.lang==='en'?'Download started':'已开始下载海报');
    });
    $('shareNativeBtn')?.addEventListener('click', async () => {
      const blob = shareState.blob;
      if (!blob) return;
      const file = new File([blob], 'edupilot-study-card.png', { type: 'image/png' });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ title: '我的 Orikite 学习分享', text: shareState.motto, files: [file] });
          return;
        } catch (_) {}
      }
      $('shareSavePngBtn')?.click();
    });

    // Floating Bounded Practice Assistant (Anti-Spoiler Pre-Submit + Scope Guard)
    let helperState = { history: [], busy: false };

    function getActivePracticeContext() {
      const mode = appState.practiceMode || 'choice';
      if (mode === 'coding') {
        const resultText = $('labResultContent')?.textContent || '';
        const submitted = Boolean(resultText && !/提交代码后|Submit your code/.test(resultText));
        return {
          mode: 'coding',
          question: `${$('labProblemTitle')?.textContent || ''}\n${$('labProblemDesc')?.textContent || ''}`.trim(),
          userCode: $('labCodeEditor')?.value || '',
          submitted,
        };
      }
      if (mode === 'mistakes') {
        const firstM = (appState.mistakes || [])[0];
        return {
          mode: 'mistakes',
          question: firstM ? (firstM.question || firstM.prompt || '') : '错题回顾',
          submitted: true,
        };
      }
      const q = (appState.choiceQuestions || [])[appState.choiceIndex];
      return {
        mode: 'choice',
        question: q?.question || q?.q || $('choiceStage')?.textContent?.slice(0, 180) || '当前选择题',
        options: q?.options || [],
        submitted: Boolean(appState.choiceAnswered),
      };
    }

    function renderHelperMessages() {
      const box = $('helperMessages');
      if (!box) return;
      if (!helperState.history.length) {
        box.innerHTML = `<div class="helper-bubble assistant">${appState.lang === 'en'
          ? 'I stay focused on your current exercise. Before you submit, I will guide you with hints without spoiling the answer.'
          : '这道题卡在哪里？答题前可以先要一点提示，提交后可以一起分析答案。'}</div>`;
        return;
      }
      box.innerHTML = helperState.history.map((m) => `<div class="helper-bubble ${m.role}">${esc(m.content)}</div>`).join('');
      box.scrollTop = box.scrollHeight;
    }

    async function askPracticeHelper(msg) {
      const text = String(msg || '').trim();
      if (!text || helperState.busy) return;
      if (EduStart.needsKey()) {
        $('helperInput').value = text;
        return EduStart.model();
      }
      const request = helperState;
      helperState.busy = true;
      helperState.history.push({ role: 'user', content: text });
      renderHelperMessages();

      const ctx = getActivePracticeContext();
      let reply = '';
      let spoilerProtected = !ctx.submitted;

      if (appState.auth?.authenticated && Api.getState().serverUrl && navigator.onLine !== false) {
        const res = await Api.request('/api/practice/assistant', {
          method: 'POST',
          body: { ...ctx, message: text, history: helperState.history.slice(-6), lang: appState.lang },
        }).catch(() => null);
        if (res?.ok && res.data?.reply) {
          reply = res.data.reply;
          spoilerProtected = Boolean(res.data?.boundary?.spoilerProtected);
        }
      }

      if (!reply) {
        if (!ctx.submitted && /(?:直接|答案|选哪个|完整代码)/.test(text)) {
          reply = '提交前我不能直接剧透答案哦。建议先代入最小边界输入走一遍逻辑，或用排除法逐项验证。';
        } else if (/(?:天气|笑话|故事|股票)/.test(text)) {
          reply = '我只负责解答当前练习题的思路与边界问题哦，先把这道题拿下吧！';
        } else {
          reply = ctx.submitted
            ? '你已完成提交，可以对照解析重点复盘状态边界与错因，再尝试一道同类迁移题巩固。'
            : '可以从两步排查：1）输入为空、0 或负数时分支是否完整；2）每条路径是否都有清晰返回值。';
        }
      }

      if (request !== helperState) return;
      helperState.history.push({ role: 'assistant', content: reply });
      if ($('helperBoundaryBadge')) {
        $('helperBoundaryBadge').textContent = spoilerProtected ? '思路提示' : '完整解析';
        $('helperBoundaryBadge').classList.toggle('unlocked', !spoilerProtected);
      }
      helperState.busy = false;
      renderHelperMessages();
    }

    $('practiceHelperFab')?.addEventListener('click', () => {
      const ctx = getActivePracticeContext();
      const key = JSON.stringify([appState.uid, appState.courseId, ctx.mode, ctx.question]);
      if (helperState.key !== key) {
        helperState = { key, history: [], busy: false };
        $('helperInput').value = '';
      }
      if ($('helperContextPill')) $('helperContextPill').textContent = `${ctx.mode === 'coding' ? '编程题' : (ctx.mode === 'mistakes' ? '错题回顾' : '选择题')} · ${String(ctx.question || '').slice(0, 38)}`;
      if ($('helperBoundaryBadge')) {
        $('helperBoundaryBadge').textContent = ctx.submitted ? '完整解析' : '思路提示';
        $('helperBoundaryBadge').classList.toggle('unlocked', ctx.submitted);
      }
      renderHelperMessages();
      openSheet('practiceHelperSheet');
    });
    document.querySelectorAll('[data-helper-q]').forEach((btn) => {
      btn.addEventListener('click', () => askPracticeHelper(btn.getAttribute('data-helper-q')));
    });
    $('helperSendBtn')?.addEventListener('click', () => {
      const inp = $('helperInput');
      if (!inp) return;
      const v = inp.value;
      inp.value = '';
      askPracticeHelper(v);
    });
    $('helperInput')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        $('helperSendBtn')?.click();
      }
    });


    loadGraph().catch(() => {});


    window.addEventListener('storage', e => {
      if (e.key === 'eduowl_uid' && e.oldValue !== e.newValue && !Api.getState().native) location.reload();
    });
    window.addEventListener('edupilot-mobile-sync-changed', renderAccount);
    window.addEventListener('edupilot-mobile-auth-expired', () => {
      location.reload();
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

    window.addEventListener('message', (e) => {
      if (e.origin !== location.origin || !e.data || typeof e.data !== 'object') return;
      if (e.data.type === 'sim-back') {
        const anySheet = [...document.querySelectorAll('.sheet-backdrop')].some((el) => !el.classList.contains('hidden'));
        if (anySheet) { closeAllSheets(); return; }
        if (!$('authSheet').classList.contains('hidden')) { closeAuthScreen(); return; }
        if (appState.activeTab !== 'home') { switchTab('home'); }
      } else if (e.data.type === 'sim-home') {
        closeAllSheets();
        if (!$('authSheet').classList.contains('hidden')) closeAuthScreen();
        switchTab('home');
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindEvents();
    document.querySelectorAll('.view:not(.active)').forEach(v => { v.inert = true; });
    bootstrapSession();
  });
})();
