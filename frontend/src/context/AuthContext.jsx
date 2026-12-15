import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { apiRequest, getStoredToken, setStoredToken } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshMe = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setProfile(null);
      setLoading(false);
      return null;
    }
    try {
      const data = await apiRequest('/api/auth/me');
      setUser(data.user);
      setProfile(data.profile || null);
      return data;
    } catch (err) {
      // Only clear stored token when the server explicitly rejects authentication
      if (err?.status === 401 || err?.status === 403) {
        setStoredToken(null);
        setUser(null);
        setProfile(null);
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = async (email, password) => {
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email: String(email || '').trim(), password },
    });
    setStoredToken(data.token);
    setUser(data.user);
    setProfile(data.profile || null);
    return data;
  };

  const register = async (payload) => {
    const data = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: {
        ...payload,
        email: String(payload?.email || '').trim(),
      },
    });
    setStoredToken(data.token);
    setUser(data.user);
    setProfile(data.profile || null);
    return data;
  };

  const logout = () => {
    setStoredToken(null);
    setUser(null);
    setProfile(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        setProfile,
        setUser,
        loading,
        login,
        register,
        logout,
        refreshMe,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
