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
  FileDown,
  PlusCircle,
  Send,
  MapPin,
  ArrowRight,
  Lock,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  apiRequest,
  createVerificationStream,
  downloadAuthenticatedFile,
} from '../api/client';
import {
  fetchVerificationRequests,
  saveVerificationRequest,
  removeVerificationRequest,
} from '../api/verificationCrud';
import { useAuth } from '../context/AuthContext';
import { StatusBadge, RiskBadge } from '../components/StatusBadge';
import StateTimeline from '../components/StateTimeline';
import DistrictSelector from '../components/DistrictSelector';
import FraudFindingsPanel from '../components/FraudFindingsPanel';
import OcrExtractionCard from '../components/OcrExtractionCard';
import DocumentUploadCard from '../components/DocumentUploadCard';
import PrintableReportModal from '../components/PrintableReportModal';
import VerificationRequestForm from '../components/VerificationRequestForm';

export default function CandidateDashboard() {
  const { setProfile: setAuthProfile } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('documents');
  const [selectedCaseId, setSelectedCaseId] = useState(null);
  const [copied, setCopied] = useState(false);
  const [printCase, setPrintCase] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [liveConnected, setLiveConnected] = useState(false);

  const [profileForm, setProfileForm] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [verifyingCase, setVerifyingCase] = useState(false);
  const [deletingDocId, setDeletingDocId] = useState('');
  const [consentBusyId, setConsentBusyId] = useState('');
  const [requestForm, setRequestForm] = useState({
    organizationName: '',
    targetRole: '',
    district: 'Dhaka',
  });
  const [editingCase, setEditingCase] = useState(null);
  const [savingRequest, setSavingRequest] = useState(false);
  const [deletingCaseId, setDeletingCaseId] = useState('');

  const loadDashboard = useCallback(async () => {
    try {
      const [res, verRes] = await Promise.all([
        apiRequest('/api/candidate/dashboard'),
        fetchVerificationRequests(),
      ]);
      const list = verRes?.verifications || res.verifications || [];
      setData({ ...res, verifications: list });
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
      setRequestForm((prev) =>
        prev.organizationName || prev.targetRole
          ? prev
          : { ...prev, district: res.profile?.district || 'Dhaka' }
      );
      if (list.length > 0) {
        setSelectedCaseId((prev) =>
          prev && list.some((v) => v.id === prev) ? prev : list[0].id
        );
      } else {
        setSelectedCaseId(null);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [setAuthProfile]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const verifications = data?.verifications || [];
  const activeCase = verifications.find((v) => v.id === selectedCaseId) || verifications[0] || null;
  const consents = data?.consents || [];

  // Subscribe to SSE live status updates using short-lived scoped stream tokens
  useEffect(() => {
    if (!activeCase?.id) return undefined;
    let teardown = () => {};
    let cancelled = false;

    createVerificationStream(activeCase.id, {
      onConnectionChange: (connected) => {
        if (!cancelled) setLiveConnected(connected);
      },
      onEvent: (parsed) => {
        if (
          ['STATUS_UPDATED', 'CONSENT_UPDATED', 'PIPELINE_COMPLETED', 'DOCUMENT_ADDED'].includes(
            parsed.eventType
          )
        ) {
          loadDashboard();
        }
      },
    }).then((fn) => {
      if (cancelled) fn();
      else teardown = fn;
    });

    return () => {
      cancelled = true;
      teardown();
    };
  }, [activeCase?.id, loadDashboard]);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 text-center text-sm text-gray-500">
        Loading Candidate Dashboard...
      </div>
    );
  }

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
    setMessage('');
    setError('');
    try {
      await apiRequest('/api/candidate/profile', {
        method: 'PUT',
        body: profileForm,
      });
      setMessage('Profile updated and advisory risk screening refreshed.');
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCreateVerification = async () => {
    setError('');
    setMessage('');
    try {
      const res = await apiRequest('/api/candidate/verifications', {
        method: 'POST',
        body: {
          targetRole: data?.profile?.headline || 'Job Seeker',
          organizationName: 'My Verification Profile',
        },
      });
      setSelectedCaseId(res.verification.id);
      setActiveTab('documents');
      setMessage('New verification request created. Add your documents below.');
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSaveVerificationRequest = async (e) => {
    e.preventDefault();
    setSavingRequest(true);
    setError('');
    setMessage('');
    try {
      const res = await saveVerificationRequest(requestForm, editingCase?.id || null);
      setSelectedCaseId(res.verification.id);
      setEditingCase(null);
      setRequestForm({
        organizationName: '',
        targetRole: '',
        district: data?.profile?.district || 'Dhaka',
      });
      setMessage(
        editingCase
          ? 'Verification request updated (PUT).'
          : 'Verification request created in database (POST).'
      );
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingRequest(false);
    }
  };

  const handleEditVerificationRequest = (v) => {
    setEditingCase(v);
    setRequestForm({
      organizationName: v.organization_name || '',
      targetRole: v.target_role || '',
      district: v.district || data?.profile?.district || 'Dhaka',
    });
    setError('');
    setMessage(`Editing "${v.organization_name} — ${v.target_role}". Submit below to save changes.`);
  };

  const handleDeleteVerificationRequest = async (v) => {
    setDeletingCaseId(v.id);
    setError('');
    setMessage('');
    try {
      const deleted = await removeVerificationRequest(v);
      if (!deleted) return;
      if (editingCase?.id === v.id) {
        setEditingCase(null);
        setRequestForm({
          organizationName: '',
          targetRole: '',
          district: data?.profile?.district || 'Dhaka',
        });
      }
      setMessage('Verification request deleted from database (DELETE).');
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingCaseId('');
    }
  };

  const handleVerifyDocument = async (caseId) => {
    setVerifyingCase(true);
    setError('');
    setMessage('');
    try {
      const res = await apiRequest(`/api/candidate/verifications/${caseId}/submit`, {
        method: 'POST',
      });
      setMessage(`AI screening finished (Status: ${res.verification.status}). Awaiting source evidence & Admin review.`);
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    } finally {
      setVerifyingCase(false);
    }
  };

  const handleDeleteDocument = async (caseId, docId) => {
    if (!window.confirm('Are you sure you want to remove this document?')) return;
    setDeletingDocId(docId);
    setError('');
    setMessage('');
    try {
      await apiRequest(`/api/candidate/verifications/${caseId}/documents/${docId}`, {
        method: 'DELETE',
      });
      setMessage('Document removed and Risk Score recalculated.');
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingDocId('');
    }
  };

  const handleConsentAction = async (consentId, action) => {
    setConsentBusyId(consentId);
    setError('');
    setMessage('');
    try {
      await apiRequest(`/api/consents/${consentId}/${action}`, { method: 'POST' });
      setMessage(`Consent ${action === 'grant' ? 'granted' : 'revoked'} successfully.`);
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    } finally {
      setConsentBusyId('');
    }
  };

  const handleDownloadPdf = async (caseObj) => {
    try {
      await downloadAuthenticatedFile(
        `/api/verifications/${caseObj.id}/report.pdf`,
        `job-verify-report-${caseObj.verification_token || caseObj.id.slice(0, 8)}.pdf`
      );
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700">
                Candidate Dashboard
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-2.5 py-0.5 text-xs text-gray-700">
                <MapPin className="h-3 w-3 text-gray-500" />
                {data?.profile?.district}, {data?.profile?.division}
              </span>
              {liveConnected && (
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                  ● Live Status Connected
                </span>
              )}
            </div>
            <h1 className="mt-2 text-xl font-bold text-gray-900">{data?.profile?.full_name}</h1>
            <p className="mt-0.5 text-xs text-gray-600">
              {data?.profile?.headline || 'Candidate'} • NID (Encrypted at Rest):{' '}
              <span className="font-mono font-medium">{data?.profile?.nid_number}</span>
            </p>
          </div>

          {badge?.active ? (
            <div className="flex items-center gap-3 rounded-xl border border-green-200 bg-green-50 p-3">
              {badge.qrDataUrl && (
                <img
                  src={badge.qrDataUrl}
                  alt="Scan QR to Verify"
                  className="h-16 w-16 rounded-md bg-white p-1"
                />
              )}
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-green-800">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Verified Badge
                </span>
                <p className="font-mono text-xs font-bold text-gray-900">
                  {badge.verificationToken}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyVerifyUrl}
                    className="inline-flex items-center gap-1 rounded border border-gray-300 bg-white px-2 py-0.5 text-[11px] font-medium text-gray-700 hover:bg-gray-50"
                  >
                    {copied ? (
                      <Check className="h-3 w-3 text-green-600" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copied ? 'Copied' : 'Copy Link'}
                  </button>
                  <Link
                    to={`/verify/${badge.verificationToken}`}
                    className="inline-flex items-center gap-1 rounded bg-blue-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-blue-700"
                  >
                    <QrCode className="h-3 w-3" />
                    Verify QR
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs text-gray-600">
              <p className="font-semibold text-gray-800">Not Verified Yet</p>
              <p className="mt-0.5">
                Upload documents for OCR screening, then complete source evidence verification.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-gray-200 bg-white p-1.5 shadow-sm sm:grid-cols-4">
        <button
          type="button"
          onClick={() => setActiveTab('documents')}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition ${
            activeTab === 'documents'
              ? 'bg-blue-600 text-white'
              : 'text-gray-600 hover:bg-gray-50'
          }`}
        >
          <FileText className="h-4 w-4" />
          <span>My Documents</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('consents')}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition ${
            activeTab === 'consents'
              ? 'bg-blue-600 text-white'
              : 'text-gray-600 hover:bg-gray-50'
          }`}
        >
          <Lock className="h-4 w-4" />
          <span>Consent ({consents.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('profile')}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition ${
            activeTab === 'profile'
              ? 'bg-blue-600 text-white'
              : 'text-gray-600 hover:bg-gray-50'
          }`}
        >
          <User className="h-4 w-4" />
          <span>My Profile</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition ${
            activeTab === 'history'
              ? 'bg-blue-600 text-white'
              : 'text-gray-600 hover:bg-gray-50'
          }`}
        >
          <ListChecks className="h-4 w-4" />
          <span>Requests ({verifications.length})</span>
        </button>
      </div>

      {message && (
        <div className="mt-4 rounded-lg border border-green-200 bg-green-50 px-4 py-2.5 text-xs font-medium text-green-800">
          {message}
        </div>
      )}
      {error && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {/* TAB 1: My Documents */}
      {activeTab === 'documents' && (
        <div className="mt-5 space-y-5">
          {!activeCase ? (
            <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center">
              <p className="text-sm font-semibold text-gray-900">No Verification Request Yet</p>
              <p className="mt-1 text-xs text-gray-500">
                Start a request to upload your NID, educational certificates, and experience letters.
              </p>
              <button
                type="button"
                onClick={handleCreateVerification}
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                <PlusCircle className="h-4 w-4" />
                Start Verification Request
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={activeCase.status} />
                    <RiskBadge
                      riskLevel={activeCase.risk_level}
                      riskScore={activeCase.risk_score}
                    />
                    {activeCase.isTestData && (
                      <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                        Synthetic Demo Data
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-gray-900">
                    {activeCase.organization_name} — {activeCase.target_role}
                  </p>
                  <p className="text-xs text-gray-500">
                    Request ID: <span className="font-mono">{activeCase.id.slice(0, 8)}</span> •
                    District: {activeCase.district} • Verified Source Evidence:{' '}
                    {activeCase.evidenceSummary?.verifiedEvidenceCount || 0}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf(activeCase)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    PDF Report
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintCase(activeCase)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print / JSON
                  </button>

                  {['PENDING', 'REJECTED', 'FLAGGED'].includes(activeCase.status) && (
                    <button
                      type="button"
                      disabled={verifyingCase}
                      onClick={() => handleVerifyDocument(activeCase.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {verifyingCase ? 'Screening...' : 'Run Screening & Submit'}
                    </button>
                  )}

                  <Link
                    to={`/cases/${activeCase.id}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-800"
                  >
                    View Details
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-900">
                <strong>Transparency Notice:</strong> AI OCR extraction and fraud scoring are
                advisory screening tools only. Final <code>VERIFIED</code> status requires manual
                review and verified source evidence.
              </div>

              <StateTimeline verification={activeCase} />

              {activeCase.status !== 'VERIFIED' && (
                <DocumentUploadCard
                  verificationId={activeCase.id}
                  onUploaded={(updated) => {
                    setMessage(
                      `Document added. Advisory Risk Score: ${updated?.risk_score ?? 0}/100 (${updated?.status || 'Updated'}).`
                    );
                    loadDashboard();
                  }}
                />
              )}

              <FraudFindingsPanel verification={activeCase} />

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-gray-900">
                  My Documents ({activeCase.documents?.length || 0})
                </h3>
                {(activeCase.documents || []).map((doc) => (
                  <OcrExtractionCard
                    key={doc.id}
                    doc={doc}
                    deleting={deletingDocId === doc.id}
                    onDelete={
                      activeCase.status !== 'VERIFIED'
                        ? (docId) => handleDeleteDocument(activeCase.id, docId)
                        : undefined
                    }
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: Consent Management */}
      {activeTab === 'consents' && (
        <div className="mt-5 space-y-3 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="border-b border-gray-100 pb-3">
            <h2 className="text-base font-semibold text-gray-900">Recruiter Access Consent</h2>
            <p className="text-xs text-gray-500">
              Recruiters can only view your uploaded documents and verification case when consent is
              explicitly granted. You can revoke access at any time.
            </p>
          </div>

          {consents.length === 0 ? (
            <p className="py-6 text-center text-xs text-gray-500">
              No recruiter consent requests yet.
            </p>
          ) : (
            <div className="space-y-3">
              {consents.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 bg-gray-50 p-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-gray-900">
                        {c.organization_name || c.recruiter_name}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          c.status === 'GRANTED'
                            ? 'bg-green-100 text-green-800'
                            : c.status === 'REVOKED'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-gray-600">
                      Role: {c.target_role} • Purpose: {c.purpose}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {c.status !== 'GRANTED' && (
                      <button
                        type="button"
                        disabled={consentBusyId === c.id}
                        onClick={() => handleConsentAction(c.id, 'grant')}
                        className="rounded-lg bg-green-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-700 disabled:opacity-60"
                      >
                        Grant Access
                      </button>
                    )}
                    {c.status === 'GRANTED' && (
                      <button
                        type="button"
                        disabled={consentBusyId === c.id}
                        onClick={() => handleConsentAction(c.id, 'revoke')}
                        className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
                      >
                        Revoke Access
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: My Profile */}
      {activeTab === 'profile' && profileForm && (
        <form
          onSubmit={handleSaveProfile}
          className="mt-5 space-y-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
        >
          <div className="border-b border-gray-100 pb-3">
            <h2 className="text-base font-semibold text-gray-900">My Profile</h2>
            <p className="text-xs text-gray-500">
              Keep your name, NID, date of birth, and education accurate so document checks match cleanly.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-700">Full Name</label>
              <input
                type="text"
                required
                value={profileForm.fullName}
                onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-700">
                NID Number (10, 13, or 17 digits)
              </label>
              <input
                type="text"
                required
                value={profileForm.nidNumber}
                onChange={(e) => setProfileForm({ ...profileForm, nidNumber: e.target.value })}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-700">Date of Birth</label>
              <input
                type="date"
                required
                value={profileForm.dateOfBirth}
                onChange={(e) => setProfileForm({ ...profileForm, dateOfBirth: e.target.value })}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-700">Phone Number</label>
              <input
                type="text"
                required
                value={profileForm.phone}
                onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
            </div>

            <DistrictSelector
              value={profileForm.district}
              onChange={(district) => setProfileForm({ ...profileForm, district })}
            />

            <div>
              <label className="mb-1 block text-xs font-medium text-gray-700">Job Title</label>
              <input
                type="text"
                value={profileForm.headline}
                onChange={(e) => setProfileForm({ ...profileForm, headline: e.target.value })}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-700">
                Highest Education
              </label>
              <input
                type="text"
                value={profileForm.highestEducation}
                onChange={(e) =>
                  setProfileForm({ ...profileForm, highestEducation: e.target.value })
                }
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-700">
                University / College
              </label>
              <input
                type="text"
                value={profileForm.institutionName}
                onChange={(e) =>
                  setProfileForm({ ...profileForm, institutionName: e.target.value })
                }
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-700">Passing Year</label>
              <input
                type="number"
                value={profileForm.graduationYear}
                onChange={(e) => setProfileForm({ ...profileForm, graduationYear: e.target.value })}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-700">GPA / CGPA</label>
              <input
                type="text"
                value={profileForm.gpaOrCgpa}
                onChange={(e) => setProfileForm({ ...profileForm, gpaOrCgpa: e.target.value })}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-gray-700">
                Current / Previous Company
              </label>
              <input
                type="text"
                value={profileForm.currentEmployer}
                onChange={(e) =>
                  setProfileForm({ ...profileForm, currentEmployer: e.target.value })
                }
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {savingProfile ? 'Saving...' : 'Save Profile'}
          </button>
        </form>
      )}

      {/* TAB 4: Requests (Full CRUD) */}
      {activeTab === 'history' && (
        <div className="mt-5 space-y-4">
          <VerificationRequestForm
            form={requestForm}
            onChange={setRequestForm}
            onSubmit={handleSaveVerificationRequest}
            editingCase={editingCase}
            onCancelEdit={() => {
              setEditingCase(null);
              setRequestForm({
                organizationName: '',
                targetRole: '',
                district: data?.profile?.district || 'Dhaka',
              });
            }}
            submitting={savingRequest}
          />

          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-900">
              All Verification Requests ({verifications.length})
            </h2>
          </div>

          {verifications.length === 0 ? (
            <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-xs text-gray-500">
              No verification requests yet. Use the form above to create one.
            </div>
          ) : (
            verifications.map((v) => (
              <div
                key={v.id}
                className="request-row rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={v.status} size="sm" />
                    <RiskBadge riskLevel={v.risk_level} riskScore={v.risk_score} />
                    <span className="rounded bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-600">
                      {v.request_source === 'RECRUITER_REQUEST' ? 'Recruiter Request' : 'Self Request'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-gray-900">
                    {v.organization_name} — {v.target_role}
                  </p>
                  <p className="text-xs text-gray-500">
                    {v.district}, {v.division} • {v.documents?.length || 0} document(s) •{' '}
                    {v.verification_token || 'Token not issued yet'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCaseId(v.id);
                      setActiveTab('documents');
                    }}
                    className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                  >
                    Open
                  </button>
                  {v.status !== 'VERIFIED' && (
                    <button
                      type="button"
                      onClick={() => handleEditVerificationRequest(v)}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                    >
                      <Pencil className="h-3 w-3" />
                      Edit
                    </button>
                  )}
                  {v.request_source === 'CANDIDATE_SELF' && v.status !== 'VERIFIED' && (
                    <button
                      type="button"
                      disabled={deletingCaseId === v.id}
                      onClick={() => handleDeleteVerificationRequest(v)}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      {deletingCaseId === v.id ? 'Deleting...' : 'Delete'}
                    </button>
                  )}
                  <Link
                    to={`/cases/${v.id}`}
                    className="rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-800"
                  >
                    View Details
                  </Link>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      <PrintableReportModal verification={printCase} onClose={() => setPrintCase(null)} />
    </div>
  );
}
