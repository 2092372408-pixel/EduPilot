// The browser guest and native guest use separate, device-local storage keys.
window.GuestPractice = (() => {
  const webKey = 'edupilot_guest_state_v1';
  function read(key = webKey) {
    try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; }
  }
  function record(course, kp, q, letter, key = webKey) {
    const state = JSON.parse(localStorage.getItem(key)) || {};
    state.courseLearning ||= {};
    const data = state.courseLearning[course] ||= { progressVersion: 3, kps: {}, quizzes: {} };
    const rec = data.kps[kp] ||= { phase: 'learning', checks: { preview: null, learn: null, review: null } };
    if (rec.phase === 'not_started') rec.phase = 'learning';
    const correct = letter === q.answer;
    rec.quizTotal = (rec.quizTotal || 0) + 1;
    rec.quizCorrect = (rec.quizCorrect || 0) + Number(correct);
    const at = new Date().toISOString();
    (rec.quizHistory ||= []).push({ id: 'guest-' + crypto.randomUUID(), question: q.q, userAnswer: letter,
      correct, explanation: q.explanation || '', at });
    state.updatedAt = rec.lastActivity = at;
    localStorage.setItem(key, JSON.stringify(state));
  }
  function progress(course, quizzes, key = webKey) {
    const records = read(key).courseLearning?.[course.id]?.kps || {};
    const topics = course.chapters.flatMap(ch => ch.knowledgePoints).map(kp => {
      const rec = records[kp.id];
      const questions = quizzes[kp.id] || [];
      const seen = new Set(rec?.quizHistory?.map(item => item.question));
      return { ...kp, phase: rec?.phase || 'not_started', count: questions.length,
        answered: questions.filter(item => seen.has(item.q)).length };
    });
    const next = topics.find(t => t.answered < t.count) || topics.find(t => t.count);
    return { topics, next, studied: topics.filter(t => t.phase !== 'not_started').length,
      mastered: topics.filter(t => t.phase === 'mastered').length };
  }
  function remaining(course, kp, questions, key = webKey) {
    const rec = read(key).courseLearning?.[course]?.kps?.[kp];
    const seen = new Set(rec?.quizHistory?.map(item => item.question));
    const pending = questions.filter(q => !seen.has(q.q || q.question));
    return pending.length ? pending : questions;
  }
  return { read, record, progress, remaining };
})();
