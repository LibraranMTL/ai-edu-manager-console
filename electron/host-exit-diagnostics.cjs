'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

// A hard kill, power cut or native crash cannot reliably run JS. The next
// primary process reports an incomplete run without inventing an exit code.
function attachHostExitDiagnostics({ app, log, directory, primary, runtime = process, clock = Date.now }) {
  const file = path.join(directory, 'host-session.json');
  const started = clock();
  const runId = randomUUID();
  let reason = '', phase = 'started', finished = false, requested = false;
  const write = (type, fields = {}) => {
    try { log(type, null, { runId, elapsedMs: Math.max(0, clock() - started), ...fields }); } catch {}
  };
  function mark(next) {
    phase = next;
    if (!primary || finished) return;
    const temp = file + '.' + runId + '.tmp';
    try {
      fs.mkdirSync(directory, { recursive: true });
      fs.writeFileSync(temp, JSON.stringify({ runId, pid: runtime.pid, started, phase, reason }), {flag:'wx'});
      fs.renameSync(temp, file);
    } catch {
      try { fs.unlinkSync(temp); } catch {}
      write('session_marker_unavailable');
    }
  }
  if (primary) {
    try {
      const last = JSON.parse(fs.readFileSync(file, 'utf8'));
      write('previous_run_incomplete', { previousRunId: last.runId, previousPid: last.pid, previousStart: last.started,
        lastPhase: last.phase, lastReason: last.reason, reason: 'termination_unknown', exitCode: null });
    } catch (error) {
      if (error.code !== 'ENOENT') write('session_marker_unreadable');
    }
    mark('running');
  }
  write('session_started', {primary});
  function note(value) {
    if (finished) return;
    if (!reason || reason === 'quit_requested') reason = value;
    write('exit_context', {reason:value});
    mark(phase);
  }
  function beforeQuit() {
    if (requested || finished) return;
    requested = true;
    if (!reason) reason = 'quit_requested';
    write('quit_requested', {reason});
    mark('before_quit');
  }
  function finish(event, code) {
    if (finished) return;
    finished = true;
    const exitCode = Number.isInteger(code) ? code : null;
    write('host_exit', {event, reason:reason || (event === 'quit' ? 'app_quit' : 'process_exit'),
      exitCode, lastPhase:phase, requested, rssBytes:runtime.memoryUsage?.().rss});
    if (primary) {
      try {
        if (JSON.parse(fs.readFileSync(file, 'utf8')).runId === runId) fs.unlinkSync(file);
      } catch {}
    }
  }
  app.on('host-exit-context', note);
  app.on('host-quit-accepted', beforeQuit);
  app.on('will-quit', () => { mark('will_quit'); write('will_quit', {reason}); });
  app.on('quit', (_event, code) => finish('quit', code));
  runtime.on('exit', code => finish('process_exit', code));
  runtime.on('uncaughtExceptionMonitor', (_error, origin) => {
    write('host_exception_observed', {origin});
    mark('exception_observed');
  });
  app.on('child-process-gone', (_event, details) => write('child_process_gone', {
    processType:details?.type, reason:details?.reason, exitCode:details?.exitCode ?? null
  }));
  function startIdleProbe(window, seconds, ready) {
    const begin = clock();
    let last = begin;
    function sample() {
      const at = clock();
      const memory = runtime.memoryUsage();
      write('qa_idle_sample', { ...ready, idleMs:at-begin, intervalMs:at-last,
        rssBytes:memory.rss, heapUsed:memory.heapUsed, rendererAlive:!window.isDestroyed() && !window.webContents.isCrashed() });
      last = at;
    }
    sample();
    const timer = setInterval(sample, 30000);
    setTimeout(() => {
      clearInterval(timer);
      sample();
      note('qa_idle_complete');
      app.quit();
    }, seconds * 1000);
  }
  return {note, beforeQuit, startIdleProbe, watchWindow(window) {
    window.on('query-session-end', () => write('session_end_requested'));
    window.on('session-end', () => note('windows_session_end'));
    window.on('closed', () => write('main_window_closed'));
    window.on('unresponsive', () => write('main_window_unresponsive'));
    window.on('responsive', () => write('main_window_responsive'));
  }};
}
module.exports = {attachHostExitDiagnostics};
