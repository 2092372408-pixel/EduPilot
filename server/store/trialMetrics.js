// Daily aggregate counters, no visit IDs, fingerprints, referrers or answers.
'use strict';
const sessions = require('./sessionStore');
const day = () => new Date().toISOString().slice(0,10);
function db() {
  const database = sessions.init();
  database.exec('CREATE TABLE IF NOT EXISTS trial_counts(day TEXT, event TEXT, n INTEGER NOT NULL, PRIMARY KEY(day,event))');
  return database;
}
function count(event) {
  db().prepare('INSERT INTO trial_counts(day,event,n) VALUES (?,?,1) ON CONFLICT(day,event) DO UPDATE SET n=n+1').run(day(), event);
}
function overview() {
  const database = db();
  const since = Date.now() - 7*86400000;
  const rows = database.prepare("SELECT event, SUM(n) AS total FROM trial_counts WHERE day >= date('now','-6 days') GROUP BY event").all();
  // The registration cohort comes from account creation dates. Multiple chat
  // branches in the same course must not count as additional learners.
  const cohort = database.prepare(`
    WITH recent AS (
      SELECT uid FROM users WHERE role='learner' AND created_at>=?
    ), active AS (
      SELECT DISTINCT u.uid FROM recent u JOIN sessions s
        ON u.uid=substr(s.id,1,instr(s.id,'@')-1)
      WHERE instr(s.id,'~')=0 AND EXISTS (
        SELECT 1 FROM json_each(s.data,'$.learning.kps') k
        WHERE json_extract(k.value,'$.quizTotal')>0
      )
    )
    SELECT (SELECT COUNT(*) FROM recent) AS joined,
           (SELECT COUNT(*) FROM active) AS practiced`).get(since);
  return {...Object.fromEntries(rows.map(r=>[r.event,r.total])),...cohort};
}
module.exports = { count, overview };
