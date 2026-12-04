/* EduPilot 品牌标识与轻盈浅色圆形用户头像渲染（8 套浅色预设 + 自定义本地照片） */
window.BRAND_SVG = '<img src="/logo-mark.png" alt="EduPilot" width="42" height="42" />';
window.USER_SVG = '<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><circle cx="16" cy="12" r="4.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8.5 25.5c1.2-4 4-6 7.5-6s6.3 2 7.5 6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';

window.EDU_AVATAR_PRESETS = [
  { id: 'mist', label: '浅雾', bg: '#f1f5f9', border: '#e2e8f0', fg: '#64748b', silhouette: true },
  { id: 'ice', label: '云蓝', bg: '#eff6ff', border: '#dbeafe', fg: '#2563eb' },
  { id: 'sage', label: '青岚', bg: '#ecfdf5', border: '#d1fae5', fg: '#059669' },
  { id: 'sand', label: '暖沙', bg: '#fffbeb', border: '#fef3c7', fg: '#b45309' },
  { id: 'rose', label: '浅樱', bg: '#fff1f2', border: '#ffe4e6', fg: '#e11d48' },
  { id: 'lavender', label: '淡紫', bg: '#f5f3ff', border: '#ede9fe', fg: '#7c3aed' },
  { id: 'slate', label: '浅灰', bg: '#f4f4f5', border: '#e4e4e7', fg: '#52525b' },
  { id: 'edupilot', label: 'EduPilot', bg: '#ffffff', border: '#e4e4e7', fg: '#18181b', logo: true },
];

const LEGACY_AVATAR_MAP = {
  ink: 'mist',
  cobalt: 'ice',
  emerald: 'sage',
  amber: 'sand',
  violet: 'lavender',
};

window.renderEduAvatarHtml = function (profile) {
  const raw = String(profile?.avatar || 'mist');
  const avatar = LEGACY_AVATAR_MAP[raw] || raw;
  const nick = String(profile?.nickname || '').trim();
  if (avatar.startsWith('data:image/')) {
    const safeSrc = avatar.replace(/"/g, '&quot;');
    return `<img src="${safeSrc}" alt="" class="edu-avatar-img" />`;
  }
  const preset = window.EDU_AVATAR_PRESETS.find(p => p.id === avatar) || window.EDU_AVATAR_PRESETS[0];
  if (preset.logo) {
    return `<span class="edu-avatar-swatch is-logo" style="background:${preset.bg};border-color:${preset.border}"><img src="/logo-mark.png" alt="EduPilot" class="edu-avatar-logo" /></span>`;
  }
  if (preset.silhouette || !nick) {
    return `<span class="edu-avatar-swatch" style="background:${preset.bg};border-color:${preset.border};color:${preset.fg}">${window.USER_SVG}</span>`;
  }
  const initial = [...nick][0].toUpperCase();
  const safeChar = initial.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<span class="edu-avatar-swatch" style="background:${preset.bg};border-color:${preset.border};color:${preset.fg}">${safeChar}</span>`;
};
