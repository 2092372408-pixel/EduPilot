/**
 * agent/learner-profile.js — 任务类型策略路由与实时学习者画像引擎
 * --------------------------------------------------------------------------
 * 解决两个核心体验问题：
 *   1. 多类型学习任务的差异化执行策略（调试排错 / 方案权衡对比 / 原理深究 /
 *      压力面试与边界训练 / 速查检索 / 结构化课程推进 / 附件分析）；
 *   2. 将「实时学习者画像与表达规范」作为一等公民注入 System Prompt，杜绝
 *      默认"初学者假设 + 强行生活类比 + 过多装饰性图标"的幼稚回复。
 */

const profileStore = require('../store/profiles');
const memoryStore = require('../store/memoryStore');
const { findKnowledgePoint } = require('../data/course');

const TASK_STRATEGIES = {
  attachment_analysis: {
    id: 'attachment_analysis',
    label: '附件研读与分析',
    guidanceZh: '直接围绕用户附件内容提取关键信息、推理或核对数据，结构清晰，不脱离附件发散或硬拉回课程。',
    guidanceEn: 'Analyze the attached material directly with evidence-grounded reasoning; avoid unrelated course tangents.',
  },
  debug_troubleshoot: {
    id: 'debug_troubleshoot',
    label: '代码排错与优化',
    guidanceZh: '先给出根因定位与触发条件，再给最小可验证修复或复杂度优化方案，最后补充边界用例；不要只给泛泛鼓励。',
    guidanceEn: 'Pinpoint root cause and trigger condition first, then provide a minimal verified fix or optimization and key edge cases.',
  },
  compare_tradeoff: {
    id: 'compare_tradeoff',
    label: '方案对比与权衡',
    guidanceZh: '用维度对比表或清晰分点拆解核心差异、适用场景、性能/维护成本与常见选型误区，给出可落地的判断准则。',
    guidanceEn: 'Compare options systematically across mechanisms, trade-offs, cost, failure modes, and decision criteria.',
  },
  concept_deep_dive: {
    id: 'concept_deep_dive',
    label: '底层原理与深究',
    guidanceZh: '直接剖析核心机制、设计动机、关键不变量、时间/空间开销或内存/执行模型，保持逻辑严密与术语准确；除非用户要求，不使用浅显生活比喻替代原理。',
    guidanceEn: 'Go straight into core mechanics, invariants, design rationale, complexity, and formal terminology; avoid superficial analogies.',
  },
  socratic_drill: {
    id: 'socratic_drill',
    label: '场景推演与高压追问',
    guidanceZh: '按架构评估或技术面试节奏展开：先要求或补齐关键约束与反例，再追问边界条件、并发/故障处理与改进空间。',
    guidanceEn: 'Conduct rigorous scenario/interview probing: examine constraints, counterexamples, failure modes, and design refinements.',
  },
  quick_lookup: {
    id: 'quick_lookup',
    label: '精炼速查',
    guidanceZh: '第一句直接给出明确结论或最简用法，随后仅保留最必要的 1 个可运行片段或注意事项，避免冗余铺垫。',
    guidanceEn: 'Lead with the direct answer or minimal syntax in the first sentence, followed by at most one essential example or caveat.',
  },
  structured_course: {
    id: 'structured_course',
    label: '课程主线推进',
    guidanceZh: '严格依据当前学习阶段与教材工具状态推进，结合学习者既有水平调整节奏，避免机械复述初级套话。',
    guidanceEn: 'Advance along the structured curriculum phase grounded in verified tool state while matching the learner level.',
  },
  general_inquiry: {
    id: 'general_inquiry',
    label: '综合问答',
    guidanceZh: '直击问题本质，结构化阐述核心结论、关键依据与可验证示例；信息不足时用 1~2 个精准问题澄清约束。',
    guidanceEn: 'Address the question directly with clear structure, evidence, and verifiable examples; ask concise clarifying questions only when needed.',
  },
};

const DEBUG_RE = /(?:报错|异常|bug|traceback|stack\s*trace|exception|syntaxerror|typeerror|valueerror|keyerror|indexerror|nameerror|nullpointer|undefined|segfault|死循环|卡死|跑不通|为什么错|哪里错了|怎么改|重构|优化(?:代码|性能|复杂度)|refactor|debug|fix\s+(?:this|my)\s+code|time\s+complexity|memory\s+leak|```)/i;
const COMPARE_RE = /(?:区别|对比|差异|优缺点|怎么选|选哪个|哪个好|替代方案|权衡|\bvs\.?\b|compare|comparison|difference\s+between|trade-?offs?|pros\s+and\s+cons|when\s+to\s+use)/i;
const DEEP_DIVE_RE = /(?:底层|源码|原理|机制|内部实现|实现细节|为什么(?:这样|会|要)|设计哲学|设计权衡|架构|内存模型|字节码|gil|gc|垃圾回收|协程|事件循环|调度|并发|锁|事务|隔离级别|mvcc|复杂度|推导|证明|形式化|本质上|本质是什么|\binternals?\b|under\s+the\s+hood|architecture|mechanism|bytecode|implementation\s+details?|proof|derivation)/i;
const DRILL_RE = /(?:面试|追问|系统设计|高并发|边界条件|极端情况|压力测试|模拟面试|出个难|难一点|深入拷问|\bmock\s+interview\b|system\s+design|edge\s+cases?|corner\s+cases?|challenge\s+me)/i;
const QUICK_RE = /(?:一句话|简短|速查|快速说下|直接给(?:结论|答案|代码)|别展开|简述|语法是啥|tldr|tl;dr|briefly|short\s+answer|one\s+sentence|quick\s+syntax)/i;

function detectTaskStrategy(userMessage, opts = {}) {
  const text = String(userMessage || '').trim();
  const { intent = 'chat', agentId = 'general', context = null, hasAttachments = false } = opts;

  if (hasAttachments) return TASK_STRATEGIES.attachment_analysis;
  if (context?.mode === 'coding' || context?.mode === 'learning_lab' || DEBUG_RE.test(text)) {
    return TASK_STRATEGIES.debug_troubleshoot;
  }
  if (COMPARE_RE.test(text)) return TASK_STRATEGIES.compare_tradeoff;
  if (DRILL_RE.test(text)) return TASK_STRATEGIES.socratic_drill;
  if (DEEP_DIVE_RE.test(text)) return TASK_STRATEGIES.concept_deep_dive;
  if (QUICK_RE.test(text)) return TASK_STRATEGIES.quick_lookup;
  if (agentId !== 'general' && ['preview', 'learn', 'review', 'quiz', 'review_quiz', 'practice', 'answer', 'course_overview', 'progress'].includes(intent)) {
    return TASK_STRATEGIES.structured_course;
  }
  return TASK_STRATEGIES.general_inquiry;
}

function estimateTurnSophistication(text) {
  const s = String(text || '').trim();
  if (!s) return 0;
  let delta = 0;
  if (DEEP_DIVE_RE.test(s) || COMPARE_RE.test(s) || DRILL_RE.test(s)) delta += 0.14;
  if (DEBUG_RE.test(s)) delta += 0.08;
  if (/(?:O\([^\)]+\)|async\/await|metaclass|descriptor|decorator|closure|coroutine|mutex|deadlock|idempotent|b-?tree|raft|cap\s*定理|时间复杂度|空间复杂度|元类|装饰器|迭代器协议|生成器|上下文管理器)/i.test(s)) {
    delta += 0.14;
  }
  if (s.length > 90 && /[？?]/.test(s) && /(?:但是|不过|如果|假设|前提|边界|场景|trade-?off|whereas|assuming)/i.test(s)) {
    delta += 0.08;
  }
  if (/(?:我是|我还是)?(?:纯)?(?:零基础|小白|初学者|刚入门|完全没学过|看不懂术语)|\b(complete\s+beginner|new\s+to\s+coding)\b/i.test(s)) {
    delta -= 0.25;
  }
  return delta;
}

function addUniqueSignal(list, value, max = 8) {
  const text = String(value || '').trim();
  if (!text) return list;
  const filtered = (Array.isArray(list) ? list : []).filter((item) => item !== text);
  filtered.unshift(text);
  return filtered.slice(0, max);
}

function levelFromScore(score) {
  if (score >= 0.68) return 'advanced';
  if (score < 0.35) return 'beginner';
  return 'intermediate';
}

/**
 * 同步观测当前轮用户输入（在 Prompt 构造前执行，确保用户对语气/深度/图标的反馈当轮立即生效）
 */
function observeUserTurn(uidOrSessionId, userMessage, opts = {}) {
  const text = String(userMessage || '').trim();
  const strategy = detectTaskStrategy(text, opts);
  const uid = profileStore.uidOf(uidOrSessionId);
  if (!uid) {
    return { strategy, profile: profileStore.getOrDefaultProfile(uidOrSessionId) };
  }

  const updated = profileStore.updatePortrait(uid, (draft) => {
    const p = draft.portrait;
    const pref = draft.preferences;
    p.turnsObserved = (Number(p.turnsObserved) || 0) + 1;
    p.recentTaskTypes = p.recentTaskTypes || {};
    p.recentTaskTypes[strategy.id] = (Number(p.recentTaskTypes[strategy.id]) || 0) + 1;

    // 1. 显式反对表情/图标
    if (/(?:不要|别|少用|去掉|禁止|不加|别加|别用).{0,8}(?:表情|图标|emoji|颜文字|小图标)|\bno\s+emojis?\b|\bwithout\s+emojis?\b/i.test(text)) {
      pref.emojiPolicy = 'none';
      p.communicationSignals = addUniqueSignal(p.communicationSignals, '严格不使用表情或装饰性图标');
    } else if (/(?:可以加点?|用点).{0,6}(?:表情|图标|emoji)/i.test(text)) {
      pref.emojiPolicy = 'minimal';
      p.communicationSignals = addUniqueSignal(p.communicationSignals, '允许少量简洁符号');
    }

    // 2. 显式反馈幼稚 / 要求专业成熟
    if (/(?:太幼稚|幼稚|别幼稚|别像哄小孩|不是小孩|专业(?:一点|些)|成熟(?:一点|些)|学术(?:一点|些)|直接点|少说废话|少废话|严肃(?:一点|些)|\bmore\s+professional\b|\bstop\s+(?:being\s+)?patronizing\b|\bmature\s+tone\b)/i.test(text)) {
      pref.tone = 'professional';
      pref.analogyMode = 'rare';
      p.levelScore = Math.max(Number(p.levelScore) || 0.55, 0.74);
      p.inferredLevel = levelFromScore(p.levelScore);
      p.communicationSignals = addUniqueSignal(p.communicationSignals, '偏好成熟、专业、同行式表达（避免低幼类比与客套）');
    } else if (/(?:通俗一点|温柔一点|像朋友一样|鼓励我)/i.test(text)) {
      pref.tone = 'friendly';
      p.communicationSignals = addUniqueSignal(p.communicationSignals, '偏好友好温和的交流节奏');
    }

    // 3. 详略控制
    if (/(?:简洁|简短|言简意赅|直接给结论|太长了|太啰嗦|别啰嗦|精简|\bbe\s+concise\b|\bshorter\b)/i.test(text)) {
      pref.style = 'concise';
      p.communicationSignals = addUniqueSignal(p.communicationSignals, '偏好精炼直给、少铺垫');
    } else if (/(?:详细(?:讲|点|一点)|展开(?:说说|讲讲)|多举几个|深入一点|细节多点|\bmore\s+detail(?:s|ed)?\b)/i.test(text)) {
      pref.style = 'detailed';
      p.communicationSignals = addUniqueSignal(p.communicationSignals, '需要详尽推导与完整细节');
    }

    // 4. 类比偏好
    if (/(?:不要|别|不用|无需).{0,6}(?:打比方|比喻|类比|讲故事)|直接讲原理/i.test(text)) {
      pref.analogyMode = 'rare';
      p.communicationSignals = addUniqueSignal(p.communicationSignals, '偏好直接讲原理，不强行生活类比');
    } else if (/(?:打个比方|举个生活(?:例子|类比)|通俗类比)/i.test(text)) {
      pref.analogyMode = 'often';
      p.communicationSignals = addUniqueSignal(p.communicationSignals, '欢迎直观类比辅助理解');
    }

    // 5. 背景与水平线索
    const seniorMatch = text.match(/(?:我是|我从事|我做了?|我有.{0,6}年)(?:.{0,12}?)(资深(?:开发|工程师)?|架构师|后端工程师|前端工程师|算法工程师|全栈工程师|研发工程师|软件工程师|系统工程师|数据工程师|研究员|硕士|研究生|博士(?:生)?|技术负责人)/i);
    if (seniorMatch || /\b(?:senior\s+engineer|software\s+architect|phd|staff\s+engineer)\b/i.test(text)) {
      if (!pref.background && seniorMatch?.[1]) pref.background = seniorMatch[1].slice(0, 60);
      p.levelScore = Math.max(Number(p.levelScore) || 0.55, 0.78);
      p.inferredLevel = 'advanced';
      p.communicationSignals = addUniqueSignal(p.communicationSignals, `具备专业背景${pref.background ? `（${pref.background}）` : ''}`);
    } else if (/(?:我是|我还是)?(?:纯)?(?:零基础|小白|初学者|刚入门|完全没学过)|\b(complete\s+beginner|new\s+to\s+coding)\b/i.test(text)) {
      p.levelScore = Math.min(Number(p.levelScore) || 0.55, 0.24);
      p.inferredLevel = 'beginner';
      p.communicationSignals = addUniqueSignal(p.communicationSignals, '目前从基础概念起步，需要清晰前置铺垫');
    }
  });

  return { strategy, profile: updated || profileStore.getOrDefaultProfile(uid) };
}

/**
 * 轮后演化学习者画像（在 memory.upkeep 中异步/收尾调用，整合题目掌握度、提问深度与长期记忆）
 */
function updatePortraitAfterTurn(uidOrSessionId, session, turn, userMessage) {
  const uid = profileStore.uidOf(uidOrSessionId);
  if (!uid) return null;

  const kps = (session && session.learning && session.learning.kps) || {};
  const strongTopics = [];
  const focusAreas = [];
  let masteredCount = 0;

  for (const [kpId, rec] of Object.entries(kps)) {
    const found = findKnowledgePoint(kpId);
    const title = (found && found.kp && found.kp.title) || kpId;
    if (rec.phase === 'mastered') {
      masteredCount += 1;
      if (strongTopics.length < 6) strongTopics.push(title);
    } else if ((rec.painPoints && rec.painPoints.length) || rec.phase === 'learning' || rec.phase === 'reviewing') {
      if (focusAreas.length < 5) focusAreas.push(title);
    }
  }

  let archivalSignals = [];
  try {
    archivalSignals = memoryStore.listArchival(uid)
      .filter((m) => m && ['preference', 'goal', 'fact'].includes(m.type) && m.text)
      .sort((a, b) => (b.importance || 0) - (a.importance || 0) || (b.at || 0) - (a.at || 0))
      .slice(0, 4)
      .map((m) => m.text);
  } catch (_) {}

  const turnDelta = estimateTurnSophistication(userMessage);

  return profileStore.updatePortrait(uid, (draft) => {
    const p = draft.portrait;
    let score = Number.isFinite(Number(p.levelScore)) ? Number(p.levelScore) : 0.55;
    if (turnDelta !== 0) {
      score = Math.min(0.95, Math.max(0.12, score + turnDelta * 0.55));
    }
    if (masteredCount >= 4) score = Math.max(score, 0.65);
    p.levelScore = Number(score.toFixed(3));
    p.inferredLevel = levelFromScore(p.levelScore);
    if (strongTopics.length) p.strongTopics = strongTopics;
    if (focusAreas.length) p.focusAreas = focusAreas;
    for (const sig of archivalSignals.reverse()) {
      p.communicationSignals = addUniqueSignal(p.communicationSignals, sig, 8);
    }
  });
}

function resolveEffectiveLevel(profile) {
  const prefLevel = profile?.preferences?.level;
  if (prefLevel && prefLevel !== 'auto') return prefLevel;
  const inferred = profile?.portrait?.inferredLevel;
  if (inferred) return inferred;
  return 'intermediate';
}

const LEVEL_LABELS_ZH = { beginner: '入门（重概念衔接）', intermediate: '进阶（重原理与实践）', advanced: '资深（重底层机制与权衡）' };
const LEVEL_LABELS_EN = { beginner: 'Beginner (clear scaffolding)', intermediate: 'Intermediate (principles & practice)', advanced: 'Advanced (internals & trade-offs)' };

/**
 * 渲染注入 System Prompt 的学习者实时画像与表达约束段
 */
function buildLearnerProfileSection(uidOrSessionId, { session = null, taskStrategy = null, english = false } = {}) {
  const profile = profileStore.getOrDefaultProfile(uidOrSessionId);
  const pref = profile.preferences || {};
  const port = profile.portrait || {};
  const level = resolveEffectiveLevel(profile);
  const strategy = taskStrategy || TASK_STRATEGIES.general_inquiry;

  if (english) {
    const lines = [
      '## Learner Portrait & Response Calibration',
      `- Effective level: ${LEVEL_LABELS_EN[level] || LEVEL_LABELS_EN.intermediate}`,
      `- Tone: ${pref.tone || 'professional'} | Detail: ${pref.style || 'balanced'} | Analogies: ${pref.analogyMode || 'auto'}`,
    ];
    if (profile.nickname) lines.push(`- Name: ${profile.nickname}`);
    if (pref.background) lines.push(`- Background: ${pref.background}`);
    if (profile.bio) lines.push(`- Stated goal: ${profile.bio}`);
    if (port.strongTopics?.length) lines.push(`- Mastered topics: ${port.strongTopics.join(', ')}`);
    if (port.focusAreas?.length) lines.push(`- Active focus areas: ${port.focusAreas.join(', ')}`);
    if (port.communicationSignals?.length) lines.push(`- Observed signals: ${port.communicationSignals.slice(0, 5).join('; ')}`);

    lines.push('### Calibration Rules');
    if ((pref.emojiPolicy || 'none') === 'none') {
      lines.push('- Typography: NEVER use decorative emojis or icon characters (no 🎉✨🚀💡📌👇🔥✅📝👋). Use clean Markdown headings, lists, tables, and code blocks.');
    } else {
      lines.push('- Typography: Keep symbols minimal and functional.');
    }
    if ((pref.tone || 'professional') === 'professional') {
      lines.push('- Tone: Mature, peer-level, concise, and precise. No patronizing praise, baby talk, or forced exclamation marks.');
    } else if (pref.tone === 'strict') {
      lines.push('- Tone: Direct, rigorous, and critical; identify flaws immediately with minimal small talk.');
    } else {
      lines.push('- Tone: Respectful and supportive without sounding childish.');
    }
    if (level === 'advanced' || pref.analogyMode === 'rare') {
      lines.push('- Depth: Lead with exact mechanisms, invariants, trade-offs, and edge cases; skip everyday-life analogies unless explicitly asked.');
    } else if (level === 'intermediate') {
      lines.push('- Depth: Prioritize clear principles and practical examples; avoid filler analogies or forced recap endings.');
    } else {
      lines.push('- Depth: Explain prerequisites cleanly step-by-step while maintaining adult, respectful phrasing.');
    }
    if (pref.style === 'concise') lines.push('- Length: Be concise and front-load conclusions.');
    else if (pref.style === 'detailed') lines.push('- Length: Provide thorough step-by-step reasoning and edge-case coverage.');

    lines.push(`### Current Task Strategy: ${strategy.id}`);
    lines.push(`- ${strategy.guidanceEn}`);
    return lines.join('\n');
  }

  const lines = [
    '## 学习者画像与表达规范（最高优先级表达约束）',
    `- 当前评估水平：${LEVEL_LABELS_ZH[level] || LEVEL_LABELS_ZH.intermediate}`,
    `- 交互偏好：语气=${pref.tone === 'strict' ? '严格直接' : pref.tone === 'friendly' ? '温和友好' : '专业克制'}｜详略=${pref.style === 'concise' ? '精炼直给' : pref.style === 'detailed' ? '深入详尽' : '均衡'}｜类比=${pref.analogyMode === 'rare' ? '少用/仅在要求时使用' : pref.analogyMode === 'often' ? '主动辅以直观类比' : '按需克制'}`,
  ];
  if (profile.nickname) lines.push(`- 学习者称呼：${profile.nickname}（自然称呼即可，不必每句重复）`);
  if (pref.background) lines.push(`- 专业背景：${pref.background}`);
  if (profile.bio) lines.push(`- 学习目标：${profile.bio}`);
  if (port.strongTopics?.length) lines.push(`- 已掌握知识点：${port.strongTopics.join('、')}`);
  if (port.focusAreas?.length) lines.push(`- 近期关注/薄弱点：${port.focusAreas.join('、')}`);
  if (port.communicationSignals?.length) lines.push(`- 实时观察到的沟通偏好：${port.communicationSignals.slice(0, 5).join('；')}`);

  lines.push('### 表达与排版硬规范');
  if ((pref.emojiPolicy || 'none') === 'none') {
    lines.push('- **严禁表情与装饰图标**：正文、标题、列表前缀均不得出现任何 emoji 或装饰符号（如 🎉✨🚀💡📌👇🔥✅📝👋👉⚠️ 等），仅用干净的 Markdown 标题、加粗、列表、表格和代码块组织信息。');
  } else {
    lines.push('- 仅在极少数必要位置克制使用提示符号，保持版面干净。');
  }

  if ((pref.tone || 'professional') === 'professional') {
    lines.push('- **成熟理性口吻**：把对方当作具备独立思考能力的成年学习者或技术同行；严禁使用“太棒啦 / 你真聪明 / 加油哦～ / 让我来手把手哄你”等低幼话术，避免语气词“啦/哦/呢/～”和滥用感叹号。');
  } else if (pref.tone === 'strict') {
    lines.push('- **严格精准**：直击错误根因与逻辑漏洞，客观犀利，不做无关客套。');
  } else {
    lines.push('- **温和专业**：表达清晰尊重，既耐心又不失专业度，不幼稚化。');
  }

  if (level === 'advanced' || pref.analogyMode === 'rare') {
    lines.push('- **深度校准**：直入底层机制、设计取舍、复杂度、内存/状态流转与边界条件；**不要用浅显的生活比喻（如“盒子/菜谱/快递”）替代技术原理解释**。');
  } else if (level === 'intermediate') {
    lines.push('- **深度校准**：以“核心原理 → 关键机制/可运行示例 → 常见边界与误区”为主线，除非概念极度抽象且对方卡住，否则无需刻意编造生活比喻。');
  } else {
    lines.push('- **深度校准**：补齐前置概念和每一步因果，示例具体可验证，但保持成年人的平等对话感。');
  }

  if (pref.style === 'concise') {
    lines.push('- **篇幅控制**：结论先行，删去客套开头和机械式结尾追问（如“这部分清楚吗？要不要来一题？”），把篇幅留给高密度信息。');
  } else if (pref.style === 'detailed') {
    lines.push('- **篇幅控制**：完整展开推导过程、实现细节与多种边界情况。');
  } else {
    lines.push('- **篇幅控制**：按问题复杂度自然收放；仅当确实适合练习巩固时才建议后续动作，不要每轮强行套用固定结尾模板。');
  }

  lines.push(`### 本轮任务策略：${strategy.label}`);
  lines.push(`- ${strategy.guidanceZh}`);
  return lines.join('\n');
}

function summarizePortrait(profile) {
  const p = profile || profileStore.getOrDefaultProfile('__default__');
  const port = p.portrait || {};
  const pref = p.preferences || {};
  const topTaskTypes = Object.entries(port.recentTaskTypes || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([id, count]) => ({ id, label: TASK_STRATEGIES[id]?.label || id, count }));
  return {
    effectiveLevel: resolveEffectiveLevel(p),
    inferredLevel: port.inferredLevel || null,
    levelScore: port.levelScore ?? 0.55,
    turnsObserved: port.turnsObserved || 0,
    communicationSignals: port.communicationSignals || [],
    strongTopics: port.strongTopics || [],
    focusAreas: port.focusAreas || [],
    topTaskTypes,
    preferences: pref,
    updatedAt: port.updatedAt || null,
  };
}

module.exports = {
  TASK_STRATEGIES,
  detectTaskStrategy,
  observeUserTurn,
  updatePortraitAfterTurn,
  resolveEffectiveLevel,
  buildLearnerProfileSection,
  summarizePortrait,
};
