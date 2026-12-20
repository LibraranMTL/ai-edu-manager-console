const { adaptiveConcurrency } = require('./capture-timeline-scheduler.cjs');
class CaptureHeavyWorkGate {
  constructor({ coordinator = null, minStudentGapMs = 0, minLocalAgentGapMs = 0, now = Date.now, onAvailable = null } = {}) {
    this.active = new Map();
    this.coordinator = coordinator;
    this.minStudentGapMs = Math.max(0, Number(minStudentGapMs) || 0);
    this.minLocalAgentGapMs = Math.max(0, Number(minLocalAgentGapMs) || 0);
    this.now = now;
    this.lastStudentHeavy = new Map();
    this.lastLocalAgentReleasedAt = 0;
    this.inboxTurnUntil = 0;
    this.lastInboxReservation = null;
    this.lastBlock = { reason: '', retryAfterMs: 0 };
    this.onAvailable = typeof onAvailable === 'function' ? onAvailable : null;
  }
  tryAcquire({ kind, studentId, sessionId, snapshot, resourceClass = 'heavy', requestOrigin = 'background', ignoreForegroundDelay = false, inboxWaitMs = 0 }) {
    const scopedStudent = String(studentId || '');
    const normalizedResourceClass = resourceClass === 'network' ? 'network' : 'heavy';
    const normalizedKind = String(kind || 'background');
    const localAgentWork = normalizedKind.startsWith('agent_');
    const studentCooldownEligible = !['agent_classification', 'agent_probe', 'inbox_local'].includes(normalizedKind);
    const now = this.now();
    const wait = (reason = 'resource_busy', retryAfterMs = 0) => {
      this.lastBlock = { reason, retryAfterMs: Math.max(0, Number(retryAfterMs) || 0), waitingSince: new Date(now).toISOString(), queuePosition: 0 };
      return null;
    };
    this.coordinator?.updatePressure(snapshot || {});
    const capacity = adaptiveConcurrency(snapshot || {});
    if (capacity <= 0) {
      const reason = snapshot?.captureActive ? 'capture_active'
        : snapshot?.diskPressure ? 'disk_pressure'
          : snapshot?.frontendLatencyHigh ? 'renderer_latency'
        : snapshot?.cpuPressure ? 'cpu_pressure'
          : Number(snapshot?.availableMemoryRatio || 1) < .15 ? 'memory_pressure'
            : snapshot?.externalHeavyWorkActive ? 'local_agent_busy' : 'system_pressure';
      return wait(reason);
    }
    const classCapacity = normalizedResourceClass === 'network' ? 2 : 1;
    if ([...this.active.values()].filter((entry) => entry.resourceClass === normalizedResourceClass).length >= classCapacity)
      return wait(normalizedResourceClass === 'heavy' ? 'local_agent_busy' : 'network_busy');
    if (scopedStudent && [...this.active.values()].some((entry) => entry.studentId === scopedStudent)) return wait('scope_busy');
    const previousHeavy = this.lastStudentHeavy.get(scopedStudent);
    if (studentCooldownEligible && normalizedResourceClass === 'heavy' && scopedStudent && previousHeavy && previousHeavy.sessionId !== String(sessionId || '') && now - previousHeavy.at < this.minStudentGapMs) return wait('student_cooldown', this.minStudentGapMs - (now - previousHeavy.at));
    if (localAgentWork && normalizedResourceClass === 'heavy') {
      const available = this.lastLocalAgentReleasedAt + this.minLocalAgentGapMs;
      if (this.lastLocalAgentReleasedAt && now < available) {
        // Let a waiting classifier claim the first free slot after cooldown.
        // A cancelled or stalled request must never starve other queues.
        if (normalizedKind === 'agent_classification' && inboxWaitMs >= 60_000 &&
            (this.lastInboxReservation === null || available - this.lastInboxReservation >= 60_000)) {
          this.lastInboxReservation = available;
          this.inboxTurnUntil = available + 10_000;
        }
        return wait('local_agent_cooldown',available-now);
      }
      if (now < this.inboxTurnUntil && normalizedKind !== 'agent_classification' && normalizedKind !== 'agent_probe' && requestOrigin !== 'user')
        return wait('local_agent_busy',this.inboxTurnUntil-now);
    }
    const coordinatedOptions = { studentId: scopedStudent, background: true, ignoreForegroundDelay: requestOrigin === 'user' || Boolean(ignoreForegroundDelay) };
    const coordinatedTypes = normalizedResourceClass === 'network' ? ['network'] : localAgentWork ? ['localAgent'] : ['heavy'];
    const releaseCoordinated = this.coordinator?.acquireExternal(
      coordinatedTypes, coordinatedOptions);
    if (this.coordinator && !releaseCoordinated)
      return wait(this.coordinator.externalBlockReason(coordinatedTypes, coordinatedOptions) || 'resource_busy');
    this.lastBlock = { reason: '', retryAfterMs: 0 };
    const token = Symbol(`${kind || 'background'}:${sessionId || ''}`);
    if (normalizedKind === 'agent_classification') this.inboxTurnUntil = 0;
    this.active.set(token, { kind: String(kind || 'background'), studentId: scopedStudent, sessionId: String(sessionId || ''), resourceClass: normalizedResourceClass, requestOrigin: String(requestOrigin || 'background') });
    let released = false;
    return ({ agentUsed = true } = {}) => {
      if (released) return;
      released = true;
      this.active.delete(token);
      if (studentCooldownEligible && normalizedResourceClass === 'heavy' && scopedStudent) this.lastStudentHeavy.set(scopedStudent, { at: this.now(), sessionId: String(sessionId || '') });
      if (localAgentWork && normalizedKind !== 'agent_probe' && agentUsed) this.lastLocalAgentReleasedAt = this.now();
      releaseCoordinated?.();
      if (this.onAvailable) setImmediate(() => {
        try {
          this.onAvailable({ kind: normalizedKind, studentId: scopedStudent });
        } catch {
          // Resource release must never turn an optional wake-up hint into an
          // uncaught exception. The persisted retry queue remains the fallback.
        }
      });
    };
  }
  state() {
    return [...this.active.values()].map((entry) => ({ ...entry }));
  }
  waitingState() {
    return [];
  }
  blockState() {
    return { ...this.lastBlock };
  }
}
module.exports = { CaptureHeavyWorkGate };
