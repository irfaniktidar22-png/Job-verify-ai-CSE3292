# JobVerify AI (CSE3292 Project)

> **Coverage:** All **64 Districts** across **8 Divisions** of Bangladesh  
> **Tech Stack:** React + Tailwind CSS (Vite) • Node.js (`>=22.13.0`) + Express • SQLite (`node:sqlite`) • AES-256-GCM PII Encryption • SHA-256 & QR Code • Native PDF 1.4 Report Generator

**JobVerify AI** is an evidence-based document and employment verification platform built for university software engineering evaluation (CSE3292) and production-ready Node.js deployment. It connects **Candidates**, **Recruiters**, and **Verification Administrators** through role-based dashboards, explicit candidate consent management, advisory OCR & consistency screening, mandatory source-evidence verification, downloadable PDF reports, and public QR/SHA-256 verification.

---

## 1. Three Dashboards & Core Features

1. **Candidate Dashboard (`/candidate`)**
   - Register/login (or claim a recruiter-invited account), manage profile & Bangladeshi NID (encrypted at rest via `AES-256-GCM` + `HMAC-SHA256` blind index).
   - Upload documents (`NID_FRONT`, `NID_BACK`, `SSC_HSC_CERTIFICATE`, `UNIVERSITY_DEGREE`, `EXPERIENCE_LETTER`, `OTHER`) with MIME/magic-byte validation (`PDF`, `PNG`, `JPG`, `WEBP`) and authenticated private streaming (`/api/documents/:docId/content`).
   - Grant or revoke **Recruiter Access Consent** per request (`Consent` tab).
   - Track live status via Server-Sent Events (SSE with short-lived scoped stream tokens), view OCR & advisory consistency results, and download **PDF verification reports**.

2. **Recruiter Dashboard (`/recruiter`)**
   - Initiate verification requests for existing or invited candidates (enforces plan quota and creates `PENDING` consent).
   - View **only** organization-requested or consented cases, filter by status, risk level, or all 64 districts.
   - Submit **Manual Review Checklists** and institutional/HR **Source Evidence** (`SUBMITTED` for Admin verification).

3. **Admin Dashboard (`/admin`)**
   - Monitor platform KPIs, live vs. synthetic demo cases, and 64-district coverage.
   - Adjudicate submitted source evidence (`VERIFIED_BY_SOURCE` / `REJECTED`), record manual verification checklists, and perform final `VERIFIED` approval (strictly blocked without verified source evidence).
   - Manage user/organization accounts (`ACTIVE` / `SUSPENDED`), inspect hash-chained **Global Audit Logs**, and verify **Source & Integration Status** (transparently confirming zero fabricated government APIs).

4. **Public QR / Token Validation (`/verify` and `/verify/:token`)**
   - Validate any `JV-BD-YYYY-XXXXXX` token or 64-character SHA-256 payload hash without logging in.
   - Recomputes payload SHA-256 on the server, distinguishes `VERIFIED` vs. `REVOKED_OR_FLAGGED` vs. `TAMPERED_HASH_MISMATCH`, masks NID digits, downloads public PDF/JSON reports, and verifies original files via `check-file`.

---

## 2. Three-Layer Verification Integrity Policy

- **Layer 1 — AI / OCR Screening (Advisory Only):** Binary metadata inspection, 11 editing-tool signatures, PDF date checks, duplicate SHA-256 detection, and 8-point consistency scoring generate a `0–100` advisory risk score. AI screening **never** classifies a document as authentic alone.
- **Layer 2 — Manual Review Checklist:** Recruiters and Admins record structured verification observations and decisions.
- **Layer 3 — Mandatory Source Evidence Gate:** Transitioning any case to `VERIFIED` is restricted to Administrators (`403` for recruiters) and enforces a hard backend gate (`422 SOURCE_EVIDENCE_REQUIRED`) requiring at least one `VERIFIED_BY_SOURCE` institutional/employer/notary evidence record (live non-test cases cannot use sandbox test evidence).

```text
[PENDING] ──▶ [UNDER_REVIEW] ──▶ [VERIFIED] (Admin + Verified Source Evidence + SHA-256 + QR)
    │               │                 │
    │               ▼                 ▼
    └──────────▶ [FLAGGED] ◀──────────┘
                    │
                    ▼
                [REJECTED] ──(resubmit docs)──▶ [PENDING]
```

---

## 3. Fresh-PC Installation (Windows / Linux / macOS)

### Prerequisites
- **Node.js `>= 22.13.0`** (uses built-in `node:sqlite` and `node:test`; see [`.nvmrc`](.nvmrc))
- **Git**

### Setup Commands After Cloning

#### Windows (PowerShell)
```powershell
git clone -b dev-jobverify-ai-upgrade https://github.com/irfaniktidar22-png/Job-verify-ai-CSE3292.git
cd Job-verify-ai-CSE3292
Copy-Item .env.example .env
npm run setup
npm run seed
npm run dev
```

#### macOS / Linux (Bash)
```bash
git clone -b dev-jobverify-ai-upgrade https://github.com/irfaniktidar22-png/Job-verify-ai-CSE3292.git
cd Job-verify-ai-CSE3292
cp .env.example .env
npm run setup
npm run seed
npm run dev
```
*(If `npm ci` cannot reach the npm registry behind an offline/corporate proxy, install from cache with `npm --prefix backend ci --offline && npm --prefix frontend ci --offline --include=dev && npm run build`, or use `npm run install:all`. In local development, `npm run seed` never overwrites existing custom user accounts.)*
Open [http://localhost:5173](http://localhost:5173).

### Verification & Test Commands
```bash
# Run backend integration + red-team security suites
npm test

# Build frontend production bundle into frontend/dist
npm run build
```

---

## 4. Backup & Restore Procedures

All uploaded filenames are stored relative to `UPLOAD_DIR` so SQLite databases and uploaded documents remain portable across directories and operating systems.

```bash
# Create a WAL-checkpointed SQLite snapshot + uploads copy + SHA-256 manifest
npm run backup
# Optional custom path: node scripts/backup.js --out /path/to/snapshot

# Restore database and uploads after verifying manifest SHA-256
npm run restore -- --from ./backend/backups/backup-<timestamp>
```

---

## 5. Production Startup & Deployment Instructions

In production (`NODE_ENV=production`), `backend/src/server.js` serves both the API and the compiled React SPA (`frontend/dist`), enforces strict security secrets, disables synthetic demo accounts/samples (`ENABLE_DEMO_ACCOUNTS=false`), enables CSP/CORS allowlisting, and supports bootstrapping an initial Administrator account.

### Required Production Environment Variables
```env
NODE_ENV=production
PORT=5000
APP_BASE_URL=https://your-domain.example.com
CORS_ORIGINS=https://your-domain.example.com
ENABLE_DEMO_ACCOUNTS=false

# Set unique >=24-character random secrets
JWT_SECRET=<random-hex-secret-at-least-24-chars>
PII_ENCRYPTION_KEY=<random-aes-key-at-least-24-chars>
PII_HMAC_KEY=<random-hmac-key-at-least-24-chars>

# First-boot Admin creation (only runs if no admin user exists in DB)
ADMIN_BOOTSTRAP_EMAIL=admin@your-organization.com
ADMIN_BOOTSTRAP_PASSWORD=<strong-password-at-least-10-chars>
ADMIN_BOOTSTRAP_NAME=Platform Administrator

# Persistent storage mount paths (e.g. /var/data on Render/Railway/Fly/VPS)
DB_PATH=/var/data/job_verify_ai.db
UPLOAD_DIR=/var/data/uploads
BACKUP_DIR=/var/data/backups
OCR_PROVIDER=auto
```

### Production Startup Commands

#### Linux / macOS
```bash
npm run ci:all
npm run build
NODE_ENV=production npm start
```

#### Windows PowerShell
```powershell
npm run setup
$env:NODE_ENV="production"
npm start
```
Health check endpoint: `GET /api/health` (returns HTTP `200` JSON with environment and service status).

### Hosting Notes (Node.js Host with Persistent Volume)
1. Provision a persistent disk/volume (e.g., `/var/data`) on your Node.js host — preconfigured deployment files [`render.yaml`](render.yaml) (Render Blueprint with persistent disk & auto-generated secrets) and [`Procfile`](Procfile) (`web: npm start`) are included in the repository root.
2. Point `DB_PATH`, `UPLOAD_DIR`, and `BACKUP_DIR` to paths inside the persistent mount so data survives deployments and restarts.
3. Set `APP_BASE_URL` to your HTTPS public domain (on Render, `RENDER_EXTERNAL_URL` is automatically used if `APP_BASE_URL` is omitted) so generated QR codes link to `https://your-domain.example.com/verify/<token>`.
4. Schedule periodic `npm run backup` snapshots to off-host storage.

---

## 6. Synthetic Demonstration Accounts (Development/Demo Only)

> Seeded only when `ENABLE_DEMO_ACCOUNTS=true` (non-production). Password for all demo accounts: **`Demo@1234`**

- **Admin (Platform Governance):** `admin@demo.jobverify.bd`
- **Recruiter (Sonali Tech & RMG Holdings):** `hr@sonalitech.demo.jobverify.bd`
- **Recruiter (Padma Commercial Bank PLC):** `compliance@padmabank.demo.jobverify.bd`
- **Candidate (Verified — Dhaka):** `nusrat.dhaka@demo.jobverify.bd` (`JV-BD-2026-104821`)
- **Candidate (Verified — Cumilla):** `mahmudul.cumilla@demo.jobverify.bd` (`JV-BD-2026-209314`)
- **Candidate (Verified — Rangpur):** `farhana.rangpur@demo.jobverify.bd` (`JV-BD-2026-318450`)
- **Candidate (Verified — Mymensingh):** `tasnim.mymensingh@demo.jobverify.bd` (`JV-BD-2026-412908`)
- **Candidate (Under Review — Sylhet):** `sadia.sylhet@demo.jobverify.bd`
- **Candidate (Under Review — Barishal):** `mehedi.barishal@demo.jobverify.bd`
- **Candidate (Flagged — Gazipur):** `tariqul.gazipur@demo.jobverify.bd`
- **Candidate (Pending — Bogura):** `rafiqul.bogura@demo.jobverify.bd`
- **Candidate (Rejected — Khulna):** `kamrul.khulna@demo.jobverify.bd`

### 5-Minute Presentation Demo Walkthrough
1. **Candidate Registration (`/auth?mode=register&role=candidate`):** Register a new synthetic candidate, update education/NID in **My Profile**, and confirm NID masking.
2. **Recruiter Request (`/recruiter`):** Login as `hr@sonalitech.demo.jobverify.bd`, request verification for the candidate's email, and show `Consent: PENDING` lock.
3. **Consent Grant, Document Upload & OCR (`/candidate`):** Login as candidate, grant consent in **Consent**, and upload `samples/clean_university_certificate_demo.pdf` or `samples/tampered_photoshop_experience.pdf`.
4. **Recruiter Review & Source Evidence (`/cases/:id`):** Submit **Manual Review Checklist** + **Source Evidence** (`REGISTRAR_ATTESTATION`).
5. **Admin Approval, PDF & QR Check (`/admin` → `/verify/:token`):** Login as `admin@demo.jobverify.bd`, inspect **Audit Logs** & **Source & Integration Status**, click **Verify Source**, click **Approve & Verify**, download the binary **PDF Report**, and validate the QR token on `/verify`.
