/**
 * server/mailer.js — 轻量级零依赖邮件发送服务（Resend HTTP API / 通用 SMTP / 开发控制台回退）
 * ----------------------------------------------------------------------------
 * 支持：
 *   - MAIL_PROVIDER=auto|resend|smtp|console
 *   - Resend HTTP API（RESEND_API_KEY）
 *   - 通用 SMTP 465 隐式 TLS / 587 STARTTLS（SMTP_HOST/SMTP_PORT/SMTP_SECURE/SMTP_USER/SMTP_PASS）
 *   - 兼容阿里云邮件推送、QQ/网易企业邮、Amazon SES SMTP
 */

const net = require('net');
const tls = require('tls');
const crypto = require('crypto');
const logger = require('./store/logger');

const SMTP_TIMEOUT_MS = 15000;

function resolveProvider() {
  const explicit = String(process.env.MAIL_PROVIDER || 'auto').trim().toLowerCase();
  if (explicit === 'resend' || explicit === 'smtp' || explicit === 'console') return explicit;
  if (String(process.env.RESEND_API_KEY || '').trim()) return 'resend';
  if (String(process.env.SMTP_HOST || '').trim()) return 'smtp';
  return 'console';
}

function defaultFrom(provider) {
  const raw = String(process.env.MAIL_FROM || '').trim();
  if (raw) return raw;
  const smtpUser = String(process.env.SMTP_USER || '').trim();
  if (provider === 'smtp' && smtpUser.includes('@')) return `EduPilot <${smtpUser}>`;
  return 'EduPilot <noreply@edupilot.local>';
}

function extractEmailAddress(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/<([^<>\s]+@[^<>\s]+)>/);
  if (m) return m[1];
  const bare = s.match(/[^\s<>]+@[^\s<>]+/);
  return bare ? bare[0] : s;
}

function getMailStatus() {
  const provider = resolveProvider();
  const host = String(process.env.SMTP_HOST || '').trim();
  const portRaw = Number(process.env.SMTP_PORT || 465);
  const port = Number.isFinite(portRaw) && portRaw > 0 ? portRaw : 465;
  const from = defaultFrom(provider);
  const configured = (provider === 'resend' && !!String(process.env.RESEND_API_KEY || '').trim())
    || (provider === 'smtp' && !!host);
  return {
    configured,
    provider,
    from,
    host: provider === 'smtp' ? host : '',
    port: provider === 'smtp' ? port : null,
  };
}

function canSend(isCloud) {
  const status = getMailStatus();
  if (status.configured) return true;
  if (!isCloud) return true;
  if (process.env.EDUPILOT_TEST_MODE === '1' || process.env.MAIL_ALLOW_CONSOLE === '1') return true;
  return false;
}

function encodeHeaderUtf8(text) {
  const s = String(text || '');
  if (/^[\x20-\x7e]*$/.test(s)) return s;
  return `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`;
}

function formatAddressHeader(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/^(.*?)<([^<>\s]+@[^<>\s]+)>$/);
  if (!m) return s;
  const name = m[1].trim().replace(/^["']|["']$/g, '');
  const addr = m[2].trim();
  if (!name) return `<${addr}>`;
  return `${encodeHeaderUtf8(name)} <${addr}>`;
}

function wrapBase64(str) {
  const b64 = Buffer.from(String(str || ''), 'utf8').toString('base64');
  return b64.replace(/.{1,76}/g, '$&\r\n').replace(/\r\n$/, '');
}

function buildMimeMessage({ from, to, subject, text, html }) {
  const boundary = `edupilot_${crypto.randomBytes(12).toString('hex')}`;
  const fromAddr = extractEmailAddress(from);
  const domain = (fromAddr.split('@')[1] || 'edupilot.local').replace(/[^a-zA-Z0-9.-]/g, '') || 'edupilot.local';
  const msgId = `<${Date.now()}.${crypto.randomBytes(8).toString('hex')}@${domain}>`;
  const headers = [
    `From: ${formatAddressHeader(from)}`,
    `To: ${formatAddressHeader(to)}`,
    `Subject: ${encodeHeaderUtf8(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: ${msgId}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];
  const parts = [
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(text),
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(html),
    `--${boundary}--`,
  ];
  return `${headers.join('\r\n')}\r\n\r\n${parts.join('\r\n')}\r\n`;
}

function createSmtpSession(socket) {
  let buffer = '';
  let closed = false;
  let fatalError = null;
  const lineQueue = [];
  const waiters = [];

  function failAll(err) {
    if (!fatalError) fatalError = err;
    while (waiters.length) {
      const w = waiters.shift();
      w.reject(err);
    }
  }

  function flushWaiters() {
    while (waiters.length && lineQueue.length) {
      const w = waiters.shift();
      w.resolve(lineQueue.shift());
    }
  }

  function attach(sock) {
    sock.setEncoding('utf8');
    sock.setTimeout(SMTP_TIMEOUT_MS);
    sock.on('data', (chunk) => {
      buffer += chunk;
      let idx;
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx).replace(/\r$/, '');
        buffer = buffer.slice(idx + 1);
        lineQueue.push(line);
      }
      flushWaiters();
    });
    sock.on('timeout', () => {
      failAll(new Error('SMTP 连接超时'));
      try { sock.destroy(); } catch (_) {}
    });
    sock.on('error', (err) => {
      failAll(err);
    });
    sock.on('close', () => {
      closed = true;
      failAll(new Error('SMTP 连接已关闭'));
    });
  }

  attach(socket);

  function nextLine() {
    if (lineQueue.length) return Promise.resolve(lineQueue.shift());
    if (fatalError) return Promise.reject(fatalError);
    if (closed) return Promise.reject(new Error('SMTP 连接已提前关闭'));
    return new Promise((resolve, reject) => waiters.push({ resolve, reject }));
  }

  async function readResponse() {
    const lines = [];
    while (true) {
      const line = await nextLine();
      lines.push(line);
      const m = line.match(/^(\d{3})([ -])(.*)$/);
      if (!m) throw new Error(`无效的 SMTP 响应: ${line}`);
      if (m[2] === ' ') {
        return { code: Number(m[1]), lines, text: lines.join('\n') };
      }
    }
  }

  async function command(cmd, expectedCodes) {
    if (fatalError) throw fatalError;
    await new Promise((resolve, reject) => {
      socket.write(`${cmd}\r\n`, 'utf8', (err) => (err ? reject(err) : resolve()));
    });
    const res = await readResponse();
    if (expectedCodes && !expectedCodes.includes(res.code)) {
      throw new Error(`SMTP 命令失败 (${res.code}): ${res.lines[res.lines.length - 1]}`);
    }
    return res;
  }

  function swapSocket(newSocket) {
    socket.removeAllListeners('data');
    socket.removeAllListeners('timeout');
    socket.removeAllListeners('error');
    socket.removeAllListeners('close');
    buffer = '';
    lineQueue.length = 0;
    socket = newSocket;
    attach(socket);
  }

  function close() {
    try { socket.end(); } catch (_) {}
  }

  return { readResponse, command, swapSocket, writeRaw: (raw) => new Promise((resolve, reject) => socket.write(raw, 'utf8', (e) => (e ? reject(e) : resolve()))), close };
}

async function sendViaResend({ from, to, subject, text, html }) {
  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) throw new Error('未配置 RESEND_API_KEY');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [extractEmailAddress(to)],
      subject,
      text,
      html,
    }),
    signal: AbortSignal.timeout(SMTP_TIMEOUT_MS),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `Resend 请求失败 (HTTP ${res.status})`);
  }
  return { ok: true, provider: 'resend', id: data.id || null };
}

function resolveSmtpSecure(port) {
  const raw = String(process.env.SMTP_SECURE || '').trim().toLowerCase();
  if (raw === '1' || raw === 'true') return true;
  if (raw === '0' || raw === 'false') return false;
  return port === 465;
}

async function sendViaSmtp({ from, to, subject, text, html }) {
  const host = String(process.env.SMTP_HOST || '').trim();
  if (!host) throw new Error('未配置 SMTP_HOST');
  const portRaw = Number(process.env.SMTP_PORT || 465);
  const port = Number.isFinite(portRaw) && portRaw > 0 ? portRaw : 465;
  const implicitTls = resolveSmtpSecure(port);
  const user = String(process.env.SMTP_USER || '').trim();
  const pass = String(process.env.SMTP_PASS || '');
  const heloHost = String(process.env.SMTP_HELO_HOST || 'edupilot.local').trim() || 'edupilot.local';

  let rawSocket = await new Promise((resolve, reject) => {
    const onErr = (err) => reject(err);
    const sock = implicitTls
      ? tls.connect({ host, port, servername: host }, () => { sock.off('error', onErr); resolve(sock); })
      : net.createConnection({ host, port }, () => { sock.off('error', onErr); resolve(sock); });
    sock.setTimeout(SMTP_TIMEOUT_MS, () => {
      sock.destroy(new Error('SMTP 握手超时'));
    });
    sock.once('error', onErr);
  });

  const smtp = createSmtpSession(rawSocket);
  try {
    const greet = await smtp.readResponse();
    if (greet.code !== 220) throw new Error(`SMTP 欢迎响应异常 (${greet.code})`);
    let ehlo = await smtp.command(`EHLO ${heloHost}`, [250]);

    const advertisesStartTls = ehlo.lines.some((l) => /\bSTARTTLS\b/i.test(l));
    const requireStartTls = !!user || String(process.env.SMTP_REQUIRE_TLS || '') === '1';
    if (!implicitTls && (advertisesStartTls || requireStartTls)) {
      await smtp.command('STARTTLS', [220]);
      const tlsSock = await new Promise((resolve, reject) => {
        const upgraded = tls.connect({ socket: rawSocket, servername: host }, () => resolve(upgraded));
        upgraded.once('error', reject);
      });
      rawSocket = tlsSock;
      smtp.swapSocket(tlsSock);
      ehlo = await smtp.command(`EHLO ${heloHost}`, [250]);
    }

    if (user) {
      const authLine = ehlo.lines.find((l) => /\bAUTH\b/i.test(l)) || '';
      const supportsLogin = !authLine || /\bLOGIN\b/i.test(authLine);
      if (supportsLogin) {
        await smtp.command('AUTH LOGIN', [334]);
        await smtp.command(Buffer.from(user, 'utf8').toString('base64'), [334]);
        await smtp.command(Buffer.from(pass, 'utf8').toString('base64'), [235]);
      } else {
        const plain = Buffer.from(`\0${user}\0${pass}`, 'utf8').toString('base64');
        await smtp.command(`AUTH PLAIN ${plain}`, [235]);
      }
    }

    const fromAddr = extractEmailAddress(from);
    const toAddr = extractEmailAddress(to);
    await smtp.command(`MAIL FROM:<${fromAddr}>`, [250]);
    await smtp.command(`RCPT TO:<${toAddr}>`, [250, 251]);
    await smtp.command('DATA', [354]);

    const rawMime = buildMimeMessage({ from, to, subject, text, html });
    const stuffed = rawMime.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');
    await smtp.writeRaw(`${stuffed}\r\n.\r\n`);
    const dataRes = await smtp.readResponse();
    if (dataRes.code !== 250) throw new Error(`SMTP 正文投递失败 (${dataRes.code})`);
    try { await smtp.command('QUIT', [221]); } catch (_) {}
    return { ok: true, provider: 'smtp' };
  } finally {
    smtp.close();
  }
}

async function sendMail({ to, subject, text, html } = {}) {
  const status = getMailStatus();
  const from = status.from;
  if (status.provider === 'resend') {
    return sendViaResend({ from, to, subject, text, html });
  }
  if (status.provider === 'smtp') {
    return sendViaSmtp({ from, to, subject, text, html });
  }
  logger.info('mail_console', `开发模式模拟发送邮件至 ${extractEmailAddress(to)}：${subject}`);
  return { ok: true, provider: 'console' };
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function sendVerificationEmail({ to, code, ttlMinutes = 10, purpose = 'register' } = {}) {
  const cleanCode = String(code || '').trim();
  const isReset = purpose === 'reset_password';
  const subject = isReset ? `EduPilot 重置密码验证码：${cleanCode}` : `EduPilot 注册验证码：${cleanCode}`;
  const actionLine = isReset
    ? `你正在重置 EduPilot 账号密码，邮箱验证码为：${cleanCode}`
    : `你正在注册 EduPilot 学习账号，邮箱验证码为：${cleanCode}`;
  const htmlActionLine = isReset
    ? '你正在重置 EduPilot 账号密码，请填写以下 6 位邮箱验证码：'
    : '你正在注册 EduPilot 学习账号，请填写以下 6 位邮箱验证码：';
  const text = [
    '你好，',
    '',
    actionLine,
    `该验证码将在 ${ttlMinutes} 分钟后失效，请勿向他人泄露。`,
    '',
    '如果这不是你本人的操作，请直接忽略本邮件。',
  ].join('\n');
  const html = `
<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC',sans-serif;max-width:480px;margin:24px auto;padding:24px;border:1px solid #e4e4e7;border-radius:6px;background:#ffffff;color:#111111;">
  <div style="font-size:14px;font-weight:650;letter-spacing:-0.2px;margin-bottom:14px;">EduPilot</div>
  <p style="font-size:14px;line-height:1.6;color:#27272a;margin:0 0 16px;">${htmlActionLine}</p>
  <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:28px;font-weight:700;letter-spacing:6px;padding:14px 18px;background:#fafafa;border:1px solid #e4e4e7;border-radius:4px;text-align:center;color:#111111;margin:0 0 16px;">${escapeHtml(cleanCode)}</div>
  <p style="font-size:12.5px;line-height:1.6;color:#71717a;margin:0;">验证码 ${Number(ttlMinutes) || 10} 分钟内有效，仅限本次操作使用。如非本人操作，请忽略此邮件。</p>
</div>`.trim();

  const status = getMailStatus();
  if (status.provider === 'console') {
    logger.info('mail_console', `邮箱验证码 [${extractEmailAddress(to)}] -> ${cleanCode} (${ttlMinutes} 分钟有效)`);
    return { ok: true, provider: 'console', devCode: cleanCode };
  }
  return sendMail({ to, subject, text, html });
}

module.exports = {
  getMailStatus,
  canSend,
  sendMail,
  sendVerificationEmail,
};
