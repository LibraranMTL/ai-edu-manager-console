# Cloud documents service

**English** | [简体中文](README.md)

## Current production release

Service **2.3.1** was deployed on December 9, 2026. The health endpoint advertises eight material categories, including `planning_overview` and `preschool_stage_report`. Stable category IDs and bilingual labels are defined in the [shared contract](../shared/material-category-contract.json).

Existing authorization scopes are preserved. New categories require explicit selection and server support. Document synchronization and expert interpretation are separate purposes. Student identity, device proofs, grant lifetimes and revocation rules continue to apply.

The management interface uses program-owned bilingual labels; student names, source material and report bodies are not translated automatically. Reports retain the language captured with their generation request.

## Data-preserving deployment

The December 9 deployment backed up the complete production data directory and environment, validated the new service against a private data clone, and checked existing records and stored files after the switch. It preserved all 48 cloned table contents, the existing rows in eight core production tables, and 434 stored files. Existing credentials and data paths were retained. The service exposes only a local HTTP listener behind the existing HTTPS reverse proxy.

See [release verification](../docs/delivery/all-client-release-20261209.json) and the [Chinese operations notes](README.md) for deployment details. Earlier trial procedures are historical and have narrower coverage: the v1 report/document object backup tool alone must not be described as a complete backup of every v2 material type. Never restore a pre-release database over new production writes without a separately verified recovery plan.
