# Cross-client release recheck — December 9, 2026

**English** | [简体中文](全端更新复核-20261209.md)

The released Academics and Growth implementation, preschool and career navigation views, permissions, language behavior and production files were rechecked. Runtime source and published installer bytes are unchanged. This revision updates documentation, manuals and obsolete test expectations.

## Findings and corrections

- Updated both project overviews to all six current stable client versions, adding the missing Windows teacher entry.
- Added English Android student, teacher, Standalone and cloud project notes, plus bilingual module guides and release notes.
- Added current-release pointers to historical candidate records without rewriting the original stage history.
- Updated source manuals and synchronized 12 Chinese, English and compatibility-alias pages. Fixed stale student-manual content and version declarations.
- Corrected four obsolete expectations concerning old client versions, the former Growth Model title and manual version declarations. The related 25 checks passed.

## Implementation checks

The four academic areas, Ability Model rename, four preschool tabs and exclusion of objectives 24–36 are implemented. The retained view has 25 objectives and 65 dimensions, including four unconfigured dimensions that remain unscored. Titles and 258 rubric anchors passed bilingual checks; English titles/anchors contain no Chinese text. Objective totals, age boundaries, missing-value behavior, independent longitudinal evidence, automatic educational profile publication and source withdrawal/recalculation contracts passed.

Career navigation retains its 72 ANI points, 48 FEI points and 13 continuous PMI levels. Plans and evidence remain distinct. Frozen reports and client projections preserve student scope and read-only permissions. Both new upload categories remain opt-in; existing grants are not expanded and revoked cached access is rejected.

Interface language and report language are independent. New reports use the captured student report language; historical reports, names and quotations retain their original text. English interface selection alone does not select English report generation.

## Verification

- Windows/cloud broad regression covered 523 test files. After correcting stale expectations, the related 25 checks passed. One cloud-sync file had a process-level failure during the second full run; its isolated eight checks passed. The complete 80-file batch retry passed 424 checks, with one opt-in local Ollama integration check skipped and no failures. The retry did not change runtime behavior or relax security requirements.
- Android contracts: 54 files, 278 checks passed. Standalone JVM: 79 files, 313 checks passed.
- TypeScript, host localization and Windows student localization audits passed: no missing entries among 9,648 and 1,931 required keys respectively.
- Three Android APKs passed package/version, original-certificate and v1/v2 signature checks again.
- Old and new packaged Windows applications reused isolated profiles, preserving the sample archive and tested configuration values. Packaged teacher English UI checks and host startup also passed.
- 25 public files passed status/content checks and complete server-side hashes. Twelve updated manuals passed full public-body hashes. Cloud service 2.3.1 continues to advertise eight categories.

## Limits and operations

Physical Android upgrades, Windows two-device acceptance and production model end-to-end acceptance were not repeated. Windows installer wizards were not run; Windows packages remain unsigned. The configured local Ollama integration test remains skipped. Pre-existing changes in the original main checkout were not staged or modified.

Manuals were published using staged uploads and atomic replacement under `/www/wwwroot/123.56.83.50/education`. Installer and update-manifest bytes were preserved; no production business data was changed. Documentation rollback backup: `/var/backups/edu-docs-recheck-20261209-r1`. The original full data backup remains available; the upload staging directory was removed.

See [the structured evidence](release-recheck-20261209.json) and [release metadata](all-client-release-20261209.json). Detailed logs and screenshots are archived at `D:/AI-Education-Manager/acceptance/recheck-release-20261209`.
