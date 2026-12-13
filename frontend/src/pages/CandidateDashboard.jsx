import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  QrCode,
  FileText,
  User,
  ListChecks,
  Copy,
  Check,
  Printer,
  PlusCircle,
  Send,
  MapPin,
  ArrowRight,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { StatusBadge, RiskBadge } from '../components/StatusBadge';
import StateTimeline from '../components/StateTimeline';
import DistrictSelector from '../components/DistrictSelector';
import FraudFindingsPanel from '../components/FraudFindingsPanel';
import OcrExtractionCard from '../components/OcrExtractionCard';
import DocumentUploadCard from '../components/DocumentUploadCard';
import PrintableReportModal from '../components/PrintableReportModal';

export default function CandidateDashboard() {
  const { setProfile: setAuthProfile } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('verification');
  const [selectedCaseId, setSelectedCaseId] = useState(null);
  const [copied, setCopied] = useState(false);
  const [printCase, setPrintCase] = useState(null);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');

  // Profile form state
  const [profileForm, setProfileForm] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [submittingCase, setSubmittingCase] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await apiRequest('/api/candidate/dashboard');
      setData(res);
      setAuthProfile(res.profile);
      setProfileForm({
        fullName: res.profile?.full_name || '',
        nidNumber: res.profile?.nid_number || '',
        dateOfBirth: res.profile?.date_of_birth || '',
        phone: res.profile?.phone || '',
        district: res.profile?.district || 'Dhaka',
        address: res.profile?.address || '',
        headline: res.profile?.headline || '',
        targetSector: res.profile?.target_sector || '',
        highestEducation: res.profile?.highest_education || '',
        institutionName: res.profile?.institution_name || '',
        graduationYear: res.profile?.graduation_year || '',
        gpaOrCgpa: res.profile?.gpa_or_cgpa || '',
        currentEmployer: res.profile?.current_employer || '',
        yearsExperience: res.profile?.years_experience || 0,
      });
      if (res.verifications?.length > 0 && !selectedCaseId) {
        setSelectedCaseId(res.verifications[0].id);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [selectedCaseId, setAuthProfile]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 text-center text-sm text-slate-500">
        Loading Candidate Verification Portal...
      </div>
    );
  }

  const verifications = data?.verifications || [];
  const activeCase = verifications.find((v) => v.id === selectedCaseId) || verifications[0] || null;
  const badge = data?.reusableVerifiedBadge;

  const handleCopyVerifyUrl = () => {
    if (!badge?.verificationToken) return;
    const url = `${window.location.origin}/verify/${badge.verificationToken}`;
    navigator.clipboard?.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    setToast('');
    setError('');
    try {
      await apiRequest('/api/candidate/profile', {
        method: 'PUT',
        body: profileForm,
      });
      setToast('Reusable Verified Profile updated across Bangladesh BD-64 registry.');
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCreateVerification = async () => {
    setError('');
    setToast('');
    try {
      const res = await apiRequest('/api/candidate/verifications', {
        method: 'POST',
        body: {
          targetRole: data?.profile?.headline || 'Verified Job Seeker',
          organizationName: 'Reusable Candidate Profile',
        },
      });
      setSelectedCaseId(res.verification.id);
      setToast('New verification dossier initialized in PENDING state. Upload documents below.');
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSubmitForReview = async (caseId) => {
    setSubmittingCase(true);
    setError('');
    setToast('');
    try {
      await apiRequest(`/api/candidate/verifications/${caseId}/submit`, { method: 'POST' });
      setToast('AI OCR & Fraud Detection pipeline completed! Status updated.');
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmittingCase(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Free Tier & Reusable Verified Badge Banner */}
      <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-800 p-5 text-white shadow-sm sm:p-6">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider">
                Candidate Portal • 100% Free Forever (৳0)
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold">
                <MapPin className="h-3 w-3" />
                {data?.profile?.district}, {data?.profile?.division}
              </span>
            </div>
            <h1 className="mt-2 text-xl font-extrabold sm:text-2xl">
              {data?.profile?.full_name}
            </h1>
            <p className="mt-0.5 text-xs text-emerald-100 sm:text-sm">
              {data?.profile?.headline || 'Bangladeshi Job Seeker'} • NID:{' '}
              <span className="font-mono">{data?.profile?.nid_number}</span>
            </p>
          </div>

          {badge?.active ? (
            <div className="flex items-center gap-3 rounded-xl bg-white p-3 text-slate-900 shadow-lg">
              {badge.qrDataUrl && (
                <img src={badge.qrDataUrl} alt="Verified QR" className="h-16 w-16 rounded" />
              )}
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  REUSABLE VERIFIED PROFILE
                </span>
                <p className="font-mono text-xs font-bold text-slate-900">
                  {badge.verificationToken}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyVerifyUrl}
                    className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
                  >
                    {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                    {copied ? 'Copied' : 'Share Link'}
                  </button>
                  <Link
                    to={`/verify/${badge.verificationToken}`}
                    className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-emerald-800"
                  >
                    <QrCode className="h-3 w-3" />
                    Public Check
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-white/20 bg-white/10 p-3.5 text-xs backdrop-blur-sm">
              <p className="font-bold">Reusable Badge Not Sealed Yet</p>
              <p className="mt-0.5 text-emerald-100">
                Upload NID & credentials below to receive your free SHA-256 + QR Verified Badge.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Mobile-first Navigation Tabs */}
      <div className="mt-5 grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm">
        <button
          type="button"
          onClick={() => setActiveTab('verification')}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
            activeTab === 'verification'
              ? 'bg-emerald-700 text-white'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <FileText className="h-4 w-4" />
          <span>Documents & Status</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('profile')}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
            activeTab === 'profile'
              ? 'bg-emerald-700 text-white'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <User className="h-4 w-4" />
          <span>Reusable Profile</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
            activeTab === 'history'
              ? 'bg-emerald-700 text-white'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <ListChecks className="h-4 w-4" />
          <span>Requests ({verifications.length})</span>
        </button>
      </div>

      {toast && (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          {toast}
        </div>
      )}
      {error && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {/* TAB 1: Active Verification & Document Upload */}
      {activeTab === 'verification' && (
        <div className="mt-5 space-y-5">
          {!activeCase ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <p className="text-sm font-bold text-slate-900">No Verification Dossier Started Yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Start your free reusable verification profile to upload NID, education & experience letters.
              </p>
              <button
                type="button"
                onClick={handleCreateVerification}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-800"
              >
                <PlusCircle className="h-4 w-4" />
                Start Free Verification Dossier
              </button>
            </div>
          ) : (
            <>
              {/* Active Case Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={activeCase.status} />
                    <RiskBadge
                      riskLevel={activeCase.risk_level}
                      riskScore={activeCase.risk_score}
                    />
                  </div>
                  <p className="mt-1.5 text-sm font-bold text-slate-900">
                    {activeCase.organization_name} — {activeCase.target_role}
                  </p>
                  <p className="text-xs text-slate-500">
                    Case ID: <span className="font-mono">{activeCase.id.slice(0, 8)}</span> •
                    District: {activeCase.district}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPrintCase(activeCase)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Summary Report
                  </button>

                  {['PENDING', 'REJECTED'].includes(activeCase.status) && (
                    <button
                      type="button"
                      disabled={submittingCase}
                      onClick={() => handleSubmitForReview(activeCase.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {submittingCase ? 'Running AI Scan...' : 'Submit & Run Fraud Scan'}
                    </button>
                  )}

                  <Link
                    to={`/cases/${activeCase.id}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    Full Audit View
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              <StateTimeline verification={activeCase} />

              {activeCase.status !== 'VERIFIED' && (
                <DocumentUploadCard
                  verificationId={activeCase.id}
                  onUploaded={() => {
                    setToast('Document uploaded, OCR extracted, and binary metadata scanned.');
                    loadDashboard();
                  }}
                />
              )}

              <FraudFindingsPanel verification={activeCase} />

              <div className="space-y-3">
                <h3 className="text-sm font-bold text-slate-900">
                  Uploaded Documents & OCR Results ({activeCase.documents?.length || 0})
                </h3>
                {(activeCase.documents || []).map((doc) => (
                  <OcrExtractionCard key={doc.id} doc={doc} />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: Reusable Verified Profile Editor */}
      {activeTab === 'profile' && profileForm && (
        <form
          onSubmit={handleSaveProfile}
          className="mt-5 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
        >
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-extrabold text-slate-900">
              Reusable Candidate Profile (64-District BD Registry)
            </h2>
            <p className="text-xs text-slate-500">
              Keep your NID, district, academic & employment summary accurate so OCR cross-checks pass cleanly.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Full Name</label>
              <input
                type="text"
                required
                value={profileForm.fullName}
                onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                NID Number (10, 13, or 17 digits)
              </label>
              <input
                type="text"
                required
                value={profileForm.nidNumber}
                onChange={(e) => setProfileForm({ ...profileForm, nidNumber: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Date of Birth</label>
              <input
                type="date"
                required
                value={profileForm.dateOfBirth}
                onChange={(e) => setProfileForm({ ...profileForm, dateOfBirth: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Mobile Phone</label>
              <input
                type="text"
                required
                value={profileForm.phone}
                onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <DistrictSelector
              value={profileForm.district}
              onChange={(district) => setProfileForm({ ...profileForm, district })}
            />

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Professional Headline
              </label>
              <input
                type="text"
                value={profileForm.headline}
                onChange={(e) => setProfileForm({ ...profileForm, headline: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Highest Education
              </label>
              <input
                type="text"
                value={profileForm.highestEducation}
                onChange={(e) =>
                  setProfileForm({ ...profileForm, highestEducation: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Institution / University
              </label>
              <input
                type="text"
                value={profileForm.institutionName}
                onChange={(e) =>
                  setProfileForm({ ...profileForm, institutionName: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Graduation Year
              </label>
              <input
                type="number"
                value={profileForm.graduationYear}
                onChange={(e) => setProfileForm({ ...profileForm, graduationYear: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">GPA / CGPA</label>
              <input
                type="text"
                value={profileForm.gpaOrCgpa}
                onChange={(e) => setProfileForm({ ...profileForm, gpaOrCgpa: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Current / Latest Employer
              </label>
              <input
                type="text"
                value={profileForm.currentEmployer}
                onChange={(e) =>
                  setProfileForm({ ...profileForm, currentEmployer: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {savingProfile ? 'Saving Profile...' : 'Save Reusable Profile'}
          </button>
        </form>
      )}

      {/* TAB 3: All Verification Requests */}
      {activeTab === 'history' && (
        <div className="mt-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Verification Dossiers</h2>
            <button
              type="button"
              onClick={handleCreateVerification}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              New Dossier
            </button>
          </div>

          {verifications.map((v) => (
            <div
              key={v.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4"
            >
              <div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={v.status} size="sm" />
                  <RiskBadge riskLevel={v.risk_level} riskScore={v.risk_score} />
                </div>
                <p className="mt-1.5 text-sm font-bold text-slate-900">
                  {v.organization_name} — {v.target_role}
                </p>
                <p className="text-xs text-slate-500">
                  {v.district}, {v.division} • {v.documents?.length || 0} doc(s) •{' '}
                  {v.verification_token || 'Token Pending'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCaseId(v.id);
                    setActiveTab('verification');
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Open Here
                </button>
                <Link
                  to={`/cases/${v.id}`}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  Inspect
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      <PrintableReportModal verification={printCase} onClose={() => setPrintCase(null)} />
    </div>
  );
}
