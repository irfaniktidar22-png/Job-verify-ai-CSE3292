# JobVerify AI (CSE3292 Project)

> **Coverage:** All **64 Districts** across **8 Divisions** of Bangladesh  
> **Tech Stack:** React + Tailwind CSS (Vite) • Node.js + Express • SQLite (`node:sqlite`) • AES-256-GCM PII Encryption • SHA-256 & QR Code • Native PDF 1.4 Report Generator

**JobVerify AI** is an evidence-based document and employment verification platform MVP built for university software engineering evaluation (CSE3292). It connects **Candidates**, **Recruiters**, and **Verification Administrators** through role-based dashboards, explicit candidate consent management, advisory OCR & consistency screening, mandatory source-evidence verification, downloadable PDF reports, and public QR/SHA-256 verification.

---

## 1. Three Dashboards & Core Features

1. **Candidate Dashboard (`/candidate`)**
   - Register/login, manage profile & Bangladeshi NID (encrypted at rest via AES-256-GCM + HMAC blind index).
   - Upload documents (`NID_FRONT`, `NID_BACK`, `SSC_HSC_CERTIFICATE`, `UNIVERSITY_DEGREE`, `EXPERIENCE_LETTER`, `OTHER`) with magic-byte validation and authenticated private streaming (`/api/documents/:docId/content`).
   - Grant or revoke **Recruiter Access Consent** per request (`Consent` tab).
   - Track live status via Server-Sent Events (SSE), view OCR & advisory consistency results, and download **PDF verification reports**.

2. **Recruiter Dashboard (`/recruiter`)**
   - Initiate verification requests for existing or invited candidates (enforces plan quota and triggers explicit candidate consent).
   - View **only** organization-requested or consented cases, filter by status, risk level, or all 64 districts.
   - Submit **Manual Review Checklists** and institutional/HR **Source Evidence** (`SUBMITTED` for Admin verification).

3. **Admin Dashboard (`/admin`)**
   - Monitor platform KPIs, live vs. synthetic demo cases, and 64-district coverage.
   - Adjudicate submitted source evidence (`VERIFIED_BY_SOURCE` / `REJECTED`), record manual verification checklists, and perform final `VERIFIED` approval (strictly blocked without verified source evidence).
   - Manage user/organization accounts (`ACTIVE` / `SUSPENDED`), inspect hash-chained **Global Audit Logs**, and verify **Source & Integration Status** (transparently confirming zero fabricated government APIs).

4. **Public QR / Token Validation (`/verify` and `/verify/:token`)**
   - Validate any `JV-BD-YYYY-XXXXXX` token or 64-character SHA-256 payload hash without logging in.
   - Recomputes payload SHA-256 on the server, shows verified source evidence citations (with masked NID), downloads public PDF/JSON reports, and checks original files via SHA-256 comparison (`check-file`).

---

## 2. Three-Layer Verification Integrity Policy

- **Layer 1 — AI / OCR Screening (Advisory Only):** Binary metadata inspection, 11 editing-tool signatures, PDF date checks, duplicate SHA-256 detection, and 8-point consistency scoring generate a `0–100` advisory risk score. AI screening **never** classifies a document as authentic alone.
- **Layer 2 — Manual Review Checklist:** Recruiters and Admins record structured verification observations and decisions.
- **Layer 3 — Mandatory Source Evidence Gate:** Transitioning any case to `VERIFIED` enforces a hard backend gate (`422 SOURCE_EVIDENCE_REQUIRED`) requiring at least one `VERIFIED_BY_SOURCE` institutional/employer/notary evidence record (and live non-test cases cannot use sandbox test evidence).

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

## 3. OCR & PDF Generation Notes

- **OCR (`backend/src/services/ocrService.js`):** Extracts embedded PDF streams (`Tj`/`TJ` + `FlateDecode`), PNG `tEXt`/`iTXt` chunks, and EXIF/XMP metadata locally. Supports optional `tesseract.js` / local `tesseract` CLI / Gemini Vision / OpenAI Vision when installed or configured; unreadable images without extracted text honestly report low OCR confidence for manual review rather than fabricating profile fields.
- **PDF Reports (`backend/src/services/pdfReportService.js`):** Generates binary `%PDF-1.4` verification reports directly on the backend with embedded QR PNG images (via `pngjs` + `zlib`), masked NID, AI advisory disclaimer, verified source evidence citations, SHA-256 checksum, and a `SYNTHETIC DEMONSTRATION DATA` banner on test cases.

---

## 4. Installation & Running Locally

### Prerequisites
- **Node.js >= 22.13** (uses built-in `node:sqlite` and `node:test`)

### 1. Install Dependencies
*(If packages are not already installed in `backend/node_modules` and `frontend/node_modules`)*
```bash
npm run install:all
```

### 2. Seed Synthetic Demo Data
*(Note: Starting the server also auto-seeds demo records if absent while preserving custom users)*
```bash
npm run seed
```

### 3. Run Application (Backend `:5000` + Frontend `:5173`)
```bash
npm run dev
```
Open [http://localhost:5173](http://localhost:5173).

### 4. Run Tests & Production Build
```bash
npm test
npm run build
```

---

## 5. Synthetic Demonstration Accounts (Test Data Only)

> All seeded demo accounts and sample files are tagged `is_test_data = 1` and labeled as synthetic demo data. Password for all demo accounts: **`Demo@1234`**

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
