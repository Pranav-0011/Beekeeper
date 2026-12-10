import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../types';
import { authApi } from '../api/client';
import {
  Lock,
  Mail,
  User as UserIcon,
  Phone,
  Building,
  ArrowRight,
  ArrowLeft,
  Eye,
  EyeOff,
  ShieldCheck,
  CheckCircle2,
  Globe,
  Key,
  AlertCircle,
  RefreshCw,
  X,
  Send,
  Check,
  MapPin,
} from 'lucide-react';

interface AuthPageProps {
  onNavigate: (view: string, param?: string) => void;
  initialMode?: 'login' | 'register';
}

export const AuthPage: React.FC<AuthPageProps> = ({ onNavigate, initialMode = 'login' }) => {
  const { login, register, loginWithGoogle } = useAuth();

  const [isRegister, setIsRegister] = useState<boolean>(initialMode === 'register');

  useEffect(() => {
    setIsRegister(initialMode === 'register');
    setError(null);
    setSuccessMsg(null);
  }, [initialMode]);

  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState<boolean>(false);
  const [rememberMe, setRememberMe] = useState<boolean>(true);

  const [fullName, setFullName] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [villageCity, setVillageCity] = useState<string>('');
  const [stateName, setStateName] = useState<string>('');
  const [accountType, setAccountType] = useState<'beekeeper' | 'processor' | 'distributor' | 'customer'>('beekeeper');
  const [farmName, setFarmName] = useState<string>('');
  const [oauthEnabled, setOauthEnabled] = useState<boolean>(false);
  const [verifyModalOpen, setVerifyModalOpen] = useState<boolean>(false);
  const [verifyEmailAddr, setVerifyEmailAddr] = useState<string>('');
  const [verifyCodeInput, setVerifyCodeInput] = useState<string>('');
  const [verifyFeedback, setVerifyFeedback] = useState<string | null>(null);
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [agreeTerms, setAgreeTerms] = useState<boolean>(true);

  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const [forgotModalOpen, setForgotModalOpen] = useState<boolean>(false);
  const [forgotEmail, setForgotEmail] = useState<string>('');
  const [forgotCode, setForgotCode] = useState<string>('');
  const [issuedDevCode, setIssuedDevCode] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState<string>('');
  const [showResetPassword, setShowResetPassword] = useState<boolean>(false);
  const [forgotStep, setForgotStep] = useState<'request' | 'reset' | 'done'>('request');
  const [forgotLoading, setForgotLoading] = useState<boolean>(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);

  useEffect(() => {
    const savedEmail = localStorage.getItem('honeychain_remember_email');
    if (savedEmail) {
      setEmail(savedEmail);
      setRememberMe(true);
    }
    authApi.getOAuthConfig().then((cfg) => setOauthEnabled(Boolean(cfg?.google_enabled))).catch(() => {});
  }, []);

  const isValidEmail = (val: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());
  const isValidMobile = (val: string) => val.replace(/\D/g, '').length >= 7;

  const getRoleRedirectView = (userRole: UserRole): string => {
    if (userRole === 'admin') return 'admin';
    if (userRole === 'beekeeper') return 'beekeeper';
    if (userRole === 'processor') return 'processor';
    if (userRole === 'distributor') return 'distributor';
    return 'customer';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!isValidEmail(email)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    if (isRegister) {
      if (fullName.trim().length < 2) {
        setError('Please enter your full name.');
        return;
      }
      if (!isValidMobile(phone)) {
        setError('Please enter a valid phone number.');
        return;
      }
      if (!villageCity.trim()) {
        setError('Please enter your City.');
        return;
      }
      if (!stateName.trim()) {
        setError('Please enter your State.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      if (!agreeTerms) {
        setError('Please accept the Terms of Service.');
        return;
      }
    }

    if (rememberMe) {
      localStorage.setItem('honeychain_remember_email', email.trim());
    } else {
      localStorage.removeItem('honeychain_remember_email');
    }

    setIsLoading(true);
    try {
      const authenticatedUser = isRegister
        ? await register(
            {
              email: email.trim(),
              password,
              confirm_password: confirmPassword,
              full_name: fullName.trim(),
              role: accountType,
              phone: phone.trim(),
              village_city: villageCity.trim(),
              state: stateName.trim(),
              farm_name:
                accountType === 'beekeeper'
                  ? farmName.trim() || `${fullName.trim()}'s Apiary`
                  : undefined,
            },
            rememberMe
          )
        : await login(email.trim(), password, rememberMe);

      setSuccessMsg(
        isRegister
          ? `Account created. Redirecting...`
          : `Welcome back, ${authenticatedUser.full_name}.`
      );

      const targetView = getRoleRedirectView(authenticatedUser.role);
      setTimeout(() => {
        onNavigate(targetView);
      }, 500);
    } catch (err: any) {
      setError(err.message || 'Sign in failed. Please check your credentials.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotSuccess(null);
    setIssuedDevCode(null);

    if (!isValidEmail(forgotEmail)) {
      setForgotError('Please enter a valid email address.');
      return;
    }

    setForgotLoading(true);
    try {
      const res: any = await authApi.forgotPassword(forgotEmail.trim());
      setForgotSuccess(res.message);
      if (res.demo_verification_code) {
        setIssuedDevCode(res.demo_verification_code);
      }
      setForgotStep(res.firebase_email_sent ? 'done' : 'reset');
    } catch (err: any) {
      setForgotError(err.message || 'Failed to send reset code.');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleForgotReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotSuccess(null);

    if (forgotCode.trim().length < 6) {
      setForgotError('Enter the 6-digit code.');
      return;
    }
    if (newPassword.length < 6) {
      setForgotError('Password must be at least 6 characters.');
      return;
    }

    setForgotLoading(true);
    try {
      const res = await authApi.resetPassword({
        email: forgotEmail.trim(),
        reset_code: forgotCode.trim(),
        new_password: newPassword,
      });
      setForgotSuccess(res.message);
      setForgotStep('done');
      setEmail(forgotEmail.trim());
      setPassword('');
    } catch (err: any) {
      setForgotError(err.message || 'Reset failed.');
    } finally {
      setForgotLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F6] text-[#18241E]">
      {/* Simple Top Bar */}
      <header className="bg-white/95 backdrop-blur-md border-b border-[#E5E3DC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="flex items-center space-x-2.5 cursor-pointer"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#173E31]" aria-hidden="true">
              <svg viewBox="0 0 32 32" className="h-6 w-6" fill="none">
                <path d="M16 3.5 26.2 9v13L16 28.5 5.8 22V9L16 3.5Z" fill="#F4BE45" />
                <path d="M16 8.3 21.7 11.6v6.8L16 21.7l-5.7-3.3v-6.8L16 8.3Z" fill="#173E31" />
                <circle cx="16" cy="15" r="2.2" fill="#FFF7DC" />
              </svg>
            </span>
            <span className="text-lg font-extrabold tracking-[-0.04em] text-[#173E31]">
              Hive<span className="text-[#D99213]">Trace</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="inline-flex items-center space-x-1.5 text-xs font-medium text-[#5E6661] hover:text-[#18241E] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </button>
        </div>
      </header>

      {/* Clean Centered Auth Card */}
      <main className="flex-1 flex items-center justify-center py-10 sm:py-14 px-4">
        <div className={`w-full ${isRegister ? 'max-w-lg' : 'max-w-md'} bg-white rounded-2xl border border-[#E5E3DC] shadow-soft overflow-hidden`}>
          {/* Tabs */}
          <div className="flex border-b border-[#E5E3DC]">
            <button
              type="button"
              onClick={() => {
                setIsRegister(false);
                setError(null);
                setSuccessMsg(null);
              }}
              className={`flex-1 py-3.5 text-xs font-semibold transition-colors border-b-2 cursor-pointer ${
                !isRegister ? 'border-[#18241E] text-[#18241E]' : 'border-transparent text-[#707872] hover:text-[#18241E]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setIsRegister(true);
                setError(null);
                setSuccessMsg(null);
              }}
              className={`flex-1 py-3.5 text-xs font-semibold transition-colors border-b-2 cursor-pointer ${
                isRegister ? 'border-[#18241E] text-[#18241E]' : 'border-transparent text-[#707872] hover:text-[#18241E]'
              }`}
            >
              Create Account
            </button>
          </div>

          <div className="p-6 sm:p-8 space-y-5">
            <div>
              <h1 className="font-serif text-2xl font-bold text-[#18241E]">
                {isRegister ? 'Create Account' : 'Sign In'}
              </h1>
              <p className="text-xs text-[#5E6661] mt-1">
                {isRegister ? 'Join HiveTrace as a producer or customer.' : 'Access your HiveTrace account.'}
              </p>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs flex items-start space-x-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-xs flex items-start space-x-2">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {isRegister && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-[#18241E] mb-1">Full Name</label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-[#707872] absolute left-3.5 top-2.5" />
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Ramesh Hegde"
                        className="w-full pl-10 pr-3.5 py-2 rounded-xl border border-[#D5D2C8] text-xs focus:ring-2 focus:ring-[#D19428] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#18241E] mb-1">Phone</label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-[#707872] absolute left-3.5 top-2.5" />
                        <input
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+91 98765 43210"
                          className="w-full pl-10 pr-3.5 py-2 rounded-xl border border-[#D5D2C8] text-xs focus:ring-2 focus:ring-[#D19428] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#18241E] mb-1">Role</label>
                      <select
                        value={accountType}
                        onChange={(e) => setAccountType(e.target.value as any)}
                        className="w-full px-3 py-2 rounded-xl border border-[#D5D2C8] bg-white text-xs focus:ring-2 focus:ring-[#D19428] focus:outline-none"
                      >
                        <option value="beekeeper">Beekeeper</option>
                        <option value="processor">Processor</option>
                        <option value="distributor">Distributor</option>
                        <option value="customer">Customer</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#18241E] mb-1">City</label>
                      <div className="relative">
                        <MapPin className="w-4 h-4 text-[#707872] absolute left-3.5 top-2.5" />
                        <input
                          type="text"
                          required
                          value={villageCity}
                          onChange={(e) => setVillageCity(e.target.value)}
                          placeholder="e.g. Sirsi"
                          className="w-full pl-10 pr-3.5 py-2 rounded-xl border border-[#D5D2C8] text-xs focus:ring-2 focus:ring-[#D19428] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#18241E] mb-1">State</label>
                      <input
                        type="text"
                        required
                        value={stateName}
                        onChange={(e) => setStateName(e.target.value)}
                        placeholder="e.g. Karnataka"
                        className="w-full px-3.5 py-2 rounded-xl border border-[#D5D2C8] text-xs focus:ring-2 focus:ring-[#D19428] focus:outline-none"
                      />
                    </div>
                  </div>

                  {accountType === 'beekeeper' && (
                    <div>
                      <label className="block text-xs font-semibold text-[#18241E] mb-1">Apiary / Farm Name</label>
                      <div className="relative">
                        <Building className="w-4 h-4 text-[#707872] absolute left-3.5 top-2.5" />
                        <input
                          type="text"
                          value={farmName}
                          onChange={(e) => setFarmName(e.target.value)}
                          placeholder="e.g. Sahyadri Honey Farm"
                          className="w-full pl-10 pr-3.5 py-2 rounded-xl border border-[#D5D2C8] text-xs focus:ring-2 focus:ring-[#D19428] focus:outline-none"
                        />
                      </div>
                    </div>
                  )}
                </>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#18241E] mb-1">Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#707872] absolute left-3.5 top-2.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full pl-10 pr-3.5 py-2 rounded-xl border border-[#D5D2C8] text-xs focus:ring-2 focus:ring-[#D19428] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#18241E] mb-1">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#707872] absolute left-3.5 top-2.5" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full pl-10 pr-10 py-2 rounded-xl border border-[#D5D2C8] text-xs focus:ring-2 focus:ring-[#D19428] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-2.5 text-[#707872] hover:text-[#18241E]"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {isRegister && (
                <div>
                  <label className="block text-xs font-semibold text-[#18241E] mb-1">Confirm Password</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#707872] absolute left-3.5 top-2.5" />
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full pl-10 pr-10 py-2 rounded-xl border border-[#D5D2C8] text-xs focus:ring-2 focus:ring-[#D19428] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute right-3 top-2.5 text-[#707872] hover:text-[#18241E]"
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {!isRegister ? (
                <div className="flex items-center justify-between text-xs">
                  <label className="flex items-center space-x-2 cursor-pointer text-[#5E6661]">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 rounded border-[#D5D2C8]"
                    />
                    <span>Remember me</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotEmail(email);
                      setForgotCode('');
                      setNewPassword('');
                      setIssuedDevCode(null);
                      setForgotModalOpen(true);
                      setForgotStep('request');
                      setForgotError(null);
                      setForgotSuccess(null);
                    }}
                    className="text-[#B67B17] font-medium hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
              ) : (
                <label className="flex items-center space-x-2 text-xs text-[#5E6661] cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={agreeTerms}
                    onChange={(e) => setAgreeTerms(e.target.checked)}
                    className="w-4 h-4 rounded border-[#D5D2C8]"
                  />
                  <span>I accept the HiveTrace Terms of Service.</span>
                </label>
              )}

              <button
                type="submit"
                disabled={isLoading}
                className="hc-btn-primary w-full py-3 rounded-xl text-xs"
              >
                {isLoading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>{isRegister ? 'Creating Account...' : 'Signing In...'}</span>
                  </>
                ) : (
                  <>
                    <span>{isRegister ? 'Create Account' : 'Sign In'}</span>
                    <ArrowRight className="w-4 h-4 text-[#E2AB46]" />
                  </>
                )}
              </button>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={async () => {
                    setError(null);
                    setIsLoading(true);
                    try {
                      const u = await loginWithGoogle(accountType);
                      setSuccessMsg(`Welcome, ${u.full_name}.`);
                      setTimeout(() => onNavigate(getRoleRedirectView(u.role)), 400);
                    } catch (err: any) {
                      setError(err?.message || 'Google Sign-In failed.');
                    } finally {
                      setIsLoading(false);
                    }
                  }}
                  className="hc-btn-secondary py-2 text-[11px]"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Google</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVerifyEmailAddr(email);
                    setVerifyCodeInput('');
                    setVerifyFeedback(null);
                    setVerifyModalOpen(true);
                  }}
                  className="hc-btn-secondary py-2 text-[11px]"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#B67B17]" />
                  <span>Verify Email</span>
                </button>
              </div>
            </form>

            <div className="pt-3 border-t border-[#F3F1EC] text-center space-y-2 text-xs text-[#5E6661]">
              <div>
                <button
                  type="button"
                  onClick={() => onNavigate('landing')}
                  className="text-[#B67B17] font-medium hover:underline cursor-pointer"
                >
                  Back to Home
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* EMAIL VERIFICATION MODAL */}
      {verifyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
          <div className="max-w-sm w-full rounded-2xl p-6 bg-white border border-[#E5E3DC] shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-lg font-bold text-[#18241E]">Email Verification</h3>
              <button onClick={() => setVerifyModalOpen(false)} className="p-1 text-[#707872] hover:text-[#18241E]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="email"
              value={verifyEmailAddr}
              onChange={(e) => setVerifyEmailAddr(e.target.value)}
              placeholder="Registered email"
              className="w-full px-3.5 py-2 rounded-xl border border-[#D5D2C8] text-xs"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={verifyCodeInput}
                onChange={(e) => setVerifyCodeInput(e.target.value)}
                placeholder="6-digit code"
                className="flex-1 px-3.5 py-2 rounded-xl border border-[#D5D2C8] text-xs font-mono"
              />
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await authApi.resendVerification(verifyEmailAddr.trim());
                    setVerifyFeedback(
                      res.dev_verification_code
                        ? `${res.message} Code: ${res.dev_verification_code}`
                        : res.message
                    );
                  } catch (err: any) {
                    setVerifyFeedback(err?.message || 'Failed to send code.');
                  }
                }}
                className="hc-btn-secondary px-3 py-2 text-xs"
              >
                Resend
              </button>
            </div>
            {verifyFeedback && <div className="text-xs text-[#18241E] bg-[#FAF9F6] p-2.5 rounded-xl border border-[#E5E3DC]">{verifyFeedback}</div>}
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await authApi.verifyEmail({ email: verifyEmailAddr.trim(), code: verifyCodeInput.trim() });
                  setVerifyFeedback(res.message);
                } catch (err: any) {
                  setVerifyFeedback(err?.message || 'Verification failed.');
                }
              }}
              className="hc-btn-primary w-full py-2.5"
            >
              Verify Email
            </button>
          </div>
        </div>
      )}

      {/* FORGOT PASSWORD MODAL */}
      {forgotModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
          <div className="max-w-sm w-full rounded-2xl p-6 bg-white border border-[#E5E3DC] shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Key className="w-4 h-4 text-[#B67B17]" />
                <h3 className="font-serif text-lg font-bold text-[#18241E]">
                  {forgotStep === 'done' ? 'Password Updated' : 'Reset Password'}
                </h3>
              </div>
              <button onClick={() => setForgotModalOpen(false)} className="p-1 text-[#707872] hover:text-[#18241E]">
                <X className="w-4 h-4" />
              </button>
            </div>

            {forgotError && (
              <div className="p-3 rounded-xl bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA] text-xs">{forgotError}</div>
            )}

            {forgotSuccess && (
              <div className="p-3 rounded-xl bg-[#FAF9F6] text-[#18241E] border border-[#E5E3DC] text-xs space-y-1">
                <div>{forgotSuccess}</div>
                {issuedDevCode && <div className="font-mono font-bold">Code: {issuedDevCode}</div>}
              </div>
            )}

            {forgotStep === 'request' && (
              <form onSubmit={handleForgotRequest} className="space-y-3">
                <input
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="Enter your email"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D5D2C8] text-xs"
                />
                <button type="submit" disabled={forgotLoading} className="hc-btn-primary w-full py-2.5">
                  <Send className="w-4 h-4" />
                  <span>Send Code</span>
                </button>
              </form>
            )}

            {forgotStep === 'reset' && (
              <form onSubmit={handleForgotReset} className="space-y-3">
                <input
                  type="text"
                  required
                  value={forgotCode}
                  onChange={(e) => setForgotCode(e.target.value)}
                  placeholder="6-digit code"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D5D2C8] text-xs font-mono text-center"
                />
                <div className="relative">
                  <input
                    type={showResetPassword ? 'text' : 'password'}
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password"
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-[#D5D2C8] text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPassword(!showResetPassword)}
                    className="absolute right-3 top-2.5 text-[#707872]"
                  >
                    {showResetPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <button type="submit" disabled={forgotLoading} className="hc-btn-primary w-full py-2.5">
                  <Check className="w-4 h-4" />
                  <span>Set New Password</span>
                </button>
              </form>
            )}

            {forgotStep === 'done' && (
              <button type="button" onClick={() => setForgotModalOpen(false)} className="hc-btn-primary w-full py-2.5">
                Back to Sign In
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
