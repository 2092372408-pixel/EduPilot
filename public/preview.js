// Signed-out visitors only receive sample views, without the learning runtime.
window.EduPreview = (() => {
  const requested = new URLSearchParams(location.search).get('lang');
  if (['en','zh'].includes(requested)) localStorage.setItem('eduowl_lang',requested);
  const language = localStorage.getItem('eduowl_lang') || localStorage.getItem('edupilot_mobile_lang') ||
    document.documentElement.dataset.autoLang || (/^zh/i.test(navigator.language)?'zh':'en');
  const t = (zh,en) => language === 'en' ? en : zh;
  function switchLanguage() {
    const url = new URL(location.href);
    url.searchParams.set('lang',t('en','zh'));
    if (!document.getElementById('firstRun')?.open) {
      const current = document.querySelector('[data-preview][aria-current="page"]');
      if (current) url.searchParams.set('view',current.dataset.preview);
    }
    location.replace(url.href);
  }
  const pages = [
    ['home', t('主页','Home'), 'M3 10 12 3l9 7v10H3z M9 20v-6h6v6'],
    ['chat', t('AI 对话','Tutor chat'), 'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 3V6a2 2 0 0 1 2-2Z M8 9h8 M8 13h5'],
    ['choice', t('练习','Practice'), 'M9 5h11M9 12h11M9 19h11M3 5l1 1 2-3M3 12l1 1 2-3M3 19l1 1 2-3'],
    ['knowledge', t('图谱','Map'), 'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4'],
    ['report', t('报告','Report'), 'M4 3v17h17M9 15v-5M14 15V5M19 15V9'],
    ['account', t('我的','Me'), 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 7 0 1 1 16 0'],
  ];
  const topics = [t('变量与基本类型','Variables and types'), t('条件判断','Conditions'), t('循环与迭代','Loops'), t('函数与作用域','Functions and scope')];
  function sample(page, assets) {
    switch (page) {
      case 'chat': return `<h1>${t('AI 对话','Tutor chat')}</h1><div class="pv-card pv-chat"><small>Skill · ${t('换种讲法','Explain it again')}</small>
        <p>${t('为什么样本越大，调查不一定越准？','Why can a survey be misleading even with a large sample?')}</p>
        <h3>${t('AI 导师','AI tutor')}</h3>${t('想知道全城有多少人喜欢跑步，却只在马拉松终点做调查。即使问遍所有选手，也很难代表整座城市。你会换到哪些地方去问？','Imagine asking every runner at a marathon finish line how much they like running. Would they represent your whole city? Where else could you recruit people?')}
        <div class="pv-empty">${t('登录并配置 API Key 后，可选择或导入自己的 Skill。','Sign in and add your API key to select or import a skill.')}</div></div>`;
      case 'choice': return `<h1>${t('随堂练习','Practice')}</h1><div class="pv-card"><small>${t('Python 编程入门','Python basics')}　 /　 ${topics[1]}</small>
        <h2>${t('执行下面的代码，屏幕上会显示什么？','What does this program print?')}</h2><pre>score = 95
if score &gt;= 90:
    print("${t('优秀','Excellent')}")
elif score &gt;= 60:
    print("${t('及格','Pass')}")</pre>
        ${[t('优秀','Excellent'),t('及格','Pass'),t('优秀和及格','Both'),t('没有输出','No output')].map((v,i)=>`<div class="pv-option"><b>${'ABCD'[i]}</b>${v}</div>`).join('')}</div>`;
      case 'knowledge': return `<h1>${t('知识图谱','Knowledge map')}</h1><div class="pv-card"><small>${t('Python 编程入门','Python basics')}　 /　 ${t('知识点关系','Concept connections')}</small>
        <div class="pv-map"><b>${t('变量与赋值　·　常见数据类型','Variables and data types')}</b><span>↓</span><b>${t('条件判断','Conditions')}</b><span>↓</span><b>${t('循环 for / while','Loops with for / while')}</b></div>
        <h2>${t('条件判断','Conditions')}</h2>${t('变量保存了数据。用条件表达式判断数据，就可以让程序选择不同的执行路径。','Variables hold data. A condition lets your program decide which path to take.')}</div>`;
      case 'report': return `<h1>${t('学习报告','Study report')}</h1><div class="pv-card"><small>${t('本周概览 · 示例数据','This week · Sample data')}</small><h2>${t('答对 8 / 10 道题','8 of 10 correct')}</h2>
        ${topics.map((x,i)=>`<p class="pv-meter">${x}<strong>${[100,80,60,40][i]}%</strong></p><div class="pv-line"><i style="width:${100-20*i}%"></i></div>`).join('')}
        <h3>${t('下一步建议','Up next')}</h3>${t('复习循环的终止条件，再试试用函数整理重复的逻辑。','Review loop conditions, then turn repeated steps into functions.')}</div>`;
      case 'account': return `<h1>${t('个人中心','Account')}</h1><div class="pv-card"><h2>${t('访客','Guest')}</h2>${t('登录后可管理自己的学习空间。','Sign in to manage your workspace.')}
        ${[[t('API 密钥管理','API keys'),t('仅本机或加密云端','Local or encrypted cloud')],[t('学习进度','Progress'),t('同账号跨端同步','Sync across devices')],[t('设备与安全','Security'),t('管理已登录设备','Manage devices')],[t('使用引导','Quick tour'),t('随时重新查看','Replay any time')]].map(([a,b])=>`<p class="pv-setting"><b>${a}</b><span>${b}</span></p>`).join('')}</div>`;
      default: return `<div class="pv-hero"><div><small>${t('Orikite 知鸢','Orikite')}</small><h1>${t('今天想学什么？','What would you like to learn?')}</h1><p>${t('从一门课开始，或让 AI 导师分步讲解你感兴趣的问题。','Pick a course or ask your tutor to break down a topic step by step.')}</p><button type="button" data-start-study>${t('开始学习','Start learning')} →</button></div>
        <div class="pv-figure" aria-hidden="true"></div></div>
        <div class="discover"></div>
        ${assets === '/' ? `<h2 id="demoTitle">${t('48 秒了解 Orikite','Orikite in 48 seconds')}</h2>
        <video id="demo" controls playsinline preload="none" aria-labelledby="demoTitle" poster="/demo-cover${t('','-en')}.jpg?v=3" src="/edupilot-${t('zh','en')}.mp4?v=3"></video>` : ''}
        <h2>${t('示例课程 · Python 入门','Sample course · Python basics')}</h2><div class="pv-card pv-list">
        ${topics.map((topic,i)=>`<div><b>0${i+1}</b>${topic}</div>`).join('')}</div>`;
    }
  }

  function show(auth, mobile, nativeLogin) {
    const native = !!nativeLogin;
    const assets = native ? 'assets/' : '/';
    const root = document.getElementById('previewRoot');
    const origin = native ? 'https://edupilot.online' : '';
    document.documentElement.lang = language;
    document.title = t('Orikite · 学习空间预览','Orikite · Preview');
    root.hidden = false;
    root.innerHTML = `<aside><div class="pv-brand"><img src="${assets}${native?'logo.png':'logo-mark.png'}" alt="">Orikite</div>
      <nav aria-label="页面预览">${pages.map(([id,title,d])=>`<button type="button" data-preview="${id}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${title}</button>`).join('')}</nav></aside>
      <section><header><div><strong>${t('只读预览','Preview')}</strong><span>${t('登录后即可开始学习','Sign in to learn')}</span></div><button type="button" id="previewLanguage">${t('EN','中文')}</button><button type="button" id="previewLogin">${t('登录 / 注册','Sign in')}</button></header>
      <article></article><footer>${t('示例内容，不记录学习进度','Examples only. Progress is not saved.')}<br><a href="https://github.com/2092372408-pixel/Orikite/releases/latest" target="_blank" rel="noopener noreferrer">${t('下载 Windows / macOS 桌面版','Download for Windows / macOS')}</a>　<a href="${origin}/privacy.html" target="_blank" rel="noopener noreferrer">${t('隐私政策','Privacy')}</a>　<a href="${origin}/terms.html" target="_blank" rel="noopener noreferrer">${t('服务条款','Terms')}</a></footer></section>`;
    window.placeOrikiteReport?.();
    function render(page) {
      root.querySelectorAll('[data-preview]').forEach(btn => btn.setAttribute('aria-current', btn.dataset.preview === page ? 'page' : 'false'));
      root.querySelector('article').innerHTML = sample(page, assets);
      const start = root.querySelector('[data-start-study]');
      if (start) {
        start.onclick = () => EduStart.welcome();
        window.OrikiteLibrary?.shelf(root.querySelector('.discover'));
      }
      root.querySelector('section').scrollTop = 0;
    }
    const url = new URL(location.href);
    const direct = { '/choice.html':'choice','/knowledge-graph.html':'knowledge','/report.html':'report','/coding.html':'choice','/learning-lab.html':'choice' };
    const page = url.searchParams.get('view') || direct[url.pathname];
    render(pages.some(([id]) => id === page) ? page : 'home');
    root.querySelectorAll('[data-preview]').forEach(btn => btn.onclick = () => render(btn.dataset.preview));
    root.querySelector('#previewLanguage').onclick = switchLanguage;
    root.querySelector('#previewLogin').onclick = () => EduStart.welcome();
    const desktop = /Electron\//.test(navigator.userAgent);
    if (url.searchParams.get('demo') === '1' && root.querySelector('#demo')) {
      root.querySelector('#demo').scrollIntoView({block:'center'});
    }
    EduStart.init({ auth, mobile, preview: !native, playDemo: native ? null : () => {
      if (!root.querySelector('#demo')) render('home');
      const video = root.querySelector('#demo');
      video.scrollIntoView({block:'center'});
      video.play().catch(() => video.focus());
    }, language: () => language, switchLanguage, origin: origin || location.origin,
      account: () => location.assign('/login.html'),
      nativeLogin: nativeLogin || (desktop ? (provider, invite) => desktopLogin(provider, invite) : null) });
  }

  async function desktopLogin(provider, invite) {
    const ctrl = new AbortController();
    const prompt = document.createElement('dialog');
    prompt.className = 'pv-code';
    prompt.innerHTML = '<h2>请在系统浏览器中完成登录</h2><p>只在自己发起的登录页面填写此设备确认码。</p><strong>正在连接…</strong><button type="button">取消登录</button>';
    document.body.append(prompt);
    prompt.showModal();
    prompt.querySelector('button').onclick = () => ctrl.abort();
    prompt.oncancel = () => ctrl.abort();
    try {
      await EduOAuth.login({ provider, inviteCode: invite, deviceName: 'Orikite Desktop', signal: ctrl.signal,
        request: async (path, data, signal) => (await fetch(path, { method: 'POST', signal, redirect: 'error', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })).json(),
        openBrowser: async url => {
          if (new URL(url).origin !== location.origin) throw new Error();
          window.open(url, '_blank', 'noopener');
        },
        onWaiting: code => { prompt.querySelector('strong').textContent = code; },
      });
      location.replace('/');
    } catch {
      location.replace('/?signin=' + (ctrl.signal.aborted ? 'cancelled' : 'failed'));
    }
  }
  return { show };
})();

if (document.body.classList.contains('preview-page')) {
  fetch('/api/auth/me', { cache: 'no-store' }).then(res => res.json()).then(auth => {
    const mobile = location.pathname.startsWith('/mobile/');
    if (auth.authenticated) return location.replace(mobile ? '/mobile/' : '/');
    if (!auth.guestMode) throw new Error();
    EduPreview.show(auth, mobile, null);
  }).catch(() => { document.getElementById('previewRoot').innerHTML = '<p class="pv-loading">暂时无法连接，请<a href="/">重新加载</a>。</p>'; });
}
