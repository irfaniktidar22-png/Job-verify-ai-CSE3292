import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ShieldCheck, UserCheck, Building2, Eye, EyeOff, RefreshCw } from 'lucide-react';
import { apiRequest, getDashboardPath } from '../api/client';
import { useAuth } from '../context/AuthContext';
import DistrictSelector from '../components/DistrictSelector';
import { StatusBadge } from '../components/StatusBadge';

export default function AuthPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, login, register } = useAuth();

  const [mode, setMode] = useState(searchParams.get('mode') === 'register' ? 'register' : 'login');
  const [role, setRole] = useState(
    searchParams.get('role') === 'recruiter' ? 'recruiter' : 'candidate'
  );
  const [demoAccounts, setDemoAccounts] = useState([]);
  const [loadingDemo, setLoadingDemo] = useState(true);
  const [demoError, setDemoError] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('+88017');
  const [district, setDistrict] = useState('Dhaka');
  const [nidNumber, setNidNumber] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('1998-05-14');
  const [organizationName, setOrganizationName] = useState('');
  const [organizationType, setOrganizationType] = useState('Bank / Financial Institution');

  useEffect(() => {
    const paramMode = searchParams.get('mode');
    if (paramMode === 'register' || paramMode === 'login') {
      setMode(paramMode);
      setError('');
    }
    const paramRole = searchParams.get('role');
    if (paramRole === 'candidate' || paramRole === 'recruiter') {
      setRole(paramRole);
    }
  }, [searchParams]);

  const loadDemoAccounts = useCallback(async (attempt = 0) => {
    setLoadingDemo(true);
    setDemoError('');
    try {
      const res = await apiRequest('/api/auth/demo-accounts');
      setDemoAccounts(res.accounts || []);
      setLoadingDemo(false);
    } catch {
      if (attempt < 2) {
        setTimeout(() => loadDemoAccounts(attempt + 1), 700);
      } else {
        setDemoError('Could not load synthetic demo accounts. Check that the backend server is running.');
        setLoadingDemo(false);
      }
    }
  }, []);

  useEffect(() => {
    loadDemoAccounts(0);
  }, [loadDemoAccounts]);

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError('');
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('mode', nextMode);
    setSearchParams(nextParams, { replace: true });
  };

  const redirectByRole = (userRole) => {
    navigate(getDashboardPath(userRole));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await login(email, password);
        redirectByRole(res.user.role);
      } else {
        const res = await register({
          email,
          password,
          fullName,
          role,
          phone,
          district,
          nidNumber,
          dateOfBirth,
          organizationName,
          organizationType,
        });
        redirectByRole(res.user.role);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async (demoEmail) => {
    setError('');
    setMode('login');
    setEmail(demoEmail);
    setPassword('Demo@1234');
    setSubmitting(true);
    try {
      const res = await login(demoEmail, 'Demo@1234');
      redirectByRole(res.user.role);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const roleBadgeClass = (accRole) => {
    if (accRole === 'admin') return 'bg-purple-700 text-white';
    if (accRole === 'recruiter') return 'bg-gray-800 text-white';
    return 'bg-blue-600 text-white';
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      {user && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900">
          <span>
            Signed in as <strong>{user.full_name}</strong> ({user.email}). Logging in or registering
            below will switch to that account.
          </span>
          <Link
            to={getDashboardPath(user.role)}
            className="rounded-md bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700"
          >
            Go to Dashboard
          </Link>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2 text-blue-700">
              <ShieldCheck className="h-5 w-5" />
              <h1 className="text-lg font-bold text-gray-900">
                {mode === 'login' ? 'Login' : 'Register'}
              </h1>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-lg bg-gray-100 p-1">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`rounded-md py-2 text-xs font-medium ${
                  mode === 'login' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600'
                }`}
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`rounded-md py-2 text-xs font-medium ${
                  mode === 'register' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600'
                }`}
              >
                Register
              </button>
            </div>

            {error && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              {mode === 'register' && (
                <>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-gray-700">
                      Account Type (Admin accounts are provisioned internally)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setRole('candidate')}
                        className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium ${
                          role === 'candidate'
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-gray-300 text-gray-600'
                        }`}
                      >
                        <UserCheck className="h-4 w-4" />
                        Candidate
                      </button>
                      <button
                        type="button"
                        onClick={() => setRole('recruiter')}
                        className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium ${
                          role === 'recruiter'
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-gray-300 text-gray-600'
                        }`}
                      >
                        <Building2 className="h-4 w-4" />
                        Recruiter
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-gray-700">
                      Full Name (as on NID)
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Md. Tanvir Rahman"
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="name@example.com"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700">Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="At least 6 characters"
                    className="w-full rounded-lg border border-gray-300 py-2 pl-3 pr-10 text-sm focus:border-blue-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-2 text-gray-400 hover:text-gray-600"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {mode === 'register' && role === 'candidate' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-gray-700">
                      NID Number (10, 13, or 17 digits)
                    </label>
                    <input
                      type="text"
                      required
                      value={nidNumber}
                      onChange={(e) => setNidNumber(e.target.value)}
                      placeholder="e.g. 5510928374"
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 font-mono text-sm focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-gray-700">
                      Date of Birth
                    </label>
                    <input
                      type="date"
                      required
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <DistrictSelector
                    value={district}
                    onChange={setDistrict}
                    className="sm:col-span-2"
                  />
                </div>
              )}

              {mode === 'register' && role === 'recruiter' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-gray-700">
                      Company / Organization Name
                    </label>
                    <input
                      type="text"
                      required
                      value={organizationName}
                      onChange={(e) => setOrganizationName(e.target.value)}
                      placeholder="e.g. Meghna Bank PLC"
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-gray-700">
                      Organization Type
                    </label>
                    <select
                      value={organizationType}
                      onChange={(e) => setOrganizationType(e.target.value)}
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                    >
                      <option>Bank / Financial Institution</option>
                      <option>RMG / Manufacturing Factory</option>
                      <option>Tech / Software Company</option>
                      <option>NGO / Development Agency</option>
                      <option>Hiring / Recruitment Agency</option>
                    </select>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {submitting ? 'Please wait...' : mode === 'login' ? 'Login' : 'Register'}
              </button>
            </form>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-gray-900">Synthetic Demo Accounts</h2>
                <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-800">
                  Test Data Only
                </span>
              </div>
              <button
                type="button"
                onClick={() => loadDemoAccounts(0)}
                className="inline-flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-gray-800"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingDemo ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
            <p className="mt-1 text-xs text-gray-600">
              Click any synthetic demonstration account (Admin, Recruiter, or Candidate) to sign in
              (Password:{' '}
              <code className="rounded bg-gray-100 px-1.5 py-0.5 font-mono font-semibold">
                Demo@1234
              </code>
              ).
            </p>

            {demoError && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {demoError}
              </div>
            )}

            <div className="mt-4 max-h-[540px] space-y-2 overflow-y-auto pr-1">
              {loadingDemo && demoAccounts.length === 0 ? (
                <p className="py-6 text-center text-xs text-gray-500">Loading demo accounts...</p>
              ) : (
                demoAccounts.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    disabled={submitting}
                    onClick={() => handleDemoLogin(acc.email)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-left hover:border-blue-300 hover:bg-blue-50 disabled:opacity-60"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-medium capitalize ${roleBadgeClass(
                            acc.role
                          )}`}
                        >
                          {acc.role}
                        </span>
                        <span className="truncate text-sm font-semibold text-gray-900">
                          {acc.role === 'recruiter'
                            ? acc.organization_name
                            : acc.full_name}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-gray-500">
                        {acc.email} •{' '}
                        {acc.role === 'admin'
                          ? 'Platform Governance'
                          : acc.role === 'recruiter'
                            ? acc.organization_type
                            : `${acc.district}, ${acc.division}`}
                      </p>
                    </div>

                    <div className="shrink-0">
                      {acc.latest_status ? (
                        <StatusBadge status={acc.latest_status} size="sm" />
                      ) : (
                        <span className="text-xs font-medium text-blue-600">Login →</span>
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
