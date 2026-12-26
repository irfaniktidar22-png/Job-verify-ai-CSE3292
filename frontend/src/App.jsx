import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { getDashboardPath } from './api/client';
import Navbar from './components/Navbar';
import LandingPage from './pages/LandingPage';
import AuthPage from './pages/AuthPage';
import CandidateDashboard from './pages/CandidateDashboard';
import RecruiterDashboard from './pages/RecruiterDashboard';
import AdminDashboard from './pages/AdminDashboard';
import CaseDetailPage from './pages/CaseDetailPage';
import PublicVerifyPage from './pages/PublicVerifyPage';

function ProtectedRoute({ role, children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="p-10 text-center text-sm text-gray-500">Loading...</div>;
  }
  if (!user) {
    return <Navigate to="/auth?mode=login" replace />;
  }
  if (role && user.role !== role) {
    return <Navigate to={getDashboardPath(user.role)} replace />;
  }
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <div className="flex min-h-screen flex-col bg-gray-50 text-gray-900">
          <Navbar />
          <main className="flex-1">
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/verify" element={<PublicVerifyPage />} />
              <Route path="/verify/:token" element={<PublicVerifyPage />} />
              <Route
                path="/candidate"
                element={
                  <ProtectedRoute role="candidate">
                    <CandidateDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/recruiter"
                element={
                  <ProtectedRoute role="recruiter">
                    <RecruiterDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin"
                element={
                  <ProtectedRoute role="admin">
                    <AdminDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/cases/:id"
                element={
                  <ProtectedRoute>
                    <CaseDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
          <footer className="no-print border-t border-gray-200 bg-white py-4 text-center text-xs text-gray-500">
            JobVerify AI • CSE3292 • Evidence-Based Document &amp; Employment Verification (Bangladesh)
          </footer>
        </div>
      </BrowserRouter>
    </AuthProvider>
  );
}
