# Job Verify AI — Dual-Dashboard Verification Platform (BD-64)

> **Course Project:** CSE 3292  
> **Coverage:** All **64 Districts** across all **8 Divisions** of Bangladesh  
> **Stack:** React + Tailwind CSS (Vite) • Node.js + Express • Built-in SQLite (`node:sqlite`) • SHA-256 & QR Trust Engine

**Job Verify AI** is a full-stack employment and credential verification MVP built for Bangladesh's hiring ecosystem. It pairs a **100% Free Candidate Verification Wallet** for job seekers (ages 18–45) with an **Organization / Recruiter Portal** for banks, RMG factories, NGOs, startups, and hiring agencies—backed by a formal verification state machine, pluggable OCR/AI extraction, binary tampering detection, and SHA-256 QR certificates.

---

## 1. Key Capabilities

### Dual-Dashboard Architecture (Role-Based)
1. **Candidate Dashboard (`/candidate` — 100% Free Forever `৳0`)**
   - Mobile-first UI for Bangladeshi job seekers across all 64 districts.
   - Manage a **Reusable Verified Profile** (10/13/17-digit NID, DOB, District/Division, Education, Experience).
   - Upload credentials (`NID_FRONT`, `NID_BACK`, `SSC_HSC_CERTIFICATE`, `UNIVERSITY_DEGREE`, `EXPERIENCE_LETTER`, `OTHER`).
   - Track live verification progress (`PENDING → UNDER_REVIEW → VERIFIED / FLAGGED / REJECTED`), inspect OCR/fraud findings, and share a **Reusable QR Badge & SHA-256 Report**.
2. **Recruiter / Organization Portal (`/recruiter`)**
   - Filterable verification queue by **Status**, **Risk Level**, **District (all 64)**, or **Search** (candidate name, masked NID, token, organization, role).
   - **Request Candidate Verification**: Look up an existing candidate's reusable profile or invite a new applicant.
   - **Compliance Officer Review Controls**: Execute strict state transitions with mandatory audit history entries.
   - **64-District Coverage View**: Live breakdown of verified & active cases across all 8 divisions.
   - **Clear Monetization & Enterprise API Preview**:
     - **Candidate Verified Profile:** `৳0` (Free Forever)
     - **Micro-Fee Per Verification:** `৳99` / candidate check
     - **B2B Monthly / Annual Subscriptions:** Starter (`৳2,999/mo`) & Growth (`৳9,999/mo`)
     - **Enterprise API & Partnerships:** REST endpoint preview, sandbox API key, and webhook event schema (`verification.verified`, `verification.flagged`).
3. **Public QR / Token Verification Check (`/verify/:token`)**
   - Open to any employer or auditor without login.
   - Accepts a Verification Token (`JV-BD-2026-104821`) or a 64-character SHA-256 digest.
   - Re-computes SHA-256 live against the stored canonical payload using `crypto.timingSafeEqual` to prove record integrity while masking full NID digits for privacy.

---

## 2. Verification State Machine

Transitions are strictly validated in [`backend/src/services/stateMachine.js`](backend/src/services/stateMachine.js). Illegal transitions (such as skipping directly from `PENDING` to `VERIFIED`) return HTTP `409 Conflict`.

```
                  ┌──────────────────────────────────┐
                  ▼                                  │
[PENDING] ──▶ [UNDER_REVIEW] ──▶ [VERIFIED] ───▶ [FLAGGED]
    │               │                                ▲
    │               ├───────────────────────────────┘
    │               ▼
    └──────────▶ [REJECTED] ──(resubmit new docs)──▶ [PENDING]
```

Every transition updates explicit timestamp columns (`submitted_at`, `reviewed_at`, `verified_at`, `flagged_at`, `rejected_at`) and writes an immutable entry to `audit_logs`.

---

## 3. Document Ingestion, OCR & 8-Point Fraud Detection

### Pluggable OCR Architecture ([`backend/src/services/ocrService.js`](backend/src/services/ocrService.js))
Set `OCR_PROVIDER` in `.env`:
- `auto` *(default)*: Uses `GEMINI_API_KEY` (Gemini Vision) or `OPENAI_API_KEY` (GPT-4o-mini Vision) if configured, otherwise seamlessly runs the local **Deterministic Binary + Text Stream Inspector**.
- `gemini`: Google Gemini 2.0 Flash Vision JSON extraction (`GEMINI_API_KEY`).
- `openai`: OpenAI Vision JSON extraction (`OPENAI_API_KEY`).
- `tesseract`: Local Tesseract CLI (`TESSERACT_CMD`).
- `deterministic`: Zero-key offline mode that parses real PDF text/FlateDecode streams, PDF `/Producer` & `/ModDate` headers, PNG `tEXt`/`iTXt` chunks, and JPEG EXIF/XMP strings.

### Automated Fraud & Tampering Forensics ([`backend/src/services/fraudDetector.js`](backend/src/services/fraudDetector.js))
1. **Binary Signature / MIME Spoofing Check**: Verifies `%PDF-`, PNG, JPEG, WebP magic bytes match declared MIME.
2. **Editing Software Metadata Detection**: Flags embedded signatures from `Adobe Photoshop`, `GIMP`, `Canva`, `Picsart`, `Snapseed`, `Illustrator`, `iLovePDF`, `Sejda`, or `Foxit PhantomPDF`.
3. **PDF Creation vs. Modification Delta**: Flags PDFs whose `/ModDate` diverges from `/CreationDate`.
4. **Duplicate Document Hash Shield**: Detects if an uploaded file's SHA-256 was already submitted under a different candidate account.
5. **Cross-Document Name Consistency**: Normalized Levenshtein + token-overlap comparison across profile, NID, academic, and experience docs.
6. **Bangladeshi NID Format & 17-Digit Birth Year Prefix Check**: Validates 10/13/17-digit NID structure and verifies the 4-digit birth-year prefix on 17-digit NIDs matches the candidate's DOB.
7. **Age & Timeline Plausibility**: Catches underage applicants (`< 18`), implausible graduation ages (`< 16`), and inverted employment dates.
8. **Academic Scale & OCR Quality Checks**: Validates Bangladeshi University CGPA (`<= 4.00`) and SSC/HSC GPA (`<= 5.00`) bounds and OCR readability confidence.

---

## 4. Cryptographic Hash & QR Flow ([`backend/src/services/cryptoReport.js`](backend/src/services/cryptoReport.js))

1. When a case transitions to `VERIFIED`, a sorted **canonical JSON payload** is built containing the token (`JV-BD-YYYY-XXXXXX`), candidate identity digest, masked NID, district/division, risk score, verified timestamp, and SHA-256 hashes of all audited documents.
2. `payload_sha256 = SHA-256(canonicalPayloadJson)` is computed and persisted alongside a generated QR code PNG encoding `${PUBLIC_BASE_URL}/verify/${token}`.
3. Scanning the QR or querying `GET /api/public/verify/:token` recomputes `SHA-256(canonical_payload_json)` server-side and validates equality in constant time (`INTACT_VERIFIED` vs `TAMPERED_HASH_MISMATCH`).

---

## 5. Project Structure

```
Job-verify-ai-CSE3292/
├── backend/
│   ├── src/
│   │   ├── config/env.js
│   │   ├── data/bangladeshDistricts.js   # All 64 districts across 8 divisions
│   │   ├── db/database.js                # node:sqlite schema & WAL setup
│   │   ├── db/seed.js                    # Bangladeshi test cases & sample binary generator
│   │   ├── middleware/                   # JWT auth + Multer upload validation
│   │   ├── routes/                       # auth, districts, candidate, recruiter, verifications, publicVerify
│   │   ├── services/                     # stateMachine, ocrService, fraudDetector, cryptoReport, storageService, pipelineService
│   │   └── utils/sampleDocsGenerator.js  # Valid binary PNG & PDF generator for tests/demo
│   └── tests/pipeline.test.js            # Automated test suite (node --test)
├── frontend/
│   └── src/
│       ├── components/                   # Navbar, StatusBadge, StateTimeline, DistrictSelector, FraudFindingsPanel, PrintableReportModal, MonetizationPlans
│       └── pages/                        # LandingPage, AuthPage, CandidateDashboard, RecruiterDashboard, CaseDetailPage, PublicVerifyPage
├── samples/                              # Ready-to-upload clean & tampered PDF/PNG test files
├── scripts/dev.js                        # Cross-platform parallel dev launcher
└── package.json
```

---

## 6. Setup & Running Locally

### Prerequisites
- **Node.js >= 22.13** (tested on `v26.13.1`, uses built-in `node:sqlite` — no C++ build tools required)

### Installation
```bash
npm run install:all
```

### Seed Sample Bangladeshi Dataset & Test Kit
```bash
npm run seed
```
*(Note: The backend also seeds automatically on first launch if the database is empty.)*

### Run Development Servers (Backend `:5000` + Frontend `:5173`)
```bash
npm run dev
```
Or run separately:
```bash
npm run dev:backend
npm run dev:frontend
```

### Run Automated Tests & Production Build
```bash
npm test
npm run build
```

---

## 7. Live CSE 3292 Defense Demo Guide

1. **One-Click Demo Logins** on `/auth` (password for all demo accounts: `Demo@1234`):
   - **Recruiter (Sonali Tech & RMG Holdings):** `hr@sonalitech.demo.jobverify.bd`
   - **Recruiter (Padma Commercial Bank PLC):** `compliance@padmabank.demo.jobverify.bd`
   - **Verified Candidate (Dhaka - BUET):** `nusrat.dhaka@demo.jobverify.bd` (`JV-BD-2026-104821`)
   - **Under Review Candidate (Sylhet - SUST):** `sadia.sylhet@demo.jobverify.bd` *(ideal for live Approval -> QR sealing)*
   - **Flagged Candidate (Gazipur - Photoshop + Mismatch):** `tariqul.gazipur@demo.jobverify.bd`
   - **Pending Candidate (Bogura - RMG):** `rafiqul.bogura@demo.jobverify.bd` *(ideal for live AI OCR + Fraud scan)*
2. **Test Tampering Detection Live**:
   - Inside Candidate Dashboard or Case Detail, download `samples/tampered_photoshop_experience.pdf` or `samples/mismatched_name_forged_cgpa.pdf` from the **Defense Demo Test Kit** strip and upload it—watch the binary inspector and fraud detector catch the `Adobe Photoshop 2024` metadata and GPA/name mismatch immediately.
3. **Test Cryptographic QR / Token Lookup**:
   - Visit `/verify/JV-BD-2026-104821` (no login required) to see live SHA-256 hash verification and print the official audit certificate.
