# Android standalone 1.3.12 / 46 — deep English localization

Status: published 1.3.12 / 46. R2 passed physical acceptance on Huawei TAS-AL00 / Android 12. Seven canonical public HTTPS bodies matched their complete SHA-256 hashes; the exact staging directory was removed and the rollback backup retained.

## Scope

The earlier English acceptance covered top-level pages. The supplied phone screenshots exposed untranslated nested menus, asynchronous labels, system receipts, and tutor prompts. This change audits all 17 standalone activities and the tutor dialogs, including:

- Learning tutor: 5 groups, 18 actions; project mentor: 6 stages, 24 actions. Menu captions, descriptions, full role/task/workflow/output/quality/boundary prompts, preview instructions and copied body text use the selected interface language.
- Project creation/adoption, secondary actions, material classification, queue recovery, closure checklist, knowledge browsing, report reading and export templates.
- Learning Studio filters, current-student loading, empty states, settings, progress and generation diagnostics.
- System settings, activation status, skin/layout/automation choices, service configuration/testing, collaboration, imports, exports, backups and migration feedback.
- Compact English phone navigation captions remain readable after switching sections.

## Content and protocol boundaries

Only application-owned display text is translated. Student names, IDs, project names, source filenames, authorized paths, existing report/document bodies, quotations, and stored receipt values remain original. Interface, report-generation and learning-content language preferences remain independent.

Persisted system errors are translated explicitly at display boundaries through an exact catalog or anchored, numbered message template. Captured names and values are preserved, including literal placeholder-like characters. Unknown provider details retain their original wording. This translator is never applied to a document or a view tree.

The same localized tutor Markdown is shown in the preview and copied to the clipboard. Copying neither calls a model nor reads, sends or writes student materials. Student/project scope checks, lifecycle dismissal and copy-time revalidation are retained.

Canonical category IDs, archive paths, wire states, credential encryption, task retry rules and license issuer authority are unchanged. Original report bodies are not rewritten when the interface language changes.

## Verification

- 405 Android/collaboration/growth/localization source contracts passed, including deep-English resource, numbered-placeholder, screenshot-route and clipboard wiring checks.
- Initial Android debug build passed.
- Final JVM regression: 321 tests in debug and 321 in release, 642 executions passed with zero failures, errors or skips. Logs and XML totals were saved in the acceptance directory before signing cleanup.
- All 42 tutor actions are tested with the packaged English catalog, including every role, task, workflow item, output requirement, success criterion and boundary. Chinese scope names and placeholder-like characters must survive unchanged.
- System-message tests cover persisted-error immutability, dynamic named values, unknown source content and generic-template exclusion.

The lexical audit added 894 program-owned service/error resources plus persisted queue feedback. The English catalog has 4,878 entries. This extends the initial UI-sink audit to strings missed by Kotlin grammar recovery and to historical diagnostics surfaced by real-device testing. Static coverage supplements route and device checks; it does not prove every possible external service response is English.

## Device acceptance

Target: Huawei TAS-AL00, Android 12, existing standalone package. Before upgrade: 1.3.11 / 45, UID 10228, first install 2026-10-26 08:26:49; activated original license, 7 student profiles, 8 current-student materials and 3 projects. Installation must use an in-place update, preserving those records and restoring original UI preferences after checks.

First-round evidence: `D:\AI-Education-Manager\acceptance\android-standalone1312-TAS_AL00-20261210`. R1 found untranslated historical project completion, card-review/model diagnostics and automatic-processing counters; these failures are retained as evidence and R1 must not be published.

Final-round evidence: `D:\AI-Education-Manager\acceptance\android-standalone1312-TAS_AL00-20261210-r2`. The in-place test chain is 1.3.11/45 → unpublished R1 1.3.12/46 → R2 1.3.12/46.

Required route checks: project create/adopt forms; project mentor stages/action previews; all learning tutor groups; English prompt preview/copy; Learning Studio category menus and diagnostic display; skin/layout/automation/service menus; report reader controls; return to Chinese and original home state.

The nine-metric performance gate remains `pending_verification`. No comprehensive performance claim is made.

## Final release evidence

- APK: `AI-Education-Manager-Android-Standalone-1.3.12.apk`, 69491918 bytes, SHA-256 `7094561245B6B4BBEBC3233B41828D176C5BD3CD9A5339187B4334526B3F585D`.
- Original certificate SHA-256: `647087C196380BED06FF285A95B29617DC5A31C4977A0C04DDBA895ADC67164F`; v1/v2 signatures verified.
- In-place device identity, original activation, 7 student profiles, 8 current-student materials and 3 projects verified. Chinese interface, Green skin, Adaptive layout and current student teststudent restored. Project selection during testing was TestProjectTwo.
- Learning tutor: 5 groups / 18 captions; project mentor: 6 stages / 24 captions. First full prompt in each group/stage opened; all 42 full prompts checked by JVM. Actual clipboard bodies were pasted into unsaved local forms and verified before cancelling.
- R2 historical project completion, automatic-processing counters, card-review/model diagnostics and all four report-reader controls passed. Existing content titles and report bodies remain original.
- ECS `i-m5e6r68cl11nbh2y0o6z`; rollback backup `/var/backups/edu-standalone1312-20261210-r2`; bounded staging removed. Other client release fields preserved.
- Comprehensive nine-metric performance acceptance remains `pending_verification`.
