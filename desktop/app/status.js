const $ = id => document.getElementById(id);
let latestState = null;

function showSetup(state) {
  $('statusView').hidden = true;
  $('setupView').hidden = false;
  if (!$('cloudUrlInput').value) {
    $('cloudUrlInput').value = state?.cloudUrl || 'https://edupilot.online';
  }
  $('connectError').hidden = true;
  $('connectCloudBtn').disabled = false;
  $('useLocalBtn').disabled = false;
  $('cloudUrlInput').focus();
}

function update(state) {
  latestState = state || {};
  if (state?.phase === 'setup') {
    showSetup(state);
    return;
  }
  $('setupView').hidden = true;
  $('statusView').hidden = false;
  const failed = state?.phase === 'failed';
  const isCloud = state?.mode === 'cloud';
  $('title').textContent = failed
    ? (isCloud ? '云端服务器暂时无法连接' : '本地工作台暂时无法连接')
    : state?.phase === 'recovering'
    ? '正在恢复连接'
    : (isCloud ? '正在连接云端学习空间' : '正在打开本地学习工作台');
  $('message').textContent = failed
    ? (isCloud ? `目标地址：${state.cloudUrl || '未填写'}` : '本地服务意外中断，请尝试重连或查看日志。')
    : state?.phase === 'recovering'
    ? '连接意外中断，正在自动恢复。'
    : (isCloud ? `正在校验 ${state.cloudUrl || ''} …` : '正在启动本地学习环境，请稍候。');
  $('errorBox').textContent = failed && state?.error ? state.error : '';
  $('errorBox').hidden = !(failed && state?.error);
  $('actions').hidden = !failed;
  $('switchModeFromFail').hidden = Boolean(state?.lockedByEnv);
  $('progress').hidden = failed;
  $('statusNote').textContent = isCloud
    ? '云端账号模式下，登录凭证安全保存在本机并自动连接云端注册与隔离空间。'
    : '本地单机模式下，教材、对话与学习进度仅保存在这台电脑上。';
}

window.edupilotDesktop.onState(update);
window.edupilotDesktop.state().then(update);

$('retry').onclick = () => window.edupilotDesktop.retry();
$('logs').onclick = () => window.edupilotDesktop.logs();
$('switchModeFromFail').onclick = () => showSetup(latestState);

async function handleCloudConnect() {
  const raw = $('cloudUrlInput').value.trim();
  const errBox = $('connectError');
  errBox.hidden = true;
  $('connectCloudBtn').disabled = true;
  $('useLocalBtn').disabled = true;
  $('connectCloudBtn').textContent = '正在校验并连接…';
  try {
    const res = await window.edupilotDesktop.connectCloud(raw);
    if (!res || !res.ok) {
      errBox.textContent = (res && res.error) || '连接云端服务器失败，请核对地址后重试';
      errBox.hidden = false;
      $('connectCloudBtn').disabled = false;
      $('useLocalBtn').disabled = false;
      $('connectCloudBtn').textContent = '连接云端并注册 / 登录';
    }
  } catch (e) {
    errBox.textContent = e?.message || '无法连接云端服务器';
    errBox.hidden = false;
    $('connectCloudBtn').disabled = false;
    $('useLocalBtn').disabled = false;
    $('connectCloudBtn').textContent = '连接云端并注册 / 登录';
  }
}

$('connectCloudBtn').onclick = handleCloudConnect;
$('cloudUrlInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handleCloudConnect();
});

$('useLocalBtn').onclick = async () => {
  $('connectCloudBtn').disabled = true;
  $('useLocalBtn').disabled = true;
  const res = await window.edupilotDesktop.useLocal().catch(() => ({ ok: false }));
  if (!res?.ok && !res?.relaunching) {
    $('connectCloudBtn').disabled = false;
    $('useLocalBtn').disabled = false;
  }
};
