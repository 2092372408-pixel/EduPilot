/* Explicit UI localization. User-authored text is never traversed or replaced. */
(function () {
  const requestedLanguage = new URLSearchParams(location.search).get('lang');
  const explicit = requestedLanguage === 'en' || requestedLanguage === 'zh';
  if (window === window.top && explicit) localStorage.setItem('eduowl_lang', requestedLanguage);
  const automatic = document.documentElement.dataset?.autoLang || (/^zh/i.test(window.navigator?.language) ? 'zh' : 'en');
  let language = explicit ? requestedLanguage : localStorage.getItem('eduowl_lang') || localStorage.getItem('edupilot_mobile_lang') || automatic;
  window.eduLanguage = () => language;
  window.eduUrl = (path) => {
    const url = new URL(path, location.href);
    if (url.origin === location.origin) url.searchParams.set('lang', language);
    return url.href;
  };
  document.documentElement.lang = eduLanguage();
  window.eduLocale = () => eduLanguage() === 'en' ? 'en-US' : 'zh-CN';
  window.ui = (text) => eduLanguage() === 'en' ? (EduEnglish[text] ?? text) : text;
  window.eduFetch = (input, options = {}) => {
    const headers = new Headers(options.headers || (input instanceof Request ? input.headers : undefined));
    headers.set('Accept-Language', eduLanguage());
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    if (url.origin === location.origin && url.pathname.startsWith('/api/')) {
      const keys = window.EduKeys || (document.body?.classList.contains('app-embedded') && window.parent.EduKeys);
      if (keys) {
        const extra = keys.headers(url.pathname, url.origin);
        for (const [name, value] of Object.entries(extra)) headers.set(name, value);
        if (extra['X-EduPilot-Uid']) options = { ...options, redirect: 'error' };
      }
    }
    return fetch(input, { credentials: options.credentials || 'same-origin', ...options, headers });
  };
  window.applyUiLanguage = () => {
    document.documentElement.lang = eduLanguage();
    document.querySelectorAll('[data-ui]').forEach(el => { el.textContent = ui(el.dataset.ui); });
    for (const attr of ['title', 'placeholder', 'aria-label', 'alt']) {
      document.querySelectorAll('[data-ui-' + attr + ']').forEach(el => {
        el.setAttribute(attr, ui(el.getAttribute('data-ui-' + attr)));
      });
    }
  };
  window.setEduLanguage = (next) => {
    if (!['zh', 'en'].includes(next) || next === language) return;
    language = next;
    localStorage.setItem('eduowl_lang', next);
    const url = new URL(location.href);
    url.searchParams.set('lang', next);
    history.replaceState(history.state, '', url.href);
    applyUiLanguage();
    window.applySettings?.();
    window.dispatchEvent(new CustomEvent('edu-language-change', { detail: { language: next } }));
  };
  document.addEventListener('DOMContentLoaded', applyUiLanguage);
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (link && /^(\/|https?:)/.test(link.getAttribute('href'))) link.href = eduUrl(link.href);
  });
})();
