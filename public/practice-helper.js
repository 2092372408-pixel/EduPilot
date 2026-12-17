/* Floating Bounded Practice Assistant for Desktop Learning Lab */
(function () {
  'use strict';

  const history = [];
  let isOpen = false;
  let busy = false;

  function lang() {
    return window.eduLanguage?.() === 'en' ? 'en' : 'zh';
  }

  function injectStyles() {
    if (document.getElementById('practiceHelperStyles')) return;
    const style = document.createElement('style');
    style.id = 'practiceHelperStyles';
    style.textContent = `
      .ph-fab {
        position: fixed; right: 24px; bottom: 24px; z-index: 80;
        display: inline-flex; align-items: center; gap: 8px;
        height: 46px; padding: 0 18px; border-radius: 999px; border: 0;
        background: var(--primary, #1e40af); color: #fff; font: inherit; font-size: 13.5px; font-weight: 600;
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.2); cursor: pointer;
      }
      .ph-panel {
        position: fixed; right: 24px; bottom: 82px; width: min(370px, calc(100vw - 32px));
        height: 460px; z-index: 85; background: var(--panel, #fff); color: var(--text, #111);
        border: 1px solid var(--border, #e4e4e7); border-radius: 16px;
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.18); display: flex; flex-direction: column; overflow: hidden;
      }
      .ph-panel.hidden { display: none; }
      .ph-head { display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; border-bottom: 1px solid var(--border, #e4e4e7); }
      .ph-badge { font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px; background: var(--primary-light, #eff6ff); color: var(--primary, #1e40af); }
      .ph-msgs { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 8px; font-size: 13px; }
      .ph-msg { padding: 9px 12px; border-radius: 12px; line-height: 1.5; max-width: 88%; }
      .ph-msg.user { align-self: flex-end; background: var(--primary, #1e40af); color: #fff; }
      .ph-msg.assistant { align-self: flex-start; background: var(--bg, #f4f4f5); border: 1px solid var(--border, #e4e4e7); }
      .ph-chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 12px 8px; }
      .ph-chip { border: 1px solid var(--border, #e4e4e7); background: var(--panel, #fff); color: var(--text-2, #52525b); border-radius: 999px; padding: 4px 9px; font-size: 11.5px; cursor: pointer; }
      .ph-form { display: flex; gap: 6px; padding: 10px 12px; border-top: 1px solid var(--border, #e4e4e7); }
      .ph-form input { flex: 1; min-width: 0; border: 1px solid var(--border-strong, #d4d4d8); border-radius: 999px; padding: 7px 12px; font-size: 13px; outline: none; background: var(--bg, #fafafa); color: var(--text, #111); }
      .ph-form button { border: 0; border-radius: 999px; background: var(--primary, #1e40af); color: #fff; padding: 0 14px; font-size: 12.5px; font-weight: 600; cursor: pointer; }
    `;
    document.head.appendChild(style);
  }

  function renderMsgs() {
    const box = document.getElementById('desktopHelperMsgs');
    if (!box) return;
    if (!history.length) {
      box.innerHTML = `<div class="ph-msg assistant">${lang() === 'en' ? 'I can guide you on this coding problem without spoiling the answer before you submit.' : '我是你的练习小助手。提交代码前我可以帮你排查卡点与边界条件（不剧透完整代码）。'}</div>`;
      return;
    }
    box.innerHTML = history.map((m) => `<div class="ph-msg ${m.role}">${String(m.content || '').replace(/</g, '&lt;')}</div>`).join('');
    box.scrollTop = box.scrollHeight;
  }

  async function ask(text) {
    const q = String(text || '').trim();
    if (!q || busy) return;
    busy = true;
    history.push({ role: 'user', content: q });
    renderMsgs();

    const title = document.getElementById('labProblemTitle')?.textContent || '';
    const desc = document.getElementById('labProblemDesc')?.textContent || '';
    const editor = document.getElementById('labCodeEditor') || document.querySelector('textarea');
    const resultText = document.getElementById('labResultContent')?.textContent || '';
    const submitted = Boolean(resultText && !/提交代码后|Submit your code/.test(resultText));

    try {
      const fetchFn = window.eduFetch || fetch;
      const res = await fetchFn('/api/practice/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'coding',
          question: `${title}\n${desc}`,
          userCode: editor?.value || '',
          submitted,
          message: q,
          history: history.slice(-6),
          lang: lang(),
        }),
      });
      const data = await res.json();
      history.push({ role: 'assistant', content: data?.reply || '暂时无法生成提示，请重试。' });
      const badge = document.getElementById('desktopHelperBadge');
      if (badge && data?.boundary) {
        badge.textContent = data.boundary.spoilerProtected ? '防剧透引导' : '完整解析';
      }
    } catch (_) {
      history.push({ role: 'assistant', content: '请求失败，请检查网络连接后重试。' });
    } finally {
      busy = false;
      renderMsgs();
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    injectStyles();
    const fab = document.createElement('button');
    fab.id = 'desktopPracticeHelperFab';
    fab.className = 'ph-fab';
    fab.type = 'button';
    fab.textContent = lang() === 'en' ? 'Study Helper' : '练习小助手';

    const panel = document.createElement('div');
    panel.id = 'desktopPracticeHelperPanel';
    panel.className = 'ph-panel hidden';
    panel.innerHTML = `
      <div class="ph-head">
        <strong style="font-size:13.5px;">练习小助手</strong>
        <span class="ph-badge" id="desktopHelperBadge">防剧透引导</span>
      </div>
      <div class="ph-msgs" id="desktopHelperMsgs"></div>
      <div class="ph-chips">
        <button type="button" class="ph-chip" data-ph-q="给我一条思路提示">思路提示</button>
        <button type="button" class="ph-chip" data-ph-q="帮我检查一下边界条件">检查边界</button>
        <button type="button" class="ph-chip" data-ph-q="我这段代码哪里可能有问题">排查卡点</button>
      </div>
      <form class="ph-form" id="desktopHelperForm">
        <input id="desktopHelperInput" placeholder="围绕当前题目提问..." maxlength="400" />
        <button type="submit">发送</button>
      </form>
    `;

    document.body.appendChild(fab);
    document.body.appendChild(panel);
    renderMsgs();

    fab.addEventListener('click', () => {
      isOpen = !isOpen;
      panel.classList.toggle('hidden', !isOpen);
    });
    panel.querySelectorAll('[data-ph-q]').forEach((b) => {
      b.addEventListener('click', () => ask(b.getAttribute('data-ph-q')));
    });
    document.getElementById('desktopHelperForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = document.getElementById('desktopHelperInput');
      if (!inp) return;
      const val = inp.value;
      inp.value = '';
      ask(val);
    });
  });
})();
