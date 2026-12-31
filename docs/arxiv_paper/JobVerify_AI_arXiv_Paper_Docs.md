# JobVerify AI: Evidence-Gated Document and Employment Verification with Consent-Scoped Access and Tamper-Evident Auditability

**Authors:** Nowshin Tabussum Nowrin¹, Jannatul Ferdous²  
**Affiliation:** Department of Computer Science and Engineering, Northern University Bangladesh  
**Emails:** `irfaniktidar22@gmail.com` (N. T. Nowrin), `jf04599@gmail.com` (J. Ferdous)  
**Date:** December 2026 | **Track:** Software Engineering (`cs.SE`) / Cryptography & Security (`cs.CR`)

---

## Abstract

Pre-employment document verification in emerging labor markets such as Bangladesh remains slow, manual, and vulnerable to forged digital scans, while uncontrolled document sharing exposes candidates' National Identity (NID) numbers. Academic credential platforms commonly propose decentralized blockchains or institutional public-key infrastructures, yet those architectures require universities and small employers to deploy cryptographic node infrastructure before offering practical utility. Conversely, automated workflows that approve records solely from optical character recognition (OCR) or vision models introduce false-approval hazards. We present **JobVerify AI**, a centralized yet cryptographically auditable web verification architecture spanning all 64 districts across 8 divisions of Bangladesh without assuming pre-existing government or university APIs. Our design enforces a hard separation between advisory screening and credential approval via three backend-enforced controls: (1) deterministic binary file inspection, cross-document rule scoring, and pluggable OCR triage restricted strictly to advisory status; (2) time-bounded, revocable candidate consent governing recruiter visibility; and (3) a server-side state-machine gate blocking transition to `VERIFIED` without confirmed non-simulated institutional or employer evidence. Sensitive NID identifiers are encrypted at rest via AES-256-GCM with HMAC-SHA-256 blind indexing, approved payloads are sealed with canonical SHA-256 digests, QR tokens, and standalone PDF 1.4 reports, and all transitions enter a hash-chained SQLite audit log. Automated testing across 11 integration and adversarial red-team cases confirms ownership isolation, blocking of AI-only approvals (`HTTP 422`), tamper detection, and host-portable backup/restore, alongside measured sub-15 ms public lookup and linear *O*(*n*) audit-replay latencies.

**Keywords:** Employment Verification, Document Forensics, Candidate Consent Control, Authenticated Encryption, Tamper-Evident Audit Logs, Bangladesh.

---

## 1. Introduction

Hiring across geographically distributed labor markets requires verifying candidate identity records, academic certificates, and prior employment letters. In Bangladesh—spanning 64 administrative districts across 8 divisions—employers routinely inspect static PDF or image scans received over email and rely on informal telephone calls to registrars or former HR offices. Automated verification against national civil registries or university databases is rarely available to private recruiters. At the same time, consumer PDF and raster editors allow trivial manipulation of candidate names, dates, grades, and employer titles.

Prior verification systems largely assume either universal digital credential issuance—such as blockchain-anchored university diplomas [11–14]—or end-to-end automated OCR decisioning. Neither assumption fits immediate deployment across heterogeneous local employers: historical employment letters and un-digitized regional diplomas lack cryptographic issuer signatures, while relying on OCR or heuristic risk checks for automatic approval invites both false acceptances of clean-looking forgeries and false rejections of noisy scans.

This paper describes **JobVerify AI**, a full-stack Node.js, SQLite, and React platform engineered to make manual and institutional verification structured, consent-governed, and cryptographically checkable today without fabricated government API claims. Specifically, our work makes three software engineering contributions:

1. **Deterministic Advisory Triage vs. Hard Evidence Gating:** Automated metadata forensics, duplicate file-hash checks, pluggable OCR, and 8-category consistency scoring produce an advisory risk score (`advisoryOnly=true`), while a strict state-machine invariant rejects any approval lacking confirmed institutional or employer evidence (`HTTP 422`).
2. **Consent-Scoped PII Protection:** Bangladeshi NIDs (10, 13, or 17 digits) are protected via AES-256-GCM ciphertext envelopes and HMAC-SHA-256 blind indexes, and recruiters access cases and streamed document files solely under active, time-bounded candidate consent grants.
3. **Zero-Login Verification and Hash-Chained Auditing:** Approved records emit a verification token, canonical SHA-256 payload digest, QR image, and pure-Node PDF 1.4 report validated publicly without authentication, backed by a sequential SHA-256 hash-chained audit table and WAL-checkpointed backup/restore scripts.

We intentionally scope our empirical claims to what is verifiable in the running codebase: functional enforcement, adversarial security testing across 11 automated integration and red-team suites, deterministic behavior on 9 seeded synthetic profiles, and measured subsystem latency microbenchmarks. We make no claim of machine-learned visual forgery accuracy on real-world scanned corpora and explicitly examine that gap in Section 6.

---

## 2. Related Work

Existing verification research spans digital credentials, passive document forensics, privacy-preserving lookup, human-AI oversight, and tamper-evident logging. Table 1 summarizes how JobVerify AI differs from representative credential verification frameworks.

**Table 1:** Comparison of JobVerify AI with representative credential verification architectures.

| System | Core Infrastructure | Issuer Assumption | AI / OCR Role | Consent / PII Storage | Audit Structure |
|---|---|---|---|---|---|
| W3C VC [10] | Decentralized / DID | Issuer cryptographic keys | Not specified | Holder wallet | Issuer/ledger dependent |
| Blockcerts [11] | Blockchain + DB | Issuer node onboarding | None | Wallet + hashed metadata | On-chain tx log |
| Cerberus [12] | Permissioned chain | Accredited HEI nodes | None | Selective disclosure | Distributed ledger |
| Verifi-Chain [13] | Blockchain + IPFS | HEI registration | None | Public/IPFS hashes | Ethereum/ledger |
| ShikkhaChain [14] | Blockchain (BD) | Institutional onboarding | None | On-chain cert hashes | Distributed ledger |
| **JobVerify AI** | **Node.js + SQLite** | **None required (human source ref)** | **Advisory triage only** | **AES-GCM + HMAC + 30d Consent** | **SHA-256 SQLite hash chain** |

**Credential and Blockchain Systems.** Standardized W3C Verifiable Credentials [10] and university blockchain architectures [11–14] prevent diploma tampering by having universities sign or anchor credential digests on a ledger. ShikkhaChain [14] targets Bangladesh specifically with QR-enabled public verification. However, all ledger-based proposals share an adoption bottleneck: un-onboarded employers, legacy degrees, and non-academic work-experience letters cannot be validated without institutional node participation. JobVerify AI adopts QR and SHA-256 public verification without requiring prior blockchain adoption by issuers.

**Document Forensics and Human-AI Oversight.** Farid [7] categorized passive image forensics across pixel, format, camera, physical, and geometric cues. Open-source OCR engines such as Tesseract [8] extract text from scans, while classical Levenshtein edit distance [9] supports fuzzy name matching against OCR noise. Crucially, Amershi et al. [15] established human-AI design guidelines requiring systems to expose confidence limits and avoid blind automation when errors carry high consequences. JobVerify AI operationalizes this principle at the API boundary by returning `advisoryOnly=true` and blocking `VERIFIED` approval unless human-confirmed source evidence is recorded.

**Cryptographic Storage and Tamper-Evident Logs.** For NID confidentiality and verification integrity, our backend builds upon NIST SP 800-38D AES-GCM authenticated encryption [1], FIPS 180-4 SHA-256 hashing [2], and RFC 2104 HMAC [3]. Encrypted exact-match indexing draws conceptually from searchable symmetric encryption [4, 5] in a lightweight single-field HMAC form. Finally, our sequential audit chain reflects linear hash-linked logging analyzed by Crosby and Wallach [6], whose *O*(log *n*) History Tree data structures directly motivate our future scaling path.

---

## 3. Methodology and System Architecture

### 3.1 Threat Model and Trust Assumptions

JobVerify AI is designed to resist five concrete adversarial threats: (T1) *unauthenticated and unauthorized API access*, including cross-candidate Insecure Direct Object Reference (IDOR) attacks and direct static file reads from upload directories; (T2) *unconsented or post-revocation recruiter snooping*; (T3) *privilege escalation*, such as candidates self-registering as administrators or recruiters attempting to approve unverified cases; (T4) *upload spoofing and path traversal*, including non-document executables disguised with image/PDF MIME types; and (T5) *post-issuance payload tampering or offline database snapshot leakage*.

**Trusted Computing Base.** Unlike decentralized ledgers, JobVerify AI places trust in three components: (1) uncompromised `admin` accounts responsible for adjudicating institutional reference records; (2) secure provisioning of server cryptographic keys (`JWT_SECRET`, `PII_ENCRYPTION_KEY`, `PII_HMAC_KEY`) in production; and (3) host OS isolation of the local SQLite database. If an attacker gains full OS read/write access to both SQLite and host environment secrets, retrospective chain rewriting becomes possible.

### 3.2 Three-Layer Verification Pipeline

Figure 1 illustrates the overall architecture connecting role-isolated React dashboards to the Express API middleware, the three-layer pipeline, and SQLite persistence.

![Figure 1: Overall system architecture showing role-isolated clients, RBAC and consent enforcement, the three-layer verification pipeline, and portable SQLite storage.](figures/fig1_architecture.png)

* **Layer 1 — Deterministic Forensics and Optional OCR Screening (Advisory Only):** Uploaded bytes are validated via magic-byte headers rather than client-supplied MIME labels, accepting only `PDF`, `PNG`, `JPEG`, and `WebP` (`415 Unsupported Media Type` otherwise). Native parsers inspect PDF dictionaries and compressed streams (`zlib`), PNG `tEXt`/`iTXt` metadata, and generic XMP headers against 11 editing-software patterns (e.g., Adobe Photoshop, Canva, GIMP, iLovePDF, Foxit PhantomPDF) and compare PDF `/CreationDate` vs. `/ModDate`. When native text is absent and deterministic-only mode is disabled, the pipeline cascades optionally through external vision APIs (Gemini 2.0 Flash, OpenAI gpt-4o-mini) or local OCR (`Tesseract.js` with 12 s timeout, or Tesseract CLI). If no text can be extracted, empty fields and low confidence (0.25) are returned without fabricating values. Eight deterministic rule categories then compute an advisory risk score:

  **Equation (1):**  `S = 6  if  Σ pⱼ = 0;  else  min(100, max(4, Σ pⱼ))`

  where `pⱼ ∈ [20, 50]` denotes triggered rule penalties across file-header mismatches, editor metadata, cross-account SHA-256 duplicates, Levenshtein/Jaccard normalized name similarity (`< 0.72`), Bangladeshi 10/13/17-digit NID format and 17-digit birth-year prefix consistency, DOB/timeline plausibility (age ≥ 18, graduation age ≥ 16, non-inverted employment dates), grading scales (≤ 4.00 university CGPA, ≤ 5.00 SSC/HSC GPA), and OCR readability (`< 60%`). Scores map into `LOW` (`< 25`), `MEDIUM` (`25–54`), and `HIGH` (`≥ 55`).

* **Layer 2 — Scoped Consent and Manual Review Checklists:** Recruiter requests generate a consent tuple tied to `(recruiter_user_id, verification_id)` with scope `PROFILE_AND_DOCS` or `REPORT_ONLY` and a 30-day expiry. Every recruiter case view, document stream, and live Server-Sent Events (SSE) subscription verifies `status == 'GRANTED'` and non-expiration; revocation immediately cuts off document access (`HTTP 403`). Reviewers attach structured checklist decisions (`RECOMMEND_VERIFY`, `FLAG`, `REJECT`, `ESCALATE`).

* **Layer 3 — Hard Source-Evidence Gate and State Transitions:** Figure 2 formalizes the state machine. Transitions directly from `PENDING` to `VERIFIED` are rejected with `HTTP 409`. Approval to `VERIFIED` is permitted solely for administrators (`403` for recruiters) and passes an explicit database gate checking for at least one record in `verification_evidence` with status `VERIFIED_BY_SOURCE` from an enabled, authoritative source (`REGISTRAR_ATTESTATION`, `EMPLOYER_HR_CONFIRMATION`, or `NOTARIZED_PHYSICAL_CHECK`). Crucially, non-test live cases (`is_test_data=0`) reject simulated fixtures (`is_simulated=1`). Missing evidence returns `HTTP 422 SOURCE_EVIDENCE_REQUIRED`.

![Figure 2: Verification case state machine enforcing legal transitions (409 on illegal skips) and the mandatory source-evidence gate (422 for AI-only approval attempts).](figures/fig2_statemachine.png)

### 3.3 Privacy, Cryptographic Sealing, and Audit Chaining

To protect raw NID identifiers in backups and SQL dumps while still permitting exact-match lookup, NID values are encrypted using AES-256-GCM [1] with a SHA-256-derived 256-bit key *kₑ*, a fresh 12-byte random IV *r*, and a 16-byte authentication tag *T*ɢᴄᴍ:

**Equation (2):**  `E_kₑ(nid) = v1 || b64(r) || b64(T_GCM) || b64(C)`,   `B_kₕ(nid) = HMAC-SHA-256(kₕ, digits(nid))`

where *B*ₖₕ provides indexed equality queries [3]. Non-owner views receive only a deterministic digit mask (keeping the leading 4 and trailing 3 digits).

When a case enters `VERIFIED`, the backend constructs a recursively key-sorted canonical JSON payload combining candidate education metadata, masked NID, hashed NID digest, document SHA-256 values, and verified source-evidence references, computing `d = SHA-256(canon(payload))`, a token `JV-BD-YYYY-XXXXXX`, an embedded QR code linking to `/verify/<token>`, and a binary PDF 1.4 report. Subsequent public checks via `/api/public/verify/:tokenOrHash` recompute `SHA-256(canonical_payload_json)` on the server and inspect current status, flagging `TAMPERED_HASH_MISMATCH` if stored JSON was altered or `REVOKED_OR_FLAGGED` if a previously verified case is later flagged.

Every security-relevant action appends into `audit_logs` via an ordered SHA-256 hash chain [2, 6]:

**Equation (3):**  `hᵢ = SHA-256(canon(vᵢ, aᵢ, rᵢ, sᵢ^from, sᵢ^to, tᵢ, hᵢ₋₁))`,   `h₀ = 0⁶⁴`

verified sequentially by the Admin governance endpoint (`verifyAuditChain`) across `seq_no` ordering.

---

## 4. Implementation

JobVerify AI is implemented using Node.js (≥ 22.13.0) with built-in `node:sqlite` (WAL mode, 5,000 ms busy timeout), Express (4.21.2), Helmet CSP, custom fixed-window rate limiting, JWT (24 h access tokens and 60 s verification-scoped EventSource stream tokens), and a React 18 + Tailwind CSS frontend compiled by Vite (`frontend/`). The backend spans 33 source files (7,720 LOC) backed by 10 normalized SQLite tables and 11 indexes (`users`, `candidate_profiles`, `verifications`, `documents`, `consents`, `evidence_sources`, `verification_evidence`, `manual_reviews`, `audit_logs`, `integration_providers`), while the frontend spans 25 source files (5,932 LOC).

Server-side geographic validation (`bangladeshDistricts.js`) enforces all 64 districts across 8 divisions of Bangladesh (`Dhaka`, `Chattogram`, `Rajshahi`, `Khulna`, `Barishal`, `Sylhet`, `Rangpur`, `Mymensingh`). Candidate requests support full REST CRUD (`POST/GET/PATCH/DELETE`) via `candidateVerificationController.js`, while forbidding edits (`409`) once cryptographically sealed or unauthorized deletes (`403`) on recruiter-initiated cases. Static `/uploads` access is blocked (`401`); authorized files stream solely via `/api/documents/:docId/content` after consent/ownership checks and path-traversal normalization relative to `UPLOAD_DIR`. PDF 1.4 reports (`pdfReportService.js`) embed deflated RGB QR bitmaps directly via `pngjs` and `zlib`, avoiding external headless browser or Python binary dependencies. Production boot (`validateSecurityConfig`) aborts startup unless non-default ≥ 24-character secrets and an explicit `APP_BASE_URL`/`PUBLIC_BASE_URL`/`RENDER_EXTERNAL_URL` are provided. Portable host migration (`scripts/backup.js`, `scripts/restore.js`) uses `PRAGMA wal_checkpoint(TRUNCATE)` and `VACUUM INTO` verified against SHA-256 manifests. All external Bangladesh registry providers (`BD_NID_EC_GATEWAY`, `BD_EDU_BOARD_GATEWAY`) are transparently marked `DISABLED` (`is_real_government_api=0`).

---

## 5. System Evaluation and Discussion

Because no real-world ground-truth corpus of forged Bangladeshi documents was collected for this study, evaluation focuses strictly on: (1) automated functional and adversarial security test verification; (2) deterministic rule evaluation across the 9 seeded synthetic demonstration profiles; and (3) empirical microbenchmarks of cryptographic, forensic, audit, and HTTP paths. All measurements ran on Windows (Node.js v26.13.1, local SQLite, `OCR_PROVIDER=deterministic`) in an isolated temporary workspace.

### 5.1 Automated Integration and Red-Team Security Suite

Executing `node --test backend/tests/*.test.js` (993 LOC across 2 test suites) passed all **11/11 tests** in 6.53 s with zero failures or skipped assertions (Table 2).

**Table 2:** Automated backend integration and adversarial red-team test suite results (`node --test`, 11/11 passed in 6.53 s).

| Test Case Group | Verified Security / Functional Properties | Duration |
|---|---|---|
| District Catalog (`pipeline.test`) | Validates 8 divisions, 64 unique districts, and rejects unknown locations | 218.8 ms |
| Binary & OCR (`pipeline.test`) | Flags Photoshop + ModDate PDFs; extracts clean PNG text; blank PNG yields `null` | 8.0 ms |
| State Machine (`pipeline.test`) | Blocks `PENDING → VERIFIED` (`409`) and Low-Risk AI-only approval (`422`) | 2.3 ms |
| Public Integrity (`pipeline.test`) | Validates `JV-BD-2026-104821` hash, QR data URL, `%PDF-1.4` bytes, tamper flag | 644.7 ms |
| E2E Pipeline (`pipeline.test`) | NID encryption, consent grant/revoke, recruiter review, admin evidence seal | 1,803.0 ms |
| Auth & Persistence (`pipeline.test`) | Demo seeding, registration, custom-user preservation across DB restart | 1,579.1 ms |
| Sample Headers (`pipeline.test`) | Inline `PDF`/`PNG` headers and `404` HTML/JSON handling | 309.5 ms |
| Candidate CRUD (`pipeline.test`) | REST Create/Read/Update/Delete validation, ownership, sealed edit block | 278.4 ms |
| Red Team 1 (`redteam.test`) | Blocks cross-candidate IDOR (`403`), admin escalation (`403`), unauth stream (`401`) | 1,145.1 ms |
| Red Team 2 (`redteam.test`) | Pre-claim login block (`403`), quota limit (`402`), `.txt` upload (`415`), traversal (`403`) | 312.5 ms |
| Red Team 3 (`redteam.test`) | SQLi public probes (`404`), admin revocation, prod demo lock, cross-host backup/restore | 1,100.6 ms |

### 5.2 Synthetic Case Behavior: Advisory Risk vs. Evidence Gate

Table 3 lists deterministic risk scores and workflow states across all 9 seeded synthetic demonstration cases (16 generated documents). Notice the explicit separation of concerns illustrated between `ver-nusrat-001` and `ver-sadia-004`: `ver-nusrat-001` triggers a `CROSS_DOC_DOB_MISMATCH` warning (30/100, `MEDIUM` risk) yet transitions to `VERIFIED` because an authorized `VERIFIED_BY_SOURCE` fixture and manual review exist. Conversely, `ver-sadia-004` passes all 8 consistency checks (6/100, `LOW` risk) but remains blocked at `UNDER_REVIEW` (`422` upon attempted approval) because zero source evidence has been verified. Meanwhile, `ver-tariqul-003` (`FLAGGED`) and `ver-kamrul-006` (`REJECTED`) trigger 100/100 risk scores due to Adobe Photoshop / Canva tags, timeline/birth-year errors, and invalid CGPA (4.92 > 4.00).

**Table 3:** Seeded synthetic case matrix demonstrating decoupling between Layer-1 advisory risk and final verification status.

| Case ID | District | Docs | Score (Lvl) | Pass/8 | Triggered Findings / Workflow State |
|---|---|---|---|---|---|
| `ver-nusrat-001` | Dhaka | 3 | 30 (MED) | 7 | `VERIFIED` (evidence present despite DOB mismatch) |
| `ver-mahmudul-002` | Cumilla | 2 | 6 (LOW) | 8 | `VERIFIED` (evidence confirmed) |
| `ver-tariqul-003` | Gazipur | 3 | 100 (HIGH) | 4 | `FLAGGED`: NID prefix, name/DOB, Photoshop, ModDate |
| `ver-sadia-004` | Sylhet | 2 | 6 (LOW) | 8 | `UNDER_REVIEW` (blocked by Gate: 0 source evidence) |
| `ver-rafiqul-005` | Bogura | 2 | 30 (MED) | 7 | `PENDING` (`CROSS_DOC_DOB_MISMATCH`) |
| `ver-kamrul-006` | Khulna | 1 | 100 (HIGH) | 5 | `REJECTED`: Canva tag, GPA 4.92, grad age anomaly |
| `ver-farhana-007` | Rangpur | 1 | 6 (LOW) | 8 | `VERIFIED` (evidence confirmed) |
| `ver-mehedi-008` | Barishal | 1 | 6 (LOW) | 8 | `UNDER_REVIEW` (awaiting evidence) |
| `ver-tasnim-009` | Mymensingh | 1 | 6 (LOW) | 8 | `VERIFIED` (evidence confirmed) |

### 5.3 Subsystem Latency and Audit Scaling Benchmarks

Table 4 and Figure 3 present empirical timings across cryptographic primitives, forensic parsing, PDF generation, sequential audit-chain replay, and local Express HTTP endpoints. Cryptographic NID operations (AES-256-GCM at 0.038 ms median; HMAC-SHA-256 at 0.006 ms median) and deterministic inspection (0.065 ms PDF, 0.017 ms PNG, 0.191 ms 8-check analyzer) add negligible request overhead. Canonical payload SHA-256 + QR image sealing completes in 7.78 ms median, pure-Node PDF 1.4 generation (7,246 bytes) in 3.72 ms median, and public JSON lookup (`GET /api/public/verify/:token`) in 10.36 ms median. Notably, full loopback HTTP download of `/report.pdf` averaged 304.92 ms (306.17 ms median) despite sub-5 ms buffer assembly, indicating HTTP transport/response-buffering overhead on localhost binary streaming rather than PDF rendering cost. Audit-chain verification scales linearly with log size from 0.85 ms (*n* = 100) to 11.30 ms median (27.48 ms p95 at *n* = 2,000), confirming *O*(*n*) replay behavior.

**Table 4:** Measured runtime latencies (ms) across cryptographic, forensic, audit-scaling, and HTTP operations.

| Operation / Endpoint | Trials | Mean (ms) | Median (p50) | p95 (ms) |
|---|---|---|---|---|
| HMAC-SHA-256 NID blind index (`computeNidBlindIndex`) | 500 | 0.008 | 0.006 | 0.015 |
| AES-256-GCM encrypt + decrypt (`encryptPii` / `decryptPii`) | 500 | 0.066 | 0.038 | 0.175 |
| Binary PNG `tEXt`/`iTXt` inspection (`inspectBinaryDocument`) | 200 | 0.022 | 0.017 | 0.052 |
| Binary PDF forensic & stream inspection (clean / tampered) | 200 | 0.091 / 0.089 | 0.065 / 0.061 | 0.217 / 0.279 |
| 8-Category fraud analyzer (`analyzeVerificationFraud`) | 200 | 0.224 | 0.191 | 0.435 |
| Payload canonical SHA-256 + QR seal (`sealVerificationPayload`) | 30 | 8.843 | 7.776 | 14.218 |
| Native PDF 1.4 buffer build (`generateVerificationPdfBuffer`, 7,246 B) | 30 | 4.750 | 3.724 | 7.890 |
| Audit chain verification (`verifyAuditChain`, *n* = 100) | 50 | 1.029 | 0.849 | 2.013 |
| Audit chain verification (`verifyAuditChain`, *n* = 500) | 50 | 5.086 | 4.504 | 10.214 |
| Audit chain verification (`verifyAuditChain`, *n* = 1,000) | 50 | 7.041 | 6.743 | 12.186 |
| Audit chain verification (`verifyAuditChain`, *n* = 2,000) | 50 | 12.485 | 11.303 | 27.482 |
| Loopback `GET /api/health` | 100 | 5.605 | 5.156 | 8.905 |
| Loopback `GET /api/public/verify/JV-BD-2026-104821` | 100 | 10.447 | 10.364 | 14.187 |
| Loopback `GET /api/public/verify/.../report.pdf` | 30 | 304.918 | 306.173 | 321.755 |

![Figure 3: Measured latency distributions (a) and empirical linear O(n) scaling of audit-chain verification from 100 to 2,000 rows (b).](figures/fig3_benchmarks.png)

---

## 6. Limitations

Several limitations constrain the current system and evaluation:

1. **Absence of Real-World Corpus Ground Truth:** All integration tests and seeded demonstrations use synthetic fixtures; no empirical precision, recall, or character-error-rate evaluation has been conducted on real scanned Bangladeshi academic transcripts, photographed NIDs, or bilingual Bengali-English documents.
2. **Forensic Heuristic Fragility:** Metadata scanning detects editor strings (e.g., iLovePDF, Canva, Adobe Photoshop) in headers, which may trigger false positives when candidates compress genuine PDFs with consumer utilities, while sophisticated attackers can strip headers or re-photograph edited prints to evade string matching.
3. **Single-Admin Trust and Key-Management Tradeoffs:** While protected against recruiter and candidate tampering, unilateral insider compromise of the administrator role can attach fabricated non-simulated evidence. Static deterministic HMAC blind indexes leak NID equality across backup snapshots if *k*ₕ is exposed, and development mode permits fallback dev keys if `NODE_ENV` is not `production`.
4. **Single-Node Scalability:** SQLite WAL concurrency limits multi-writer horizontal scaling, and full sequential audit replay (`verifyAuditChain`) degrades linearly in *O*(*n*) as log volume reaches millions of events [6].

---

## 7. Future Work

Planned extensions prioritize empirical evaluation and cryptographic hardening: (1) curating a consenting corpus of real and synthetically altered bilingual Bengali-English scans to benchmark `Tesseract.js` and vision-language models alongside human-annotated forgery ground truth; (2) publishing periodic Merkle root anchors of the audit chain externally (reducing consistency verification from *O*(*n*) to *O*(log *n*) [6] and mitigating SQLite host tampering); (3) replacing single-admin attestation trust with asymmetric registrar-signed verification tokens or multi-admin quorums; and (4) evaluating key-rotation wrappers and PostgreSQL migration paths under concurrent load testing.

---

## 8. Conclusion

JobVerify AI demonstrates an immediately deployable middle ground between informal manual hiring checks and heavy institutional blockchain networks. By enforcing candidate-revocable consent, AES-256-GCM identity confidentiality, advisory deterministic forensics, a hard `HTTP 422` source-evidence gate, and public SHA-256/QR verification inside a portable Node.js and SQLite codebase, the architecture protects candidates and verifiers without assuming absent government APIs. Automated execution of 11 test suites and subsystem benchmarks confirm the implementation's correctness, security boundary isolation, and practical runtime efficiency, while highlighting clear empirical and scalability avenues for future research.

---

## References

1. M. Dworkin, "Recommendation for Block Cipher Modes of Operation: Galois/Counter Mode (GCM) and GMAC," National Institute of Standards and Technology (NIST), NIST Special Publication 800-38D, Nov. 2007.
2. National Institute of Standards and Technology, "Secure Hash Standard (SHS)," U.S. Department of Commerce, FIPS PUB 180-4, Aug. 2015.
3. H. Krawczyk, M. Bellare, and R. Canetti, "HMAC: Keyed-Hashing for Message Authentication," Internet Engineering Task Force (IETF), RFC 2104, Feb. 1997.
4. D. X. Song, D. Wagner, and A. Perrig, "Practical Techniques for Searches on Encrypted Data," in *Proceedings of the IEEE Symposium on Security and Privacy (S&P)*, 2000.
5. R. Curtmola, J. Garay, S. Kamara, and R. Ostrovsky, "Searchable Symmetric Encryption: Improved Definitions and Efficient Constructions," in *Proceedings of the 13th ACM Conference on Computer and Communications Security (CCS)*, 2006.
6. S. A. Crosby and D. S. Wallach, "Efficient Data Structures for Tamper-Evident Logging," in *Proceedings of the 18th USENIX Security Symposium*, 2009.
7. H. Farid, "Image Forgery Detection," *IEEE Signal Processing Magazine*, vol. 26, no. 2, pp. 16–25, 2009, doi: 10.1109/MSP.2008.931079.
8. R. Smith, "An Overview of the Tesseract OCR Engine," in *Proceedings of the Ninth International Conference on Document Analysis and Recognition (ICDAR)*, pp. 629–633, 2007, doi: 10.1109/ICDAR.2007.56.
9. V. I. Levenshtein, "Binary codes capable of correcting deletions, insertions, and reversals," *Soviet Physics Doklady*, 1966.
10. M. Sporny, D. Longley, and D. Chadwick, "Verifiable Credentials Data Model v1.1," World Wide Web Consortium (W3C), W3C Recommendation, Mar. 2022.
11. W. Gräther, S. Kolvenbach, R. Ruland, J. Schütte, C. Torres, and F. Wendland, "Blockchain for Education: Lifelong Learning Passport," in *Proceedings of the 1st ERCIM Blockchain Workshop*, EUSSET, 2018.
12. A. Tariq, H. B. Haq, and S. T. Ali, "Cerberus: A Blockchain-Based Accreditation and Degree Verification System," *IEEE Transactions on Computational Social Systems*, vol. 10, no. 4, pp. 1503–1514, 2023, doi: 10.1109/TCSS.2022.3188453.
13. T. Rahman, S. I. Mouno, A. M. Raatul, A. K. A. Azad, and N. Mansoor, "Verifi-Chain: A Credentials Verifier using Blockchain and IPFS," arXiv preprint arXiv:2307.05797, 2023.
14. A. Farabi, I. Khandaker, J. Ahsan, I. K. Shanto, N. Jahan, and M. J. Khan, "ShikkhaChain: A Blockchain-Powered Academic Credential Verification System for Bangladesh," arXiv preprint arXiv:2508.05334, 2025.
15. S. Amershi, D. Weld, M. Vorvoreanu, A. Fourney, B. Nushi, P. Collisson, J. Suh, S. Iqbal, P. N. Bennett, K. Inkpen, J. Teevan, R. Kikin-Gil, and E. Horvitz, "Guidelines for Human-AI Interaction," in *Proceedings of the 2019 CHI Conference on Human Factors in Computing Systems (CHI '19)*, 2019, doi: 10.1145/3290605.3300233.
