// Shared by desktop, mobile web and the public trial. Only published lessons
// are preloaded. Progress is requested separately under the current identity.
window.OrikiteStudy = (() => {
  const modal = document.createElement('dialog');
  modal.className = 'study-library lesson-window';
  modal.setAttribute('aria-labelledby', 'lesson-heading');
  document.body.append(modal);
  const lang = () => document.documentElement.lang.startsWith('en') ? 'en' : 'zh';
  const t = (zh, en) => lang() === 'en' ? en : zh;
  const guest = () => document.getElementById('previewRoot')?.hidden === false;
  const editions = new Map();
  const attempts = new Map();
  const signals = new Set();
  let serial = 0;
  let identity;
  let changed = false;
  modal.addEventListener('close', () => {
    if (modal.open) return;
    serial++;
    if (changed) window.dispatchEvent(new Event('orikite:practice'));
    changed = false;
  });
  const add = (parent, tag, text, css) => {
    const el = document.createElement(tag);
    el.textContent = text;
    if (css) el.className = css;
    parent.append(el);
    return el;
  };
  const button = (parent, label, click, css) => {
    const el = add(parent, 'button', label, css);
    el.type = 'button';
    el.onclick = click;
    return el;
  };
  function signal(name) {
    if (!guest() || signals.has(name)) return;
    signals.add(name);
    fetch('/api/guest/trial/' + name, {method:'POST', credentials:'omit', keepalive:true}).catch(() => {});
  }
  async function request(path, body) {
    const method = body ? 'POST' : 'GET';
    if (window.EduMobileApi) {
      const result = await window.EduMobileApi.request(path, {method, body});
      if (!result.ok) throw Error('request');
      return result.data;
    }
    const response = await (window.eduFetch || fetch)(path, {
      method, headers:{'Content-Type':'application/json'}, body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw Error('request');
    return response.json();
  }
  function preload() {
    const key = lang();
    if (!editions.has(key)) {
      const pending = request('/api/guest/lessons?lang=' + key).then(r => r.courses);
      editions.set(key, pending);
      pending.catch(() => editions.delete(key));
    }
    return editions.get(key);
  }
  function header(title, back) {
    modal.replaceChildren();
    const head = add(modal, 'header', '');
    if (back) button(head, '‹', back).ariaLabel = t('课程目录','Outline');
    const h = add(head, 'h2', title);
    h.id = 'lesson-heading';
    h.tabIndex = -1;
    button(head, '×', () => modal.close()).ariaLabel = t('关闭','Close');
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
    h.focus({preventScroll:true});
  }
  function report(root) {
    root.replaceChildren();
    add(root, 'h2', t('本次试学','Your trial'));
    let total = 0, correct = 0;
    for (const item of attempts.values()) {
      total += item.count;
      correct += item.right;
      add(root, 'p', item.title + ' · ' + item.right + ' / ' + item.count);
    }
    add(root,'strong', t('累计答对 ','Correct answers ') + correct + ' / ' + total);
    if (!total) add(root,'p',t('先学一节，答题后在这里查看结果。','Take a lesson to see your results here.'));
    for (const item of attempts.values()) if (item.right < item.count) {
      button(root, t('复习 · ','Review · ') + item.title, () => open(item.course, item.topic), 'lib-row');
    }
    add(root,'p',t('试学记录只在当前页面保留。登录后新作答会保存到账号。','Trial results last until reload. New answers after sign-in are saved to your account.'));
    button(root,t('登录后继续学习','Sign in to continue'),()=>{ if (modal.open) modal.close(); window.EduStart.welcome(); },'lib-primary');
  }
  async function open(id, initial) {
    const token = ++serial;
    const key = lang();
    const trial = guest();
    header(t('正在打开课程…','Opening course…'));
    const current = () => modal.open && token === serial && lang() === key && guest() === trial;
    try {
      const courses = await preload();
      const course = courses.find(c => c.id === id);
      if (!course) throw Error('course');
      let sessionId, records = {};
      if (!trial) {
        const me = await request('/api/auth/me');
        const uid = me.user?.uid || (me.authMode === 'local' && localStorage.getItem('eduowl_uid'));
        if (!me.authenticated || !uid) throw Error('sign in');
        sessionId = uid + '@' + id;
        const data = await request('/api/course?' + new URLSearchParams({sessionId,lang:key}));
        if (data.course?.id !== id) throw Error('course scope');
        records = data.learning?.kps || {};
        identity = uid;
      }
      if (!current()) return;
      const topics = course.chapters.flatMap(ch => ch.knowledgePoints.map(kp => ({...kp, chapter:ch.title})));
      const done = (kp) => trial ? attempts.get(kp.id)?.complete :
        kp.quiz.every(q => records[kp.id]?.answeredQuestions?.includes(q.q) ||
          records[kp.id]?.quizHistory?.some(h => h.question === q.q));
      function outline() {
        header(course.title);
        add(modal,'p',course.description);
        for (const ch of course.chapters) {
          add(modal,'h3',ch.title);
          for (const topic of ch.knowledgePoints) {
            button(modal,(done(topic) ? '✓ ' : '') + topic.title,()=>read(topics.findIndex(k=>k.id===topic.id)), 'lib-row');
          }
        }
        add(modal,'p',t('✓ 表示已做完本节练习。掌握程度另按复习测验计算。','✓ marks completed exercises. Mastery is assessed separately in a review test.'));
      }
      function read(index) {
        const kp = topics[index];
        header(course.title, outline);
        signal('start');
        const nav = add(modal,'div','','lesson-nav');
        add(nav,'small',(index+1)+' / '+topics.length+'  ·  '+kp.chapter);
        button(nav,t('课程目录','Outline'),outline);
        add(modal,'h3',kp.title,'lesson-name');
        add(modal,'p',kp.summary);
        const points = add(modal,'ul','');
        for (const point of kp.keyPoints) add(points,'li',point);
        add(modal,'strong',t('跟着例子看','Worked example'));
        add(modal,'div',kp.example.replace(/^```\w*\n?|\n?```$/g,''),'lesson-example');
        add(modal,'strong',t('容易混淆的地方','Watch out for'));
        for (const tip of kp.pitfalls) add(modal,'p',tip);
        const actions = add(modal,'div','','lib-actions');
        button(actions,t('做随堂练习','Try the quiz')+'  →',()=>quiz(index,0,[]),'lib-primary');
        if (index+1 < topics.length) button(actions,t('下一节','Next lesson'),()=>read(index+1));
        if (!trial) button(modal,t('在对话里学习这一节','Discuss this lesson'),()=>{
          modal.close();
          if (window.EduMobileApi) window.dispatchEvent(new CustomEvent('orikite:discuss',{detail:{id,topic:kp.id}}));
          else window.top.location.href = '/?' + new URLSearchParams({course:id,kp:kp.id,ask:'1',lang:key});
        });
      }
      function quiz(index, n, results) {
        const kp = topics[index], q = kp.quiz[n];
        header(kp.title, outline);
        add(modal,'small',t('随堂练习','Practice')+'  ·  '+(n+1)+' / '+kp.quiz.length);
        add(modal,'h3',q.q);
        const choices = add(modal,'div','','lesson-choices');
        const status = add(modal,'p','');
        status.role='status';
        const actions = add(modal,'div','','lib-actions');
        let locked = false;
        q.options.forEach((option,i)=>{
          const letter = 'ABCD'[i];
          button(choices,letter+'　'+option,()=>{
            if (locked || !current()) return;
            locked = true;
            const correct = letter === q.answer;
            const payload = trial ? null : {sessionId,kind:'choice',kpId:kp.id,question:q.q,userAnswer:letter,requestId:crypto.randomUUID()};
            [...choices.children].forEach((b,j)=>{
              b.disabled = true;
              if ('ABCD'[j] === q.answer) b.classList.add('lesson-right');
              else if (j === i) b.classList.add('lesson-wrong');
            });
            const feedback = (correct ? t('答对了。','Correct. ') : t('正确答案是 ','Correct answer: ')+q.answer+'  ')+q.explanation;
            const result = [...results, correct];
            const last = n+1 === kp.quiz.length;
            function next() {
              status.textContent = feedback;
              if (!trial) add(status,'small',t('已保存','Saved'));
              button(actions,last?t('查看本节结果','Lesson results'):t('下一题','Next question'),()=>{
                if (!last) quiz(index,n+1,result);
                else finish(index,result);
              },'lib-primary').focus({preventScroll:true});
              button(actions,t('回看讲义','Read again'),()=>read(index));
              status.scrollIntoView?.({block:'nearest'});
            }
            if (trial) {
              signal('answer');
              const prev = attempts.get(kp.id);
              attempts.set(kp.id,{title:kp.title,course:id,topic:kp.id,count:(prev?.count||0)+1,
                right:(prev?.right||0)+Number(correct),complete:prev?.complete||last});
              if (last) signal('finish');
              next();
              return;
            }
            async function persist() {
              if (!current() || identity+'@'+id!==sessionId) return;
              actions.replaceChildren();
              status.textContent = feedback + t(' 正在保存…',' Saving…');
              try {
                const saved = await request('/api/coding/record?lang='+key,payload);
                if (!saved.ok || !saved.verified || saved.correct !== correct) throw Error('record');
                const record = records[kp.id] ||= {};
                (record.answeredQuestions ||= []).push(q.q);
                if (current()) { changed = true; next(); }
                else window.dispatchEvent(new Event('orikite:practice'));
              } catch {
                if (!current()) return;
                status.textContent = feedback+t(' 未确认保存，请重试。',' Save not confirmed. Please retry.');
                button(actions,t('重试保存','Retry save'),persist,'lib-primary');
              }
            }
            persist();
          });
        });
      }
      function finish(index, result) {
        const kp = topics[index];
        header(course.title,outline);
        add(modal,'h3',kp.title+' · '+t('本节答对 ','Correct ')+result.filter(Boolean).length+' / '+result.length,'lesson-name');
        for (const [i,right] of result.entries()) if (!right) {
          add(modal,'strong',kp.quiz[i].q);
          add(modal,'p',kp.quiz[i].explanation);
        }
        const actions = add(modal,'div','','lib-actions');
        if (index+1 < topics.length) button(actions,t('下一节 · ','Next · ')+topics[index+1].title,()=>read(index+1),'lib-primary');
        else button(actions,t('返回课程目录','Course outline'),outline,'lib-primary');
        button(actions,t('再练一次','Try again'),()=>quiz(index,0,[]));
        if (trial) report(add(modal,'section','','lesson-summary'));
        else add(modal,'p',t('本节作答已保存，可在学习报告中查看。','Your answers are saved in the study report.'));
      }
      const index = initial ? topics.findIndex(k=>k.id===initial) : topics.findIndex(k=>!done(k));
      if (initial==='outline' || index < 0) outline();
      else read(index);
    } catch {
      if (!current()) return;
      header(t('课程暂时无法打开','Could not open course'));
      add(modal,'p',t('请检查网络和登录状态再试。','Check your connection and sign-in status.'));
      button(modal,t('重新加载','Reload'),()=>open(id, initial),'lib-primary');
    }
  }
  modal.addEventListener('close', () => {
    const active = document.querySelector('#previewRoot .trial-results');
    if (active) report(active);
  });
  // The same shared URL can reach an authenticated app or the guest page.
  function openShared() {
    const url = new URL(location.href);
    const id = url.searchParams.get('lesson');
    if (!id || url.searchParams.has('signin')) return;
    if (!guest()) {
      url.searchParams.delete('lesson');
      history.replaceState(history.state, '', url);
    }
    open(id);
  }
  return {open, openShared, preload, report, signal};
})();
