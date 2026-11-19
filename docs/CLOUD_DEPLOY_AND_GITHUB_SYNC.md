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

## 2. Turning Your Live Web Demo ON / OFF from Any Device

### Method A: 1-Tap Web Demo Remote (`/demo-control`) — Instant, No Rebuild
Open `https://<your-demo-domain>/demo-control` on any phone or desktop browser (or click **`Demo: ON` / `Demo: OFF`** in the Admin top bar):

1. **Unlock** with your Admin login (`admin@office.com`) or a **Quick Demo PIN** you set inside `/demo-control`.
2. Tap **`Turn Demo OFF`** (red button) or **`Turn Demo ON`** (emerald button).
3. **What Demo OFF does immediately**:
   - Blocks non-Admin sign-ins (`employee@office.com`, `manager@office.com`, `account@office.com`, etc.) with HTTP `503` and displays your custom offline notice on `/login`.
   - Signs out active non-Admin demo visitors on their next API/navigation refresh.
   - Keeps **your Admin login and `/demo-control` active** so you can inspect data or re-enable visitor access anytime in one tap.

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
- `DATABASE_URL_POOLED` *(recommended if provided by Neon / Prisma Postgres)* — Pooled PgBouncer connection string
- `JWT_SECRET` — Strong random string (32+ chars) for signing auth cookies
- `DEMO_CONTROL_PIN` *(optional)* — Environment fallback PIN for `/demo-control`
