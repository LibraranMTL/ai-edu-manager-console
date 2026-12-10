# Android standalone 1.3.12 / 46 — deep English localization

Status: candidate; public 1.3.11 / 45 is unchanged. Physical acceptance and publication are pending.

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

- 313 Android/collaboration/growth/localization source contracts passed, including new deep-English resource, numbered-placeholder, screenshot-route and clipboard wiring checks.
- Initial Android debug build passed.
- Final JVM regression suite: 318 tests in debug and 318 in release, 636 executions passed with zero failures, errors or skips. The per-suite XML totals and final Gradle log were saved outside the build directory before signing cleanup.
- All 42 tutor actions are tested with the packaged English catalog, including every role, task, workflow item, output requirement, success criterion and boundary. Chinese scope names and placeholder-like characters must survive unchanged.
- System-message tests cover persisted-error immutability, dynamic named values, unknown source content and generic-template exclusion.

The audit found no untranslated direct UI literals among its selected UI sinks and no missing explicit localization keys. This static result supplements route and device checks; it does not prove every possible external service response is English.

## Device acceptance

Target: Huawei TAS-AL00, Android 12, existing standalone package. Before upgrade: 1.3.11 / 45, UID 10228, first install 2026-10-26 08:26:49; activated original license, 7 student profiles, 8 current-student materials and 3 projects. Installation must use an in-place update, preserving those records and restoring original UI preferences after checks.

Device evidence directory: `D:\AI-Education-Manager\acceptance\standalone1312-TAS_AL00-20261210`.

Required route checks: project create/adopt forms; project mentor stages/action previews; all learning tutor groups; English prompt preview/copy; Learning Studio category menus and diagnostic display; skin/layout/automation/service menus; report reader controls; return to Chinese and original home state.

The nine-metric performance gate remains `pending_verification`. No comprehensive performance claim is made.
