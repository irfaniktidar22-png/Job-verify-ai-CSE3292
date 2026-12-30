import React, { useState } from 'react';
import { Printer, Download, FileDown, X, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { downloadAuthenticatedFile } from '../api/client';
import { formatDocType } from '../utils/docTypes';
import { StatusBadge, RiskBadge } from './StatusBadge';

export default function PrintableReportModal({ verification, onClose }) {
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [error, setError] = useState('');

  if (!verification) return null;

  const handleDownloadJson = async () => {
    try {
      await downloadAuthenticatedFile(
        `/api/verifications/${verification.id}/report?download=1`,
        `job-verify-report-${verification.verification_token || verification.id.slice(0, 8)}.json`
      );
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    setError('');
    try {
      await downloadAuthenticatedFile(
        `/api/verifications/${verification.id}/report.pdf`,
        `job-verify-report-${verification.verification_token || verification.id.slice(0, 8)}.pdf`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4">
      <div className="print-container my-6 w-full max-w-3xl rounded-lg border border-gray-200 bg-white p-6 shadow-lg sm:p-8">
        <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-4">
          <h2 className="text-base font-semibold text-gray-900">Verification Report</h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <FileDown className="h-3.5 w-3.5" />
              {downloadingPdf ? 'Generating PDF...' : 'Download PDF'}
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              <Download className="h-3.5 w-3.5" />
              Download JSON
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100"
              aria-label="Close report"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {verification.isTestData && (
          <div className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900">
            SYNTHETIC DEMONSTRATION DATA — TEST FIXTURE ONLY (NOT FOR LIVE HIRING)
          </div>
        )}

        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-gray-200 pb-4">
          <div>
            <div className="flex items-center gap-2 text-blue-700">
              <ShieldCheck className="h-5 w-5" />
              <span className="text-lg font-bold text-gray-900">
                JobVerify AI — Verification Report
              </span>
            </div>
            <p className="mt-1 text-xs text-gray-500">
              AI Screening (Advisory) + Manual Review + Source Evidence
            </p>
            <p className="mt-2 font-mono text-xs text-gray-700">
              Token:{' '}
              <span className="font-semibold text-blue-700">
                {verification.verification_token || 'Not issued yet'}
              </span>
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <StatusBadge status={verification.status} />
            <RiskBadge riskLevel={verification.risk_level} riskScore={verification.risk_score} />
          </div>
        </div>

        <div className="mt-5 grid gap-5 sm:grid-cols-3">
          <div className="space-y-2 sm:col-span-2">
            <h3 className="text-xs font-semibold text-gray-700">Candidate Details</h3>
            <div className="grid grid-cols-2 gap-3 rounded-md border border-gray-200 bg-gray-50 p-4 text-xs">
              <div>
                <span className="text-gray-500">Full Name</span>
                <p className="font-semibold text-gray-900">{verification.profile?.full_name}</p>
              </div>
              <div>
                <span className="text-gray-500">NID Number (Masked)</span>
                <p className="font-mono font-semibold text-gray-900">
                  {verification.profile?.nid_masked || verification.profile?.nid_number}
                </p>
              </div>
              <div>
                <span className="text-gray-500">District / Division</span>
                <p className="font-medium text-gray-900">
                  {verification.district}, {verification.division}
                </p>
              </div>
              <div>
                <span className="text-gray-500">Education</span>
                <p className="font-medium text-gray-900">
                  {verification.profile?.highest_education || '—'}
                </p>
              </div>
              <div>
                <span className="text-gray-500">Institution</span>
                <p className="font-medium text-gray-900">
                  {verification.profile?.institution_name || '—'}
                </p>
              </div>
              <div>
                <span className="text-gray-500">Requested By</span>
                <p className="font-medium text-gray-900">
                  {verification.organization_name} ({verification.target_role})
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center rounded-md border border-gray-200 bg-white p-4 text-center">
            {verification.qr_data_url ? (
              <>
                <img
                  src={verification.qr_data_url}
                  alt="QR Verification Code"
                  className="h-28 w-28 rounded border border-gray-100"
                />
                <p className="mt-2 font-mono text-xs font-semibold text-blue-700">
                  {verification.verification_token}
                </p>
                <p className="text-[11px] text-gray-500">Scan QR to Verify</p>
              </>
            ) : (
              <p className="text-xs text-gray-500">
                QR code is issued once source evidence is verified and approved.
              </p>
            )}
          </div>
        </div>

        <div className="mt-5 rounded-md border border-emerald-200 bg-emerald-50 p-4 text-xs">
          <h3 className="font-semibold text-emerald-900">
            Verified Source Evidence ({verification.evidenceSummary?.verifiedEvidenceCount || 0})
          </h3>
          {(verification.evidence || []).length === 0 ? (
            <p className="mt-1 text-emerald-800">No source evidence records attached yet.</p>
          ) : (
            <ul className="mt-1.5 space-y-1 text-emerald-900">
              {verification.evidence.map((ev) => (
                <li key={ev.id}>
                  [{ev.evidence_status}] {ev.source_name || ev.source_code} — Ref:{' '}
                  <span className="font-mono">{ev.reference_number}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="mt-4 rounded-md border border-blue-200 bg-blue-50 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-900">
            <CheckCircle2 className="h-4 w-4 text-blue-600" />
            Security Hash (SHA-256)
          </div>
          <p className="mt-1 break-all font-mono text-xs text-gray-800">
            {verification.payload_sha256 || 'Not generated yet'}
          </p>
        </div>

        <div className="mt-5">
          <h3 className="mb-2 text-xs font-semibold text-gray-700">
            Checked Documents ({verification.documents?.length || 0})
          </h3>
          <div className="divide-y divide-gray-200 rounded-md border border-gray-200">
            {(verification.documents || []).map((doc) => (
              <div
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs"
              >
                <div>
                  <span className="font-medium text-gray-900">{formatDocType(doc.doc_type)}</span>
                  <span className="ml-2 text-gray-500">{doc.original_filename}</span>
                </div>
                <span className="font-mono text-gray-600">
                  SHA-256: {doc.file_sha256.slice(0, 16)}...
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
