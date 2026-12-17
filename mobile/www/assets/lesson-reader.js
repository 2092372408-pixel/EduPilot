// Only explicitly synced courseware leaves the device, as authenticated ciphertext.
window.EduLessons = (() => {
  const t = (zh,en) => document.documentElement.lang === 'en' ? en : zh;
  const base = new URL('.', document.currentScript.src).href;
  const limit = 50 * 1024 * 1024;
  const size = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KiB' : (n / 1048576).toFixed(1) + ' MiB';
  const safe = v => String(v).replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[ch]);
  const dialog = document.createElement('dialog');
  dialog.className = 'lessons';
  document.body.append(dialog);
  const find = s => dialog.querySelector(s);
  let config, active;
  dialog.onclose = () => { active?.db?.close(); active = null; dialog.replaceChildren(); };

  function database() {
    return new Promise((resolve,reject) => {
      const req = indexedDB.open('edupilot-lessons', 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('index').createIndex('owner', 'owner');
        req.result.createObjectStore('courses');
      };
      req.onerror = () => reject(req.error);
      req.onsuccess = () => resolve(req.result);
    });
  }

  function read(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function seal(key, label, data) {
    const enc = new TextEncoder();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt({ name:'AES-GCM', iv, additionalData:enc.encode(label) }, key, data instanceof ArrayBuffer ? data : enc.encode(JSON.stringify(data)));
    return { iv, cipher };
  }
  async function unseal(key, label, record, binary = false) {
    if (!record) throw new Error('这门课件已被移除，请重新打开。');
    const plain = await crypto.subtle.decrypt({ name:'AES-GCM', iv:record.iv, additionalData:new TextEncoder().encode(label) }, key, record.cipher);
    return binary ? plain : JSON.parse(new TextDecoder().decode(plain));
  }

  function aad(ctx,id,part) {
    return JSON.stringify(['lesson-sync-v1',ctx.uid,id,part]);
  }
  function encode(record) {
    const bytes = new Uint8Array(record.cipher);
    let text = String.fromCharCode(...record.iv);
    for (let i=0; i<bytes.length; i+=16384) text += String.fromCharCode(...bytes.subarray(i,i+16384));
    return btoa(text);
  }
  function decode(value) {
    const bytes = Uint8Array.from(atob(value), c => c.charCodeAt(0));
    return { iv:bytes.subarray(0,12), cipher:bytes.subarray(12) };
  }
  async function publish(ctx,course) {
    const { id,title,lessons } = course;
    if (!window.CompressionStream || !window.DecompressionStream) throw new Error('请更新浏览器再同步，或先保存在本机。');
    const files = new Map();
    const content = lessons.map(({title,text,source}) => {
      const page = source.match(/ · (第 \d+ 页|幻灯片 \d+)$/)?.[0] || '';
      const name = source.slice(0,source.length - page.length);
      if (!files.has(name)) files.set(name,files.size+1);
      return {title,text,source:'资料 ' + files.get(name) + page};
    });
    const blob = new Blob([JSON.stringify(content)]);
    if (blob.size > 4194304) throw new Error('讲义过长，请分册同步或仅存本机。');
    const compressed = await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
    if (compressed.byteLength + 28 > 1450000) throw new Error('压缩后仍超过单课同步上限，请分册导入或仅存本机。');
    const meta = encode(await seal(ctx.key,aad(ctx,id,'meta'),{title,count:lessons.length}));
    const pack = encode(await seal(ctx.key,aad(ctx,id,'body:' + meta.slice(0,16)),compressed));
    if (active !== ctx) return;
    const result = await api(ctx,{action:'publish',id,meta,pack});
    return { ...course,version:result.version,done:result.done };
  }
  async function download(ctx,course) {
    const {id,version,meta,count} = course;
    const result = await api(ctx,{action:'fetch',id,version});
    const bytes = await unseal(ctx.key,aad(ctx,id,'body:' + meta.slice(0,16)),decode(result.pack),true);
    if (!window.DecompressionStream) throw new Error('请更新浏览器或系统 WebView 后再阅读云课件。');
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const chunks = [];
    let size = 0;
    while (true) {
      const {value,done} = await stream.read();
      if (done) break;
      if ((size += value.length) > 4194304) {
        await stream.cancel();
        throw new Error('讲义超出安全读取上限。');
      }
      chunks.push(value);
    }
    const lessons = JSON.parse(await new Blob(chunks).text());
    if (!Array.isArray(lessons) || lessons.length !== count || lessons.some(l =>
      !l || typeof l.title !== 'string' || l.title.length > 70 || typeof l.source !== 'string' || l.source.length > 48 ||
      typeof l.text !== 'string' || !l.text || l.text.length > 2200)) throw new Error('课件内容无效，请从原设备重新同步。');
    course.done = result.done;
    return lessons;
  }

  function save(ctx, id, entry, content) {
    return new Promise((resolve, reject) => {
      const tx = ctx.db.transaction(['index','courses'],'readwrite');
      const index = tx.objectStore('index'), courses = tx.objectStore('courses');
      const label = ctx.owner + id;
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(new Error('本机空间不足或课件已存在。请先清理课件或浏览器存储。'));
      if (!entry) { index.delete(label); courses.delete(label); return; }
      const req = index.index('owner').getAll(ctx.owner);
      req.onsuccess = () => {
        if (req.result.length >= 64 || req.result.reduce((n,x) => n + x.bytes,entry.bytes) > limit) return tx.abort();
        index.add(entry,label);
        courses.add(content,label);
      };
    });
  }

  function screen(title, body, back) {
    dialog.setAttribute('aria-label', t('我的课件','My courses'));
    dialog.innerHTML = `<div class="lr-shell"><header>${back ? `<button data-back>‹ ${t('返回','Back')}</button>` : '<span>Orikite</span>'}
      <strong>${safe(title)}</strong><button data-close aria-label="${t('关闭课件','Close courses')}">×</button></header>
      <div class="lr-page">${body}</div><div class="lr-message" role="status"></div></div>`;
    find('[data-close]').onclick = () => dialog.close();
    if (back) find('[data-back]').onclick = back;
    dialog.scrollTop = 0;
  }
  function notice(text) {
    if (find('.lr-message')) find('.lr-message').textContent = text;
  }
  function guard(ctx, task) {
    return async () => {
      if (ctx !== active || !dialog.open || ctx.busy) return;
      ctx.busy = true;
      const page = find('.lr-page');
      if (page) page.inert = true;
      notice('');
      try { await task(); }
      catch (e) {
        if (ctx !== active) return;
        if (e.name === 'OperationError') notice(t('课件解密失败，请刷新课件或重新登录。','Could not decrypt the course. Refresh or sign in again.'));
        else if (document.documentElement.lang === 'en') notice(e.lessonHint || 'Could not open the course. Check your file, connection and browser storage, then try again.');
        else notice(e.name === 'Error' && /[\u4e00-\u9fff]/.test(e.message) ? e.message : '未能读取资料，请检查文件格式、网络和本机存储权限。');
      } finally { if (page) page.inert = false; ctx.busy = false; }
    };
  }

  async function api(ctx, payload) {
    if (ctx !== active || !dialog.open) throw new Error('已关闭课件。');
    let result;
    try { result = await ctx.request({ uid:ctx.uid, sid:ctx.sid, ...payload }); }
    catch { throw new Error('网络连接中断，请刷新课件确认同步状态。'); }
    if (active !== ctx) throw new Error('已关闭课件。');
    if (!result?.ok) throw new Error(result?.error || '请检查网络或重新登录后再试。');
    return result;
  }
  async function open(structure = false) {
    if (!config || dialog.open) return;
    const ctx = active = { ...config, structure:structure === true };
    screen(t('我的课件','My courses'),`<p class="lr-description">${t('正在读取课件列表…','Loading courses…')}</p>`);
    dialog.showModal();
    await guard(ctx,async () => {
      ctx.db = await database().catch(() => null);
      if (ctx !== active) { ctx.db?.close(); return; }
      await library(ctx);
    })();
  }

  async function library(ctx) {
    const result = await api(ctx, {action:'open'});
    ctx.key = await crypto.subtle.importKey('raw',Uint8Array.from(atob(result.key),c => c.charCodeAt(0)),'AES-GCM',false,['encrypt','decrypt']);
    ctx.progress = result.progress;
    const rows = ctx.db ? await read(ctx.db.transaction('index').objectStore('index').index('owner').getAll(ctx.owner)) : [];
    const cloud = result.courses || [];
    const entries = [...cloud,...rows.filter(row => !cloud.some(c => c.id === row.id))];
    const list = await Promise.all(entries.map(async r => {
      const remote = !!r.version;
      const item = { ...r,local:rows.some(l=>l.id===r.id), done:ctx.progress[r.id] || [] };
      try {
        const data = remote ? await unseal(ctx.key,aad(ctx,r.id,'meta'),decode(r.meta))
          : await unseal(ctx.key,ctx.owner+r.id+'/meta',r);
        if (!data || typeof data.title !== 'string' || data.title.length > 70 ||
            !Number.isInteger(data.count) || data.count < 1 || data.count > 400) throw new Error();
        return { ...item,title:data.title,count:data.count,created:remote ? r.created : data.created };
      } catch { return { ...item,title:'无法读取的课件',invalid:true }; }
    }));
    if (active !== ctx) return;
    const used = rows.reduce((n,r) => n + r.bytes,0);
    const remote = Object.keys(ctx.progress).filter(id => !list.some(c => c.id === id));
    const items = list.sort((a,b) => b.created - a.created).map(c => `<li>
      <button class="lr-course" data-id="${c.id}" ${c.invalid?'disabled':''}><strong>${safe(c.title)}</strong>
      <span>${c.version?t('已同步','Synced'):t('仅本机','Local only')}${c.version && c.local?t(' · 有本机副本',' · Local copy'):''}　·　${c.invalid?t('请检查原件','Check source'):c.done.length+' / '+c.count+t(' 节已完成',' complete')}</span>
      ${c.invalid?'':`<em>${ctx.structure?t('查看结构','Outline'):c.done.length>=c.count?t('复习','Review'):c.done.length?t('继续学习','Resume'):t('开始学习','Start')} ›</em>`}
      ${c.invalid?'':`<progress value="${c.done.length}" max="${c.count}"></progress>`}</button>
      <button data-remove="${c.id}" aria-label="${t('管理课件','Manage course')}">${t('管理','Manage')}</button></li>`).join('');
    screen(ctx.structure ? t('课件结构 · 选择一门课','Choose a course') : t('我的课件','My courses'),`<section class="lr-library">
      <div class="lr-upload ${items?'lr-compact':''}">
      <div class="lr-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 4q5-2 9 1 4-3 9-1v16q-5-2-9 1-4-3-9-1zM12 5v16"/></svg></div>
      <div><h2>${items?t('添加新课件','Add a course'):t('在电脑上建课，随时接着学','Create once, learn anywhere')}</h2>
      <p>${items?t('支持 PDF、Word、PPT 和文本资料。','Import a PDF, Word document, slide deck or text file.'):t('电脑选择资料并确认同步，手机和网页登录同一账号就能学。原文件留在导入设备。','Choose your files and sync the course to study on your phone or computer. Original files stay on this device.')}</p></div>
      <button class="lr-primary" data-pick>＋ ${t('选择学习资料','Choose files')}</button>
      <input type="file" multiple hidden accept=".md,.markdown,.pdf,.docx,.pptx,.txt,.json" aria-label="${t('选择学习资料','Choose files')}">
      </div>
      <div class="lr-subhead"><h3>${t('我的课程 · ','Courses · ')}${list.length}</h3><button data-refresh>${t('刷新课件','Refresh')}</button></div>
      ${items ? '<ul class="lr-items">' + items + '</ul>' : `<p class="lr-description">${t('还没有课件。已在其他设备同步过？请刷新课件。','No courses yet. Synced on another device? Select Refresh.')}</p>`}
      <div class="lr-space"><span>${t('云课件　','Cloud　')}${size(result.used || 0)} / ${size(result.quota || 0)}</span>
      <span>${ctx.db?t('本机　','Local　')+size(used)+' / 50 MiB':t('本机存储不可用','Local storage unavailable')}</span></div>
      ${remote.length ? `<details class="lr-missing"><summary>${t('只有进度的课程','Progress without a course copy')} · ${remote.length}</summary>
        <p class="lr-description">${t('旧课件可在原设备选择「管理」同步，或重新导入同一组文件恢复进度。','Sync from Manage on the original device, or import the same files to restore progress.')}</p>
        ${remote.map(id=>`<div><span>${id.slice(0,8)} · ${t('已学 '+ctx.progress[id].length+' 节',ctx.progress[id].length+' sections complete')}</span><button data-forget="${id}">${t('清除进度','Clear progress')}</button></div>`).join('')}</details>` : ''}
      <div class="lr-safety"><strong>${t('导入与同步','Import and sync')}</strong><p>${t('支持 PDF、DOCX、PPTX、Markdown、TXT 和 JSON。单个文件最多 10 MiB，一次最多 8 个，合计 20 MiB。选择「创建并同步」后，其他设备即可阅读。仅存本机的课件可在「管理」中同步。','PDF, DOCX, PPTX, Markdown, TXT or JSON. Up to 8 files, 10 MiB each and 20 MiB total. Choose “Create and sync” to read on other devices, or sync later from Manage.')}</p></div>
      </section>`);
    find('[data-refresh]').onclick = guard(ctx,() => library(ctx));
    const input = find('input');
    find('[data-pick]').onclick = () => input.click();
    input.onchange = guard(ctx,async () => {
      const files = [...input.files];
      input.value = '';
      if (!files.length) return;
      const { prepare } = await import(base + 'lesson-parse.js');
      const item = await prepare(files,ctx.uid,text => { if (active === ctx) notice(text); });
      if (active !== ctx) return;
      const existing = list.find(c => c.id === item.id);
      if (existing) { await resume(ctx,existing); notice(t('同一份资料已创建课件，已打开原课件。','These files are already in your library. Opened the existing course.')); return; }
      preview(ctx,item);
    });
    for (const btn of dialog.querySelectorAll('[data-forget]')) btn.onclick = guard(ctx,async () => {
      const id = btn.dataset.forget;
      if (!confirm(t('清除编号 ' + id.slice(0,8) + ' 的跨端学习进度？课件仍保留在原设备。','Clear progress for ' + id.slice(0,8) + ' on all devices? The course will remain on the original device.'))) return;
      await api(ctx,{ action:'forget',id });
      delete ctx.progress[id];
      await library(ctx);
    });
    for (const btn of dialog.querySelectorAll('[data-id]')) btn.onclick = guard(ctx,() => resume(ctx,list.find(c => c.id === btn.dataset.id)));
    for (const btn of dialog.querySelectorAll('[data-remove]')) btn.onclick = () => {
      const course = list.find(c => c.id === btn.dataset.remove);
      const {id,title,version,local,invalid} = course;
      const back = guard(ctx,() => library(ctx));
      screen(t('管理课件','Manage course'),`<section class="lr-library"><h2>${safe(title)}</h2>
        <small>${version?t('云课件','Cloud copy'):t('本机课件','Local copy')} · ${size(course.bytes)}</small>
        ${version ? `<p>${t('删除云课件后，其他设备将无法再从云端打开它。原文件和已有的本机副本会保留。','Deleting removes cloud access on all devices. Your originals and local copies stay intact.')}</p>` :
        invalid ? '' : `<p>${t('这门课只在本机。同步后，课名、章节和讲义将加密保存到账号，其他设备可直接打开。本机副本会保留。','Sync encrypts the title, sections and notes for access on other devices. Your local copy stays here.')}</p>
        <button class="lr-primary" data-share>${t('同步到我的账号','Sync to account')}</button>`}
        <div class="lr-safety">
        <label class="lr-check"><input type="checkbox"> ${t('同时清除跨端学习进度','Also erase synced progress')}</label>
        <button data-delete class="lr-primary lr-danger">${version?t('删除云课件','Delete cloud copy'):t('移除本机课件','Remove local copy')}</button>
        ${version && local?`<button data-drop>${t('只移除本机副本','Remove local copy only')}</button>`:''}</div></section>`,back);
      if (find('[data-share]')) find('[data-share]').onclick = guard(ctx,async () => {
        notice(t('正在加密同步…','Encrypting and syncing…'));
        const lessons = await localLessons(ctx,id);
        await publish(ctx,{id,title,lessons});
        if (ctx === active) { await library(ctx); notice(t('已同步到账号，可在其他设备直接打开。','Synced. You can open this course on another device.')); }
      });
      if (find('[data-drop]')) find('[data-drop]').onclick = guard(ctx,async () => {
        if (!confirm(t('只移除当前设备的本机副本？云课件和进度会保留。','Remove only the copy on this device? Your cloud copy and progress will be kept.'))) return;
        await save(ctx,id);
        await library(ctx);
      });
      find('[data-delete]').onclick = guard(ctx,async () => {
        const forget = find('input').checked;
        if (!confirm((version?t('删除账号中的云课件','Delete the cloud copy'):t('移除本机课件','Remove local copy'))+(forget?t('并清除学习进度',' and erase progress'):t('并保留学习进度',' and keep progress'))+'？')) return;
        if (version) await api(ctx,{action:'unpublish',id,version,forget});
        else {
          if (forget) await api(ctx,{action:'forget',id});
          await save(ctx,id);
        }
        await library(ctx);
      });
    };
  }
  function preview(ctx,item) {
    const { lessons, id } = item;
    const done = ctx.progress[id] || [];
    screen(t('确认课件','Review course'),`<section class="lr-library">
      <label class="lr-field">${t('课程名称','Course title')}<input maxlength="70" value="${safe(item.title)}"></label>
      <div class="lr-subhead"><h3>${t('章节预览 · ','Sections · ')}${lessons.length}${t(' 节','')}</h3><span>${t('本机解析完成','Processed locally')}</span></div>
      ${done.length ? '<p class="lr-resume">' + t('找到了这门课的学习记录，已完成 ' + done.length + ' 节。','Progress found. Sections completed: ' + done.length) + '</p>' : ''}
      <ol class="lr-outline">${lessons.map(l=>`<li>${safe(l.title)}<small>${safe(l.source)}</small></li>`).join('')}</ol>
      <p class="lr-description">${t('按标题、页码或段落生成文字讲义和回忆自测。暂不保留图片和原始排版，扫描件请先做文字识别。','Notes and quizzes use extracted text. Images and formatting are omitted. Run OCR on scans first.')}</p>
      <div class="lr-choice"><strong>${t('在哪些设备上学习？','Where will you study?')}</strong>
      <p>${t('同步会加密保存课名、章节和讲义，三端登录同一账号即可阅读。讲义可能包含全文，原文件不上传。','Sync encrypts your course title, sections and notes for access on other devices. Notes may include the full text. Original files stay here.')}</p>
      <div><button class="lr-primary" data-create>${t('创建并同步','Create and sync')}</button>
      <button data-local ${ctx.db?'':'disabled'}>${t('仅存本机','Keep on this device')}</button></div>
      <small>${t('两种方式都同步已完成的小节。仅存本机的课件请保留原件。','Both options sync completed sections. Keep your original files for local courses.')}</small></div>
      </section>`,guard(ctx,() => library(ctx)));
    const create = sync => guard(ctx,async () => {
      const title = find('input').value.trim();
      if (!title) throw new Error('请给课程起一个名字。');
      let course = {id,title,lessons,done};
      if (sync) {
        notice(t('正在压缩并加密同步…','Compressing and syncing securely…'));
        course = await publish(ctx,course);
      } else {
        const meta = {title,created:item.created,count:lessons.length};
        const data = await seal(ctx.key, ctx.owner + id,lessons);
        const entry = await seal(ctx.key, ctx.owner + id + '/meta',meta);
        if (active !== ctx) return;
        await save(ctx,id,{ ...entry, owner:ctx.owner, id, bytes:data.cipher.byteLength + entry.cipher.byteLength + 24 },data);
      }
      if (active !== ctx) return;
      (ctx.structure ? outline : study)(ctx,course,next(lessons,course.done));
      notice(sync ? t('已同步，其他设备登录同一账号即可学习。','Synced. Sign in with the same account on another device to continue.')
        : t('课件仅存本机，学习进度随账号同步。','Course saved on this device. Progress syncs with your account.'));
    });
    find('[data-create]').onclick = create(true);
    find('[data-local]').onclick = create(false);
  }
  const next = (lessons,done) => Math.max(0,lessons.findIndex((_,i) => !done.includes(i)));
  async function localLessons(ctx,id) {
    const encrypted = await read(ctx.db.transaction('courses').objectStore('courses').get(ctx.owner + id));
    return unseal(ctx.key,ctx.owner + id,encrypted);
  }
  async function resume(ctx,course) {
    if (course.version) notice(t('正在读取云课件…','Opening your cloud copy…'));
    const lessons = course.version ? await download(ctx,course) : await localLessons(ctx,course.id);
    if (active === ctx) (ctx.structure ? outline : study)(ctx,{ ...course,lessons },next(lessons,course.done));
  }
  function outline(ctx,course,index) {
    const groups = new Map();
    course.lessons.forEach((l,i) => {
      if (!groups.has(l.source)) groups.set(l.source,[]);
      groups.get(l.source).push(i);
    });
    screen(t('课件结构','Course outline'),`<section class="lr-library">
      <h2>${safe(course.title)}</h2><p>${t('分支表示内容归属。只有原文明示其他小节标题时，才标注「提及」。','Branches group sections by source. Links appear only for explicit section references.')}</p>
      <div class="lr-tree">${[...groups].map(([source,indices])=>`<div>
        <strong>${safe(source)}</strong>${indices.map(i=>`<button data-point="${i}"><span>${i+1}. ${safe(course.lessons[i].title)}</span><small>${course.done.includes(i)?t('已完成','Done'):t('进入学习 ›','Study ›')}</small></button>`).join('')}
      </div>`).join('')}</div>
    </section>`, guard(ctx,() => ctx.structure ? library(ctx) : study(ctx,course,index)));
    for(const btn of dialog.querySelectorAll('[data-point]')) btn.onclick = () => {
      ctx.structure = false;
      study(ctx,course,Number(btn.dataset.point));
    };
  }

  function study(ctx,course,index) {
    const { lessons,done,id } = course;
    const section = lessons[index];
    const mentions = lessons.map((other,i) => ({ ...other,i })).filter(other =>
      other.i !== index && other.title.length >= 4 && other.title.length <= 35 && section.text.includes(other.title)
      && lessons.filter(x => x.title === other.title).length === 1).slice(0,4);
    const sentences = section.text.split(/(?<=[。！？.!?])\s*|\n/).map(x => x.trim()).filter(x=>x.length>8);
    const key = sentences.find(x=>/是|指|定义|表示|用于|包括|意味着|称为| means | is | are /i.test(x) && x.length<180) || sentences[0] || section.text;
    const excerpt = key.slice(0,260);
    const fact = excerpt.match(/^(.{1,50}?)(是指|是|表示|称为|用于|包括|指的是| means | is | are )(.{3,})/i);
    const question = fact ? fact[1] + fact[2] + ' ______ ' : t('合上讲义，试着用自己的话解释「','Close your notes and explain in your own words — ') + section.title.slice(0,42) + t('」。','.');
    const back = guard(ctx,() => library(ctx));
    screen(course.title,`<section class="lr-reader">
      <nav><h3 >${t('章节目录','Contents')}</h3><p>${t('已完成 ','Completed ')}${done.length} / ${lessons.length}${t(' 节','')}</p><progress value="${done.length}" max="${lessons.length}"></progress>
      ${lessons.map((l,i)=>`<button data-part="${i}" aria-current="${index===i?'step':'false'}"><b>${done.includes(i)?'✓':String(i+1).padStart(2,'0')}</b><span>${safe(l.title)}</span></button>`).join('')}</nav>
      <article><select aria-label="${t('章节目录','Contents')}">${lessons.map((l,i)=>`<option value="${i}" ${i===index?'selected':''}>${t('第 ','Section ')}${i+1}${t(' 节','')} · ${safe(l.title)}</option>`).join('')}</select>
      <div class="lr-source"><small>${t('第 ','Section ')}${index+1} / ${lessons.length}${t(' 节','')}　·　${safe(section.source)}</small><button data-tree>${t('课件结构','Outline')}</button></div>
      <h2>${safe(section.title)}</h2><div class="lr-excerpt"><strong>${t('本节摘录','Key excerpt')}</strong><p>${safe(excerpt)}</p></div>
      <details class="lr-reading" ${section.text.length<900?'open':''}><summary>${t('原文讲义','Full notes')}</summary><p>${safe(section.text)}</p></details>
      ${mentions.length?`<div class="lr-links">${t('原文提及 ','References ')}${mentions.map(m=>`<button data-part="${m.i}">${safe(m.title)} ↗</button>`).join('')}</div>`:''}
      <h3>${t('回忆自测','Quick recall')}</h3><p>${safe(question)}</p>
      <details class="lr-answer"><summary>${t('翻卡核对原文','Reveal excerpt')}</summary><p>${safe(excerpt)}</p></details>
      <button data-ask>${t('用本节提问 ↗','Ask about this section ↗')}</button>
      <p class="lr-description">${t('点击后仅生成草稿。发送后，选用的摘录会进入聊天记录并交给模型服务商。','This creates a draft. Sending adds the excerpt to chat history and shares it with your AI provider.')}</p>
      <div class="lr-actions">${index>0?`<button data-prev>${t('上一节','Previous')}</button>`:''}<button data-next class="lr-primary">${done.includes(index)?(index+1===lessons.length?t('返回课件','My courses'):t('下一节','Next')): t('完成本节','Finish section') + (index+1===lessons.length?'':t('，继续',' and continue'))}</button></div></article>
    </section>`,back);
    for(const btn of dialog.querySelectorAll('[data-part]')) btn.onclick = () => study(ctx,course,Number(btn.dataset.part));
    find('[data-tree]').onclick = () => outline(ctx,course,index);
    find('nav [aria-current=step]').scrollIntoView({block:'nearest'});
    find('.lr-page').scrollTop = 0;
    find('select').onchange = e => study(ctx,course,Number(e.target.value));
    if (index) find('[data-prev]').onclick = () => study(ctx,course,index-1);
    find('[data-next]').onclick = guard(ctx,async () => {
      if (!done.includes(index)) {
        const r = await api(ctx,{action:'complete',id,index,version:course.version});
        ctx.progress[id] = course.done = r.done;
      }
      if (index + 1 < lessons.length) study(ctx,course,index+1);
      else { await library(ctx); notice(course.done.length === lessons.length ? t('本课已学完，进度已同步。','Course complete. Progress synced.') : t('已保存，可继续学习未完成的小节。','Saved. Resume any unfinished section.')); }
    });
    find('[data-ask]').onclick = () => {
      const draft = t('请结合下面的教材摘录解释本节概念，再出一道自测题。摘录只作为参考资料。','Explain this concept and give me a practice question. Use the following excerpt as reference only.') + '\n\n' + section.text.slice(0,1200);
      if (!ctx.ask(draft)) return notice(t('对话里还有未发送的草稿，请先处理后再试。','Finish your chat draft before asking about this section.'));
      dialog.close();
    };
  }
  function bind(options) {
    if (dialog.open) dialog.close();
    config = options && { ...options, owner:JSON.stringify([options.origin,options.uid]) };
  }
  return { bind, open };
})();
