import React, { createContext, useContext, useState, useEffect } from 'react';
import { User } from '../types';
import {
  authApi,
  setAuthToken,
  getAuthToken,
  getCachedUser,
  setCachedUser,
} from '../api/client';

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password: string, rememberMe?: boolean) => Promise<User>;
  register: (data: any, rememberMe?: boolean) => Promise<User>;
  updateProfile: (data: any) => Promise<User>;
  uploadAvatar: (data: { filename: string; content_base64: string }) => Promise<User>;
  logout: () => void;
  refreshUser: () => Promise<User | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialToken = getAuthToken();
  const [user, setUser] = useState<User | null>(() => (initialToken ? getCachedUser() : null));
  const [token, setToken] = useState<string | null>(initialToken);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(initialToken));

  const refreshUser = async (): Promise<User | null> => {
    const currentToken = getAuthToken();
    if (!currentToken) {
      setUser(null);
      setToken(null);
      setIsLoading(false);
      return null;
    }

    try {
      const profile = await authApi.me();
      setUser(profile);
      setCachedUser(profile);
      setToken(currentToken);
      return profile;
    } catch (err: any) {
      // Only clear saved credentials when the server explicitly rejects the token (401/403)
      if (err?.status === 401 || err?.status === 403) {
        setAuthToken(null);
        setCachedUser(null);
        setToken(null);
        setUser(null);
        return null;
      }
      // On transient network errors, preserve any cached user so session stays intact
      const fallback = getCachedUser();
      if (fallback) {
        setUser(fallback);
        setToken(currentToken);
      }
      return fallback;
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const login = async (email: string, password: string, rememberMe: boolean = true): Promise<User> => {
    setIsLoading(true);
    try {
      const res = await authApi.login({ email, password });
      setAuthToken(res.access_token, rememberMe);
      setCachedUser(res.user, rememberMe);
      setToken(res.access_token);
      setUser(res.user);
      // Fetch full serialized user metadata (including blockchain_summary) silently
      try {
        const profile = await authApi.me();
        setUser(profile);
        setCachedUser(profile, rememberMe);
        return profile;
      } catch {
        return res.user;
      }
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (data: any, rememberMe: boolean = true): Promise<User> => {
    setIsLoading(true);
    try {
      const res = await authApi.register(data);
      setAuthToken(res.access_token, rememberMe);
      setCachedUser(res.user, rememberMe);
      setToken(res.access_token);
      setUser(res.user);
      try {
        const profile = await authApi.me();
        setUser(profile);
        setCachedUser(profile, rememberMe);
        return profile;
      } catch {
        return res.user;
      }
    } finally {
      setIsLoading(false);
    }
  };

  const updateProfile = async (data: any): Promise<User> => {
    const updated = await authApi.updateProfile(data);
    setUser(updated);
    setCachedUser(updated);
    return updated;
  };

  const uploadAvatar = async (data: { filename: string; content_base64: string }): Promise<User> => {
    const updated = await authApi.uploadAvatar(data);
    setUser(updated);
    setCachedUser(updated);
    return updated;
  };

  const logout = () => {
    if (getAuthToken()) {
      authApi.logout().catch(() => {
        // Ignore network errors during logout cleanup
      });
    }
    setAuthToken(null);
    setCachedUser(null);
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{ user, token, isLoading, login, register, updateProfile, uploadAvatar, logout, refreshUser }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
