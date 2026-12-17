/* Shared browser/native app handoff. Provider tokens and the claim secret stay out of URLs. */
(() => {
  async function login({ provider, deviceId, deviceName, inviteCode, request, openBrowser, signal, onWaiting }) {
    const started = await request('/api/auth/oauth/start', { provider, deviceId, deviceName, inviteCode }, signal);
    if (!started.ok) throw new Error(started.error || 'Unable to start sign-in');
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    onWaiting?.(started.confirmationCode);
    await openBrowser(started.authorizationUrl, started.confirmationCode);
    const deadline = Date.now() + started.expiresIn * 1000;
    while (Date.now() < deadline) {
      await new Promise((resolve, reject) => {
        if (signal?.aborted) { reject(new DOMException('Cancelled', 'AbortError')); return; }
        const done = () => { signal?.removeEventListener('abort', abort); resolve(); };
        const timer = setTimeout(done, 1500);
        const abort = () => { clearTimeout(timer); reject(new DOMException('Cancelled', 'AbortError')); };
        signal?.addEventListener('abort', abort, { once: true });
      });
      const result = await request('/api/auth/oauth/result', { flow: started.flow, claimSecret: started.claimSecret }, signal);
      if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
      if (!result.ok) throw new Error(result.error || 'Sign-in failed');
      if (!result.pending) return result;
    }
    throw new Error('Sign-in expired. Please try again. / 登录已过期，请重试。');
  }
  window.EduOAuth = { login };
})();
