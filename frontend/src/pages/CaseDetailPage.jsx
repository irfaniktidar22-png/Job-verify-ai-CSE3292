import React, { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  ShieldCheck,
  AlertTriangle,
  XCircle,
  RefreshCw,
  Printer,
  QrCode,
  Lock,
  SearchCheck,
  History,
} from 'lucide-react';
import { apiRequest } from '../api/client';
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [deletingDocId, setDeletingDocId] = useState('');
  const [showReport, setShowReport] = useState(false);

  const loadCase = useCallback(async () => {
    try {
      const res = await apiRequest(`/api/verifications/${id}`);
      setVerification(res.verification);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadCase();
  }, [loadCase]);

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
        `Documents re-checked. Risk Score: ${res.verification.risk_score}/100 (${res.verification.status}).`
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

  const backPath = user?.role === 'recruiter' ? '/recruiter' : '/candidate';
  const backLabel = user?.role === 'recruiter' ? 'Recruiter Dashboard' : 'Candidate Dashboard';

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
          <button
            type="button"
            disabled={busy}
            onClick={handleRecheck}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
            Verify Document Again
          </button>

          <button
            type="button"
            onClick={() => setShowReport(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            <Printer className="h-3.5 w-3.5" />
            Download Report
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

      {/* Candidate Summary Card */}
      <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={verification.status} />
              <RiskBadge
                riskLevel={verification.risk_level}
                riskScore={verification.risk_score}
              />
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
                  Check QR / Token
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>

      <StateTimeline verification={verification} />

      {/* Recruiter Review Controls */}
      {user?.role === 'recruiter' && (
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-900">Recruiter Decision</h3>
          <p className="mt-0.5 text-xs text-gray-500">
            {verification.status === 'PENDING'
              ? 'Step 1: Click Start Review first, then approve, flag, or reject this request.'
              : 'Update the verification status after reviewing the documents and risk breakdown.'}
          </p>

          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Write a short review note (optional)..."
              className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
            />
            <div className="flex flex-wrap gap-2">
              {['PENDING', 'FLAGGED'].includes(verification.status) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleStatusChange('UNDER_REVIEW', 'Moved to review')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-xs font-medium text-white hover:bg-amber-700"
                >
                  <SearchCheck className="h-3.5 w-3.5" />
                  Start Review
                </button>
              )}

              {['UNDER_REVIEW', 'FLAGGED'].includes(verification.status) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    handleStatusChange('VERIFIED', 'Documents verified and QR code generated')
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
                  onClick={() => handleStatusChange('FLAGGED', 'Flagged for manual checking')}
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
                  onClick={() => handleStatusChange('REJECTED', 'Rejected due to document mismatch')}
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
              `Document added. Risk Score: ${updated?.risk_score ?? 0}/100 (${updated?.status}).`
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
            <span className="font-mono text-xs font-medium text-blue-800">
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
                  {log.from_status ? `${log.from_status} → ${log.to_status}` : log.to_status}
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
