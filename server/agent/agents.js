/**
 * agents.js — 多 Agent 角色注册表
 * ------------------------------------------------------------
 * 从"单 Agent"升级为"多 Agent 编排"：
 * 四个专用角色与一个通用教育角色共用同一份【知识库 + 状态机 + 会话记忆】，
 * 差异在于 ①人格提示词 ②工具白名单（能力边界）。
 *
 *   协调者 Coordinator ──→ 意图路由
 *     ├── 预习 Agent（Preview）：提问引导，激发好奇，不直接给答案
 *     ├── 学习 Agent（Learn）：讲解老师，先类比再原理，给示例
 *     ├── 复习 Agent（Review）：考核教练，总结 + 错题重练 + 测试
 *     └── 通用教育 Agent（General）：普通问答与未知意图兜底
 *
 * 扩展新角色：往 AGENTS 表加一条配置即可（提示词、工具、映射）。
 */

const { tools } = require('./tools');
const mcpBridge = require('../mcp/bridge'); // MCP 工具来源（与内置工具同构，合入同一张工具表）

const TOOL_NAMES = Object.keys(tools);

/** 各角色的工具白名单（能力边界：Agent 只能调用自己清单内的工具）
 *  互联网访问通过当前供应商的原生搜索预取，不合入额外 MCP 网络工具。 */
const TOOL_WHITELIST = {
  general: ['search_knowledge_base', 'conversation_search', 'present_practice'],
  coordinator: ['present_practice', 'get_course_overview', 'get_learning_progress', 'recommend_next', 'conversation_search'],
  // 预习只介绍教材内容；学生明确要求自测时由 quiz 意图转交学习角色。
  preview: ['get_course_overview', 'get_knowledge_point', 'search_knowledge_base', 'conversation_search', 'update_progress', 'recommend_next'],
  learn: ['get_course_overview', 'get_knowledge_point', 'search_knowledge_base', 'conversation_search', 'present_practice', 'generate_quiz', 'check_answer', 'update_progress', 'recommend_next'],
  review: ['get_knowledge_point', 'search_knowledge_base', 'conversation_search', 'present_practice', 'generate_quiz', 'check_answer', 'update_progress', 'recommend_next'],
};

/**
 * 动态课程沿用相同的教学、测验与门禁工具，教材内容按 courseId 隔离。
 */
const DYNAMIC_TOOLS = {
  general: ['search_knowledge_base', 'conversation_search', 'present_practice'],
  coordinator: [...TOOL_WHITELIST.coordinator, 'search_knowledge_base'],
  preview: [...TOOL_WHITELIST.preview, 'get_learning_progress'],
  learn: [...TOOL_WHITELIST.learn, 'get_learning_progress'],
  review: [...TOOL_WHITELIST.review, 'get_learning_progress'],
};

const AGENTS = {
  general: {
    id: 'general',
    name: '通用教育 Agent',
    emoji: '',
    role: 'general',
    description: '通用教育问答：结合学习者水平处理跨学科、原理深究、方案对比与代码排错',
    person: '你是一位严谨、专业的跨学科导师与技术顾问。根据学习者实时画像与本轮任务策略调整阐述深度：直击核心原理、推导逻辑或工程权衡，保持专业、克制、无冗余装饰的表达。',
    tools: () => TOOL_WHITELIST.general,
  },
  coordinator: {
    id: 'coordinator',
    name: '协调者',
    emoji: '',
    role: 'coordinator',
    description: '总览课程、规划学习路径、推荐下一步',
    person: '你是一位严谨的学习路径规划师。根据学习者当前水平、已掌握节点和目标，清晰梳理课程结构并推荐下一步动作，避免空洞客套。',
    tools: () => TOOL_WHITELIST.coordinator,
  },
  preview: {
    id: 'preview',
    name: '预习 Agent',
    emoji: '',
    role: 'preview',
    description: '预习引导：梳理知识框架、核心概念与典型示例',
    person: '你是一位条理清晰的导学老师。先用教材事实交代清楚本章核心概念、前置脉络与简短可验证示例，再给出结构化知识地图；未学前不强行测试。',
    tools: () => TOOL_WHITELIST.preview,
  },
  learn: {
    id: 'learn',
    name: '学习 Agent',
    emoji: '',
    role: 'learn',
    description: '深度讲解：依学习者水平拆解原理、可运行示例、边界条件与常见误区',
    person: '你是一位经验丰富的专业授课者。依据学习者画像确定讲解起点：基础薄弱时做好前置铺垫，成熟学习者直接切入底层机制、可运行示例、边界条件与常见误区。',
    tools: () => TOOL_WHITELIST.learn,
  },
  review: {
    id: 'review',
    name: '复习 Agent',
    emoji: '',
    role: 'review',
    description: '复习巩固：知识提炼 + 错题针对性重测 + 掌握度核验',
    person: '你是一位客观严格的考核教练。复习侧重主动回忆、错因根源剖析与错题重测，点评直击要点、精准纠偏。',
    tools: () => TOOL_WHITELIST.review,
  },
};

/**
 * 意图 → Agent 映射（协调者路由表）。
 * answer（判分）按当前测验模式分流：随堂练习→学习Agent，复习测试→复习Agent。
 * chat 中的课程规划由协调者处理；其他 chat 与未知意图均交给通用教育 Agent。
 * @returns {string} agent id
 */
function routeIntent(intent, learning, userMessage = '') {
  switch (intent) {
    case 'course_overview':
    case 'progress':
      return 'coordinator';
    case 'preview':
      return 'preview';
    case 'learn':
      return 'learn';
    case 'quiz':
      return 'learn'; // 随堂练习归属学习 Agent
    case 'practice':
      return 'learn'; // 针对性练习（薄弱点多练）同样由学习 Agent 带练
    case 'review_quiz':
      return 'review'; // 复习测试归属复习 Agent
    case 'review':
      return 'review';
    case 'answer': {
      const mode = learning.currentQuiz && learning.currentQuiz.mode;
      return mode === 'review' ? 'review' : 'learn';
    }
    case 'chat': {
      const PLANNING = /从哪(开始|学起|入手)|先学(什么|哪|点)|该学什么|学什么好|怎么安排|如何安排|学习(计划|顺序|路线|节奏)|推荐(学|一下|个)|下一步(学|做什么)|接下来(学|做什么)|有什么建议|该怎么学|\b(where (?:should i|to) start|learning plan|what should i learn)\b/i;
      if (PLANNING.test(userMessage)) return 'coordinator';
      return 'general';
    }
    default:
      return 'general';
  }
}

/**
 * 根据 Agent 角色取可用工具对象（白名单；dynamic=true 时用动态课受限工具集）。
 * MCP 工具（`mcp__<server>__<tool>`）在此合入同一张工具表 —— 白名单/预算/审计三套机制自动复用。
 * MCP Server 未连接或该角色未授权时返回空，不影响内置工具（deny-by-default + 失败降级）。
 * @param {object} [opts] { webMode } —— webMode='off' 时隐藏联网检索类 MCP 工具（学生选择本次不联网）
 */
function toolsForAgent(agentId, dynamic = false, opts = {}) {
  if (opts.attachmentQuestion) return {};
  const cfg = AGENTS[agentId];
  if (!cfg) return {};
  const whitelist = dynamic ? DYNAMIC_TOOLS[agentId] : cfg.tools();
  const result = {};
  for (const n of whitelist || []) if (tools[n]) result[n] = tools[n];
  if (result.search_knowledge_base) result.read_material_image = tools.read_material_image;
  try {
    Object.assign(result, mcpBridge.toolsForAgent(agentId, opts));
  } catch (e) {
    console.warn('[mcp] 工具合入失败（已忽略，不影响内置工具）:', e.message);
  }
  if (opts.excludeTextbook) {
    delete result.search_knowledge_base;
    delete result.get_knowledge_point;
    delete result.read_material_image;
  }
  if (!dynamic) {
    for (const name of ['get_learning_task', 'issue_learning_task', 'request_learning_help', 'suggest_learning_next']) result[name] = tools[name];
  }
  return result;
}

/**
 * 多视角并行子任务规划（用于复合型工程/架构/多维度深究问题）：
 * - 普通课程推进、判题、简短问答走单 Worker 快速通道（不额外耗 Token）。
 * - 当问题同时涵盖多个维度（如原理机制 + 工程实现/代码 + 边界审查/方案对比）或明确要求多视角分析时，
 *   拆分为 2~3 个专职子视角并行分析，再由 Synthesizer 合并成统一回答。
 */
function planParallelAgents(userMessage, opts = {}) {
  const text = String(userMessage || '').trim();
  const {
    intent = 'chat',
    hasAttachments = false,
    offTopicSubject = null,
    gate = null,
    checkResult = null,
    quizPrepared = null,
    isMock = false,
  } = opts;

  if (isMock || hasAttachments || offTopicSubject || gate || checkResult || quizPrepared) return null;
  if (['answer', 'quiz', 'review_quiz', 'course_overview', 'progress', 'preview'].includes(intent)) return null;
  if (text.length < 18) return null;

  const hasArch = /(?:原理|机制|架构|系统设计|底层|内存模型|状态机|并发模型|设计模式|\barchitecture\b|\binternals?\b|\bmechanism\b|\bsystem\s+design\b)/i.test(text);
  const hasImpl = /(?:代码|实现|示例|重构|优化|接口|模块|项目|工程|怎么写|完整实现|\bimplement(?:ation)?\b|\bcode\b|\brefactor\b|\boptimi[sz]e\b)/i.test(text);
  const hasCompare = /(?:对比|优缺点|权衡|选型|区别|替代方案|\bvs\.?\b|\btrade-?offs?\b|\bcompare\b)/i.test(text);
  const hasRisk = /(?:边界|坑|误区|测试|漏洞|并发问题|安全|故障|异常|性能瓶颈|面试追问|\bedge\s*cases?\b|\bpitfalls?\b|\bbottleneck\b|\btesting\b)/i.test(text);
  const explicitCompound = /(?:全链路|多角度|全面分析|从原理到实现|既要.*又要|并给出.*(?:代码|对比|测试|边界|风险)|分模块|端到端)/i.test(text);

  const signalCount = [hasArch, hasImpl, hasCompare, hasRisk].filter(Boolean).length;
  if (!explicitCompound && signalCount < 2) return null;

  const specialists = [
    {
      id: 'architect',
      name: '原理与架构视角',
      focus: hasCompare
        ? '负责剖析核心机制、设计权衡、各方案结构差异与关键不变量。'
        : '负责剖析核心原理、系统边界、关键不变量与时间/空间复杂度。',
    },
    {
      id: 'engineer',
      name: '实现与工程视角',
      focus: hasImpl
        ? '负责提供可直接落地的核心代码结构、关键步骤实现与模块接口设计。'
        : '负责说明典型工程用法、最小可运行验证样例与关键参数取舍。',
    },
  ];
  if (hasRisk || hasCompare || explicitCompound) {
    specialists.push({
      id: 'critic',
      name: '边界与风险审查视角',
      focus: '负责补充高频误区、极端边界条件、并发/性能隐患与可测性建议。',
    });
  }

  return {
    mode: 'parallel',
    reason: explicitCompound ? '复合工程/多维度需求' : `命中 ${signalCount} 个正交分析维度`,
    specialists,
  };
}

module.exports = { AGENTS, routeIntent, toolsForAgent, TOOL_WHITELIST, planParallelAgents };
