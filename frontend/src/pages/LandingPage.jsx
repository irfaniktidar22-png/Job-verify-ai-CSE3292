import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  Building2,
  UserCheck,
  QrCode,
  FileSearch,
  Lock,
  MapPin,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { apiRequest } from '../api/client';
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

  const handleQuickVerify = (e) => {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    navigate(`/verify/${encodeURIComponent(tokenInput.trim())}`);
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-900 text-white">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-800/50 px-3 py-1 text-xs font-semibold text-emerald-100">
                <MapPin className="h-3.5 w-3.5 text-emerald-300" />
                CSE 3292 • Covering All 64 Districts & 8 Divisions of Bangladesh
              </div>
              <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-5xl">
                Trusted Employment & Credential Verification Across Bangladesh
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-relaxed text-emerald-100/90 sm:text-lg">
                Dual-dashboard AI verification connecting Bangladeshi job seekers (100% Free
                Reusable Profile) with banks, RMG factories, NGOs, and employers—powered by OCR,
                binary tampering detection, and SHA-256 QR certificates.
              </p>

              <div className="mt-7 flex flex-wrap gap-3">
                {user ? (
                  <Link
                    to={user.role === 'recruiter' ? '/recruiter' : '/candidate'}
                    className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-emerald-950 shadow-lg hover:bg-emerald-50"
                  >
                    Open My {user.role === 'recruiter' ? 'Recruiter' : 'Candidate'} Dashboard
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <>
                    <Link
                      to="/auth?mode=register&role=candidate"
                      className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-emerald-950 shadow-lg hover:bg-emerald-50"
                    >
                      <UserCheck className="h-4 w-4 text-emerald-700" />
                      Job Seeker Portal (100% Free)
                    </Link>
                    <Link
                      to="/auth?mode=login"
                      className="inline-flex items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-800/40 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-800"
                    >
                      <Building2 className="h-4 w-4" />
                      Employer Portal / Demo Login
                    </Link>
                  </>
                )}
              </div>
            </div>

            {/* Instant Public QR/Token Lookup Box */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-white/15 bg-white p-6 text-slate-900 shadow-2xl">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-lg bg-emerald-100 p-2 text-emerald-800">
                    <QrCode className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      Instant Public QR / Token Check
                    </h2>
                    <p className="text-xs text-slate-500">
                      Validate any candidate&apos;s SHA-256 sealed credential
                    </p>
                  </div>
                </div>

                <form onSubmit={handleQuickVerify} className="mt-4 space-y-3">
                  <input
                    type="text"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder="Enter Token (JV-BD-2026-...) or SHA-256 Hash"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                  <button
                    type="submit"
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    Verify Authenticity Now
                  </button>
                </form>

                <div className="mt-4 border-t border-slate-100 pt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Sample Verified Tokens (Click to Test)
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[
                      ['JV-BD-2026-104821', 'Dhaka (BUET)'],
                      ['JV-BD-2026-209314', 'Cumilla (Bank)'],
                      ['JV-BD-2026-318450', 'Rangpur (NGO)'],
                    ].map(([tok, label]) => (
                      <Link
                        key={tok}
                        to={`/verify/${tok}`}
                        className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        {tok} • {label}
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Dual-Dashboard & Pipeline Capabilities */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-6 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <div className="inline-flex rounded-xl bg-emerald-50 p-3 text-emerald-700">
              <UserCheck className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-lg font-extrabold text-slate-900">
              Candidate Dashboard (Free)
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Mobile-first wallet for job seekers (18–45) across Bangladesh. Upload NID, academic
              certificates & experience letters once to build a reusable Verified Profile.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <div className="inline-flex rounded-xl bg-amber-50 p-3 text-amber-700">
              <FileSearch className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-lg font-extrabold text-slate-900">
              OCR & Tamper Detection
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Pluggable Tesseract / Vision LLM OCR with real binary PDF & PNG inspection catches
              Photoshop/Canva edits, 17-digit NID birth-year conflicts, and name mismatches.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <div className="inline-flex rounded-xl bg-slate-100 p-3 text-slate-800">
              <Lock className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-lg font-extrabold text-slate-900">
              SHA-256 & QR Certificates
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Strict state machine (PENDING → UNDER_REVIEW → VERIFIED / FLAGGED / REJECTED) seals
              verified records with a cryptographic SHA-256 fingerprint & scannable QR report.
            </p>
          </div>
        </div>

        {/* 64 District Division Coverage */}
        <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                National Verification Grid — All {districtStats?.totalDistricts || 64} Districts of
                Bangladesh
              </h2>
              <p className="text-xs text-slate-500">
                Live coverage across all {districtStats?.totalDivisions || 8} divisions with
                pre-seeded Bangladeshi test candidates
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {districtStats?.activeDistrictsCount || 8} Active Demo Districts Seeded
            </span>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(districtStats?.divisions || []).map((div) => (
              <div key={div.division} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900">{div.division} Division</span>
                  <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-700">
                    {div.districtCount} Districts
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Cases: <span className="font-semibold text-slate-800">{div.totalCases}</span> •
                  Verified:{' '}
                  <span className="font-semibold text-emerald-700">{div.verifiedCases}</span>
                </p>
                <p className="mt-2 line-clamp-2 text-[11px] text-slate-500">
                  {div.districts.map((d) => d.name).join(', ')}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
