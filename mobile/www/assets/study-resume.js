// A verified answer is the checkpoint. Reopening a view never submits an answer.
window.StudyResume = (() => {
  function recent(conversations, scope) {
    return conversations?.find(c => (c.id === scope || c.id.startsWith(scope + '~')) && c.title?.trim());
  }

  function round(topic, learning) {
    const quiz = topic?.quiz || [];
    const history = (learning?.kps?.[topic?.id]?.quizHistory || [])
      .filter(h => h.verified && h.source === 'choice' && !h.replay);
    const last = history.at(-1);
    const index = quiz.findIndex(q => q.q === last?.question);
    if (index < 0 || index + 1 >= quiz.length) return null;
    const answers = history.slice(-index - 1);
    if (answers.length !== index + 1 || answers.some((a, i) => a.question !== quiz[i].q)) return null;
    return { index: index + 1, correct: answers.filter(a => a.correct).length, at: last.at };
  }

  function checkpoint(data, conversations, scope) {
    const { course, learning } = data;
    const topics = course?.chapters?.flatMap(ch => ch.knowledgePoints || []) || [];
    const chat = recent(conversations, scope);
    const latest = topics.filter(t => learning?.kps?.[t.id]?.lastActivity)
      .sort((a, b) => learning.kps[b.id].lastActivity.localeCompare(learning.kps[a.id].lastActivity))[0];
    const pending = round(latest, learning);
    const practice = pending && (!chat || pending.at >= chat.lastAt);
    const topic = practice ? latest : topics.find(t => t.id === learning?.currentKpId) || latest;
    return { chat, topic, practice: practice ? pending : null };
  }
  return { recent, round, checkpoint };
})();
