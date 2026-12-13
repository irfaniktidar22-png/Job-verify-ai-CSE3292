import React from 'react';
import { Printer, Download, X, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { StatusBadge, RiskBadge } from './StatusBadge';

export default function PrintableReportModal({ verification, onClose }) {
  if (!verification) return null;

  const handleDownloadJson = async () => {
    const token = localStorage.getItem('job_verify_ai_token');
    const res = await fetch(`/api/verifications/${verification.id}/report?download=1`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `job-verify-report-${verification.verification_token || verification.id.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="print-container my-6 w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-8">
        <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4">
          <h2 className="text-base font-bold text-slate-900">
            Official Verification Summary Report
          </h2>
          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Save PDF
            </button>
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              aria-label="Close report"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Certificate Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-emerald-700 pb-5">
          <div>
            <div className="flex items-center gap-2 text-emerald-800">
              <ShieldCheck className="h-6 w-6" />
              <span className="text-lg font-extrabold tracking-tight">
                JOB VERIFY AI — BANGLADESH (64 DISTRICTS)
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              CSE 3292 Cryptographic Employment & Credential Audit Certificate
            </p>
            <p className="mt-2 font-mono text-xs text-slate-700">
              Token:{' '}
              <span className="font-bold text-emerald-800">
                {verification.verification_token || 'NOT_YET_ISSUED'}
              </span>
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <StatusBadge status={verification.status} />
            <RiskBadge riskLevel={verification.risk_level} riskScore={verification.risk_score} />
          </div>
        </div>

        {/* Candidate & QR Grid */}
        <div className="mt-5 grid gap-6 sm:grid-cols-3">
          <div className="space-y-2 text-sm sm:col-span-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Candidate Identity & District
            </h3>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
              <div>
                <span className="text-slate-500">Full Name</span>
                <p className="font-bold text-slate-900">{verification.profile?.full_name}</p>
              </div>
              <div>
                <span className="text-slate-500">NID (Masked)</span>
                <p className="font-mono font-bold text-slate-900">
                  {verification.profile?.nid_masked || verification.profile?.nid_number}
                </p>
              </div>
              <div>
                <span className="text-slate-500">District / Division</span>
                <p className="font-semibold text-slate-900">
                  {verification.district}, {verification.division}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Education</span>
                <p className="font-semibold text-slate-900">
                  {verification.profile?.highest_education || '—'}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Institution</span>
                <p className="font-semibold text-slate-900">
                  {verification.profile?.institution_name || '—'}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Requested By / Role</span>
                <p className="font-semibold text-slate-900">
                  {verification.organization_name} ({verification.target_role})
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-4 text-center">
            {verification.qr_data_url ? (
              <>
                <img
                  src={verification.qr_data_url}
                  alt="QR Verification Code"
                  className="h-32 w-32 rounded border border-slate-100"
                />
                <p className="mt-2 font-mono text-[11px] font-bold text-emerald-800">
                  {verification.verification_token}
                </p>
                <p className="text-[10px] text-slate-500">Scan to verify authenticity</p>
              </>
            ) : (
              <p className="text-xs text-slate-500">
                QR Code generated once status reaches VERIFIED.
              </p>
            )}
          </div>
        </div>

        {/* Cryptographic Hash */}
        <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            SHA-256 Tamper-Evident Fingerprint
          </div>
          <p className="mt-1 break-all font-mono text-xs text-emerald-950">
            {verification.payload_sha256 || 'Pending verification seal'}
          </p>
        </div>

        {/* Documents Audited */}
        <div className="mt-5">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            Audited Documents ({verification.documents?.length || 0})
          </h3>
          <div className="divide-y divide-slate-200 rounded-xl border border-slate-200">
            {(verification.documents || []).map((doc) => (
              <div key={doc.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs">
                <div>
                  <span className="font-bold text-slate-900">{doc.doc_type}</span>
                  <span className="ml-2 text-slate-500">{doc.original_filename}</span>
                </div>
                <div className="font-mono text-[11px] text-slate-600">
                  SHA-256: {doc.file_sha256.slice(0, 16)}...
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Audit History */}
        <div className="mt-5">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            Immutable Audit History
          </h3>
          <div className="space-y-1.5 text-xs text-slate-700">
            {(verification.auditLogs || []).map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-baseline justify-between gap-2 rounded bg-slate-50 px-3 py-2"
              >
                <div>
                  <span className="font-mono font-bold text-slate-900">
                    {log.from_status ? `${log.from_status} → ${log.to_status}` : log.to_status}
                  </span>
                  <span className="ml-2 text-slate-600">{log.reason}</span>
                </div>
                <span className="text-[11px] text-slate-500">
                  {log.actor_name} • {new Date(log.created_at).toLocaleDateString('en-BD')}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
