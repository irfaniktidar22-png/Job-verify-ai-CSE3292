# Revision Summary, Remaining Limitations, and Manual Verification Checklist

## 1. Summary of Peer-Review Revisions (Draft 1 -> Revised `main.tex`)

Every major and minor issue raised in [`draft_v1_and_review.md`](draft_v1_and_review.md) was resolved systematically:

1. **Removed "AI Fraud Detection" Overclaiming:** Replaced vague claims of AI classification with an explicit engineering distinction between the core **deterministic binary/rule-based triage engine** (magic-byte inspection, 11 editor patterns, PDF date checks, duplicate SHA-256 detection, Levenshtein/Jaccard thresholds) and **optional pluggable OCR/vision extractors** (`Tesseract.js`, Tesseract CLI, Gemini Vision, OpenAI Vision), noting clearly that automated tests run with `OCR_PROVIDER=deterministic`.
2. **Added Formal Threat Model and Trust Assumptions (Section 3.1):** Separated mitigated adversarial threats (T1–T5: IDOR, consent bypass/revocation, privilege escalation, MIME spoofing/path traversal, payload tampering/DB snapshot exposure) from out-of-scope trust assumptions (compromised Administrator insider or full OS/host compromise).
3. **Eliminated Unfounded Accuracy Claims & Reframed Evaluation (Section 5):** Reframed evaluation transparently around automated verification (`11/11` integration & red-team tests), per-case deterministic behavior across all `9` seeded synthetic profiles (`Table 2`), and empirical subsystem microbenchmarks (`Table 4`, `Figure 3`).
4. **Explained Loopback PDF Latency Disparity:** Reported both pure-Node `PDF 1.4` assembly latency (`3.724 ms` p50, `7,246` bytes) and full loopback `GET .../report.pdf` HTTP response timing (`306.173 ms` p50) accurately without fabricated causes.
5. **Added Formal Equations & Comparative Matrix:** Formalized risk scoring (`Eq. 1`), AES-256-GCM + HMAC-SHA-256 blind indexing (`Eq. 2`), and SHA-256 audit hash chaining (`Eq. 3`), plus added `Table 1` comparing JobVerify AI against W3C VC, Blockcerts, Cerberus, Verifi-Chain, and ShikkhaChain.
6. **Verified Codebase Metrics & Citations:** Confirmed exact counts (`33` backend files / `7,720` LOC, `25` frontend files / `5,932` LOC, `10` SQLite tables, `11` indexes, `15/15` verified BibTeX entries matching `\cite{...}` keys 1-to-1).

---

## 2. Remaining Limitations (Cannot Be Fixed Without New Experiments or Infrastructure)

- **No Real-World Scanned Document Evaluation:** Neither OCR accuracy (CER/WER on noisy bilingual Bengali-English scans) nor real-world precision/recall and false-positive rate (especially false alarms from benign PDF compression tools like iLovePDF or Canva) can be claimed without collecting an authorized real document benchmark dataset.
- **Admin Single-Trust-Point:** While recruiters and candidates cannot bypass the source-evidence gate, a malicious or compromised Administrator still has authority to mark simulated/fabricated records unless multi-party quorum signing or registrar digital signatures are introduced.
- **Local Hash-Chain Anchoring:** Without publishing periodic root hashes to an external append-only log or witnessing service, an attacker holding full OS + SQLite write access could rewrite and recompute local `audit_logs` links.
- **Linear Audit Replay & SQLite Concurrency:** Sequential verification scales linearly in $O(n)$ (`12.49 ms` mean at `2,000` entries), and SQLite serializes concurrent writes on a single node.

---

## 3. Manual Verification Checklist Before Submitting to arXiv

Please verify the following items personally before uploading to arXiv:

1. **Confirm Author Names, Order & Contact Emails:**  
   - Current `\author` block lists **Nowshin Tabussum Nowrin** (`irfaniktidar22@gmail.com`) and **Jannatul Ferdous** (`jf04599@gmail.com`), Department of Computer Science and Engineering, Northern University Bangladesh. Confirm exact spelling, author order, and whether `irfaniktidar22@gmail.com` belongs to a listed author or another group member/supervisor (`Irfan Iktidar`).
2. **Compile `.tex` with `pdfLaTeX` / TeX Live (Recommended Before arXiv Submission):**  
   - Because no local `pdflatex` / `xelatex` / `tectonic` binary is installed on this Windows machine, the accompanying `JobVerify_AI_arXiv_Paper.pdf` was generated cleanly from the revised manuscript via headless Microsoft Edge (`--print-to-pdf`).  
   - **Before uploading to arXiv:** Upload `docs/arxiv_paper/main.tex`, `docs/arxiv_paper/references.bib`, and `docs/arxiv_paper/figures/` as a ZIP to **Overleaf** (or upload the `.tex` + `.bib` + `figures/` bundle directly to arXiv, which runs `pdfLaTeX` + `BibTeX` natively on submission) to inspect the exact TeXLive typography and page breaks.
3. **Select Appropriate arXiv Category & Repository Link Disclosure:**  
   - Recommended primary category: **`cs.SE` (Software Engineering)** or **`cs.CR` (Cryptography and Security)**.
   - Decide whether to cite your public GitHub repository URL (`https://github.com/irfaniktidar22-png/Job-verify-ai-CSE3292`) in a footnote or artifact availability note once the repo is public and cleaned.
4. **Verify Compliance & Institutional Ethics Policies:**  
   - Confirm Northern University Bangladesh / CSE 3292 supervisor approval regarding public pre-print posting and authorship rules before uploading to arXiv.
