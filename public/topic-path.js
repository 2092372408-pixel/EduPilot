// Draw only the course's stated prerequisites. Personal links and chapter
// membership remain in the full map and never change the recommended route.
window.TopicPath = (() => {
  function cycle(edges, source, target) {
    const seen = new Set(), todo = [target];
    while (todo.length) {
      const id = todo.pop();
      if (id === source) return true;
      if (seen.has(id)) continue;
      seen.add(id);
      for (const e of edges) if (e.source === id && e.relation === 'prerequisite' && e.confirmed) todo.push(e.target);
    }
    return false;
  }

  function draw(svg, nodes, edges, { phone, selected, choose, en, zoom = 1 }) {
    const make = (tag, attributes, parent, label) => {
      const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [k,v] of Object.entries(attributes)) el.setAttribute(k,v);
      if (label) el.textContent = label;
      parent.append(el);
      return el;
    };
    svg.replaceChildren();
    const route = edges.filter(e => e.provenance === 'curated_course_map' && e.confirmed && e.relation === 'prerequisite');
    const levels = [], positions = new Map();
    const python = nodes[0]?.courseId === 'python-intro';
    let rest = [...nodes];
    while (rest.length) {
      const layer = rest.filter(n => !route.some(e => e.target === n.id && rest.some(p => p.id === e.source)));
      if (!layer.length) break;
      const center = n => {
        const before = route.filter(e => e.target === n.id).map(e => positions.get(e.source)?.rank ?? 0);
        return before.reduce((a,b) => a+b,0) / (before.length || 1);
      };
      layer.sort((a,b) => center(a)-center(b));
      layer.forEach((n,i) => positions.set(n.id,{rank:i}));
      levels.push(layer);
      rest = rest.filter(n => !positions.has(n.id));
    }
    const breadth = Math.max(3, ...levels.map(layer => layer.length));
    const depth = Math.max(3, levels.length);
    const width = phone ? 340 + (breadth-3)*112 : 760 + (depth-3)*245;
    const height = phone ? 250 + (depth-3)*89 : 385 + (breadth-3)*109;
    const w = phone ? 102 : 200, h = phone ? 52 : 78;
    const accent = 'var(--primary,var(--brand,#2458db))';
    svg.setAttribute('viewBox','0 0 ' + width + ' ' + height);
    svg.setAttribute('role','group');
    svg.setAttribute('aria-label',en?'Suggested learning order':'建议学习路线');
    svg.setAttribute('height',height*zoom);
    svg.style.width = zoom*100 + '%';
    if (!phone) svg.style.minWidth = (width * 0.78) + 'px';
    const defs=make('defs',{},svg);
    for(const [id,color] of [['pathArrow','#96a8c1'],['pathSelected',accent]]) {
      const marker=make('marker',{id,viewBox:'0 0 9 9',refX:7,refY:4.5,markerWidth:5,markerHeight:5,orient:'auto'},defs);
      make('path',{d:'M0 0 L8 4.5 L0 9 Z',fill:color},marker);
    }
    levels.forEach((level,i) => {
      if(!phone) make('text',{x:135+245*i,y:32,'text-anchor':'middle',fill:'var(--text-2,#54667e)','font-size':14,'font-weight':650},svg,
        !python ? (en ? 'Step ' : '第 ') + (i+1) + (en ? '' : ' 步') : (en?['Foundations','Core patterns','Putting it together']:['基础概念','核心用法','组合应用'])[i]);
      level.forEach((node,j) => {
        const row = j - (level.length-1)/2;
        positions.set(node.id,phone?{x:width/2+row*112,y:36+89*i}:{x:135+245*i,y:210+(breadth-3)*54.5+row*109});
      });
    });
    const lines = [];
    for (const e of route) {
      const a=positions.get(e.source), b=positions.get(e.target);
      if(!a || !b) continue;
      const mx = (a.x+b.x)/2, my = (a.y+b.y)/2;
      const start = Math.sign(phone ? b.x-a.x : b.y-a.y) * (phone ? 8 : 9);
      const end = Math.sign(phone ? a.x-b.x : a.y-b.y) * (phone ? 9 : 10);
      const d = phone
        ? `M ${a.x+start} ${a.y+h/2} C ${a.x+start} ${my}, ${b.x+end} ${my}, ${b.x+end} ${b.y-h/2-3}`
        : `M ${a.x+w/2} ${a.y+start} C ${mx} ${a.y+start}, ${mx} ${b.y+end}, ${b.x-w/2-3} ${b.y+end}`;
      const line = make('path',{d,'data-source':e.source,'data-target':e.target,fill:'none'},svg);
      make('title',{},line,e.note);
      lines.push(line);
    }
    const highlight = id => {
      for (const p of lines) {
        const on = id && [p.dataset.source,p.dataset.target].includes(id);
        p.setAttribute('stroke',on ? accent : '#96a8c1');
        p.setAttribute('stroke-width',on ? 2.4 : 1.75);
        p.setAttribute('marker-end',on?'url(#pathSelected)':'url(#pathArrow)');
      }
    };
    highlight(selected);
    const labels = en ? ['Variables','Types','Conditions','Loops','Functions','Collections','Classes'] :
      ['变量与赋值','数据类型','条件判断','循环','函数','列表与字典','类与对象'];
    for (const node of nodes) {
      const at=positions.get(node.id);
      if (!at) continue;
      const active = node.id === selected, st=node.progress.status;
      const captions = en?['Not started','Learning','Reviewed','Review due']:['未开始','学习中','已验证','待复习'];
      const status=['not_started','practicing','review_passed','review_due'].indexOf(st);
      const color=['#8292a7',accent,'#15815d','#ba6412'][status];
      const g = make('g',{'data-svg-node':node.id,'data-kind':'concept','data-status':st,'aria-label':node.title+' · '+captions[status],role:'button',tabindex:0,
        transform:`translate(${at.x} ${at.y})`,'aria-pressed':active,style:'cursor:pointer'},svg);
      make('title',{},g,node.title);
      make('rect',{x:-w/2,y:-h/2,width:w,height:h,rx:phone?11:14,fill:active?'var(--primary-light,var(--brand-soft,#e7efff))':'var(--panel,var(--surface,#fff))',
        stroke:active?accent:'var(--border-strong,#cfdaeb)','stroke-width':active?2:1.2},g);
      const title = python ? labels[Number(node.kpId.slice(2))-1] || node.title : node.title;
      const limit = phone ? (en ? 13 : 7) : (en ? 21 : 10);
      const caption = title.length > limit ? title.slice(0,limit-1).trimEnd()+'…' : title;
      make('text',{y:phone?-4:-6,'text-anchor':'middle','font-size':phone?13:17,'font-weight':660,fill:active?accent:'var(--text,var(--ink,#172c48))'},g,caption);
      make('text',{y:phone?14:20,'text-anchor':'middle','font-size':phone?10.5:14,fill:status?color:'var(--text-2,var(--ink-secondary,#62748c))'},g,'● '+captions[status]);
      g.onclick = () => choose(node.id);
      g.onmouseenter = g.onfocus = () => highlight(node.id);
      g.onmouseleave = g.onblur = () => highlight(selected);
      g.onkeydown = e => { if (e.key==='Enter' || e.key===' ') {e.preventDefault();choose(node.id);} };
    }
  }
  return { draw,cycle };
})();
