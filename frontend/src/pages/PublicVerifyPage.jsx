import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  QrCode,
  ShieldCheck,
  ShieldAlert,
  Search,
  Printer,
  FileCheck2,
  MapPin,
  Lock,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { StatusBadge, RiskBadge } from '../components/StatusBadge';

export default function PublicVerifyPage() {
  const { token: paramToken } = useParams();
  const navigate = useNavigate();
  const [query, setQuery] = useState(paramToken || 'JV-BD-2026-104821');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const runLookup = async (lookupValue) => {
    const clean = String(lookupValue || '').trim();
    if (!clean) return;
    setLoading(true);
    setError('');
    setResult(null);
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

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="no-print rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="rounded-xl bg-emerald-100 p-2.5 text-emerald-800">
            <QrCode className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">
              Public QR, Token & SHA-256 Authenticity Verifier
            </h1>
            <p className="text-xs text-slate-500">
              Verify any Bangladeshi candidate&apos;s sealed credential without logging in
            </p>
          </div>
        </div>

        <form onSubmit={handleSearch} className="mt-4 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter Verification Token (JV-BD-2026-...) or SHA-256 Digest"
              className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 font-mono text-sm focus:border-emerald-600 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {loading ? 'Verifying...' : 'Verify Token'}
          </button>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-500">Demo Tokens:</span>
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
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-700 hover:border-emerald-400 hover:bg-emerald-50"
            >
              {tok}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="mt-6 flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-900">
          <ShieldAlert className="h-6 w-6 shrink-0 text-rose-600" />
          <div>
            <p className="text-sm font-bold">Verification Lookup Failed</p>
            <p className="text-xs">{error}</p>
          </div>
        </div>
      )}

      {result && (
        <div className="print-container mt-6 space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          {/* Authenticity Banner */}
          <div
            className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4 ${
              result.verified
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-rose-300 bg-rose-50 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-3">
              {result.verified ? (
                <ShieldCheck className="h-8 w-8 text-emerald-700" />
              ) : (
                <ShieldAlert className="h-8 w-8 text-rose-600" />
              )}
              <div>
                <p className="text-base font-extrabold">
                  {result.verified
                    ? 'AUTHENTIC & CRYPTOGRAPHICALLY VERIFIED'
                    : `NOT VERIFIED (${result.cryptographicProof?.tamperStatus})`}
                </p>
                <p className="font-mono text-xs opacity-90">
                  Token: {result.verificationToken} • Hash Match:{' '}
                  {String(result.cryptographicProof?.hashesMatch).toUpperCase()}
                </p>
              </div>
            </div>

            <div className="no-print flex items-center gap-2">
              <StatusBadge status={result.status} />
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Proof
              </button>
            </div>
          </div>

          {/* Candidate Summary + QR */}
          <div className="grid gap-6 sm:grid-cols-3">
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:col-span-2">
              <div>
                <span className="text-slate-500">Candidate Name</span>
                <p className="text-sm font-extrabold text-slate-900">
                  {result.candidateSummary?.fullName}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Masked NID (Privacy Protected)</span>
                <p className="font-mono text-sm font-bold text-slate-900">
                  {result.candidateSummary?.nidMasked}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Verified District</span>
                <p className="inline-flex items-center gap-1 font-bold text-emerald-800">
                  <MapPin className="h-3.5 w-3.5" />
                  {result.district}, {result.division}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Risk Assessment</span>
                <div className="mt-0.5">
                  <RiskBadge riskLevel={result.riskLevel} riskScore={result.riskScore} />
                </div>
              </div>
              <div>
                <span className="text-slate-500">Academic Credential</span>
                <p className="font-semibold text-slate-900">
                  {result.candidateSummary?.highestEducation}
                </p>
                <p className="text-[11px] text-slate-500">
                  {result.candidateSummary?.institutionName}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Verified Employer / Role</span>
                <p className="font-semibold text-slate-900">
                  {result.candidateSummary?.currentEmployer || result.targetRole}
                </p>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 p-4 text-center">
              {result.cryptographicProof?.qrDataUrl && (
                <img
                  src={result.cryptographicProof.qrDataUrl}
                  alt="Verified QR"
                  className="h-32 w-32"
                />
              )}
              <p className="mt-2 font-mono text-xs font-bold text-emerald-800">
                {result.verificationToken}
              </p>
              <p className="text-[11px] text-slate-500">
                Verified on{' '}
                {result.timestamps?.verifiedAt
                  ? new Date(result.timestamps.verifiedAt).toLocaleDateString('en-BD')
                  : '—'}
              </p>
            </div>
          </div>

          {/* Live SHA-256 Hash Comparison */}
          <div className="rounded-xl border border-slate-200 bg-slate-900 p-4 text-slate-100">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-400">
              <Lock className="h-4 w-4" />
              Live Cryptographic SHA-256 Integrity Check
            </div>
            <div className="mt-2 space-y-1.5 font-mono text-[11px]">
              <p className="break-all">
                <span className="text-slate-400">Stored SHA-256:     </span>
                <span className="text-emerald-300">{result.cryptographicProof?.storedSha256}</span>
              </p>
              <p className="break-all">
                <span className="text-slate-400">Recomputed SHA-256: </span>
                <span className="text-emerald-300">
                  {result.cryptographicProof?.recomputedSha256}
                </span>
              </p>
            </div>
          </div>

          {/* Verified Document Fingerprints */}
          <div>
            <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              <FileCheck2 className="h-4 w-4 text-emerald-700" />
              Verified Document Digests ({result.documents?.length || 0})
            </h3>
            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200">
              {(result.documents || []).map((doc) => (
                <div
                  key={doc.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-bold text-slate-900">{doc.doc_type}</span>
                    <span className="ml-2 text-slate-500">{doc.original_filename}</span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-600">
                    {doc.file_sha256.slice(0, 20)}...
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
