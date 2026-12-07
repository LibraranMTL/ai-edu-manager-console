"use strict";
const P = require("./smart-inbox-policy.cjs");
const { readableContent, quoteExists } = require("./smart-inbox-content.cjs");
async function localRouting({ model, source, item, context, text, policy, studentConflict }) {
  if (!item.studentId || studentConflict || context.studentId !== item.studentId || item.manualLocked || item.receipt || item.originalMissing || item.truncated || item.extractionBlocked) {
    return { action: "review", reason: "local_scope_unverified" };
  }
  if (!context.projects.length) return { action: "review", reason: "no_candidate" };
  if (policy.phase !== "ready") return { action: "wait", reason: "awaiting_local_model" };
  if (context.projects.length > 80) return { action: "agent", reason: "local_context_large" };
  const body = readableContent(text).text.trim();
  const fingerprint = item.fingerprint?.sha256;
  if (!fingerprint || body.length < 40) return { action: "agent", reason: "local_evidence_short" };
  const explicit = P.identifiers(body, context.projects);
  const identity = P.projectIdentityEvidence(body, context.projects);
  const explicitProject = explicit.length === 1 ? explicit[0] : null;
  if (explicit.length > 1 || explicitProject && identity && explicitProject.id !== identity.projectId) return { action: "agent", reason: "local_project_conflict" };
  const ranked = await model.rank(body, context);
  if (!ranked) return { action: "wait", reason: "awaiting_local_model" };
  const [first, second] = ranked;
  const identifiedId = identity?.projectId || explicitProject?.id;
  const identifiedTerm = identity?.evidence || [explicitProject?.name, ...explicitProject?.aliases || []].find((name) => typeof name === "string" && name.length >= 5 && body.includes(name));
  const evidence = identifiedTerm && body.split(/\r?\n|(?<=[。！？])/u).map((line) => line.trim()).find((line) => line.length >= 16 && line.includes(identifiedTerm) && !/不是|不属于|误归|排除|参考项目|\bnot\b|\bunrelated\b/iu.test(line));
  const confidence = first?.score;
  const minimum = Math.max(0.83, Number(source.confidenceThreshold) || 0.85);
  if (!first || first.id !== identifiedId || !(confidence >= minimum) || second && confidence - second.score < 0.05 || !evidence || !quoteExists(body, evidence)) return { action: "agent", reason: "local_evidence_inconclusive", candidates: ranked };
  const suggestion = { candidates: [{ ...first, type: "project", studentId: item.studentId, categoryId: "", evidence }], sensitive: false, conflict: false };
  const decision = P.automaticTarget({ source, item, context, text, suggestion, classificationAttempted: true });
  if (!decision || decision.target.type !== "project" || decision.target.id !== first.id || decision.target.studentId !== item.studentId) return { action: "agent", reason: "local_target_not_authorized", candidates: ranked };
  return { action: policy.autoDeliver ? "deliver" : "suggest", decision: { ...decision, basis: "local_semantic_verified" }, suggestion, candidates: ranked };
}
module.exports = { localRouting };
