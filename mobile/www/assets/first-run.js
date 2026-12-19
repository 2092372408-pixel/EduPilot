// Shared first-use flow. Only completion is remembered, scoped to this browser and learner.
window.EduStart = (() => {
  let options, auth, storageKey, step, settingsOnly, waitingForLocal, busy = false;
  const dialog = document.createElement('dialog');
  dialog.className = 'intro';
  dialog.id = 'firstRun';
  dialog.setAttribute('aria-labelledby', 'introTitle');
  document.body.append(dialog);
  const find = id => dialog.querySelector('#' + id);
  const t = (zh, en) => options.language() === 'en' ? en : zh;
  const labels = {
    deepseek: 'DeepSeek', get dashscope() { return t('通义千问', 'Qwen'); }, openai: 'OpenAI',
    gemini: 'Google Gemini', anthropic: 'Anthropic Claude',
    get moonshot() { return t('Kimi（中国）', 'Kimi (China)'); },
    get zhipu() { return t('智谱 GLM（中国）', 'GLM (China)'); },
  };
  const services = { microsoft: 'Microsoft', google: 'Google' };
  const remember = () => { try { localStorage.setItem(storageKey, 'done'); } catch {} };
  function finish() {
    if (busy) return;
    if (!settingsOnly) remember();
    dialog.close();
    dialog.replaceChildren();
    options.onClose?.();
  }
  dialog.addEventListener('cancel', e => { e.preventDefault(); finish(); });
  window.addEventListener('pageshow', e => {
    if (e.persisted && (dialog.open || auth?.personalModel)) location.reload();
  });

  function show(title, desc, body, part, count = 0) {
    const assets = options.mobile ? 'assets/' : '/';
    const label = step === 'welcome' ? t('学习账号', 'Account') : step === 'model' ? t('AI 导师', 'AI tutor') : t('使用引导', 'Quick tour');
    dialog.dataset.step = step;
    dialog.innerHTML = `<div class="intro-layout">
      <div class="intro-art" aria-hidden="true">
        <div class="intro-brand"><img src="${assets}${options.mobile ? 'logo.png' : 'logo-mark.png'}" alt="">${t('Orikite 知鸢','Orikite')}</div>
        <img class="intro-plane" src="${assets}flight.svg" alt="">
        <div class="intro-caption">${t('从一个问题开始', 'Start with a question')}<br>${t('让知识连成一张图', 'See ideas connect')}</div>
      </div>
      <div class="intro-body">
        <header><span>${label}${count ? '　' + (part + 1) + ' / ' + count : ''}</span>
        ${step==='welcome' && options.switchLanguage ? `<button id="introLanguage" type="button" class="intro-text">${t('English','简体中文')}</button>`:''}
        <button class="intro-text" id="introSkip"  type="button">${settingsOnly ? t('关闭','Close') : count ? t('跳过引导','Skip tour') : step === 'model' ? t('跳过全部','Skip all') : t('关闭','Close')}</button></header>
        <h2 id="introTitle" tabindex="-1">${title}</h2>
        <p class="intro-desc">${desc}</p>${body}
        <p class="intro-error" role="alert" id="introError"></p>
        <button type="button" class="intro-text" id="introReport">${t('错误反馈','Report a problem')}</button>
      </div></div>`;
    if (find('introLanguage')) find('introLanguage').onclick = options.switchLanguage;
    find('introSkip').onclick = finish;
    find('introReport').onclick = window.orikiteReport;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    find('introTitle').focus({ preventScroll: true });
  }

  function lock(value) {
    busy = value;
    dialog.querySelectorAll('button,input,select').forEach(el => el.disabled = value);
    dialog.setAttribute('aria-busy', String(value));
  }

  function welcome() {
    settingsOnly = false;
    step = 'welcome';
    const available = (auth.oauthProviders || []).filter(p => p.enabled && Object.hasOwn(services, p.id));
    const providers = available.map(p => `<button class="intro-provider" type="button" data-signin="${p.id}"><span class="intro-icon ${p.id}" aria-hidden="true">${p.id === 'google' ? 'G' : ''}</span>${t('使用 ' + services[p.id] + ' 继续', 'Continue with ' + services[p.id])}</button>`).join('');
    const password = auth.socialOnly ? '' : `<button class="intro-provider" id="introAccount">${t('登录或注册', 'Sign in or sign up')}</button>`;
    show(t('欢迎使用 Orikite', 'Welcome to Orikite'),
      t('练习、AI 对话和学习报告，登录后跨端续学。', 'Practice, ask your AI tutor and explore your map. Sign in to resume across devices.'),
      `${auth.inviteRequired ? `<label>${t('邀请码','Invitation code')}<input id="introInvite" autocomplete="off"></label>` : ''}
      <div class="intro-options">${providers}${password}</div>
      <p class="intro-note">${available.length ? t('首次登录自动注册。换设备请用同一平台和账号。', 'Your first sign-in creates an account. Use the same provider and account on every device.') : auth.socialOnly ? t('登录暂不可用，仍可浏览示例页面。','Sign-in is unavailable. You can still preview the app.') : ''}</p>
      <div class="intro-or">${t('或', 'or')}</div>
      <button class="intro-primary" id="introGuest">${t('先看看页面', 'Preview Orikite')}</button>
      ${options.playDemo ? `<button type="button" class="intro-text" id="introDemo">${t('▶ 观看操作演示 · 48 秒','▶ Watch the 48-second demo')}</button>` : ''}
      <p class="intro-note">${t('免登录体验内置课程和练习。登录后可保存新作答，AI 对话需自备 API Key。', 'Try lessons and quizzes as a guest. Sign in to save new answers. AI chat requires your own API key.')}</p>
      <div class="intro-info"><a href="${options.nativeLogin ? options.origin : ''}/privacy.html" target="_blank" rel="noopener noreferrer">${t('隐私政策','Privacy')}</a>
      <a href="${options.nativeLogin ? options.origin : ''}/terms.html" target="_blank" rel="noopener noreferrer">${t('服务条款','Terms')}</a></div>`);
    find('introGuest').onclick = finish;
    if (find('introDemo')) find('introDemo').onclick = () => { finish(); options.playDemo(); };
    if (find('introAccount')) find('introAccount').onclick = () => { finish(); options.account(); };
    dialog.querySelectorAll('[data-signin]').forEach(btn => btn.onclick = async () => {
      if (options.nativeLogin) {
        const invite = find('introInvite')?.value.trim() || '';
        finish();
        return options.nativeLogin(btn.dataset.signin, invite);
      }
      lock(true);
      btn.textContent = t('正在前往登录…','Opening sign-in…');
      try {
        const res = await fetch('/api/auth/oauth/start', {
          method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ provider: btn.dataset.signin, inviteCode: find('introInvite')?.value.trim(), web: true, mobile: options.mobile }),
        });
        if (!res.ok) throw new Error();
        const url = new URL((await res.json()).authorizationUrl);
        if (!['https://accounts.google.com','https://login.microsoftonline.com'].includes(url.origin)) throw new Error();
        location.assign(url.href);
      } catch {
        lock(false);
        welcome();
        find('introError').textContent = t('暂时无法登录，请重试或先看看页面。','Could not start sign-in. Retry or preview Orikite.');
      }
    });
  }

  function model(only = true, scope, editing = false) {
    step = 'model';
    settingsOnly = only;
    if (auth.guestMode) return welcome();
    const info = auth.personalModel;
    const next = () => settingsOnly ? finish() : tour(0);
    if (!info) {
      show(t('连接 AI 导师','Connect your AI tutor'), t('选择模型，填入服务商提供的 API Key。你也可以先做练习。','Choose a model and add your provider’s API key. You can practice without one.'),
        `<button class="intro-primary" id="introLocal">${t('打开模型配置','Open model settings')}</button><button class="intro-text" id="introNext">${t('稍后配置','Set up later')}</button>`);
      find('introLocal').onclick = () => { dialog.close(); waitingForLocal = true; options.localSetup(); };
      find('introNext').onclick = next;
      return;
    }
    const device = info.deviceProvider;
    const cloud = info.cloudProvider;
    const selected = scope || (cloud && !device ? 'cloud' : 'device');
    const local = selected === 'device';
    const active = local ? device : cloud;
    const locations = [
      ['device', t('仅保存在本机', 'This device only'), device, t('仅此设备可用', 'Only here')],
      ['cloud', t('加密保存到云端', 'Encrypted cloud'), cloud, t('同账号三端同步', 'Sync across devices')],
    ];
    const tabs = locations.map(([id, title, provider, note]) => `<button type="button" class="key-location" data-scope="${id}"
      aria-pressed="${id === selected}"><span>${title}</span><small>${provider ? labels[provider] : note}</small></button>`).join('');
    const help = local
      ? t('密文只保存在当前浏览器或 App。清除本机数据后需重新填写。', 'The encrypted key stays in this browser or app. Clearing its data removes the key.')
      : t('密钥加密保存在服务器。同一账号登录网页、桌面和手机后可直接使用。', 'Your encrypted key is stored on the server for use across web, desktop and mobile.');
    const precedence = device && !local
      ? t('本机密钥优先。移除本机密钥后，这台设备会使用云端配置。', 'Your device key takes priority here. Remove it to use the cloud key.')
      : local && cloud ? t('本机配置优先，不改变其他设备使用的云端密钥。','A device key overrides your cloud key here only.') : '';
    const activeModel = local ? info.deviceModel : info.cloudModel;
    const saved = active && !editing;
    const choices = info.choices.filter(p => Object.hasOwn(labels, p.id));
    const select = choices.map(p => `<option value="${p.id}" ${p.id === active ? 'selected' : ''}>${labels[p.id]}</option>`).join('');
    show(settingsOnly ? t('API 密钥管理', 'Manage API keys') : t('连接 AI 导师', 'Connect your AI tutor'),
      info.provider ? t('正在使用', 'Using') + ' ' + labels[info.provider] + ' · ' + (device ? t('本机密钥','Device key') : t('云端密钥','Cloud key'))
        : t('AI 对话与答疑需要个人 API Key。暂不配置也能练习、查看图谱和报告。','Chat and AI hints need your own key. You can practice and view maps and reports without one.'),
      `<div class="key-locations" role="group" aria-label="${t('密钥保存位置','Key storage')}">${tabs}</div>
      <p class="intro-note key-help">${help} ${precedence}</p>
      ${saved ? `<div class="key-saved">
        <strong>${labels[active]}<small id="keyCurrentModel"></small></strong><button id="keyEdit" class="intro-text">${t('切换模型或密钥','Edit model or key')}</button>
        <button id="introRemove" class="intro-text">${t('移除','Remove')}</button>
      </div>${local ? `<button class="intro-provider" id="keyMove">${t('转存到云端','Move to encrypted cloud')}</button>` : ''}`
      : !info.available || (local && !info.deviceAvailable) ? `<p class="intro-error">${t('当前无法安全保存到此位置，请检查浏览器存储权限或稍后重试。','Secure storage is unavailable here. Check browser permissions or try later.')}</p>`
      : `<form id="introForm" autocomplete="off">
        <label>${t('模型服务','Model provider')}<select id="introProvider">${select}</select></label>
        <label>${t('选择模型','Model')}<select id="introModel"></select></label>
        <input id="introCustom" hidden maxlength="96" autocapitalize="none" autocomplete="off" spellcheck="false" aria-label="${t('自定义模型 ID','Custom model ID')}" placeholder="${t('输入服务商提供的模型 ID','Enter your provider’s model ID')}">
        <div class="intro-field"><label for="introKey">API Key</label><a id="introDocs" target="_blank" rel="noopener noreferrer">${t('获取密钥 ↗', 'Get a key ↗')}</a></div>
        <input id="introKey" type="password" required autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="512" placeholder="${t('粘贴服务商提供的密钥','Paste your provider key')}">
        <p class="intro-note">${t('验证和调用时，Orikite 服务器会临时解密或处理密钥。验证会发送一次简短请求，服务商可能计费。','Orikite processes the key on the server for verification and AI requests. The short verification request may incur provider fees.')}</p>
        <button type="submit" id="introVerify" class="intro-primary">${local ? t('验证并保存到本机', 'Verify and save locally') : t('验证并加密保存到云端', 'Verify and save to cloud')}</button>
      </form>`}
      <div id="keyConfirm" hidden></div>
      <div class="intro-actions">
      ${editing ? `<button class="intro-text" id="keyCancel">${t('取消更换','Cancel')}</button>` : ''}
      <button id="introNext" class="${saved ? 'intro-primary' : 'intro-text'}">${settingsOnly ? t('完成','Done') : info.provider ? t('继续','Continue') : t('稍后配置，继续引导','Set up later')}</button></div>`);
    dialog.querySelectorAll('[data-scope]').forEach(btn => btn.onclick = () => {
      if (btn.dataset.scope !== selected) model(only, btn.dataset.scope);
    });
    find('introNext').onclick = next;
    const provider = find('introProvider');
    if (provider) {
      const models = find('introModel');
      const custom = find('introCustom');
      const key = find('introKey');
      models.onchange = () => {
        custom.hidden = !!models.value;
        custom.required = !models.value;
      };
      provider.onchange = () => {
        const choice = choices.find(p => p.id === provider.value);
        const reuse = active === choice.id;
        const list = choice.models || [choice.model];
        models.replaceChildren(...list.map((id, i) => new Option(i ? id : id + t(' · 推荐', ' · Recommended'), id)),
          new Option(t('自定义模型 ID…', 'Custom model ID…'), ''));
        const selectedId = (reuse && activeModel) || choice.model;
        models.value = list.includes(selectedId) ? selectedId : '';
        custom.value = models.value ? '' : selectedId;
        models.onchange();
        key.value = '';
        key.required = !reuse;
        key.placeholder = reuse ? t('留空沿用已保存的密钥', 'Leave blank to keep saved key') : t('粘贴服务商提供的密钥','Paste your provider key');
        find('introDocs').href = choice.docs;
        find('introError').textContent = '';
      };
      provider.onchange();
      find('introForm').onsubmit = e => {
        e.preventDefault();
        const apiKey = find('introKey').value.trim();
        find('introKey').value = '';
        const model = models.value || custom.value.trim();
        if (!busy) apply({ provider: provider.value, model, apiKey, reuse: !apiKey && active === provider.value });
      };
    }
    if (editing) find('keyCancel').onclick = () => model(only, selected);
    if (saved) {
      find('keyCurrentModel').textContent = activeModel || '';
      find('keyEdit').onclick = () => model(only, selected, true);
      find('introRemove').onclick = () => confirmChange(false);
      if (local) find('keyMove').onclick = () => confirmChange(true);
    }

    function confirmChange(move) {
      const note = move
        ? t('将本机密钥加密保存到云端，替换已有的云端密钥并移除本机副本。', 'Save this device key to the cloud, replacing any existing cloud key, then remove the device copy.')
        : local ? t('移除本机密钥？其他设备不受影响。', 'Remove the key on this device only?')
          : t('移除云端密钥？所有使用它的设备都将停止使用。','Remove this cloud key for all devices?');
      const box = find('keyConfirm');
      box.hidden = false;
      box.innerHTML = `<p>${note}</p><div class="intro-actions"><button id="keyNo" class="intro-text">${t('取消','Cancel')}</button>
        <button id="keyYes" class="intro-primary">${move ? t('确认转存','Move key') : t('确认移除','Remove key')}</button></div>`;
      find('keyNo').onclick = () => model(only, selected);
      find('keyYes').onclick = () => apply(move ? { move: true } : { remove: true });
      find('keyNo').focus();
    }

    async function apply(change) {
      const owner = auth;
      const button = find('keyYes') || find('introVerify');
      const old = button.textContent;
      lock(true);
      button.textContent = t('处理中…','Working…');
      let result;
      try {
        result = await EduKeys.configure({ ...change, scope: change.move ? 'cloud' : selected, version: info.version });
      } catch {}
      lock(false);
      if (owner !== auth) return;
      if (result?.ok) {
        model(only, change.move ? 'cloud' : selected);
        if (!change.remove) find('introNext').focus();
        return;
      }
      button.textContent = old;
      const errors = {
        session_changed: t('登录已变化，请刷新页面。','Sign-in changed. Refresh this page.'),
        invalid_model: t('请填写模型 ID，不要填写网址。','Enter a model ID, not a URL.'),
        invalid_key: t('密钥格式不正确，请重新粘贴完整密钥。','Check that you pasted the entire key.'),
        key_changed: t('其他设备已更新密钥，请确认最新配置后再操作。','Another device updated the key. Review the new settings first.'),
        storage_unavailable: t('无法安全保存，请检查存储权限后重试。','Unable to save securely. Check storage permissions.'),
      };
      if (result?.error === 'key_changed') model(only, selected);
      find('introError').textContent = errors[result?.error] || t('未能连接。请检查密钥、模型权限与网络后重试。','Could not connect. Check your key, model access and network.');
      find('introError').scrollIntoView({ block: 'nearest' });
    }
  }

  function tour(part = 0) {
    step = 'tour';
    settingsOnly = false;
    if (auth.guestMode) return welcome();
    const chat = !needsKey();
    const week = t([...'一二三四五六日'],[...'MTWTFSS']);
    const mobile = options.mobile;
    const pages = [
      [t('先认识学习空间','Find your way around'), mobile
        ? t('底栏切换学习、对话、练习和我的。点首页右上角的图表看报告，点头像管理账号。','Use the bottom tabs for Study, Chat, Practice and Me. The chart opens reports and your avatar opens your account.')
        : t('左侧栏切换主页、对话、课件、练习、图谱和报告。左下角头像可以管理账号与语言。','Use the left sidebar to switch views. Select your avatar at the bottom for account and language settings.'),
        `<strong>${t('主页 · 继续学习','Home · Continue learning')}</strong><p>${t('点「继续学习」回到上次的章节。打开大纲可以直接选其他小节。','Resume your last lesson, or choose another section from the outline.')}</p>`, 'home', t('进入主页','Open home')],
      [t('把自己的资料变成课程','Study your own materials'), mobile
        ? t('首页「我的课件」会显示电脑上同步的课程。点课程名就能接着学，不用再选文件。','Find My courses on Home. Tap a synced course to resume without importing its files again.')
        : t('在左侧「我的课件」选择 PDF、Word 或 PPT，检查章节和课名，再选择保存位置。','Open My courses on the left, select a PDF, Word or PowerPoint file and check the chapter preview.'),
        `<strong>${t('创建并同步','Create and sync')}</strong><p>${t('加密保存课名和文字讲义，原文件留在本机。','Save the title and lessons encrypted. The original file stays on this device.')}</p><small>${t('「仅存本机」也会同步进度，以后可以从「管理」同步课件。','Local courses still sync progress. Use Manage to sync the course later.')}</small>`, 'library', t('打开我的课件','My courses')],
      [t('从一道题开始','Start with one question'), t('在「练习」里选择知识点，答完就能看到解析。现在可以试试这道题，不计入成绩。','Select a topic in Practice to see feedback after each answer. This example is ungraded.'),
        `<strong>${t('哪一个是合法的 Python 变量名？','Which Python variable name is valid?')}</strong><div class="intro-sample"><button>2name</button><button>user_name</button></div><p id="introFeedback" role="status"></p>`, 'practice', t('去练习','Practice')],
      [t('卡住了，试试提问','Ask when you get stuck'), t('对话里点 Skill，选择分步教学、写作修改，也可以自己导入教学指令。','Open Skill in chat to learn step by step, work on your writing or import teaching instructions.'),
        `<strong>${t('试试这样问','Try this prompt')}</strong><p>${t('我想学摄影。请用生活里的例子讲解快门速度。','I want to learn photography. Explain shutter speed with an everyday example.')}</p>${!chat ? `<small>${auth.guestMode ? t('登录后可设置 AI 导师。','Sign in to set up your AI tutor.') : t('稍后可在账号菜单中设置 API Key。','You can add a key later from your account.')}</small>` : ''}`, 'chat', t('打开对话','Open chat')],
      [t('沿着箭头找先修知识','Follow the arrows'), t('点开图谱里的知识点，查看关联内容、记下理解。学习报告会显示练习进度和错题。','Open a topic on your map to see connections and add notes. Your report shows practice progress and mistakes.'),
        `<strong>${t('知识图谱','Knowledge map')}</strong><div class="intro-map"><span>${t('变量','Variables')}</span>→<span>${t('条件判断','If statements')}</span>→<span>${t('循环','Loops')}</span></div><small>${auth.guestMode ? t('登录后可跨端续学。','Sign in to resume across devices.') : t('跨端同步进度和每段对话最近 10 条消息。笔记与更早消息只在本机。','Progress and the last 10 messages per conversation sync. Notes and older messages stay here.')}</small>`, 'map', t('看图谱','View map')],
      [t('回顾进度，记录今天','Review your progress'),mobile
        ? t('在「学习」页打卡，点开打卡日历分享海报。「我的」里可以查看学习报告、切换语言或重看引导。','Check in on Study and share a poster from your calendar. In Me, open reports, change the language or replay this tour.')
        : t('主页的打卡日历记录学习日期，可分享海报。左侧「报告」会展示需要复习的知识点。','Check in and share a poster from your home calendar. Open Reports on the left to find topics worth reviewing.'),
        `<strong>${t('打卡日历','Study calendar')}</strong><div class="intro-week">${week.map((s,i)=>`<span class="${i<4?'done':''}">${s}</span>`).join('')}</div><small>${t('示意 · 彩色日期代表已学习，橙圈代表今天。','Example · Color marks a study day. The ring marks today.')}</small>`,'report',t('查看报告','Open report')],
    ];
    const [title, desc, sample, target, action] = pages[part];
    const names = t(['主页','课件','练习','对话','图谱','报告'],['Home','Courses','Practice','Chat','Map','Report']);
    const places = mobile ? [t('底栏 · 学习','Study tab'),t('学习 · 我的课件','Study · My courses'),t('底栏 · 练习','Practice tab'),t('底栏 · 对话','Chat tab'),t('学习 · 知识图谱','Study · Map'),t('我的 · 学习报告','Me · Report')] : null;
    const nav = pages.map((_,i)=>`<button type="button" data-guide="${i}" aria-current="${part===i?'step':'false'}">${names[i]}</button>`).join('');
    show(title, desc, `<nav class="intro-tabs">${nav}</nav><div class="intro-demo"><div class="intro-place">${mobile?places[part]:t('左侧栏 · ','Sidebar · ')+names[part]}</div>${sample}</div>
      <div class="intro-actions">
        ${part ? `<button class="intro-text" id="introPrev">${t('上一步','Back')}</button>` : ''}
        <button id="introNext" class="intro-primary">${part < pages.length - 1 ? t('下一步','Next') : t('开始学习','Start learning')}</button>
      </div>${target === 'chat' && !chat ? '' : `<button id="introTry" class="intro-text">${action} →</button>`}`, part, pages.length);
    dialog.querySelectorAll('[data-guide]').forEach(b=>b.onclick = () => tour(Number(b.dataset.guide)));
    dialog.querySelectorAll('.intro-sample button').forEach((button, index) => button.onclick = () => {
      dialog.querySelectorAll('.intro-sample button').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
      find('introFeedback').textContent = index ? t('答对了！变量名可以用下划线连接单词。','Correct! An underscore can join words.') : t('变量名不能以数字开头。再试一次。','A name cannot start with a digit. Try again.');
    });
    if (part) find('introPrev').onclick = () => tour(part - 1);
    find('introNext').onclick = () => part < pages.length - 1 ? tour(part + 1) : finish();
    if (find('introTry')) find('introTry').onclick = () => { finish(); options.go(target); };
  }

  function init(config) {
    options = config;
    auth = config.auth;
    storageKey = 'edupilot:intro:1:' + (config.origin || location.origin) + ':' + (auth.user?.uid || (auth.guestMode ? 'guest' : 'local'));
    if (dialog.open) dialog.close();
    busy = false;
    const url = new URL(location.href);
    const login = url.searchParams.get('signin');
    if (login) {
      url.searchParams.delete('signin');
      history.replaceState(history.state, '', url);
    }
    if (auth.guestMode && login) {
      welcome();
      if (login === 'cancelled') find('introError').textContent = t('已取消登录。你可以重试或先看看页面。','Sign-in cancelled. Retry or preview Orikite first.');
      if (login === 'failed') find('introError').textContent = t('登录未完成，请重试或先看看页面。','Sign-in failed. Retry or preview Orikite first.');
      return;
    }
    if (url.searchParams.get('lesson') || (auth.guestMode && (config.preview || url.searchParams.get('demo') === '1'))) return;
    try { if (localStorage.getItem(storageKey)) return; } catch {}
    if (auth.guestMode) welcome();
    else if (auth.personalModel || (config.localSetup && !config.ready)) model(false);
    else tour();
  }
  function needsKey() {
    const info = auth?.personalModel;
    return info?.required && !info.provider;
  }
  return { init, welcome, async model() {
    if (auth?.personalModel) await EduKeys.refresh();
    model();
  }, async tour() {
    if (auth?.personalModel) await EduKeys.refresh();
    tour();
  }, needsKey, active: () => dialog.open,
    resume() { if (waitingForLocal) { waitingForLocal = false; tour(); } } };
})();
