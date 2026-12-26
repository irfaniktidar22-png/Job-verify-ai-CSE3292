import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Plus,
  Search,
  MapPin,
  CreditCard,
  FileDown,
  ArrowRight,
  Lock,
  X,
} from 'lucide-react';
import { apiRequest, downloadAuthenticatedFile } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { StatusBadge, RiskBadge } from '../components/StatusBadge';
import DistrictSelector from '../components/DistrictSelector';
import AccountPlans from '../components/AccountPlans';

export default function RecruiterDashboard() {
  const { setUser } = useAuth();
  const [dashboard, setDashboard] = useState(null);
  const [districtCoverage, setDistrictCoverage] = useState(null);
  const [activeTab, setActiveTab] = useState('queue');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [districtFilter, setDistrictFilter] = useState('ALL');
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [showRequestModal, setShowRequestModal] = useState(false);
  const [reqForm, setReqForm] = useState({
    candidateEmail: '',
    candidateName: '',
    nidNumber: '',
    dateOfBirth: '1997-04-12',
    district: 'Dhaka',
    targetRole: 'Software Engineer',
  });
  const [reqError, setReqError] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (districtFilter !== 'ALL') params.set('district', districtFilter);
      if (riskFilter !== 'ALL') params.set('riskLevel', riskFilter);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());

      const [recRes, distRes] = await Promise.all([
        apiRequest(`/api/recruiter/dashboard?${params.toString()}`),
        apiRequest('/api/districts'),
      ]);
      setDashboard(recRes);
      setDistrictCoverage(distRes);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, districtFilter, riskFilter, searchQuery]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleRequestSubmit = async (e) => {
    e.preventDefault();
    setSubmittingReq(true);
    setReqError('');
    setMessage('');
    try {
      await apiRequest('/api/recruiter/requests', {
        method: 'POST',
        body: reqForm,
      });
      setShowRequestModal(false);
      setReqForm({
        candidateEmail: '',
        candidateName: '',
        nidNumber: '',
        dateOfBirth: '1997-04-12',
        district: 'Dhaka',
        targetRole: 'Software Engineer',
      });
      setMessage('Verification request sent. Candidate must grant consent before documents are visible.');
      await loadDashboard();
    } catch (err) {
      setReqError(err.message);
    } finally {
      setSubmittingReq(false);
    }
  };

  const handleDownloadPdf = async (v) => {
    try {
      await downloadAuthenticatedFile(
        `/api/verifications/${v.id}/report.pdf`,
        `job-verify-report-${v.verification_token || v.id.slice(0, 8)}.pdf`
      );
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 text-center text-sm text-gray-500">
        Loading Recruiter Dashboard...
      </div>
    );
  }

  const stats = dashboard?.stats || {};
  const recruiter = dashboard?.recruiter;

  const statusChips = [
    ['ALL', `All (${stats.total || 0})`],
    ['PENDING', `Pending (${stats.pending || 0})`],
    ['UNDER_REVIEW', `Under Review (${stats.underReview || 0})`],
    ['VERIFIED', `Verified (${stats.verified || 0})`],
    ['FLAGGED', `Flagged (${stats.flagged || 0})`],
    ['REJECTED', `Rejected (${stats.rejected || 0})`],
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold text-gray-900">
                {recruiter?.organization_name || 'Recruiter Dashboard'}
              </h1>
              <span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
                Consent-Scoped Queue
              </span>
            </div>
            <p className="text-xs text-gray-500">
              {recruiter?.organization_type} • Checks Used: {recruiter?.verification_credits_used} /{' '}
              {recruiter?.verification_quota}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowRequestModal(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          Request Verification
        </button>
      </div>

      {message && (
        <div className="mt-4 rounded-lg border border-green-200 bg-green-50 px-4 py-2.5 text-xs font-medium text-green-800">
          {message}
        </div>
      )}
      {error && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <span className="text-xs text-gray-500">Organization Requests</span>
          <p className="mt-1 text-2xl font-bold text-gray-900">{stats.total || 0}</p>
        </div>
        <div className="rounded-xl border border-green-200 bg-green-50 p-4">
          <span className="text-xs font-medium text-green-800">Verified</span>
          <p className="mt-1 text-2xl font-bold text-green-900">{stats.verified || 0}</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <span className="text-xs font-medium text-amber-800">Pending / Review</span>
          <p className="mt-1 text-2xl font-bold text-amber-900">
            {(stats.pending || 0) + (stats.underReview || 0)}
          </p>
        </div>
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
          <span className="text-xs font-medium text-blue-800">Consented / Awaiting</span>
          <p className="mt-1 text-2xl font-bold text-blue-900">
            {stats.consented || 0}{' '}
            <span className="text-xs font-normal">/ {stats.awaitingConsent || 0}</span>
          </p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <span className="text-xs text-gray-500">Districts Covered</span>
          <p className="mt-1 text-2xl font-bold text-gray-900">
            {stats.districtsCovered || 0}{' '}
            <span className="text-sm font-normal text-gray-400">/ 64</span>
          </p>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('queue')}
          className={`rounded-lg px-4 py-2 text-xs font-medium transition ${
            activeTab === 'queue'
              ? 'bg-blue-600 text-white'
              : 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
          }`}
        >
          Verification Requests
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('districts')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium transition ${
            activeTab === 'districts'
              ? 'bg-blue-600 text-white'
              : 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
          }`}
        >
          <MapPin className="h-3.5 w-3.5" />
          Districts (64)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('plans')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium transition ${
            activeTab === 'plans'
              ? 'bg-blue-600 text-white'
              : 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
          }`}
        >
          <CreditCard className="h-3.5 w-3.5" />
          Service Plans
        </button>
      </div>

      {activeTab === 'queue' && (
        <div className="mt-5 space-y-4">
          <div className="flex flex-wrap gap-2">
            {statusChips.map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  statusFilter === key
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm md:grid-cols-12">
            <div className="relative md:col-span-5">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search candidate name, token, or role..."
                className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-xs focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <select
                value={riskFilter}
                onChange={(e) => setRiskFilter(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-xs text-gray-800"
              >
                <option value="ALL">All Risk Levels</option>
                <option value="LOW">Low Risk</option>
                <option value="MEDIUM">Medium Risk</option>
                <option value="HIGH">High Risk</option>
              </select>
            </div>

            <DistrictSelector
              value={districtFilter}
              onChange={setDistrictFilter}
              includeAllOption
              label=""
              className="md:col-span-4"
            />
          </div>

          <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 text-left text-xs">
                <thead className="bg-gray-50 font-semibold text-gray-600">
                  <tr>
                    <th className="px-4 py-3">Candidate</th>
                    <th className="px-4 py-3">Role &amp; District</th>
                    <th className="px-4 py-3">Status &amp; Consent</th>
                    <th className="px-4 py-3">AI Screening (Advisory)</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {(dashboard?.verifications || []).map((v) => (
                    <tr key={v.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-sm font-semibold text-gray-900">{v.full_name}</p>
                          {v.isTestData && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                              Demo
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-[11px] text-gray-500">
                          NID: {v.nid_masked} • {v.document_count} file(s)
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-gray-900">{v.target_role}</p>
                        <p className="text-[11px] text-gray-500">
                          {v.district}, {v.division} • {v.organization_name}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge status={v.status} size="sm" />
                          {!v.hasConsent && (
                            <span className="inline-flex items-center gap-1 rounded bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-700">
                              <Lock className="h-3 w-3" />
                              Consent: {v.consent_status || 'PENDING'}
                            </span>
                          )}
                        </div>
                        {v.verification_token && (
                          <p className="mt-1 font-mono text-[11px] font-medium text-blue-700">
                            {v.verification_token}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <RiskBadge riskLevel={v.risk_level} riskScore={v.risk_score} />
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        {v.hasConsent ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleDownloadPdf(v)}
                              className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                            >
                              <FileDown className="h-3.5 w-3.5" />
                              PDF
                            </button>
                            <Link
                              to={`/cases/${v.id}`}
                              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                            >
                              Review
                              <ArrowRight className="h-3 w-3" />
                            </Link>
                          </div>
                        ) : (
                          <span className="text-[11px] text-gray-500">
                            Awaiting candidate consent
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {(dashboard?.verifications || []).length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-gray-500">
                        No verification requests for your organization match these filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'districts' && (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {(districtCoverage?.divisions || []).map((div) => (
            <div key={div.division} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <h3 className="text-base font-semibold text-gray-900">
                  {div.division} Division ({div.districtCount} Districts)
                </h3>
                <span className="rounded-md bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700">
                  {div.verifiedCases} Verified / {div.totalCases} Total
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {div.districts.map((d) => (
                  <button
                    key={d.name}
                    type="button"
                    onClick={() => {
                      setDistrictFilter(d.name);
                      setActiveTab('queue');
                    }}
                    className={`rounded-lg border p-2 text-left transition ${
                      d.stats.total > 0
                        ? 'border-blue-200 bg-blue-50 hover:bg-blue-100'
                        : 'border-gray-200 bg-gray-50 hover:bg-gray-100'
                    }`}
                  >
                    <p className="text-xs font-semibold text-gray-900">{d.name}</p>
                    <p className="text-[11px] text-gray-500">
                      {d.stats.total > 0
                        ? `${d.stats.total} case(s) • ${d.stats.verified} verified`
                        : '0 cases'}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'plans' && (
        <div className="mt-5">
          <AccountPlans
            plans={dashboard?.plans || []}
            currentUser={recruiter}
            onPlanUpdated={(updatedUser) => {
              setUser(updatedUser);
              loadDashboard();
            }}
          />
        </div>
      )}

      {showRequestModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-gray-200 bg-white p-6 shadow-lg">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h2 className="text-base font-bold text-gray-900">Request Candidate Verification</h2>
              <button
                type="button"
                onClick={() => setShowRequestModal(false)}
                className="rounded-md p-1 text-gray-400 hover:bg-gray-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-xs text-gray-500">
              Enter an existing candidate&apos;s email or NID (or invite a new candidate). Candidate
              consent is required before documents become accessible.
            </p>

            {reqError && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                {reqError}
              </div>
            )}

            <form onSubmit={handleRequestSubmit} className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-700">
                    Candidate Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={reqForm.candidateEmail}
                    onChange={(e) => setReqForm({ ...reqForm, candidateEmail: e.target.value })}
                    placeholder="candidate@example.com"
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-700">Full Name</label>
                  <input
                    type="text"
                    value={reqForm.candidateName}
                    onChange={(e) => setReqForm({ ...reqForm, candidateName: e.target.value })}
                    placeholder="Required for new candidate"
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-700">NID Number</label>
                  <input
                    type="text"
                    value={reqForm.nidNumber}
                    onChange={(e) => setReqForm({ ...reqForm, nidNumber: e.target.value })}
                    placeholder="10, 13, or 17 digits"
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-700">
                    Job Role *
                  </label>
                  <input
                    type="text"
                    required
                    value={reqForm.targetRole}
                    onChange={(e) => setReqForm({ ...reqForm, targetRole: e.target.value })}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <DistrictSelector
                value={reqForm.district}
                onChange={(district) => setReqForm({ ...reqForm, district })}
              />

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowRequestModal(false)}
                  className="rounded-lg border border-gray-300 px-4 py-2 text-xs font-medium text-gray-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingReq}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {submittingReq ? 'Creating...' : 'Send Consent & Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
