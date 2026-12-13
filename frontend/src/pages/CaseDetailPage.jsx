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
  const [toast, setToast] = useState('');
  const [reasonNote, setReasonNote] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [showPrint, setShowPrint] = useState(false);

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

  const handleRunPipeline = async () => {
    setActionBusy(true);
    setError('');
    setToast('');
    try {
      const res = await apiRequest(`/api/verifications/${id}/run-pipeline`, {
        method: 'POST',
        body: { autoTransition: true },
      });
      setVerification(res.verification);
      setToast('AI OCR & 8-Point Fraud Forensics re-executed cleanly.');
    } catch (err) {
      setError(err.message);
    } finally {
      setActionBusy(false);
    }
  };

  const handleTransition = async (toStatus, defaultReason) => {
    setActionBusy(true);
    setError('');
    setToast('');
    try {
      const res = await apiRequest(`/api/verifications/${id}/transition`, {
        method: 'POST',
        body: {
          toStatus,
          reason: reasonNote.trim() || defaultReason,
          reviewerNotes: reasonNote.trim() || undefined,
        },
      });
      setVerification(res.verification);
      setReasonNote('');
      setToast(`State Machine Transitioned -> ${toStatus}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setActionBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 text-center text-sm text-slate-500">
        Loading Verification Case Dossier...
      </div>
    );
  }

  if (!verification) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
          {error || 'Verification record could not be loaded.'}
        </div>
      </div>
    );
  }

  const backHref = user?.role === 'recruiter' ? '/recruiter' : '/candidate';

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={backHref}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to {user?.role === 'recruiter' ? 'Recruiter Portal' : 'Candidate Dashboard'}
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={actionBusy}
            onClick={handleRunPipeline}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${actionBusy ? 'animate-spin' : ''}`} />
            Run AI OCR & Fraud Scan
          </button>

          <button
            type="button"
            onClick={() => setShowPrint(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" />
            Download / Print Report
          </button>
        </div>
      </div>

      {toast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          {toast}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {/* Candidate Summary Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={verification.status} />
              <RiskBadge
                riskLevel={verification.risk_level}
                riskScore={verification.risk_score}
              />
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                {verification.request_source}
              </span>
            </div>
            <h1 className="mt-2.5 text-xl font-extrabold text-slate-900">
              {verification.profile?.full_name}
            </h1>
            <p className="text-xs text-slate-600">
              {verification.profile?.headline} • {verification.district}, {verification.division} •
              NID: <span className="font-mono font-semibold">{verification.profile?.nid_number}</span>
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Requested by <span className="font-semibold">{verification.organization_name}</span>{' '}
              for <span className="font-semibold">{verification.target_role}</span>
            </p>
          </div>

          {verification.status === 'VERIFIED' && verification.qr_data_url && (
            <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
              <img src={verification.qr_data_url} alt="QR Code" className="h-20 w-20 rounded" />
              <div>
                <p className="flex items-center gap-1 text-[11px] font-bold text-emerald-800">
                  <Lock className="h-3.5 w-3.5" />
                  SHA-256 SEALED
                </p>
                <p className="font-mono text-xs font-extrabold text-slate-900">
                  {verification.verification_token}
                </p>
                <Link
                  to={`/verify/${verification.verification_token}`}
                  className="mt-1.5 inline-flex items-center gap-1 text-xs font-bold text-emerald-700 underline"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  Open Public Verifier
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>

      <StateTimeline verification={verification} />

      {/* Recruiter State Machine Decision Panel */}
      {user?.role === 'recruiter' && (
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-bold text-slate-900">
            Compliance Officer / Recruiter State Machine Controls
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Transitions are strictly validated on the backend and recorded in the immutable audit log.
          </p>

          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={reasonNote}
              onChange={(e) => setReasonNote(e.target.value)}
              placeholder="Optional audit note / justification for transition..."
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-emerald-600 focus:outline-none"
            />
            <div className="flex flex-wrap gap-2">
              {['PENDING', 'FLAGGED'].includes(verification.status) && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() =>
                    handleTransition('UNDER_REVIEW', 'Moved to compliance review queue')
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-xs font-bold text-white hover:bg-amber-700"
                >
                  <SearchCheck className="h-3.5 w-3.5" />
                  Move to UNDER_REVIEW
                </button>
              )}

              {['UNDER_REVIEW', 'FLAGGED'].includes(verification.status) && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() =>
                    handleTransition(
                      'VERIFIED',
                      'Credentials verified and sealed with SHA-256 + QR token'
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Approve & Seal VERIFIED
                </button>
              )}

              {['PENDING', 'UNDER_REVIEW', 'VERIFIED'].includes(verification.status) && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() =>
                    handleTransition('FLAGGED', 'Flagged for anomaly / manual field audit')
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-2 text-xs font-bold text-white hover:bg-orange-700"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Flag Anomaly
                </button>
              )}

              {['PENDING', 'UNDER_REVIEW', 'FLAGGED'].includes(verification.status) && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() =>
                    handleTransition('REJECTED', 'Rejected due to confirmed credential discrepancy')
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-700"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reject Case
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {user?.role === 'candidate' && verification.status !== 'VERIFIED' && (
        <DocumentUploadCard
          verificationId={verification.id}
          onUploaded={(updated) => setVerification(updated)}
        />
      )}

      <FraudFindingsPanel verification={verification} />

      {/* Cryptographic Integrity Box */}
      {verification.payload_sha256 && (
        <div className="rounded-xl border border-emerald-200 bg-slate-900 p-4 text-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
              <Lock className="h-4 w-4" />
              SHA-256 Verification Payload Digest ({verification.cryptoIntegrity?.tamperStatus})
            </span>
            <span className="font-mono text-[11px] text-emerald-300">
              Integrity Match: {String(verification.cryptoIntegrity?.hashesMatch).toUpperCase()}
            </span>
          </div>
          <p className="mt-1.5 break-all font-mono text-xs text-slate-300">
            {verification.payload_sha256}
          </p>
        </div>
      )}

      {/* Documents List */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-slate-900">
          Submitted Documents & AI Extraction ({verification.documents?.length || 0})
        </h3>
        {(verification.documents || []).map((doc) => (
          <OcrExtractionCard key={doc.id} doc={doc} />
        ))}
      </div>

      {/* Audit History */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
          <History className="h-4 w-4 text-emerald-700" />
          Timestamped Audit Trail ({verification.auditLogs?.length || 0})
        </h3>
        <div className="space-y-2">
          {(verification.auditLogs || []).map((log) => (
            <div
              key={log.id}
              className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
            >
              <div>
                <span className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-800">
                  {log.action_type}
                </span>
                <span className="ml-2 font-mono font-bold text-slate-900">
                  {log.from_status ? `${log.from_status} → ${log.to_status}` : log.to_status}
                </span>
                <span className="ml-2 text-slate-700">{log.reason}</span>
              </div>
              <span className="text-[11px] text-slate-500">
                {log.actor_name} ({log.actor_role}) •{' '}
                {new Date(log.created_at).toLocaleString('en-BD')}
              </span>
            </div>
          ))}
        </div>
      </div>

      <PrintableReportModal
        verification={showPrint ? verification : null}
        onClose={() => setShowPrint(false)}
      />
    </div>
  );
}
