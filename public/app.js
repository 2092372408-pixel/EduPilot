/* ============ Orikite · 前端逻辑 ============ */
/* 会话体系（课程独立）：
   - uid：本机用户标识（localStorage 持久），所有课程共享；
   - 每门课支持独立对话：`${uid}@${courseId}~${conversationId}`；
     对话历史与摘要隔离，学习进度与长期记忆由该用户的课程统一保存；
   - 当前课程记忆在 localStorage（eduowl_course），支持 ?course=xxx 直达。
*/
let UID = localStorage.getItem('eduowl_uid') || ('demo-' + Date.now());
localStorage.setItem('eduowl_uid', UID);
let authInfo = {
  authMode: 'local',
  authenticated: false,
  standaloneMode: false,
  guestMode: false,
  cloudSyncEnabled: false,
  canManageSecrets: true,
  user: null,
  cloudStoragePolicy: { ephemeralAttachments: false, allowAvatarUpload: true, allowKbUpload: true },
};
let _alertTimer = null;
let _networkListenersBound = false;

function hideGlobalAlert() {
  if (_alertTimer) { clearTimeout(_alertTimer); _alertTimer = null; }
  $('globalAlertBar')?.classList.add('hidden');
}

function showGlobalAlert(kind, message, { autoHideMs = 0, actionHref = '', actionText = '' } = {}) {
  const bar = $('globalAlertBar');
  const msg = $('globalAlertMsg');
  const act = $('globalAlertAction');
  if (!bar || !msg) return;
  if (_alertTimer) { clearTimeout(_alertTimer); _alertTimer = null; }
  bar.className = 'global-alert-bar' + (kind ? ` is-${kind}` : '');
  msg.textContent = message;
  if (act) {
    if (actionHref) {
      act.href = actionHref;
      act.textContent = actionText || ui('去处理');
      act.classList.remove('hidden');
    } else {
      act.classList.add('hidden');
    }
  }
  bar.classList.remove('hidden');
  if (autoHideMs > 0) _alertTimer = setTimeout(() => hideGlobalAlert(), autoHideMs);
}

function initNetworkMonitoring() {
  if (_networkListenersBound) return;
  _networkListenersBound = true;
  $('globalAlertClose')?.addEventListener('click', hideGlobalAlert);
  window.addEventListener('offline', () => {
    showGlobalAlert('error', ui('网络连接已断开：当前无法发送对话、同步学习记录或执行联网搜索，请检查网络后重试。'));
  });
  window.addEventListener('online', async () => {
    showGlobalAlert('warn', ui('网络已恢复，正在重新校验服务连接…'));
    try {
      const res = await eduFetch('/api/health');
      if (res.ok) showGlobalAlert('ok', ui('服务连接已恢复，可继续学习。'), { autoHideMs: 3500 });
      else showGlobalAlert('warn', ui('网络已恢复，但服务端响应异常，请稍候再试。'));
    } catch (_) {
      showGlobalAlert('error', ui('网络已恢复，但仍无法连接 Orikite 服务端，请确认服务是否正常运行。'));
    }
  });
  if (navigator.onLine === false) {
    showGlobalAlert('error', ui('当前设备处于离线状态，无法与服务端通信。'));
  }
}

async function initAuthSession() {
  try {
    const res = await eduFetch('/api/auth/me');
    const data = await res.json().catch(() => ({}));
    if (data && typeof data === 'object') {
      const mode = data.authMode || 'local';
      const authed = Boolean(data.authenticated);
      const syncEnabled = Boolean(data.cloudSyncEnabled && data.user?.uid);
      const standalone = Boolean(data.standaloneMode || (mode === 'local' && !syncEnabled));
      const guest = Boolean(mode === 'cloud' && !authed);
      authInfo = {
        authMode: mode,
        authenticated: authed,
        standaloneMode: standalone,
        guestMode: guest,
        cloudSyncEnabled: syncEnabled,
        canManageSecrets: data.canManageSecrets !== false,
        user: data.user || null,
        socialOnly: data.socialOnly, oauthProviders: data.oauthProviders, inviteRequired: data.inviteRequired,
        personalModel: data.personalModel, currentSessionId: data.currentSessionId,
        cloudStoragePolicy: data.cloudStoragePolicy || { ephemeralAttachments: false, allowAvatarUpload: true, allowKbUpload: true },
      };
    }
    if (authInfo.guestMode && authInfo.socialOnly) { location.replace('/preview.html'); return false; }
    await EduKeys.bind(authInfo, location.origin, async (data, headers) => {
      const res = await eduFetch('/api/account/model-key', data ? {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data),
      } : {});
      if (res.status === 401 || res.status === 403) { location.replace('/'); return; }
      return res.json();
    }, refreshPersonalModel);
    if (authInfo.standaloneMode) {
      localStorage.setItem('edupilot_local_uid', UID);
    }
    if (authInfo.user?.uid && authInfo.user.uid !== UID) {
      UID = authInfo.user.uid;
      localStorage.setItem('eduowl_uid', UID);
      SESSION_ID = sessionIdFor(currentCourseId());
    }
    document.body.classList.toggle('guest-session', authInfo.guestMode);
    document.body.classList.toggle('cloud-session', authInfo.authMode === 'cloud');
    if (authInfo.authMode === 'cloud') {
      $('practiceTab').href = '/choice.html';
      $('practiceTab').title = eduLanguage() === 'en' ? 'Practice questions' : '选择题练习';
      if (['coding', 'lab'].includes(document.body.dataset.activeView)) window.EduNavigation?.navigate('/choice.html', { replace: true });
    }
    const isAdmin = authInfo.canManageSecrets && !authInfo.guestMode;
    const isCloudAuthed = authInfo.cloudSyncEnabled;
    const storagePolicy = authInfo.cloudStoragePolicy || {};
    const loginHref = `/login.html?next=${encodeURIComponent(location.pathname + location.search)}`;
    if ($('accountModelBtn')) $('accountModelBtn').classList.toggle('hidden', !isAdmin && !authInfo.personalModel);
    if (authInfo.socialOnly) {
      $('changePasswordForm').classList.add('hidden');
      const title = $('changePasswordForm').closest('details').querySelector('summary');
      title.removeAttribute('data-ui');
      title.textContent = eduLanguage() === 'en' ? 'Security log' : '安全日志';
    }
    if ($('accountLogoutBtn')) $('accountLogoutBtn').classList.toggle('hidden', !isCloudAuthed);
    if ($('accountLoginBtn')) {
      $('accountLoginBtn').href = loginHref;
      $('accountLoginBtn').classList.toggle('hidden', isCloudAuthed);
    }
    if ($('accountSyncBtn')) $('accountSyncBtn').classList.toggle('hidden', !isCloudAuthed);
    if ($('accountSyncNowBtn')) $('accountSyncNowBtn').classList.toggle('hidden', !isCloudAuthed);
    if ($('settingsLoginBtn')) $('settingsLoginBtn').href = loginHref;
    if (authInfo.guestMode && $('modelSetupNotice')) {
      $('modelSetupNotice').classList.add('hidden');
    }
    if (storagePolicy.allowAvatarUpload === false) {
      $('avatarUploadBtn')?.classList.add('hidden');
      $('avatarUploadBtn')?.closest('.profile-upload-actions')?.classList.add('hidden');
    }
    if (storagePolicy.historyLimit) {
      $('syncBackupStatus').textContent = ui('云端保留学习进度、计划和每个会话最近 10 条消息。笔记和更早的消息保存在此设备。导入仅恢复本账号的计划和界面偏好。');
    }
    if (storagePolicy.allowAttachments === false) $('attachmentBtn')?.classList.add('hidden');
    if (storagePolicy.ephemeralAttachments) {
      const attBtn = $('attachmentBtn');
      if (attBtn) {
        const tip = ui('添加图片或文件（仅本次对话临时解析，不在云端留存）');
        attBtn.title = tip;
        attBtn.setAttribute('aria-label', tip);
      }
    }
    if (storagePolicy.allowKbUpload === false || authInfo.guestMode) {
      $('topUploadLink')?.classList.add('hidden');
      $('addCourseBtn')?.classList.add('hidden');
      document.querySelectorAll('a[href="/upload.html"]').forEach((el) => el.classList.add('hidden'));
    }
    if (authInfo.personalModel?.available) {
      EduLessons.bind({ origin: location.origin, uid: UID, sid: authInfo.currentSessionId,
        request: async data => (await eduFetch(data.action === 'publish' ? '/api/account/lesson-publish' : '/api/account/lesson-progress', {
          method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', 'X-EduPilot-Uid': data.uid },
          body: JSON.stringify(data),
        })).json(),
        ask(text) {
          if (sending || $('input').value.trim()) return false;
          window.EduNavigation.navigate('/');
          $('input').value = text;
          resizeInput();
          return true;
        },
      });
      $('lessonLibrary').classList.remove('hidden');
      $('lessonLibrary').onclick = EduLessons.open;
    }
    await window.EduCloudSync?.init(authInfo);
    return true;
  } catch (_) {
    return true;
  }
}

function sessionIdFor(courseId) {
  const scope = `${UID}@${courseId}`;
  const selected = localStorage.getItem(`eduowl_conversation:${scope}`);
  return selected === scope || selected?.startsWith(scope + '~') ? selected : scope;
}
function currentCourseId() {
  const fromUrl = new URLSearchParams(location.search).get('course');
  return (fromUrl || localStorage.getItem('eduowl_course') || 'python-intro');
}
function setCurrentCourse(courseId) {
  localStorage.setItem('eduowl_course', courseId);
  // 清理 URL 参数，避免刷新时被 ?course= 覆盖
  const url = new URL(location.href);
  url.searchParams.delete('course');
  history.replaceState(null, '', url.pathname + url.search + url.hash);
}

function langParam() { return '&lang=' + eduLanguage(); }
let SESSION_ID = sessionIdFor(currentCourseId()); // 当前课程的会话 id（切课更新）
const currentSkill = OrikiteLibrary.bind({ user: () => UID, session: () => SESSION_ID, english: () => eduLanguage() === 'en' });
let courseData = null;
let learning = null;
let isDynamicCourse = false; // 用户上传素材课程
let courseMutationBusy = false;
// 联网开关（输入框左下角单键）：关=off（不联网）/ 开=on（本轮必联网）。
// 服务端另支持 'auto'（由 Agent 判断），此处不暴露给用户，保持"一键开关"的简单心智。
let webOn = false;
let webConfigState = { enabled: false, hasKey: false, supported: false, ready: false };
let pendingFiles = [];

const $ = (id) => document.getElementById(id);

/* ============ 通用确认框（替代原生 confirm：内嵌浏览器/部分环境会拦截原生弹窗） ============ */
let confirmResolve = null;
let confirmWantsInput = false;
function showConfirm(message, opts = {}) {
  return new Promise((resolve) => {
    confirmResolve = resolve;
    confirmWantsInput = !!opts.input;
    $('confirmTitle').textContent = opts.title || ui("确认操作");
    $('confirmMsg').textContent = message;
    $('confirmOkBtn').textContent = opts.okText || ui("确定");
    const inp = $('confirmInput');
    inp.classList.toggle('hidden', !confirmWantsInput);
    if (confirmWantsInput) inp.value = opts.inputValue || '';
    $('confirmOverlay').classList.remove('hidden');
    setTimeout(() => (confirmWantsInput ? inp : $('confirmOkBtn')).focus(), 30);
  });
}
function closeConfirm(result) {
  $('confirmOverlay').classList.add('hidden');
  const val = confirmWantsInput ? $('confirmInput').value : '';
  if (confirmResolve) { const r = confirmResolve; confirmResolve = null; r(result ? { ok: true, value: val } : { ok: false, value: '' }); }
}

/* ============ 联网开关（DeepSeek 式单键，按课程记忆） ============ */
function webModeKey() { return 'eduowl_webmode:' + currentCourseId(); }
/** 渲染开关外观：开启=紫色实心 */
function renderWebToggle() {
  const btn = $('webToggle');
  if (!btn) return;
  const available = webConfigState.ready && webConfigState.enabled && webConfigState.hasKey && webConfigState.supported;
  btn.classList.toggle('is-unsupported', !available);
  btn.classList.toggle('is-on', webOn);
  btn.setAttribute('aria-pressed', webOn ? 'true' : 'false');
  const txt = btn.querySelector('.web-txt');
  if (txt) txt.textContent = webOn ? ui("联网中") : ui("联网");
  btn.title = !available
    ? ui(webConfigState.reason || '当前模型不支持原生联网，或尚未配置 API Key')
    : webOn
    ? ui("联网搜索已开启：回答会先检索教材外的最新资料（点击关闭）")
    : ui('点击开启当前模型的原生联网搜索');
}
function setWebOn(on, { persist = true } = {}) {
  const available = webConfigState.ready && webConfigState.enabled && webConfigState.hasKey && webConfigState.supported;
  if (on && !available) {
    webOn = false;
    renderWebToggle();
    if (persist) {
      showGlobalAlert('warn', ui(webConfigState.reason || '当前模型不支持原生联网搜索，或尚未完成 API Key 配置。请切换支持的模型（如 Qwen / DeepSeek / OpenAI / 智谱 / Ark）后再试。'), { autoHideMs: 6500 });
    }
    return;
  }
  webOn = !!on && available;
  renderWebToggle();
  if (!persist) return;
  localStorage.setItem(webModeKey(), webOn ? 'on' : 'off');
  // 同步到服务端会话偏好（失败不阻断，本地已记住）
  eduFetch('/api/webmode', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId: SESSION_ID, webMode: webOn ? 'on' : 'off' }),
  }).catch(() => {});
}
function initWebToggle() {
  const btn = $('webToggle');
  if (btn) btn.addEventListener('click', () => setWebOn(!webOn));
  setWebOn(localStorage.getItem(webModeKey()) === 'on', { persist: false });
}

function renderWebSettings(config) {
  webConfigState = { ...(config || {}), ready: true };
  const hint = $('webNativeHint');
  if (hint) {
    hint.textContent = !webConfigState.hasKey ? ui('请先配置支持原生联网的模型')
      : [webConfigState.model, ui(webConfigState.reason || '')].filter(Boolean).join(' · ');
  }
  webOn = webConfigState.enabled && webConfigState.hasKey && webConfigState.supported && localStorage.getItem(webModeKey()) === 'on';
  renderWebToggle();
}

function webSettingsStatus(kind, message) {
  const status = $('webStatus');
  if (!status) return;
  status.className = 'llm-status' + (kind ? ` ${kind}` : '');
  status.textContent = message;
  status.classList.remove('hidden');
}

async function loadWebConfig() {
  if (authInfo.guestMode) {
    webConfigState = { enabled: false, hasKey: false, supported: false, ready: true, reason: ui('体验模式暂不开放联网搜索，登录后即可使用') };
    webOn = false;
    renderWebToggle();
    return { ok: true, config: webConfigState };
  }
  try {
    const data = await api('/api/web/config');
    renderWebSettings(data.config || {});
    webSettingsStatus('', '');
    $('webStatus')?.classList.add('hidden');
    return { ok: true, config: data.config || {} };
  } catch (error) {
    webConfigState = { enabled: false, hasKey: false, ready: true };
    webOn = false;
    renderWebToggle();
    webSettingsStatus('err', ui("加载联网设置失败：") + error.message);
    return { ok: false, error: error.message };
  }
}

window.loadWebConfig = loadWebConfig;

/* ============ 本地身份：昵称 + 头像（开始页引导，Agent 以此称呼） ============ */
const AVATARS = (window.EDU_AVATAR_PRESETS || []).map(p => p.id);
let myProfile = null;      // { nickname, avatar, bio, preferences, portrait }
let myPortraitSummary = null;
let selectedAvatar = 'mist';
let profileLoaded = false;
let profileFirst = false;
let profileReturnToSettings = false;
const profilePromptKey = `eduowl_profile_prompted:${UID}`;

/** 拉取本机档案与实时画像 */
async function loadProfile() {
  if (authInfo.guestMode && window.EduGuest) {
    myProfile = window.EduGuest.getState().profile || { nickname: '', avatar: 'mist', bio: '' };
    myPortraitSummary = null;
    profileLoaded = true;
    renderUserChip();
    renderPortraitInsight();
    return myProfile;
  }
  try {
    const res = await eduFetch(`/api/profile?uid=${encodeURIComponent(UID)}`);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const d = await res.json();
    myProfile = (d && d.profile) || null;
    myPortraitSummary = (d && d.portraitSummary) || null;
    profileLoaded = true;
  } catch (_) { myProfile = null; myPortraitSummary = null; profileLoaded = false; }
  renderUserChip();
  renderPortraitInsight();
  return myProfile;
}

function renderPortraitInsight() {
  const el = $('portraitInsightText');
  if (!el) return;
  const s = myPortraitSummary;
  if (!s) {
    el.textContent = ui('尚未采集到对话特征，默认采用专业、克制、无装饰图标的交互方式。');
    return;
  }
  const lvlMap = { beginner: ui('入门'), intermediate: ui('进阶'), advanced: ui('资深') };
  const parts = [`${ui('当前评估水平：')}${lvlMap[s.effectiveLevel] || s.effectiveLevel}`];
  if (s.turnsObserved) parts.push(`${ui('已观察轮次：')}${s.turnsObserved}`);
  if (s.strongTopics?.length) parts.push(`${ui('已掌握：')}${s.strongTopics.slice(0, 4).join('、')}`);
  if (s.focusAreas?.length) parts.push(`${ui('关注点：')}${s.focusAreas.slice(0, 3).join('、')}`);
  if (s.communicationSignals?.length) parts.push(`${ui('沟通信号：')}${s.communicationSignals.slice(0, 3).join('；')}`);
  el.textContent = parts.join(' · ');
}

/** 左侧栏底部用户入口与账户菜单同步 */
function renderUserChip() {
  $('settingsProfileName').textContent = profileLoaded ? (myProfile?.nickname || ui('尚未设置昵称')) : ui('暂时无法读取昵称');
  const avatarHtml = window.renderEduAvatarHtml
    ? window.renderEduAvatarHtml(myProfile || { avatar: 'mist', nickname: '' })
    : '<img src="/logo-mark.png" alt="Orikite" />';
  const displayName = myProfile?.nickname || (eduLanguage() === 'en' ? 'Learner' : '学习者');
  if ($('userAvatar')) $('userAvatar').innerHTML = avatarHtml;
  if ($('userNick')) $('userNick').textContent = displayName;
  if ($('accountPopoverAvatar')) $('accountPopoverAvatar').innerHTML = avatarHtml;
  if ($('accountPopoverName')) $('accountPopoverName').textContent = displayName;
  if ($('mobileAvatar')) $('mobileAvatar').innerHTML = avatarHtml;
  $('userChip')?.classList.remove('hidden');
}

function updateProfilePreview() {
  const preview = $('profileAvatarPreview');
  if (!preview || !window.renderEduAvatarHtml) return;
  const nick = $('nicknameInput')?.value.trim() || myProfile?.nickname || '';
  preview.innerHTML = window.renderEduAvatarHtml({ avatar: selectedAvatar || 'mist', nickname: nick });
}

function compressAvatarFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(ui('读取图片失败')));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error(ui('无法解析图片格式')));
      img.onload = () => {
        const size = 128;
        const canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext('2d');
        const min = Math.min(img.width, img.height);
        const sx = (img.width - min) / 2, sy = (img.height - min) / 2;
        ctx.drawImage(img, sx, sy, min, min, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/** 欢迎语称呼前缀（如 "你好，小明！"；未设置则为空） */
function greetName() {
  return (myProfile && myProfile.nickname) ? `${eduLanguage() === 'en' ? ', ' : ui("，")}${myProfile.nickname}` : '';
}

/** 打开个人资料设置（支持 8 套极简头像 + 上传自定义图片 + 昵称 + 学习目标） */
function openProfileCard(first) {
  profileFirst = !!first;
  if (first) localStorage.setItem(profilePromptKey, '1');
  const grid = $('avatarGrid');
  if (!grid.children.length) {
    (window.EDU_AVATAR_PRESETS || []).forEach((preset) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', preset.label);
      b.title = preset.label;
      b.className = 'avatar-opt';
      b.innerHTML = window.renderEduAvatarHtml({ avatar: preset.id, nickname: myProfile?.nickname || '' }, eduLanguage() === 'en' ? 'U' : '学');
      b.dataset.avatar = preset.id;
      b.addEventListener('click', () => {
        grid.querySelectorAll('.selected').forEach((x) => x.classList.remove('selected'));
        b.classList.add('selected');
        selectedAvatar = preset.id;
        updateProfilePreview();
      });
      grid.appendChild(b);
    });
  }
  const rawAv = (myProfile && myProfile.avatar) || 'mist';
  selectedAvatar = rawAv === 'ink' ? 'mist' : rawAv;
  grid.querySelectorAll('.selected').forEach((x) => x.classList.remove('selected'));
  const curEl = grid.querySelector(`[data-avatar="${CSS.escape(selectedAvatar)}"]`);
  if (curEl) curEl.classList.add('selected');
  $('nicknameInput').value = (myProfile && myProfile.nickname) || '';
  const pref = (myProfile && myProfile.preferences) || {};
  if ($('profileBackgroundInput')) $('profileBackgroundInput').value = pref.background || '';
  if ($('bioInput')) $('bioInput').value = (myProfile && myProfile.bio) || '';
  if ($('profileLevelSelect')) $('profileLevelSelect').value = pref.level || 'auto';
  if ($('profileToneSelect')) $('profileToneSelect').value = pref.tone || 'professional';
  if ($('profileStyleSelect')) $('profileStyleSelect').value = pref.style || 'balanced';
  if ($('profileEmojiSelect')) $('profileEmojiSelect').value = pref.emojiPolicy || 'none';
  renderPortraitInsight();
  updateProfilePreview();
  $('welcomeTitle').textContent = ui('个人资料与学习画像');
  $('welcomeSub').textContent = ui('画像会实时注入智能体提示词，决定讲解深度、语气与排版方式。');
  $('saveProfileBtn').textContent = ui('保存资料与画像');
  $('skipProfileBtn').style.display = first ? '' : 'none';
  $('profileIdentity').textContent = myProfile?.nickname || authInfo.user?.displayName || ui('学习者');
  $('profileProgress').textContent = progressText() || (eduLanguage() === 'en' ? 'Set your learning goals' : '设置学习目标与偏好');
  $('welcomeSub').textContent = eduLanguage() === 'en' ? 'Your tutor adapts to your goals and preferences.' : '导师会根据你的目标和偏好调整讲解方式。';
  $('welcomeOverlay').classList.remove('hidden');
  document.querySelector('.app').inert = true;
  $('nicknameInput').focus();
}
window.openProfileCard = openProfileCard;

function closeProfileCard() {
  $('welcomeOverlay').classList.add('hidden');
  // 配置向导可能还开着（首启会先弹配置、再弹资料卡）：此时不能解除 inert
  if (!$('llmOverlay').classList.contains('hidden')) return;
  if (profileReturnToSettings) {
    profileReturnToSettings = false;
    window.openEduSettings(false);
    $('settingsProfileBtn').focus();
    return;
  }
  document.querySelector('.app').inert = false;
  (myProfile ? $('userChip') : $('input')).focus();
  window.EduOnboarding.resume();
}

/** 保存档案（POST 到服务端 data/profiles.json） */
async function saveProfile() {
  const nickname = $('nicknameInput').value.trim();
  if (!nickname) {
    // 可见反馈：红框 + 副标题提示（避免"点了没反应"的困惑）
    const inp = $('nicknameInput');
    const sub = $('welcomeSub');
    inp.classList.add('input-warn');
    const prev = sub.textContent;
    sub.textContent = ui("⚠️ 先输入昵称，我才能记住怎么称呼你");
    sub.style.color = '#dc2626';
    inp.focus();
    setTimeout(() => {
      inp.classList.remove('input-warn');
      sub.textContent = prev;
      sub.style.color = '';
    }, 2200);
    return;
  }
  try {
    const bio = $('bioInput') ? $('bioInput').value.trim().slice(0, 60) : '';
    const preferences = {
      background: $('profileBackgroundInput') ? $('profileBackgroundInput').value.trim().slice(0, 120) : '',
      level: $('profileLevelSelect')?.value || 'auto',
      tone: $('profileToneSelect')?.value || 'professional',
      style: $('profileStyleSelect')?.value || 'balanced',
      emojiPolicy: $('profileEmojiSelect')?.value || 'none',
    };
    if (authInfo.guestMode && window.EduGuest) {
      myProfile = window.EduGuest.setProfile({ nickname, avatar: selectedAvatar || 'mist', bio, preferences });
      profileLoaded = true;
    } else {
      const res = await eduFetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: UID, nickname, avatar: selectedAvatar || 'mist', bio, preferences }),
      });
      const d = await res.json();
      if (!d.ok) throw new Error(d.error || ui("保存失败"));
      myProfile = d.profile;
      myPortraitSummary = d.portraitSummary || myPortraitSummary;
      if (authInfo.authMode === 'local') window.EduCloudSync?.enqueueMutation('profile', 'default', d.profile).catch(() => {});
    }
    renderUserChip();
    renderPortraitInsight();
    window.dispatchEvent(new CustomEvent('edu-profile-updated'));
    closeProfileCard();
    const msgBox = $('messages');
    const unspoken = msgBox && msgBox.children.length <= 1;
    if (unspoken) {
      addMessage('bot', `${ui("你好")}${greetName()}${ui("。已保存你的学习画像，后续对话与讲解深度将按你的偏好进行调整。")}`);
    } else if (myProfile && myProfile.nickname && msgBox && msgBox.children.length > 1) {
      addMessage('bot', `${ui("已更新学习画像与称呼（")}${myProfile.nickname}${ui("），后续回复将即时生效。")}`);
    }
  } catch (e) {
    alert(ui("保存失败：") + (e.message || ui("未知错误")));
  }
}

/* ---------- 统一 fetch 助手：检查 HTTP 状态、透传服务端错误（避免"成功了却报失败"类误导） ---------- */
async function api(path, opts = {}) {
  let res;
  try {
    res = await eduFetch(path, opts);
  } catch (e) {
    if (navigator.onLine === false) {
      showGlobalAlert('error', ui('当前处于离线状态，无法完成请求，请检查网络连接。'));
    }
    throw new Error(ui("网络错误：") + (e.message || ui("连接失败，请确认服务已启动")));
  }
  let data = {};
  try { data = await res.json(); } catch (_) { /* 非 JSON 响应 */ }
  if (!res.ok) {
    const err = new Error(data.error || ('HTTP ' + res.status));
    err.status = res.status;
    err.code = data.code || '';
    if (res.status === 401 && data.authRequired && !authInfo.guestMode) {
      showGlobalAlert('warn', ui('登录状态已过期，请重新登录后继续学习。'), {
        actionHref: `/login.html?next=${encodeURIComponent(location.pathname + location.search)}`,
        actionText: ui('重新登录'),
      });
    } else if (res.status === 429) {
      showGlobalAlert('warn', data.error || ui('请求过于频繁，请稍候再试。'), { autoHideMs: 5000 });
    }
    throw err;
  }
  return data;
}

/* ---------- 轻量 markdown 渲染（代码块/表格/标题/列表/粗体/行内代码/链接） ---------- */
const { escapeHtml, renderMarkdown } = EduMarkdown;

/* ---------- 品牌形象（Orikite 学习向导 / 学生头像） ---------- */
const BRAND_AVATAR = '<img src="/logo-mark.png" alt="Orikite" width="26" height="26" />';

/* ---------- 消息气泡 ---------- */
function addMessage(role, content, { typing = false, attachments = [], messageId = null, turn = null } = {}) {
  $('messages').querySelector('.conversation-welcome')?.remove();
  $('messages').classList.remove('is-empty');
  const wrap = document.createElement('div');
  wrap.className = `msg ${role}` + (typing ? ' typing' : '');
  if (!typing) wrap.dataset.rawContent = content || '';
  if (messageId) wrap.dataset.messageId = String(messageId);
  if (turn) wrap.dataset.turn = String(turn);
  const avatar = document.createElement('div');
  avatar.className = 'avatar';
  avatar.innerHTML = role === 'bot'
    ? BRAND_AVATAR
    : (typeof window.renderEduAvatarHtml === 'function' ? window.renderEduAvatarHtml(myProfile) : (window.USER_SVG || ''));
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  if (typing) {
    bubble.innerHTML = '<span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span>';
  } else {
    bubble.innerHTML = renderMarkdown(content);
    if (attachments.length) {
      const files = document.createElement('div');
      files.className = 'message-attachments';
      files.innerHTML = attachments.map((file) => `<span class="message-attachment">📎 ${escapeHtml(file.name || file.original_name || ui('附件'))}</span>`).join('');
      bubble.prepend(files);
    }
    if (role === 'user' && !authInfo.guestMode) {
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'msg-edit-btn';
      editBtn.hidden = !turn;
      editBtn.disabled = !turn;
      editBtn.title = ui('编辑此消息并从此处重发');
      editBtn.setAttribute('aria-label', ui('编辑此消息并从此处重发'));
      editBtn.innerHTML = '<svg class="icon" aria-hidden="true"><use href="/icons.svg#edit"></use></svg>';
      editBtn.addEventListener('click', () => startEditUserMessage(wrap, bubble));
      wrap.appendChild(editBtn);
    }
    // 复制按钮（bot 消息 hover 显示）
    if (role === 'bot') {
      const copy = document.createElement('button');
      copy.className = 'copy-btn';
      copy.title = ui("复制回复");
      copy.setAttribute('aria-label', ui("复制回复"));
      copy.textContent = '⧉';
      copy.addEventListener('click', () => {
        navigator.clipboard.writeText(content).then(() => {
          copy.textContent = '✓';
          setTimeout(() => (copy.textContent = '⧉'), 1200);
        }).catch(() => { copy.textContent = '!'; copy.title = ui("复制失败，请手动选择文字复制"); });
      });
      wrap.appendChild(copy);
      addReplyReport(bubble);
    }
  }
  wrap.append(avatar, bubble);
  $('messages').appendChild(wrap);
  $('messages').scrollTop = $('messages').scrollHeight;
  return bubble;
}

function startEditUserMessage(wrap, bubble) {
  if (sending || switchingLock || courseMutationBusy) {
    flashStatus(ui('当前回复正在生成，请完成后再编辑重发'));
    return;
  }
  // 关闭其他打开的编辑器
  document.querySelectorAll('.msg-inline-editor').forEach((el) => {
    el.closest('.msg')?.classList.remove('is-editing');
    el.remove();
  });

  const rawText = wrap.dataset.rawContent || bubble.textContent || '';
  wrap.classList.add('is-editing');
  const editor = document.createElement('div');
  editor.className = 'msg-inline-editor';
  const ta = document.createElement('textarea');
  ta.className = 'msg-inline-textarea';
  ta.value = rawText;

  const actions = document.createElement('div');
  actions.className = 'msg-inline-actions';
  const note = document.createElement('span');
  note.className = 'msg-inline-note';
  const sessionId = SESSION_ID;
  const turn = Number(wrap.dataset.turn);
  const localOnly = turn < cloudHistoryStart;
  const en = eduLanguage() === 'en';
  note.textContent = OrikiteLibrary.editNote(localOnly);
  if (bubble.querySelector('.message-attachment')) note.textContent += en ? ' Attachments are not resent.' : ' 不会重发附件。';
  ta.ariaLabel = en ? 'Edit message' : '编辑消息';
  const btns = document.createElement('div');
  btns.className = 'msg-inline-btns';
  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'btn-ghost';
  cancelBtn.textContent = ui('取消');
  const resendBtn = document.createElement('button');
  resendBtn.type = 'button';
  resendBtn.className = 'btn-primary';
  resendBtn.textContent = ui('重新发送');
  btns.append(cancelBtn, resendBtn);
  actions.append(note, btns);
  editor.append(ta, actions);
  wrap.appendChild(editor);

  const closeEditor = () => {
    wrap.classList.remove('is-editing');
    editor.remove();
  };
  cancelBtn.addEventListener('click', closeEditor);

  const commitEdit = async () => {
    if (resendBtn.disabled || sending || switchingLock || courseMutationBusy || sessionId !== SESSION_ID) return;
    if (!modelReady || EduStart.needsKey()) return openLlmCard();
    const nextText = ta.value.trim();
    if (!nextText) {
      flashStatus(ui('消息内容不能为空'));
      ta.focus();
      return;
    }
    const skill = currentSkill(webOn ? '' : nextText);
    resendBtn.disabled = cancelBtn.disabled = ta.disabled = true;
    switchingLock = true;
    updateBusyUI();
    try {
      const fork = { messageId: Number(wrap.dataset.messageId) || null, turn, localOnly, generation: chatGeneration };
      const created = await api('/api/conversations', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, fork }),
      });
      if (SESSION_ID !== sessionId || created.parentId !== sessionId) throw new Error(en ? 'Reload chat' : '请刷新对话');
      switchingLock = false;
      const draft = $('input').value;
      const files = pendingFiles;
      await selectConversation(created.id);
      if (SESSION_ID !== created.id) return;
      $('railToolsFold').open = false;
      $('conversationHistory').open = true;
      $('input').value = draft;
      resizeInput();
      pendingFiles = files;
      renderPendingFiles();
      await sendMessage(nextText, undefined, { skill });
    } catch (err) {
      switchingLock = false;
      resendBtn.disabled = cancelBtn.disabled = ta.disabled = false;
      updateBusyUI();
      flashStatus(ui('编辑重发失败：') + (err.message || ui('未知错误')));
    }
  };

  resendBtn.addEventListener('click', commitEdit);
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !cancelBtn.disabled) { e.preventDefault(); closeEditor(); }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); commitEdit(); }
  });
  ta.focus();
  ta.setSelectionRange(ta.value.length, ta.value.length);
}

function formatFileSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function renderPendingFiles() {
  const box = $('attachmentList');
  if (!box) return;
  box.innerHTML = '';
  pendingFiles.forEach((file, index) => {
    const item = document.createElement('span');
    item.className = 'attachment-pending';
    item.innerHTML = `<span class="attachment-name">${escapeHtml(file.name)}</span><span class="attachment-size">${formatFileSize(file.size)}</span>`;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'attachment-remove';
    remove.textContent = '×';
    remove.title = ui('移除附件');
    remove.setAttribute('aria-label', ui('移除附件') + ' ' + file.name);
    remove.addEventListener('click', () => { pendingFiles.splice(index, 1); renderPendingFiles(); });
    item.appendChild(remove);
    box.appendChild(item);
  });
}

function chooseAttachments(files) {
  const incoming = Array.from(files || []);
  const seen = new Set(pendingFiles.map((file) => `${file.name}:${file.size}:${file.lastModified}`));
  incoming.forEach((file) => {
    const key = `${file.name}:${file.size}:${file.lastModified}`;
    if (!seen.has(key)) { pendingFiles.push(file); seen.add(key); }
  });
  renderPendingFiles();
}

async function uploadChatAttachment(file, sessionId) {
  const res = await eduFetch(`/api/attachments?sessionId=${encodeURIComponent(sessionId)}`, {
    method: 'POST',
    headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-Filename': encodeURIComponent(file.name) },
    body: file,
  });
  let data = {};
  try { data = await res.json(); } catch (_) {}
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data.attachment;
}

/* ---------- 对话内练习卡片（题组：逐题作答 + 每题可问） ---------- */
/** 渲染交给 public/practice-card.js；这里只做依赖注入与状态桥接
 *  题组由后端 buildPracticePayload 生成：讲解后趁热打铁 / 用户要求多练时按薄弱点出题 */
function addPracticeCard(data) {
  if (!window.EduPracticeCard) return;
  const sessionId = SESSION_ID;
  const messages = $('messages');
  const follow = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 100;
  window.EduPracticeCard.render(data, {
    sessionId,
    onGraded: async () => { await refreshSidebarProgress(sessionId); await refreshMistakeBadge(sessionId); },
    escapeHtml,
    brandAvatar: BRAND_AVATAR,
    container: messages,
    scrollToBottom: function () { if (follow) messages.scrollTop = messages.scrollHeight; },
    canInteract: function () { return !sending && !switchingLock; },
    sendMessage,
    askExplain: cardAskExplain,
    recordAnswer: function (kpId, payload, feedback) { return recordCardAnswer(sessionId, payload, feedback); },
  });
}

/** "让 Orikite 讲讲 / 问一下"：把题目与作答作为上下文发给智能体，点评流式显示在对话流 */
async function cardAskExplain(ctx) {
  if (!ctx) return;
  let msg;
  if (ctx.question) {
    // 把"对错"和"标准答案"写进消息：只描述作答内容时，模型常把答错的题说成"答对了"。
    const q = ctx.question;
    const state = ctx.correct === true ? ui("答对了") : ctx.correct === false ? ui("答错了") : ui("已作答");
    msg = `${ui("请讲讲刚才这道题：")}${q.q || ''}\n`
      + `${ui("（我选了 ")}${ctx.userAnswer || '?'}${ctx.userAnswerText ? ' ' + ctx.userAnswerText : ''}${ui("，")}${state}${ui("；")}`
      + `${ui("标准答案是 ")}${q.answer || '?'}${ui("）")}`;
  } else {
    msg = ui("这道题我卡住了，先给我一点提示吧（不要直接给完整答案）") + (ctx.problemTitle ? ui("：") + ctx.problemTitle : '');
  }
  return sendMessage(msg, {
    mode: 'card', ...ctx,
    problemTitle: ctx.problemTitle || ctx.kpTitle || ui("练习卡片"),
  });
}

async function recordCardAnswer(sessionId, payload, feedback) {
  try {
    const r = await api('/api/coding/record', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId, ...payload }),
    });
    await refreshSidebarProgress(sessionId);
    // 答错会自动进错题本：顺手刷新入口计数，用户不用切页面才能看到
    if (payload && payload.correct === false) refreshMistakeBadge(sessionId);
    return r;
  } catch (e) {
    const warning = document.createElement('p');
    warning.textContent = ui("⚠️ 本次结果未保存：") + e.message;
    feedback.appendChild(warning);
    return null;
  }
}

/* ---------- 错题本（面板：列表 / 重练 / 删除） ---------- */
let _mistakeCache = []; // 当前面板的错题（重练/删除按 id 回查，避免把题干塞进 DOM 再解析）

/** 错题自动进本：只用计数刷新入口徽标，不必把整个列表都拉下来 */
async function refreshMistakeBadge(sessionId = SESSION_ID) {
  const entry = $('mistakeEntry');
  if (!entry) return;
  if (authInfo.guestMode && window.EduGuest) {
    const cid = currentCourseId();
    const kps = window.EduGuest.getState().courseLearning?.[cid]?.kps || {};
    const n = Object.values(kps).reduce((acc, rec) => acc + (rec?.quizHistory || []).filter((h) => h && h.correct === false).length, 0);
    $('mistakeCount').textContent = n ? `${n}${ui(" 题")}` : ui("0 题");
    $('mistakeSub').textContent = n ? ui("点开可重练或删除") : ui("答错的题会自动收进来");
    entry.classList.toggle('has-items', n > 0);
    return;
  }
  try {
    const d = await api(`/api/mistakes?sessionId=${encodeURIComponent(sessionId)}`);
    if (sessionId !== SESSION_ID) return; // 已切换课程：过期响应不能覆盖
    const n = d.count || 0;
    $('mistakeCount').textContent = n ? `${n}${ui(" 题")}` : ui("0 题");
    $('mistakeSub').textContent = n ? ui("点开可重练或删除") : ui("答错的题会自动收进来");
    entry.classList.toggle('has-items', n > 0);
  } catch (_) { /* 静默：徽标不是关键路径 */ }
}

function closeMistakePanel() { $('mistakeOverlay').classList.add('hidden'); }

/** 渲染一条错题：题干 + 你的答案 + 正确答案 + 解析 + 操作 */
function mistakeRowHtml(m) {
  const opts = (m.options || []).map((o, i) => {
    const letter = String.fromCharCode(65 + i);
    return (letter === m.userAnswer ? `${ui("<span class=\"mistake-row-wrong\">你的答案：")}${letter}. ${escapeHtml(o)}</span>`
      : letter === m.answer ? `${ui("<span class=\"mistake-row-right\">正确答案：")}${letter}. ${escapeHtml(o)}</span>` : '');
  }).filter(Boolean).join('<br/>');
  return `<div class="mistake-row" data-id="${escapeHtml(m.id)}">
    <div class="mistake-row-q">${escapeHtml(m.question)}${ui("</div>\n    <div class=\"mistake-row-meta\">《")}${escapeHtml(m.courseTitle)}${ui("》 · ")}${escapeHtml(m.kpTitle)}${m.at ? ' · ' + escapeHtml(String(m.at).slice(0, 10)) : ''}${m.attempts > 1 ? ' · ' + ui('答错次数：') + m.attempts : ''}${m.resolved ? ' · ' + ui('最近已答对') : ''}</div>
    ${opts || `${ui("<div class=\"mistake-row-wrong\">你的答案：")}${escapeHtml(m.userAnswer || '')}</div>${m.answer ? `${ui("<div class=\"mistake-row-right\">正确答案：")}${escapeHtml(m.answer)}</div>` : ''}`}
    ${m.explanation ? `<div class="mistake-row-exp">${escapeHtml(m.explanation)}</div>` : ''}
    <div class="mistake-row-actions">
      ${m.replayable ? `<button class="mk-retry">${eduLanguage() === 'en' ? 'Try again' : '重练这题'}</button>` : ''}
      <button class="mk-del">${eduLanguage() === 'en' ? 'Delete' : '删除'}</button>
    </div>
  </div>`;
}

async function openMistakePanel() {
  const overlay = $('mistakeOverlay');
  const list = $('mistakeList');
  overlay.classList.remove('hidden');
  list.innerHTML = ui("<div class=\"mistake-empty\">加载中…</div>");
  const sid = SESSION_ID;
  let d;
  try {
    d = await api(`/api/mistakes?sessionId=${encodeURIComponent(sid)}`);
  } catch (e) {
    list.innerHTML = `${ui("<div class=\"mistake-empty\">加载失败：")}${escapeHtml(e.message)}</div>`;
    return;
  }
  if (sid !== SESSION_ID) return; // 加载期间切了课程
  const items = d.mistakes || [];
  _mistakeCache = items; // 重练/删除按 id 回查，避免把题干塞进 DOM 属性再解析
  $('mistakePanelSub').textContent = items.length
    ? `${ui("共 ")}${items.length}${ui(" 条。点「重练这题」在对话里再答一次；答对后仍保留记录，可手动删除。")}`
    : ui("还没有错题。答错的题会自动收进这里。");
  if (!items.length) { list.innerHTML = ui("<div class=\"mistake-empty\">🎉 目前没有错题</div>"); return; }
  list.innerHTML = items.map(mistakeRowHtml).join('');
}

/** 错题面板内的点击：重练（发消息出卡片）/ 删除（确认后按 id 删） */
async function onMistakeListClick(e) {
  const row = e.target.closest('.mistake-row');
  if (!row) return;
  const id = row.dataset.id;
  if (e.target.closest('.mk-retry')) {
    const m = _mistakeCache.find((x) => x.id === id);
    if (!m) return;
    closeMistakePanel();
    // 走对话：后端据 context.mode='mistake' 重建这一道题的互动卡片（replay，不推进正式测验）
    sendMessage(`${ui("重练这道错题：")}${m.question}`, {
      mode: 'mistake', kpId: m.kpId, question: m.question,
      problemTitle: m.kpTitle || ui("错题重练"),
    });
    return;
  }
  if (e.target.closest('.mk-del')) {
    const m = _mistakeCache.find((x) => x.id === id);
    if (!m) return;
    // 内嵌浏览器会拦截原生 confirm，统一走页面内确认框
    const ans = await showConfirm(ui("删除这道题的全部错题记录？\n") + m.question, { title: ui("删除错题"), okText: ui("删除") });
    if (!ans.ok) return;
    try {
      await api('/api/mistakes/delete', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: SESSION_ID, ids: m.ids || [id] }),
      });
      await openMistakePanel(); // 重渲染列表
      refreshMistakeBadge(SESSION_ID);
    } catch (err) {
      await showConfirm(ui("删除失败：") + err.message, { title: ui("删除失败"), okText: ui("知道了") });
    }
  }
}

$('mistakeEntry').addEventListener('click', () => { openMistakePanel(); });
$('mistakeCloseBtn').addEventListener('click', closeMistakePanel);
$('mistakeOverlay').addEventListener('click', (e) => { if (e.target === $('mistakeOverlay')) closeMistakePanel(); });
$('mistakeList').addEventListener('click', onMistakeListClick);
$('mistakeClearBtn').addEventListener('click', async () => {
  if (!_mistakeCache.length) return;
  const ans = await showConfirm(`${ui("清空错题本（当前 ")}${_mistakeCache.length}${ui(" 条）？此操作不可恢复。\n（只删错题记录，不影响已通过的检测与掌握状态）")}`, { title: ui("清空错题本"), okText: ui("清空") });
  if (!ans.ok) return;
  try {
    await api('/api/mistakes/delete', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: SESSION_ID, ids: _mistakeCache.flatMap((m) => m.ids || [m.id]) }),
    });
    await openMistakePanel();
    refreshMistakeBadge(SESSION_ID);
  } catch (err) {
    await showConfirm(ui("清空失败：") + err.message, { title: ui("清空失败"), okText: ui("知道了") });
  }
});

/* 运行诊断只发送给独立调试页，不在学习页面渲染。 */
const diagnostics = typeof BroadcastChannel === 'function' ? new BroadcastChannel('eduowl-debug') : null;
function reportDiagnostic(sessionId, status, tool = null) {
  diagnostics?.postMessage({ sessionId, status, tool, at: new Date().toISOString() });
}

function phaseClass(phase) { return 'phase-' + phase; }
function phaseLabel(phase) {
  return { not_started: window.t('notStarted'), preview: window.t('phasePreview'), learning: window.t('phaseLearning'), reviewing: window.t('phaseReviewing'), mastered: window.t('phaseMastered') }[phase] || phase;
}
window.addEventListener('storage', event => {
  if (authInfo.guestMode && event.key === 'edupilot_guest_state_v1' && courseData && learning) {
    Object.assign(learning.kps, window.EduGuest.getState().courseLearning?.[courseData.id]?.kps);
    renderSidebar();
    refreshMistakeBadge();
  }
});

function renderSidebar() {
  if (!courseData) return;
  $('courseTitle').textContent = window.tc(courseData.title);
  // 同步课程选择器显示当前课程
  const sel = $('courseSelect');
  if (sel && sel.value !== (courseData.id || '')) sel.value = courseData.id || '';

  const list = $('chapterList');
  list.innerHTML = '';

  // 进度环：内置课与动态课都展示（动态课 = 节级学习状态：检索讲解只记录学习覆盖）
  $('overallBox').classList.remove('hidden');
  $('sideFoot').innerHTML = isDynamicCourse
    ? '<p>' + window.t('sideFootDynamic') + '</p>'
    : '<p>' + window.t('sideFootBuiltin') + '</p>';

  (courseData.chapters || []).forEach((ch, i) => {
    const sec = document.createElement('div');
    sec.className = 'chapter';
    const kps = ch.knowledgePoints || [];
    const titleEl = document.createElement('div');
    titleEl.className = 'chapter-title';
    // 章节级聚合提示：本章有几个知识点到了复习时间
    const chapterDue = kps.filter((kp) => {
      const rec = learning && learning.kps && learning.kps[kp.id];
      return rec && EduProgress.reviewStatus(rec) === 'due';
    }).length;
    titleEl.innerHTML = `${escapeHtml(window.tc(ch.title || `${ui("章节 ")}${i + 1}`))}${chapterDue ? `${ui("<span class=\"chapter-due\">🔁 待复习 ")}${chapterDue}</span>` : ''}`;
    sec.appendChild(titleEl);

    if (kps.length) {
      kps.forEach((kp) => {
        const rec = (learning && learning.kps && learning.kps[kp.id]) || { phase: 'not_started' };
        // 下一步动作由"所处阶段 + 还缺哪一步检测"共同决定；跳步时自然转成"先补这一步"
        let actionLabel;
        let actionMsg;
        const due = EduProgress.reviewStatus(rec) === 'due';
        if (isDynamicCourse && !courseData.learningReady) {
          const label = `${window.tc(ch.title)} · ${window.tc(kp.title)}`;
          actionLabel = rec.phase === 'mastered' ? window.t('actionRevisit') : rec.phase === 'learning' ? window.t('actionDiveDeeper') : window.t('actionExplore');
          actionMsg = `${ui("讲讲「")}${label}${ui("」的内容")}`;
        } else {
          const a = kpAction(rec, kp.title);
          actionLabel = a.label;
          actionMsg = a.msg;
        }
        if (authInfo.guestMode) actionLabel = eduLanguage() === 'en' ? 'Practice' : '练习';
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'kp-item';
        item.dataset.kpId = kp.id;
        item.dataset.title = kp.title;
        item.title = actionLabel;
        item.innerHTML = `
          <span class="kp-phase ${phaseClass(rec.phase)}">${phaseLabel(rec.phase)}</span>
          <span class="kp-name">${escapeHtml(kp.title)}${due ? ui("<span class=\"kp-due\">该复习了</span>") : ''}</span>
          <span class="kp-action">${actionLabel}</span>`;
        item.addEventListener('click', () => {
          if (window.EduNavigation?.selectTopic(kp.id)) return;
          if (authInfo.guestMode) window.EduNavigation.navigate('/choice.html?kp=' + encodeURIComponent(kp.id));
          else sendMessage(actionMsg);
        });
        sec.appendChild(item);
      });
    } else if (isDynamicCourse) {
      // 兜底：旧素材章无小节 → 整章一个提问入口（不参与节级进度）
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'kp-item';
      item.dataset.kpId = `ch${i}`;
      item.innerHTML = '<span class="kp-name">' + window.t('askChapter') + '</span><span class="kp-action">' + window.t('actionExplore') + '</span>';
      item.addEventListener('click', () => sendMessage(`${ui("讲讲「")}${ch.title || ui('章节 ') + (i + 1)}${ui('」的内容')}`));
      sec.appendChild(item);
    }
    list.appendChild(sec);
  });
  if (!courseData.chapters || !courseData.chapters.length) {
    list.innerHTML = '<p style="color:var(--text-2);font-size:13px;padding:8px;">' + window.t('noChapters') + '</p>';
  }
  renderOverall();
  updatePracticeLinks();
  if (learning && learning.currentKpId) highlightKp(learning.currentKpId);
  updateBusyUI();
}

/** 素材课的测验在对话区进行；编程工作区仅服务内置 Python 课程。 */
function updatePracticeLinks() {
  const homeMode = document.body.dataset.activeView === 'home';
  const apply = (id, page, origTitle) => {
    const a = $(id);
    if (!a) return;
    if (!courseData) return;
    a.onclick = null;
    if (isDynamicCourse && !homeMode && id === 'choiceLink' && courseData.learningReady) {
      a.classList.remove('disabled-entry');
      a.removeAttribute('aria-disabled');
      a.setAttribute('href', '/?course=' + encodeURIComponent(courseData.id));
      a.setAttribute('title', ui('在对话中进行三阶段测验'));
      a.onclick = event => { event.preventDefault(); sendMessage(ui('做题')); };
    } else if (isDynamicCourse && !homeMode && id !== 'knowledgeGraphLink') {
      a.classList.add('disabled-entry');
      a.setAttribute('aria-disabled', 'true');
      a.removeAttribute('href');
      a.setAttribute('title', window.t('noPracticeForDynamic'));
    } else {
      a.classList.remove('disabled-entry');
      a.removeAttribute('aria-disabled');
      a.setAttribute('href', page + '?course=' + encodeURIComponent((id === 'codingLink' || id === 'learningLabLink' || (isDynamicCourse && homeMode && id === 'choiceLink')) ? 'python-intro' : courseData.id)
        + (id === 'knowledgeGraphLink' ? '&sessionId=' + encodeURIComponent(SESSION_ID) : ''));
      a.setAttribute('title', origTitle);
    }
  };
  apply('codingLink', '/coding.html', window.t('codingTitle'));
  apply('learningLabLink', '/learning-lab.html', ui('诊断练习：找到卡点，用一道新题确认理解'));
  apply('knowledgeGraphLink', '/knowledge-graph.html', eduLanguage() === 'en' ? 'Personal knowledge graph' : '个人知识图谱');
  apply('choiceLink', '/choice.html', window.t('quizTitle'));
}
/* ============ 学习旅程：预习/学习/复习 是"教师角色"，不是可量化的刻度 ============ */
/** 阶段 → 老师此刻在做什么（与后端 state.js STAGE_TEACHING 一致） */
const STAGE_TEACHING = {
  preview: { emoji: '🔎', label: 'stagePreviewLabel', teacher: 'stagePreviewTeacher' },
  learning: { emoji: '📖', label: 'stageLearningLabel', teacher: 'stageLearningTeacher' },
  reviewing: { emoji: '🔁', label: 'stageReviewingLabel', teacher: 'stageReviewingTeacher' },
  mastered: { emoji: '🎉', label: 'stageMasteredLabel', teacher: 'stageMasteredTeacher' },
  not_started: { emoji: '🗺️', label: 'stageNotStartedLabel', teacher: 'stageNotStartedTeacher' },
};
/** 知识点行右侧的"下一步动作"：由「所处阶段 + 还缺哪一步检测」共同决定
 *  严格梯级下，跳步的请求会被老师转成"先补这一步"，所以按钮文案也如实反映 */
function kpAction(rec, title) {
  const phase = (rec && rec.phase) || 'not_started';
  if (phase === 'not_started') return { label: window.t('actionStartPreview'), msg: `${window.t('actionPreviewMsg')} ${title}` };
  if (phase === 'mastered') return { label: window.t('actionReviewAgain'), msg: `${window.t('actionReviewMsg')} ${title}` };
  if (phase === 'preview') return { label: ui('学习讲解'), msg: `${ui('学习 ')}${title}` };
  const gate = EduProgress.nextGate(rec);
  if (gate && gate.need === 'learn') return { label: window.t('actionClassQuiz'), msg: `${window.t('actionQuizMsg')} ${title}` };
  if (gate && gate.need === 'review') return { label: window.t('actionReviewQuiz'), msg: `${window.t('actionReviewTestMsg')} ${title}` };
  return { label: window.t('actionContinueReview'), msg: `${window.t('actionReviewMsg')} ${title}` };
}

/** 本地汇总旅程状态（结构与后端 overallProgress 一致，供首次渲染用） */
function localProgress() {
  return EduProgress.overallProgress(learning, courseData || { chapters: [] });
}

function renderOverall() {
  if (!learning) return;
  renderOverallStats(localProgress());
}

/** 渲染"学习旅程"：高亮学生此刻所处的阶段，并用老师口吻说明这一步要做什么（无数值进度） */
function renderOverallStats(p) {
  if (!p) return;
  const total = p.total || 0;
  const cur = p.current || null;
  const phase = (cur && cur.phase) || p.activePhase || 'not_started';
  const t = STAGE_TEACHING[phase] || STAGE_TEACHING.not_started;
  const steps = document.querySelectorAll('#journeySteps .jstep');
  steps.forEach((el) => {
    el.classList.remove('active', 'done');
    if (!cur && p.activePhase === 'mastered') el.classList.add('done');
    else if (el.dataset.phase === phase) el.classList.add('active');
  });
  if (!total) {
    $('overallText').textContent = window.t('overallStart');
    $('overallSub').textContent = window.t('overallStartSub');
  } else if (p.mastered === total && (!cur || cur.phase === 'mastered')) {
    $('overallText').textContent = window.t('overallAllDone');
    $('overallSub').textContent = window.t('overallAllDoneSub');
  } else if (!cur) {
    // 有知识点但拿不到"当前点"（会话学习记录与课程大纲尚未对齐）：
    // 不能直接访问 cur.phase（曾因此抛错导致侧栏整块渲染中断），给中性文案兜底
    $('overallText').textContent = window.t('overallUpdated');
    $('overallSub').textContent = window.t('overallUpdatedSub');
  } else if (cur.phase === 'not_started') {
    $('overallText').textContent = window.t('overallNotStarted') + cur.title;
    $('overallSub').textContent = window.t(STAGE_TEACHING.not_started.teacher);
  } else {
    $('overallText').textContent = window.t(t.label) + ': ' + cur.title;
    $('overallSub').textContent = window.t(t.teacher);
  }
  $('overallCounts').textContent = `${window.t('overallStudied')} ${p.studied || 0}/${total} · ${window.t('overallMastered')} ${p.mastered || 0}/${total}`;
  refreshDueBar();
  refreshQuizResumeBar();
}

/* ============ 艾宾浩斯：到期复习徽标 ============ */
/** 计算当前课程到期待复习的 kp：按 review.dueAt 到期判定，与教学阶段独立 */
function dueKps() {
  return EduProgress.dueForReview(learning).map(d => ({ id: d.kpId, title: kpTitleOf(d.kpId), dueAt: d.dueAt }));
}

/** kp id → 标题（从大纲 courseData 中查；查不到用 id） */
function kpTitleOf(id) {
  for (const ch of (courseData && courseData.chapters) || []) {
    for (const kp of ch.knowledgePoints || []) {
      if (kp.id === id) return kp.title;
    }
  }
  return id;
}

/** 刷新侧栏待复习条（到期项 >0 显示；否则隐藏） */
function refreshDueBar() {
  const bar = $('dueBar');
  if (!bar) return;
  const due = dueKps();
  if (!due.length) {
    bar.classList.add('hidden');
    return;
  }
  $('dueText').textContent = `${ui("到复习时间：")}${due.map((d) => d.title).slice(0, 2).join(ui("、"))}${due.length > 2 ? `${ui(" 等 ")}${due.length}${ui(" 项")}` : ''}`;
  bar.classList.remove('hidden');
  bar.title = due.map((d) => d.title).join(ui("，"));
}

/** 复习到期第一项（内置课 → "复习 XX"；动态课 → 再次提问该节） */
function startDueReview() {
  const due = dueKps();
  if (!due.length) return;
  const target = due[0];
  sendMessage(isDynamicCourse && !courseData.learningReady ? `${ui("再讲讲「")}${window.tc(target.title)}${ui("」的内容吧")}` : `${ui("复习 ")}${window.tc(target.title)}`);
}

/** 未完成测验提示（测验按知识点独立保存，切走再回来能接着答） */
function refreshQuizResumeBar() {
  const bar = $('quizResumeBar');
  if (!bar) return;
  const pending = EduProgress.pendingQuizzes(learning);
  window._pendingQuizzes = pending;
  if (!pending.length) {
    bar.classList.add('hidden');
    return;
  }
  const first = pending[0];
  const modeCn = { preview: ui("预习自测"), learn: ui("随堂练习"), review: ui("复习测验") }[first.mode] || ui("测验");
  $('quizResumeText').textContent = `${ui("未完成：")}${first.title || kpTitleOf(first.kpId)}${ui("（")}${modeCn} ${first.answered}/${first.total}${ui("）")}${pending.length > 1 ? `${ui(" 等 ")}${pending.length}${ui(" 项")}` : ''}`;
  bar.title = pending.map((q) => `${q.title || q.kpId}${ui("：")}${q.answered}/${q.total}`).join(ui("，"));
  bar.classList.remove('hidden');
}

/** 继续未完成的测验（把该知识点重新设为当前，交给老师展示下一题） */
function resumeQuiz() {
  const pending = window._pendingQuizzes || [];
  if (!pending.length) return;
  const q = pending[0];
  const title = q.title || kpTitleOf(q.kpId);
  sendMessage(q.mode === 'review' ? `${ui("复习测试 ")}${title}` : `${ui("做题 ")}${title}`);
}

/** 到期主动提醒（仅新进入会话无历史时出现，避免打扰翻历史） */
function maybeRemindDue() {
  const due = dueKps();
  if (!due.length || !myProfile || !myProfile.nickname) return;
  addMessage('bot',
    `🔁 ${myProfile.nickname}${ui("，你有 **")}${due.length}${ui(" 个知识点**到了复习时间（")}${due.slice(0, 3).map((d) => d.title).join(ui("、"))}${due.length > 3 ? '…' : ''}${ui("）。\n\n")}` +
    `${ui("点左侧「开始复习」或直接说「**复习 XX**」，我会带你回顾并重新安排复习节奏～")}`);
}
function highlightKp(kpId) {
  document.querySelectorAll('.kp-item').forEach((el) => {
    el.classList.toggle('active', el.dataset.kpId === kpId);
  });
  if (kpId && learning && learning.kps[kpId]) {
    const kp = findKp(kpId);
    if ($('messages').querySelector('.conversation-welcome')) renderConversationWelcome();
    $('nowLabel').textContent = `${ui("正在学习：")}${window.tc(kp.title)}${ui("（")}${phaseLabel(learning.kps[kpId].phase)}${ui("）")}`;
  }
}
function findKp(kpId) {
  for (const ch of courseData.chapters) {
    const kp = ch.knowledgePoints.find((k) => k.id === kpId);
    if (kp) return kp;
  }
  return null;
}

/* ---------- 发送消息（SSE 流式） ---------- */
let sending = false;
let modelReady = false;

function updateBusyUI() {
  const busy = sending || switchingLock || courseMutationBusy;
  $('sendBtn').disabled = busy || !courseData || !modelReady;
  $('sendLabel').textContent = sending ? ui("回复中…") : ui(modelReady ? '发送' : '请先配置模型');
  $('sendBtn').title = $('sendLabel').textContent;
  $('sendBtn').setAttribute('aria-label', $('sendLabel').textContent);
  $('courseSelect').disabled = busy;
  $('resetBtn').disabled = busy || !courseData;
  document.querySelectorAll('#conversationList button').forEach(button => { button.disabled = busy || !courseData; });
  $('newConversationBtn').disabled = busy || !courseData;
  $('renameCourseBtn').disabled = busy || !isDynamicCourse;
  $('deleteCourseBtn').disabled = busy || !isDynamicCourse;
  if ($('manageCoursesBtn')) $('manageCoursesBtn').disabled = busy;
  $('messages').setAttribute('aria-busy', String(sending));
  document.querySelectorAll('.kp-item, #quickActions .chip, .card-explain').forEach((b) => { b.disabled = busy || !courseData; });
}

function resizeInput() {
  const input = $('input');
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight, 144) + 'px';
}

const sidebarMedia = window.matchMedia('(max-width: 860px)');
let sidebarMode = sidebarMedia.matches ? 'mobile' : 'desktop';
function sidebarPreferenceKey() {
  return sidebarMedia.matches ? 'eduowl_sidebar_mobile' : 'eduowl_sidebar_desktop';
}
function setSidebar(open, persist = true, moveFocus = false) {
  const toggle = $('sidebarToggle');
  const sidebar = $('courseSidebar');
  const isMobile = sidebarMedia.matches;
  const wasDrawerOpen = isMobile && document.body.classList.contains('sidebar-open');
  if (!open && isMobile && (sidebar.contains(document.activeElement) || wasDrawerOpen)) $('mobileMenuBtn')?.focus();
  document.body.classList.toggle('sidebar-open', open);
  document.body.classList.toggle('sidebar-collapsed', !open);
  document.body.dataset.sidebarState = open ? 'open' : 'closed';
  document.body.dataset.sidebarMode = isMobile ? 'mobile' : 'desktop';
  if (toggle) {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', ui(open ? '收起侧边栏' : '展开侧边栏'));
    toggle.title = toggle.getAttribute('aria-label');
    toggle.setAttribute('data-ui-aria-label', open ? '收起侧边栏' : '展开侧边栏');
    toggle.setAttribute('data-ui-title', open ? '收起侧边栏' : '展开侧边栏');
  }
  sidebar.setAttribute('aria-hidden', String(isMobile && !open));
  sidebar.inert = isMobile && !open;
  const drawerOpen = open && isMobile;
  $('sidebarBackdrop').hidden = !drawerOpen;
  document.querySelector('.chat-panel').inert = drawerOpen;
  $('featureHost').inert = drawerOpen;
  if (persist) localStorage.setItem(sidebarPreferenceKey(), open ? 'open' : 'closed');
  if (moveFocus && drawerOpen) {
    const first = sidebar.querySelector('button:not(:disabled), select, a[href], input:not(:disabled), textarea:not(:disabled)');
    if (first) requestAnimationFrame(() => first.focus());
  }
}
function restoreSidebar() {
  if (window.EduOnboarding.isActive()) return;
  const saved = localStorage.getItem(sidebarPreferenceKey());
  if (saved) { setSidebar(saved === 'open', false); return; }
  if (sidebarMedia.matches) { setSidebar(false, false); return; }
  setSidebar(true, false);
}
function closeSidebar() {
  if (sidebarMedia.matches) setSidebar(false);
}
/** 解析 SSE 事件块：event: xxx / data: {json} */
function parseSSEBlock(block) {
  let type = 'message';
  let dataStr = '';
  for (const line of block.split('\n')) {
    if (line.startsWith('event:')) type = line.slice(6).trim();
    else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
  }
  let data = {};
  try { data = dataStr ? JSON.parse(dataStr) : {}; } catch (_) {}
  return { type, data };
}

function workToolDetail(call) {
  const out = call?.output || {};
  const inp = call?.input || {};
  const val = out.title || out.kpTitle || inp.query || inp.topic || '';
  return typeof val === 'string' ? val.trim().slice(0, 32) : '';
}

function createWorkSteps(bubble, turn = null) {
  const content = document.createElement('div');
  content.className = 'reply-content';
  const details = document.createElement('details');
  details.className = 'work-steps';
  const summary = document.createElement('summary');
  summary.className = 'work-steps-trigger';
  const stateIcon = document.createElement('span');
  stateIcon.className = 'work-state-icon is-running';
  stateIcon.setAttribute('aria-hidden', 'true');
  const titleEl = document.createElement('span');
  titleEl.className = 'work-steps-title';
  const timerEl = document.createElement('span');
  timerEl.className = 'work-timer';
  const chevron = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  chevron.setAttribute('viewBox', '0 0 16 16');
  chevron.setAttribute('aria-hidden', 'true');
  chevron.setAttribute('class', 'work-chevron');
  chevron.innerHTML = '<path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>';
  summary.append(stateIcon, titleEl, timerEl, chevron);

  const body = document.createElement('div');
  body.className = 'work-steps-body';
  const list = document.createElement('ul');
  list.className = 'work-timeline';
  const reasoningBox = document.createElement('div');
  reasoningBox.className = 'work-reasoning hidden';
  body.append(list, reasoningBox);
  details.append(summary, body);
  bubble.before(content);
  content.append(details, bubble);

  const rows = new Map();
  let active = null;
  let reasoningText = '';
  let userToggled = false;
  let thinkingStartedAt = null;
  let thinkingDurationMs = 0;
  const startedAt = Date.now();
  let timerId = null;

  summary.addEventListener('click', () => { userToggled = true; });

  function formatSec(ms) {
    const s = Math.max(0.1, ms / 1000);
    return s < 10 ? `${s.toFixed(1)}s` : `${Math.round(s)}s`;
  }

  function startTimer() {
    if (turn || timerId) return;
    timerId = setInterval(() => {
      const ref = thinkingStartedAt || startedAt;
      timerEl.textContent = formatSec(Date.now() - ref);
    }, 100);
  }

  function stopTimer() {
    if (timerId) { clearInterval(timerId); timerId = null; }
  }

  function update({ id, label, status = 'running', detail = '' }) {
    if (!id || !label) return;
    // Merge low-level transport/preparation boilerplate into one clean phase row
    const mergedId = ['request', 'received', 'context', 'resources'].includes(id) ? 'prepare' : id;
    if (active && active !== rows.get(mergedId)) active.dataset.status = 'done';
    let row = rows.get(mergedId);
    if (!row) {
      row = document.createElement('li');
      row.className = 'work-step-row';
      const dot = document.createElement('span');
      dot.className = 'work-step-dot';
      dot.setAttribute('aria-hidden', 'true');
      const text = document.createElement('span');
      text.className = 'work-step-label';
      const meta = document.createElement('span');
      meta.className = 'work-step-detail';
      row.append(dot, text, meta);
      rows.set(mergedId, row);
      list.appendChild(row);
    }
    const labelKey = Object.keys(window.EduEnglish).find(key => key === label || window.EduEnglish[key] === label) || label;
    const labelSpan = row.querySelector('.work-step-label');
    const detailSpan = row.querySelector('.work-step-detail');
    labelSpan.dataset.ui = labelKey;
    labelSpan.textContent = ui(labelKey);
    detailSpan.textContent = detail || '';
    detailSpan.hidden = !detail;
    row.dataset.status = status;
    active = status === 'running' ? row : null;
    if (!reasoningText || mergedId === 'answer' || mergedId === 'saved' || mergedId === 'evidence') {
      titleEl.dataset.ui = labelKey;
      titleEl.textContent = ui(labelKey);
    }
  }

  function appendReasoning(chunk) {
    if (!chunk) return;
    if (!thinkingStartedAt) {
      thinkingStartedAt = Date.now();
      update({ id: 'thinking', label: ui('深度思考中'), status: 'running' });
      titleEl.dataset.ui = '正在思考';
      titleEl.textContent = ui('正在思考');
      if (!userToggled) details.open = true;
    }
    reasoningText += chunk;
    reasoningBox.classList.remove('hidden');
    reasoningBox.textContent = reasoningText;
    if (reasoningBox.scrollHeight - reasoningBox.scrollTop - reasoningBox.clientHeight < 60) {
      reasoningBox.scrollTop = reasoningBox.scrollHeight;
    }
  }

  function onAnswerStart() {
    if (thinkingStartedAt && !thinkingDurationMs) {
      thinkingDurationMs = Date.now() - thinkingStartedAt;
      const thinkRow = rows.get('thinking');
      if (thinkRow) {
        thinkRow.dataset.status = 'done';
        const lbl = thinkRow.querySelector('.work-step-label');
        if (lbl) lbl.textContent = ui('深度思考');
        const d = thinkRow.querySelector('.work-step-detail');
        if (d) { d.textContent = formatSec(thinkingDurationMs); d.hidden = false; }
      }
      if (!userToggled) details.open = false;
    }
    update({ id: 'answer', label: ui('正在生成回答'), status: 'running' });
  }

  function finish(failed = false) {
    stopTimer();
    if (active) active.dataset.status = failed ? 'error' : 'done';
    active = null;
    if (thinkingStartedAt && !thinkingDurationMs) thinkingDurationMs = Date.now() - thinkingStartedAt;
    stateIcon.className = 'work-state-icon ' + (failed ? 'is-error' : 'is-done');
    details.classList.toggle('is-finished', !failed);
    details.classList.toggle('is-failed', failed);
    const stepCount = rows.size;
    if (failed) {
      titleEl.dataset.ui = '回复未完成';
      titleEl.textContent = ui('回复未完成');
      timerEl.textContent = '';
    } else if (thinkingDurationMs > 0) {
      const sec = formatSec(thinkingDurationMs);
      titleEl.textContent = eduLanguage() === 'en' ? `Thought for ${sec}` : `已思考 ${sec}`;
      timerEl.textContent = stepCount > 1 ? (eduLanguage() === 'en' ? `· ${stepCount} steps` : `· ${stepCount} 步`) : '';
      if (!userToggled) details.open = false;
    } else if (turn) {
      titleEl.textContent = eduLanguage() === 'en' ? `Completed · ${stepCount} steps` : `已完成 · ${stepCount} 个步骤`;
      timerEl.textContent = '';
    } else {
      const totalSec = formatSec(Date.now() - startedAt);
      titleEl.textContent = eduLanguage() === 'en' ? `Completed` : `思考与执行过程`;
      timerEl.textContent = `${totalSec}`;
      if (!userToggled) details.open = false;
    }
  }

  if (turn) {
    const interrupted = turn.status === 'cancelled' || turn.status === 'failed';
    (turn.toolCalls || []).forEach((call, index) => update({
      id: 'tool-' + index,
      label: workToolLabel(call.name),
      detail: workToolDetail(call),
      status: call.output?.error ? 'error' : 'done',
    }));
    update({ id: 'answer', label: ui(interrupted ? '回复已中断' : '已生成回答'), status: interrupted ? 'error' : 'done' });
    finish(interrupted);
  } else {
    startTimer();
    update({ id: 'request', label: ui('正在发送消息') });
  }
  return { update, appendReasoning, onAnswerStart, finish };
}

function renderReplySources(bubble, sources) {
  const existing = bubble.parentNode.querySelector('.reply-sources');
  if (existing) existing.remove();
  const safeSources = [];
  const seen = new Set();
  for (const source of Array.isArray(sources) ? sources : []) {
    if (!source) continue;
    if (!source.url && source.kind === 'textbook' && typeof source.title === 'string' && source.title.trim()) {
      const key = `textbook:${source.title}`;
      if (!seen.has(key)) { seen.add(key); safeSources.push(source); }
      continue;
    }
    if (typeof source.url !== 'string') continue;
    let url;
    try { url = new URL(source.url); } catch (_) { continue; }
    if (!['http:', 'https:'].includes(url.protocol) || seen.has(url.href)) continue;
    seen.add(url.href);
    safeSources.push({ ...source, url: url.href });
  }
  if (!safeSources.length) return;
  const details = document.createElement('details');
  details.className = 'reply-sources';
  const summary = document.createElement('summary');
  summary.className = 'source-pill';
  const label = document.createElement('span');
  label.dataset.ui = '来源';
  label.textContent = ui('来源');
  summary.append(label, ` ${safeSources.length}`);
  const list = document.createElement('ol');
  list.className = 'source-list';
  for (const source of safeSources) {
    const row = document.createElement('li');
    const link = document.createElement(source.url ? 'a' : 'span');
    link.className = 'source-title';
    if (source.url) {
      link.href = source.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    link.textContent = typeof source.title === 'string' && source.title.trim() ? source.title : new URL(source.url).hostname;
    row.appendChild(link);
    const meta = document.createElement('span');
    meta.className = 'source-meta';
    meta.textContent = source.url ? new URL(source.url).hostname : ui('课程教材');
    if (!source.url) meta.dataset.ui = '课程教材';
    row.appendChild(meta);
    if (typeof source.snippet === 'string' && source.snippet.trim()) {
      const snippet = document.createElement('p');
      snippet.className = 'source-snippet';
      snippet.textContent = source.snippet;
      row.appendChild(snippet);
    }
    list.appendChild(row);
  }
  details.append(summary, list);
  if (!bubble.parentNode.classList.contains('reply-content')) {
    const content = document.createElement('div');
    content.className = 'reply-content';
    bubble.before(content);
    content.appendChild(bubble);
  }
  bubble.parentNode.appendChild(details);
}

function workToolLabel(name) {
  const labels = {
    search_knowledge_base: '检索教材', get_knowledge_point: '读取课程讲义',
    get_course_overview: '查看课程大纲', get_learning_progress: '查看学习进度',
    recommend_next: '安排下一步学习', generate_quiz: '准备练习',
    check_answer: '检查作答', update_progress: '更新学习进度',
    conversation_search: '查找历史学习记录',
    present_practice: '呈现互动练习',
    native_web_search: '检索外部资料',
  };
  return ui(labels[name] || (/^mcp__/.test(name || '') ? '检索外部资料' : '处理学习资料'));
}

/** 短暂提示（用 #sendStatus 显示，几秒后恢复默认文案） */
let _flashTimer = null;
function flashStatus(msg, ms = 2600) {
  const el = $('sendStatus');
  if (!el) return;
  el.textContent = msg;
  clearTimeout(_flashTimer);
  _flashTimer = setTimeout(() => {
    if (el.textContent === msg) el.textContent = ui("随时提问，按你的节奏学习");
  }, ms);
}

function addReplyReport(bubble) {
  const report = document.createElement('button');
  report.type = 'button';
  report.className = 'reply-report';
  report.textContent = eduLanguage() === 'en' ? 'Report a problem' : '错误反馈';
  report.onclick = window.orikiteReport;
  bubble.append(report);
}

async function sendMessage(text, context, edit) {
  text = (text || $('input').value).trim();
  if (sending || switchingLock || courseMutationBusy || !courseData) return;
  if (authInfo.guestMode) {
    if (!text) { flashStatus(ui("请先输入内容，或点击下方「登录 / 注册」开启 AI 辅导与云同步")); return; }
    if (window.EduNavigation) await window.EduNavigation.navigate('/');
    $('input').value = '';
    resizeInput();
    addMessage('user', text);
    addMessage('bot', ui('当前处于免登录体验模式：你可以免费浏览课程大纲、做选择题、体验编程题与知识图谱；如需使用 AI 导师对话及跨设备云同步，请先前往 [登录 / 注册](/login.html)。'));
    return;
  }
  if (!modelReady || EduStart.needsKey()) {
    if (authInfo.personalModel && text && !$('input').value) { $('input').value = text; resizeInput(); }
    openLlmCard();
    return;
  }
  // 空消息：给明确反馈，而不是"点了没反应"（原实现直接 return）
  if (!text && !pendingFiles.length) { flashStatus(ui("请先输入内容或添加附件，再点发送")); return; }
  if (window.EduNavigation) await window.EduNavigation.navigate('/');
  if (!edit && pendingFiles.length && authInfo.cloudStoragePolicy.allowAttachments === false) {
    flashStatus(ui('请在桌面本地模式使用附件'));
    return;
  }
  const skill = context ? undefined : edit ? edit.skill : currentSkill(webOn || pendingFiles.length ? '' : text);
  const filesToUpload = edit ? [] : pendingFiles.slice();
  if (!edit) {
    $('input').value = '';
    resizeInput();
  }
  sending = true;
  updateBusyUI();
  closeSidebar();
  $('sendStatus').textContent = ui("学伴正在回复，你可以先写下一条消息");
  const requestSessionId = SESSION_ID;
  const requestId = crypto.randomUUID();
  let uploaded = [];
  let typingBubble;
  let msgWrap;
  let workSteps;
  let toolIndex = 0;
  let streamStarted = false;
  let fullReply = '';
  let reader;
  const controller = new AbortController();
  const timeoutTimer = setTimeout(() => controller.abort(), 180000);
  reportDiagnostic(requestSessionId, ui("正在处理消息"));

  try {
    if (filesToUpload.length) {
      flashStatus(ui('正在上传附件…'), 120000);
      for (const file of filesToUpload) uploaded.push(await uploadChatAttachment(file, requestSessionId));
      pendingFiles = [];
      renderPendingFiles();
    }
    const userBubble = addMessage('user', text, { attachments: uploaded });
    const userWrap = userBubble.closest('.msg');
    if (skill?.auto) {
      const label = document.createElement('small');
      label.className = 'skill-used';
      label.textContent = (eduLanguage() === 'en' ? 'Auto · ' : '自动 · ') + skill.name;
      userBubble.prepend(label);
    }
    typingBubble = addMessage('bot', '', { typing: true });
    msgWrap = typingBubble.closest('.msg');
    workSteps = createWorkSteps(typingBubble);
    const res = await eduFetch('/api/chat/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: requestSessionId, requestId, message: text, attachments: uploaded.map((item) => ({ id: item.id })), context, skill, webMode: !skill && webOn ? 'on' : 'off', thinking: thinkingChoice() }),
      signal: controller.signal,
    });
    if (!res.ok || !res.body) {
      let errData = {};
      try { errData = await res.json(); } catch (_) {}
      const httpErr = new Error(errData.error || ('HTTP ' + res.status));
      httpErr.status = res.status;
      httpErr.code = errData.code || '';
      throw httpErr;
    }

    // 流式读取 SSE
    reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalData = null;
    let streamError = null;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, '\n');
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop(); // 最后一段可能不完整，留到下一轮
      for (const block of blocks) {
        const ev = parseSSEBlock(block);
        if (ev.type === 'step') {
          workSteps.update(ev.data);
        } else if (ev.type === 'reasoning') {
          workSteps.appendReasoning(ev.data.text || '');
        } else if (ev.type === 'tool') {
          const out = ev.data.output || {};
          workSteps.update({ id: 'tool-' + (++toolIndex), label: workToolLabel(ev.data.name), detail: workToolDetail(ev.data), status: out.error ? 'error' : 'done' });
          reportDiagnostic(requestSessionId, ui("工具调用：") + ev.data.name, ev.data);
        } else if (ev.type === 'delta') {
          if (!streamStarted) {
            streamStarted = true;
            workSteps.onAnswerStart();
            reportDiagnostic(requestSessionId, ui("正在生成回答"));
          }
          fullReply += ev.data.text || '';
          const box = $('messages');
          const follow = box.scrollHeight - box.scrollTop - box.clientHeight < 100;
          msgWrap.classList.remove('typing');
          typingBubble.innerHTML = renderMarkdown(fullReply);
          if (follow) box.scrollTop = box.scrollHeight;
        } else if (ev.type === 'card') {
          // 方案A：学习讲解完成后的练习卡片（选择题 + 编程挑战，不离开对话）
          addPracticeCard(ev.data);
        } else if (ev.type === 'done') {
          finalData = ev.data;
        } else if (ev.type === 'error') {
          streamError = ev.data.message || ui("服务端内部错误");
        }
      }
    }

    // 服务端明确报错
    if (streamError) throw new Error(ui("服务端：") + streamError);
    // 兜底：流没发 done 但已结束
    if (!finalData) throw new Error(ui("连接已中断，回复未完整接收，请重试"));
    fullReply = finalData.reply || fullReply;
    if (authInfo.cloudStoragePolicy.historyLimit) {
      await api('/api/session/' + encodeURIComponent(requestSessionId) + '/history')
        .then(page => {
          if (requestSessionId === SESSION_ID) rememberChatWindow(page);
          return window.EduDeviceHistory(location.origin, requestSessionId, page);
        }).catch(() => {});
    }
    msgWrap.classList.remove('typing');
    typingBubble.innerHTML = renderMarkdown(fullReply || ui("（没有收到回复，请重试）"));
    workSteps.finish();
    renderReplySources(typingBubble, finalData.sources);
    addReplyReport(typingBubble);
    if (!skill && webOn && finalData.searchStatus && finalData.searchStatus !== 'ok') {
      const searchWarn = ui('联网检索本次未返回最新外部结果（可能受网络或检索配额影响），本轮主要基于模型与课程教材回答。');
      const note = document.createElement('div');
      note.className = 'reply-alert-note';
      note.textContent = searchWarn;
      typingBubble.appendChild(note);
      showGlobalAlert('warn', searchWarn, { autoHideMs: 6500 });
    }

    // 更新进度与当前知识点（内部 Agent 状态不再展示给用户，仅更新侧栏与调试）
    if (finalData) {
      if (userWrap && finalData.userTurn) {
        userWrap.dataset.turn = String(finalData.userTurn);
        const edit = userWrap.querySelector('.msg-edit-btn');
        if (edit) edit.disabled = edit.hidden = false;
      }
      if (finalData.progress) renderOverallStats(finalData.progress);
      if (finalData.currentKp) highlightKp(finalData.currentKp.kpId);
    }
    // 重拉当前课程学习状态，确保知识点行与本轮阶段推进一致。
    await refreshSidebarProgress(requestSessionId);
    loadConversations().catch(() => {});
    reportDiagnostic(requestSessionId, ui("回复完成"));
    $('sendStatus').textContent = ui("回复完成 · 可以继续提问");
  } catch (e) {
    workSteps?.finish(true);
    if (filesToUpload.length) {
      pendingFiles = filesToUpload;
      renderPendingFiles();
    }
    const failedBubble = typingBubble || addMessage('bot', '');
    const failedWrap = failedBubble && failedBubble.closest('.msg');
    if (failedWrap) failedWrap.classList.remove('typing');
    const msg = e.name === 'AbortError'
      ? ui("⏱️ 响应超时（180 秒），服务端可能卡住了，请稍后重试")
      : e.status === 401
      ? ui("🔐 登录会话已过期，请刷新并重新登录后发送")
      : e.status === 429
      ? ui("⏳ 发送过于频繁，请稍等片刻后再试")
      : (navigator.onLine === false ? ui("📡 网络已断开，请检查网络连接后重试") : ui("⚠️ 请求失败：") + e.message);
    if (e.status === 401) {
      showGlobalAlert('warn', ui('登录状态已过期，请重新登录后继续发送消息。'), {
        actionHref: `/login.html?next=${encodeURIComponent(location.pathname + location.search)}`,
        actionText: ui('重新登录'),
      });
    } else if (e.status === 429) {
      showGlobalAlert('warn', e.message || ui('发送频率触发限流保护，请稍等几秒再试。'), { autoHideMs: 5500 });
    } else if (navigator.onLine === false) {
      showGlobalAlert('error', ui('网络连接已断开，消息未能发出，恢复网络后可直接重试。'));
    }
    const errorBubble = failedBubble;
    errorBubble.innerHTML = renderMarkdown(fullReply);
    const error = document.createElement('p');
    error.textContent = msg;
    errorBubble.appendChild(error);
    addReplyReport(errorBubble);
    if (!$('input').value) { $('input').value = text; resizeInput(); }
    reportDiagnostic(requestSessionId, ui("请求失败：") + e.message);
    $('sendStatus').textContent = ui("发送未完成，消息已保留，可重试");
  } finally {
    clearTimeout(timeoutTimer);
    controller.abort();
    if (reader) reader.releaseLock();
    sending = false;
    updateBusyUI();
    if ([document.body, $('sendBtn')].includes(document.activeElement)) $('input').focus();
  }
}


/* ---------- 课程管理：列表 / 切换 / 改名 / 删除 / 上传 ---------- */

/** 具备讲义的课程共用学习入口；旧素材课保留问答入口。 */
function renderQuickChips() {
  const box = $('quickActions');
  if (!box) return;
  box.innerHTML = '';
  const firstTitle = courseData.chapters?.[0]?.knowledgePoints?.[0]?.title || '';
  const defs = isDynamicCourse && !courseData.learningReady
    ? [
        { msg: ui("这份素材讲了什么"), label: ui("素材概览") },
        { msg: ui("总结这份素材的重点"), label: ui("划重点") },
        { msg: ui("讲讲 ") + ((courseData.chapters[0] || {}).title || ui("第一章节")), label: ui("问章节") },
      ]
    : [
        { msg: window.t('actionPreviewMsg') + ' ' + firstTitle, label: ui("开始预习") },
        { msg: ui('学习 ') + firstTitle, label: ui("学习讲解") },
        { msg: ui("做题"), label: ui("随堂练习") },
        { msg: ui("复习"), label: ui("复习巩固") },
      ];
  defs.forEach(({ msg, label }) => {
    const b = document.createElement('button');
    b.className = 'chip';
    b.dataset.msg = msg;
    b.textContent = label;
    b.addEventListener('click', () => sendMessage(msg));
    box.appendChild(b);
  });
}

/** 加载课程列表（内置 + 用户上传）填充下拉 */
async function loadCourses(keepCourseId) {
  const requestLanguage = eduLanguage();
  const requestSessionId = SESSION_ID;
  let courses = [];
  try {
    if (authInfo.guestMode && window.EduGuest) {
      const cat = await window.EduGuest.getCatalog(requestLanguage);
      courses = cat.courses || [];
    } else {
      const data = await (await eduFetch('/api/courses?lang=' + requestLanguage)).json();
      courses = data.courses || [];
    }
  } catch (_) {}
  if (requestLanguage !== eduLanguage() || requestSessionId !== SESSION_ID) return courses;
  const sel = $('courseSelect');
  sel.innerHTML = '';
  courses.forEach((c) => {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = c.title;
    sel.appendChild(opt);
  });
  const want = keepCourseId || (courseData && courseData.id);
  if (want) sel.value = want;
  return courses;
}

/** 切换课程，恢复该课程上次选中的对话。 */
let switchingLock = false;
async function switchCourse(courseId) {
  if (courseId === (courseData && courseData.id)) return;
  if (switchingLock || sending) return;
  switchingLock = true;
  updateBusyUI();
  try {
    setCurrentCourse(courseId);
    SESSION_ID = sessionIdFor(courseId);
    setWebOn(localStorage.getItem(webModeKey()) === 'on', { persist: false }); // 每门课各自记住联网开关
    $('messages').innerHTML = '';        // 对话框独立：清掉上一门课的对话
    $('sendStatus').textContent = ui("随时提问，按你的节奏学习");
    $('input').value = '';
    resizeInput();
    await loadCourseIntoUI(courseId);
    if (window.EduNavigation) await window.EduNavigation.navigate('/?course=' + encodeURIComponent(courseId));
  } catch (e) {
    // 此时会话/课程可能已在服务端就绪但界面加载失败（历史 bug 曾把"成功"误报为"失败"）：
    // 提示真实原因并刷新页面自愈（刷新后按 localStorage 恢复一致状态）
    alert(ui("切换课程未完成：") + (e.message || ui("未知错误")) + ui("\n（若目标课程已显示，可忽略；页面将刷新以同步状态）"));
    location.reload();
  } finally {
    switchingLock = false;
    updateBusyUI();
  }
}

/** 拉取课程大纲并应用（服务端按 session 解析课程，无需 switch API） */
async function loadCourseIntoUI(courseId) {
  currentSkill();
  let data;
  if (authInfo.guestMode && window.EduGuest) {
    const cat = await window.EduGuest.getCatalog(eduLanguage());
    const st = window.EduGuest.getState();
    const cid = cat.course?.id || 'python-intro';
    const baseKps = {};
    for (const ch of cat.course?.chapters || []) {
      for (const kp of ch.knowledgePoints || []) {
        baseKps[kp.id] = st.courseLearning?.[cid]?.kps?.[kp.id] || { phase: 'not_started', quizCorrect: 0, quizTotal: 0, checks: { preview: null, learn: null, review: null }, assessment: null, quizHistory: [], lastActivity: null };
      }
    }
    data = { course: cat.course, learning: { progressVersion: 3, kps: baseKps, quizzes: {} }, dynamic: false };
  } else {
    data = await api(`/api/course?sessionId=${encodeURIComponent(SESSION_ID)}${langParam()}`);
  }
  if (!data || !data.course) throw new Error(ui("课程数据异常（服务端返回为空）"));
  courseData = data.course;
  learning = data.learning;
  isDynamicCourse = !!data.dynamic;
  if (SESSION_ID !== sessionIdFor(courseData.id)) {
    SESSION_ID = sessionIdFor(courseData.id);
    setCurrentCourse(courseData.id);
    return loadCourseIntoUI(courseData.id);
  }
  // 课程名可改名（动态课）；内置课不可
  $('renameCourseBtn').disabled = !isDynamicCourse;
  $('deleteCourseBtn').disabled = !isDynamicCourse;
  $('deleteCourseBtn').title = isDynamicCourse ? ui("删除这门课（不可恢复）") : ui("内置课程不可删除");
  renderSidebar();
  renderQuickChips();
  refreshMistakeBadge(SESSION_ID); // 错题本入口计数（切课/进入课程时同步）
  await loadConversations();
  $('nowLabel').textContent = data.dynamic && !courseData.learningReady
    ? `${ui("正在学习：")}${courseData.title}${ui("（素材问答 · ")}${progressText() || ui("尚未开始")}${ui("）")}`
    : `${ui("正在学习：")}${courseData.title}`;
  // 会话历史（独立对话框）：新课先欢迎，回来过的课回显历史
  const hist = await loadSessionHistory();
  const requestedKp = new URLSearchParams(location.search).get('kp');
  if (requestedKp && findKp(requestedKp)) highlightKp(requestedKp);
  if (hist) { $('input').focus(); return; }
  renderConversationWelcome();
  setTimeout(maybeRemindDue, 600); // 到期复习提醒（无历史新进入时）
  $('input').focus();
}

/** Quiet, non-AI-wrapper workspace empty state: direct course context and clean inline actions. */
function renderConversationWelcome() {
  currentSkill();
  const welcome = $('messages').querySelector('.conversation-welcome') || document.createElement('section');
  welcome.className = 'conversation-welcome';
  const title = document.createElement('h2');
  title.textContent = window.tc(courseData.title);
  const description = document.createElement('p');
  description.textContent = ui('在左侧选择章节知识点，或直接输入你想讨论的问题。');
  const actions = document.createElement('div');
  actions.className = 'welcome-inline-actions';
  const firstKp = currentChatTopic();
  const firstTopic = firstKp ? window.tc(firstKp.title) : '';
  const items = [
    {
      label: firstTopic ? (ui('从「') + firstTopic + ui('」开始')) : ui('开始第一节'),
      prompt: firstTopic ? (eduLanguage() === 'en' ? `Learn ${firstTopic}` : `学习 ${firstTopic}`) : (eduLanguage() === 'en' ? 'Start lesson' : '学习讲解'),
    },
    { label: ui('做随堂测验'), prompt: eduLanguage() === 'en' ? 'Practice quiz' : '做题' },
    { label: ui('查看学习进度'), prompt: eduLanguage() === 'en' ? 'My progress' : '我的进度' },
  ];
  if (!authInfo.guestMode && firstTopic && !isDynamicCourse) {
    const en = eduLanguage() === 'en';
    title.textContent = en ? 'What would you like to learn?' : '今天想学什么？';
    description.textContent = en ? 'Ask about any subject or open Skill to learn step by step.' : '语言、科学、写作或职业技能都可以问。打开 Skill，让导师分步教你。';
    items.splice(0, items.length,
      { label: en ? 'Practice a conversation' : '练习英语会话', prompt: en ? 'Help me practice asking for directions in Spanish, one line at a time.' : '我想练习用英语问路。请扮演路人，每次和我说一句话，等我回答后再纠正。' },
      { label: en ? 'Explain with an example' : '用例子讲解', prompt: en ? 'Explain ' + firstTopic + ' with an example.' : '请用一个生活中的例子讲解「' + firstTopic + '」。' },
      { label: en ? 'Practice this topic' : '练习这个知识点', href: '/choice.html?kp=' + encodeURIComponent(firstKp.id) });
  }
  if (authInfo.guestMode) {
    const en = eduLanguage() === 'en';
    title.textContent = en ? 'What would you like to learn?' : '今天想学点什么？';
    description.textContent = en ? 'Sign in to ask your AI tutor, or try a practice question now.' : '登录后可以向 AI 导师提问，也可以直接开始练习。';
    items.splice(0, items.length,
      { label: en ? 'Sign in to chat' : '登录后提问', href: '/login.html?next=' + encodeURIComponent('/?view=chat') },
      { label: en ? 'Practice questions' : '做随堂测验', href: '/choice.html' },
      { label: en ? 'View my progress' : '查看学习进度', href: '/report.html' });
  }
  for (const item of items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'welcome-inline-btn';
    btn.textContent = item.label;
    btn.addEventListener('click', () => {
      if (!item.href) sendMessage(item.prompt);
      else if (item.href.startsWith('/login.html')) location.assign(item.href);
      else window.EduNavigation.navigate(item.href);
    });
    actions.append(btn);
  }
  welcome.replaceChildren(title, description, actions);
  if (!welcome.isConnected) $('messages').appendChild(welcome);
  $('messages').classList.add('is-empty');
}

/** 学习覆盖与测验证据分别展示，口径与报告一致。 */
function progressText() {
  if (!learning || !learning.kps) return '';
  const p = localProgress();
  return p.total ? `${ui("已学习 ")}${p.studied}/${p.total}${ui(" · 已验证掌握 ")}${p.mastered}/${p.total}` : '';
}

/** 重拉当前课程的最新状态；过期响应不能覆盖已经切换的课程。 */
async function refreshSidebarProgress(sessionId = SESSION_ID) {
  if (authInfo.guestMode) return;
  const requestLanguage = eduLanguage();
  try {
    const data = await api(`/api/course?sessionId=${encodeURIComponent(sessionId)}${langParam()}`, { signal: AbortSignal.timeout(10000) });
    if (sessionId !== SESSION_ID || requestLanguage !== eduLanguage()) return;
    if (data && data.course) {
      learning = data.learning;
      courseData = data.course;
      isDynamicCourse = !!data.dynamic;
      renderSidebar();
    }
  } catch (_) { /* 静默失败：下次进入课程或下轮对话会再同步 */ }
}

/** 回显本课程会话的历史消息（若存在）；返回 true 表示有历史 */
let historyPage = null;
let chatGeneration, cloudHistoryStart;
function rememberChatWindow(page) {
  chatGeneration = page?.generation;
  cloudHistoryStart = chatGeneration ? page.messages[0]?.turn || 0 : 0;
}
async function loadSessionHistory() {
  if (authInfo.guestMode) return false;
  const sessionId = SESSION_ID;
  historyPage = null;
  try {
    const [res, page] = await Promise.all([
      eduFetch(`/api/session/${encodeURIComponent(sessionId)}`),
      api(`/api/session/${encodeURIComponent(sessionId)}/history`).catch(() => null),
    ]);
    if (!res.ok) return false;
    const info = await res.json();
    if (sessionId !== SESSION_ID) return false;
    rememberChatWindow(page);
    const history = page?.generation ? await window.EduDeviceHistory(location.origin, sessionId, page) : page?.messages;
    if (sessionId !== SESSION_ID) return false;
    const msgs = (history?.length ? history : info.messages || []).filter((m) => m && m.content);
    if (!msgs.length) return false;
    const turns = (info.turnLog || []).slice(-msgs.filter(m => m.role === 'assistant').length);
    let assistantIndex = 0;
    msgs.forEach((m, index) => {
      const turn = m.role === 'assistant' ? turns[assistantIndex++] : null;
      const bubble = addMessage(m.role === 'user' ? 'user' : 'bot', m.content, { messageId: m.id, turn: m.turn, attachments: m.attachments || [] });
      if (turn) createWorkSteps(bubble, turn);
      if (m.role === 'assistant') renderReplySources(bubble, m.sources || turn?.sources);
    });
    historyPage = { sessionId, nextBefore: page?.nextBefore || null, seen: new Set(msgs.map(m => m.id).filter(Boolean)) };
    if (historyPage.nextBefore) {
      const button = document.createElement('button');
      button.id = 'loadOlderHistoryBtn';
      button.className = 'btn-ghost small history-load-older';
      button.type = 'button';
      button.textContent = ui('加载更早对话');
      button.addEventListener('click', () => loadOlderHistory(button));
      $('messages').prepend(button);
    }
    return true;
  } catch (_) { return false; }
}

async function loadOlderHistory(button) {
  const state = historyPage;
  if (!state?.nextBefore || state.sessionId !== SESSION_ID || button.disabled) return;
  button.disabled = true;
  try {
    const page = await api(`/api/session/${encodeURIComponent(state.sessionId)}/history?before=${state.nextBefore}`);
    if (historyPage !== state || state.sessionId !== SESSION_ID) return;
    const box = $('messages');
    const scrollTop = box.scrollTop;
    const scrollHeight = box.scrollHeight;
    const anchor = button.nextSibling;
    for (const message of page.messages || []) {
      if (state.seen.has(message.id)) continue;
      state.seen.add(message.id);
      const bubble = addMessage(message.role === 'user' ? 'user' : 'bot', message.content, { messageId: message.id, turn: message.turn, attachments: message.attachments || [] });
      if (message.role === 'assistant') renderReplySources(bubble, message.sources);
      box.insertBefore(bubble.closest('.msg'), anchor);
    }
    state.nextBefore = page.nextBefore;
    if (!state.nextBefore) button.remove();
    box.scrollTop = scrollTop + box.scrollHeight - scrollHeight;
  } catch (error) {
    if (state.sessionId === SESSION_ID) flashStatus(ui('加载历史对话失败：') + error.message);
  } finally { button.disabled = false; }
}

function currentChatTopic() {
  const selected = document.querySelector('#chapterList .kp-item.active')?.dataset.kpId;
  return findKp(selected || learning?.currentKpId) || courseData?.chapters?.[0]?.knowledgePoints?.[0];
}

$('chatTopicPractice').addEventListener('click', () => {
  const kp = currentChatTopic();
  if (kp) window.EduNavigation.navigate('/choice.html?kp=' + encodeURIComponent(kp.id));
});
$('chatSessionPicker').addEventListener('change', event => selectConversation(event.target.value));

async function resumeLatestConversation() {
  if (authInfo.authMode !== 'cloud' || !authInfo.authenticated || !courseData || sending || switchingLock) return;
  const sid = SESSION_ID;
  const { conversations } = await api('/api/conversations?sessionId=' + encodeURIComponent(sid));
  if (sid !== SESSION_ID || sending || switchingLock || $('input').value.trim()) return;
  const latest = StudyResume.recent(conversations, UID + '@' + courseData.id);
  if (latest && latest.id !== sid) await selectConversation(latest.id);
  else if (latest) {
    $('messages').replaceChildren();
    if (!await loadSessionHistory()) renderConversationWelcome();
    await loadConversations();
  }
}

async function loadConversations() {
  if (authInfo.guestMode) {
    $('conversationList')?.replaceChildren();
    if ($('conversationCount')) $('conversationCount').textContent = '0';
    return;
  }
  const sessionId = SESSION_ID;
  const data = await api(`/api/conversations?sessionId=${encodeURIComponent(sessionId)}`);
  if (sessionId !== SESSION_ID) return;
  const list = $('conversationList');
  list.replaceChildren();
  const conversations = data.conversations || [];
  const en = eduLanguage() === 'en';
  const parent = conversations.find(item => item.id === sessionId)?.parentId;
  const back = $('parentChat');
  back.hidden = !parent || !conversations.some(item => item.id === parent);
  back.textContent = en ? '↩ Original' : '↩ 原对话';
  back.onclick = () => selectConversation(parent);
  const prefix = item => item.parentId ? (en ? 'Branch · ' : '分支 · ') : '';
  const picker = $('chatSessionPicker');
  picker.hidden = conversations.length < 2;
  picker.setAttribute('aria-label', en ? 'Switch conversation' : '切换对话');
  picker.replaceChildren(...conversations.map(item => new Option(prefix(item) + (item.title || (en ? 'New chat' : '新对话')), item.id)));
  picker.value = sessionId;
  $('chatTopicPractice').hidden = isDynamicCourse;
  $('chatTopicPractice').textContent = en ? 'Practice' : '随堂练习';
  const createdOrder = [...conversations].sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '') || a.id.localeCompare(b.id));
  $('conversationCount').textContent = String(conversations.length);
  for (const item of conversations) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'conversation-item';
    button.dataset.conversationId = item.id;
    button.disabled = sending || switchingLock || !courseData;
    const title = document.createElement('span');
    title.className = 'conversation-title';
    title.textContent = prefix(item) + (item.title || `${ui('新对话')} ${createdOrder.findIndex(row => row.id === item.id) + 1}`);
    button.title = title.textContent;
    const meta = document.createElement('span');
    meta.className = 'conversation-meta';
    const time = document.createElement('time');
    time.dateTime = item.lastAt || item.createdAt;
    time.textContent = new Date(time.dateTime).toLocaleString(en ? 'en' : 'zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    meta.appendChild(time);
    if (item.id === sessionId) {
      button.setAttribute('aria-current', 'true');
      const current = document.createElement('span');
      current.className = 'conversation-current';
      current.textContent = ui('当前对话');
      meta.appendChild(current);
    }
    button.appendChild(title);
    button.appendChild(meta);
    button.addEventListener('click', async () => {
      await selectConversation(item.id);
      if (window.EduNavigation) await window.EduNavigation.navigate('/');
    });
    list.appendChild(button);
  }
}

async function selectConversation(sessionId) {
  if (sending || switchingLock || sessionId === SESSION_ID) return;
  switchingLock = true;
  updateBusyUI();
  try {
    SESSION_ID = sessionId;
    localStorage.setItem(`eduowl_conversation:${UID}@${courseData.id}`, sessionId);
    pendingFiles = [];
    renderPendingFiles();
    $('messages').innerHTML = '';
    $('input').value = '';
    resizeInput();
    await loadCourseIntoUI(courseData.id);
  } catch (e) {
    flashStatus(ui('切换对话失败：') + e.message);
  } finally {
    switchingLock = false;
    updateBusyUI();
  }
}

async function newConversation() {
  if (sending || switchingLock || !courseData) return;
  switchingLock = true;
  updateBusyUI();
  let created;
  try {
    created = await api('/api/conversations', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: SESSION_ID }),
    });
  } catch (e) {
    flashStatus(ui('新建对话失败：') + e.message);
  } finally {
    switchingLock = false;
    updateBusyUI();
  }
  if (created?.id) {
    await selectConversation(created.id);
    if (window.EduNavigation) await window.EduNavigation.navigate('/');
  }
}

/** 改名（动态课） */
async function renameCourse() {
  if (sending || switchingLock || courseMutationBusy || !courseData) return;
  const target = { id: courseData.id, title: courseData.title };
  // 用页面内输入框替代原生 prompt（内嵌浏览器会拦截原生弹窗）
  const ans = await showConfirm(ui("输入新的课程名称（1~60 字）："), { title: ui("课程改名"), okText: ui("保存"), input: true, inputValue: target.title });
  const title = ans.value;
  if (!title || !title.trim()) return;
  try {
    await renameCourseById(target.id, title.trim());
  } catch (e) {
    alert(ui("改名失败：") + (e.message || ui("未知错误")));
  }
}

async function renameCourseById(courseId, title) {
  if (courseMutationBusy || sending || switchingLock) throw new Error(ui('请等待当前操作完成'));
  courseMutationBusy = true; updateBusyUI();
  try {
    const data = await api('/api/course/rename', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ courseId, title }),
    });
    if (!data.ok) throw new Error(data.error || ui('改名失败'));
    if (courseData?.id === courseId) {
      courseData.title = data.title;
      $('courseTitle').textContent = window.tc(data.title);
      $('nowLabel').textContent = `${ui('正在学习：')}${data.title}`;
    }
    await loadCourses(courseData?.id);
    window.dispatchEvent(new CustomEvent('edu-course-renamed', { detail: { courseId, title: data.title } }));
    return data;
  } finally { courseMutationBusy = false; updateBusyUI(); }
}

/** Shared by the current-course button and inactive rows in course management. */
async function removeCourseById(courseId) {
  if (courseMutationBusy || sending || switchingLock) throw new Error(ui('请等待当前操作完成'));
  courseMutationBusy = true; updateBusyUI();
  try {
    const response = await eduFetch('/api/course/delete', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ courseId }),
    });
    const data = await response.json();
    if (!data.ok && !data.removed) throw new Error(data.error || `HTTP ${response.status}`);
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('eduowl_conversation:') && key.endsWith('@' + courseId)) localStorage.removeItem(key);
    }
    localStorage.removeItem('eduowl_webmode:' + courseId);
    if (courseData?.id === courseId) await switchCourse('python-intro');
    if (localStorage.getItem('eduowl_course') === courseId) setCurrentCourse('python-intro');
    await loadCourses(courseData?.id || 'python-intro');
    window.dispatchEvent(new CustomEvent('edu-course-deleted', { detail: { courseId } }));
    return data;
  } finally { courseMutationBusy = false; updateBusyUI(); }
}

/** Delete exactly the course shown when the confirmation was opened. */
async function deleteCourse() {
  if (!isDynamicCourse || !courseData || sending || switchingLock || courseMutationBusy) return;
  const target = { id: courseData.id, title: courseData.title };
  const description = eduLanguage() === 'en'
    ? `Delete “${target.title}”?\nThis removes its material, conversations, learning records and knowledge links for all profiles in this installation. Other courses are kept. This cannot be undone.`
    : `确定删除课程《${target.title}》？\n这会移除本机各学习档案中这门课的教材、对话、学习记录和相关知识关联。其他课程不受影响。此操作无法撤销。`;
  const delAns = await showConfirm(description, { title: ui("删除课程"), okText: ui("删除") });
  if (!delAns.ok) return;
  try {
    const data = await removeCourseById(target.id);
    if (!data.ok) await showConfirm(eduLanguage() === 'en'
      ? 'The course was removed, but cleanup is incomplete. Open Manage courses and select Retry cleanup.'
      : '课程已停用，部分清理未完成。请打开“管理课程”并点击“重试清理”。', { title: ui('删除课程'), okText: ui('知道了') });
  } catch (e) {
    await showConfirm(ui('删除失败：') + (e.message || ui('未知错误')), { title: ui('删除课程'), okText: ui('知道了') });
  }
}

/* ---------- 大模型配置向导（首次进入 + 顶部按钮随时重开） ---------- */
let _llmProviders = [];
let _llmConfig = {};
let llmReturnToSettings = false;

function thinkingKey() {
  return 'eduowl_thinking:' + JSON.stringify([_llmConfig.provider, _llmConfig.baseUrl, _llmConfig.model]);
}

function thinkingChoice() {
  if (!modelReady || !_llmConfig.thinking?.supported) return undefined;
  const saved = localStorage.getItem(thinkingKey());
  return saved === null ? _llmConfig.thinking.enabled : saved === 'on';
}

function renderThinkingToggle() {
  const button = $('thinkingToggle');
  const choice = thinkingChoice();
  button.disabled = choice === undefined;
  button.setAttribute('aria-pressed', String(choice === true));
  button.classList.toggle('is-on', choice === true);
  button.title = ui(choice === undefined ? '当前模型没有可切换的深度思考模式' : choice ? '深度思考已开启，点击关闭' : '深度思考已关闭，点击开启');
}

/** 厂商矢量图标（简洁识别各主流模型厂商） */
function vendorLogoSvg(id = '') {
  const k = String(id || '').toLowerCase();
  const icons = {
    deepseek: '<svg viewBox="0 0 20 20" fill="none"><path d="M3.2 12.2c1.2 2.6 4 4.1 7.1 3.7 3.4-.4 5.9-2.9 6.4-6.3-.9.5-2 .6-3 .2.9-1.1 1.1-2.5.6-3.9-1.2 1.1-2.7 1.4-4.2 1.1C7.4 6.5 4.8 7.8 3.6 10c-.4.7-.6 1.5-.4 2.2Z" stroke="#3b68ff" stroke-width="1.5" stroke-linejoin="round"/><circle cx="11.3" cy="10.2" r="1.1" fill="#3b68ff"/></svg>',
    dashscope: '<svg viewBox="0 0 20 20" fill="none"><path d="M10 2.6 16.5 6.3v7.4L10 17.4 3.5 13.7V6.3L10 2.6Z" stroke="#6347f5" stroke-width="1.5" stroke-linejoin="round"/><path d="M10 6.5 13 10l-3 3.5L7 10l3-3.5Z" fill="#6347f5"/></svg>',
    qwen: '<svg viewBox="0 0 20 20" fill="none"><path d="M10 2.6 16.5 6.3v7.4L10 17.4 3.5 13.7V6.3L10 2.6Z" stroke="#6347f5" stroke-width="1.5" stroke-linejoin="round"/><path d="M10 6.5 13 10l-3 3.5L7 10l3-3.5Z" fill="#6347f5"/></svg>',
    zhipu: '<svg viewBox="0 0 20 20" fill="none"><path d="M4.5 5.2h11L4.5 14.8h11" stroke="#2563eb" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    moonshot: '<svg viewBox="0 0 20 20" fill="none"><path d="M13.8 14.3A6.2 6.2 0 0 1 6.7 4.2a6.4 6.4 0 1 0 8.9 9c-.6.5-1.2.9-1.8 1.1Z" stroke="#18181b" stroke-width="1.5" stroke-linejoin="round"/></svg>',
    kimi: '<svg viewBox="0 0 20 20" fill="none"><path d="M13.8 14.3A6.2 6.2 0 0 1 6.7 4.2a6.4 6.4 0 1 0 8.9 9c-.6.5-1.2.9-1.8 1.1Z" stroke="#18181b" stroke-width="1.5" stroke-linejoin="round"/></svg>',
    openai: '<svg viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="6.8" stroke="#18181b" stroke-width="1.45"/><path d="M10 3.5v13M4.3 6.8l11.4 6.4M15.7 6.8 4.3 13.2" stroke="#18181b" stroke-width="1.25"/></svg>',
    openrouter: '<svg viewBox="0 0 20 20" fill="none"><circle cx="5" cy="10" r="2" stroke="#18181b" stroke-width="1.5"/><circle cx="15" cy="5.5" r="2" stroke="#18181b" stroke-width="1.5"/><circle cx="15" cy="14.5" r="2" stroke="#18181b" stroke-width="1.5"/><path d="M7 9.2 13 6.3M7 10.8l6 2.9" stroke="#18181b" stroke-width="1.4"/></svg>',
    siliconflow: '<svg viewBox="0 0 20 20" fill="none"><path d="M3.5 7.2c2.2-2.2 4.3-2.2 6.5 0s4.3 2.2 6.5 0M3.5 12.8c2.2-2.2 4.3-2.2 6.5 0s4.3 2.2 6.5 0" stroke="#4f46e5" stroke-width="1.6" stroke-linecap="round"/></svg>',
    ark: '<svg viewBox="0 0 20 20" fill="none"><path d="M3.5 15.5 10 4.5l6.5 11H3.5Z" stroke="#0284c7" stroke-width="1.5" stroke-linejoin="round"/><path d="M7.8 15.5 10 11.4l2.2 4.1" stroke="#0284c7" stroke-width="1.35" stroke-linejoin="round"/></svg>',
    volcengine: '<svg viewBox="0 0 20 20" fill="none"><path d="M3.5 15.5 10 4.5l6.5 11H3.5Z" stroke="#0284c7" stroke-width="1.5" stroke-linejoin="round"/><path d="M7.8 15.5 10 11.4l2.2 4.1" stroke="#0284c7" stroke-width="1.35" stroke-linejoin="round"/></svg>',
    custom: '<svg viewBox="0 0 20 20" fill="none"><rect x="3.2" y="4.2" width="13.6" height="11.6" rx="2" stroke="#52525b" stroke-width="1.45"/><path d="m6.8 8.3 2.2 1.7-2.2 1.7m3.8.3h2.8" stroke="#52525b" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };
  return icons[k] || icons.custom;
}

/** 渲染顶部"模型"徽标与输入框厂商图标 */
function renderLlmChip(runtime) {
  modelReady = !!(runtime && runtime.mode === 'api');
  if (runtime?.thinking) {
    const { provider, baseUrl, model, thinking } = runtime;
    _llmConfig = { ..._llmConfig, provider, baseUrl, model, thinking };
  }
  renderThinkingToggle();
  const modelLabel = $('composerModelLabel');
  if (modelLabel) modelLabel.textContent = modelReady ? runtime.model || ui('已接入') : ui('选择模型');
  const vendorIcon = $('composerVendorIcon');
  if (vendorIcon) vendorIcon.innerHTML = vendorLogoSvg(modelReady ? (_llmConfig.provider || runtime.provider) : 'custom');
  $('composerModelBtn')?.classList.toggle('is-unset', !modelReady);
  $('modelSetupNotice')?.classList.toggle('hidden', modelReady);
  updateBusyUI();
  const chip = $('llmChip');
  if (!chip) return;
  const txt = $('llmSettingsSummary');
  const provider = _llmProviders.find((p) => p.id === _llmConfig.provider);
  if (runtime && runtime.mode === 'api') {
    chip.classList.remove('not-set');
    txt.textContent = [provider ? ui(provider.name) : _llmConfig.provider, runtime.model || ui("已接入")].filter(Boolean).join(' · ');
    chip.title = `${ui("已接入真实模型：")}${runtime.model || ''}${ui("（点击可修改配置）")}`;
  } else {
    chip.classList.add('not-set');
    txt.textContent = ui('请先配置模型');
    chip.title = ui('请先配置模型供应商和 API Key 后开始使用');
  }
}

function closeModelPopover() {
  $('modelQuickPopover')?.classList.add('hidden');
  $('composerModelBtn')?.setAttribute('aria-expanded', 'false');
}

async function openModelPopover() {
  if (authInfo.personalModel) return EduStart.model();
  if (!authInfo.canManageSecrets) {
    showGlobalAlert('warn', ui('云端学习模式下，模型与 API 由管理员统一配置，当前为只读状态。'), { autoHideMs: 4500 });
    return;
  }
  const pop = $('modelQuickPopover');
  if (!pop) { openLlmCard(); return; }
  if (!modelReady) { openLlmCard(); return; }
  if (!pop.classList.contains('hidden')) { closeModelPopover(); return; }
  if (!_llmProviders.length) {
    try { _llmProviders = (await api('/api/llm/providers')).providers || []; } catch (_) {}
  }
  const provider = _llmProviders.find(p => p.id === _llmConfig.provider);
  $('modelPopoverProvider').innerHTML = `<span class="vendor-icon">${vendorLogoSvg(_llmConfig.provider)}</span><span>${escapeHtml(provider ? ui(provider.name) : (_llmConfig.provider || ''))}</span>`;
  const list = $('modelPopoverList');
  list.replaceChildren();
  const models = (provider?.models || []).length ? provider.models : (_llmConfig.model ? [{ model: _llmConfig.model }] : []);
  for (const entry of models) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'model-popover-item';
    btn.setAttribute('role', 'menuitemradio');
    const active = entry.model === _llmConfig.model;
    btn.setAttribute('aria-checked', String(active));
    const name = document.createElement('span');
    name.className = 'model-popover-name';
    name.textContent = entry.model;
    btn.append(name);
    if (entry.capability?.vision) {
      const tag = document.createElement('span');
      tag.className = 'model-popover-tag';
      tag.textContent = ui('视觉');
      btn.append(tag);
    }
    btn.addEventListener('click', async () => {
      closeModelPopover();
      if (active) return;
      try {
        const res = await api('/api/llm/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ provider: _llmConfig.provider, baseUrl: _llmConfig.baseUrl, model: entry.model }),
        });
        if (res?.config) _llmConfig = res.config;
        if (res?.runtime) renderLlmChip(res.runtime);
        else await loadLlmConfig();
      } catch (_) { openLlmCard(); }
    });
    list.append(btn);
  }
  pop.classList.remove('hidden');
  $('composerModelBtn')?.setAttribute('aria-expanded', 'true');
}

async function loadLlmConfig() {
  if (authInfo.personalModel) return refreshPersonalModel();
  if (!authInfo.canManageSecrets) {
    if ($('llmSettingsSummary')) $('llmSettingsSummary').textContent = ui('由管理员统一配置');
    return;
  }
  try {
    if (!_llmProviders.length) _llmProviders = (await api('/api/llm/providers')).providers || [];
    const data = await api('/api/llm/config');
    _llmConfig = data.config || {};
    renderLlmChip(data.runtime);
  } catch (error) {
    $('llmSettingsSummary').textContent = ui('加载配置失败：') + error.message;
  }
}
window.loadLlmConfig = loadLlmConfig;

function closeLlmCard() {
  $('llmOverlay').classList.add('hidden');
  if (!$('welcomeOverlay').classList.contains('hidden')) return; // 资料卡还开着，别解 inert
  if (llmReturnToSettings) {
    llmReturnToSettings = false;
    window.openEduSettings(false);
    $('llmChip').focus();
    return;
  }
  document.querySelector('.app').inert = false;
  window.EduOnboarding.resume();
}

function llmStatus(kind, msg) {
  const el = $('llmStatus');
  el.className = 'llm-status' + (kind ? ' ' + kind : '');
  el.textContent = msg;
  el.classList.remove('hidden');
}

let _llmModelOptions = [];
let _llmModelRequest = 0;

function selectedLlmModel() {
  return ($('llmModel').value === '__custom__' ? $('llmCustomModel').value : $('llmModel').value).trim();
}

function updateModelSelection() {
  $('llmCustomFields').classList.toggle('hidden', $('llmModel').value !== '__custom__');
  renderVisionHint(_llmModelOptions.find(entry => entry.model === selectedLlmModel())?.capability);
  $('llmStatus').classList.add('hidden');
}

function modelModalityLabel(cap = {}) {
  if (cap.confidence !== 'official') return ui('能力未确认');
  const names = { text: '文字', image: '图片', audio: '音频', video: '视频' };
  return ui(cap.modality === 'multimodal' ? '多模态' : '单模态')
    + ' · ' + (cap.inputModalities || []).map(input => ui(names[input])).join(' / ');
}

function providerMonogram(id = '', name = '') {
  const map = { deepseek: 'DS', dashscope: 'QW', qwen: 'QW', zhipu: 'ZP', moonshot: 'KM', kimi: 'KM', openai: 'OA', openrouter: 'OR', siliconflow: 'SF', ark: 'AR', volcengine: 'AR', custom: 'CU' };
  const key = String(id).toLowerCase();
  if (map[key]) return map[key];
  const letters = String(name || id).replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase();
  return letters || String(name || 'AI').slice(0, 1);
}

function renderProviderRail() {
  const list = $('llmProviderList');
  if (!list) return;
  const currentId = $('llmProvider').value;
  list.replaceChildren();
  for (const p of _llmProviders) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'llm-provider-item';
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-selected', String(p.id === currentId));
    btn.dataset.providerId = p.id;
    const mono = document.createElement('span');
    mono.className = 'llm-provider-mono vendor-icon';
    mono.innerHTML = vendorLogoSvg(p.id);
    const label = document.createElement('span');
    label.className = 'llm-provider-name';
    label.textContent = ui(p.name);
    btn.append(mono, label);
    if (modelReady && _llmConfig.provider === p.id) {
      const dot = document.createElement('span');
      dot.className = 'llm-provider-active-dot';
      dot.title = ui('当前已启用');
      btn.append(dot);
    }
    btn.addEventListener('click', () => {
      if ($('llmProvider').value === p.id) return;
      $('llmProvider').value = p.id;
      $('llmProvider').dispatchEvent(new Event('change'));
    });
    list.append(btn);
  }
}

function renderCapBadges(capability) {
  const host = $('llmCapBadges');
  if (!host) return;
  host.replaceChildren();
  if (!selectedLlmModel()) return;
  const cap = capability || {};
  const add = (label, state) => {
    const badge = document.createElement('span');
    badge.className = 'llm-cap-badge' + (state === true ? ' is-yes' : state === false ? ' is-no' : '');
    badge.textContent = ui(label);
    host.append(badge);
  };
  add('文字对话', true);
  if (cap.vision === true) add('支持图片识别', true);
  else if (cap.vision === false) add('仅文字', false);
  else add('图片能力待测', null);
  if (cap.thinking || cap.reasoning) add('深度思考', true);
}

function renderVisionHint(capability) {
  renderCapBadges(capability);
  const el = $('llmVisionHint');
  if (!el) return;
  const cap = capability || { vision: null };
  el.className = 'llm-note' + (cap.vision === true ? ' ok' : '');
  $('llmVisionTestBtn').disabled = !selectedLlmModel() || cap.vision === false;
  if (cap.confidence === 'official') {
    el.textContent = ui('官网确认：') + modelModalityLabel(cap)
      + (cap.vision === false ? ui('。不支持图片输入。') : '');
    if (cap.sourceUrl) {
      const source = document.createElement('a');
      source.href = cap.sourceUrl;
      source.target = '_blank';
      source.rel = 'noopener';
      source.textContent = ui('官方能力说明');
      el.append(document.createElement('br'), source, ` · ${ui('核对日期：')}${cap.checkedAt}`);
    }
  } else {
    el.textContent = !selectedLlmModel() ? ui('请选择或填写模型名称')
      : cap.confidence === 'tested' ? ui('图片请求已通过；官方输入能力仍未确认。')
      : ui('官方输入能力未确认，可测试图片请求是否被服务接受。');
  }
}

function renderModelOptions(entries, selected = '', savedCapability) {
  _llmModelOptions = [...new Map(entries.map(entry => [entry.model, entry])).values()];
  const custom = selected && !_llmModelOptions.some(entry => entry.model === selected);
  const select = $('llmModel');
  select.innerHTML = `<option value="">${escapeHtml(ui('请选择模型'))}</option>`
    + _llmModelOptions.map(entry => `<option value="${escapeHtml(entry.model)}">${escapeHtml(entry.model)} — ${escapeHtml(modelModalityLabel(entry.capability))}</option>`).join('')
    + `<option value="__custom__">${escapeHtml(ui('自定义模型名称'))}</option>`;
  select.value = custom ? '__custom__' : selected;
  $('llmCustomModel').value = custom ? selected : '';
  if (custom) _llmModelOptions.push({ model: selected, capability: savedCapability || {} });
  updateModelSelection();
}

/** 打开配置向导：拉平台列表 + 回填当前配置 */
async function openLlmCard() {
  if (authInfo.guestMode) return EduStart.welcome();
  if (authInfo.personalModel) return EduStart.model();
  if (!authInfo.canManageSecrets) {
    showGlobalAlert('warn', ui('云端部署下仅管理员可修改大模型与 API 密钥配置。'), { autoHideMs: 4500 });
    return;
  }
  const overlay = $('llmOverlay');
  overlay.classList.remove('hidden');
  document.querySelector('.app').inert = true;
  $('llmStatus').classList.add('hidden');
  try {
    if (!_llmProviders.length) {
      const d = await api('/api/llm/providers');
      _llmProviders = d.providers || [];
    }
    const sel = $('llmProvider');
    sel.innerHTML = _llmProviders.map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('');
    const cfg = (await api('/api/llm/config')).config || {};
    _llmConfig = cfg;
    const cur = cfg.provider || 'deepseek';
    if ([...sel.options].some((o) => o.value === cur)) sel.value = cur;
    renderProviderPreset(true);
    $('llmBaseUrl').value = cfg.baseUrl || $('llmBaseUrl').value;
    const preset = _llmProviders.find(p => p.id === sel.value);
    const matchesPreset = cfg.baseUrl === preset?.baseUrl || !cfg.baseUrl;
    const entries = matchesPreset ? (preset?.models || []).map(entry => entry.model === cfg.model ? { ...entry, capability: cfg.modelCapability } : entry) : [];
    renderModelOptions(entries, cfg.model || '', cfg.modelCapability);
    // 密钥只显示掩码占位：留空=不改，填写=覆盖
    $('llmApiKey').value = '';
    $('llmApiKey').type = 'password';
    $('llmKeyToggle').textContent = ui('显示');
    renderLlmKeyHint();
  } catch (e) {
    llmStatus('err', ui("加载配置失败：") + e.message);
  }
}

function renderLlmKeyHint() {
  const sameProvider = $('llmProvider').value === _llmConfig.provider
    && $('llmBaseUrl').value.trim().replace(/\/+$/, '') === (_llmConfig.baseUrl || '').replace(/\/+$/, '');
  const canReuse = sameProvider && _llmConfig.hasKey;
  $('llmKeySavedBadge')?.classList.toggle('hidden', !canReuse);
  $('llmApiKey').placeholder = canReuse
    ? `${ui('已保存 ')}${_llmConfig.keyMasked}${ui('（留空表示不修改）')}`
    : ui('粘贴平台申请的 Key（sk-...）');
  $('llmKeyHint').textContent = canReuse
    ? ui('已保存一个密钥。留空即沿用原 Key，填写则覆盖。')
    : ui('请填写所选供应商的 API Key；切换供应商或服务地址后不能沿用原密钥');
}

/** 切换平台：回填该平台预设地址与说明 */
function renderProviderPreset(resetUrl) {
  const id = $('llmProvider').value;
  const p = _llmProviders.find((x) => x.id === id);
  if (!p) return;
  renderProviderRail();
  if ($('llmActiveProviderName')) $('llmActiveProviderName').textContent = ui(p.name);
  const badge = $('llmProviderBadge');
  if (badge) {
    const connected = modelReady && _llmConfig.provider === p.id;
    badge.classList.toggle('is-connected', connected);
    badge.textContent = connected ? ui('当前已启用') : ui('未配置');
  }
  if ($('llmResetUrlBtn')) $('llmResetUrlBtn').hidden = !p.baseUrl;
  $('llmProviderNote').innerHTML = (p.note ? escapeHtml(p.note) : '')
    + (p.docs ? `${ui("　<a href=\"")}${escapeHtml(p.docs)}${ui("\" target=\"_blank\" rel=\"noopener\">去申请 Key ↗</a>")}` : '')
    + (p.apiDocs ? `　<a href="${escapeHtml(p.apiDocs)}" target="_blank" rel="noopener">${ui('官方接口文档')} ↗</a>` : '');
  if (resetUrl) $('llmBaseUrl').value = p.baseUrl || '';
  _llmModelRequest += 1;
  renderModelOptions(p.models || []);
}

/** 拉取模型列表（用当前填写的 Key/地址，无需先保存） */
async function loadLlmModels(auto) {
  const provider = $('llmProvider').value;
  const baseUrl = $('llmBaseUrl').value.trim();
  const apiKey = $('llmApiKey').value.trim();
  if (!baseUrl) { if (!auto) llmStatus('err', ui("请先填写服务地址")); return; }
  const request = ++_llmModelRequest;
  llmStatus('busy', ui("正在从平台拉取模型列表…"));
  try {
    const d = await api('/api/llm/models', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, baseUrl, apiKey: apiKey || undefined }),
    });
    if (request !== _llmModelRequest) return;
    if (!d.models || !d.models.length) { llmStatus('err', ui('账户未返回模型，可从已核对的预设中选择，或检查权限后重试。')); return; }
    const selected = selectedLlmModel();
    renderModelOptions(d.modelCapabilities || [], selected, _llmModelOptions.find(entry => entry.model === selected)?.capability);
    llmStatus('ok', `${ui('已拉取 ')}${d.count}${ui(' 个模型，请从下拉菜单选择。')}`);
  } catch (e) {
    if (request !== _llmModelRequest) return;
    llmStatus('err', ui("拉取失败：") + e.message);
  }
}

/** 测试连接：保存前先验证 Key/地址/模型三者是否真的可用 */
async function testLlmConnection() {
  const baseUrl = $('llmBaseUrl').value.trim();
  const model = selectedLlmModel();
  const apiKey = $('llmApiKey').value.trim();
  if (!baseUrl) { llmStatus('err', ui("请先填写服务地址")); return; }
  if (!model) { llmStatus('err', ui('请先选择或填写模型名称')); return; }
  llmStatus('busy', ui("正在测试连接（可能需要几秒）…"));
  try {
    const d = await api('/api/llm/test', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: $('llmProvider').value, baseUrl, model, apiKey: apiKey || undefined }),
    });
    llmStatus('ok', `${ui("✅ 连接成功（")}${d.elapsedMs}${ui("ms）\n模型：")}${d.model}${d.replyPreview ? `${ui("\n回显：")}${d.replyPreview}` : ''}`);
  } catch (e) {
    llmStatus('err', '❌ ' + e.message);
  }
}

/** 用最小图片请求验证当前模型是否真正接受多模态消息。 */
async function testLlmVision() {
  const baseUrl = $('llmBaseUrl').value.trim();
  const model = selectedLlmModel();
  const apiKey = $('llmApiKey').value.trim();
  if (!baseUrl) { llmStatus('err', ui('请先填写服务地址')); return; }
  if (!model) { llmStatus('err', ui('请先选择或填写模型名称')); return; }
  const request = _llmModelRequest;
  llmStatus('busy', ui('正在测试图片能力（可能需要几秒）…'));
  try {
    const d = await api('/api/llm/test', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: $('llmProvider').value, baseUrl, model, apiKey: apiKey || undefined, testVision: true }),
    });
    if (request !== _llmModelRequest || selectedLlmModel() !== model) return;
    if (!d.vision || !d.vision.supported) throw new Error(ui('当前模型或服务不接受图片输入'));
    const entry = _llmModelOptions.find(entry => entry.model === model);
    if (entry) entry.capability = d.modelCapability;
    else _llmModelOptions.push({ model, capability: d.modelCapability });
    renderVisionHint(d.modelCapability);
    llmStatus('ok', `${ui('✅ 图片能力可用（')}${d.elapsedMs}${ui('ms）模型：')}${d.model || model}`);
  } catch (e) {
    if (request !== _llmModelRequest || selectedLlmModel() !== model) return;
    llmStatus('err', ui('图片请求测试失败：') + e.message);
  }
}

/** 保存并启用（后端写 .env 后热生效，无需重启） */
async function saveLlmConfig() {
  const provider = $('llmProvider').value;
  const baseUrl = $('llmBaseUrl').value.trim();
  const model = selectedLlmModel();
  const apiKey = $('llmApiKey').value.trim();
  if (!baseUrl) { llmStatus('err', ui("请先填写服务地址")); return; }
  if (!model) { llmStatus('err', ui('请先选择或填写模型名称')); return; }
  llmStatus('busy', ui("正在保存…"));
  try {
    const d = await api('/api/llm/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider, baseUrl, model,
        apiKey: apiKey || undefined,       // 留空 = 不修改已存的 Key
      }),
    });
    _llmConfig = d.config;
    renderLlmChip(d.runtime);
    await loadWebConfig();
    closeLlmCard();
    $('sendStatus').textContent = ui('模型配置已保存，可以开始学习');
  } catch (e) {
    llmStatus('err', ui("保存失败：") + e.message);
  }
}

$('llmProvider').addEventListener('change', () => {
  renderProviderPreset(true);
  $('llmApiKey').value = '';
  $('llmApiKey').type = 'password';
  $('llmKeyToggle').textContent = ui('显示');
  $('llmStatus').classList.add('hidden');
  renderLlmKeyHint();
});
$('llmBaseUrl').addEventListener('input', () => {
  renderLlmKeyHint();
  _llmModelRequest += 1;
  const preset = _llmProviders.find(p => p.id === $('llmProvider').value);
  const base = $('llmBaseUrl').value.trim().replace(/\/+$/, '');
  const sameSaved = base === (_llmConfig.baseUrl || '').replace(/\/+$/, '') && preset?.id === _llmConfig.provider;
  renderModelOptions(base === preset?.baseUrl ? preset.models || [] : [], sameSaved ? _llmConfig.model : '', sameSaved ? _llmConfig.modelCapability : undefined);
  $('llmStatus').classList.add('hidden');
});
$('llmModel').addEventListener('change', () => {
  _llmModelRequest += 1;
  updateModelSelection();
});
$('llmCustomModel').addEventListener('input', () => {
  _llmModelRequest += 1;
  updateModelSelection();
});
$('llmChip').addEventListener('click', () => {
  llmReturnToSettings = !$('settingsOverlay').classList.contains('hidden');
  $('settingsOverlay').classList.add('hidden');
  openLlmCard();
});
$('llmCloseBtn').addEventListener('click', closeLlmCard);
$('llmOverlay').addEventListener('click', (e) => { if (e.target === $('llmOverlay')) closeLlmCard(); });
$('llmVisionTestBtn').addEventListener('click', testLlmVision);
$('llmKeyToggle').addEventListener('click', () => {
  const el = $('llmApiKey');
  const show = el.type === 'password';
  el.type = show ? 'text' : 'password';
  $('llmKeyToggle').textContent = show ? ui("隐藏") : ui("显示");
});
$('llmLoadModels').addEventListener('click', () => loadLlmModels(false));
$('llmResetUrlBtn')?.addEventListener('click', () => {
  const p = _llmProviders.find(x => x.id === $('llmProvider').value);
  if (p?.baseUrl) {
    $('llmBaseUrl').value = p.baseUrl;
    $('llmBaseUrl').dispatchEvent(new Event('input'));
  }
});
$('llmTestBtn').addEventListener('click', testLlmConnection);
$('llmSaveBtn').addEventListener('click', saveLlmConfig);
$('modelSetupBtn')?.addEventListener('click', openLlmCard);

/* ---------- 初始化 ---------- */
async function refreshPersonalModel() {
  const result = await api('/api/health').catch(() => null);
  if (result) renderLlmChip(result.runtime);
  await loadWebConfig();
}

function initFirstRun(runtime) {
  const local = authInfo.standaloneMode && authInfo.canManageSecrets;
  if (!authInfo.guestMode && !authInfo.personalModel && !local) return;
  if (authInfo.personalModel) {
    const action = $('accountModelBtn').querySelector('span');
    action.removeAttribute('data-ui');
    action.textContent = eduLanguage() === 'en' ? 'Manage API keys' : 'API 密钥管理';
    const desc = $('modelSetupNotice').querySelector('p');
    desc.removeAttribute('data-ui');
    desc.textContent = eduLanguage() === 'en' ? 'Add your API key to chat. Practice and reports work without it.' : '设置个人 API Key 后即可提问。你也可以先练习、看图谱和报告。';
  }
  EduStart.init({
    auth: authInfo, language: eduLanguage, ready: runtime?.mode === 'api',
    localSetup: local ? openLlmCard : null,
    account: () => location.assign('/login.html'),
    onClose() {
      if (llmReturnToSettings) { llmReturnToSettings = false; window.openEduSettings(false); $('llmChip').focus(); }
    },
    go(target) {
      if (target === 'library') return $('lessonLibrary').click();
      window.EduNavigation.navigate({ home:'/home.html', report:'/report.html', practice: '/choice.html', map: '/knowledge-graph.html', chat: '/' }[target]);
    },
  });
}

async function init() {
  updateBusyUI();
  initNetworkMonitoring();
  window.eduSessionReady = initAuthSession();
  const authed = await window.eduSessionReady;
  if (!authed) return;
  // 拉取档案与联网能力；云端模式下 UID 已同步为登录账号 uid
  await loadProfile();
  if (!authInfo.guestMode) await loadWebConfig();
  // 未配置时可浏览课程，通过配置提示接入模型后再开始对话。
  let runtime = null;
  if (!authInfo.guestMode) {
    try { runtime = (await api('/api/health')).runtime; } catch (_) { /* 健康检查失败不阻断 */ }
    if (runtime) renderLlmChip(runtime);
  }
  // Let learners start immediately; profile nickname remains editable in Home and Settings.

  // 当前课程（URL ?course= 优先，其次上次记忆，默认内置）
  SESSION_ID = sessionIdFor(currentCourseId());
  const availableCourses = await loadCourses(currentCourseId());
  if (availableCourses.length && !availableCourses.some(item => item.id === currentCourseId())) {
    setCurrentCourse('python-intro');
    SESSION_ID = sessionIdFor('python-intro');
    $('courseSelect').value = 'python-intro';
  }
  try {
    if (authInfo.authenticated && authInfo.authMode === 'cloud') {
      const scope = UID + '@' + currentCourseId();
      const list = await api('/api/conversations?sessionId=' + encodeURIComponent(scope)).catch(() => null);
      const latest = StudyResume.recent(list?.conversations, scope);
      if (latest) {
        SESSION_ID = latest.id;
        localStorage.setItem('eduowl_conversation:' + scope, latest.id);
      }
    }
    await loadCourseIntoUI(currentCourseId());
  } catch (e) {
    console.error(ui("[init] 课程加载失败（不影响后续操作）:"), e);
    $('nowLabel').textContent = ui("⚠️ 课程加载失败：") + (e.message || ui("未知错误")) + ui("（可尝试刷新）");
  }
  window.EduOnboarding.start(UID, authInfo.personalModel || authInfo.guestMode ? () => EduStart.tour() : null);
  initFirstRun(runtime);
  if (authInfo.authenticated) window.OrikiteStudy.openShared();
}

/* ---------- 事件绑定 ---------- */
initWebToggle();
$('newConversationBtn').addEventListener('click', newConversation);
$('outlineTab').textContent = eduLanguage() === 'en' ? 'Outline' : '课程大纲';
$('toolsHint').textContent = eduLanguage() === 'en' ? 'Progress & mistakes' : '进度与错题';
$('outlineTab').onclick = () => {
  $('railToolsFold').open = false;
  $('conversationHistory').open = false;
};
$('conversationHistory').querySelector('summary').onclick = event => {
  if ($('railToolsFold').open && $('conversationHistory').open) event.preventDefault();
  $('railToolsFold').open = false;
};
const historyOpenKey = `eduowl_history_open:${UID}`;
$('conversationHistory').open = localStorage.getItem(historyOpenKey) === 'open';
$('conversationHistory').addEventListener('toggle', () => {
  const open = $('conversationHistory').open;
  $('outlineTab').setAttribute('aria-pressed', String(!open));
  localStorage.setItem(historyOpenKey, open ? 'open' : 'closed');
  if (open) loadConversations().catch(() => {});
});
$('sendBtn').addEventListener('click', () => sendMessage());
$('attachmentBtn').addEventListener('click', () => $('attachmentInput').click());
$('attachmentInput').addEventListener('change', (e) => {
  chooseAttachments(e.target.files);
  e.target.value = '';
});
$('input').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
  const mode = localStorage.getItem('eduowl_send_key') || 'enter';
  if (mode === 'ctrl_enter') {
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); sendMessage(); }
  } else if (!e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});
$('input').addEventListener('input', resizeInput);
$('sidebarToggle').addEventListener('click', () => {
  setSidebar($('sidebarToggle').getAttribute('aria-expanded') !== 'true', true, true);
});
$('sidebarBackdrop').addEventListener('click', closeSidebar);
sidebarMedia.addEventListener('change', () => {
  sidebarMode = sidebarMedia.matches ? 'mobile' : 'desktop';
  restoreSidebar();
});
window.addEventListener('resize', () => {
  const nextMode = sidebarMedia.matches ? 'mobile' : 'desktop';
  if (nextMode !== sidebarMode) {
    sidebarMode = nextMode;
    restoreSidebar();
  }
});
restoreSidebar();
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (window.EduOnboarding.isActive()) return; // The tour handles Escape and restores the previous layout.
    if (!$('confirmOverlay').classList.contains('hidden')) { closeConfirm(false); return; }
    if (!$('llmOverlay').classList.contains('hidden')) { closeLlmCard(); return; }
    if (!$('mistakeOverlay').classList.contains('hidden')) { closeMistakePanel(); return; }
    if (!$('welcomeOverlay').classList.contains('hidden')) { closeProfileCard(); return; }
    if (!$('settingsOverlay').classList.contains('hidden')) { window.closeEduSettings(); return; }
    closeSidebar();
  }
});
// 确认框按钮（不依赖原生 confirm）
$('confirmOkBtn').addEventListener('click', () => closeConfirm(true));
$('confirmCancelBtn').addEventListener('click', () => closeConfirm(false));
$('confirmOverlay').addEventListener('click', (e) => { if (e.target === $('confirmOverlay')) closeConfirm(false); });
// 带输入框的确认（改名）：Enter 提交、Esc 取消
$('confirmInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); closeConfirm(true); }
  else if (e.key === 'Escape') { e.preventDefault(); closeConfirm(false); }
});
document.querySelectorAll('.chip').forEach((chip) => {
  chip.addEventListener('click', () => sendMessage(chip.dataset.msg));
});

// 课程选择器：切换课程（每门课独立会话；错误提示与自愈在 switchCourse 内部处理）
$('courseSelect').addEventListener('change', (e) => {
  const courseId = e.target.value;
  if (!courseId || courseId === (courseData && courseData.id)) return;
  switchCourse(courseId);
});

// 上传素材：跳独立上传页（可多选批量）
$('addCourseBtn').addEventListener('click', () => {
  window.EduNavigation.navigate('/upload.html' + (courseData ? '?course=' + encodeURIComponent(courseData.id) : ''));
});

// 改名 / 删除（仅动态课可用）
$('renameCourseBtn').addEventListener('click', renameCourse);
$('deleteCourseBtn').addEventListener('click', deleteCourse);
window.EduCourseManager?.init({
  language: eduLanguage,
  current: () => courseData?.id,
  isBusy: () => sending || switchingLock || courseMutationBusy,
  list: () => api('/api/courses?lang=' + eduLanguage()),
  open: switchCourse,
  rename: renameCourseById,
  remove: removeCourseById,
});
window.addEventListener('edu-run-updated', async event => {
  if (event.detail?.sessionId !== SESSION_ID) return;
  await refreshSidebarProgress();
  await loadConversations();
  if (event.detail.action === 'resume' && event.detail.kind === 'chat' && !sending && !switchingLock) {
    $('messages').replaceChildren(); await loadSessionHistory();
  }
});
window.addEventListener('edu:select-topic', event => {
  const kpId = event.detail?.kpId;
  if (!courseData || !kpId || !findKp(kpId)) return;
  highlightKp(kpId);
  if (event.detail.ask && !authInfo.guestMode && !$('input').value.trim()) {
    $('input').value = (eduLanguage() === 'en' ? 'Explain ' : '请帮我理解') + window.tc(findKp(kpId).title);
    resizeInput();
    $('input').focus();
  }
  const topic = [...document.querySelectorAll('.kp-item')].find(node => node.dataset.kpId === kpId);
  const chapter = topic?.closest('details');
  if (chapter) chapter.open = true;
  topic?.scrollIntoView?.({ block: 'nearest' });
});

// 重置会话 = 仅删除当前课程的会话（对话/进度/记忆），回到该课全新开始
$('resetBtn').addEventListener('click', async () => {
    $('settingsOverlay').classList.add('hidden');
  if (sending || switchingLock) return;
  const resetAns = await showConfirm(ui("确定清空当前课程《") + (courseData ? courseData.title : '') + ui("》的所有对话、学习进度与课程记忆？仅影响本课程。"), { title: window.t('titleReset'), okText: window.t('okClear') });
  if (!resetAns.ok) return;
  switchingLock = true;
  updateBusyUI();
  try {
    const r = await eduFetch(`/api/session/${encodeURIComponent(SESSION_ID)}`, { method: 'DELETE' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
  } catch (e) {
    alert(ui("重置失败：") + (e.message || ui("未知错误")));
    switchingLock = false;
    updateBusyUI();
    return;
  }
  $('messages').innerHTML = '';
  window.dispatchEvent(new CustomEvent('edu-course-reset', { detail: { courseId: courseData.id } }));
  localStorage.removeItem(`eduowl_conversation:${UID}@${courseData.id}`);
  SESSION_ID = sessionIdFor(courseData.id);
  try {
    await loadCourseIntoUI(courseData && courseData.id);
  } catch (e) {
    console.error(ui("[reset] 重新加载失败:"), e);
    location.reload();
  } finally {
    switchingLock = false;
    updateBusyUI();
  }
});

function closeRailPopovers() {
  $('accountPopover')?.classList.add('hidden');
  $('userChip')?.setAttribute('aria-expanded', 'false');
  $('courseMenuPopover')?.classList.add('hidden');
  $('courseMenuBtn')?.setAttribute('aria-expanded', 'false');
}

$('userChip').addEventListener('click', (e) => {
  e.stopPropagation();
  const pop = $('accountPopover');
  if (!pop) return openProfileCard(false);
  const willOpen = pop.classList.contains('hidden');
  closeRailPopovers();
  if (willOpen) {
    pop.classList.remove('hidden');
    $('userChip').setAttribute('aria-expanded', 'true');
  }
});
$('openProfileBtn')?.addEventListener('click', () => { closeRailPopovers(); loadProfile().then(() => openProfileCard(false)); });
$('resetPortraitBtn')?.addEventListener('click', async () => {
  try {
    const res = await eduFetch('/api/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uid: UID, resetPortrait: true }),
    });
    const d = await res.json();
    if (!d.ok) throw new Error(d.error || ui('重置失败'));
    myProfile = d.profile;
    myPortraitSummary = d.portraitSummary || null;
    renderPortraitInsight();
    showGlobalAlert('ok', ui('已清空系统实时识别的特征，保留你的手动偏好设置。'), { autoHideMs: 3500 });
  } catch (e) {
    showGlobalAlert('error', ui('重置实时画像失败：') + e.message, { autoHideMs: 4500 });
  }
});
$('accountModelBtn')?.addEventListener('click', () => { closeRailPopovers(); openLlmCard(); });
$('accountManageCoursesBtn')?.addEventListener('click', () => { closeRailPopovers(); window.EduCourseManager?.open(); });
$('settingsBtn')?.addEventListener('click', closeRailPopovers);
$('tutorialBtn')?.addEventListener('click', closeRailPopovers);
$('accountLogoutBtn')?.addEventListener('click', async () => {
  closeRailPopovers();
  try { await eduFetch('/api/auth/logout', { method: 'POST' }); } catch (_) {}
  if (authInfo.authMode === 'local') {
    const fallbackLocal = localStorage.getItem('edupilot_local_uid') || ('demo-' + Date.now());
    localStorage.setItem('eduowl_uid', fallbackLocal);
    location.href = '/';
    return;
  }
  localStorage.removeItem('eduowl_uid');
  location.href = '/login.html';
});
$('accountSyncBtn')?.addEventListener('click', () => {
  closeRailPopovers();
  window.openEduSettings?.(true);
  window.selectSettingsTab?.('sync');
});
$('accountSyncNowBtn')?.addEventListener('click', async () => {
  closeRailPopovers();
  const r = await window.EduCloudSync?.syncNow();
  if (r?.ok) showGlobalAlert('ok', ui('云端双向同步已完成。'), { autoHideMs: 2800 });
});
$('syncStatusPill')?.addEventListener('click', () => {
  const st = window.EduCloudSync?.getState();
  if (st?.status === 'conflict') {
    openConflictModal();
    return;
  }
  window.openEduSettings?.(true);
  window.selectSettingsTab?.('sync');
});
let pendingMergeDetail = null;
$('guestMergeDismissBtn')?.addEventListener('click', () => {
  if (pendingMergeDetail?.kind === 'local' && authInfo.user?.uid) {
    localStorage.setItem(`edupilot_local_adopted:${authInfo.user.uid}`, 'dismissed');
  }
  $('guestMergeBar')?.classList.add('hidden');
});
$('guestMergeConfirmBtn')?.addEventListener('click', async () => {
  const btn = $('guestMergeConfirmBtn');
  if (btn) btn.disabled = true;
  const res = pendingMergeDetail?.kind === 'local'
    ? await window.EduCloudSync?.adoptLocalData(pendingMergeDetail.localUid)
    : await window.EduCloudSync?.mergeGuestData();
  $('guestMergeBar')?.classList.add('hidden');
  if (res?.ok) {
    showGlobalAlert('ok', ui('已将本地学习记录安全合并到云端账号。'), { autoHideMs: 4000 });
    await loadProfile();
    await loadCourseIntoUI(currentCourseId()).catch(() => {});
  }
  if (btn) btn.disabled = false;
});
window.addEventListener('edu-guest-merge-available', (e) => {
  pendingMergeDetail = e.detail || { kind: 'guest' };
  const desc = $('guestMergeDesc');
  if (desc) {
    desc.textContent = pendingMergeDetail.kind === 'local'
      ? ui('是否将此前单机版中的本地学习记录合并并同步到当前云端账号？')
      : ui('是否将体验模式中的答题与笔记安全合并到当前云端账号？');
  }
  $('guestMergeBar')?.classList.remove('hidden');
});

function renderSyncStatusPill(detail) {
  const pill = $('syncStatusPill');
  const txt = $('syncStatusText');
  if (!pill || !txt) return;
  const st = detail || window.EduCloudSync?.getState() || { status: 'standalone' };
  pill.className = 'sync-status-pill is-' + (st.status || 'standalone');
  const labels = {
    standalone: ui('单机模式 · 登录云同步'),
    guest: ui('体验模式 · 未登录'),
    synced: ui('云端已同步'),
    syncing: ui('正在双向同步…'),
    pending: `${ui('待同步')} · ${st.pendingCount || 0}`,
    offline: st.pendingCount ? `${ui('离线暂存')} · ${st.pendingCount}` : ui('离线模式'),
    conflict: `${ui('发现冲突')} · ${(st.conflicts || []).length}`,
    retrying: eduLanguage() === 'en' ? 'Reconnecting…' : '正在重连…',
    error: ui('同步异常 · 点击查看'),
    auth_expired: ui('登录已失效 · 请重登'),
  };
  txt.textContent = labels[st.status] || labels.standalone;
  pill.title = st.lastSyncedAt
    ? `${txt.textContent}（${ui('上次同步：')}${new Date(st.lastSyncedAt).toLocaleTimeString()}）`
    : txt.textContent;
}
window.addEventListener('edu-sync-state', (e) => renderSyncStatusPill(e.detail));

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function conflictSummaryText(side) {
  if (side == null) return ui('（该端已删除）');
  if (typeof side.text === 'string') return side.text;
  if (typeof side.note === 'string') return side.note || ui('（空备注）');
  return JSON.stringify(side, null, 2);
}

async function openConflictModal() {
  const overlay = $('syncConflictOverlay');
  const list = $('syncConflictList');
  if (!overlay || !list) return;
  overlay.classList.remove('hidden');
  const conflicts = window.EduCloudSync?.getState()?.conflicts || [];
  list.replaceChildren();
  if (!conflicts.length) {
    const empty = document.createElement('p');
    empty.className = 'llm-note';
    empty.textContent = ui('当前没有待处理的离线冲突。');
    list.appendChild(empty);
    return;
  }
  for (const c of conflicts) {
    const card = document.createElement('div');
    card.className = 'conflict-item';
    const head = document.createElement('div');
    head.className = 'conflict-item-head';
    head.innerHTML = `<span>${escapeHtml(c.entityType)} · ${escapeHtml(c.entityKey)}</span><span>${escapeHtml(c.reason || '')}</span>`;
    const diff = document.createElement('div');
    diff.className = 'conflict-diff';
    const localBox = document.createElement('div');
    localBox.className = 'conflict-side';
    localBox.innerHTML = `<h4>${escapeHtml(ui('本地版本'))}</h4>`;
    const localPre = document.createElement('pre');
    localPre.textContent = conflictSummaryText(c.local);
    localBox.appendChild(localPre);

    const remoteBox = document.createElement('div');
    remoteBox.className = 'conflict-side';
    remoteBox.innerHTML = `<h4>${escapeHtml(ui('云端版本'))}</h4>`;
    const remotePre = document.createElement('pre');
    remotePre.textContent = conflictSummaryText(c.remote);
    remoteBox.appendChild(remotePre);

    diff.append(localBox, remoteBox);
    const actions = document.createElement('div');
    actions.className = 'conflict-actions';
    for (const [strategy, label] of [['keep_local', ui('保留本地')], ['keep_remote', ui('采用云端')], ['merge_both', ui('合并双方')]]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = strategy === 'merge_both' ? 'btn-primary tiny' : 'btn-ghost tiny';
      b.textContent = label;
      b.addEventListener('click', async () => {
        b.disabled = true;
        const r = await window.EduCloudSync?.resolveConflict(c.id, strategy);
        if (r?.ok) {
          await openConflictModal();
          await window.refreshSyncSettingsPanel?.();
        } else {
          alert(r?.error || ui('解决冲突失败'));
          b.disabled = false;
        }
      });
      actions.appendChild(b);
    }
    card.append(head, diff, actions);
    const customWrap = document.createElement('div');
    customWrap.style.cssText = 'display:flex;flex-direction:column;gap:6px;margin-top:4px;';
    const customInput = document.createElement('textarea');
    customInput.className = 'llm-input';
    customInput.rows = 3;
    customInput.style.cssText = 'width:100%;font-size:12px;padding:7px 9px;';
    customInput.value = conflictSummaryText(c.combinedPreview || c.local);
    const customBtn = document.createElement('button');
    customBtn.type = 'button';
    customBtn.className = 'btn-ghost tiny';
    customBtn.style.alignSelf = 'flex-start';
    customBtn.textContent = ui('保存自定义合并');
    customBtn.addEventListener('click', async () => {
      customBtn.disabled = true;
      const baseObj = (c.remote && typeof c.remote === 'object') ? c.remote : ((c.local && typeof c.local === 'object') ? c.local : {});
      const customPayload = c.entityType === 'knowledge_link'
        ? { ...baseObj, note: customInput.value, updatedAt: Date.now() }
        : { ...baseObj, text: customInput.value, updatedAt: Date.now() };
      const r = await window.EduCloudSync?.resolveConflict(c.id, 'custom', customPayload);
      if (r?.ok) {
        await openConflictModal();
        await window.refreshSyncSettingsPanel?.();
      } else {
        alert(r?.error || ui('保存自定义合并失败'));
        customBtn.disabled = false;
      }
    });
    customWrap.append(customInput, customBtn);
    card.appendChild(customWrap);
    list.appendChild(card);
  }
}

$('conflictCloseBtn')?.addEventListener('click', () => $('syncConflictOverlay')?.classList.add('hidden'));
$('syncConflictOverlay')?.addEventListener('click', (e) => {
  if (e.target.id === 'syncConflictOverlay') $('syncConflictOverlay')?.classList.add('hidden');
});

async function refreshSyncSettingsPanel() {
  const guestPanel = $('syncGuestPrompt');
  const authedPanel = $('syncAuthedPanel');
  if (!guestPanel || !authedPanel) return;
  const st = window.EduCloudSync?.getState() || { enabled: false };
  guestPanel.classList.toggle('hidden', !!st.enabled);
  authedPanel.classList.toggle('hidden', !st.enabled);
  if (!st.enabled) {
    const titleEl = $('syncGuestTitle');
    const descEl = $('syncGuestDesc');
    if (st.standaloneMode) {
      if (titleEl) titleEl.textContent = ui('登录后解锁双向增量云同步');
      if (descEl) descEl.textContent = ui('当前处于单机模式，所有本地学习与模型配置均可正常使用；登录账号后可自动开启双向增量云同步、离线冲突合并与设备安全管理。');
    } else {
      if (titleEl) titleEl.textContent = ui('登录后解锁双向增量云同步');
      if (descEl) descEl.textContent = ui('当前处于免登录体验模式，不享有云同步与跨端冲突合并能力。登录账号后可自动同步学习进度、知识图谱笔记与对话记录，并管理在线设备。');
    }
    return;
  }

  await window.EduCloudSync?.refreshStatusMeta().catch(() => {});
  const cur = window.EduCloudSync?.getState() || st;
  $('syncMetricCursor').textContent = String(cur.cursor || 0);
  $('syncMetricPending').textContent = String(cur.pendingCount || 0);
  $('syncMetricEntities').textContent = String(cur.entityCount || 0);
  $('syncMetricQuota').textContent = `${formatBytes(cur.usedBytes)} / ${formatBytes(cur.quotaBytes)}`;
  $('syncOverviewMeta').textContent = cur.lastSyncedAt
    ? `${ui('上次同步：')}${new Date(cur.lastSyncedAt).toLocaleString()} · ${ui('设备：')}${window.EduCloudSync.getDeviceName()}`
    : ui('尚未完成首次云同步');

  if (cur.status === 'error') $('syncOverviewMeta').textContent += ' · ' + cur.lastError;
  const conflicts = cur.conflicts || [];
  $('syncConflictAlert')?.classList.toggle('hidden', conflicts.length === 0);
  if (conflicts.length) {
    $('syncConflictBannerText').textContent = `${ui('检测到')} ${conflicts.length} ${ui('处离线编辑冲突，需确认保留版本。')}`;
  }

  try {
    const sec = await window.EduCloudSync.loadSecurityOverview();
    const devList = $('securityDevicesList');
    if (devList) {
      devList.replaceChildren();
      for (const s of sec.sessions || []) {
        const row = document.createElement('div');
        row.className = 'security-device-row';
        const meta = document.createElement('div');
        meta.className = 'security-device-meta';
        meta.innerHTML = `<strong>${escapeHtml(s.deviceName)}${s.isCurrent ? ` (${escapeHtml(ui('当前设备'))})` : ''}</strong>`
          + `<span>${escapeHtml(s.ipMasked || 'Local')} · ${escapeHtml(new Date(s.lastSeenAt).toLocaleString())}</span>`;
        row.appendChild(meta);
        if (!s.isCurrent) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn-ghost tiny';
          btn.textContent = ui('下线');
          btn.addEventListener('click', async () => {
            btn.disabled = true;
            await window.EduCloudSync.revokeSession({ sessionId: s.sessionId }).catch(() => {});
            await refreshSyncSettingsPanel();
          });
          row.appendChild(btn);
        }
        devList.appendChild(row);
      }
    }
    const auditList = $('securityAuditList');
    if (auditList) {
      auditList.replaceChildren();
      const actions = {
        login_success: '登录成功', login_failed: '登录失败', login_locked: '登录已锁定', oauth_login: '第三方登录',
        account_registered: '注册账号', password_changed: '已修改密码', password_reset: '已重置密码',
        password_change_denied: '修改密码失败', session_revoked: '设备下线', sessions_revoked_bulk: '多台设备下线',
        sync_conflict_resolved: '同步冲突已解决', sync_backup_imported: '已导入备份', sync_local_adopted: '已导入本地数据',
      };
      for (const log of (sec.auditLogs || []).slice(0, 12)) {
        const item = document.createElement('div');
        item.className = 'security-audit-item';
        const left = document.createElement('span');
        const action = (eduLanguage() !== 'en' && actions[log.action]) || log.action.replaceAll('_', ' ');
        left.textContent = action + (log.detail && !log.detail.startsWith('sid=') ? ' · ' + log.detail : '');
        const right = document.createElement('span');
        right.textContent = `${log.ipMasked || ''} ${new Date(log.createdAt).toLocaleString()}`.trim();
        item.append(left, right);
        auditList.appendChild(item);
      }
    }
  } catch (_) {}
}
window.refreshSyncSettingsPanel = refreshSyncSettingsPanel;

$('syncNowBtn')?.addEventListener('click', async () => {
  const btn = $('syncNowBtn');
  if (btn) btn.disabled = true;
  await window.EduCloudSync?.syncNow();
  await refreshSyncSettingsPanel();
  if (btn) btn.disabled = false;
});
$('openConflictsBtn')?.addEventListener('click', openConflictModal);
$('syncExportBtn')?.addEventListener('click', async () => {
  const statusEl = $('syncBackupStatus');
  try {
    const bundle = await window.EduCloudSync.exportBackup();
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `edupilot-cloud-sync-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (statusEl) statusEl.textContent = `${ui('已导出')} ${bundle.entityCount} ${ui('条校验同步备份。')}`;
  } catch (e) {
    if (statusEl) statusEl.textContent = e.message || ui('导出失败');
  }
});
$('syncImportBtn')?.addEventListener('click', () => $('syncImportFile')?.click());
$('syncImportFile')?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  const statusEl = $('syncBackupStatus');
  try {
    const text = await file.text();
    const bundle = JSON.parse(text);
    const res = await window.EduCloudSync.importBackup(bundle, 'merge');
    if (statusEl) statusEl.textContent = `${ui('已导入合并')} ${res.imported}/${res.total} ${ui('条记录。')}`;
    await refreshSyncSettingsPanel();
  } catch (err) {
    if (statusEl) statusEl.textContent = err.message || ui('导入失败');
  }
});
$('revokeOtherSessionsBtn')?.addEventListener('click', async () => {
  const btn = $('revokeOtherSessionsBtn');
  if (btn) btn.disabled = true;
  await window.EduCloudSync?.revokeSession({ allOthers: true }).catch(() => {});
  await refreshSyncSettingsPanel();
  if (btn) btn.disabled = false;
});
$('changePasswordForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const msgEl = $('changePasswordMsg');
  const btn = $('changePasswordBtn');
  if (btn) btn.disabled = true;
  try {
    await window.EduCloudSync.changePassword($('curPasswordInput').value, $('newPasswordInput').value);
    $('curPasswordInput').value = '';
    $('newPasswordInput').value = '';
    if (msgEl) {
      msgEl.textContent = ui('密码已更新，其他已登录设备已自动下线。');
      msgEl.classList.remove('hidden');
    }
    await refreshSyncSettingsPanel();
  } catch (err) {
    if (msgEl) {
      msgEl.textContent = err.message || ui('更新密码失败');
      msgEl.classList.remove('hidden');
    }
  } finally {
    if (btn) btn.disabled = false;
  }
});
$('topUploadLink')?.addEventListener('click', closeRailPopovers);
$('courseMenuBtn')?.addEventListener('click', (e) => {
  e.stopPropagation();
  const pop = $('courseMenuPopover');
  if (!pop) return;
  const willOpen = pop.classList.contains('hidden');
  closeRailPopovers();
  if (willOpen) {
    pop.classList.remove('hidden');
    $('courseMenuBtn').setAttribute('aria-expanded', 'true');
  }
});
$('courseMenuPopover')?.addEventListener('click', () => closeRailPopovers());
$('mobileMenuBtn')?.addEventListener('click', () => setSidebar(true, false, true));
$('mobileAvatarBtn')?.addEventListener('click', () => openProfileCard(false));
$('nicknameInput').addEventListener('input', updateProfilePreview);
$('avatarUploadBtn')?.addEventListener('click', () => $('avatarFileInput')?.click());
$('avatarFileInput')?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    selectedAvatar = await compressAvatarFile(file);
    $('avatarGrid')?.querySelectorAll('.selected').forEach(x => x.classList.remove('selected'));
    updateProfilePreview();
  } catch (err) {
    alert(err.message || ui('头像处理失败'));
  }
});
$('homeManageCourses').addEventListener('click', () => window.EduCourseManager?.open());
$('composerModelBtn').addEventListener('click', (e) => { e.stopPropagation(); openModelPopover(); });
$('modelPopoverManageBtn')?.addEventListener('click', () => { closeModelPopover(); openLlmCard(); });
document.addEventListener('click', (e) => {
  if (!$('modelQuickPopover')?.classList.contains('hidden') && !e.target.closest('.composer-model-wrap')) closeModelPopover();
  if (!$('accountPopover')?.classList.contains('hidden') && !e.target.closest('.account-menu-wrap')) closeRailPopovers();
  if (!$('courseMenuPopover')?.classList.contains('hidden') && !e.target.closest('.course-menu-wrap')) closeRailPopovers();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeRailPopovers(); closeModelPopover(); }
});
$('thinkingToggle').addEventListener('click', () => {
  localStorage.setItem(thinkingKey(), thinkingChoice() ? 'off' : 'on');
  renderThinkingToggle();
});
$('settingsProfileBtn').addEventListener('click', () => {
  profileReturnToSettings = true;
  $('settingsOverlay').classList.add('hidden');
  openProfileCard(false);
});

window.addEventListener('edu-language-change', async () => {
  renderUserChip();
  renderLlmChip({ mode: modelReady ? 'api' : 'unconfigured', model: _llmConfig.model });
  renderWebToggle();
  renderPendingFiles();
  renderWebSettings(webConfigState);
  for (const [buttonId, inputId] of [['llmKeyToggle', 'llmApiKey']]) {
    $(buttonId).textContent = ui($(inputId).type === 'password' ? '显示' : '隐藏');
  }
  if (!$('welcomeOverlay').classList.contains('hidden')) {
    $('welcomeTitle').textContent = ui('个人资料与学习画像');
    $('welcomeSub').textContent = ui('画像会实时注入智能体提示词，决定讲解深度、语气与排版方式。');
    $('saveProfileBtn').textContent = ui('保存资料与画像');
    renderPortraitInsight();
  }
  if (!$('llmOverlay').classList.contains('hidden')) {
    for (const option of $('llmProvider').options) {
      const preset = _llmProviders.find(provider => provider.id === option.value);
      if (preset) option.textContent = ui(preset.name);
    }
    renderProviderRail();
    renderModelOptions(_llmModelOptions, selectedLlmModel());
    renderLlmKeyHint();
  }
  if (courseData) {
    renderSidebar();
    renderQuickChips();
    await refreshSidebarProgress();
    await loadCourses(courseData.id);
    renderQuickChips();
    if (learning?.currentKpId) highlightKp(learning.currentKpId);
    else $('nowLabel').textContent = ui('当前课程：') + window.tc(courseData.title);
    if ($('messages').querySelector('.conversation-welcome')) renderConversationWelcome();
    loadConversations().catch(() => {});
  }
  updateBusyUI();
});
$('saveProfileBtn').addEventListener('click', saveProfile);
$('skipProfileBtn').addEventListener('click', closeProfileCard);
$('closeProfileBtn').addEventListener('click', closeProfileCard);
$('nicknameInput').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) saveProfile(); });

// 艾宾浩斯：待复习条「开始复习」→ 提问第一个到期知识点
$('dueReviewBtn').addEventListener('click', startDueReview);
$('quizResumeBtn').addEventListener('click', resumeQuiz);
init();

window.renderSidebarFromData = function() {
  if (!window.courseData) return;
  $('courseTitle').textContent = window.tc(window.courseData.title);
};

/* ============ 划词局部追问 · 右侧独立临时对话框（不打断左侧主进程） ============ */
const sideAskState = {
  open: false,
  busy: false,
  selectedText: '',
  contextText: '',
  history: [],
  controller: null,
};

function hideSelectionPill() {
  $('selectionAskPill')?.classList.add('hidden');
}

function updateSelectionPill() {
  const pill = $('selectionAskPill');
  const box = $('messages');
  if (!pill || !box || box.offsetParent === null) { hideSelectionPill(); return; }
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) { hideSelectionPill(); return; }
  const text = String(sel.toString() || '').trim().replace(/\s+/g, ' ');
  if (text.length < 2 || text.length > 600) { hideSelectionPill(); return; }

  const range = sel.getRangeAt(0);
  const anchorEl = range.commonAncestorContainer.nodeType === 1
    ? range.commonAncestorContainer
    : range.commonAncestorContainer.parentElement;
  if (!anchorEl || anchorEl.closest('.msg-inline-editor, textarea, input')) { hideSelectionPill(); return; }
  const bubble = anchorEl.closest('#messages .msg .bubble');
  if (!bubble) { hideSelectionPill(); return; }

  const rect = range.getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0)) { hideSelectionPill(); return; }
  const cx = Math.min(window.innerWidth - 78, Math.max(78, rect.left + rect.width / 2));
  const top = Math.max(44, rect.top - 8);
  pill.style.left = `${Math.round(cx)}px`;
  pill.style.top = `${Math.round(top)}px`;
  pill.dataset.selected = text;
  pill.dataset.context = String(bubble.textContent || '').trim().slice(0, 1400);
  pill.classList.remove('hidden');
}

function renderSideAskEmpty() {
  const host = $('sideAskMessages');
  if (!host) return;
  const empty = document.createElement('div');
  empty.className = 'side-ask-empty';
  empty.textContent = ui('点选上方快捷维度或直接输入追问。本面板完全独立于左侧正式对话与学习进度。');
  host.replaceChildren(empty);
}

function openSideAskDrawer(selectedText, contextText = '') {
  const drawer = $('sideAskDrawer');
  if (!drawer) return;
  const cleanSel = String(selectedText || '').trim().slice(0, 1200);
  if (cleanSel && cleanSel !== sideAskState.selectedText) {
    sideAskState.controller?.abort();
    sideAskState.busy = false;
    sideAskState.selectedText = cleanSel;
    sideAskState.contextText = String(contextText || '').trim().slice(0, 1600);
    sideAskState.history = [];
    if ($('sideAskQuoteText')) $('sideAskQuoteText').textContent = cleanSel;
    renderSideAskEmpty();
  }
  sideAskState.open = true;
  drawer.classList.remove('hidden');
  hideSelectionPill();
  updateSideAskControls();
  $('sideAskInput')?.focus();
}

function closeSideAskDrawer() {
  sideAskState.controller?.abort();
  sideAskState.busy = false;
  sideAskState.open = false;
  $('sideAskDrawer')?.classList.add('hidden');
}

function updateSideAskControls() {
  const busy = sideAskState.busy;
  if ($('sideAskSendBtn')) $('sideAskSendBtn').disabled = busy;
  document.querySelectorAll('.side-ask-chip').forEach((b) => { b.disabled = busy; });
}

function appendSideAskMsg(role, content = '') {
  const host = $('sideAskMessages');
  if (!host) return null;
  host.querySelector('.side-ask-empty')?.remove();
  const item = document.createElement('div');
  item.className = `side-ask-msg ${role === 'user' ? 'is-user' : 'is-bot'}`;
  if (role === 'user') item.textContent = content;
  else item.innerHTML = content ? renderMarkdown(content) : escapeHtml(ui('正在思考…'));
  host.appendChild(item);
  host.scrollTop = host.scrollHeight;
  return item;
}

async function sendSideAsk(questionText) {
  const q = String(questionText ?? $('sideAskInput')?.value ?? '').trim();
  if (!q || sideAskState.busy || !sideAskState.selectedText) return;
  if (!modelReady) { openLlmCard(); return; }
  if (!questionText && $('sideAskInput')) $('sideAskInput').value = '';

  appendSideAskMsg('user', q);
  const botEl = appendSideAskMsg('bot', '');
  sideAskState.busy = true;
  sideAskState.controller = new AbortController();
  updateSideAskControls();

  let fullReply = '';
  let reader;
  try {
    const res = await eduFetch('/api/chat/side-ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: SESSION_ID,
        selectedText: sideAskState.selectedText,
        contextText: sideAskState.contextText,
        question: q,
        history: sideAskState.history,
      }),
      signal: sideAskState.controller.signal,
    });
    if (!res.ok || !res.body) {
      let errData = {};
      try { errData = await res.json(); } catch (_) {}
      throw new Error(errData.error || ('HTTP ' + res.status));
    }
    reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalData = null;
    let streamError = null;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, '\n');
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop();
      for (const block of blocks) {
        const ev = parseSSEBlock(block);
        if (ev.type === 'delta') {
          fullReply += ev.data.text || '';
          if (botEl) {
            botEl.innerHTML = renderMarkdown(fullReply);
            const host = $('sideAskMessages');
            if (host) host.scrollTop = host.scrollHeight;
          }
        } else if (ev.type === 'done') {
          finalData = ev.data;
        } else if (ev.type === 'error') {
          streamError = ev.data.message || ui('局部追问失败');
        }
      }
    }
    if (streamError) throw new Error(streamError);
    fullReply = finalData?.reply || fullReply;
    if (botEl) botEl.innerHTML = renderMarkdown(fullReply || ui('（未收到回复，请重试）'));
    sideAskState.history.push({ role: 'user', content: q }, { role: 'assistant', content: fullReply });
    if (sideAskState.history.length > 10) sideAskState.history = sideAskState.history.slice(-10);
  } catch (err) {
    if (err.name === 'AbortError') return;
    if (botEl) botEl.textContent = ui('请求失败：') + (err.message || ui('未知错误'));
  } finally {
    if (reader) try { reader.releaseLock(); } catch (_) {}
    sideAskState.busy = false;
    updateSideAskControls();
  }
}

$('messages')?.addEventListener('mouseup', () => setTimeout(updateSelectionPill, 15));
$('messages')?.addEventListener('keyup', () => setTimeout(updateSelectionPill, 15));
$('messages')?.addEventListener('scroll', hideSelectionPill);
document.addEventListener('mousedown', (e) => {
  if (e.target.closest('#selectionAskPill')) return;
  if (!e.target.closest('#messages')) hideSelectionPill();
});
$('selectionAskPill')?.addEventListener('mousedown', (e) => {
  e.preventDefault(); // 保留选区直到点击生效
});
$('selectionAskPill')?.addEventListener('click', () => {
  const pill = $('selectionAskPill');
  const sel = pill?.dataset.selected || String(window.getSelection()?.toString() || '').trim();
  const ctx = pill?.dataset.context || '';
  if (sel) openSideAskDrawer(sel, ctx);
});
$('sideAskCloseBtn')?.addEventListener('click', closeSideAskDrawer);
$('sideAskClearBtn')?.addEventListener('click', () => {
  sideAskState.controller?.abort();
  sideAskState.busy = false;
  sideAskState.history = [];
  renderSideAskEmpty();
  updateSideAskControls();
});
$('sideAskSendBtn')?.addEventListener('click', () => sendSideAsk());
$('sideAskInput')?.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeSideAskDrawer(); return; }
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
    e.preventDefault();
    sendSideAsk();
  }
});
document.querySelectorAll('.side-ask-chip').forEach((chip) => {
  chip.addEventListener('click', () => sendSideAsk(chip.dataset.prompt || chip.textContent));
});
