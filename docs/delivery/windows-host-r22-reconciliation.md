# Windows r22 source reconciliation

The 2026-12-07 r22 ASAR is the behavioral baseline (SHA-256 e7dbff649ea5ef8d64070b7687496095fd1bc6f687362833ccc7a74bd05a5d7f). Candidate compaction preserves identifiers and syntax. Reconciliation retains original readable source when canonical compaction matches; otherwise it recovers readable CommonJS and verifies canonical equality before writing. Per-file provenance is recorded in windows-host-r22-source-reconciliation.json. Generated lifecycle EXE and KaTeX resources remain build outputs.

The four host UI additions (teacher administration, teacher connection, inbox recovery, shared-project authorization) are now public source assets referenced by index.html, so Vite rebuilds retain them. The React source rebuild succeeds. Generated chunk hashes differ; source-level navigation translations already present in the working tree are retained. No runtime dist directory is committed as a substitute for React source.

Initial targeted baseline regression: 144 tests, 142 passed. Two smart-inbox tests fail: completed rejected classification resumes; explicit unknown restart creates new execution ID. Both failures reproduce against the untouched r22 candidate modules with the same test inputs, before English changes. They remain tracked baseline defects and must not be counted as English regressions or silently removed. Full Windows release acceptance has not yet been established.

Existing working trees, staged changes, running program, production records and authorizations were not modified.
