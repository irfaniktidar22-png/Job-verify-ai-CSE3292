import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, QrCode, FileCheck2, BarChart3, ArrowRight, CheckSquare } from 'lucide-react';
import { apiRequest, getDashboardPath } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function LandingPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [tokenInput, setTokenInput] = useState('JV-BD-2026-104821');
  const [districtStats, setDistrictStats] = useState(null);

  useEffect(() => {
    apiRequest('/api/districts')
      .then(setDistrictStats)
      .catch(() => {});
  }, []);

  const handleVerifySubmit = (e) => {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    navigate(`/verify/${encodeURIComponent(tokenInput.trim())}`);
  };

  return (
    <div className="bg-gray-50">
      <section className="border-b border-gray-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <div className="grid items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
                CSE3292 • Evidence-Based Verification Platform
              </span>
              <h1 className="mt-4 text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">
                Trusted Document &amp; Employment Verification for Bangladesh
              </h1>
              <p className="mt-3 max-w-2xl text-base leading-relaxed text-gray-600">
                Connecting candidates, recruiters, and verification administrators across all 64
                districts—combining OCR screening, candidate consent control, mandatory source
                evidence verification, PDF reports, and SHA-256 QR validation.
              </p>

              <div className="mt-6 flex flex-wrap gap-3">
                {user ? (
                  <Link
                    to={getDashboardPath(user.role)}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-blue-700"
                  >
                    Go to{' '}
                    {user.role === 'admin'
                      ? 'Admin Dashboard'
                      : user.role === 'recruiter'
                        ? 'Recruiter Dashboard'
                        : 'Candidate Dashboard'}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <>
                    <Link
                      to="/auth?mode=register&role=candidate"
                      className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-blue-700"
                    >
                      Register
                    </Link>
                    <Link
                      to="/auth?mode=login"
                      className="rounded-lg border border-gray-300 bg-white px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
                    >
                      Login &amp; Demo Accounts
                    </Link>
                  </>
                )}
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-5 shadow-sm">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-lg bg-blue-600 p-2 text-white">
                    <QrCode className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-gray-900">Check QR / Token</h2>
                    <p className="text-xs text-gray-600">
                      Validate a verification token, download PDF, or check SHA-256 integrity
                    </p>
                  </div>
                </div>

                <form onSubmit={handleVerifySubmit} className="mt-4 space-y-3">
                  <input
                    type="text"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder="Enter token (JV-BD-2026-...) or SHA-256 hash"
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 font-mono text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                  <button
                    type="submit"
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    Verify Document
                  </button>
                </form>

                <div className="mt-4 border-t border-blue-100 pt-3">
                  <p className="text-xs font-medium text-gray-600">
                    Synthetic Demo Verified Tokens:
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[
                      ['JV-BD-2026-104821', 'Dhaka'],
                      ['JV-BD-2026-209314', 'Cumilla'],
                      ['JV-BD-2026-318450', 'Rangpur'],
                    ].map(([tok, city]) => (
                      <Link
                        key={tok}
                        to={`/verify/${tok}`}
                        className="rounded-md border border-blue-200 bg-white px-2.5 py-1 font-mono text-xs text-blue-700 hover:bg-blue-50"
                      >
                        {tok} ({city})
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Key System Features</h2>
            <p className="text-xs text-gray-500">
              AI screening is strictly advisory—verified status requires verified source evidence
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-5 md:grid-cols-4">
          <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="inline-flex rounded-lg bg-amber-50 p-2.5 text-amber-600">
              <BarChart3 className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-gray-900">
              OCR &amp; Advisory Screening
            </h3>
            <p className="mt-1.5 text-xs text-gray-600">
              Extracts document text, flags editing tools (Photoshop/Canva), duplicate hashes, and
              profile mismatches.
            </p>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="inline-flex rounded-lg bg-emerald-50 p-2.5 text-emerald-700">
              <CheckSquare className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-gray-900">
              Source Evidence Gate
            </h3>
            <p className="mt-1.5 text-xs text-gray-600">
              Admin manual review and institutional/employer source evidence are mandatory before
              any approval.
            </p>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="inline-flex rounded-lg bg-blue-50 p-2.5 text-blue-600">
              <QrCode className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-gray-900">
              QR, PDF &amp; SHA-256 Proof
            </h3>
            <p className="mt-1.5 text-xs text-gray-600">
              Generates downloadable PDF verification reports, QR codes, and tamper-evident
              SHA-256 checksums.
            </p>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="inline-flex rounded-lg bg-purple-50 p-2.5 text-purple-600">
              <FileCheck2 className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-gray-900">
              Consent &amp; Audit Trail
            </h3>
            <p className="mt-1.5 text-xs text-gray-600">
              Candidates control recruiter access to documents while every action is recorded in a
              hash-chained audit log.
            </p>
          </div>
        </div>

        <div className="mt-8 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
            <div>
              <h2 className="text-base font-semibold text-gray-900">
                Bangladesh Coverage — All {districtStats?.totalDistricts || 64} Districts
              </h2>
              <p className="text-xs text-gray-500">
                Supporting candidates across {districtStats?.totalDivisions || 8} divisions
              </p>
            </div>
            <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
              {districtStats?.activeDistrictsCount || 8} Active Districts (Synthetic Demo)
            </span>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(districtStats?.divisions || []).map((div) => (
              <div key={div.division} className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-gray-900">{div.division}</span>
                  <span className="rounded bg-white px-2 py-0.5 text-xs font-medium text-blue-700">
                    {div.districtCount} districts
                  </span>
                </div>
                <p className="mt-1 text-xs text-gray-600">
                  Requests: <span className="font-medium text-gray-900">{div.totalCases}</span> •
                  Verified: <span className="font-medium text-green-700">{div.verifiedCases}</span>
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
