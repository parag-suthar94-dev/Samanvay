# Gemini / Antigravity Workspace Guide (`GEMINI.md`)

Follow all architectural rules and Knowledge Base synchronization requirements in [`AGENTS.md`](./AGENTS.md).

## Mandatory Verification & Sync Checklist on Every Edit
1. Read `docs/AUTO_KNOWLEDGE_INDEX.md` and the matching `docs/*.md` guide before editing.
2. When modifying Prisma models, API routes, pages, components, branding options, auth rules, or workflows:
   - Update the matching human-readable docs in `docs/*.md` and `README.md` (note: keep `/demo-control` and internal Knowledge Base doc references **out** of public `README.md` — they belong only in private owner docs and the owner-gated `/demo-control` console).
   - Run `npm run kb:update` to refresh `docs/AUTO_KNOWLEDGE_INDEX.md`.
   - Run `npx tsc --noEmit` to ensure zero TypeScript errors.
   - If database seed/demo state changed, run `npm run db:snapshot:export`.
3. Never commit `.env*`, `prisma/*.db*`, or raw credentials/PATs to Git.
