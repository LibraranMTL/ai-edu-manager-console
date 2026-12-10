'use strict';
const PERIODIC_TASK_GROUPS = Object.freeze(['learning_reports', 'learning_cards', 'preschool_growth', 'career_navigation', 'admissions_career', 'competition_recommendations']);
const TASK_GROUP = Object.freeze({
  weekly_action: 'learning_reports', learning_profile: 'learning_reports', learning_changes: 'learning_reports', learning_stage: 'learning_reports',
  guidance_research_check: 'career_navigation', guidance_plan_refresh: 'admissions_career', competition_research_check: 'competition_recommendations',
});
function disabledPeriodicTaskGroups(student = {}) {
  return Array.isArray(student.disabledPeriodicTaskGroups)
    ? [...new Set(student.disabledPeriodicTaskGroups.filter((value) => PERIODIC_TASK_GROUPS.includes(value)))] : [];
}
function studentPeriodicTaskDisabled(student, kindOrGroup) {
  if (!student) return false;
  const group = TASK_GROUP[kindOrGroup] || kindOrGroup;
  return PERIODIC_TASK_GROUPS.includes(group) && disabledPeriodicTaskGroups(student).includes(group);
}
function studentActivity(student = {}) {
  if (['active','paused','inactive'].includes(student.activityStatus)) return student.activityStatus;
  if (['paused','inactive'].includes(student.status)) return student.status;
  return student.active === false ? 'inactive' : 'active';
}
function studentAutomaticTasksPaused(student) {
  if (!student) return true;
  if (student.archived === true || student.status === 'archived') return true;
  if (studentActivity(student) === 'inactive') return true;
  // Paused is a business state.  The legacy preference remains readable for
  // diagnostics but cannot silently keep periodic/background work running.
  return studentActivity(student) === 'paused';
}
function studentTaskCardsSuppressed(student) {
  if (!student) return true;
  return student.archived === true || student.status === 'archived' || studentActivity(student) === 'inactive';
}
function inactiveStudentTaskCardRetirable(task) {
  if (task?.sourceType !== 'student') return false;
  if (['running','waiting_result','reviewing'].includes(String(task.status || ''))) return false;
  if (['practice_attempt_review','collaboration_assignment'].includes(String(task.kind || ''))) return false;
  return String(task.trigger || '') !== 'manual';
}
function automaticStudentTaskBlocked(task, student) {
  // User-submitted homework is not a periodic job; never strand a saved answer.
  if (task?.sourceType !== 'student' || task.kind === 'practice_attempt_review') return false;
  if (String(task.trigger || '') === 'manual' || task.requestOrigin === 'user_manual_once') return false;
  return studentAutomaticTasksPaused(student) || studentPeriodicTaskDisabled(student, task.kind);
}
module.exports = { PERIODIC_TASK_GROUPS, disabledPeriodicTaskGroups, studentPeriodicTaskDisabled, studentActivity, studentAutomaticTasksPaused, studentTaskCardsSuppressed, inactiveStudentTaskCardRetirable, automaticStudentTaskBlocked };
