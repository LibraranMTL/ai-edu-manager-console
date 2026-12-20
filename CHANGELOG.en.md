# Release notes

**English** | [简体中文 and older history](CHANGELOG.md)

## 0.25.4 — December 20, 2026 (released)

- The materials inbox reuses verified classifications, delivers materials to verified destinations, and can recover task status from existing receipts.
- Conversation discovery and project registration perform less work on the UI thread. Report database integrity checks run in a worker.
- Adds desktop executor entries for Doubao, Qwen, Baidu, and Kimi, updated career planning tables, and a collapsible Academics & Growth menu.
- The installer, portable executable, and ZIP are available from the [official download page](https://www.greatbg.com/education/download-en.html).

## 0.25.3 — December 11, 2026 (released)

- Student and project tasks can follow the global AI scheduler, with the local LLM API placed first.
- Fixed executor selection remains available; associated Agent tools remain separate from task routing.
- Existing execution identities, receipts and unknown outcomes are preserved to prevent duplicate dispatch.
- Isolated synthetic acceptance verified local Ollama routing and idempotent receipt handling. No eligible new production task was available for an additional live run.
- Windows packages are unsigned.

## 0.25.2 — December 10, 2026 (released)

- New read-only connections for Doubao Desktop, Qwen Work, Baidu DuMate and Kimi Work follow the saved global student access mode. Session-bound connections select one student per conversation; all-authorized mode requires an explicit target for each query.
- Existing fixed-student connections can adopt the global range in place. Their credential and client configuration remain valid, while prior sessions must be reopened and prior write grants are removed. The change is recorded in the local authorization history.
- The Doubao pilot CLI now supports an authorized-student directory. The Doubao client plugin must be updated to use the new query flow.
- The Qwen Work, Baidu DuMate, and Kimi Work connection panels no longer show the two write-grant options; Doubao likewise has no archive rewrite control. New Baidu connections use the global student and session scope. Existing fixed Baidu connections can switch in place while retaining their Streamable HTTP configuration and credential.

## 0.25.1 — December 10, 2026 (released)

- Adds separate local MCP connections for QwenWork, Baidu DuMate and Kimi Work, each bound to one authorized student. Doubao Desktop continues to use its separate CLI plugin.
- Baidu DuMate uses a local Streamable HTTP transport; QwenWork and Kimi Work use STDIO. The host checks credentials, student scope and revocation for each call.
- A connection may be granted permission to replace an existing Markdown archive. Replacements check the prior SHA-256, preserve a revision copy and return an idempotent receipt. Existing WorkBuddy and Codex grants do not inherit this permission.
- Synthetic bridge tests have passed. Real client calls and an isolated Windows upgrade remain release gates; public download manifests still point to 0.24.10.

## 0.24.10 — December 9, 2026

- Follow-up: Android Teacher 0.1.7/build 8 consolidates the home entry as Growth Planning, retaining Preschool Growth and Career Navigation inside it. The local host was still running 0.24.9; it was backed up and upgraded to 0.24.10, with live student-authorized reads verified.

- Academics and Growth groups Learning Center, Preschool Growth, Career Navigation and Education & Career Choices. Projects and Outcomes uses Ability Model.
- Preschool Growth adds Growth Overview, Growth Indicators, Archive Records and Stage Reports. Objectives 24–36 are excluded from the current view; 25 remain. Collected evidence supports ongoing inference and trends, with missing values left unscored.
- Career Navigation includes ANI, FEI, PMI and LSI, separate evidence and plans, frozen diagnostic reports and scoped expert sharing.
- Companion stable versions: Windows student 0.19.5; Windows teacher 0.1.3; Android student 0.6.35; Android teacher 0.1.6; Android Standalone 1.3.10. Cloud service 2.3.1 adds Planning Overview and Preschool Stage Reports to upload permissions without expanding existing grants.
- Program labels and rubric descriptions support separate Chinese and English text. New reports follow the student's report language; changing the interface does not rewrite existing reports or source quotations.
- The host embeds build 291. The stable Windows student package retains the existing stable profile path; all Android editions retain their original signing certificates. Chinese and English downloads and both update manifests are synchronized.
- Production data/configuration backups and retention checks passed, together with Windows launches using existing isolated profiles. Android physical-device upgrades were not repeated for this release. Windows packages remain unsigned and installer wizards were not run.

[Downloads](https://www.greatbg.com/education/download-en.html) · [Module guide](docs/academics-growth.en.md) · [Verification and exact artifact hashes](docs/delivery/all-client-release-20261209.json).
