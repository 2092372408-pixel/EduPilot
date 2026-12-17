/* Render gallery-grade customizable PNG learning cards (presets, custom backgrounds, portrait & landscape). */
(function () {
  'use strict';
  const projectUrl = 'https://edupilot.online/';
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

  function monthData(planner, offset = 0) {
    const now = new Date(), date = new Date(now.getFullYear(), now.getMonth()+offset, 1);
    const key = d => [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
    const today = key(now), checked = new Set();
    for (const [day,item] of Object.entries(planner?.studyDays || {})) {
      if (day <= today && (item.checkedIn || item.minutes || item.sessions)) checked.add(day);
    }
    for (const task of planner?.tasks || []) if (task.done && !task.deleted && task.date <= today) checked.add(task.date);
    const cursor = new Date(now);
    if (!checked.has(today)) cursor.setDate(cursor.getDate()-1);
    let streak = 0;
    while (checked.has(key(cursor))) { streak++; cursor.setDate(cursor.getDate()-1); }
    const start = (date.getDay()+6)%7;
    const days = Array.from({length:new Date(date.getFullYear(),date.getMonth()+1,0).getDate()},(_,i)=>{
      const value = key(new Date(date.getFullYear(),date.getMonth(),i+1));
      return {num:i+1,active:checked.has(value),today:value===today,future:value>today};
    });
    return {date,start,days,streak,total:days.filter(d=>d.active).length,ready:!!planner};
  }

  const weekdays = en => en ? ['M','T','W','T','F','S','S'] : [...'一二三四五六日'];
  const monthLabel = (date,en) => date.toLocaleDateString(en?'en-US':'zh-CN',{year:'numeric',month:'long'});
  function calendar(el,planner,en,share) {
    if (!el) return;
    let offset = 0;
    function paint() {
      const {date,days,start,total} = monthData(planner,offset);
      el.innerHTML = `<div class="ep-month-title"><strong>${monthLabel(date,en)}</strong>
        <button aria-label="${en?'Previous month':'上个月'}" type="button" data-prev-month ${offset<=-11?'disabled':''}>‹</button>
        <button aria-label="${en?'Next month':'下个月'}" type="button" data-next-month ${!offset?'disabled':''}>›</button></div>
        <div class="ep-week">${weekdays(en).map(w=>'<small>'+w+'</small>').join('')}</div>
        <div class="ep-days">${days.map((day,i)=>{
          const col=(i+start)%7;
          const left = day.active && col && days[i-1]?.active;
          const right = day.active && col<6 && days[i+1]?.active;
          return `<span class="${day.active?'hit':''} ${left?'prev':''} ${right?'next':''} ${day.future?'later':''}" ${day.today?'aria-current="date"':''} style="grid-column:${col+1}">
            <b ${day.active ? `aria-label="${day.num} ${en?'checked in':'已打卡'}"` : ''}>${day.num}</b></span>`;
        }).join('')}</div>
        <div class="ep-month-foot"><span aria-live="polite">${en?total+(total===1?' day studied':' days studied'):'本月打卡 '+total+' 天'}</span>
        <button type="button" data-streak-share>${en?'Share today’s card':'分享学习海报'} ↗</button></div>`;
      el.querySelector('[data-prev-month]').onclick=()=>{offset--;paint();};
      el.querySelector('[data-next-month]').onclick=()=>{offset++;paint();};
      el.querySelector('[data-streak-share]').onclick=share;
    }
    paint();
  }


  function buildSnapshot(data, { planner, courseIds = [], showName = true, lang = 'zh', theme = 'paper', aspect = 'portrait', motto = '', customBgDataUrl = '', customScrim = 'dark' } = {}) {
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
      month: monthData(planner),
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
    const date = new Date(snapshot.generatedAt);
    const canvas = document.createElement('canvas');
    let context = canvas.getContext('2d');
    if (!context) throw new Error(text.canvasError);

    const wide = snapshot.aspect === 'landscape';
    canvas.width = wide ? 1440 : 1080;
    canvas.height = wide ? 900 : 1440;
    const en = snapshot.lang === 'en', m = snapshot.month;
    const {ink, muted, cardBg, line} = palette;
    const accent = palette.dark ? '#9bdbff' : ['paper','aurora'].includes(snapshot.theme) ? '#2854db' : palette.accent;
    const label = (s,x,y,px,color=ink,weight=650,max=900,align='left') => {
      context.textAlign=align;
      font(context,px,weight);
      context.fillStyle=color;
      context.fillText(fit(context,String(s),max),x,y);
    };
    context.textBaseline='middle';
    paintBackground(context,canvas.width,canvas.height,palette,customImg,snapshot.customScrim);
    context.drawImage(logo,64,55,54,54);
    label('Orikite',130,83,37);
    const heroW = wide ? 642 : 950;
    const flight = await imageAsset('/flight.svg',text.imageError);
    context.drawImage(flight,wide?385:545,wide?80:24,wide?305:500,wide?211:346);
    const owner = snapshot.nickname;
    label(owner ? (en?owner+'’s streak':owner+' 的连续学习') : (en?'Study streak':'连续学习'),67,wide?165:176,32,muted,600,wide?340:475);
    const days = m.ready ? String(m.streak) : '–';
    const h = wide ? 269 : 300;
    label(days,56,h,wide?140:172,accent,820,340);
    const after = 75+Math.min(context.measureText(days).width,340);
    label(en?(m.streak===1?'day':'days'):'天',after,h+30,44,ink,730,140);
    const q = snapshot.motto || (en?'One day, one more step.':'今天，也为好奇心留了一点时间。');
    font(context,wide?26:32,550);
    wrap(context,q,heroW,2).forEach((s,i)=>label(s,66,(wide?374:428)+i*(wide?34:41),wide?26:32,muted,550,heroW));

    const cx = wide?741:58, cy = wide?58:514, cw = wide?642:964, ch = wide?574:466;
    rounded(context,cx,cy,cw,ch,38,cardBg,line);
    label(monthLabel(m.date,en),cx+38,cy+54,34,ink,700,315);
    label(m.ready?(en?m.total+(m.total===1?' day studied':' days studied'):'本月打卡 '+m.total+' 天'):(en?'Calendar unavailable':'日历暂不可用'),cx+cw-37,cy+54,25,accent,660,cw-373,'right');
    const dx=(cw-62)/7, rows = Math.ceil((m.start+m.days.length)/7), dy=(ch-152)/rows;
    const mid = col => cx+31+dx*(col+.5);
    weekdays(en).forEach((s,i)=>label(s,mid(i),cy+111,22,muted,550,60,'center'));
    const colors=['#345de2','#7352d8','#007e75','#b95326','#1c68c4','#604ec4'];
    m.days.forEach((d,i)=>{
      const row=Math.floor((m.start+i)/7), col=(m.start+i)%7;
      const x=mid(col),y=cy+137+dy*(row+.5),r=Math.min(29,dy*.435);
      if (d.active) {
        const left=col && m.days[i-1]?.active, right=col<6 && m.days[i+1]?.active;
        const color=colors[row];
        context.fillStyle=color;
        if (left) context.fillRect(x-dx/2-1,y-r,dx/2+1,r*2);
        if (right) context.fillRect(x,y-r,dx/2+1,r*2);
        rounded(context,x-r,y-r,2*r,2*r,r,color);
      }
      if (d.today) {context.beginPath();context.arc(x,y,r,0,2*Math.PI);context.strokeStyle='#ff9349';context.lineWidth=4;context.stroke();}
      context.globalAlpha = d.future ? .42 : 1;
      label(d.num,x,y+1,wide?25:26,d.active?'#fff':ink,d.active?740:500,64,'center');
      context.globalAlpha=1;
    });

    const top = wide?467:1017;
    label(en?'Course progress':'学习进度',66,top,30,ink,700,310);
    label(en?snapshot.summary.masteredTopics+' mastered':'掌握 '+snapshot.summary.masteredTopics+' 个知识点',heroW+55,top,24,accent,650,280,'right');
    const entries = snapshot.courses;
    const step = Math.min(78,(wide?178:166)/Math.max(1,entries.length));
    entries.forEach((course,i)=>{
      const y=top+48+i*step;
      label(course.title,67,y,25,muted,580,heroW*.55);
      const x=68+heroW*.57,w=heroW*.27;
      rounded(context,x,y-6,w,12,6,line);
      if(course.progressPercent) rounded(context,x,y-6,Math.max(12,w*course.progressPercent/100),12,6,accent);
      label(course.progressPercent+'%',heroW+54,y,24,ink,700,90,'right');
    });
    if (!entries.length) label(text.emptyCourses,66,top+52,25,muted,500,heroW);
    const foot=wide?690:1228;
    context.fillStyle=line;context.fillRect(64,foot,canvas.width-128,2);
    const skill = snapshot.skills[0]?.title || snapshot.domains[0]?.title;
    label(skill ? (snapshot.skills.length ? (en?'Mastered · ':'已掌握 · '):(en?'Exploring · ':'正在学 · '))+skill : (en?'Learn with me on Orikite':'和我一起，在 Orikite 学习'),66,foot+77,32,ink,680,canvas.width-340);
    label(en?'Scan to start   /   edupilot.online':'扫码进入主页   /   edupilot.online',66,foot+133,25,muted,500,canvas.width-320);
    drawQrBlock(context,qr,canvas.width-245,foot+15,184);


    const blob = await new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error(text.canvasError)), 'image/png'));
    const day = Number.isFinite(date.getTime()) ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` : 'progress';
    return { canvas, blob, filename: `Orikite-card-${snapshot.theme}-${day}.png` };
  }

  function celebrate(button) {
    if (!button?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = button.getBoundingClientRect();
    const colors = ['#ffb42e', '#19bcad', '#796cff', '#ff716a', '#4c94ff'];
    const origin = Math.max(82, Math.min(innerWidth - 82, rect.left + rect.width / 2));
    const y = Math.max(105, rect.top + rect.height / 2);
    for (let i = 0; i < 42; i++) {
      const burst = i % 3, angle = i * 2.4, r = 38 + (i % 5) * 10;
      const x = Math.cos(angle) * r, dy = Math.sin(angle) * r;
      const dot = document.createElement('i');
      dot.setAttribute('aria-hidden', 'true');
      dot.style.cssText = 'position:fixed;z-index:99999;pointer-events:none;width:5px;height:9px;border-radius:3px;'
        + 'background:' + colors[i % colors.length] + ';left:' + (origin + (burst - 1) * 36) + 'px;top:' + y + 'px';
      document.body.append(dot);
      const launch = -34 - (burst === 1 ? 38 : 0);
      dot.animate([
        { transform: 'scale(.25)', opacity: 0 },
        { transform: 'translateY(' + launch + 'px)', opacity: 1, offset: .24 },
        { transform: 'translate(' + x + 'px,' + (launch + dy) + 'px) rotate(' + i * 40 + 'deg)', opacity: 1, offset: .61 },
        { transform: 'translate(' + x * 1.2 + 'px,' + (launch + dy + 44) + 'px) rotate(' + i * 65 + 'deg) scale(.4)', opacity: 0 }
      ], { duration: 880 + (i % 4) * 65, delay: burst * 128, fill: 'both' }).finished.finally(() => dot.remove());
    }
  }

  window.EduHomeShare = { celebrate, projectUrl, THEMES, buildSnapshot, render, calendar, monthData };
})();
