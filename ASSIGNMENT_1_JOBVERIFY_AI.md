# CSE 3292 — Web Development Fundamentals Assignment (Completed Solution)
**Full Marks:** 10

- **Student Names & IDs:**
  - Nowshin Tabussum Nowrin (ID: `41230301490`)
  - Jannatul Ferdous (ID: `41240102043`)
- **Project Title:** JobVerify AI — Evidence-Based Document & Employment Verification Platform (64 Districts of Bangladesh)
- **Tech Stack Used:** React 18 (JSX) + CSS / Tailwind CSS (Vite), JavaScript (`fetch` API), Node.js (`>=22.13.0`) + Express, SQLite (`node:sqlite` — `backend/data/job_verify_ai.db`)
- **Project Repository Link:** https://github.com/irfaniktidar22-png/Job-verify-ai-CSE3292.git (Branch: `dev-jobverify-ai-upgrade`)
- **Self-Contained PDF (< 2 MB, includes screenshots):** [`docs/assignment1/CSE_3292_Assignment_Updated.pdf`](docs/assignment1/CSE_3292_Assignment_Updated.pdf) (also [`docs/assignment1/ASSIGNMENT_1_JOBVERIFY_AI.pdf`](docs/assignment1/ASSIGNMENT_1_JOBVERIFY_AI.pdf))

---

## 1. HTML (2 Marks)

**A. File Location in Your Project:**
- `frontend/src/components/VerificationRequestForm.jsx` (Lines 41–61; mounted in React root `frontend/index.html`, Lines 1–12; the district `<select>` is rendered by `frontend/src/components/DistrictSelector.jsx`, Lines 35–53).

**B. Form Input Fields Used in Your Project:**

| Input Name | Input Type | Purpose in Project |
|---|---|---|
| `organizationName` | `<input type="text">` | Collects the target employer or organization name for the verification request |
| `targetRole` | `<input type="text">` | Collects the target job role/designation to be verified |
| `district` | `<select>` (64 districts / 8 divisions) | Selects the candidate's Bangladesh district via `DistrictSelector` |
| `submitRequestBtn` | `<button type="submit">` | Submits the form (`onSubmit`) to create (`POST`) or update (`PUT`) the request |

**C. Paste Your HTML Form Code Below:**
*(From `frontend/src/components/VerificationRequestForm.jsx`, Lines 41–61)*
```html
      <form onSubmit={onSubmit} className="form-grid mt-4">
        <div>
          <label htmlFor="organizationName" className="form-label">Organization / Employer Name</label>
          <input id="organizationName" name="organizationName" type="text" required disabled={lockOrg}
            value={form.organizationName} placeholder="e.g., BRAC Bank PLC" className="form-input"
            onChange={(e) => onChange({ ...form, organizationName: e.target.value })} />
        </div>
        <div>
          <label htmlFor="targetRole" className="form-label">Target Job Role</label>
          <input id="targetRole" name="targetRole" type="text" required
            value={form.targetRole} placeholder="e.g., Software Engineer" className="form-input"
            onChange={(e) => onChange({ ...form, targetRole: e.target.value })} />
        </div>
        <DistrictSelector id="requestDistrict" name="district" label="District (64 Districts)"
          value={form.district} onChange={(district) => onChange({ ...form, district })} />
        <button id="submitRequestBtn" name="submitRequestBtn" type="submit" disabled={submitting}
          className="btn-primary hover:bg-blue-700 disabled:opacity-60">
          {isEditing ? <Save className="h-3.5 w-3.5" /> : <PlusCircle className="h-3.5 w-3.5" />}
          {submitting ? 'Saving...' : isEditing ? 'Update Request (PUT)' : 'Create Request (POST)'}
        </button>
      </form>
```

---

## 2. CSS (2 Marks)

**A. File Location in Your Project:**
- `frontend/src/index.css` (Lines 11–67, compiled alongside Tailwind CSS in `frontend/tailwind.config.js` Lines 1–13)

**B. Layout Method Used (Flexbox / Grid / Bootstrap / Tailwind):**
**CSS Grid + CSS Flexbox** inside Tailwind CSS: `.form-grid` (`display: grid`) aligns the 4 form inputs cleanly in one responsive row, and `.request-row` (`display: flex; justify-content: space-between`) aligns each verification request card's info on the left and action buttons (`Open`, `Edit`, `Delete`, `View Details`) on the right.

**C. Paste Your CSS Code or Layout Classes Below:**
```css
/* frontend/src/index.css (Lines 12–66) */
  .crud-card {
    background-color: #ffffff;
    border: 1px solid #e5e7eb;
    border-radius: 12px;
    padding: 20px;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
  }

  .form-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
    gap: 12px;
    align-items: end;
  }

  .form-input {
    width: 100%;
    padding: 8px 12px;
    border: 1px solid #d1d5db;
    border-radius: 6px;
    font-size: 14px;
    color: #111827;
    background-color: #ffffff;
  }

  .btn-primary {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 38px;
    padding: 8px 16px;
    border-radius: 8px;
    background-color: #2563eb;
    color: #ffffff;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
  }

  .request-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
```

**D. Attach Screenshot of Your Page UI:**

![JobVerify AI Candidate Dashboard Requests UI](docs/assignment1/ui_crud_requests.png)

---

## 3. JavaScript (2 Marks)

**A. File Location in Your Project:**
- `frontend/src/api/verificationCrud.js` (Lines 1–34: `fetchVerificationRequests`, `saveVerificationRequest`, `removeVerificationRequest`)
- Called by `frontend/src/pages/CandidateDashboard.jsx` (Lines 206–257) using `apiRequest` (`fetch()`) in `frontend/src/api/client.js` (Lines 122–158).

**B. What Does This JavaScript Code Do in Your Project?**
- **Form Validation:** Trims `organizationName` and `targetRole` and throws an error before calling the server if either field is empty.
- **Event Handling & Asynchronous `fetch()` API Calls:** Sends `GET`, `POST`, `PUT`, and `DELETE` requests with JSON payloads and JWT authorization headers via `apiRequest()`.
- **Delete Confirmation:** Displays a `window.confirm(...)` confirmation dialog in `removeVerificationRequest()` before sending `DELETE`.
- **Dynamic DOM / State Updates:** Updates the displayed verification requests list immediately via `loadDashboard()` without reloading the browser page.

**C. Paste Your JavaScript Code Below (10–15 lines):**
*(From `frontend/src/api/verificationCrud.js`, Lines 7–22)*
```javascript
export async function saveVerificationRequest(form, editingId = null) {
  const organizationName = String(form.organizationName || '').trim();
  const targetRole = String(form.targetRole || '').trim();
  if (!organizationName || !targetRole) {
    throw new Error('Please enter both an organization name and a target job role.');
  }

  const endpoint = editingId
    ? `/api/candidate/verifications/${editingId}`
    : '/api/candidate/verifications';

  return apiRequest(endpoint, {
    method: editingId ? 'PUT' : 'POST',
    body: { organizationName, targetRole, district: form.district },
  });
}
```

---

## 4. CRUD Operations (2 Marks)

**A. Controller / Backend File Location:**
- `backend/src/controllers/candidateVerificationController.js` (Lines 25–143)

**B. Database Table / Collection Name:**
- **SQLite Database File:** `backend/data/job_verify_ai.db` (Node.js built-in `node:sqlite` `DatabaseSync` in `backend/src/db/database.js`)
- **Table Name:** `verifications` (`backend/src/db/database.js`, Lines 172–201)
- **Columns (28):** `id`, `candidate_user_id`, `candidate_profile_id`, `requested_by_user_id`, `assigned_admin_id`, `request_source`, `organization_name`, `target_role`, `district`, `division`, `status`, `risk_score`, `risk_level`, `fraud_findings_json`, `ocr_summary_json`, `verification_token`, `payload_sha256`, `canonical_payload_json`, `qr_data_url`, `reviewer_notes`, `is_test_data`, `submitted_at`, `reviewed_at`, `verified_at`, `flagged_at`, `rejected_at`, `created_at`, `updated_at`

**C. Paste Your Backend Code for Each Operation:**

1. **CREATE (Insert Data)** — `backend/src/controllers/candidateVerificationController.js` (Lines 47–64):
```javascript
  db.prepare(`
    INSERT INTO verifications (
      id, candidate_user_id, candidate_profile_id, requested_by_user_id,
      request_source, organization_name, target_role, district, division,
      status, risk_score, risk_level, is_test_data, submitted_at, created_at, updated_at
    ) VALUES (?, ?, ?, NULL, 'CANDIDATE_SELF', ?, ?, ?, ?, 'PENDING', 0, 'LOW', ?, ?, ?, ?)
  `).run(id, req.user.id, profile.id, organizationName, targetRole, matched.name, matched.division, req.user.is_test_data ? 1 : 0, now, now, now);

  recordAuditLog(db, {
    verificationId: id, fromStatus: null, toStatus: STATUS.PENDING, actorId: req.user.id,
    actorRole: 'candidate', actorName: profile.full_name, actionType: 'CREATED',
    targetType: 'verification', targetId: id,
    reason: `Candidate started a verification request (${matched.name}, ${matched.division})`, createdAt: now,
  });
  return res.status(201).json({
    message: 'Verification request created (CREATE)',
    verification: hydrateVerification(db, id, { includeFullNid: true }),
  });
```

2. **READ (Fetch Data)** — `backend/src/controllers/candidateVerificationController.js` (Lines 70–77):
```javascript
function getVerifications(req, res) {
  const db = getDb();
  const rows = db
    .prepare('SELECT id FROM verifications WHERE candidate_user_id = ? ORDER BY created_at DESC')
    .all(req.user.id);
  const verifications = rows.map((row) => hydrateVerification(db, row.id, { includeFullNid: true }));
  return res.status(200).json({ status: 'success', count: verifications.length, verifications });
}
```

3. **UPDATE (Edit Data)** — `backend/src/controllers/candidateVerificationController.js` (Lines 100–116):
```javascript
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE verifications
    SET organization_name = ?, target_role = ?, district = ?, division = ?, updated_at = ?
    WHERE id = ? AND candidate_user_id = ?
  `).run(nextOrg, nextRole, matched.name, matched.division, now, existing.id, req.user.id);

  recordAuditLog(db, {
    verificationId: existing.id, fromStatus: existing.status, toStatus: existing.status, actorId: req.user.id,
    actorRole: 'candidate', actorName: req.user.full_name, actionType: 'VERIFICATION_UPDATED',
    targetType: 'verification', targetId: existing.id,
    reason: `Updated request details (${nextOrg} — ${nextRole}, ${matched.name})`, createdAt: now,
  });
  return res.status(200).json({
    message: 'Verification request updated (UPDATE)',
    verification: hydrateVerification(db, existing.id, { includeFullNid: true }),
  });
```

4. **DELETE (Remove Data)** — `backend/src/controllers/candidateVerificationController.js` (Lines 133–143):
```javascript
  removeUploadedFiles(db, existing.id);
  db.prepare('DELETE FROM verifications WHERE id = ? AND candidate_user_id = ?').run(existing.id, req.user.id);

  recordAuditLog(db, {
    verificationId: null, fromStatus: existing.status, toStatus: null, actorId: req.user.id,
    actorRole: 'candidate', actorName: req.user.full_name, actionType: 'VERIFICATION_DELETED',
    targetType: 'verification', targetId: existing.id,
    reason: `Deleted verification request (${existing.organization_name} — ${existing.target_role})`, createdAt: new Date().toISOString(),
  });
  return res.status(200).json({ message: 'Verification request deleted (DELETE)', deletedId: existing.id });
```
*(Note: Guards on Lines 125–131 block deleting `VERIFIED` cases (`409`) or `RECRUITER_REQUEST` cases (`403`).)*

**D. Attach Screenshot of Your Database Table (showing stored records):**

![SQLite verifications Table Records](docs/assignment1/db_table_verifications.png)

---

## 5. API / Routing (2 Marks)

**A. Route File Location:**
- `backend/src/routes/candidate.js` (Lines 235–238, mounted under `/api/candidate` via `app.use('/api/candidate', candidateRoutes)` in `backend/src/app.js` Line 146)
- *(Note: This Express.js backend registers routes with `router.get()`, `router.post()`, `router.put()`, and `router.delete()` rather than Flask `@app.route(...)` decorators. Elsewhere in the repo, `documents` in `backend/src/routes/candidate.js` Lines 240 & 308 and `backend/src/routes/documents.js` Line 21 support `POST`, `GET`, and `DELETE` without `PUT`, while `admin` endpoints in `backend/src/routes/admin.js` Lines 86 & 213 use `PATCH` without `DELETE`.)*

**B. Route & Method Table:**

| Operation | HTTP Method | URL / Route Path | Controller / Function Name |
|---|---|---|---|
| Create | `POST` | `/api/candidate/verifications` | `createVerification(req, res)` |
| Read | `GET` | `/api/candidate/verifications` | `getVerifications(req, res)` |
| Update | `PUT` | `/api/candidate/verifications/:id` | `updateVerification(req, res)` |
| Delete | `DELETE` | `/api/candidate/verifications/:id` | `deleteVerification(req, res)` |

**C. Paste Sample Data (JSON or Request Data) Sent or Received:**

Sample Request JSON (`POST /api/candidate/verifications`):
```json
{
  "organizationName": "BRAC Bank PLC",
  "targetRole": "Software Engineer",
  "district": "Sylhet"
}
```

Sample Response JSON (`201 Created`):
```json
{
  "message": "Verification request created (CREATE)",
  "verification": {
    "id": "0c7e8b86-93b9-4612-8692-aa21d89c1aaa",
    "candidate_user_id": "cand-nusrat-001",
    "request_source": "CANDIDATE_SELF",
    "organization_name": "BRAC Bank PLC",
    "target_role": "Software Engineer",
    "district": "Sylhet",
    "division": "Sylhet",
    "status": "PENDING",
    "risk_score": 0,
    "risk_level": "LOW",
    "created_at": "2026-12-30T06:19:00.744Z"
  }
}
```

**D. Attach Screenshot of Browser Inspect -> Network Tab (showing a request):**

![Network Tab CRUD Trace](docs/assignment1/network_tab_crud.png)
