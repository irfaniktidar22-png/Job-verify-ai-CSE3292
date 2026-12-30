import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ShieldCheck, Menu, X, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = () => {
    logout();
    setMenuOpen(false);
    navigate('/');
  };

  const linkStyle = (path) => {
    const active =
      path === '/'
        ? location.pathname === '/'
        : location.pathname === path || location.pathname.startsWith(`${path}/`);
    return `px-3 py-2 rounded-md text-sm font-medium transition-colors ${
      active
        ? 'bg-blue-50 text-blue-700'
        : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
    }`;
  };

  const roleLabel =
    user?.role === 'admin'
      ? 'Platform Admin'
      : user?.role === 'recruiter'
        ? user.organization_name || 'Recruiter'
        : 'Candidate';

  return (
    <header className="no-print sticky top-0 z-40 border-b border-gray-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-base font-bold text-gray-900">JobVerify AI</span>
              <span className="hidden text-[11px] text-gray-500 sm:block">
                BD Verification Platform
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            <Link to="/" className={linkStyle('/')}>
              Home
            </Link>
            <Link to="/verify" className={linkStyle('/verify')}>
              Check QR / Token
            </Link>
            {user?.role === 'candidate' && (
              <Link to="/candidate" className={linkStyle('/candidate')}>
                Candidate Dashboard
              </Link>
            )}
            {user?.role === 'recruiter' && (
              <Link to="/recruiter" className={linkStyle('/recruiter')}>
                Recruiter Dashboard
              </Link>
            )}
            {user?.role === 'admin' && (
              <Link to="/admin" className={linkStyle('/admin')}>
                Admin Dashboard
              </Link>
            )}
          </nav>
        </div>

        <div className="hidden items-center gap-3 md:flex">
          {user ? (
            <>
              <div className="text-right">
                <p className="text-sm font-medium text-gray-900">{user.full_name}</p>
                <p className="text-xs text-gray-500">{roleLabel}</p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                <LogOut className="h-4 w-4" />
                Logout
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/auth?mode=login"
                className="rounded-md px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
              >
                Login
              </Link>
              <Link
                to="/auth?mode=register"
                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                Register
              </Link>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          className="rounded-md p-2 text-gray-600 hover:bg-gray-100 md:hidden"
          aria-label="Toggle Menu"
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {menuOpen && (
        <div className="border-t border-gray-200 bg-white px-4 py-3 md:hidden">
          <div className="flex flex-col gap-1.5">
            <Link to="/" onClick={() => setMenuOpen(false)} className={linkStyle('/')}>
              Home
            </Link>
            <Link to="/verify" onClick={() => setMenuOpen(false)} className={linkStyle('/verify')}>
              Check QR / Token
            </Link>
            {user?.role === 'candidate' && (
              <Link
                to="/candidate"
                onClick={() => setMenuOpen(false)}
                className={linkStyle('/candidate')}
              >
                Candidate Dashboard
              </Link>
            )}
            {user?.role === 'recruiter' && (
              <Link
                to="/recruiter"
                onClick={() => setMenuOpen(false)}
                className={linkStyle('/recruiter')}
              >
                Recruiter Dashboard
              </Link>
            )}
            {user?.role === 'admin' && (
              <Link
                to="/admin"
                onClick={() => setMenuOpen(false)}
                className={linkStyle('/admin')}
              >
                Admin Dashboard
              </Link>
            )}

            {user ? (
              <button
                type="button"
                onClick={handleLogout}
                className="mt-2 flex items-center justify-center gap-1.5 rounded-md border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700"
              >
                <LogOut className="h-4 w-4" />
                Logout ({user.full_name})
              </button>
            ) : (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Link
                  to="/auth?mode=login"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-md border border-gray-300 px-3 py-2 text-center text-sm font-medium text-gray-700"
                >
                  Login
                </Link>
                <Link
                  to="/auth?mode=register"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-md bg-blue-600 px-3 py-2 text-center text-sm font-medium text-white"
                >
                  Register
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
