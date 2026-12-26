import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  QrCode,
  ShieldCheck,
  ShieldAlert,
  Search,
  Printer,
  Download,
  FileDown,
  FileCheck2,
  Lock,
  Copy,
  Check,
  UploadCloud,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { apiRequest, resolveApiUrl } from '../api/client';
import { formatDocType } from '../utils/docTypes';
import { StatusBadge, RiskBadge } from '../components/StatusBadge';

export default function PublicVerifyPage() {
  const { token: paramToken } = useParams();
  const navigate = useNavigate();
  const [query, setQuery] = useState(paramToken || 'JV-BD-2026-104821');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);

  const [checkFile, setCheckFile] = useState(null);
  const [checkingFile, setCheckingFile] = useState(false);
  const [fileCheckResult, setFileCheckResult] = useState(null);
  const [fileCheckError, setFileCheckError] = useState('');

  const runLookup = async (lookupValue) => {
    const clean = String(lookupValue || '').trim();
    if (!clean) return;
    setLoading(true);
    setError('');
    setResult(null);
    setFileCheckResult(null);
    setFileCheckError('');
    try {
      const data = await apiRequest(`/api/public/verify/${encodeURIComponent(clean)}`);
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (paramToken) {
      setQuery(paramToken);
      runLookup(paramToken);
    } else {
      runLookup('JV-BD-2026-104821');
    }
  }, [paramToken]);

  const handleSearch = (e) => {
    e.preventDefault();
    if (!query.trim()) return;
    navigate(`/verify/${encodeURIComponent(query.trim())}`);
  };

  const handleCopyHash = () => {
    const hash = result?.cryptographicProof?.storedSha256;
    if (!hash) return;
    navigator.clipboard?.writeText(hash);
    setCopiedHash(true);
    setTimeout(() => setCopiedHash(false), 2000);
  };

  const handleDownloadJsonReport = async () => {
    const lookup = result?.verificationToken || query.trim();
    if (!lookup) return;
    const res = await fetch(
      resolveApiUrl(`/api/public/verify/${encodeURIComponent(lookup)}/report?download=1`)
    );
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `job-verify-public-${lookup.slice(0, 20)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPdfReport = async () => {
    const lookup = result?.verificationToken || query.trim();
    if (!lookup) return;
    const res = await fetch(
      resolveApiUrl(`/api/public/verify/${encodeURIComponent(lookup)}/report.pdf`)
    );
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `job-verify-public-${lookup.slice(0, 20)}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCheckFile = async (e) => {
    e.preventDefault();
    if (!checkFile) {
      setFileCheckError('Please choose a file first to verify its SHA-256 hash.');
      return;
    }
    const lookup = result?.verificationToken || query.trim();
    setCheckingFile(true);
    setFileCheckError('');
    setFileCheckResult(null);
    try {
      const formData = new FormData();
      formData.append('document', checkFile);
      const data = await apiRequest(
        `/api/public/verify/${encodeURIComponent(lookup)}/check-file`,
        {
          method: 'POST',
          body: formData,
        }
      );
      setFileCheckResult(data);
    } catch (err) {
      setFileCheckError(err.message);
    } finally {
      setCheckingFile(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <div className="no-print rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="rounded-lg bg-blue-50 p-2 text-blue-600">
            <QrCode className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-gray-900">Check QR / Token</h1>
            <p className="text-xs text-gray-500">
              Validate a verification token or 64-character SHA-256 hash without logging in.
            </p>
          </div>
        </div>

        <form onSubmit={handleSearch} className="mt-4 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter Verification Token (JV-BD-2026-...) or SHA-256 Hash"
              className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 font-mono text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {loading ? 'Checking...' : 'Verify Document'}
          </button>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-gray-500">Synthetic Demo Tokens:</span>
          {[
            'JV-BD-2026-104821',
            'JV-BD-2026-209314',
            'JV-BD-2026-318450',
            'JV-BD-2026-412908',
          ].map((tok) => (
            <button
              key={tok}
              type="button"
              onClick={() => navigate(`/verify/${tok}`)}
              className="rounded-md border border-gray-200 bg-gray-50 px-2.5 py-1 font-mono text-xs text-gray-700 hover:border-blue-300 hover:bg-blue-50"
            >
              {tok}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="mt-5 flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-red-900">
          <ShieldAlert className="h-5 w-5 shrink-0 text-red-600" />
          <div>
            <p className="text-sm font-semibold">Record Not Found</p>
            <p className="text-xs">{error}</p>
          </div>
        </div>
      )}

      {result && (
        <div className="print-container mt-5 space-y-5 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          {result.isTestData && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900">
              SYNTHETIC DEMONSTRATION RECORD — TEST FIXTURE ONLY (NOT FOR LIVE HIRING)
            </div>
          )}

          <div
            className={`flex flex-wrap items-center justify-between gap-4 rounded-lg border p-4 ${
              result.verified
                ? 'border-green-200 bg-green-50 text-green-900'
                : 'border-red-200 bg-red-50 text-red-900'
            }`}
          >
            <div className="flex items-center gap-3">
              {result.verified ? (
                <ShieldCheck className="h-7 w-7 text-green-700" />
              ) : (
                <ShieldAlert className="h-7 w-7 text-red-600" />
              )}
              <div>
                <p className="text-base font-bold">
                  {result.verified
                    ? 'Document Verified (Source Evidence Confirmed)'
                    : result.cryptographicProof?.tamperStatus === 'TAMPERED_HASH_MISMATCH'
                      ? 'Tampering Detected (SHA-256 Hash Mismatch)'
                      : result.cryptographicProof?.tamperStatus?.startsWith('REVOKED_OR_')
                        ? `Verification Revoked or Flagged (${result.status})`
                        : 'Not Verified'}
                </p>
                <p className="font-mono text-xs">
                  Token: {result.verificationToken || '—'} • Hash Match:{' '}
                  {result.cryptographicProof?.hashesMatch ? 'Yes' : 'No'}
                </p>
              </div>
            </div>

            <div className="no-print flex flex-wrap items-center gap-2">
              <StatusBadge status={result.status} />
              <button
                type="button"
                onClick={handleDownloadPdfReport}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                <FileDown className="h-3.5 w-3.5" />
                Download PDF
              </button>
              <button
                type="button"
                onClick={handleDownloadJsonReport}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                <Download className="h-3.5 w-3.5" />
                JSON
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                <Printer className="h-3.5 w-3.5" />
                Print
              </button>
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-3">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-gray-200 bg-gray-50 p-4 text-xs sm:col-span-2">
              <div>
                <span className="text-gray-500">Candidate Name</span>
                <p className="text-sm font-semibold text-gray-900">
                  {result.candidateSummary?.fullName}
                </p>
              </div>
              <div>
                <span className="text-gray-500">NID Number (Masked)</span>
                <p className="font-mono text-sm font-semibold text-gray-900">
                  {result.candidateSummary?.nidMasked}
                </p>
              </div>
              <div>
                <span className="text-gray-500">District</span>
                <p className="font-medium text-gray-900">
                  {result.district}, {result.division}
                </p>
              </div>
              <div>
                <span className="text-gray-500">AI Advisory Risk Score</span>
                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                  <RiskBadge riskLevel={result.riskLevel} riskScore={result.riskScore} />
                </div>
              </div>
              <div>
                <span className="text-gray-500">Education</span>
                <p className="font-medium text-gray-900">
                  {result.candidateSummary?.highestEducation || '—'}
                </p>
                <p className="text-[11px] text-gray-500">
                  {result.candidateSummary?.institutionName}
                </p>
              </div>
              <div>
                <span className="text-gray-500">Employer / Role</span>
                <p className="font-medium text-gray-900">
                  {result.candidateSummary?.currentEmployer || result.targetRole}
                </p>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center rounded-lg border border-gray-200 p-4 text-center">
              {result.cryptographicProof?.qrDataUrl && (
                <img
                  src={result.cryptographicProof.qrDataUrl}
                  alt="Scan QR to Verify"
                  className="h-28 w-28"
                />
              )}
              <p className="mt-2 font-mono text-xs font-semibold text-blue-700">
                {result.verificationToken}
              </p>
              <p className="text-[11px] text-gray-500">Scan QR to Verify</p>
            </div>
          </div>

          {/* Evidence Summary */}
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs">
            <p className="font-semibold text-emerald-900">
              Verified Source Evidence ({result.evidenceSummary?.verifiedSourcesCount || 0}) •
              Manual Reviews Recorded: {result.manualReviewsCount || 0}
            </p>
            <p className="mt-1 text-emerald-800">
              {result.aiScreeningDisclaimer}
            </p>
            {(result.evidenceSummary?.sources || []).map((src, i) => (
              <p key={i} className="mt-1 font-mono text-emerald-900">
                • {src.sourceName} (Ref: {src.referenceNumber}){src.isSimulated ? ' [Synthetic Demo]' : ''}
              </p>
            ))}
          </div>

          {/* Security Hash */}
          <div className="rounded-lg border border-blue-200 bg-blue-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-900">
                <Lock className="h-4 w-4 text-blue-600" />
                Security Hash (SHA-256)
              </div>
              {result.cryptographicProof?.storedSha256 && (
                <button
                  type="button"
                  onClick={handleCopyHash}
                  className="no-print inline-flex items-center gap-1 rounded border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
                >
                  {copiedHash ? <Check className="h-3 w-3 text-green-600" /> : <Copy className="h-3 w-3" />}
                  {copiedHash ? 'Copied Hash' : 'Copy SHA-256 Hash'}
                </button>
              )}
            </div>
            <div className="mt-2 space-y-1 font-mono text-xs text-gray-800">
              <p className="break-all">
                <span className="text-gray-500">Saved Hash:   </span>
                {result.cryptographicProof?.storedSha256 || '—'}
              </p>
              <p className="break-all">
                <span className="text-gray-500">Checked Hash: </span>
                {result.cryptographicProof?.recomputedSha256 || '—'}
              </p>
            </div>
          </div>

          <div>
            <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-gray-700">
              <FileCheck2 className="h-4 w-4 text-blue-600" />
              Verified Documents ({result.documents?.length || 0})
            </h3>
            <div className="divide-y divide-gray-200 rounded-lg border border-gray-200">
              {(result.documents || []).map((doc) => (
                <div
                  key={doc.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-medium text-gray-900">{formatDocType(doc.doc_type)}</span>
                    <span className="ml-2 text-gray-500">{doc.original_filename}</span>
                  </div>
                  <span className="font-mono text-gray-600">
                    {doc.file_sha256.slice(0, 22)}...
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="no-print rounded-lg border border-gray-200 bg-gray-50 p-4">
            <h3 className="text-xs font-semibold text-gray-900">
              Verify an Original File (SHA-256 File Check)
            </h3>
            <p className="mt-0.5 text-xs text-gray-500">
              Upload a document copy to test whether its SHA-256 hash matches any verified file above or was altered.
            </p>
            <form onSubmit={handleCheckFile} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="file"
                onChange={(e) => {
                  setCheckFile(e.target.files?.[0] || null);
                  setFileCheckResult(null);
                  setFileCheckError('');
                }}
                className="flex-1 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-700 file:mr-3 file:rounded file:border-0 file:bg-blue-600 file:px-3 file:py-1 file:text-xs file:font-medium file:text-white"
              />
              <button
                type="submit"
                disabled={checkingFile}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-gray-900 px-4 py-2 text-xs font-medium text-white hover:bg-gray-800 disabled:opacity-60"
              >
                <UploadCloud className="h-3.5 w-3.5" />
                {checkingFile ? 'Checking...' : 'Check File Hash'}
              </button>
            </form>

            {fileCheckError && (
              <p className="mt-2 text-xs font-medium text-red-700">{fileCheckError}</p>
            )}

            {fileCheckResult && (
              <div
                className={`mt-3 rounded-lg border p-3 text-xs ${
                  fileCheckResult.matched
                    ? 'border-green-200 bg-green-50 text-green-900'
                    : 'border-red-200 bg-red-50 text-red-900'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold">
                  {fileCheckResult.matched ? (
                    <CheckCircle2 className="h-4 w-4 text-green-700" />
                  ) : (
                    <XCircle className="h-4 w-4 text-red-600" />
                  )}
                  <span>
                    {fileCheckResult.matched
                      ? 'Hash Match: Yes (File matches verified record)'
                      : 'Hash Match: No (File altered or not in this record)'}
                  </span>
                </div>
                <p className="mt-1">{fileCheckResult.message}</p>
                <p className="mt-1 break-all font-mono text-[11px] opacity-85">
                  Uploaded SHA-256: {fileCheckResult.uploadedSha256}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
