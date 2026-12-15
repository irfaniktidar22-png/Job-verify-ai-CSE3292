# Job Verify AI (CSE Project)

> **Project:** CSE Project  
> **Coverage:** All **64 Districts** across **8 Divisions** of Bangladesh  
> **Tech Stack:** React + Tailwind CSS (Vite) • Node.js + Express • SQLite (`node:sqlite`) • SHA-256 & QR Code

**Job Verify AI** is a complete document and employment verification system built for university software engineering evaluation (CSE Project). Candidates can register, upload NID cards, academic certificates, and job experience letters, and track their **Document Verification Status**. Recruiters can review candidate submissions, approve or flag requests, and generate a **QR code + Security Hash (SHA-256)** that anyone can check online without logging in.

---

## 1. Main Features

1. **Candidate Dashboard (`/candidate`)**
   - Edit personal details (NID number, date of birth, district, education, and job info).
   - **Add Document** (`NID_FRONT`, `NID_BACK`, `SSC_HSC_CERTIFICATE`, `UNIVERSITY_DEGREE`, `EXPERIENCE_LETTER`, `OTHER`).
   - Click **Verify Document** to run text extraction (OCR) and editing/mismatch checks.
   - Track status (`Pending → Under Review → Verified / Flagged / Rejected`), view **My Documents**, download a verification report, and share a QR code.

2. **Recruiter Dashboard (`/recruiter`)**
   - Filter verification requests by status, risk level, district (all 64 districts), or search text.
   - Request verification for an existing or new candidate.
   - Review uploaded documents and approve, flag, or reject requests with notes.
   - View 64-district summary stats and switch service plans.

3. **Public Check QR / Token (`/verify` and `/verify/:token`)**
   - Anyone can verify a token (such as `JV-BD-2026-104821`) or a 64-character SHA-256 hash without logging in.
   - Recomputes the SHA-256 hash on the server to confirm the record has not been changed, while masking full NID digits.

---

## 2. Document Verification Status Flow

Status updates are checked in [`backend/src/services/stateMachine.js`](backend/src/services/stateMachine.js). Invalid status jumps (like skipping directly from `PENDING` to `VERIFIED`) return HTTP `409 Conflict`.

```
                  ┌──────────────────────────────────┐
                  ▼                                  │
[PENDING] ──▶ [UNDER_REVIEW] ──▶ [VERIFIED] ───▶ [FLAGGED]
    │               │                                ▲
    │               ├───────────────────────────────┘
    │               ▼
    └──────────▶ [REJECTED] ──(resubmit docs)──▶ [PENDING]
```

---

## 3. Document Checks & Text Extraction

- **Text Extraction (`backend/src/services/ocrService.js`)**: Supports Gemini Vision (`GEMINI_API_KEY`), OpenAI Vision (`OPENAI_API_KEY`), Tesseract CLI, or built-in offline PDF/PNG text and metadata reading (`auto` mode works with zero API keys).
- **8-Point Fraud & Tampering Check (`backend/src/services/fraudDetector.js`)**:
  1. File header vs. uploaded file type check (`%PDF-`, PNG, JPEG, WebP).
  2. Editing tool detection in metadata (Photoshop, GIMP, Canva, Picsart, Illustrator, iLovePDF, etc.).
  3. PDF modified date vs. creation date check.
  4. Duplicate file hash check across different candidate accounts.
  5. Name comparison between profile and uploaded documents.
  6. Bangladesh NID format check (10, 13, or 17 digits) and 17-digit birth year prefix check.
  7. Age (`>= 18`), graduation year, and employment date checks.
  8. University CGPA (`<= 4.00`), SSC/HSC GPA (`<= 5.00`), and OCR readability checks.

---

## 4. Project Structure

```
Job-verify-ai-CSE3292/
├── backend/
│   ├── src/
│   │   ├── config/env.js
│   │   ├── data/bangladeshDistricts.js   # All 64 districts across 8 divisions
│   │   ├── db/database.js                # SQLite schema & connection
│   │   ├── db/seed.js                    # Sample candidates, recruiters & test PDFs/PNGs
│   │   ├── middleware/                   # Auth & file upload validation
│   │   ├── routes/                       # auth, districts, candidate, recruiter, verifications, publicVerify
│   │   ├── services/                     # stateMachine, ocrService, fraudDetector, cryptoReport, storageService, pipelineService
│   │   └── utils/sampleDocsGenerator.js  # Sample PNG & PDF generator
│   └── tests/pipeline.test.js            # Automated test suite (node --test)
├── frontend/
│   └── src/
│       ├── components/                   # Navbar, StatusBadge, StateTimeline, DistrictSelector, FraudFindingsPanel, PrintableReportModal, AccountPlans, DocumentUploadCard, OcrExtractionCard
│       ├── pages/                        # LandingPage, AuthPage, CandidateDashboard, RecruiterDashboard, CaseDetailPage, PublicVerifyPage
│       └── utils/docTypes.js             # Human-readable document type labels
├── samples/                              # Ready-to-upload clean & edited sample PDF/PNG files
├── scripts/dev.js                        # Starts backend + frontend dev servers together
└── package.json
```

---

## 5. How to Run

### Prerequisites
- **Node.js >= 22.13** (uses built-in `node:sqlite`)

### Install Dependencies
```bash
npm run install:all
```

### Seed Sample Data
```bash
npm run seed
```

### Run App (Backend `:5000` + Frontend `:5173`)
```bash
npm run dev
```

### Run Tests & Build
```bash
npm test
npm run build
```

---

## 6. Demo Accounts (Password: `Demo@1234`)

- **Recruiter (Sonali Tech & RMG Holdings):** `hr@sonalitech.demo.jobverify.bd`
- **Recruiter (Padma Commercial Bank PLC):** `compliance@padmabank.demo.jobverify.bd`
- **Candidate (Verified — Dhaka):** `nusrat.dhaka@demo.jobverify.bd` (`JV-BD-2026-104821`)
- **Candidate (Under Review — Sylhet):** `sadia.sylhet@demo.jobverify.bd`
- **Candidate (Flagged — Gazipur):** `tariqul.gazipur@demo.jobverify.bd`
- **Candidate (Pending — Bogura):** `rafiqul.bogura@demo.jobverify.bd`
