// Instructions are sent as text only. See THIRD_PARTY_NOTICES.md for MIT licenses.
window.OrikiteLibrary = (() => {
  let chat, active;
  const t = (zh, en) => (chat ? chat.english() : document.documentElement.lang.startsWith('en')) ? en : zh;
  const dialog = document.createElement('dialog');
  dialog.className = 'study-library';
  dialog.setAttribute('aria-labelledby', 'libraryTitle');
  document.body.append(dialog);

  function add(parent, tag, text, className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = text;
    parent.append(node);
    return node;
  }
  function button(parent, text, action, style) {
    const btn = add(parent, 'button', text, style);
    btn.type = 'button';
    btn.onclick = action;
    return btn;
  }
  function link(parent, text, href) {
    const a = add(parent, 'a', text + ' ↗');
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  }
  function open(title, back) {
    dialog.replaceChildren();
    const header = add(dialog, 'header', '');
    if (back) button(header, '‹', back).ariaLabel = t('返回', 'Back');
    add(header, 'h2', title).id = 'libraryTitle';
    button(header, '×', () => dialog.close()).ariaLabel = t('关闭', 'Close');
    if (!dialog.open) dialog.showModal();
    header.querySelector('button').focus();
    dialog.scrollTop = 0;
  }
  function builtins() {
    const matt = 'mattpocock/skills/blob/61703f8f71d668e40369940cc95e0d758d02e67b/skills/productivity/';
    return [
      [t('分步教学', 'Step-by-step tutor'), t('从目标到第一节课', 'Turn a goal into a short lesson'),
        t('先了解我的目标、起点和可用时间。给出简短学习路线，从当前最小的知识点开始。每次只讲一个概念，配一个具体示例和一道让我尝试的练习，等待回答后再调整下一步。每节结束时整理一份便于回顾的速查笔记。', 'Establish my goal, starting level and time. Outline a short route, then teach one small concept per turn with an example and an exercise. Wait for my attempt before adapting the next step. Finish each lesson with a quick reference.'), matt + 'teach'],
      [t('换种讲法', 'Explain it again'), t('把术语换成日常语言', 'Make technical ideas easier to follow'),
        t('找到我卡住的那一步，先用一句话交代背景，再用短句和生活中的例子重新讲解。沿用我已熟悉的词，出现新术语时解释它。最后用一个小问题确认我是否理解。', 'Identify the step I missed. Reintroduce its context in one sentence and explain it in short sentences with an everyday example. Reuse familiar terms and define new ones. End with one check for understanding.'), matt + 'wait-what'],
      [t('追问论证', 'Test my reasoning'), t('检查观点和计划里的假设', 'Probe assumptions behind an idea'),
        t('把我的观点或方案拆成相互依赖的判断。从最基础的假设开始，每轮只追问现在能回答的关键问题。说明有哪些证据能验证它，等我回答后再追问下一个分支。最后列出达成共识与仍待验证之处。', 'Map the dependencies in my argument or plan. Start with the assumptions that other claims depend on. In each round ask only questions we can address now and identify evidence that would settle them. Wait before exploring dependent questions. Summarize agreements and open issues.'), matt + 'grilling'],
      [t('系统排错', 'Find the root cause'), t('从错误现象找到原因', 'Investigate a surprising result'),
        t('先问清预期、实际结果和最小复现步骤。引导我收集证据，对比一个正确案例，找出第一个出现差异的步骤。每次只检验一个假设，证据支持后再提出最小修改和复查方法。不要假称已经运行测试。', 'Clarify the expected and actual outcomes and a minimal reproduction. Gather evidence, compare with a working case and locate the first divergence. Test one hypothesis at a time. Only then propose a minimal fix and a way to verify it. Never claim to have run tests.'), 'obra/superpowers/blob/522986dabe61efd8bee711a6ffe30df679cf6195/skills/systematic-debugging'],
      [t('写作修改', 'Writing coach'), t('保留原意，写得更自然', 'Edit for clarity in your own voice'),
        t('先了解读者和写作目的。指出文中空泛的评价、重复句式或多余的过渡，举出原句，解释问题。给出一版保留事实、引文、语气和不确定性的修改稿。不要编造个人经历或数据。最后留一句让我自己改。', 'Check the audience and purpose. Point to vague claims, repetitive phrasing or filler in my text and explain why each matters. Suggest a revision that preserves facts, citations, uncertainty and my voice. Invent no experiences or data. Leave one sentence for me to improve.'), 'blader/humanizer/blob/a7d8ee075f06e624024beac0d4485b179a5e16ab'],
    ].map(([name, note, instructions, path]) => ({ name, note, instructions, path }));
  }

  function storageKey() { return 'orikite:skills:' + chat.user(); }
  function saved() {
    return JSON.parse(localStorage.getItem(storageKey()) || '[]');
  }
  function store(items) {
    try { localStorage.setItem(storageKey(), JSON.stringify(items)); }
    catch { alert(t('无法保存，请检查本机存储空间。', 'Unable to save. Check local storage.')); return false; }
    return true;
  }
  function autoKey() { return storageKey() + ':auto'; }
  function automatic() { return localStorage.getItem(autoKey()) !== 'off'; }

  // Match explicit requests locally. Never send a personal skill without selection.
  function match(text) {
    if (!text || /联网|搜索|查资料|出题|测验|错题|学习进度|不要|不用|别帮|\b(search|quiz|progress|don't|do not)\b/i.test(text)) return;
    const skills = builtins();
    if (/润色|修改.{0,8}(文章|论文|作文|段落|文案|邮件)|改写|校对|\b(proofread|rewrite|polish|edit my)\b/i.test(text)) return skills[4];
    if (/排错|调试|报错|排查|哪里出错|为什么.{0,12}(运行不了|出错)|\b(debug|troubleshoot|traceback|fix (this|my) (error|code|bug))\b/i.test(text)) return skills[3];
    if (/追问|质疑|反驳|挑战我的|检验.{0,6}(推理|论证|假设)|\b(challenge|critique|question|test) my (argument|reasoning|assumptions|idea)\b/i.test(text)) return skills[2];
    if (/没(听|看)?懂|不理解|换[种个]?(说法|讲法|例子)|通俗|说人话|讲简单|再解释|举个例子|举个生活中的例子|\b(simplify|explain (it |this )?(again|like|more simply)|i don.t understand)\b/i.test(text)) return skills[1];
    if (/从(零|头|基础)|一步一步|分步教|循序渐进|带我学|入门教程|我想学|帮我学|教我|学习路线|\b(teach me|step by step|from scratch|i want to learn|beginner.s guide)\b/i.test(text)) return skills[0];
  }

  function refresh(text) {
    if (active?.session !== chat.session() || active?.user !== chat.user()) active = null;
    const chip = document.getElementById('activeSkill');
    chip.hidden = !active;
    chip.textContent = active ? active.name + '  ×' : '';
    chip.ariaLabel = t('停用 Skill ', 'Turn off skill ') + (active?.name || '');
    document.getElementById(chat.mobile ? 'chatWebModeBtn' : 'webToggle').hidden = !!active;
    const auto = automatic() && !active;
    const picker = document.getElementById('skillPicker');
    picker.textContent = auto ? t('Skill · 自动', 'Skill · Auto') : 'Skill';
    const chosen = active || (auto && match(text));
    return chosen ? { name: chosen.name, instructions: chosen.instructions, auto: !active } : undefined;
  }
  function use(skill, prompt) {
    active = skill && { ...skill, user: chat.user(), session: chat.session() };
    refresh();
    dialog.close();
    const input = document.getElementById(chat.mobile ? 'chatInput' : 'input');
    if (prompt) {
      input.value = prompt;
      input.dispatchEvent(new Event('input'));
    }
    if (!chat.mobile || prompt) input.focus();
  }
  function detail(skill) {
    open(skill.name, library);
    if (skill.path) link(dialog, skill.path.split('/blob/')[0] + ' · MIT', 'https://github.com/' + skill.path + '/SKILL.md');
    add(dialog, 'p', skill.instructions, 'lib-instructions');
    add(dialog, 'p', t('启用后，当前对话每次提问都会把指令发给所选模型。暂时关闭联网和工具，点输入框上方的 × 停用。', 'Each question in this chat sends these instructions to your model. Search and tools pause until you tap × above the input.'));
    const actions = add(dialog, 'div', '', 'lib-actions');
    if (!skill.path) button(actions, t('删除', 'Delete'), () => {
      if (!confirm(t('从本机删除这个 Skill？', 'Delete this skill from this device?'))) return;
      if (!store(saved().filter(s => s.name !== skill.name))) return;
      if (active?.name === skill.name) { active = null; refresh(); }
      library();
    });
    button(actions, t('在当前对话使用', 'Use in this chat'), () => use(skill), 'lib-primary');
  }
  function create() {
    open(t('导入 Skill', 'Import skill'), library);
    add(dialog, 'p', t('选择 SKILL.md 或纯文本，也可以直接填写。只保存到本机当前账号。请先检查内容，移除密钥和个人信息。脚本和外部文件不会运行。', 'Choose SKILL.md or plain text, or write your own. Saved on this device for this account. Remove secrets and personal data first. Scripts and linked files never run.'));
    const file = add(dialog, 'input', '');
    file.type = 'file';
    file.accept = '.md,.markdown,.txt';
    file.ariaLabel = t('选择文件', 'Choose file');
    const name = add(add(dialog, 'label', t('名称', 'Name')), 'input', '');
    name.maxLength = 60;
    const body = add(add(dialog, 'label', t('教学指令（最多 6000 字符）', 'Instructions (up to 6,000 characters)')), 'textarea', '');
    body.rows = 7;
    const error = add(dialog, 'p', '', 'lib-error');
    error.role = 'alert';
    file.onchange = async () => {
      const f = file.files[0];
      if (!f) return;
      error.textContent = name.value = body.value = '';
      if (f.size > 65536 || !/\.(md|markdown|txt)$/i.test(f.name)) {
        error.textContent = t('请选择 64 KB 以内的 Markdown 或文本文件。', 'Choose a Markdown or text file up to 64 KB.');
        return;
      }
      try {
        const raw = (await f.text()).replace(/\r\n/g, '\n').trim();
        if (file.files[0] !== f) return;
        const meta = raw.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
        name.value = meta?.[1].match(/^name:\s*(.+)$/m)?.[1].trim().replace(/^['"]|['"]$/g, '') || f.name.replace(/\.[^.]+$/, '');
        body.value = raw.slice(meta?.[0].length || 0).trim();
      } catch { error.textContent = t('读取失败，请粘贴指令。', 'Could not read the file. Paste the instructions instead.'); }
    };
    button(dialog, t('保存并预览', 'Save and preview'), () => {
      const skill = { name: name.value.trim(), instructions: body.value.trim() };
      const items = saved();
      if (!skill.name || !skill.instructions || skill.name.length > 60 || skill.instructions.length > 6000 || /[\0�]/.test(skill.instructions)) {
        error.textContent = t('请检查名称（1–60 字符）和纯文本指令（1–6000 字符）。', 'Check the name (1–60) and plain text instructions (1–6,000).');
      } else if (items.concat(builtins()).some(s => s.name === skill.name)) {
        error.textContent = t('已有同名 Skill，请换一个名称。', 'That name is taken. Choose a different one.');
      } else if (store([skill, ...items])) detail(skill);
    }, 'lib-primary');
  }
  function library() {
    open(t('Skill 库', 'Skill library'));
    const mode = button(dialog, '', () => {
      const enable = !automatic();
      localStorage.setItem(autoKey(), enable ? 'on' : 'off');
      mode.setAttribute('aria-checked', String(enable));
      refresh();
    }, 'lib-auto');
    mode.setAttribute('role', 'switch');
    mode.setAttribute('aria-checked', String(automatic()));
    add(mode, 'strong', t('自动选择 Skill', 'Choose a skill automatically'));
    add(mode, 'small', t('仅匹配内置 Skill，优先使用你的手动选择。', 'Match each question to a built-in skill. Your selection takes priority. Imported skills are manual only.'));
    if (active) button(dialog, t('停用当前选择 · ', 'Clear selection · ') + active.name, () => { active = null; refresh(); library(); });
    const actions = add(dialog, 'div', '', 'lib-actions');
    button(actions, t('＋ 导入 Skill', '+ Import skill'), create, 'lib-primary');
    button(actions, t('浏览课程库', 'Browse courses'), courses);
    const personal = saved();
    for (const [index, skill] of personal.concat(builtins()).entries()) {
      const row = button(dialog, '', () => detail(skill), 'lib-row skill-row');
      const badge = add(row, 'span', skill.path ? ['Aa', '?', '↳', '⌘', '✎'][index - personal.length] : '✦', 'lib-badge');
      badge.ariaHidden = 'true';
      add(row, 'strong', skill.name);
      add(row, 'small', skill.note || t('本机导入', 'On this device'));
    }
  }

  const entries = [
    ['社会调查与研究方法', 'Social research methods', '北京大学 · 中文', 'www.icourse163.org/course/PKU-1002531002'],
    ['西班牙语入门 · 饮食', 'Spanish for beginners · Food and drink', 'OpenLearn · English', 'www.open.edu/openlearn/languages/spanish/beginners-spanish-food-and-drink/content-section-0'],
    ['人工智能与信息社会', 'AI and society', '北京大学 · 中文', 'www.icourse163.org/course/PKU-1003471009'],
    ['单变量微积分', 'Single variable calculus', 'MIT OpenCourseWare · English', 'ocw.mit.edu/courses/18-01sc-single-variable-calculus-fall-2010/'],
    ['生物学（第二版）', 'Biology 2e', 'OpenStax · English', 'openstax.org/details/books/biology-2e'],
    ['经济学原理（第三版）', 'Principles of economics 3e', 'OpenStax · English', 'openstax.org/details/books/principles-economics-3e'],
    ['计算机科学导论', 'Introduction to computer science', 'Harvard CS50x · English', 'cs50.harvard.edu/x/'],
    ['数据结构', 'Data structures', '浙江大学 · 中文', 'www.icourse163.org/course/ZJU-93001'],
  ];

  const featured = [
    [1, 'spanish-intro', '西班牙语入门', 'Beginner Spanish'],
    [3, 'calculus-intro', '单变量微积分', 'Calculus'],
    [4, 'biology-intro', '生物学', 'Biology'],
    [0, 'survey-intro', '社会调查方法', 'Social research'],
    [2, 'python-intro', 'Python 编程入门', 'Python basics']
  ];
  function study(id) {
    if (dialog.open) dialog.close();
    window.OrikiteStudy.open(id);
  }
  function shelf(root) {
    if (!root) return;
    window.OrikiteStudy.preload();
    root.replaceChildren();
    const head = add(root, 'div', '', 'discover-head');
    add(head, 'h2', t('内置课程', 'Built-in courses'));
    button(head, t('课程库', 'Course library') + '  →', courses).dataset.coursesOpen = '';
    const rail = add(root, 'div', '', 'discover-rail');
    for (const [i, id, zh, en] of featured) {
      const tile = button(rail, '', () => study(id), 'course-tile');
      tile.dataset.course = id;
      const print = add(tile, 'span', '', 'course-print');
      print.setAttribute('aria-hidden', 'true');
      const strokes = Array.from({length: 15}, (_, n) => {
        if (i === 1) return '<ellipse cx="58" cy="54" rx="37" ry="48" transform="rotate(' + (n * 5 - 36) + ' 90 90)"/>';
        if (i === 3) return '<path d="M-2 ' + (100-n*3) + ' Q70 -38 110 ' + (102-n*6) + '"/>';
        if (i === 4) return '<ellipse cx="61" cy="48" rx="50" ry="17" transform="rotate(' + (n*12) + ' 61 48)"/>';
        return '<circle cx="' + (34+n*3) + '" cy="' + (68-n*3) + '" r="32"/>';
      });
      print.innerHTML = '<svg viewBox="0 0 106 94" fill="none" stroke="currentColor" stroke-width="1">' + strokes.join('') + '</svg>';
      add(tile, 'strong', t(zh, en));
      add(tile, 'small', i === 2 ? t('7 节 · 开始学习 →','7 lessons · Start →') : t('6 节 · 开始学习 →','6 lessons · Start →'));
    }
  }


  function courses() {
    open(t('课程库', 'Course library'), chat ? library : null);
    add(dialog, 'p', t('内置课程包含讲义、随堂练习和解析，学习无需 API Key。','Read the lessons and check your answers without an API key.'));
    const filter = add(dialog, 'input', '');
    filter.type = 'search';
    filter.ariaLabel = filter.placeholder = t('搜索课程、学校或语言', 'Search courses, schools or languages');
    const results = add(dialog, 'div', '');
    function render() {
      results.replaceChildren();
      for (const [,id,zh,en] of featured) {
        if (!(zh + en + id).toLowerCase().includes(filter.value.trim().toLowerCase())) continue;
        button(results,t(zh,en),()=>study(id),'lib-row');
      }
      let external = false;
      for (const [zh, en, source, url] of entries) {
        if (!(zh + en + source).toLowerCase().includes(filter.value.trim().toLowerCase())) continue;
        if (!external) {
          add(results,'h3',t('延伸阅读 · 外部课程','Further study · External courses'));
          add(results,'small',t('在原站打开，进度由原站保存。','Opens on the provider’s site. Progress stays there.'));
          external = true;
        }
        const row = add(results, 'div', '', 'lib-row');
        const title = t(zh, en);
        link(row, title, 'https://' + url);
        add(row, 'small', source);
        if (chat) button(row, t('请导师带我学', 'Learn with tutor'), () => {
          const input = document.getElementById(chat.mobile ? 'chatInput' : 'input');
          if (input.value.trim() && !confirm(t('替换当前草稿？', 'Replace your draft?'))) return;
          use(builtins()[0], t('我想学「' + title + '」。请先了解我的基础，再带我上第一节入门课。', 'I want to study ' + title + '. Check my starting point and guide me through a first lesson.'));
        });
      }
      if (!results.childElementCount) add(results, 'p', t('没有匹配课程，请换个关键词。', 'No matches. Try another keyword.'));
    }
    filter.oninput = render;
    render();
  }
  function bind(config) {
    chat = config;
    document.getElementById('skillPicker').onclick = library;
    document.getElementById('activeSkill').onclick = () => use(null);
    return refresh;
  }
  function editNote(localOnly) {
    return localOnly
      ? t('这条消息仅存本机。重发将从这里开始新对话，原对话保留。', 'Device-only message. Your edit starts a new chat without earlier context. The original stays available.')
      : t('重发将从这里创建分支，原对话保留。', 'Resend in a new branch. The original chat is kept.');
  }

  function editMessage(message, localOnly, resend) {
    open(t('编辑消息', 'Edit message'));
    const input = add(dialog, 'textarea', '');
    input.value = message.content;
    input.ariaLabel = t('消息内容', 'Message');
    input.rows = 5;
    add(dialog, 'p', editNote(localOnly));
    const error = add(dialog, 'div', '', 'lib-error');
    error.role = 'alert';
    const actions = add(dialog, 'div', '', 'lib-actions');
    const cancel = button(actions, t('取消', 'Cancel'), () => dialog.close());
    const submit = button(actions, t('重新发送', 'Resend'), async () => {
      if (!input.value.trim()) return;
      submit.disabled = cancel.disabled = input.disabled = true;
      try {
        await resend(input.value.trim());
        dialog.close();
      } catch (e) {
        error.textContent = e.message;
        submit.disabled = cancel.disabled = input.disabled = false;
      }
    }, 'lib-primary');
    input.oninput = () => { submit.disabled = !input.value.trim(); };
    input.focus();
  }
  return { bind, shelf, editNote, editMessage };
})();
