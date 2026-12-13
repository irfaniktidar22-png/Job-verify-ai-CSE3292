import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Plus,
  Search,
  MapPin,
  CreditCard,
  ShieldCheck,
  AlertTriangle,
  Users,
  Printer,
  ArrowRight,
  X,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { StatusBadge, RiskBadge } from '../components/StatusBadge';
import DistrictSelector from '../components/DistrictSelector';
import MonetizationPlans from '../components/MonetizationPlans';
import PrintableReportModal from '../components/PrintableReportModal';

export default function RecruiterDashboard() {
  const { setUser } = useAuth();
  const [dashboard, setDashboard] = useState(null);
  const [districtCoverage, setDistrictCoverage] = useState(null);
  const [activeTab, setActiveTab] = useState('queue');
  const [loading, setLoading] = useState(true);

  // Filters
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [districtFilter, setDistrictFilter] = useState('ALL');
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [printReportData, setPrintReportData] = useState(null);
  const [reqForm, setReqForm] = useState({
    candidateEmail: '',
    candidateName: '',
    nidNumber: '',
    dateOfBirth: '1997-04-12',
    district: 'Dhaka',
    targetRole: 'Branch Operations Officer',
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
    } catch {
      // handled cleanly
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
        targetRole: 'Branch Operations Officer',
      });
      await loadDashboard();
    } catch (err) {
      setReqError(err.message);
    } finally {
      setSubmittingReq(false);
    }
  };

  const handleOpenQuickPrint = async (id) => {
    const res = await apiRequest(`/api/verifications/${id}`);
    setPrintReportData(res.verification);
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 text-center text-sm text-slate-500">
        Loading Organization Verification Portal...
      </div>
    );
  }

  const stats = dashboard?.stats || {};
  const recruiter = dashboard?.recruiter;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Organization Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-900 text-white">
            <Building2 className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-extrabold text-slate-900">
                {recruiter?.organization_name}
              </h1>
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                {recruiter?.plan_tier}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {recruiter?.organization_type} • Credits Used: {recruiter?.verification_credits_used} /{' '}
              {recruiter?.verification_quota}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowRequestModal(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-800"
        >
          <Plus className="h-4 w-4" />
          Request Candidate Verification
        </button>
      </div>

      {/* KPI Strip */}
      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            <Users className="h-3.5 w-3.5" />
            Total Verifications
          </span>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">{stats.total || 0}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
            <ShieldCheck className="h-3.5 w-3.5" />
            Verified Sealed
          </span>
          <p className="mt-1 text-2xl font-extrabold text-emerald-900">{stats.verified || 0}</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
          <span className="text-xs font-semibold text-amber-800">Pending / Under Review</span>
          <p className="mt-1 text-2xl font-extrabold text-amber-900">
            {(stats.pending || 0) + (stats.underReview || 0)}
          </p>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-rose-800">
            <AlertTriangle className="h-3.5 w-3.5" />
            Flagged / Rejected
          </span>
          <p className="mt-1 text-2xl font-extrabold text-rose-900">
            {(stats.flagged || 0) + (stats.rejected || 0)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            <MapPin className="h-3.5 w-3.5 text-emerald-700" />
            BD District Coverage
          </span>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">
            {stats.districtsCovered || 0} <span className="text-sm font-semibold text-slate-400">/ 64</span>
          </p>
        </div>
      </div>

      {/* Portal Tabs */}
      <div className="mt-5 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('queue')}
          className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
            activeTab === 'queue'
              ? 'bg-emerald-700 text-white'
              : 'bg-white text-slate-700 hover:bg-slate-100'
          }`}
        >
          Verification Pipeline & Filters
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('districts')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition ${
            activeTab === 'districts'
              ? 'bg-emerald-700 text-white'
              : 'bg-white text-slate-700 hover:bg-slate-100'
          }`}
        >
          <MapPin className="h-3.5 w-3.5" />
          64 Districts Coverage
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('plans')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition ${
            activeTab === 'plans'
              ? 'bg-emerald-700 text-white'
              : 'bg-white text-slate-700 hover:bg-slate-100'
          }`}
        >
          <CreditCard className="h-3.5 w-3.5" />
          Monetization, B2B Plans & API
        </button>
      </div>

      {/* TAB 1: Queue & Filters */}
      {activeTab === 'queue' && (
        <div className="mt-5 space-y-4">
          <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-12">
            <div className="relative md:col-span-4">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, token, NID, role..."
                className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800"
              >
                <option value="ALL">All Statuses</option>
                <option value="PENDING">PENDING</option>
                <option value="UNDER_REVIEW">UNDER_REVIEW</option>
                <option value="VERIFIED">VERIFIED</option>
                <option value="FLAGGED">FLAGGED</option>
                <option value="REJECTED">REJECTED</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                value={riskFilter}
                onChange={(e) => setRiskFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800"
              >
                <option value="ALL">All Risk Levels</option>
                <option value="LOW">LOW Risk</option>
                <option value="MEDIUM">MEDIUM Risk</option>
                <option value="HIGH">HIGH Risk</option>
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

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Candidate & NID</th>
                    <th className="px-4 py-3">District / Division</th>
                    <th className="px-4 py-3">Target Role & Org</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Fraud Risk</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(dashboard?.verifications || []).map((v) => (
                    <tr key={v.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3.5">
                        <p className="text-sm font-bold text-slate-900">{v.full_name}</p>
                        <p className="font-mono text-[11px] text-slate-500">
                          NID: {v.nid_masked} • {v.document_count} doc(s)
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-900">{v.district}</p>
                        <p className="text-[11px] text-slate-500">{v.division} Division</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-900">{v.target_role}</p>
                        <p className="text-[11px] text-slate-500">{v.organization_name}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={v.status} size="sm" />
                        {v.verification_token && (
                          <p className="mt-1 font-mono text-[10px] font-bold text-emerald-700">
                            {v.verification_token}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <RiskBadge riskLevel={v.risk_level} riskScore={v.risk_score} />
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenQuickPrint(v.id)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            title="Summary Report / Print"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                          <Link
                            to={`/cases/${v.id}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                          >
                            Review
                            <ArrowRight className="h-3 w-3" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {(dashboard?.verifications || []).length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        No verification cases match your active filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: All 64 Districts Breakdown */}
      {activeTab === 'districts' && (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {(districtCoverage?.divisions || []).map((div) => (
            <div key={div.division} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-base font-extrabold text-slate-900">
                  {div.division} Division ({div.districtCount} Districts)
                </h3>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                  {div.verifiedCases} Verified / {div.totalCases} Cases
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
                        ? 'border-emerald-200 bg-emerald-50/50 hover:bg-emerald-100'
                        : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                    }`}
                  >
                    <p className="text-xs font-bold text-slate-900">{d.name}</p>
                    <p className="text-[10px] text-slate-500">
                      {d.stats.total > 0
                        ? `${d.stats.total} case(s) • ${d.stats.verified} verified`
                        : d.hub.split(',')[0]}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: Monetization & API Preview */}
      {activeTab === 'plans' && (
        <div className="mt-5">
          <MonetizationPlans
            plans={dashboard?.plans || []}
            currentUser={recruiter}
            onPlanUpdated={(updatedUser) => {
              setUser(updatedUser);
              loadDashboard();
            }}
          />
        </div>
      )}

      {/* Request Verification Modal */}
      {showRequestModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-extrabold text-slate-900">
                Request Candidate Verification
              </h2>
              <button
                type="button"
                onClick={() => setShowRequestModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Enter an existing candidate&apos;s email/NID to reuse their profile, or invite a new
              candidate across any of Bangladesh&apos;s 64 districts.
            </p>

            {reqError && (
              <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
                {reqError}
              </div>
            )}

            <form onSubmit={handleRequestSubmit} className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Candidate Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={reqForm.candidateEmail}
                    onChange={(e) => setReqForm({ ...reqForm, candidateEmail: e.target.value })}
                    placeholder="candidate@example.com"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Candidate Full Name
                  </label>
                  <input
                    type="text"
                    value={reqForm.candidateName}
                    onChange={(e) => setReqForm({ ...reqForm, candidateName: e.target.value })}
                    placeholder="Required if inviting new"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    NID Number
                  </label>
                  <input
                    type="text"
                    value={reqForm.nidNumber}
                    onChange={(e) => setReqForm({ ...reqForm, nidNumber: e.target.value })}
                    placeholder="10, 13, or 17 digits"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Target Job Role *
                  </label>
                  <input
                    type="text"
                    required
                    value={reqForm.targetRole}
                    onChange={(e) => setReqForm({ ...reqForm, targetRole: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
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
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingReq}
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {submittingReq ? 'Creating...' : 'Create Verification Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PrintableReportModal
        verification={printReportData}
        onClose={() => setPrintReportData(null)}
      />
    </div>
  );
}
