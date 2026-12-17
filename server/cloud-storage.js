'use strict';

const auth = require('./auth');
const host = process.env.HOST || '127.0.0.1';
const embedded = process.env.EDUPILOT_EMBEDDED === '1' && auth.isLoopbackAddress(host);
const cloud = !embedded && auth.isCloudAuthEnabled(host);
const historyLimit = 10;

function recentMessages(messages) {
  return (messages || []).slice(-historyLimit).map(({ role, content, turn }) => ({ role, content, turn }));
}

function compactSession(session) {
  if (!cloud) return session;
  session.messages = recentMessages(session.messages);
  session.turnLog = (session.turnLog || []).slice(-5).map(({ at, durationMs, intent }) => ({ at, durationMs, intent }));
  delete session.memories;
  delete session.summary;
  return session;
}

module.exports = { cloud, historyLimit, recentMessages, compactSession };
