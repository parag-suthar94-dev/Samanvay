# Cloud Deployment, Web Demo ON / OFF & GitHub Sync Guide

This project runs **100% in the cloud** on **GitHub + Vercel + Cloud PostgreSQL**. Once deployed, you **never need to run a local server (`npm run dev`)** for visitors or yourself to open the app from any phone, tablet, or computer.

---

## 1. How Auto-Deploy Works (GitHub → Vercel)
```text
Local Mac edits ──▶ npm run github:sync ──▶ Private GitHub Repo (main) ──▶ Vercel Auto-Build & Live Web URL
```
- Every push to the `main` branch on GitHub automatically triggers a Vercel production build and updates your live URL within ~1–2 minutes.
- Local secrets (`.env`, `.env.local`) and local SQLite files (`prisma/dev.db`) are excluded by `.gitignore` and never uploaded to GitHub.

---

## 2. Turning Your Live Web Demo ON / OFF from Any Device (GitHub Owner Only)

### Method A: 1-Tap Web Demo Remote (`/demo-control`) — Instant, No Rebuild
Open `https://<your-demo-domain>/demo-control` on any phone, tablet, or desktop browser:

1. **Authenticate as GitHub Repository Owner (`@parag-suthar94-dev`)**:
   - Click **`Sign in with GitHub (@parag-suthar94-dev)`** (when `GITHUB_OAUTH_CLIENT_ID` / `GITHUB_OAUTH_CLIENT_SECRET` are set in Vercel), **or** click **`Or Verify with GitHub Token`** and paste any GitHub Personal Access Token (`read:user` scope) belonging to your GitHub owner account.
   - Public demo accounts (including `admin@office.com`, `manager@office.com`, `employee@office.com`, `account@office.com`) **do not** see the `Demo: ON` button in the header and cannot access or toggle `/demo-control`.
   - Once verified, your browser receives an encrypted 30-day `HttpOnly` cookie (`samanvay_demo_owner`) and displays the `Demo: ON` / `Demo: OFF` remote pill in the workspace header for your browser/device.
2. **Tap `Turn Demo OFF` or `Turn Demo ON`**:
   - **`Demo OFF` immediately blocks all public & demo sign-ins** (including `admin@office.com`, `manager@office.com`, `employee@office.com`, `account@office.com`) with HTTP `503` and displays your custom offline notice on `/login`.
   - **Your own GitHub Owner-verified browser remains unlocked** so you can inspect the portal or turn Demo back ON anytime in one tap.

### Method B: Hard Cloud Shutdown via Vercel Dashboard
If you want even the login URL itself taken offline:
1. Open [Vercel Dashboard](https://vercel.com/dashboard) from any phone or computer.
2. Select your project → **Settings → General → Pause Project**.
3. Click **Unpause Project** whenever you want the public URL live again.

---

## 3. Pushing Future Code or Data Updates from Your Local Mac

### Push Code Changes Only
```bash
npm run github:sync -- "Added new feature or fix"
```
This stages changes, commits to `main`, and pushes to GitHub, which automatically updates the live Vercel deployment.

### Push Code + Export Updated Local SQLite Demo Snapshot
If you modify local sample data (new employees, new templates, holidays, sample invoices) and want fresh cloud environments to match:
```bash
npm run github:sync -- --with-snapshot "Updated demo data snapshot"
```

### Resetting Cloud Database to the Latest Snapshot
Because `restoreDatabaseSnapshotIfEmpty()` runs automatically only when the cloud database has `0` users, to reload a populated cloud database with an updated `prisma/demo-snapshot.json.gz`, run once locally with the cloud `DATABASE_URL` exported:
```bash
DATABASE_URL="<cloud-postgres-url>" npx tsx scripts/db-snapshot.ts restore --force
```

---

## 4. Environment Variables Needed on Vercel
Configure these in **Vercel Project Settings → Environment Variables**:
- `DATABASE_URL` — Direct PostgreSQL connection string (used for `prisma db push`)
- `DATABASE_URL_POOLED` / `POSTGRES_PRISMA_URL` / `POSTGRES_URL` *(auto-injected by Vercel Marketplace Neon / Prisma Postgres integrations)* — Pooled runtime connection string (`scripts/vercel-build.ts` automatically detects cloud PostgreSQL / Vercel builds, switches Prisma to `postgresql`, runs `prisma db push`, and leaves local Mac `sqlite` untouched)
- `JWT_SECRET` — Strong random string (32+ chars) for signing auth & GitHub Owner cookies
- `DEMO_OWNER_GITHUB_LOGIN` *(optional, defaults to `parag-suthar94-dev`)* — Comma-separated GitHub username(s) permitted to unlock `/demo-control`
- `GITHUB_OAUTH_CLIENT_ID` & `GITHUB_OAUTH_CLIENT_SECRET` *(optional)* — Enables 1-click GitHub OAuth sign-in on `/demo-control` (callback: `https://<your-domain>/api/demo-control/github/callback`)
