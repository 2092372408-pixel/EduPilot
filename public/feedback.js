(() => {
  function text(zh, en) {
    return document.documentElement.lang.startsWith('en') ? en : zh;
  }
  function report() {
    const dialog = document.createElement('dialog');
    dialog.className = 'study-library';
    dialog.innerHTML = '<header><h2></h2><button type="button">×</button></header><p></p><div class="lib-actions"><a href="mailto:qyanzihan@gmail.com?subject=Orikite%20feedback"></a><a href="https://github.com/2092372408-pixel/Orikite/issues/new?template=bug_report.yml" target="_blank" rel="noopener noreferrer"></a></div>';
    const title = text('错误反馈', 'Report a problem');
    dialog.setAttribute('aria-label', title);
    dialog.querySelector('h2').textContent = title;
    dialog.querySelector('p').textContent = text('请说明出错的位置、操作步骤和预期结果。GitHub 反馈公开可见，请勿附上密钥、个人信息或私人资料。不会自动上传对话或日志。', 'Describe where the problem occurred, what you did and what you expected. GitHub issues are public. Leave out keys, personal details and private materials. Chats and logs are never attached automatically.');
    const [mail, issue] = dialog.querySelectorAll('a');
    mail.textContent = text('邮件反馈', 'Email support');
    issue.textContent = text('在 GitHub 反馈 ↗', 'Open GitHub issue ↗');
    const close = dialog.querySelector('button');
    close.ariaLabel = text('关闭', 'Close');
    close.onclick = () => dialog.close();
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
  }
  window.orikiteReport = report;
  if (window.self !== window.top) return;
  const button = document.createElement('button');
  button.id = 'reportProblem';
  button.type = 'button';
  button.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9l-6 4V5a2 2 0 0 1 2-2zM12 7v4m0 3h.01"/></svg><span></span>';
  function label() {
    button.title = button.ariaLabel = button.lastChild.textContent = text('错误反馈', 'Report a problem');
  }
  label();
  new MutationObserver(label).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  button.onclick = report;
  function place() {
    const host = document.querySelector('.view.active .header-actions, .view.active .chat-topbar, .view.active .header-title-row, #view-account.active .view-header, #previewRoot header, .agent-rail .rail-footer');
    if (host) host.insertBefore(button, host.querySelector('#previewLogin'));
    else document.body.append(button);
  }
  window.placeOrikiteReport = place;
  place();
})();
