# Academics and Growth

[简体中文](academics-growth.zh-CN.md) | **English**

Current stable versions (updated December 10, 2026): Windows host 0.24.10, Windows student 0.19.5, Windows teacher 0.1.3, Android student 0.6.41, Android teacher 0.1.8, Android Standalone 1.3.11, cloud service 2.3.1.

## Navigation

The **Academics and Growth** menu contains Learning Center, Preschool Growth, Career Navigation and Education & Career Choices. Projects and Outcomes uses **Ability Model**, retaining existing record identities and storage paths. The exact views are listed in the [project overview](../README.md#academics-and-growth--december-9-2026).

## Preschool Growth

- **Growth Overview** summarizes observation coverage, continuous tracking, recent changes and archive accumulation.
- **Growth Indicators** shows 25 retained objectives; objectives 24–36 are excluded from the current view and do not reappear through historical snapshots. Chinese and English rubric text are selected according to interface language.
- **Archive Records** links inferred observations to source material and independent activity groups. Repeated copies of one activity do not create independent longitudinal support.
- **Stage Reports** preserves a report version with its language, rule version, evidence references and content hash. A report can be shared only within the selected authorization scope.

Scores follow the rubric and objective aggregation rules. Missing dimensions leave the objective total empty; missing evidence is not zero. Trends compare retained, comparable observations over time. AI can publish a formal educational profile when the evidence and automatic validation rules pass, without a routine manual approval step. Changed or withdrawn source material invalidates its support and triggers recalculation.

## Career Navigation

Navigation Overview brings together ANI (72 academic points), FEI (48 employment-readiness points), PMI (13 continuous project levels) and LSI where sufficient data exists. Academic Navigation Table, Future Employment Table and Project Planning Table retain the distinction between verified evidence and plans. Diagnostic Report freezes the selected evidence and report version. Experts can access only the versions and purposes explicitly authorized for them.

## Client roles and permissions

Windows host and Android Standalone perform the relevant local analysis and scoring. Student and teacher clients collect materials and read host-provided views within their student and project authorization; those views do not grant score-editing permissions.

The eight upload categories are Learning Reports, Learning Materials, Topic Suggestions, Competition Recommendations, Learning Cards, Academic Navigation Diagnostic Reports, Planning Overview and Preschool Stage Reports. Their stable IDs are defined in [the shared contract](../shared/material-category-contract.json). New categories require explicit selection and server support; old grants are not silently broadened. Sync and expert interpretation remain distinct purposes.

## Language behavior

Interface language controls program labels and rubric descriptions. Learning language and report language are separate student preferences. Newly generated reports and research use the report language captured with the generation request; selecting an English interface alone does not change that preference. Original names, identifiers, citations and existing report bodies remain unchanged. Select English as the student's report language before requesting English reports.

## Upgrade and verification

Install over the existing installation, retaining the same account, data directory and Android package identity/signature. Do not uninstall or clear data first. Back up local data; candidate profiles remain separate from stable profiles.

See [release records and limits](delivery/全端正式发布记录-20261209.md) and [exact versions, hashes and certificates](delivery/all-client-release-20261209.json). Android student0.6.41 passed Huawei Android12 in-place installation, English home and growth/career read acceptance; see the [follow-up](delivery/android-student-0.6.41-release.md). Production model end-to-end and Windows two-device acceptance were not repeated. Existing automated tests and isolated runtime checks do not replace those checks.

Standalone1.3.11 passed original-certificate in-place upgrade and English home, preschool and career checks; see the [standalone acceptance record](delivery/android-standalone-1.3.11-release.md).
