/* Course-wide progress comes from the Python summary; sharing studio supports custom backgrounds & layouts. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const uid = localStorage.getItem('eduowl_uid') || ('learner-' + (crypto.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)));
  localStorage.setItem('eduowl_uid', uid);
  const state = {
    data: null, fresh: false, filter: 'all', moreSkills: false, loading: false, active: true,
    revision: 0, controller: null, shareRevision: 0, shareIds: new Set(), shareResult: null, previewUrl: null,
    shareTheme: 'aurora', shareAspect: 'portrait', shareMotto: '', customBgDataUrl: '', customScrim: 'dark',
  };
  const words = {
    zh: {
      eyebrow: 'MY LEARNING', title: '学习主页', myHome: '我的学习', greeting: '你好，{name}',
      intro: '把教材变成课程，把学习积累成看得见的进步。', openWorkspace: '学习空间',
      share: '学习海报', editName: '个人资料与画像', overview: '学习概览', activeCourses: '在学课程', studiedTopics: '已学知识点', masteredTopics: '复习通过',
      loading: '正在整理你的学习进度…', retry: '重新加载', loadError: '暂时无法更新学习主页，请重试。', refreshed: '学习主页已更新。',
      courseBusy: '当前对话正在处理中，完成后即可切换课程。',
      startLearning: '开始学习', next: '接着上次学', begin: '从这里开始', continue: '继续学习', openCourse: '打开课程',
      nextTopic: '下一步 · {topic}', allComplete: '这门课的复习已全部通过，随时可以回顾。', materialCourse: '围绕自己的材料提问，逐步建立理解。',
      noCoursesTitle: '从一份教材，开启新的学习', noCoursesNote: '导入自己的资料，或先试一道 Python 诊断题。',
      tryPractice: '做一道 Python 诊断题', tryPracticeNote: '运行、订正，再试一道新题', importMaterials: '带上自己的教材', importNote: '从一份 PDF，开始一门课程',
      myCourses: '我的课程', courseSummary: '{courses} 门课程 · {completed} 门已完成', details: '查看学习报告 ↗',
      allCourses: '全部', inProgress: '学习中', completed: '已完成', notStarted: '待开始', filterCourses: '筛选课程', searchCourses: '搜索课程',
      chapterCount: '{n} 个章节', noChapters: '素材问答', due: '{n} 个待复习', mastery: '已掌握', masteryCount: '已掌握 {n}/{total}',
      courseProgress: '{title}：已掌握 {n}/{total} 个知识点', noMatch: '没有找到符合条件的课程。', clearFilters: '查看全部课程',
      skillDomains: '我的技能领域', skillsNote: '从课程知识点开始，逐步积累自己的能力。', openGraph: '打开知识图谱 ↗',
      mastered: '已掌握', domainLearning: '学习中', skillsEmptyTitle: '你的技能，从下一次练习开始', skillsEmpty: '学习一门课、完成练习，这里会逐步出现你的技能领域。',
      skillsStart: '体验 Python 课程', showMore: '展开更多领域', showLess: '收起领域', extraSkills: '还有 {n} 个已掌握知识点',
      footer: '教材 · 练习 · 进度 · 你的知识网络', project: '项目主页 ↗',
      close: '关闭', nickname: '怎么称呼你？', saveName: '保存昵称', savingName: '正在保存…', nameError: '请输入 1–20 字的昵称。', saveError: '昵称暂时未能保存，请重试。', nameSaved: '昵称已更新。',
      shareTitle: '我的学习海报', bgTheme: '视觉风格与背景', uploadBg: '上传自定义背景图', clearBg: '移除背景图',
      scrimLabel: '文字叠加风格：', scrimDark: '深色遮罩', scrimLight: '浅色通透',
      aspectLabel: '卡片版式', aspectPortrait: '竖版海报', aspectLandscape: '横版名片', mottoLabel: '卡片寄语（可选）',
      selectCourses: '展示课程（最多 4 门）', showNickname: '显示我的昵称',
      shareHint: '海报展示本月学习日期，二维码仅打开 Orikite 主页。', generating: '正在生成学习名片…', previewAlt: '学习名片预览', systemShare: '系统分享', saveImage: '保存高清图片',
      selectOne: '请选择至少一门课程。', shareError: '图片暂时未能生成，请重试。', shareLimit: '最多选择 4 门课程。', saved: '图片已准备好保存。', shareSheetTitle: '我的 Orikite 学习名片', shareText: '和我一起，把教材变成课程，把学习积累成进步。', nativeError: '分享未能完成，可以保存图片后分享。',
      bgTooLarge: '图片格式不支持或加载失败，请选择 PNG / JPG / WebP。',
    },
    en: {
      eyebrow: 'MY LEARNING', title: 'Learning home', myHome: 'My learning', greeting: 'Hello, {name}',
      intro: 'Turn your materials into courses. Turn your learning into visible progress.', openWorkspace: 'Workspace',
      share: 'Share Card', editName: 'Profile & Portrait', overview: 'Learning overview', activeCourses: 'Courses in progress', studiedTopics: 'Topics studied', masteredTopics: 'Review checks passed',
      loading: 'Gathering your learning progress…', retry: 'Try again', loadError: 'Your learning home could not be updated. Please try again.', refreshed: 'Learning home updated.',
      courseBusy: 'The current conversation is still running. You can switch courses when it finishes.',
      startLearning: 'Start learning', next: 'PICK UP WHERE YOU LEFT OFF', begin: 'A PLACE TO BEGIN', continue: 'Continue', openCourse: 'Open course',
      nextTopic: 'Up next · {topic}', allComplete: 'All review checks in this course are complete. Come back for a refresher anytime.', materialCourse: 'Explore your own materials and build your understanding.',
      noCoursesTitle: 'Your next course starts with your materials', noCoursesNote: 'Import a document, or try a Python diagnostic exercise.',
      tryPractice: 'Try a Python diagnostic', tryPracticeNote: 'Run, refine, then try a fresh problem', importMaterials: 'Bring your own materials', importNote: 'Start a course from a PDF',
      myCourses: 'My courses', courseSummary: 'Total {courses} · Completed {completed}', details: 'Learning report ↗',
      allCourses: 'All', inProgress: 'In progress', completed: 'Completed', notStarted: 'Not started', filterCourses: 'Filter courses', searchCourses: 'Find a course',
      chapterCount: '{n} chapters', noChapters: 'Material Q&A', due: '{n} due for review', mastery: 'Mastered', masteryCount: '{n}/{total} mastered',
      courseProgress: '{title}: {n} of {total} topics mastered', noMatch: 'No courses match this search.', clearFilters: 'View all courses',
      skillDomains: 'My skill areas', skillsNote: 'Build your skills one course topic at a time.', openGraph: 'Knowledge graph ↗',
      mastered: 'Mastered', domainLearning: 'In progress', skillsEmptyTitle: 'Your next practice builds your next skill', skillsEmpty: 'Study a course and complete exercises to start seeing your skill areas here.',
      skillsStart: 'Explore the Python course', showMore: 'Show more areas', showLess: 'Show fewer areas', extraSkills: '{n} more mastered topics',
      footer: 'Materials · Practice · Progress · Your knowledge network', project: 'Project home ↗',
      close: 'Close', nickname: 'What should we call you?', saveName: 'Save name', savingName: 'Saving…', nameError: 'Enter a name of 1–20 characters.', saveError: 'Your name could not be saved. Please try again.', nameSaved: 'Name updated.',
      shareTitle: 'Design & Share Your Learning Card', bgTheme: 'Theme & Background', uploadBg: 'Upload background photo', clearBg: 'Remove photo',
      scrimLabel: 'Text overlay:', scrimDark: 'Dark scrim', scrimLight: 'Light frost',
      aspectLabel: 'Layout', aspectPortrait: 'Portrait Poster', aspectLandscape: 'Landscape Card', mottoLabel: 'Card Motto (optional)',
      selectCourses: 'Courses to show (up to 4)', showNickname: 'Show my name',
      shareHint: 'Includes your study dates this month. The QR code opens the Orikite homepage.', generating: 'Creating your learning card…', previewAlt: 'Learning card preview', systemShare: 'Share', saveImage: 'Save HD PNG',
      selectOne: 'Select at least one course.', shareError: 'The image could not be created. Please try again.', shareLimit: 'Choose up to 4 courses.', saved: 'Your image is ready to save.', shareSheetTitle: 'My Orikite learning card', shareText: 'Turn your materials into courses. Build visible learning progress with me.', nativeError: 'Sharing could not be completed. You can save the image and share it.',
      bgTooLarge: 'Unsupported image format. Choose PNG, JPG, or WebP.',
    },
  };
  const language = () => window.eduLanguage?.() === 'en' ? 'en' : 'zh';
  const tr = (key, args = {}) => Object.entries(args).reduce((text, [k, v]) => text.replaceAll('{' + k + '}', String(v)), words[language()][key] || key);
  const node = (tag, className, text) => { const el = document.createElement(tag); if (className) el.className = className; if (text != null) el.textContent = text; return el; };
  const localHref = href => { const url = new URL(href, location.origin); url.searchParams.set('lang', language()); return url.pathname + url.search; };
  const link = (label, href, className) => { const el = node('a', className, label); el.href = localHref(href); return el; };
  const number = value => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
  function announce(text) { $('homeAnnouncement').textContent = text; }
  function localize() {
    document.documentElement.lang = language() === 'en' ? 'en' : 'zh-CN';
    document.title = 'Orikite · ' + tr('title');
    document.querySelectorAll('[data-home]').forEach(el => { el.textContent = tr(el.dataset.home); });
    for (const attr of ['aria', 'alt']) document.querySelectorAll('[data-home-' + attr + ']').forEach(el => el.setAttribute(attr === 'aria' ? 'aria-label' : 'alt', tr(el.getAttribute('data-home-' + attr))));
    $('homeSearch').placeholder = tr('searchCourses');
    $('homeLanguage').textContent = language() === 'en' ? '中文' : 'EN';
    window.OrikiteLibrary?.shelf(document.querySelector('.discover'));
    renderShareThemes();
    window.applySettings?.();
  }
  async function request(url, options = {}) {
    const response = await (window.eduFetch || fetch)(url, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
    const data = await response.json();
    if (!response.ok || data.ok === false) throw Object.assign(new Error('request_failed'), { status: response.status });
    return data;
  }
  function clearShareResult() {
    state.shareRevision++;
    state.shareResult = null;
    if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
    state.previewUrl = null;
    $('homeShareImage').hidden = true;
    $('homeShareImage').removeAttribute('src');
    $('homeDownload').disabled = true;
    $('homeNativeShare').disabled = true;
    $('homeShareStatus').textContent = '';
  }
  function practiceHref(course, kp) {
    return '/choice.html?' + new URLSearchParams({ course, kp });
  }
  async function buildGuestHomeData() {
    const res = await (window.eduFetch || fetch)('/api/guest/catalog?lang=' + language());
    if (!res.ok) throw Object.assign(new Error('guest_failed'), { status: res.status });
    const cat = await res.json();
    const guestState = GuestPractice.read();
    const course = cat.course;
    const { topics: kps, studied: studiedTopics, mastered: masteredTopics, next } = GuestPractice.progress(course, cat.quizzes);
    const courseCard = {
      id: course.id,
      title: course.title,
      description: course.description,
      source: 'builtin',
      chapterCount: (course.chapters || []).length,
      totalTopics: kps.length,
      studiedTopics,
      masteredTopics,
      dueCount: 0,
      status: masteredTopics === kps.length && kps.length ? 'completed' : (studiedTopics > 0 ? 'learning' : 'not_started'),
      topics: kps,
      nextTopic: next ? { title: next.title, href: practiceHref(course.id, next.id) } : null,
      href: '/?course=' + encodeURIComponent(course.id),
    };
    return {
      ok: true,
      guestMode: true,
      profile: guestState.profile || { nickname: language() === 'en' ? 'Guest' : '体验用户', avatar: 'mist', bio: '' },
      summary: { activeCourses: studiedTopics > 0 ? 1 : 0, studiedTopics, masteredTopics, completedCourses: courseCard.status === 'completed' ? 1 : 0 },
      courses: [courseCard],
      domains: [],
    };
  }
  async function load() {
    if (!state.active) return;
    const revision = ++state.revision;
    state.controller?.abort();
    const controller = new AbortController(); state.controller = controller;
    state.loading = true;
    state.fresh = false;
    $('homeShare').disabled = true;
    $('homeError').hidden = true;
    if ($('homeShareDialog').open) { clearShareResult(); $('homeShareLoading').hidden = false; }
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const url = '/api/learning-home?uid=' + encodeURIComponent(uid) + '&lang=' + language();
      let data;
      try { data = await request(url, { signal: controller.signal }); }
      catch (error) {
        if (error.status === 401) {
          data = await buildGuestHomeData();
        } else if (error.status !== 409 || controller.signal.aborted) {
          throw error;
        } else {
          data = await request(url, { signal: controller.signal });
        }
      }
      if (revision !== state.revision || !state.active) return;
      document.querySelector('.home-shortcuts').hidden = Boolean(data.localOnlyTools || data.guestMode);
      if (data.localOnlyTools && !data.guestMode && data.courses.length) {
        const course = data.courses[0];
        const scope = uid + '@' + course.id;
        const params = new URLSearchParams({ sessionId: scope, lang: language() });
        const [snapshot, list] = await Promise.all([
          request('/api/course?' + params, { signal: controller.signal }),
          request('/api/conversations?' + params, { signal: controller.signal }),
        ]).catch(() => []);
        if (revision !== state.revision || !state.active) return;
        if (snapshot && list) course.resume = StudyResume.checkpoint(snapshot, list.conversations, scope);
      }
      state.data = data;
      state.fresh = true;
      state.loading = false;
      $('homeLoading').hidden = true;
      $('homeContent').hidden = false;
      $('homeShare').disabled = false;
      render();
      if ($('homeShareDialog').open) {
        const existing = new Set(data.courses.map(course => course.id));
        state.shareIds = new Set([...state.shareIds].filter(id => existing.has(id)));
        const log = await request('/api/study-planner?uid=' + encodeURIComponent(uid), { signal:controller.signal }).catch(() => null);
        if (revision !== state.revision || !state.active) return;
        state.sharePlanner = log?.planner;
        renderShareChoices();
        await renderShare();
      }
      announce(tr('refreshed'));
    } catch (_) {
      if (revision !== state.revision || !state.active) return;
      $('homeLoading').hidden = true;
      $('homeErrorText').textContent = tr('loadError'); $('homeError').hidden = false;
      if ($('homeShareDialog').open) { $('homeShareLoading').hidden = true; shareError(tr('loadError'), true); }
    } finally {
      clearTimeout(timeout);
      if (revision === state.revision) state.loading = false;
    }
  }
  function render() {
    const data = state.data;
    const name = data.profile?.nickname || '';
    const bio = data.profile?.bio || '';
    $('homeGreeting').textContent = name ? tr('greeting', { name }) : tr('myHome');
    if ($('homeBio')) {
      $('homeBio').textContent = bio;
      $('homeBio').hidden = !bio;
    }
    if (window.renderEduAvatarHtml) {
      $('homeAvatar').innerHTML = window.renderEduAvatarHtml(data.profile, language() === 'en' ? 'L' : '学');
    } else {
      $('homeAvatar').textContent = [...name][0] || (language() === 'en' ? 'L' : '学');
    }
    $('homeActiveCourses').textContent = number(data.summary.activeCourses);
    $('homeStudied').textContent = number(data.summary.studiedTopics);
    $('homeMastered').textContent = number(data.summary.masteredTopics);
    $('homeCourseSummary').textContent = tr('courseSummary', { courses: data.courses.length, completed: number(data.summary.completedCourses) });
    const guest = Boolean(data.guestMode);
    document.body.classList.toggle('guest-home', guest);
    $('homeShare').hidden = guest;
    $('guestLogin').hidden = !guest;
    $('guestLogin').textContent = language() === 'en' ? 'Sign in' : '登录';
    $('homeSkills').closest('section').hidden = !data.domains?.length;
    document.querySelector('.home-course-tools').hidden = data.courses.length < 2;
    renderNext();
    if (guest) renderGuestTopics(data.courses[0]);
    else { renderCourses(); renderSkills(); }
  }
  function renderGuestTopics(course) {
    const en = language() === 'en';
    $('homeGreeting').textContent = state.data.profile.nickname === (en ? 'Guest' : '体验用户')
      ? (en ? 'Welcome to Orikite' : '欢迎来到 Orikite') : tr('greeting', { name: state.data.profile.nickname });
    $('homeCoursesTitle').textContent = en ? 'Course outline' : '课程大纲';
    $('homeCourseSummary').textContent = en ? 'Practice is saved on this device' : '体验模式下，练习进度保存在本机';
    const rows = course.topics.map((topic, i) => {
      const href = topic.count ? practiceHref(course.id, topic.id) : '/knowledge-graph.html';
      const row = link('', href, 'home-topic');
      const done = topic.count && topic.answered === topic.count;
      row.classList.toggle('practiced', !!done);
      row.append(node('span', 'topic-index', done ? '✓' : String(i + 1).padStart(2, '0')),
        node('strong', '', topic.title), node('span', 'topic-count', topic.count
          ? topic.answered + ' / ' + topic.count + (en ? ' questions' : ' 题') : (en ? 'View map' : '查看图谱')),
        node('span', 'topic-open', '›'));
      return row;
    });
    $('homeCourses').replaceChildren(...rows);
    const practiced = course.topics.reduce((sum, t) => sum + t.answered, 0);
    const total = course.topics.reduce((sum, t) => sum + t.count, 0);
    const stat = $('homeActiveCourses');
    stat.textContent = practiced + ' / ' + total;
    stat.nextElementSibling.textContent = en ? 'Questions tried' : '已练题目';
    $('homeMastered').textContent = course.topics.length;
    $('homeMastered').nextElementSibling.textContent = en ? 'Total topics' : '全部知识点';
  }
  function renderNext() {
    const courses = state.data.courses;
    const remembered = localStorage.getItem('eduowl_course');
    const selected = courses.find(course => course.resume) || courses.find(course => course.id === remembered && course.status === 'learning') || courses.find(course => course.status === 'learning') || courses.find(course => course.id === remembered) || courses[0];
    const content = node('div', 'home-next-text');
    content.append(node('p', 'home-eyebrow', tr(selected?.studiedTopics ? 'next' : 'begin')));
    const title = node('h2', '', selected?.title || tr('noCoursesTitle')); title.id = 'homeNextTitle'; content.append(title);
    const subtitle = selected ? (selected.nextTopic ? tr('nextTopic', { topic: selected.nextTopic.title }) : tr(selected.status === 'completed' ? 'allComplete' : 'materialCourse')) : tr('noCoursesNote');
    content.append(node('p', '', subtitle));
    const action = link(tr(selected ? (selected.studiedTopics ? 'continue' : 'openCourse') : 'importMaterials'), selected?.nextTopic?.href || selected?.href || '/upload.html', 'home-button home-primary');
    if (state.data.guestMode) {
      const en = language() === 'en';
      action.textContent = selected.studiedTopics ? (en ? 'Continue practice' : '继续练习') : (en ? 'Start practice' : '开始练习');
    }
    const resume = selected?.resume;
    if (resume) {
      const en = language() === 'en';
      const params = new URLSearchParams({ course: selected.id, lang: language() });
      if (resume.topic) params.set('kp', resume.topic.id);
      if (resume.practice) {
        const position = (resume.practice.index + 1) + ' / ' + resume.topic.quiz.length;
        content.lastElementChild.textContent = resume.topic.title + ' · ' + (en ? 'Question ' + position : '第 ' + position + ' 题');
        action.href = '/choice.html?' + params;
        action.textContent = en ? 'Resume practice' : '继续练习';
      } else if (resume.chat) {
        params.set('resume', 'chat');
        action.href = '/?' + params;
        content.lastElementChild.textContent = resume.chat.title;
        action.textContent = en ? 'Continue chat' : '继续对话';
      }
    }
    action.append(node('span', 'action-arrow', '→'));
    $('homeNext').replaceChildren(content, action);
  }
  function progress(course) {
    const wrap = node('div', 'home-course-progress');
    const label = node('div', 'home-progress-meta');
    label.append(node('span', '', tr('mastery')), node('strong', '', number(course.masteredTopics) + '/' + number(course.totalTopics)));
    const bar = node('progress', 'home-progress');
    bar.max = Math.max(1, number(course.totalTopics)); bar.value = number(course.masteredTopics);
    bar.setAttribute('aria-label', tr('courseProgress', { title: course.title, n: number(course.masteredTopics), total: number(course.totalTopics) }));
    wrap.append(label, bar); return wrap;
  }
  function renderCourses() {
    const search = $('homeSearch').value.trim().toLocaleLowerCase();
    const courses = state.data.courses.filter(course => (state.filter === 'all' || course.status === state.filter) && (!search || course.title.toLocaleLowerCase().includes(search)));
    const rows = courses.map(course => {
      const row = link('', course.nextTopic?.href || course.href, 'home-course-row'); row.dataset.courseId = course.id;
      const content = node('div'); content.append(node('h3', '', course.title));
      const meta = node('p', 'home-course-meta');
      meta.append(node('span', '', tr(course.status === 'completed' ? 'completed' : course.status === 'learning' ? 'inProgress' : 'notStarted')));
      meta.append(node('span', '', '·'), node('span', '', course.chapterCount ? tr('chapterCount', { n: course.chapterCount }) : tr('noChapters')));
      if (course.reviewDue) meta.append(node('span', 'home-due', tr('due', { n: course.reviewDue })));
      content.append(meta); row.append(content, progress(course), node('span', 'home-course-arrow', '↗'));
      return row;
    });
    if (!rows.length) {
      const empty = node('div', 'home-empty'); empty.append(node('p', '', tr('noMatch')));
      const reset = node('button', 'home-text-button', tr('clearFilters')); reset.type = 'button';
      reset.addEventListener('click', () => { state.filter = 'all'; $('homeSearch').value = ''; renderFilters(); renderCourses(); }); empty.append(reset); rows.push(empty);
    }
    $('homeCourses').replaceChildren(...rows);
  }
  function renderFilters() { document.querySelectorAll('[data-course-filter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.courseFilter === state.filter))); }
  function renderSkills() {
    const domains = state.data.domains.filter(domain => domain.studiedTopics > 0 || domain.masteredTopics > 0);
    const displayed = state.moreSkills ? domains : domains.slice(0, 6);
    const cards = displayed.map(domain => {
      const card = node('article', 'home-skill');
      const header = node('div', 'home-skill-top'); const title = node('h3');
      title.append(link(domain.title, '/knowledge-graph.html?course=' + encodeURIComponent(domain.courseId), ''));
      header.append(title, node('span', 'home-skill-status' + (domain.status === 'mastered' ? ' is-mastered' : ''), tr(domain.status === 'mastered' ? 'mastered' : 'domainLearning')));
      card.append(header, node('p', 'home-skill-source', domain.courseTitle), node('p', 'home-skill-count', tr('masteryCount', { n: domain.masteredTopics, total: domain.totalTopics })));
      const mastered = domain.skills.filter(skill => skill.mastered);
      if (mastered.length) {
        const tags = node('div', 'home-skill-tags');
        mastered.slice(0, 3).forEach(skill => tags.append(link('✓ ' + skill.title, skill.href, '')));
        card.append(tags);
        if (mastered.length > 3) card.append(node('p', 'home-skill-source', tr('extraSkills', { n: mastered.length - 3 })));
      }
      return card;
    });
    if (!cards.length) {
      const empty = node('div', 'home-empty'); empty.append(node('h3', '', tr('skillsEmptyTitle')), node('p', '', tr('skillsEmpty')), link(tr('skillsStart'), '/?course=python-intro', '')); cards.push(empty);
    }
    $('homeSkills').replaceChildren(...cards);
    $('homeMoreSkills').hidden = domains.length <= 6;
    $('homeMoreSkills').textContent = tr(state.moreSkills ? 'showLess' : 'showMore');
  }

  function renderShareThemes() {
    const host = $('homeShareThemes');
    if (!host || !window.EduHomeShare?.THEMES) return;
    const isEn = language() === 'en';
    const items = window.EduHomeShare.THEMES.map((t) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'share-theme-swatch';
      btn.setAttribute('aria-pressed', String(!state.customBgDataUrl && state.shareTheme === t.id));
      const chip = document.createElement('span');
      chip.className = 'share-theme-chip';
      chip.style.background = t.swatch;
      const lbl = document.createElement('span');
      lbl.className = 'share-theme-name';
      lbl.textContent = isEn ? t.nameEn : t.nameZh;
      btn.append(chip, lbl);
      btn.addEventListener('click', () => {
        state.shareTheme = t.id;
        state.customBgDataUrl = '';
        updateCustomBgControls();
        renderShareThemes();
        renderShare();
      });
      return btn;
    });
    host.replaceChildren(...items);
  }

  function updateCustomBgControls() {
    const hasCustom = !!state.customBgDataUrl;
    $('homeBgClearBtn')?.classList.toggle('hidden', !hasCustom);
    $('homeScrimRow')?.classList.toggle('hidden', !hasCustom);
    $('homeScrimDark')?.setAttribute('aria-pressed', String(state.customScrim !== 'light'));
    $('homeScrimLight')?.setAttribute('aria-pressed', String(state.customScrim === 'light'));
  }

  function resizeBackgroundFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error(tr('bgTooLarge')));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error(tr('bgTooLarge')));
        img.onload = () => {
          const maxSide = 1600;
          const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.88));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function shareError(text, retry = false) { $('homeShareError').textContent = text; $('homeShareError').hidden = !text; $('homeShareRetry').hidden = !retry; }
  function renderShareChoices() {
    const rows = state.data.courses.map(course => {
      const label = node('label'); const input = node('input'); input.type = 'checkbox'; input.value = course.id;
      input.checked = state.shareIds.has(course.id); input.disabled = !input.checked && state.shareIds.size >= 4;
      input.addEventListener('change', () => {
        if (input.checked && state.shareIds.size >= 4) { input.checked = false; shareError(tr('shareLimit')); return; }
        if (input.checked) state.shareIds.add(course.id); else state.shareIds.delete(course.id);
        renderShareChoices(); renderShare();
      });
      label.append(input, node('span', '', course.title)); return label;
    });
    $('homeShareCourses').replaceChildren(...rows);
  }
  async function renderShare() {
    clearShareResult(); shareError('');
    if (!state.shareIds.size) { $('homeShareLoading').hidden = true; shareError(tr('selectOne')); return; }
    if (state.loading || !state.data || !$('homeShareDialog').open) return;
    if (!state.fresh) { $('homeShareLoading').hidden = true; shareError(tr('loadError'), true); return; }
    $('homeShareLoading').hidden = false;
    const revision = state.shareRevision;
    try {
      const snapshot = window.EduHomeShare.buildSnapshot(state.data, {
        planner: state.sharePlanner,
        courseIds: [...state.shareIds],
        showName: $('homeShowName').checked,
        lang: language(),
        theme: state.shareTheme,
        aspect: state.shareAspect,
        motto: state.shareMotto,
        customBgDataUrl: state.customBgDataUrl,
        customScrim: state.customScrim,
      });
      const result = await window.EduHomeShare.render(snapshot);
      if (revision !== state.shareRevision || !$('homeShareDialog').open) return;
      state.shareResult = result;
      state.previewUrl = URL.createObjectURL(result.blob);
      $('homeShareImage').src = state.previewUrl;
      $('homeShareImage').hidden = false;
      $('homeShareLoading').hidden = true;
      $('homeDownload').disabled = false;
      const file = new File([result.blob], result.filename, { type: 'image/png' });
      let supported = false;
      try { supported = typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] }); } catch (_) {}
      $('homeNativeShare').hidden = !supported;
      $('homeNativeShare').disabled = !supported;
    } catch (_) {
      if (revision !== state.shareRevision) return;
      $('homeShareLoading').hidden = true; shareError(tr('shareError'), true);
    }
  }
  async function openShare() {
    if (!state.data || state.loading || $('homeShare').disabled) return;
    const started = state.data.courses.filter(course => course.studiedTopics > 0 || course.masteredTopics > 0);
    state.shareIds = new Set((started.length ? started : state.data.courses).slice(0, 4).map(course => course.id));
    $('homeShowName').checked = true;
    state.sharePlanner = null;
    if ($('homeShareMotto')) $('homeShareMotto').value = state.shareMotto;
    renderShareThemes();
    updateCustomBgControls();
    renderShareChoices(); $('homeShareDialog').showModal();
    await load();
  }
  $('homeShare').addEventListener('click', openShare);
  $('homeShowName').addEventListener('change', renderShare);
  $('homeShareAspect')?.querySelectorAll('[data-aspect]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.shareAspect = btn.dataset.aspect === 'landscape' ? 'landscape' : 'portrait';
      $('homeShareAspect').querySelectorAll('[data-aspect]').forEach((x) => x.setAttribute('aria-pressed', String(x === btn)));
      renderShare();
    });
  });
  let mottoTimer = null;
  $('homeShareMotto')?.addEventListener('input', () => {
    state.shareMotto = $('homeShareMotto').value.trim().slice(0, 48);
    clearTimeout(mottoTimer);
    mottoTimer = setTimeout(() => { if ($('homeShareDialog').open) renderShare(); }, 280);
  });
  $('homeBgUploadBtn')?.addEventListener('click', () => $('homeBgFile')?.click());
  $('homeBgFile')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      state.customBgDataUrl = await resizeBackgroundFile(file);
      updateCustomBgControls();
      renderShareThemes();
      renderShare();
    } catch (err) {
      shareError(err.message || tr('bgTooLarge'));
    }
  });
  $('homeBgClearBtn')?.addEventListener('click', () => {
    state.customBgDataUrl = '';
    updateCustomBgControls();
    renderShareThemes();
    renderShare();
  });
  $('homeScrimDark')?.addEventListener('click', () => { state.customScrim = 'dark'; updateCustomBgControls(); renderShare(); });
  $('homeScrimLight')?.addEventListener('click', () => { state.customScrim = 'light'; updateCustomBgControls(); renderShare(); });
  $('homeShareRetry').addEventListener('click', () => state.fresh ? renderShare() : load());
  $('homeShareDialog').addEventListener('close', clearShareResult);
  $('homeDownload').addEventListener('click', () => {
    const result = state.shareResult; if (!result) return;
    const url = URL.createObjectURL(result.blob); const anchor = document.createElement('a');
    anchor.href = url; anchor.download = result.filename; document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    $('homeShareStatus').textContent = tr('saved');
  });
  $('homeNativeShare').addEventListener('click', async () => {
    const result = state.shareResult; if (!result) return;
    const file = new File([result.blob], result.filename, { type: 'image/png' });
    try { await navigator.share({ files: [file], title: tr('shareSheetTitle'), text: tr('shareText'), url: window.EduHomeShare.projectUrl }); }
    catch (error) { if (error.name !== 'AbortError') shareError(tr('nativeError')); }
  });
  $('homeEditName').addEventListener('click', () => {
    if (window.parent !== window && new URLSearchParams(location.search).get('embedded') === '1') {
      window.parent.postMessage({ type: 'edupilot:edit-profile' }, location.origin);
      return;
    }
    $('homeNameInput').value = state.data?.profile?.nickname || ''; $('homeNameError').hidden = true;
    $('homeNameDialog').showModal(); $('homeNameInput').focus();
  });
  $('homeNameForm').addEventListener('submit', async event => {
    event.preventDefault(); const nickname = $('homeNameInput').value.trim();
    if (!nickname || nickname.length > 20) { $('homeNameError').textContent = tr('nameError'); $('homeNameError').hidden = false; return; }
    $('homeNameSave').disabled = true; $('homeNameSave').textContent = tr('savingName');
    try {
      await request('/api/profile', { method: 'POST', body: JSON.stringify({ uid, nickname, avatar: state.data?.profile?.avatar || 'mist' }) });
      $('homeNameDialog').close();
      if (window.parent !== window) window.parent.postMessage({ type: 'edupilot:profile-updated' }, location.origin);
      await load(); announce(tr('nameSaved'));
    } catch (_) { $('homeNameError').textContent = tr('saveError'); $('homeNameError').hidden = false; }
    finally { $('homeNameSave').disabled = false; $('homeNameSave').textContent = tr('saveName'); }
  });
  document.querySelectorAll('[data-close-dialog]').forEach(button => button.addEventListener('click', () => $(button.dataset.closeDialog).close()));
  document.querySelectorAll('.home-dialog').forEach(dialog => dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  }));
  document.querySelectorAll('[data-course-filter]').forEach(button => button.addEventListener('click', () => { state.filter = button.dataset.courseFilter; renderFilters(); if (state.data) renderCourses(); }));
  $('homeSearch').addEventListener('input', () => { if (state.data) renderCourses(); });
  $('homeMoreSkills').addEventListener('click', () => { state.moreSkills = !state.moreSkills; renderSkills(); });
  $('homeLanguage').addEventListener('click', () => window.setEduLanguage(language() === 'en' ? 'zh' : 'en'));
  $('homeRetry').addEventListener('click', load);
  window.addEventListener('orikite:practice', load);
  window.addEventListener('edu-language-change', () => { localize(); load(); });
  window.addEventListener('edu:navigation-status', event => {
    if (event.detail?.code === 'course_busy') { $('homeNavigationNotice').textContent = tr('courseBusy'); $('homeNavigationNotice').hidden = false; }
  });
  window.addEventListener('edu:activate', event => {
    const active = event.detail?.active !== false; state.active = active;
    if (!active) { state.controller?.abort(); state.loading = false; return; }
    if (event.detail.refresh || (!state.data && !state.loading)) load();
  });
  window.addEventListener('storage', event => { if (event.key === 'eduowl_course' && state.data) renderNext(); });
  window.addEventListener('message', event => {
    if (event.origin === location.origin && event.data?.type === 'edupilot:profile-updated') load();
  });
  window.addEventListener('pagehide', clearShareResult);
  localize(); load();
})();
