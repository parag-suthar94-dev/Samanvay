---
trigger: always_on
description: Always read and keep Samanvay's AI Knowledge Base (AGENTS.md, README.md, docs/*) synchronized whenever code, schema, APIs, or UI workflows change.
---

# Samanvay Knowledge Base Synchronization Rule

Whenever making code, database schema, API, UI, or configuration changes in this repository:

1. **Consult Context First**: Refer to `AGENTS.md` and `docs/AUTO_KNOWLEDGE_INDEX.md` (plus the domain-specific `docs/*.md` doc) for existing helpers, invariants, and RBAC/branding patterns.
2. **Update Documentation Alongside Code**:
   - Update `README.md` or the affected `docs/*.md` (`docs/KNOWLEDGE_BASE.md`, `docs/MODULES_AND_WORKFLOWS.md`, `docs/ARCHITECTURE_AND_DATABASE.md`, `docs/CLOUD_DEPLOY_AND_GITHUB_SYNC.md`) whenever user-facing features, workflows, env vars, roles, or architecture change.
   - Run `npm run kb:update` (`npx tsx scripts/update-knowledge-base.ts`) so `docs/AUTO_KNOWLEDGE_INDEX.md` always reflects every current Prisma model, route, API endpoint, component, and lib module.
   - If demo data was updated, run `npm run db:snapshot:export`.
3. **Preserve Core Invariants**:
   - Dynamic vs. Samanvay Default Branding (`src/lib/payslip-config.ts`, `/api/favicon`, `AppShell.tsx`, `login/page.tsx`).
   - GitHub Owner-only `/demo-control` & `/api/demo-control/knowledge-base` (`@parag-suthar94-dev` via `DEMO_OWNER_GITHUB_LOGIN`) — never expose `/demo-control` or Knowledge Base doc links in public `README.md`.
   - E-Sign slot markers (`<!--OPSPULSE_ESIGN_SLOT_START-->` / `<!--OPSPULSE_ESIGN_SLOT_END-->`).
   - Never commit `.env*`, `prisma/*.db*`, or API tokens.
