import React, { createContext, useContext, useState, useEffect } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { User } from '../types';
import { firebaseAuth } from '../lib/firebase';
import { buildUserFromFirebase, firebaseAuthService } from '../lib/firebaseBackend';
import {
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
  loginWithGoogle: (role?: string) => Promise<User>;
  updateProfile: (data: any) => Promise<User>;
  uploadAvatar: (data: { filename: string; content_base64: string }) => Promise<User>;
  logout: () => void;
  refreshUser: () => Promise<User | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => getCachedUser());
  const [token, setToken] = useState<string | null>(() => getAuthToken());
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const refreshUser = async (): Promise<User | null> => {
    const fbUser = firebaseAuth.currentUser;
    if (!fbUser) {
      setUser(null);
      setToken(null);
      setAuthToken(null);
      setCachedUser(null);
      setIsLoading(false);
      return null;
    }
    try {
      const idToken = await fbUser.getIdToken();
      const profile = await buildUserFromFirebase(fbUser);
      setToken(idToken);
      setUser(profile);
      setAuthToken(idToken, true);
      setCachedUser(profile, true);
      return profile;
    } catch {
      return getCachedUser();
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(firebaseAuth, async (fbUser) => {
      if (!fbUser) {
        setAuthToken(null);
        setCachedUser(null);
        setToken(null);
        setUser(null);
        setIsLoading(false);
        return;
      }
      try {
        const idToken = await fbUser.getIdToken();
        const profile = await buildUserFromFirebase(fbUser);
        setToken(idToken);
        setUser(profile);
        setAuthToken(idToken, true);
        setCachedUser(profile, true);
      } catch {
        // Suspended or invalid account cleared in buildUserFromFirebase
        setToken(null);
        setUser(null);
        setAuthToken(null);
        setCachedUser(null);
      } finally {
        setIsLoading(false);
      }
    });
    return () => unsubscribe();
  }, []);

  const login = async (email: string, password: string, rememberMe: boolean = true): Promise<User> => {
    setIsLoading(true);
    try {
      const profile = await firebaseAuthService.login(email, password, rememberMe);
      const idToken = firebaseAuth.currentUser ? await firebaseAuth.currentUser.getIdToken() : 'firebase-session';
      setAuthToken(idToken, rememberMe);
      setCachedUser(profile, rememberMe);
      setToken(idToken);
      setUser(profile);
      return profile;
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (data: any, rememberMe: boolean = true): Promise<User> => {
    setIsLoading(true);
    try {
      const profile = await firebaseAuthService.register(data, rememberMe);
      const idToken = firebaseAuth.currentUser ? await firebaseAuth.currentUser.getIdToken() : 'firebase-session';
      setAuthToken(idToken, rememberMe);
      setCachedUser(profile, rememberMe);
      setToken(idToken);
      setUser(profile);
      return profile;
    } finally {
      setIsLoading(false);
    }
  };

  const loginWithGoogle = async (role: string = 'customer'): Promise<User> => {
    setIsLoading(true);
    try {
      const profile = await firebaseAuthService.loginWithGoogle(role);
      const idToken = firebaseAuth.currentUser ? await firebaseAuth.currentUser.getIdToken() : 'firebase-session';
      setAuthToken(idToken, true);
      setCachedUser(profile, true);
      setToken(idToken);
      setUser(profile);
      return profile;
    } finally {
      setIsLoading(false);
    }
  };

  const updateProfile = async (data: any): Promise<User> => {
    const updated = await firebaseAuthService.updateProfile(data);
    setUser(updated);
    setCachedUser(updated);
    return updated;
  };

  const uploadAvatar = async (data: { filename: string; content_base64: string }): Promise<User> => {
    const updated = await firebaseAuthService.uploadAvatar(data);
    setUser(updated);
    setCachedUser(updated);
    return updated;
  };

  const logout = () => {
    firebaseAuthService.logout().catch(() => {});
    setAuthToken(null);
    setCachedUser(null);
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        login,
        register,
        loginWithGoogle,
        updateProfile,
        uploadAvatar,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
