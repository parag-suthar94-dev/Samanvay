# Multi-Host Deployment Guide (Cloudflare, Docker, Any Cloud Provider & Vercel Demo)

This project is **100% hosting-agnostic with zero vendor lock-in**. While **Vercel + Cloud PostgreSQL is used for the current multi-device live demo**, the codebase runs cleanly on **Cloudflare**, **Docker / Docker Compose**, **Railway**, **Render**, **Fly.io**, **Coolify**, **Netlify**, **AWS**, **DigitalOcean**, or any **Linux VPS** without running a local dev server (`npm run dev`).

---

## 1. Current Multi-Device Demo Auto-Deploy (`GitHub → Vercel`)
```text
Local Mac edits ──▶ npm run github:sync ──▶ Private GitHub Repo (main) ──▶ Vercel Live Demo Auto-Build
```
- Every push to the `main` branch on GitHub (`npm run github:sync -- "Your message"`) pushes your updated code, Knowledge Base, and snapshot to GitHub **and** automatically triggers a new production build on the connected Vercel demo project within ~1–2 minutes.
- Local secrets (`.env`, `.env.local`) and local SQLite files (`prisma/dev.db`) are excluded by `.gitignore` and never uploaded to GitHub.
- `scripts/cloud-build.ts` automatically detects your connected environment during CI build:
  - **When a PostgreSQL URL is connected** (`DATABASE_URL`, `POSTGRES_URL`, `POSTGRES_PRISMA_URL`, `HYPERDRIVE_URL`), it switches Prisma to `postgresql`, pushes the 29-model schema (`prisma db push`), and builds Next.js for persistent cloud Postgres.
  - **When deployed to Vercel / serverless with zero external DB configured yet**, it builds a pre-hydrated `prisma/cloud-demo.sqlite` seed copied into writable `/tmp/samanvay-cloud-demo.db` at runtime so your multi-device demo works immediately out-of-the-box, and automatically upgrades to PostgreSQL as soon as you attach any Postgres integration.
  - **On your local Mac**, `prisma/schema.prisma` remains `sqlite` untouched.

---

## 2. Hosting on Cloudflare (After Demo / Production Cutover)

Samanvay supports two clean deployment paths on **Cloudflare**:

### Option A — Cloudflare Containers / Workers + Included `Dockerfile` *(Zero Rewrites, Full Node + Prisma)*
1. Connect any Managed PostgreSQL database (Neon, Supabase, AWS RDS, or **Cloudflare Hyperdrive**).
2. Deploy directly with the included multi-stage [`Dockerfile`](../Dockerfile) and [`wrangler.jsonc`](../wrangler.jsonc) (`"compatibility_flags": ["nodejs_compat"]`).
3. Set secrets (`DATABASE_URL`, `HYPERDRIVE_URL` if using Hyperdrive, `JWT_SECRET`, `NEXT_PUBLIC_APP_URL`, `DEMO_OWNER_GITHUB_LOGIN`).
4. Container startup runs [`scripts/docker-entrypoint.sh`](../scripts/docker-entrypoint.sh) -> pushes schema (`prisma db push`) -> starts `node server.js` -> healthcheck responds `200` on `/api/health`.

### Option B — Cloudflare Workers (`vinext` or `@opennextjs/cloudflare`) + Hyperdrive
1. `src/lib/public-origin.ts` honors `cf-visitor`, `x-forwarded-host`, `x-forwarded-proto`, and `CF_PAGES_URL` so OAuth callbacks, invite links, and Edge middleware redirects always resolve to your `https://` custom domain.
2. `src/lib/prisma.ts` prioritizes `HYPERDRIVE_URL` for pooled PostgreSQL traffic on Workers, and `src/lib/demo-snapshot.ts` gracefully handles read-only/FS-less worker runtimes without failing bootstrap.
3. Configure `NEXT_UNOPTIMIZED_IMAGES=1` (enabled automatically when `CF_PAGES` or `WORKERS_CI` is set) and bind your Cloudflare Secrets via `npx wrangler secret put ...`.

---

## 3. Hosting on Any Docker / PaaS / Self-Hosted Server

Samanvay runs anywhere Node.js or Docker runs:

### One-Command Docker Compose (PostgreSQL + Samanvay App)
```bash
docker compose up -d --build
```
- Uses [`docker-compose.yml`](../docker-compose.yml) + [`Dockerfile`](../Dockerfile) (`NEXT_OUTPUT_MODE=standalone`, `node:22-alpine`).
- Starts PostgreSQL 16 + Samanvay on port `3000`, pushes all 29 Prisma models automatically, exposes `/api/health`, and hydrates demo data on cold start if the database is empty.

### Any Cloud PaaS (Railway, Render, Fly.io, Coolify, Netlify, AWS ECS, DigitalOcean)
- **Container / Dockerfile hosts**: Point Railway, Render, Fly.io, Coolify, DigitalOcean App Platform, or AWS App Runner at the included [`Dockerfile`](../Dockerfile) with `DATABASE_URL` + `JWT_SECRET`.
- **Node.js buildpack hosts**: Set `DATABASE_URL` (PostgreSQL) and `JWT_SECRET`, run `npm run build` (`scripts/cloud-build.ts` auto-detects PostgreSQL & runs `prisma db push`) and `npm run start`.
- `src/lib/public-origin.ts` auto-detects `NEXT_PUBLIC_APP_URL`, reverse-proxy headers (`x-forwarded-*`, `cf-visitor`), `RENDER_EXTERNAL_URL`, `RAILWAY_PUBLIC_DOMAIN`, `FLY_APP_NAME`, Netlify `URL`, and `VERCEL_URL`—never leaking internal `0.0.0.0:3000` hosts into OAuth or email links.

---

## 4. Turning Your Live Web Demo ON / OFF from Any Device (GitHub Owner Only)

### Method A: 1-Tap Web Demo Remote (`/demo-control`) — Instant, No Rebuild
Open `https://<your-demo-domain>/demo-control` on any phone, tablet, or desktop browser:

1. **Authenticate as GitHub Repository Owner (`@parag-suthar94-dev`)**:
   - Click **`Sign in with GitHub (@parag-suthar94-dev)`** (when `GITHUB_OAUTH_CLIENT_ID` / `GITHUB_OAUTH_CLIENT_SECRET` are set), **or** click **`Or Verify with GitHub Token`** and paste any GitHub Personal Access Token (`read:user` scope) belonging to your GitHub owner account.
   - Public demo accounts (including `admin@office.com`, `manager@office.com`, `employee@office.com`, `account@office.com`) **do not** see the `Demo: ON` button in the header and cannot access or toggle `/demo-control`.
   - Once verified, your browser receives an encrypted 30-day `HttpOnly` cookie (`samanvay_demo_owner`) and displays the `Demo: ON` / `Demo: OFF` remote pill in the workspace header for that browser/device.
2. **Tap `Turn Demo OFF` or `Turn Demo ON`**:
   - **`Demo OFF` immediately blocks all public & demo sign-ins** (including `admin@office.com`, `manager@office.com`, `employee@office.com`, `account@office.com`) with HTTP `503` and displays your custom offline notice on `/login`.
   - **Your own GitHub Owner-verified browser remains unlocked** so you can inspect the portal or turn Demo back ON anytime in one tap.

### Method B: Secret Link-Only Repo Sharing (`/repo-share`) While Keeping GitHub Private
1. Keep `https://github.com/parag-suthar94-dev/Samanvay` set to **Private** on GitHub (visitors without a collaborator invite get `404` on GitHub.com).
2. Open `/demo-control` as `@parag-suthar94-dev` and switch to the **`Shareable Repo Link`** tab to copy your secret `/repo-share?key=...` URL, pause/enable link sharing, toggle source code visibility (`README + Code` vs `README Showcase Only`), or regenerate & revoke old links anytime.

### Method C: Hard Cloud Shutdown via Hosting Dashboard
Open **Vercel Dashboard** → **Settings → General → Pause Project** (for the demo) or pause/stop the service on Cloudflare / Railway / Render / Docker.

---

## 5. Pushing Future Code or Data Updates (`GitHub` + Auto-Synced `Vercel` Demo)

### Push Code Changes Only (Updates GitHub & Auto-Deploys Vercel)
```bash
npm run github:sync -- "Added new feature or fix"
```
This runs `npm run kb:update`, stages changes, commits to `main`, and pushes to GitHub, which automatically updates the connected Vercel deployment.

### Push Code + Export Updated Local SQLite Demo Snapshot
If you modify local sample data (new employees, new templates, holidays, sample invoices) and want fresh cloud environments to match:
```bash
npm run github:sync -- --with-snapshot "Updated demo data snapshot"
```

### Resetting a Cloud Database to the Latest Snapshot
Because `restoreDatabaseSnapshotIfEmpty()` runs automatically only when the cloud database has `0` users, to reload a populated cloud database with an updated `prisma/demo-snapshot.json.gz`, run once locally with the target cloud `DATABASE_URL` exported:
```bash
DATABASE_URL="<cloud-postgres-url>" npx tsx scripts/db-snapshot.ts restore --force
```

---

## 6. Environment Variables Across All Hosts
- `DATABASE_URL` — Direct PostgreSQL connection string (or `file:./dev.db` locally)
- `HYPERDRIVE_URL` *(Cloudflare)* / `DATABASE_URL_POOLED` / `POSTGRES_PRISMA_URL` / `POSTGRES_URL` *(Vercel/Neon)* — Pooled runtime connection string
- `NEXT_PUBLIC_APP_URL` *(optional)* — Explicit canonical `https://...` origin override behind custom proxies/CDNs
- `JWT_SECRET` — Strong random string (32+ chars) for signing auth & GitHub Owner cookies
- `DEMO_OWNER_GITHUB_LOGIN` *(optional, defaults to `parag-suthar94-dev`)* — Comma-separated GitHub username(s) permitted to unlock `/demo-control`
- `GITHUB_OAUTH_CLIENT_ID` & `GITHUB_OAUTH_CLIENT_SECRET` *(optional)* — Enables 1-click GitHub OAuth sign-in on `/demo-control` (callback: `https://<your-domain>/api/demo-control/github/callback`)
- `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` *(optional)* — Enables "Continue with Google" login (redirect URI: `https://<your-domain>/api/auth/google/callback`, plus `http://localhost:3000/api/auth/google/callback` locally). Unknown emails get a 404 (no auto-signup). Without them, local dev uses a Gmail simulator.
