# Initial Research Paper Draft (Version 1) and Independent Peer Review Report

---

## Part I: Initial Draft (Version 1)

### 1. Title
**JobVerify AI: An Evidence-Gated Document and Employment Verification Platform for Bangladesh with Consent-Scoped Access and Cryptographic Auditability**

**Authors:**  
Nowshin Tabussum Nowrin (`irfaniktidar22@gmail.com`) and Jannatul Ferdous (`jf04599@gmail.com`)  
Department of Computer Science and Engineering, Northern University Bangladesh

---

### 2. Abstract
Pre-employment document verification in emerging labor markets such as Bangladesh remains predominantly manual, fragmented, and slow, exposing employers to forged certificates and candidates to unchecked sharing of National Identity (NID) records. Prior academic solutions rely heavily on permissioned or public blockchains that demand institutional node onboarding before offering practical utility. We present **JobVerify AI**, a full-stack web verification architecture covering all 64 districts across 8 administrative divisions of Bangladesh without assuming pre-existing government or university APIs. Our design separates automated document screening from final credential adjudication through a three-layer architecture: (1) automated binary inspection, OCR extraction, and an 8-category risk scoring engine explicitly restricted to advisory status; (2) time-bounded, revocable candidate consent governing recruiter document visibility; and (3) a strict backend evidence gate preventing transition to `VERIFIED` status without verified institutional or employer source records. Sensitive NID values are encrypted at rest via `AES-256-GCM` with `HMAC-SHA-256` blind indexing, while approved records receive a canonical `SHA-256` digest, scannable QR token, and standalone PDF 1.4 verification report, alongside a hash-chained SQLite audit log. Verification on 11 automated integration and adversarial red-team test suites confirms zero IDOR leaks, blocking of AI-only approvals (`HTTP 422`), tamper detection on modified payloads, and portable backup/restore across hosts.

### 3. Keywords
Employment Verification, Document Forensics, Candidate Consent Management, AES-256-GCM, Tamper-Evident Audit Log, Bangladesh.

### 4. Introduction
Employers hiring across multiple geographic regions must authenticate identity documents, academic transcripts, and prior employment letters. In Bangladesh—spanning 64 districts across 8 divisions—most organizations still inspect emailed PDF scans manually or conduct unstructured telephone checks, because centralized digital registries (such as live Election Commission NID or Education Board APIs) are unavailable to typical private recruiters. Meanwhile, affordable graphics and PDF editors enable realistic alteration of dates, GPAs, and institutional seals.

Existing research addresses credential fraud mostly through institutional blockchain issuance, requiring universities to sign diplomas onto Ethereum or Hyperledger before hiring checks occur. However, small and medium enterprises, legacy institutions, and nationwide candidates cannot wait for universal blockchain adoption. Conversely, naive "AI verification" systems that auto-approve documents based purely on OCR or LLM vision output invite catastrophic false positives and adversarial evasion.

JobVerify AI investigates a practical alternative: a centralized yet cryptographically verifiable three-role workflow (*Candidate*, *Recruiter*, *Verification Administrator*) that treats automated OCR and metadata checks strictly as **advisory triage** while enforcing human accountability, explicit candidate consent, and hard institutional evidence gating in backend code.

### 5. Related Work
Digital credential ecosystems such as W3C Verifiable Credentials [Sporny et al., 2022] and Blockcerts-style blockchain diplomas [Gräther et al., 2018] standardize issuer-signed credentials. Bangladesh-focused academic frameworks including *Cerberus* [Tariq et al., 2023], *Verifi-Chain* [Rahman et al., 2023], and *ShikkhaChain* [Farabi et al., 2025] combine smart contracts, IPFS, and QR verification to curb fake degrees. However, blockchain-centric designs require participating universities to operate cryptographic issuance infrastructure and struggle with retrospective verification of historical paper employment letters.

In document forensics, Farid [2009] surveyed passive tampering artifacts, while Tesseract [Smith, 2007] enabled open-source OCR pipelines. Amershi et al. [2019] emphasized human-AI interaction guidelines where automated outputs expose uncertainty and preserve human override. For backend privacy and logging, NIST SP 800-38D [Dworkin, 2007] standardizes AES-GCM authenticated encryption, RFC 2104 [Krawczyk et al., 1997] defines HMAC, Song et al. [2000] and Curtmola et al. [2006] formalize encrypted search/blind indexing, and Crosby and Wallach [2009] demonstrate tamper-evident hash logs. JobVerify AI synthesizes these security primitives into a unified, deployable Node.js/SQLite platform tailored for non-blockchain pre-employment workflows in Bangladesh.

### 6. Methodology / System Architecture
JobVerify AI models verification around three principles:
1. **Strict Three-Layer Verification Policy:**
   - *Layer 1 (Advisory AI/OCR Screening):* Binary magic-byte filtering accepts only `PDF`, `PNG`, `JPEG`, or `WebP`, rejects spoofed MIME types (`HTTP 415`), scans for 11 editing-tool signatures (`Adobe Photoshop`, `Canva`, `GIMP`, `iLovePDF`, etc.), compares PDF `/CreationDate` vs. `/ModDate`, checks duplicate `file_sha256` reuse across accounts, and runs optional OCR (`Gemini Vision`, `OpenAI Vision`, `Tesseract.js`, or CLI) with deterministic regex parsing (`parseBangladeshiFieldsFromText`). An 8-category analyzer computes `riskScore` (`6..100`, capped) using Levenshtein/Jaccard name matching (`>= 0.72` threshold) and domain rules (10/13/17-digit NID formats, birth-year prefixes on 17-digit NIDs, CGPA `<= 4.00` vs. GPA `<= 5.00`, timeline ordering).
   - *Layer 2 (Consent & Manual Checklist):* Candidates grant or revoke per-verification consent (`30`-day TTL, `PROFILE_AND_DOCS` or `REPORT_ONLY`). Recruiters cannot access candidate cases or private document streams (`403 Forbidden`) once consent expires or is revoked. Reviewers record structured manual checklists.
   - *Layer 3 (Hard Source-Evidence Gate & Cryptographic Sealing):* Transitioning any case to `VERIFIED` is restricted to Admins (`403` for Recruiters) and blocked (`422 SOURCE_EVIDENCE_REQUIRED`) unless at least one non-simulated `VERIFIED_BY_SOURCE` record (`REGISTRAR_ATTESTATION`, `EMPLOYER_HR_CONFIRMATION`, or `NOTARIZED_PHYSICAL_CHECK`) exists. Passing the gate generates a `JV-BD-YYYY-XXXXXX` token, deterministic sorted-JSON `SHA-256` payload digest, QR image, and PDF 1.4 certificate.
2. **Confidentiality & Tamper-Evidence:** NID numbers use `AES-256-GCM` (`v1:iv:tag:ciphertext`) with `HMAC-SHA-256` blind indexes for lookup; all sensitive actions append into `audit_logs` linked via `prev_entry_hash` -> `entry_hash`.

### 7. Implementation
Implemented in Node.js (`>=22.13.0`, built-in `node:sqlite` WAL mode) and React 18 + Tailwind CSS (`frontend/`). Backend comprises 33 source modules (`7,720` LOC), 10 SQLite tables, 11 indexes, JWT Bearer auth + 60s scoped SSE stream tokens, Express rate limiting, and a pure-Node PDF 1.4 writer (`pngjs` + `zlib`) with zero external PDF binaries. All 64 districts across 8 Bangladesh divisions are validated server-side via `bangladeshDistricts.js`. Portable snapshots (`scripts/backup.js`, `scripts/restore.js`) use `PRAGMA wal_checkpoint(TRUNCATE)` and `VACUUM INTO` verified against SHA-256 manifests.

### 8. Results and Discussion
Automated execution via `node --test` passed all `11/11` test suites (`6.53s`), validating: (i) all 64 districts/8 divisions; (ii) Photoshop PDF / metadata / blank-PNG anti-fabrication; (iii) `409` skip blocks and `422` missing-evidence blocks; (iv) cross-candidate IDOR blocking (`403`), privilege escalation blocking, `402` quota enforcement, `415` spoofing block, path traversal blocking (`403`), SQL injection resilience, and backup/restore across hosts. Microbenchmarks demonstrate sub-millisecond `AES-256-GCM` (`0.038 ms` p50), `HMAC-SHA-256` (`0.006 ms` p50), binary inspection (`0.065 ms` p50 for PDF), and 8-check fraud scoring (`0.191 ms` p50), while audit-chain verification scales linearly from `0.85 ms` (`100` rows) to `11.30 ms` (`2,000` rows). On seeded synthetic data, `ver-nusrat-001` (`30/100` Medium Risk) reached `VERIFIED` after verified evidence was supplied, while `ver-sadia-004` (`6/100` Low Risk) remained blocked at `UNDER_REVIEW` without source evidence.

### 9. Limitations
No real-world Bangladesh university or employer corpus was evaluated; all seeded cases use synthetic fixtures (`is_test_data=1`), and automated tests run with `OCR_PROVIDER=deterministic`. External government APIs (`BD_NID_EC_GATEWAY`, `BD_EDU_BOARD_GATEWAY`) are intentionally disabled (`is_real_government_api=0`). PDF metadata heuristics cannot catch screenshot-reprinted forgeries lacking software strings. Sequential SQLite audit-chain replay scales linearly $O(n)$.

### 10. Future Work
Evaluate OCR precision/recall on real bilingual Bengali/English noisy scans; anchor daily audit chain Merkle roots externally; replace linear $O(n)$ verification with $O(\log n)$ history trees; pilot institutional integrations with Bangladeshi university registrars.

### 11. Conclusion
JobVerify AI demonstrates that practical, privacy-preserving verification without pre-existing blockchain or government APIs is achievable through consent scoping, advisory forensics, mandatory institutional evidence gating, and tamper-evident cryptographic sealing.

### 12. References
[Lists cited works by Dworkin, NIST FIPS 180-4, Krawczyk et al., Song et al., Curtmola et al., Crosby & Wallach, Farid, Smith, Levenshtein, Sporny et al., Gräther et al., Tariq et al., Rahman et al., Farabi et al., and Amershi et al.]

---

## Part II: Independent Critical Peer Reviewer Report

**Reviewer Verdict:** *Major Revisions Required Prior to Archival Release*

### Summary Evaluation
This manuscript presents a cleanly engineered full-stack document and employment verification platform (*JobVerify AI*) tailored for the Bangladeshi context. The strongest original architectural idea is the **strict separation between non-authoritative automated screening and a hard backend institutional-evidence gate (`HTTP 422`)**, paired with revocable candidate consent and encrypted NID blind indexing. However, Draft 1 contains several overstatements, missing threat-model details, missing architectural precision, and unexamined empirical gaps that must be addressed before submission to arXiv.

### Major Issues

1. **Terminological Overclaim ("AI Verification" vs. Deterministic Rule-Based Screening):**
   - *Critique:* The paper refers to "JobVerify AI" and "AI screening" throughout, yet Section 8's automated evaluation ran exclusively under `OCR_PROVIDER=deterministic`, and the fraud engine (`fraudDetector.js` + `ocrService.js`) implements *deterministic* signature checks (magic bytes, 11 string regexes, creation/modification date comparison, SHA-256 deduplication, and Levenshtein/Jaccard thresholds). Calling this system "AI fraud detection" risks misleading reviewers into expecting trained deep-learning visual forgery classifiers or benchmarked vision-language models.
   - *Required Fix:* Explicitly distinguish the core deterministic forensic and rule-based consistency engine from the optional external OCR/VLM extraction plugins (`Tesseract.js`, `Gemini Vision`, `OpenAI Vision`), clearly positioning the software engineering contribution as *evidence-gated workflow integrity and advisory triage* rather than novel machine learning.

2. **Lack of Real-World Ground-Truth Dataset and Forensic False-Positive Evaluation:**
   - *Critique:* The evaluation relies entirely on `9` synthetic seeded profiles, `16` generated test fixtures, and `11` unit/integration tests. There is zero empirical measurement of OCR accuracy (precision/recall/CER) on real scanned certificates, particularly bilingual Bengali-English documents, and zero study of **false-positive rates** on legitimate candidates who innocently use tools like `iLovePDF` or `Canva` to compress or merge genuine PDF transcripts before job upload.
   - *Required Fix:* Do **not** invent accuracy numbers. Reframe Section 8 explicitly as *System Verification, Security Testing, and Runtime Performance Evaluation*, present the exact per-case deterministic behavior of all 9 seeded synthetic profiles in a structured table, and explicitly isolate the lack of real-world document accuracy and false-positive studies as a central limitation.

3. **Centralized Administrator Trust Assumption and Internal Threat Vulnerability:**
   - *Critique:* While the paper compares itself against decentralized blockchain systems (`Cerberus`, `Verifi-Chain`, `ShikkhaChain`), JobVerify AI delegates unilateral authority to the `admin` role to mark `verification_evidence` as `VERIFIED_BY_SOURCE` and approve `VERIFIED` state. Furthermore, the hash chain in `audit_logs` is stored inside the same local SQLite database; an attacker with host OS / SQLite write access could rewrite historical rows and recompute `entry_hash` sequentially without detection unless root digests are externally anchored.
   - *Required Fix:* Add a formal **Threat Model & Trust Assumptions** subsection defining what adversaries are mitigated (unauthenticated attackers, cross-candidate IDOR, unconsented/revoked recruiters, privilege escalation, SQLite read-only backup leakage, PDF text spoofing, post-issuance row tampering detected by payload SHA-256) vs. **out-of-scope trusted actors** (uncompromised Platform Admin accounts and host OS key storage). Clearly report linear $O(n)$ audit verification complexity and note external root anchoring as future hardening.

4. **Unexplained End-to-End HTTP PDF Latency and Configuration Edge Cases:**
   - *Critique:* Draft 1 notes `generateVerificationPdfBuffer` takes `3.72 ms` (p50), yet the actual HTTP benchmark `GET /api/public/verify/:token/report.pdf` measured `306.17 ms` (p50) (`~80x` higher). Draft 1 fails to report or investigate/explain this disparity, and omits discussion of key-management edge cases (hardcoded dev defaults in `env.js` when `NODE_ENV != 'production'`, deterministic leakage of identical NIDs across rows via static HMAC keys, and SQLite single-writer contention).
   - *Required Fix:* Inspect/explain the measured HTTP PDF latency transparently (report exact measurements without speculation if unprofiled, or profile why `hydrateVerification`/`morgan`/`send` adds overhead — actually let's measure/check `pdfReportService.js` right now before revising so we know for sure!), and explicitly discuss `validateSecurityConfig` production guards and key-rotation/HMAC tradeoffs.

### Minor Issues
5. **Formal Mathematical Notation Missing:** Draft 1 describes `AES-256-GCM`, `HMAC-SHA-256`, the `prev_entry_hash -> entry_hash` recurrence, and the `riskScore` mapping only in prose. Provide concise equations using consistent notation.
6. **Comparison Matrix Needed in Related Work:** Add a clean comparative table contrasting JobVerify AI with W3C VC, Cerberus, Verifi-Chain, and ShikkhaChain across *Deployment Prerequisite*, *Source Verification Model*, *Consent Revocation*, *PII Storage*, and *Audit Data Structure*.
7. **Database / Codebase Metrics Accuracy:** Report the exact measured table schema (`10` tables, `11` indexes—including `users`, `candidate_profiles`, `verifications`, `documents`, `consents`, `evidence_sources`, `verification_evidence`, `manual_reviews`, `audit_logs`, `integration_providers`) cleanly and ensure consistent figure/table cross-references.
8. **Prose Tightening:** Eliminate casual phrasing ("sub-millisecond ... while audit-chain..."), expand acronyms (`IDOR`, `SSE`, `WAL`, `NID`, `RMG`) on first use, and ensure every `\cite{...}` corresponds directly to a verified entry in `.bib`.
