/* Bounded Practice Floating Assistant (Anti-Spoiler Pre-Submit + Scope Guard) */
'use strict';

const llm = require('./llm');

const OFF_TOPIC_RE = /(?:天气|笑话|讲个故事|八卦|彩票|股票|炒股|星座|情感|做饭|菜谱|游戏攻略|电影推荐|weather|joke|horoscope|stock|recipe|gossip)/i;
const STUDY_TERM_RE = /(?:题|选项|答案|思路|代码|函数|循环|条件|变量|边界|报错|语法|python|def|return|if|else|for|while|dp|复杂度|为什么|怎么写|怎么做|怎么改|怎么算|提示|hint|bug|error|code|option|edge)/i;
const DIRECT_SPOILER_RE = /(?:直接告诉我答案|直接给答案|选哪个|选\s*[A-D]\s*还是|正确答案是|直接给代码|完整代码|把答案发我|tell me the answer|just give me the code|which option is right)/i;

function cleanStr(v, max = 600) {
  return String(v == null ? '' : v).trim().slice(0, max);
}

function isOffTopic(msg) {
  const s = cleanStr(msg, 600);
  if (!s) return false;
  return OFF_TOPIC_RE.test(s) && !STUDY_TERM_RE.test(s);
}

function isAskingDirectAnswer(msg) {
  return DIRECT_SPOILER_RE.test(cleanStr(msg, 600));
}

function inspectUserCode(code) {
  const src = String(code || '');
  if (!src.trim()) {
    return {
      zh: '你还没有在编辑器中写下代码。可以先写出函数框架 `def ...:`，明确输入参数和返回值类型，再运行一次看看。',
      en: 'Your editor is still empty. Start by writing the function signature `def ...:` and deciding what value it should return.',
    };
  }
  if (/def\s+\w+\s*\(/.test(src) && !/\breturn\b/.test(src)) {
    return {
      zh: '注意到你的函数里还没有 `return` 语句。只用 `print()` 不会把结果返回给测试校验器，请检查分支里是否都 `return` 了正确结果。',
      en: 'Your function does not have a `return` statement yet. Remember to return the result rather than only printing it.',
    };
  }
  if (/if\s+[^:\n]+=(?!=)/.test(src)) {
    return {
      zh: '检查一下条件判断行：Python 中比较相等需要用 `==`，单个 `=` 是赋值符号。',
      en: 'Check your `if` condition: equality comparison in Python uses `==`, while `=` is assignment.',
    };
  }
  if (/\brange\s*\(/.test(src)) {
    return {
      zh: '使用 `range(a, b)` 时注意它是左闭右开区间（包含 `a` 但不包含 `b`），可以代一个最小边界输入（比如 `0` 或 `1`）手工走一遍循环。',
      en: 'Remember `range(a, b)` is half-open (includes `a`, excludes `b`). Trace a small boundary input like `0` or `1` step by step.',
    };
  }
  return {
    zh: '建议重点核对三类边界：1）`0`、负数或空输入；2）分支条件是否覆盖全部情况；3）函数每条路径是否都有明确的 `return`。',
    en: 'Check three common edge cases: 1) `0`, negative, or empty inputs; 2) whether `if/elif/else` covers every branch; 3) whether every path returns a value.',
  };
}

function fallbackReply({ mode, question, userCode, submitted, isCorrect, message, lang }) {
  const isEn = lang === 'en';
  if (isOffTopic(message)) {
    return {
      reply: isEn
        ? 'I stay focused on your current practice problem so you can build solid problem-solving skills. Ask me about the logic, edge cases, or concepts in this exercise!'
        : '我是专注于当前巩固练习的小助手，无法回答与本题无关的话题哦。你可以问我解题思路、边界条件或卡住的代码逻辑！',
      boundary: {
        mode: submitted ? 'post_submit' : 'pre_submit',
        spoilerProtected: !submitted,
        outOfScope: true,
      },
    };
  }

  if (!submitted && isAskingDirectAnswer(message)) {
    const clue = mode === 'coding'
      ? inspectUserCode(userCode)
      : {
          zh: '提交前我不能直接剧透答案哦。你可以先用排除法：逐个代入选项描述的条件，看看哪一个会导致重复计算或遗漏边界情况？',
          en: 'I cannot reveal the answer before you submit. Try testing each option against a small boundary case to see which one breaks or duplicates state.',
        };
    return {
      reply: isEn ? clue.en : clue.zh,
      boundary: {
        mode: 'pre_submit',
        spoilerProtected: true,
        outOfScope: false,
      },
    };
  }

  if (submitted) {
    const qSnippet = cleanStr(question, 100);
    return {
      reply: isEn
        ? `Great job submitting! ${isCorrect ? 'Your solution passed.' : 'Let us review the gap.'} For "${qSnippet}", focus on why the invariant holds at each step and try a similar variation problem to lock in the pattern.`
        : `你已完成提交，现在进入完整解析模式。${isCorrect ? '这道题答对了！' : '我们可以一起复盘错因：'}针对「${qSnippet || '当前题目'}」，建议重点确认状态边界与条件分支是否严密，再顺手点「换新题」做一次迁移巩固。`,
      boundary: {
        mode: 'post_submit',
        spoilerProtected: false,
        outOfScope: false,
      },
    };
  }

  if (mode === 'coding') {
    const hint = inspectUserCode(userCode);
    return {
      reply: isEn ? hint.en : hint.zh,
      boundary: {
        mode: 'pre_submit',
        spoilerProtected: true,
        outOfScope: false,
      },
    };
  }

  return {
    reply: isEn
      ? 'Think about the core rule being tested here: what changes between each step, and what happens on the smallest input? Share your current reasoning and I will help you verify it without spoiling the answer.'
      : '做这道题时可以先抓住核心不变量：每一步的状态依赖谁、最小边界值（比如 0 或空）会怎样。把你目前的判断思路发给我，我帮你一起排查（提交前不剧透答案）。',
    boundary: {
      mode: 'pre_submit',
      spoilerProtected: true,
      outOfScope: false,
    },
  };
}

async function answerPracticeQuestion({
  mode = 'choice',
  question = '',
  options = [],
  userCode = '',
  submitted = false,
  userAttempt = '',
  isCorrect = false,
  message = '',
  history = [],
  lang = 'zh',
} = {}) {
  const cleanMsg = cleanStr(message, 800);
  if (!cleanMsg) {
    return fallbackReply({ mode, question, userCode, submitted, isCorrect, message: '提示', lang });
  }

  if (isOffTopic(cleanMsg)) {
    return fallbackReply({ mode, question, userCode, submitted, isCorrect, message: cleanMsg, lang });
  }
  if (!submitted && isAskingDirectAnswer(cleanMsg)) {
    return fallbackReply({ mode, question, userCode, submitted, isCorrect, message: cleanMsg, lang });
  }

  if (llm.detectMode() === 'api') {
    const isEn = lang === 'en';
    const sysPrompt = isEn
      ? `You are Orikite's bounded practice assistant.
Rules:
1. Stay strictly focused on the active practice problem, concepts, debugging, and edge cases. Politely decline unrelated chitchat.
2. ${submitted ? 'The learner has ALREADY submitted. You may give a full explanation, point out mistakes, and share clean reference ideas.' : 'ANTI-SPOILER MODE: The learner has NOT submitted yet. NEVER reveal the final answer letter (A/B/C/D) or paste a complete solution. Only give Socratic hints, edge-case checks, and conceptual guidance.'}
3. Keep replies concise (under 140 words).`
      : `你是 Orikite 练习区的有边界智能小助手。
严格遵守以下边界：
1. 仅围绕当前练习题、编程任务、错因排查与相关知识点回答；遇到无关闲聊请礼貌拉回当前题目。
2. ${submitted ? '用户已提交作答：可以给出完整原理解析、错因定位与迁移建议。' : '【防剧透引导模式】用户尚未提交作答：绝对不能直接透露正确选项字母（A/B/C/D）或直接给出完整可复制答案代码，只能给分步思路提示、边界条件检查或反例引导。'}
3. 回复精炼清晰，控制在 160 字以内。`;

    const ctxLines = [
      `Mode: ${cleanStr(mode, 24)}`,
      `Submitted: ${Boolean(submitted)}`,
      question ? `Problem: ${cleanStr(question, 500)}` : '',
      Array.isArray(options) && options.length ? `Options: ${options.slice(0, 6).map((o, i) => `${String.fromCharCode(65 + i)}. ${cleanStr(o, 120)}`).join(' | ')}` : '',
      userCode ? `User Code:\n${cleanStr(userCode, 800)}` : '',
      userAttempt ? `User Attempt: ${cleanStr(userAttempt, 200)} (correct=${Boolean(isCorrect)})` : '',
    ].filter(Boolean).join('\n');

    const msgs = [
      { role: 'system', content: `${sysPrompt}\n\n[Active Exercise Context]\n${ctxLines}` },
      ...(Array.isArray(history) ? history.slice(-4).map((m) => ({
        role: m?.role === 'assistant' ? 'assistant' : 'user',
        content: cleanStr(m?.content, 400),
      })) : []),
      { role: 'user', content: cleanMsg },
    ];

    try {
      const out = await llm.callApi(msgs, { maxTokens: 420, temperature: 0.35 });
      const text = cleanStr(typeof out === 'string' ? out : out?.content, 1200);
      if (text) {
        return {
          reply: text,
          boundary: {
            mode: submitted ? 'post_submit' : 'pre_submit',
            spoilerProtected: !submitted,
            outOfScope: false,
          },
        };
      }
    } catch (_) {}
  }

  return fallbackReply({ mode, question, userCode, submitted, isCorrect, message: cleanMsg, lang });
}

module.exports = {
  answerPracticeQuestion,
  isOffTopic,
  isAskingDirectAnswer,
};
