# Windows r22 source reconciliation

The 2026-12-07 r22 ASAR is the behavioral baseline (SHA-256 e7dbff649ea5ef8d64070b7687496095fd1bc6f687362833ccc7a74bd05a5d7f). Candidate compaction preserves identifiers and syntax. Reconciliation retains original readable source when canonical compaction matches; otherwise it recovers readable CommonJS and verifies canonical equality before writing. Per-file provenance is recorded in windows-host-r22-source-reconciliation.json. Generated lifecycle EXE and KaTeX resources remain build outputs.

The four host UI additions (teacher administration, teacher connection, inbox recovery, shared-project authorization) are now public source assets referenced by index.html, so Vite rebuilds retain them. The React source rebuild succeeds. Generated chunk hashes differ; source-level navigation translations already present in the working tree are retained. No runtime dist directory is committed as a substitute for React source.

Initial targeted baseline regression: 144 tests, 142 passed. Review found two stale assertions selecting the last execution-history record after newer append-only delivery audit entries. Assertions now check the matching resolution and original execution ID without discarding later audit entries. The correction test also recognizes the current cancelled/intake_merged historical task while requiring exactly one reviewing/needs_user_action task. No production inbox transition was changed to satisfy these tests. Full Windows gate results are recorded separately.

Existing working trees, staged changes, running program, production records and authorizations were not modified.

Integration exceptions discovered during regression: the working source contains a newer asynchronous Hermes enable/revocation guard than the frozen r22 runtime. That guard, its background registration handoff, and cancellation check are retained. The host does not import terminal-agent-bridge.cjs or terminal-agent-mcp.cjs; the newer origin/main versions of these student-session modules are retained rather than rolling them back to stale envelope copies.

Original readable fragments are restored where TypeScript syntax normalization and canonical esbuild output prove equivalence to the recovered runtime. Source-contract tests allow whitespace and equivalent void-0 syntax; packaged tests default to maintained source instead of an unrelated missing temporary package. Preload test mocks select AndroidBridge by name after adding the separate host-learning API.
