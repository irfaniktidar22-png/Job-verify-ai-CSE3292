import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  Users,
  Search,
  MapPin,
  FileDown,
  ArrowRight,
  History,
  Server,
  AlertTriangle,
  CheckCircle2,
  Ban,
} from 'lucide-react';
import { apiRequest, downloadAuthenticatedFile } from '../api/client';
import { StatusBadge, RiskBadge } from '../components/StatusBadge';
import DistrictSelector from '../components/DistrictSelector';

export default function AdminDashboard() {
  const [overview, setOverview] = useState(null);
  const [verifications, setVerifications] = useState([]);
  const [users, setUsers] = useState([]);
  const [auditData, setAuditData] = useState({ logs: [], auditIntegrity: null });
  const [districtCoverage, setDistrictCoverage] = useState(null);
  const [activeTab, setActiveTab] = useState('queue');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [districtFilter, setDistrictFilter] = useState('ALL');
  const [testFilter, setTestFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [auditRoleFilter, setAuditRoleFilter] = useState('ALL');

  const loadAdminData = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (riskFilter !== 'ALL') params.set('riskLevel', riskFilter);
      if (districtFilter !== 'ALL') params.set('district', districtFilter);
      if (testFilter !== 'ALL') params.set('testFilter', testFilter);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());

      const auditParams = new URLSearchParams();
      if (auditRoleFilter !== 'ALL') auditParams.set('actorRole', auditRoleFilter);

      const [ovRes, verRes, usrRes, audRes, distRes] = await Promise.all([
        apiRequest('/api/admin/overview'),
        apiRequest(`/api/admin/verifications?${params.toString()}`),
        apiRequest('/api/admin/users'),
        apiRequest(`/api/admin/audit-logs?${auditParams.toString()}`),
        apiRequest('/api/districts'),
      ]);

      setOverview(ovRes);
      setVerifications(verRes.verifications || []);
      setUsers(usrRes.users || []);
      setAuditData(audRes);
      setDistrictCoverage(distRes);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, riskFilter, districtFilter, testFilter, searchQuery, auditRoleFilter]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const handleToggleUserStatus = async (userRow) => {
    const nextStatus = userRow.account_status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
    setError('');
    setMessage('');
    try {
      await apiRequest(`/api/admin/users/${userRow.id}/status`, {
        method: 'PATCH',
        body: { accountStatus: nextStatus },
      });
      setMessage(`Updated ${userRow.email} status to ${nextStatus}.`);
      await loadAdminData();
    } catch (err) {
      setError(err.message);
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
        Loading Admin Dashboard...
      </div>
    );
  }

  const verSummary = overview?.verificationsSummary || {};
  const userSummary = overview?.usersSummary || {};
  const auditChainOk = overview?.auditIntegrity?.valid !== false;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-purple-700 text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold text-gray-900">Admin Governance Dashboard</h1>
              <span className="rounded-md bg-purple-50 px-2 py-0.5 text-xs font-medium text-purple-700">
                Manual Evidence &amp; Compliance Control
              </span>
            </div>
            <p className="text-xs text-gray-500">
              AI screening is advisory only • Authoritative source evidence required before final{' '}
              <code>VERIFIED</code> approval
            </p>
          </div>
        </div>

        <div
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
            auditChainOk
              ? 'border-green-200 bg-green-50 text-green-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {auditChainOk ? (
            <CheckCircle2 className="h-4 w-4 text-green-600" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-red-600" />
          )}
          Audit Chain: {auditChainOk ? 'Intact' : 'Tamper Alert'} ({overview?.auditIntegrity?.totalChecked || 0} entries)
        </div>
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

      {/* KPI Row */}
      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <span className="text-xs text-gray-500">Total Cases (Live / Demo)</span>
          <p className="mt-1 text-2xl font-bold text-gray-900">
            {verSummary.total || 0}{' '}
            <span className="text-xs font-normal text-gray-500">
              ({verSummary.liveCases || 0} / {verSummary.testDataCases || 0})
            </span>
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <span className="text-xs font-medium text-amber-800">Pending / Under Review</span>
          <p className="mt-1 text-2xl font-bold text-amber-900">
            {(verSummary.pending || 0) + (verSummary.underReview || 0)}
          </p>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50 p-4">
          <span className="text-xs font-medium text-red-800">Flagged / Rejected</span>
          <p className="mt-1 text-2xl font-bold text-red-900">
            {(verSummary.flagged || 0) + (verSummary.rejected || 0)}
          </p>
        </div>
        <div className="rounded-xl border border-green-200 bg-green-50 p-4">
          <span className="text-xs font-medium text-green-800">Verified (With Evidence)</span>
          <p className="mt-1 text-2xl font-bold text-green-900">{verSummary.verified || 0}</p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <span className="text-xs text-gray-500">Users / Pending Evidence</span>
          <p className="mt-1 text-2xl font-bold text-gray-900">
            {userSummary.total || 0}{' '}
            <span className="text-xs font-normal text-amber-700">
              ({overview?.pendingEvidenceCount || 0} evidence pending)
            </span>
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="mt-5 flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        {[
          ['queue', 'Verification & Evidence Queue', null],
          ['users', `Users & Orgs (${users.length})`, Users],
          ['audits', `Audit Logs (${auditData.logs?.length || 0})`, History],
          ['integrations', 'Source & Integration Status', Server],
          ['districts', 'Districts (64)', MapPin],
        ].map(([tabId, label, Icon]) => (
          <button
            key={tabId}
            type="button"
            onClick={() => setActiveTab(tabId)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium transition ${
              activeTab === tabId
                ? 'bg-purple-700 text-white'
                : 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
            }`}
          >
            {Icon && <Icon className="h-3.5 w-3.5" />}
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Verification Queue */}
      {activeTab === 'queue' && (
        <div className="mt-5 space-y-4">
          <div className="grid gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm md:grid-cols-12">
            <div className="relative md:col-span-4">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search candidate, token, email, org..."
                className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-xs focus:border-purple-500 focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-xs text-gray-800"
              >
                <option value="ALL">All Statuses</option>
                <option value="PENDING">Pending</option>
                <option value="UNDER_REVIEW">Under Review</option>
                <option value="FLAGGED">Flagged</option>
                <option value="VERIFIED">Verified</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </div>

            <div className="md:col-span-2">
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

            <div className="md:col-span-2">
              <select
                value={testFilter}
                onChange={(e) => setTestFilter(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-xs text-gray-800"
              >
                <option value="ALL">Live &amp; Demo</option>
                <option value="LIVE">Live Cases Only</option>
                <option value="TEST">Synthetic Demo Only</option>
              </select>
            </div>

            <DistrictSelector
              value={districtFilter}
              onChange={setDistrictFilter}
              includeAllOption
              label=""
              className="md:col-span-2"
            />
          </div>

          <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 text-left text-xs">
                <thead className="bg-gray-50 font-semibold text-gray-600">
                  <tr>
                    <th className="px-4 py-3">Candidate</th>
                    <th className="px-4 py-3">Role &amp; District</th>
                    <th className="px-4 py-3">Status &amp; Evidence</th>
                    <th className="px-4 py-3">AI Screening (Advisory)</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {verifications.map((v) => (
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
                        <StatusBadge status={v.status} size="sm" />
                        <p className="mt-1 text-[11px] text-gray-600">
                          Evidence: {v.verified_evidence_count || 0} verified / {v.evidence_count || 0} total
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <RiskBadge riskLevel={v.risk_level} riskScore={v.risk_score} />
                      </td>
                      <td className="px-4 py-3.5 text-right">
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
                            className="inline-flex items-center gap-1 rounded-lg bg-purple-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-purple-800"
                          >
                            Adjudicate
                            <ArrowRight className="h-3 w-3" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {verifications.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-gray-500">
                        No verification cases match your filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Users & Orgs */}
      {activeTab === 'users' && (
        <div className="mt-5 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 text-left text-xs">
              <thead className="bg-gray-50 font-semibold text-gray-600">
                <tr>
                  <th className="px-4 py-3">User / Organization</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Location / Plan</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Governance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-gray-900">{u.full_name}</span>
                        {u.isTestData && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                            Synthetic Demo
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-[11px] text-gray-500">{u.email}</p>
                    </td>
                    <td className="px-4 py-3 capitalize font-medium text-gray-800">{u.role}</td>
                    <td className="px-4 py-3 text-gray-600">
                      {u.role === 'recruiter'
                        ? `${u.organization_name} (${u.verification_credits_used}/${u.verification_quota})`
                        : u.district
                          ? `${u.district}, ${u.division}`
                          : u.organization_name || 'Platform'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          u.account_status === 'SUSPENDED'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-green-100 text-green-800'
                        }`}
                      >
                        {u.account_status || 'ACTIVE'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {u.role !== 'admin' && (
                        <button
                          type="button"
                          onClick={() => handleToggleUserStatus(u)}
                          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium ${
                            u.account_status === 'SUSPENDED'
                              ? 'border-green-300 bg-green-50 text-green-800 hover:bg-green-100'
                              : 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                          }`}
                        >
                          <Ban className="h-3 w-3" />
                          {u.account_status === 'SUSPENDED' ? 'Activate' : 'Suspend'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Audit Logs */}
      {activeTab === 'audits' && (
        <div className="mt-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <div>
              <h2 className="text-sm font-semibold text-gray-900">
                Platform Hash-Chained Audit Trail
              </h2>
              <p className="text-xs text-gray-500">
                Tracks authentication, consent updates, PII document views, evidence checks, and
                verification transitions.
              </p>
            </div>
            <select
              value={auditRoleFilter}
              onChange={(e) => setAuditRoleFilter(e.target.value)}
              className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs text-gray-800"
            >
              <option value="ALL">All Actor Roles</option>
              <option value="admin">Admin</option>
              <option value="recruiter">Recruiter</option>
              <option value="candidate">Candidate</option>
              <option value="system">System</option>
            </select>
          </div>

          <div className="space-y-2 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            {(auditData.logs || []).map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="rounded bg-gray-200 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-gray-800">
                    #{log.seq_no} {log.action_type}
                  </span>
                  <span className="ml-2 text-gray-800">{log.reason}</span>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-gray-500">
                  {log.actor_name} ({log.actor_role}) • {new Date(log.created_at).toLocaleString('en-BD')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: Source & Integration Status */}
      {activeTab === 'integrations' && (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {(overview?.integrations || []).map((item) => (
            <div key={item.provider_key} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-[11px] text-gray-500">{item.provider_key}</p>
                  <h3 className="text-sm font-bold text-gray-900">{item.display_name}</h3>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    item.environment_mode === 'LIVE'
                      ? 'bg-green-100 text-green-800'
                      : item.environment_mode === 'SANDBOX_ONLY'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-gray-100 text-gray-700'
                  }`}
                >
                  {item.environment_mode}
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-gray-600">{item.description}</p>
              <p className="mt-2 text-[11px] font-medium text-gray-500">
                Real Government API Connected: {item.isRealGovernmentApi ? 'Yes' : 'No (Zero Fabricated Lookups)'}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* TAB 5: 64 Districts */}
      {activeTab === 'districts' && (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {(districtCoverage?.divisions || []).map((div) => (
            <div key={div.division} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <h3 className="text-base font-semibold text-gray-900">
                  {div.division} Division ({div.districtCount} Districts)
                </h3>
                <span className="rounded-md bg-purple-50 px-2.5 py-0.5 text-xs font-medium text-purple-700">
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
                        ? 'border-purple-200 bg-purple-50 hover:bg-purple-100'
                        : 'border-gray-200 bg-gray-50 hover:bg-gray-100'
                    }`}
                  >
                    <p className="text-xs font-semibold text-gray-900">{d.name}</p>
                    <p className="text-[11px] text-gray-500">
                      {d.stats.total > 0 ? `${d.stats.total} case(s)` : '0 cases'}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
