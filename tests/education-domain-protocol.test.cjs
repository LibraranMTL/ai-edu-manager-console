const assert = require('node:assert/strict');
const test = require('node:test');

const {
  EDUCATION_DOMAIN_PROTOCOL_VERSION,
  canPublishEducationClaim,
  validateEducationClaim,
} = require('../electron/education-domain-protocol.cjs');

const evidence = (overrides = {}) => ({
  id: 'evidence-synthetic-001',
  sourceUri: 'fixture://student-a/work-001',
  sourceType: 'learning_artifact',
  actorRole: 'student',
  excerpt: '虚构作品中包含两种解法。',
  observedAt: '2026-07-01T00:00:00.000Z',
  ...overrides,
});

const claim = (overrides = {}) => ({
  id: 'claim-synthetic-001',
  subjectId: 'student-synthetic-a',
  predicate: 'used_multiple_solution_methods',
  value: '在本次虚构作品中使用两种解法',
  status: 'candidate',
  epistemicType: 'observation',
  scope: 'event',
  evidence: [evidence()],
  synthetic: true,
  ...overrides,
});

test('education protocol keeps facts, reports, observations, inferences and recommendations explicit', () => {
  const result = validateEducationClaim(claim());
  assert.equal(result.ok, true);
  assert.equal(result.claim.protocolVersion, EDUCATION_DOMAIN_PROTOCOL_VERSION);
  assert.equal(result.claim.epistemicType, 'observation');
  assert.equal(EDUCATION_DOMAIN_PROTOCOL_VERSION, 'edu-manager.education-domain.v2');
});

test('minor profile confirmation follows the frozen reviewer role decision', () => {
  const result = canPublishEducationClaim(claim({
    scope: 'profile',
    studentContext: { grade: '初二' },
    participation: { studentAcknowledged: true },
    evidence: [
      evidence(),
      evidence({ id: 'evidence-synthetic-002', sourceUri: 'fixture://student-a/source-2' }),
    ],
    counterEvidenceReviewed: true,
    review: { status: 'approved', reviewerRole: 'student', reviewerId: 'student-synthetic-a', reviewedAt: '2026-07-02T00:00:00.000Z' },
  }));
  assert.equal(result.publishable, false);
  assert.ok(result.errors.some((item) => item.code === 'REVIEWER_ROLE_NOT_ALLOWED'));
});

test('confirmed education claims require auditable human review', () => {
  const missingReview = canPublishEducationClaim(claim());
  assert.equal(missingReview.publishable, false);
  assert.ok(missingReview.errors.some((item) => item.code === 'HUMAN_REVIEW_REQUIRED'));

  const reviewed = canPublishEducationClaim(claim({
    review: {
      status: 'approved',
      reviewerRole: 'teacher',
      reviewerId: 'teacher-synthetic-001',
      reviewedAt: '2026-07-02T00:00:00.000Z',
    },
  }));
  assert.equal(reviewed.publishable, true);
});

test('profile claims need independent sources and counter-evidence review', () => {
  const weak = canPublishEducationClaim(claim({ scope: 'profile' }));
  assert.equal(weak.publishable, false);
  assert.ok(weak.errors.some((item) => item.code === 'PROFILE_REQUIRES_MULTIPLE_SOURCES'));
  assert.ok(weak.errors.some((item) => item.code === 'COUNTER_EVIDENCE_REVIEW_REQUIRED'));

  const strong = canPublishEducationClaim(claim({
    scope: 'profile',
    evidence: [
      evidence(),
      evidence({
        id: 'evidence-synthetic-002',
        sourceUri: 'fixture://student-a/teacher-observation-002',
        sourceType: 'teacher_assessment',
        actorRole: 'teacher',
      }),
    ],
    counterEvidenceReviewed: true,
    review: {
      status: 'approved',
      reviewerRole: 'teacher',
      reviewerId: 'teacher-synthetic-001',
      reviewedAt: '2026-07-02T00:00:00.000Z',
    },
  }));
  assert.equal(strong.publishable, true);
  assert.ok(strong.warnings.some((item) => item.code === 'TEACHER_ASSESSMENT_DISPLAY_LABEL'));
});

const automaticProfile = (overrides = {}) => claim({
  scope: 'profile',
  epistemicType: 'inference',
  value: '在不同活动中持续表现出协商行为',
  confidence: 'medium',
  validFrom: '2026-07-01T00:00:00.000Z',
  validTo: '2026-07-15T00:00:00.000Z',
  expiresAt: '2026-08-15T00:00:00.000Z',
  evidence: [
    evidence({ studentId: 'student-synthetic-a', sourceGroupId: 'activity-a' }),
    evidence({ id: 'evidence-synthetic-002', sourceUri: 'fixture://student-a/work-002',
      studentId: 'student-synthetic-a', sourceGroupId: 'activity-b', observedAt: '2026-07-15T00:00:00.000Z' }),
  ],
  counterEvidenceReviewed: true,
  counterEvidenceCheck: { status: 'completed', checkedAt: '2026-07-16T00:00:00.000Z', unresolvedCount: 0 },
  publication: { mode: 'automatic', publisherRole: 'agent', publisherId: 'agent-growth-v2',
    modelId: 'model-synthetic-001', policyVersion: 'growth-policy-synthetic-v1',
    publishedAt: '2026-07-16T00:00:00.000Z' },
  ...overrides,
});

test('AI can formally publish a labeled longitudinal profile without human review', () => {
  const result = canPublishEducationClaim(automaticProfile());
  assert.equal(result.publishable, true);
  assert.equal(result.claim.review.status, 'pending');
  assert.equal(result.claim.publication.publisherRole, 'agent');
  assert.ok(result.warnings.some((item) => item.code === 'INFERENCE_MUST_REMAIN_LABELED'));
});

test('AI publication rejects one event, unresolved conflict, missing audit and fact claims', () => {
  const oneEvent = canPublishEducationClaim(automaticProfile({
    evidence: [evidence({ studentId: 'student-synthetic-a', sourceGroupId: 'activity-a' })],
  }));
  assert.equal(oneEvent.publishable, false);
  assert.ok(oneEvent.errors.some((item) => item.code === 'AUTOMATIC_PROFILE_LONGITUDINAL_EVIDENCE_REQUIRED'));

  const crossStudent = canPublishEducationClaim(automaticProfile({
    evidence: [
      evidence({ studentId: 'student-synthetic-b', sourceGroupId: 'activity-a' }),
      evidence({ id: 'evidence-synthetic-002', sourceUri: 'fixture://student-a/work-002',
        studentId: 'student-synthetic-a', sourceGroupId: 'activity-b', observedAt: '2026-07-15T00:00:00.000Z' }),
    ],
  }));
  assert.ok(crossStudent.errors.some((item) => item.code === 'AUTOMATIC_PROFILE_STUDENT_BINDING_REQUIRED'));
  assert.ok(crossStudent.errors.some((item) => item.code === 'AUTOMATIC_PROFILE_LONGITUDINAL_EVIDENCE_REQUIRED'));

  const conflict = canPublishEducationClaim(automaticProfile({
    counterEvidenceCheck: { status: 'completed', checkedAt: '2026-07-16T00:00:00.000Z', unresolvedCount: 1 },
  }));
  assert.ok(conflict.errors.some((item) => item.code === 'AUTOMATIC_PROFILE_CONFLICT_CHECK_REQUIRED'));

  const unaudited = canPublishEducationClaim(automaticProfile({
    publication: { mode: 'automatic', publisherRole: 'agent' },
  }));
  assert.ok(unaudited.errors.some((item) => item.code === 'AUTOMATIC_PUBLICATION_AUDIT_REQUIRED'));

  const fact = canPublishEducationClaim(automaticProfile({ epistemicType: 'fact' }));
  assert.ok(fact.errors.some((item) => item.code === 'AUTOMATIC_PUBLICATION_SCOPE_INVALID'));
});

test('AI publication cannot use repeated or out-of-period materials and must expire', () => {
  const repeated = canPublishEducationClaim(automaticProfile({
    evidence: [
      evidence({ studentId: 'student-synthetic-a', sourceGroupId: 'same-activity' }),
      evidence({ id: 'evidence-synthetic-002', sourceUri: 'fixture://student-a/work-002',
        studentId: 'student-synthetic-a', sourceGroupId: 'same-activity', observedAt: '2026-07-15T00:00:00.000Z' }),
    ],
  }));
  assert.ok(repeated.errors.some((item) => item.code === 'AUTOMATIC_PROFILE_LONGITUDINAL_EVIDENCE_REQUIRED'));

  const outOfPeriod = canPublishEducationClaim(automaticProfile({
    evidence: [
      evidence({ studentId: 'student-synthetic-a', sourceGroupId: 'activity-a' }),
      evidence({ id: 'evidence-synthetic-002', sourceUri: 'fixture://student-a/work-002',
        studentId: 'student-synthetic-a', sourceGroupId: 'activity-b', observedAt: '2026-07-20T00:00:00.000Z' }),
    ],
  }));
  assert.ok(outOfPeriod.errors.some((item) => item.code === 'AUTOMATIC_PROFILE_LONGITUDINAL_EVIDENCE_REQUIRED'));

  const expired = canPublishEducationClaim(automaticProfile({ expiresAt: '2026-07-16T00:00:00.000Z' }));
  assert.ok(expired.errors.some((item) => item.code === 'AUTOMATIC_PROFILE_PERIOD_REQUIRED'));
});

test('permanent student labels and agent-only facts are prohibited', () => {
  const permanent = validateEducationClaim(claim({ scope: 'permanent' }));
  assert.equal(permanent.ok, false);
  assert.ok(permanent.errors.some((item) => item.code === 'PERMANENT_STUDENT_LABEL_FORBIDDEN'));

  const agentOnlyFact = validateEducationClaim(claim({
    epistemicType: 'fact',
    evidence: [evidence({ sourceType: 'agent_inference', actorRole: 'agent' })],
  }));
  assert.equal(agentOnlyFact.ok, false);
  assert.ok(agentOnlyFact.errors.some((item) => item.code === 'AGENT_INFERENCE_IS_NOT_FACT'));
});

test('recommendations expire and cannot become profile conclusions', () => {
  const invalid = validateEducationClaim(claim({ epistemicType: 'recommendation', scope: 'profile' }));
  assert.equal(invalid.ok, false);
  assert.ok(invalid.errors.some((item) => item.code === 'RECOMMENDATION_EXPIRY_REQUIRED'));
  assert.ok(invalid.errors.some((item) => item.code === 'RECOMMENDATION_NOT_PROFILE'));

  const valid = validateEducationClaim(claim({ epistemicType: 'recommendation', expiresAt: '2026-08-01T00:00:00.000Z' }));
  assert.equal(valid.ok, true);
});
