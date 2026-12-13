import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ShieldCheck, QrCode, Building2, UserCheck, LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const handleLogout = () => {
    logout();
    setMobileOpen(false);
    navigate('/');
  };

  const navLinkClass = (path) =>
    `px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
      location.pathname === path || location.pathname.startsWith(`${path}/`)
        ? 'bg-emerald-50 text-emerald-800'
        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
    }`;

  return (
    <header className="no-print sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-sm">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-base font-extrabold tracking-tight text-slate-900">
                Job Verify AI
              </span>
              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                BD-64
              </span>
            </div>
            <p className="hidden text-[11px] text-slate-500 sm:block">
              CSE 3292 • National Employment Trust Platform
            </p>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-1 md:flex">
          <Link to="/verify" className={navLinkClass('/verify')}>
            <span className="inline-flex items-center gap-1.5">
              <QrCode className="h-4 w-4" />
              QR / Token Check
            </span>
          </Link>

          {user?.role === 'candidate' && (
            <Link to="/candidate" className={navLinkClass('/candidate')}>
              <span className="inline-flex items-center gap-1.5">
                <UserCheck className="h-4 w-4" />
                Candidate Portal
              </span>
            </Link>
          )}

          {user?.role === 'recruiter' && (
            <Link to="/recruiter" className={navLinkClass('/recruiter')}>
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="h-4 w-4" />
                Recruiter Portal
              </span>
            </Link>
          )}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          {user ? (
            <>
              <div className="text-right">
                <p className="text-xs font-semibold text-slate-900">{user.full_name}</p>
                <p className="text-[11px] font-medium text-emerald-700">
                  {user.role === 'recruiter'
                    ? user.organization_name || 'Organization Portal'
                    : 'Free Candidate Account'}
                </p>
              </div>
              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/auth?mode=login"
                className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                Log In
              </Link>
              <Link
                to="/auth?mode=register"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800"
              >
                Get Verified Free
              </Link>
            </div>
          )}
        </div>

        {/* Mobile menu toggle */}
        <button
          onClick={() => setMobileOpen((v) => !v)}
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden"
          aria-label="Toggle Menu"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden">
          <div className="flex flex-col gap-2">
            <Link
              to="/verify"
              onClick={() => setMobileOpen(false)}
              className={navLinkClass('/verify')}
            >
              QR / Token Verification Check
            </Link>
            {user?.role === 'candidate' && (
              <Link
                to="/candidate"
                onClick={() => setMobileOpen(false)}
                className={navLinkClass('/candidate')}
              >
                Candidate Dashboard (Free)
              </Link>
            )}
            {user?.role === 'recruiter' && (
              <Link
                to="/recruiter"
                onClick={() => setMobileOpen(false)}
                className={navLinkClass('/recruiter')}
              >
                Recruiter Organization Portal
              </Link>
            )}
            {user ? (
              <button
                onClick={handleLogout}
                className="mt-2 flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700"
              >
                <LogOut className="h-4 w-4" />
                Sign Out ({user.full_name})
              </button>
            ) : (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Link
                  to="/auth?mode=login"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-center text-sm font-semibold text-slate-700"
                >
                  Log In
                </Link>
                <Link
                  to="/auth?mode=register"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg bg-emerald-700 px-3 py-2 text-center text-sm font-semibold text-white"
                >
                  Sign Up Free
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
