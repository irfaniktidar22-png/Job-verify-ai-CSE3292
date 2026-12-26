import React, { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  ShieldCheck,
  AlertTriangle,
  XCircle,
  RefreshCw,
  Printer,
  FileDown,
  QrCode,
  Lock,
  SearchCheck,
  History,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
} from 'lucide-react';
import { apiRequest, downloadAuthenticatedFile, getDashboardPath, getStoredToken } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { StatusBadge, RiskBadge } from '../components/StatusBadge';
import StateTimeline from '../components/StateTimeline';
import FraudFindingsPanel from '../components/FraudFindingsPanel';
import OcrExtractionCard from '../components/OcrExtractionCard';
import DocumentUploadCard from '../components/DocumentUploadCard';
import PrintableReportModal from '../components/PrintableReportModal';

export default function CaseDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [verification, setVerification] = useState(null);
  const [evidenceCatalog, setEvidenceCatalog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [deletingDocId, setDeletingDocId] = useState('');
  const [showReport, setShowReport] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);

  // Evidence form state
  const [sourceCode, setSourceCode] = useState('REGISTRAR_ATTESTATION');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [verifierContact, setVerifierContact] = useState('');
  const [evidenceNotes, setEvidenceNotes] = useState('');
  const [autoVerifyEvidence, setAutoVerifyEvidence] = useState(true);

  // Manual review checklist state
  const [checklist, setChecklist] = useState({
    identityMatched: true,
    documentsReadable: true,
    academicOrEmployerConsistent: true,
  });
  const [reviewDecision, setReviewDecision] = useState('RECOMMEND_VERIFY');
  const [reviewNotes, setReviewNotes] = useState('');

  const loadCase = useCallback(async () => {
    try {
      const [caseRes, catRes] = await Promise.all([
        apiRequest(`/api/verifications/${id}`),
        apiRequest('/api/verifications/evidence-sources/catalog'),
      ]);
      setVerification(caseRes.verification);
      setEvidenceCatalog(catRes.sources || []);
      if (caseRes.verification?.isTestData === false) {
        setSourceCode((prev) => (prev === 'SANDBOX_TEST_EVIDENCE' ? 'REGISTRAR_ATTESTATION' : prev));
      }
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadCase();
  }, [loadCase]);

  useEffect(() => {
    const token = getStoredToken();
    if (!id || !token || typeof EventSource === 'undefined') return undefined;
    const es = new EventSource(`/api/verifications/${id}/events?token=${encodeURIComponent(token)}`);
    es.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data);
        if (parsed.eventType === 'CONNECTED') {
          setLiveConnected(true);
        } else {
          loadCase();
        }
      } catch {
        // Ignore heartbeat
      }
    };
    es.onerror = () => setLiveConnected(false);
    return () => {
      setLiveConnected(false);
      es.close();
    };
  }, [id, loadCase]);

  const handleRecheck = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await apiRequest(`/api/verifications/${id}/run-pipeline`, {
        method: 'POST',
        body: { autoTransition: true },
      });
      setVerification(res.verification);
      setMessage(
        `AI screening re-run (Advisory Risk: ${res.verification.risk_score}/100, Status: ${res.verification.status}).`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (toStatus, defaultReason) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await apiRequest(`/api/verifications/${id}/transition`, {
        method: 'POST',
        body: {
          toStatus,
          reason: note.trim() || defaultReason,
          reviewerNotes: note.trim() || undefined,
        },
      });
      setVerification(res.verification);
      setNote('');
      setMessage(`Verification status updated to ${toStatus}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleAddEvidence = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await apiRequest(`/api/verifications/${id}/evidence`, {
        method: 'POST',
        body: {
          sourceCode,
          referenceNumber,
          verifierContactMasked: verifierContact,
          notes: evidenceNotes,
          autoVerify: user?.role === 'admin' && autoVerifyEvidence,
        },
      });
      setVerification(res.verification);
      setReferenceNumber('');
      setVerifierContact('');
      setEvidenceNotes('');
      setMessage('Source evidence record saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleAdjudicateEvidence = async (evidenceId, status) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await apiRequest(`/api/admin/evidence/${evidenceId}`, {
        method: 'PATCH',
        body: { status },
      });
      setMessage(`Evidence marked ${status}.`);
      await loadCase();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleManualReview = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await apiRequest(`/api/verifications/${id}/manual-review`, {
        method: 'POST',
        body: {
          checklist,
          decision: reviewDecision,
          notes: reviewNotes,
        },
      });
      setVerification(res.verification);
      setReviewNotes('');
      setMessage('Manual review checklist saved to audit history.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDocument = async (docId) => {
    setDeletingDocId(docId);
    setError('');
    setMessage('');
    try {
      const res = await apiRequest(`/api/candidate/verifications/${id}/documents/${docId}`, {
        method: 'DELETE',
      });
      setVerification(res.verification);
      setMessage('Document removed and Risk Score updated.');
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingDocId('');
    }
  };

  const handleDownloadPdf = async () => {
    try {
      await downloadAuthenticatedFile(
        `/api/verifications/${id}/report.pdf`,
        `job-verify-report-${verification.verification_token || id.slice(0, 8)}.pdf`
      );
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 text-center text-sm text-gray-500">
        Loading verification details...
      </div>
    );
  }

  if (!verification) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
          {error || 'Verification record could not be loaded.'}
        </div>
      </div>
    );
  }

  const backPath = getDashboardPath(user?.role);
  const backLabel =
    user?.role === 'admin'
      ? 'Admin Dashboard'
      : user?.role === 'recruiter'
        ? 'Recruiter Dashboard'
        : 'Candidate Dashboard';

  const isReviewer = user?.role === 'admin' || user?.role === 'recruiter';
  const eligibleSources = evidenceCatalog.filter(
    (s) => verification.isTestData || s.is_simulated === 0
  );

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={backPath}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-600 hover:text-gray-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to {backLabel}
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {liveConnected && (
            <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
              ● Live Updates
            </span>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={handleRecheck}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
            Re-run AI Screening
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            <FileDown className="h-3.5 w-3.5" />
            Download PDF Report
          </button>
          <button
            type="button"
            onClick={() => setShowReport(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / JSON
          </button>
        </div>
      </div>

      {message && (
        <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-2.5 text-xs font-medium text-green-800">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Case Header */}
      <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={verification.status} />
              <RiskBadge
                riskLevel={verification.risk_level}
                riskScore={verification.risk_score}
              />
              {verification.isTestData && (
                <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                  Synthetic Demo Data
                </span>
              )}
            </div>
            <h1 className="mt-2.5 text-xl font-bold text-gray-900">
              {verification.profile?.full_name}
            </h1>
            <p className="text-xs text-gray-600">
              {verification.profile?.headline} • {verification.district}, {verification.division} •
              NID: <span className="font-mono font-medium">{verification.profile?.nid_number}</span>
            </p>
            <p className="mt-1 text-xs text-gray-500">
              Requested by <span className="font-medium">{verification.organization_name}</span> for{' '}
              <span className="font-medium">{verification.target_role}</span>
            </p>
          </div>

          {verification.status === 'VERIFIED' && verification.qr_data_url && (
            <div className="flex items-center gap-3 rounded-xl border border-green-200 bg-green-50 p-3">
              <img
                src={verification.qr_data_url}
                alt="Scan QR to Verify"
                className="h-20 w-20 rounded-md bg-white p-1"
              />
              <div>
                <p className="text-xs font-semibold text-green-800">Scan QR to Verify</p>
                <p className="font-mono text-xs font-bold text-gray-900">
                  {verification.verification_token}
                </p>
                <Link
                  to={`/verify/${verification.verification_token}`}
                  className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  Public QR Check
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>

      <StateTimeline verification={verification} />

      {/* Explicit 3-Layer Disclaimer */}
      <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900">
        <strong>Evidence-Based Policy:</strong> {verification.aiScreeningDisclaimer}
      </div>

      {/* Layer 2 & 3: Source Evidence + Manual Review */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Source Evidence Panel */}
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-3">
            <div className="flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-emerald-700" />
              <h3 className="text-sm font-semibold text-gray-900">
                Source Evidence ({verification.evidence?.length || 0})
              </h3>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                verification.evidenceGate?.satisfied
                  ? 'bg-green-100 text-green-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {verification.evidenceGate?.satisfied ? 'Evidence Gate Met' : 'Evidence Required'}
            </span>
          </div>

          <div className="mt-3 space-y-2">
            {(verification.evidence || []).length === 0 ? (
              <p className="text-xs text-gray-500">
                No source evidence attached yet. Attach institutional, employer, or physical check
                references below.
              </p>
            ) : (
              verification.evidence.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-gray-900">
                      {ev.source_name || ev.source_code}
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                        ev.evidence_status === 'VERIFIED_BY_SOURCE'
                          ? 'bg-green-100 text-green-800'
                          : ev.evidence_status === 'REJECTED'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {ev.evidence_status}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-gray-700">
                    Ref: {ev.reference_number}
                    {ev.verifier_contact_masked ? ` • ${ev.verifier_contact_masked}` : ''}
                  </p>
                  {ev.notes && <p className="mt-1 text-gray-600">{ev.notes}</p>}
                  {user?.role === 'admin' && ev.evidence_status === 'SUBMITTED' && (
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAdjudicateEvidence(ev.id, 'VERIFIED_BY_SOURCE')}
                        className="rounded bg-green-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-green-700"
                      >
                        Verify Source
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAdjudicateEvidence(ev.id, 'REJECTED')}
                        className="rounded bg-red-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-red-700"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {isReviewer && verification.status !== 'VERIFIED' && (
            <form onSubmit={handleAddEvidence} className="mt-4 space-y-2.5 border-t border-gray-100 pt-3">
              <p className="text-xs font-semibold text-gray-800">Attach Source Evidence</p>
              <select
                value={sourceCode}
                onChange={(e) => setSourceCode(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs"
              >
                {eligibleSources.map((src) => (
                  <option key={src.code} value={src.code}>
                    {src.display_name}
                  </option>
                ))}
              </select>
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="Reference / Registry ID *"
                  className="rounded-lg border border-gray-300 px-2.5 py-1.5 font-mono text-xs"
                />
                <input
                  type="text"
                  value={verifierContact}
                  onChange={(e) => setVerifierContact(e.target.value)}
                  placeholder="Verifier Dept / Masked Contact"
                  className="rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <input
                type="text"
                value={evidenceNotes}
                onChange={(e) => setEvidenceNotes(e.target.value)}
                placeholder="Evidence verification notes..."
                className="w-full rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs"
              />
              {user?.role === 'admin' && (
                <label className="flex items-center gap-2 text-xs text-gray-700">
                  <input
                    type="checkbox"
                    checked={autoVerifyEvidence}
                    onChange={(e) => setAutoVerifyEvidence(e.target.checked)}
                    className="rounded border-gray-300"
                  />
                  Mark as VERIFIED_BY_SOURCE immediately (Admin verified)
                </label>
              )}
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                Add Source Evidence
              </button>
            </form>
          )}
        </div>

        {/* Manual Review Checklist */}
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
            <ClipboardCheck className="h-4 w-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-gray-900">
              Manual Review Checklist ({verification.manualReviews?.length || 0})
            </h3>
          </div>

          <div className="mt-3 space-y-2">
            {(verification.manualReviews || []).map((rev) => (
              <div key={rev.id} className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-gray-900">
                    {rev.reviewer_name} ({rev.reviewer_role})
                  </span>
                  <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-800">
                    {rev.decision}
                  </span>
                </div>
                <p className="mt-1 text-gray-700">{rev.notes}</p>
              </div>
            ))}
          </div>

          {isReviewer && (
            <form onSubmit={handleManualReview} className="mt-4 space-y-2.5 border-t border-gray-100 pt-3">
              <p className="text-xs font-semibold text-gray-800">Record Manual Review</p>
              <div className="space-y-1 text-xs text-gray-700">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={checklist.identityMatched}
                    onChange={(e) =>
                      setChecklist({ ...checklist, identityMatched: e.target.checked })
                    }
                  />
                  Identity &amp; NID details match submitted documents
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={checklist.documentsReadable}
                    onChange={(e) =>
                      setChecklist({ ...checklist, documentsReadable: e.target.checked })
                    }
                  />
                  Documents are legible with no unverified editing flags
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={checklist.academicOrEmployerConsistent}
                    onChange={(e) =>
                      setChecklist({
                        ...checklist,
                        academicOrEmployerConsistent: e.target.checked,
                      })
                    }
                  />
                  Academic / employment timeline is consistent
                </label>
              </div>
              <select
                value={reviewDecision}
                onChange={(e) => setReviewDecision(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs"
              >
                <option value="RECOMMEND_VERIFY">Recommend Verify (Pending Source Evidence)</option>
                <option value="ESCALATE">Escalate to Admin</option>
                <option value="FLAG">Flag for Investigation</option>
                <option value="REJECT">Recommend Reject</option>
              </select>
              <textarea
                required
                rows={2}
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Write manual review observations (required)..."
                className="w-full rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              >
                Save Manual Checklist
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Reviewer / Admin Status Transition Controls */}
      {isReviewer && (
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-900">
            {user?.role === 'admin' ? 'Admin Verification Decision' : 'Recruiter Case Decision'}
          </h3>
          <p className="mt-0.5 text-xs text-gray-500">
            {user?.role === 'admin'
              ? 'Approve & Seal VERIFIED requires at least one VERIFIED_BY_SOURCE evidence record.'
              : 'Recruiters can start review, flag, or reject. Final VERIFIED approval is performed by an Administrator after source evidence verification.'}
          </p>

          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Decision reason / reviewer note..."
              className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
            />
            <div className="flex flex-wrap gap-2">
              {['PENDING', 'FLAGGED'].includes(verification.status) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleStatusChange('UNDER_REVIEW', 'Moved to manual review')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-xs font-medium text-white hover:bg-amber-700"
                >
                  <SearchCheck className="h-3.5 w-3.5" />
                  Start Review
                </button>
              )}

              {user?.role === 'admin' && ['UNDER_REVIEW', 'FLAGGED'].includes(verification.status) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    handleStatusChange(
                      'VERIFIED',
                      'Source evidence verified and case approved by Admin'
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-2 text-xs font-medium text-white hover:bg-green-700"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Approve &amp; Verify
                </button>
              )}

              {['PENDING', 'UNDER_REVIEW', 'VERIFIED'].includes(verification.status) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleStatusChange('FLAGGED', 'Flagged for manual investigation')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-2 text-xs font-medium text-white hover:bg-orange-700"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Flag Issue
                </button>
              )}

              {['PENDING', 'UNDER_REVIEW', 'FLAGGED'].includes(verification.status) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleStatusChange('REJECTED', 'Rejected due to mismatch or missing evidence')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-medium text-white hover:bg-red-700"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reject
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {user?.role === 'candidate' && verification.status !== 'VERIFIED' && (
        <DocumentUploadCard
          verificationId={verification.id}
          onUploaded={(updated) => {
            setVerification(updated);
            setMessage(
              `Document added. Advisory Risk Score: ${updated?.risk_score ?? 0}/100 (${updated?.status}).`
            );
          }}
        />
      )}

      <FraudFindingsPanel verification={verification} />

      {verification.payload_sha256 && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-blue-900">
              <Lock className="h-4 w-4 text-blue-600" />
              Security Hash (SHA-256)
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-xs font-medium text-blue-800">
              <CheckCircle2 className="h-3.5 w-3.5 text-blue-600" />
              Hash Match: {verification.cryptoIntegrity?.hashesMatch ? 'Yes' : 'No'}
            </span>
          </div>
          <p className="mt-1.5 break-all font-mono text-xs text-gray-800">
            {verification.payload_sha256}
          </p>
        </div>
      )}

      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-gray-900">
          {user?.role === 'candidate' ? 'My Documents' : 'Candidate Documents'} (
          {verification.documents?.length || 0})
        </h3>
        {(verification.documents || []).map((doc) => (
          <OcrExtractionCard
            key={doc.id}
            doc={doc}
            deleting={deletingDocId === doc.id}
            onDelete={
              user?.role === 'candidate' && verification.status !== 'VERIFIED'
                ? handleDeleteDocument
                : undefined
            }
          />
        ))}
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-900">
          <History className="h-4 w-4 text-blue-600" />
          Activity History ({verification.auditLogs?.length || 0})
        </h3>
        <div className="space-y-2">
          {(verification.auditLogs || []).map((log) => (
            <div
              key={log.id}
              className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-xs"
            >
              <div>
                <span className="font-mono font-semibold text-gray-900">
                  {log.from_status ? `${log.from_status} → ${log.to_status}` : log.action_type}
                </span>
                <span className="ml-2 text-gray-700">{log.reason}</span>
              </div>
              <span className="text-[11px] text-gray-500">
                {log.actor_name} ({log.actor_role}) •{' '}
                {new Date(log.created_at).toLocaleString('en-BD')}
              </span>
            </div>
          ))}
        </div>
      </div>

      <PrintableReportModal
        verification={showReport ? verification : null}
        onClose={() => setShowReport(false)}
      />
    </div>
  );
}
