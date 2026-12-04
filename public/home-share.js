/* Render gallery-grade customizable PNG learning cards (presets, custom backgrounds, portrait & landscape). */
(function () {
  'use strict';
  const projectUrl = 'https://github.com/2092372408-pixel/EduPilot';
  const list = value => Array.isArray(value) ? value : [];
  const cleanText = (value, length = 180) => typeof value === 'string'
    ? [...value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, length).join('') : '';
  const count = value => Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;

  const THEMES = [
    {
      id: 'paper',
      nameZh: '极简宣纸',
      nameEn: 'Paper',
      swatch: 'linear-gradient(135deg, #ffffff 0%, #f4f4f5 100%)',
      dark: false,
      bgStops: ['#ffffff', '#fafafa', '#f4f4f5'],
      glow: ['rgba(9,9,11,0.03)', 'rgba(9,9,11,0.02)'],
      ink: '#09090b',
      muted: '#52525b',
      subtle: '#71717a',
      accent: '#09090b',
      cardBg: 'rgba(255, 255, 255, 0.88)',
      cardSoft: 'rgba(244, 244, 245, 0.85)',
      line: 'rgba(9, 9, 11, 0.10)',
      pillBg: 'rgba(9, 9, 11, 0.05)',
      pillInk: '#18181b',
    },
    {
      id: 'obsidian',
      nameZh: '深邃曜石',
      nameEn: 'Obsidian',
      swatch: 'linear-gradient(135deg, #09090b 0%, #1e1b4b 60%, #18181b 100%)',
      dark: true,
      bgStops: ['#09090b', '#111116', '#18181b'],
      glow: ['rgba(99,102,241,0.22)', 'rgba(56,189,248,0.12)'],
      ink: '#fafafa',
      muted: '#d4d4d8',
      subtle: '#a1a1aa',
      accent: '#ffffff',
      cardBg: 'rgba(255, 255, 255, 0.06)',
      cardSoft: 'rgba(255, 255, 255, 0.04)',
      line: 'rgba(255, 255, 255, 0.14)',
      pillBg: 'rgba(255, 255, 255, 0.11)',
      pillInk: '#f4f4f5',
    },
    {
      id: 'aurora',
      nameZh: '晨雾极光',
      nameEn: 'Aurora',
      swatch: 'linear-gradient(135deg, #eff6ff 0%, #ede9fe 52%, #ecfeff 100%)',
      dark: false,
      bgStops: ['#f0f9ff', '#eef2ff', '#ecfeff'],
      glow: ['rgba(59,130,246,0.15)', 'rgba(139,92,246,0.12)'],
      ink: '#0f172a',
      muted: '#334155',
      subtle: '#64748b',
      accent: '#1d4ed8',
      cardBg: 'rgba(255, 255, 255, 0.78)',
      cardSoft: 'rgba(255, 255, 255, 0.56)',
      line: 'rgba(15, 23, 42, 0.10)',
      pillBg: 'rgba(29, 78, 216, 0.09)',
      pillInk: '#1e3a8a',
    },
    {
      id: 'dune',
      nameZh: '暖砂石印',
      nameEn: 'Sandstone',
      swatch: 'linear-gradient(135deg, #faf7f2 0%, #efe6d8 100%)',
      dark: false,
      bgStops: ['#faf7f2', '#f3ede2', '#eae0d0'],
      glow: ['rgba(180,83,9,0.08)', 'rgba(120,113,108,0.07)'],
      ink: '#1c1917',
      muted: '#57534e',
      subtle: '#78716c',
      accent: '#292524',
      cardBg: 'rgba(255, 255, 255, 0.75)',
      cardSoft: 'rgba(255, 250, 244, 0.65)',
      line: 'rgba(28, 25, 23, 0.11)',
      pillBg: 'rgba(28, 25, 23, 0.07)',
      pillInk: '#1c1917',
    },
    {
      id: 'ocean',
      nameZh: '静谧深海',
      nameEn: 'Midnight',
      swatch: 'linear-gradient(135deg, #0b132b 0%, #1c2541 60%, #112a46 100%)',
      dark: true,
      bgStops: ['#0b132b', '#13203d', '#0f2942'],
      glow: ['rgba(56,189,248,0.20)', 'rgba(14,165,233,0.12)'],
      ink: '#f8fafc',
      muted: '#cbd5e1',
      subtle: '#94a3b8',
      accent: '#38bdf8',
      cardBg: 'rgba(255, 255, 255, 0.07)',
      cardSoft: 'rgba(255, 255, 255, 0.045)',
      line: 'rgba(148, 163, 184, 0.20)',
      pillBg: 'rgba(56, 189, 248, 0.16)',
      pillInk: '#e0f2fe',
    },
    {
      id: 'forest',
      nameZh: '苍松暮色',
      nameEn: 'Evergreen',
      swatch: 'linear-gradient(135deg, #11221a 0%, #1c3528 55%, #12261e 100%)',
      dark: true,
      bgStops: ['#102018', '#172d22', '#102119'],
      glow: ['rgba(52,211,153,0.16)', 'rgba(167,243,208,0.08)'],
      ink: '#f4f6f2',
      muted: '#cbd5cc',
      subtle: '#94a89a',
      accent: '#6ee7b7',
      cardBg: 'rgba(255, 255, 255, 0.065)',
      cardSoft: 'rgba(255, 255, 255, 0.04)',
      line: 'rgba(209, 250, 229, 0.16)',
      pillBg: 'rgba(110, 231, 183, 0.14)',
      pillInk: '#d1fae5',
    },
    {
      id: 'sunset',
      nameZh: '晚霞微光',
      nameEn: 'Dusk',
      swatch: 'linear-gradient(135deg, #fff7ed 0%, #ffe4e6 55%, #f5f3ff 100%)',
      dark: false,
      bgStops: ['#fff7ed', '#fff1f2', '#f5f3ff'],
      glow: ['rgba(249,115,22,0.12)', 'rgba(236,72,153,0.10)'],
      ink: '#18181b',
      muted: '#3f3f46',
      subtle: '#71717a',
      accent: '#be123c',
      cardBg: 'rgba(255, 255, 255, 0.80)',
      cardSoft: 'rgba(255, 255, 255, 0.60)',
      line: 'rgba(24, 24, 27, 0.10)',
      pillBg: 'rgba(190, 18, 60, 0.08)',
      pillInk: '#881337',
    },
  ];

  function paletteFor({ themeId = 'paper', hasCustomBg = false, customScrim = 'dark' }) {
    if (hasCustomBg) {
      return customScrim === 'light'
        ? { ...THEMES[0], cardBg: 'rgba(255, 255, 255, 0.86)', cardSoft: 'rgba(255, 255, 255, 0.72)' }
        : { ...THEMES[1], cardBg: 'rgba(9, 9, 11, 0.56)', cardSoft: 'rgba(9, 9, 11, 0.42)', line: 'rgba(255, 255, 255, 0.22)' };
    }
    return THEMES.find((t) => t.id === themeId) || THEMES[0];
  }

  function buildSnapshot(data, { courseIds = [], showName = true, lang = 'zh', theme = 'paper', aspect = 'portrait', motto = '', customBgDataUrl = '', customScrim = 'dark' } = {}) {
    const catalog = new Map();
    for (const course of list(data?.courses)) if (course && typeof course.id === 'string' && !catalog.has(course.id)) catalog.set(course.id, course);
    const ids = [...new Set(list(courseIds))].filter(id => catalog.has(id)).slice(0, 4);
    const courses = ids.map(id => {
      const course = catalog.get(id), totalTopics = count(course.totalTopics);
      const masteredTopics = Math.min(totalTopics, count(course.masteredTopics));
      const studiedTopics = Math.min(totalTopics, Math.max(masteredTopics, count(course.studiedTopics)));
      return { id, title: cleanText(course.title), totalTopics, studiedTopics, masteredTopics,
        progressPercent: totalTopics ? Math.round(masteredTopics * 100 / totalTopics) : 0 };
    });
    const selected = new Map(courses.map(course => [course.id, course]));
    const skills = [], domains = [], seenSkills = new Set(), seenDomains = new Set();
    const selectedDomains = list(data?.domains).filter(domain => domain && selected.has(domain.courseId));
    for (const domain of selectedDomains) {
      for (const skill of list(domain.skills)) {
        if (!skill || skill.mastered !== true || typeof skill.kpId !== 'string' || !skill.kpId || !cleanText(skill.title)) continue;
        const key = JSON.stringify([domain.courseId, skill.kpId]);
        if (seenSkills.has(key)) continue;
        seenSkills.add(key);
        if (skills.length < 6) skills.push({ courseId: domain.courseId, kpId: skill.kpId,
          title: cleanText(skill.title), courseTitle: selected.get(domain.courseId).title });
      }
    }
    for (const domain of selectedDomains) {
      if (domains.length >= Math.min(4, 6 - skills.length)) break;
      const totalTopics = count(domain.totalTopics), studiedTopics = Math.min(totalTopics, count(domain.studiedTopics));
      if (!studiedTopics || count(domain.masteredTopics) >= totalTopics || !cleanText(domain.title) || typeof domain.id !== 'string') continue;
      const key = JSON.stringify([domain.courseId, domain.id]);
      if (seenDomains.has(key)) continue;
      seenDomains.add(key);
      domains.push({ courseId: domain.courseId, id: domain.id, title: cleanText(domain.title),
        courseTitle: selected.get(domain.courseId).title, totalTopics, studiedTopics });
    }
    const summary = courses.reduce((totals, course) => {
      for (const key of ['totalTopics', 'studiedTopics', 'masteredTopics']) totals[key] += course[key];
      return totals;
    }, { courses: courses.length, totalTopics: 0, studiedTopics: 0, masteredTopics: 0 });
    const date = new Date(typeof data?.generatedAt === 'string' ? data.generatedAt : '');
    const snapshot = {
      version: 2,
      lang: lang === 'en' ? 'en' : 'zh',
      theme,
      aspect: aspect === 'landscape' ? 'landscape' : 'portrait',
      motto: cleanText(motto, 48),
      customBgDataUrl: typeof customBgDataUrl === 'string' && customBgDataUrl.startsWith('data:image/') ? customBgDataUrl : '',
      customScrim: customScrim === 'light' ? 'light' : 'dark',
      generatedAt: Number.isFinite(date.getTime()) ? date.toISOString() : '',
      projectUrl,
      summary,
      courses,
      skills,
      domains,
    };
    const nickname = cleanText(data?.profile?.nickname, 20);
    if (showName && nickname) snapshot.nickname = nickname;
    return snapshot;
  }

  const words = {
    zh: {
      eyebrow: 'LEARNING MILESTONE', title: '我的学习足迹', named: name => name + ' 的学习足迹',
      subtitle: '把教材变成体系，把每次练习积累为持久能力。', courses: '精选课程', studied: '已学节点', mastered: '已验证掌握',
      courseSection: '进行中的课程', progress: (done, total) => `${done} / ${total} 知识点已掌握`,
      skillSection: '已验证掌握的能力点', domainSection: '正在探索的领域',
      emptyCourses: '从一门课程开始，持续记录进度。', emptySkills: '每一次深入理解，都会在此留下轨迹。',
      footer: '以教材为锚 · 多视角深究 · 证据化掌握', scan: '扫码开始体验',
      imageError: '分享图片资源加载失败，请重试。', canvasError: '暂时无法生成分享图片，请重试。',
    },
    en: {
      eyebrow: 'LEARNING MILESTONE', title: 'Learning Journey', named: name => name + '\u2019s Learning Card',
      subtitle: 'Turn raw materials into structured mastery.', courses: 'Courses', studied: 'Studied', mastered: 'Mastered',
      courseSection: 'Active Curriculum', progress: (done, total) => `${done} / ${total} mastered`,
      skillSection: 'Verified Concepts', domainSection: 'Active Domains',
      emptyCourses: 'Start with a course that interests you.', emptySkills: 'Every completed session leaves a trace here.',
      footer: 'Material-grounded · Adaptive Depth · Evidence-based Mastery', scan: 'Scan to explore',
      imageError: 'The card assets could not load. Please retry.', canvasError: 'The learning card could not be created. Please retry.',
    },
  };

  const assets = new Map();
  function imageAsset(src, message) {
    if (src.startsWith('data:image/')) {
      return new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error(message));
        image.src = src;
      });
    }
    if (!assets.has(src)) assets.set(src, new Promise((resolve, reject) => {
      const image = new Image();
      let settled = false;
      const failed = () => {
        if (settled) return;
        settled = true; clearTimeout(timer); assets.delete(src); reject(new Error(message));
      };
      const timer = setTimeout(failed, 8000);
      image.onload = () => { if (settled) return; settled = true; clearTimeout(timer); resolve(image); };
      image.onerror = failed;
      image.src = new URL(src, location.origin).href;
    }));
    return assets.get(src);
  }

  const fontFamily = '"Inter", "Noto Sans CJK SC", "Microsoft YaHei", "PingFang SC", system-ui, sans-serif';
  const segments = value => typeof Intl.Segmenter === 'function'
    ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(value)].map(item => item.segment) : [...value];
  function font(context, size, weight = 400) { context.font = `${weight} ${size}px ${fontFamily}`; }
  function fit(context, value, width) {
    if (context.measureText(value).width <= width) return value;
    const parts = segments(value);
    while (parts.length && context.measureText(parts.join('') + '\u2026').width > width) parts.pop();
    return parts.join('') + '\u2026';
  }
  function wrap(context, value, width, limit = 2) {
    const characters = segments(value), lines = [];
    let line = '';
    while (characters.length) {
      const next = characters.shift();
      if (line && context.measureText(line + next).width > width) {
        if (lines.length === limit - 1) { lines.push(fit(context, line + next + characters.join(''), width)); return lines; }
        const breakAt = line.lastIndexOf(' ');
        if (breakAt > line.length / 3) {
          lines.push(line.slice(0, breakAt).trimEnd());
          line = line.slice(breakAt + 1) + next;
        } else { lines.push(line.trimEnd()); line = next.trimStart(); }
      } else line += next;
    }
    if (line || !lines.length) lines.push(line.trimEnd());
    return lines;
  }
  function rounded(context, x, y, width, height, radius, fill, stroke) {
    context.beginPath();
    context.moveTo(x + radius, y); context.lineTo(x + width - radius, y);
    context.quadraticCurveTo(x + width, y, x + width, y + radius); context.lineTo(x + width, y + height - radius);
    context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height); context.lineTo(x + radius, y + height);
    context.quadraticCurveTo(x, y + height, x, y + height - radius); context.lineTo(x, y + radius);
    context.quadraticCurveTo(x, y, x + radius, y); context.closePath();
    if (fill) { context.fillStyle = fill; context.fill(); }
    if (stroke) { context.strokeStyle = stroke; context.lineWidth = 1; context.stroke(); }
  }

  function paintBackground(context, w, h, palette, customImg, scrimMode) {
    if (customImg) {
      const imgRatio = customImg.width / Math.max(1, customImg.height);
      const canvasRatio = w / h;
      let dw, dh, dx, dy;
      if (imgRatio > canvasRatio) {
        dh = h; dw = h * imgRatio; dx = (w - dw) / 2; dy = 0;
      } else {
        dw = w; dh = w / imgRatio; dx = 0; dy = (h - dh) / 2;
      }
      context.drawImage(customImg, dx, dy, dw, dh);
      const overlay = context.createLinearGradient(0, 0, 0, h);
      if (scrimMode === 'light') {
        overlay.addColorStop(0, 'rgba(255,255,255,0.82)');
        overlay.addColorStop(0.5, 'rgba(250,250,250,0.74)');
        overlay.addColorStop(1, 'rgba(244,244,245,0.88)');
      } else {
        overlay.addColorStop(0, 'rgba(9,9,11,0.52)');
        overlay.addColorStop(0.5, 'rgba(9,9,11,0.44)');
        overlay.addColorStop(1, 'rgba(9,9,11,0.72)');
      }
      context.fillStyle = overlay;
      context.fillRect(0, 0, w, h);
      return;
    }

    const grad = context.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, palette.bgStops[0]);
    grad.addColorStop(0.55, palette.bgStops[1]);
    grad.addColorStop(1, palette.bgStops[2]);
    context.fillStyle = grad;
    context.fillRect(0, 0, w, h);

    // Subtle atmospheric mesh glow
    const g1 = context.createRadialGradient(w * 0.85, h * 0.12, 20, w * 0.85, h * 0.12, w * 0.65);
    g1.addColorStop(0, palette.glow[0]);
    g1.addColorStop(1, 'rgba(0,0,0,0)');
    context.fillStyle = g1;
    context.fillRect(0, 0, w, h);

    const g2 = context.createRadialGradient(w * 0.15, h * 0.85, 20, w * 0.15, h * 0.85, w * 0.55);
    g2.addColorStop(0, palette.glow[1]);
    g2.addColorStop(1, 'rgba(0,0,0,0)');
    context.fillStyle = g2;
    context.fillRect(0, 0, w, h);

    // Subtle editorial dot matrix in upper corner
    context.fillStyle = palette.dark ? 'rgba(255,255,255,0.04)' : 'rgba(9,9,11,0.035)';
    for (let x = 36; x < w - 24; x += 28) {
      for (let y = 36; y < h - 24; y += 28) {
        context.fillRect(x, y, 1.5, 1.5);
      }
    }
  }

  function drawQrBlock(context, qr, x, y, size) {
    rounded(context, x, y, size, size, 12, '#ffffff', 'rgba(9,9,11,0.08)');
    context.drawImage(qr, x + 10, y + 10, size - 20, size - 20);
  }

  async function render(snapshot) {
    const text = words[snapshot.lang === 'en' ? 'en' : 'zh'];
    await document.fonts?.ready;
    const loaders = [
      imageAsset('/logo-mark.png', text.imageError),
      imageAsset('/project-qr.svg', text.imageError),
    ];
    if (snapshot.customBgDataUrl) loaders.push(imageAsset(snapshot.customBgDataUrl, text.imageError));
    const [logo, qr, customImg] = await Promise.all(loaders);

    const palette = paletteFor({
      themeId: snapshot.theme,
      hasCustomBg: !!customImg,
      customScrim: snapshot.customScrim,
    });
    const mottoText = snapshot.motto || text.subtitle;
    const date = new Date(snapshot.generatedAt);
    const dateLabel = Number.isFinite(date.getTime())
      ? date.toLocaleDateString(snapshot.lang === 'en' ? 'en-US' : 'zh-CN', { year: 'numeric', month: 'short', day: 'numeric' })
      : '';

    const canvas = document.createElement('canvas');
    let context = canvas.getContext('2d');
    if (!context) throw new Error(text.canvasError);

    if (snapshot.aspect === 'landscape') {
      canvas.width = 1440;
      canvas.height = 900;
      context = canvas.getContext('2d');
      context.textBaseline = 'top';
      paintBackground(context, canvas.width, canvas.height, palette, customImg, snapshot.customScrim);

      const pad = 58;
      // Outer editorial hairline border
      rounded(context, 24, 24, canvas.width - 48, canvas.height - 48, 20, null, palette.line);

      const leftW = 540;
      const rightX = pad + leftW + 48;
      const rightW = canvas.width - rightX - pad;

      // Left Column: Brand, Identity, Motto, Stats, QR Footer
      context.drawImage(logo, pad, pad, 40, 40);
      font(context, 22, 650); context.fillStyle = palette.ink; context.fillText('EduPilot', pad + 52, pad + 8);
      if (dateLabel) {
        font(context, 16, 500); context.fillStyle = palette.subtle;
        context.fillText(dateLabel, pad + 52, pad + 34);
      }

      font(context, 13, 600); context.fillStyle = palette.subtle;
      context.fillText(text.eyebrow, pad, 148);
      font(context, 42, 680); context.fillStyle = palette.ink;
      const tLines = wrap(context, snapshot.nickname ? text.named(snapshot.nickname) : text.title, leftW, 2);
      tLines.forEach((line, i) => context.fillText(line, pad, 178 + i * 52));
      const subY = 178 + tLines.length * 52 + 14;
      font(context, 20, 450); context.fillStyle = palette.muted;
      wrap(context, mottoText, leftW, 2).forEach((line, i) => context.fillText(line, pad, subY + i * 30));

      const statsY = 398;
      rounded(context, pad, statsY, leftW, 118, 14, palette.cardBg, palette.line);
      const stats = [[snapshot.summary.courses, text.courses], [snapshot.summary.studiedTopics, text.studied], [snapshot.summary.masteredTopics, text.mastered]];
      stats.forEach(([num, lbl], idx) => {
        const sx = pad + 26 + idx * (leftW / 3);
        if (idx) { context.fillStyle = palette.line; context.fillRect(sx - 20, statsY + 24, 1, 70); }
        font(context, 38, 660); context.fillStyle = palette.ink; context.fillText(String(num), sx, statsY + 20);
        font(context, 15, 500); context.fillStyle = palette.subtle; context.fillText(fit(context, lbl, leftW / 3 - 34), sx, statsY + 74);
      });

      const footY = canvas.height - pad - 134;
      rounded(context, pad, footY, leftW, 134, 14, palette.cardSoft, palette.line);
      drawQrBlock(context, qr, pad + leftW - 122, footY + 11, 112);
      font(context, 18, 620); context.fillStyle = palette.ink; context.fillText(text.scan, pad + 22, footY + 24);
      font(context, 14, 450); context.fillStyle = palette.muted;
      wrap(context, text.footer, leftW - 166, 2).forEach((line, i) => context.fillText(line, pad + 22, footY + 56 + i * 22));
      font(context, 13, 500); context.fillStyle = palette.subtle;
      context.fillText(fit(context, projectUrl, leftW - 166), pad + 22, footY + 104);

      // Right Column: Courses & Mastered Pills
      font(context, 16, 620); context.fillStyle = palette.subtle;
      context.fillText(text.courseSection, rightX, pad + 10);
      if (!snapshot.courses.length) {
        rounded(context, rightX, pad + 44, rightW, 110, 14, palette.cardBg, palette.line);
        font(context, 18); context.fillStyle = palette.muted; context.fillText(text.emptyCourses, rightX + 24, pad + 86);
      }
      snapshot.courses.slice(0, 4).forEach((c, idx) => {
        const cy = pad + 42 + idx * 102;
        rounded(context, rightX, cy, rightW, 90, 14, palette.cardBg, palette.line);
        font(context, 21, 600); context.fillStyle = palette.ink;
        context.fillText(fit(context, c.title, rightW - 110), rightX + 22, cy + 16);
        context.textAlign = 'right';
        font(context, 18, 650); context.fillStyle = palette.accent;
        context.fillText(c.progressPercent + '%', rightX + rightW - 22, cy + 18);
        context.textAlign = 'left';
        font(context, 15, 450); context.fillStyle = palette.subtle;
        context.fillText(fit(context, text.progress(c.masteredTopics, c.totalTopics), rightW - 44), rightX + 22, cy + 46);
        rounded(context, rightX + 22, cy + 72, rightW - 44, 5, 3, palette.line);
        if (c.progressPercent) rounded(context, rightX + 22, cy + 72, (rightW - 44) * c.progressPercent / 100, 5, 3, palette.accent);
      });

      const pillsY = 500;
      const pillItems = snapshot.skills.length ? snapshot.skills : snapshot.domains;
      const pillHeading = snapshot.skills.length ? text.skillSection : text.domainSection;
      font(context, 16, 620); context.fillStyle = palette.subtle;
      context.fillText(pillHeading, rightX, pillsY);
      if (!pillItems.length) {
        font(context, 17); context.fillStyle = palette.muted; context.fillText(text.emptySkills, rightX, pillsY + 42);
      } else {
        const colW = (rightW - 14) / 2;
        pillItems.slice(0, 6).forEach((item, idx) => {
          const px = rightX + (idx % 2) * (colW + 14);
          const py = pillsY + 34 + Math.floor(idx / 2) * 58;
          rounded(context, px, py, colW, 46, 10, palette.pillBg, palette.line);
          font(context, 17, 550); context.fillStyle = palette.pillInk;
          context.fillText(fit(context, item.title, colW - 28), px + 14, py + 13);
        });
      }
    } else {
      // Portrait Editorial Card (1080px wide)
      canvas.width = 1080;
      const padding = 68, width = canvas.width - padding * 2;
      font(context, 46, 680);
      const titleLines = wrap(context, snapshot.nickname ? text.named(snapshot.nickname) : text.title, width, 2);
      font(context, 22);
      const subtitleLines = wrap(context, mottoText, width, 2);
      const heroEnd = 178 + titleLines.length * 58 + 14 + subtitleLines.length * 34;
      const statsY = heroEnd + 30;
      const courseY = statsY + 128 + 38;
      const courseEnd = courseY + 44 + (snapshot.courses.length ? snapshot.courses.length * 100 + (snapshot.courses.length - 1) * 12 : 84);
      const pillItems = [...snapshot.skills.slice(0, 6), ...snapshot.domains.slice(0, 4)].slice(0, 6);
      const tagRows = items => Math.ceil(items.length / 3);
      const skillsHeight = pillItems.length ? 46 + tagRows(pillItems) * 48 + (tagRows(pillItems) - 1) * 12 + 20 : 54;
      const contentEnd = courseEnd + 34 + skillsHeight;
      canvas.height = Math.max(1180, contentEnd + 228);

      context = canvas.getContext('2d');
      context.textBaseline = 'top';
      paintBackground(context, canvas.width, canvas.height, palette, customImg, snapshot.customScrim);
      rounded(context, 24, 24, canvas.width - 48, canvas.height - 48, 22, null, palette.line);

      context.drawImage(logo, padding, 54, 42, 42);
      font(context, 24, 650); context.fillStyle = palette.ink; context.fillText('EduPilot', padding + 54, 62);
      font(context, 18, 500); context.fillStyle = palette.subtle; context.textAlign = 'right';
      context.fillText(dateLabel, canvas.width - padding, 66); context.textAlign = 'left';
      context.fillStyle = palette.line; context.fillRect(padding, 122, width, 1);

      font(context, 14, 620); context.fillStyle = palette.subtle; context.fillText(text.eyebrow, padding, 146);
      font(context, 46, 680); context.fillStyle = palette.ink;
      titleLines.forEach((line, idx) => context.fillText(line, padding, 178 + idx * 58));
      font(context, 22, 450); context.fillStyle = palette.muted;
      subtitleLines.forEach((line, idx) => context.fillText(line, padding, 178 + titleLines.length * 58 + 14 + idx * 34));

      rounded(context, padding, statsY, width, 128, 16, palette.cardBg, palette.line);
      const stats = [[snapshot.summary.courses, text.courses], [snapshot.summary.studiedTopics, text.studied], [snapshot.summary.masteredTopics, text.mastered]];
      stats.forEach(([num, lbl], idx) => {
        const x = padding + 30 + idx * (width / 3);
        if (idx) { context.fillStyle = palette.line; context.fillRect(x - 30, statsY + 26, 1, 76); }
        font(context, 42, 680); context.fillStyle = palette.ink; context.fillText(String(num), x, statsY + 20);
        font(context, 17, 500); context.fillStyle = palette.subtle; context.fillText(fit(context, lbl, width / 3 - 44), x, statsY + 80);
      });

      font(context, 18, 620); context.fillStyle = palette.subtle; context.fillText(text.courseSection, padding, courseY);
      if (!snapshot.courses.length) {
        rounded(context, padding, courseY + 44, width, 84, 14, palette.cardBg, palette.line);
        font(context, 20); context.fillStyle = palette.muted; context.fillText(text.emptyCourses, padding + 24, courseY + 74);
      }
      snapshot.courses.forEach((course, idx) => {
        const y = courseY + 44 + idx * 112;
        rounded(context, padding, y, width, 100, 14, palette.cardBg, palette.line);
        font(context, 23, 600); context.fillStyle = palette.ink;
        context.fillText(fit(context, course.title, width - 130), padding + 24, y + 18);
        context.textAlign = 'right';
        font(context, 20, 660); context.fillStyle = palette.accent;
        context.fillText(course.progressPercent + '%', padding + width - 24, y + 20);
        context.textAlign = 'left';
        font(context, 17, 450); context.fillStyle = palette.subtle;
        context.fillText(fit(context, text.progress(course.masteredTopics, course.totalTopics), width - 48), padding + 24, y + 51);
        rounded(context, padding + 24, y + 80, width - 48, 5, 3, palette.line);
        if (course.progressPercent) rounded(context, padding + 24, y + 80, (width - 48) * course.progressPercent / 100, 5, 3, palette.accent);
      });

      const sectionY = courseEnd + 34;
      const skillTitle = snapshot.skills.length ? text.skillSection : text.domainSection;
      font(context, 18, 620); context.fillStyle = palette.subtle; context.fillText(skillTitle, padding, sectionY);
      if (!pillItems.length) {
        font(context, 19); context.fillStyle = palette.muted; context.fillText(text.emptySkills, padding, sectionY + 38);
      } else {
        const gap = 12, colW = (width - gap * 2) / 3;
        pillItems.forEach((item, idx) => {
          const px = padding + (idx % 3) * (colW + gap), py = sectionY + 38 + Math.floor(idx / 3) * 60;
          rounded(context, px, py, colW, 48, 10, palette.pillBg, palette.line);
          font(context, 18, 550); context.fillStyle = palette.pillInk;
          context.fillText(fit(context, item.title, colW - 28), px + 14, py + 14);
        });
      }

      const footerY = canvas.height - 196;
      rounded(context, padding, footerY, width, 146, 16, palette.cardSoft, palette.line);
      drawQrBlock(context, qr, padding + width - 134, footerY + 12, 122);
      font(context, 22, 650); context.fillStyle = palette.ink; context.fillText('EduPilot', padding + 26, footerY + 24);
      font(context, 17, 450); context.fillStyle = palette.muted;
      wrap(context, text.footer, width - 196, 2).forEach((line, idx) => context.fillText(line, padding + 26, footerY + 60 + idx * 24));
      font(context, 15, 500); context.fillStyle = palette.subtle; context.fillText(projectUrl, padding + 26, footerY + 110);
      font(context, 13, 500); context.fillStyle = palette.subtle; context.textAlign = 'center';
      context.fillText(text.scan, padding + width - 73, footerY + 136); context.textAlign = 'left';
    }

    const blob = await new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error(text.canvasError)), 'image/png'));
    const day = Number.isFinite(date.getTime()) ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` : 'progress';
    return { canvas, blob, filename: `EduPilot-card-${snapshot.theme}-${day}.png` };
  }

  window.EduHomeShare = { projectUrl, THEMES, buildSnapshot, render };
})();
