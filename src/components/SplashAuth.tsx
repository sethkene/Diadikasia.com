import React, { useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { isSupabaseConfigured, supabaseConfigError } from '../lib/supabase';
import {
  requestPasswordReset,
  resendSignupOtp,
  signInWithOAuthProvider,
  signInWithSupabase,
  signUpWithSupabase,
  updatePasswordForRecoverySession,
  verifyRecoveryOtpAndSetPassword,
  verifySignupOtp,
  type OAuthProviderId,
} from '../services/auth';
import type { AuthMode, ScreenMode, UserProfile } from '../types';
import { Splash } from './Splash';

export interface AuthNotice {
  error?: string;
  info?: string;
  recoverySession?: boolean;
}

interface SplashAuthProps {
  screen: Exclude<ScreenMode, 'app'>;
  authMode: AuthMode;
  initialNotice?: AuthNotice;
  onContinueFromSplash: () => void;
  onChangeAuthMode: (mode: AuthMode) => void;
  onAuthenticate: (user: UserProfile, isSignup: boolean) => void;
  onToast: (msg: string) => void;
}

export const SplashAuth: React.FC<SplashAuthProps> = ({
  screen,
  authMode,
  initialNotice,
  onContinueFromSplash,
  onChangeAuthMode,
  onAuthenticate,
  onToast,
}) => {
  const [forgotMode, setForgotMode] = useState(false);
  const [otpStep, setOtpStep] = useState(false);
  const [recoveryLinkMode, setRecoveryLinkMode] = useState(false);
  const [signupOtpStep, setSignupOtpStep] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [signupOtpCode, setSignupOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [oauthBusy, setOauthBusy] = useState<OAuthProviderId | null>(null);

  useEffect(() => {
    if (!initialNotice) return;
    if (initialNotice.recoverySession) {
      setForgotMode(true);
      setRecoveryLinkMode(true);
      setOtpStep(false);
      setSignupOtpStep(false);
    }
    if (initialNotice.error) {
      setError(initialNotice.error);
      setInfoMsg('');
    } else if (initialNotice.info) {
      setInfoMsg(initialNotice.info);
      setError('');
    }
  }, [initialNotice]);

  if (screen === 'splash') {
    return <Splash />;
  }

  const handleOAuthContinue = async (provider: OAuthProviderId) => {
    if (isSubmitting || oauthBusy) return;
    if (!isSupabaseConfigured) {
      setError(supabaseConfigError);
      return;
    }

    setError('');
    setInfoMsg('');
    setOauthBusy(provider);
    let redirected = false;
    try {
      const res = await signInWithOAuthProvider(provider);
      if (res.redirected) {
        redirected = true;
        return;
      }
      if (res.error) {
        setError(res.error);
        return;
      }
      if (res.user) {
        onAuthenticate(res.user, authMode === 'up');
      }
    } finally {
      if (!redirected) {
        setOauthBusy(null);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || oauthBusy) return;

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }

    if (!isSupabaseConfigured) {
      setError(supabaseConfigError);
      return;
    }

    if (signupOtpStep) {
      if (!signupOtpCode.trim()) {
        setError('Enter the confirmation code from your email.');
        return;
      }
      setError('');
      setIsSubmitting(true);
      try {
        const res = await verifySignupOtp(cleanEmail, signupOtpCode);
        if (res.error) {
          setError(res.error);
          return;
        }
        if (res.user) {
          setSignupOtpStep(false);
          setSignupOtpCode('');
          onAuthenticate(res.user, true);
        }
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (!password) {
      setError('Enter your password.');
      return;
    }
    if (authMode === 'up' && password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (authMode === 'up' && !name.trim()) {
      setError('Enter your full name.');
      return;
    }
    setError('');
    setInfoMsg('');

    setIsSubmitting(true);
    try {
      if (authMode === 'up') {
        const result = await signUpWithSupabase(
          name.trim(),
          cleanEmail,
          password,
        );
        if (result.error) {
          setError(result.error);
          return;
        }
        if (result.needsEmailConfirmation) {
          try {
            localStorage.setItem('diadikasia_has_account_v1', '1');
          } catch {
            // ignore storage errors
          }
          setSignupOtpStep(true);
          setInfoMsg(
            `Account created! We sent a confirmation link to ${cleanEmail}. Click that link in your email to confirm your account, or enter a 6-digit code below if included.`,
          );
          return;
        }
        if (result.user) {
          onAuthenticate(result.user, true);
        }
      } else {
        const result = await signInWithSupabase(cleanEmail, password);
        if (result.needsEmailConfirmation) {
          setSignupOtpStep(true);
          setInfoMsg(
            result.error ||
              'Your email is not confirmed yet. Click the confirmation link sent to your email or resend it below.',
          );
          return;
        }
        if (result.error) {
          setError(result.error);
          return;
        }
        if (result.user) {
          onAuthenticate(result.user, false);
        }
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendSignupOtp = async () => {
    if (isSubmitting) return;
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    setError('');
    setIsSubmitting(true);
    try {
      const res = await resendSignupOtp(cleanEmail);
      if (res.error) {
        setError(res.error);
        return;
      }
      setInfoMsg(
        `A fresh confirmation email has been sent to ${cleanEmail}. Check your inbox and spam folder.`,
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!isSupabaseConfigured) {
      setError(supabaseConfigError);
      return;
    }

    if (recoveryLinkMode) {
      if (newPassword.length < 6) {
        setError('New password must be at least 6 characters.');
        return;
      }
      setError('');
      setInfoMsg('');
      setIsSubmitting(true);
      try {
        const res = await updatePasswordForRecoverySession(newPassword);
        if (res.error) {
          setError(res.error);
          return;
        }
        setForgotMode(false);
        setRecoveryLinkMode(false);
        setOtpStep(false);
        setNewPassword('');
        onToast('Password updated. Welcome back.');
        if (res.user) {
          onAuthenticate(res.user, false);
        }
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const cleanReset = resetEmail.trim().toLowerCase();
    if (!cleanReset || !cleanReset.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    setError('');
    setInfoMsg('');

    setIsSubmitting(true);
    try {
      if (!otpStep) {
        const res = await requestPasswordReset(cleanReset);
        if (res.error) {
          setError(res.error);
          return;
        }
        setOtpStep(true);
        setInfoMsg(
          'If that email has an account, check your inbox for a recovery link or 6-digit code.',
        );
      } else {
        if (!otpCode.trim()) {
          setError('Enter the recovery code from your email.');
          return;
        }
        if (newPassword.length < 6) {
          setError('New password must be at least 6 characters.');
          return;
        }
        const res = await verifyRecoveryOtpAndSetPassword(
          cleanReset,
          otpCode,
          newPassword,
        );
        if (res.error) {
          setError(res.error);
          return;
        }
        setForgotMode(false);
        setOtpStep(false);
        setOtpCode('');
        setNewPassword('');
        setResetEmail('');
        onToast('Password updated. Welcome back.');
        if (res.user) {
          onAuthenticate(res.user, false);
        }
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative z-10 min-h-screen flex flex-col items-center justify-center px-4 py-10">
      <div className="mb-5 flex items-center justify-center">
        <svg
          width={52}
          height={67}
          viewBox="-8 -8 264 336"
          fill="none"
          role="img"
          aria-label="Diadikasia"
          className="drop-shadow-[0_8px_22px_rgba(4,20,38,0.45)]"
        >
          <defs>
            <linearGradient id="auth-shield-g" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#1e5fb4" />
              <stop offset="1" stopColor="#19a9b8" />
            </linearGradient>
          </defs>
          <path
            d="M124 0 L248 31 V156 C248 235 190 290 124 320 C58 290 0 235 0 156 V31 Z"
            fill="url(#auth-shield-g)"
            stroke="#ffffff"
            strokeWidth={10}
            strokeLinejoin="round"
          />
          <path
            d="M131 31 H157 V57 H183 V83 H157 V110 H131 V83 H104 V57 H131 Z"
            fill="#fff"
          />
          <g
            stroke="#fff"
            strokeWidth={9}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M56 115 V136 C56 162 72 186 96 199 C116 218 150 228 176 218 C196 210 208 194 213 180" />
            <path d="M107 115 V150" />
            <circle cx="218" cy="168" r="12" />
            <path
              d="M146 205 C128 192 108 178 104 160 C101 146 112 136 124 137 C134 138 142 144 146 152 C150 144 158 138 168 137 C181 136 192 147 189 162 C185 179 164 192 146 205 Z"
              fill="#e5213f"
            />
          </g>
        </svg>
      </div>

      <div className="w-full max-w-md auth-glass-card p-5 sm:p-7">
        <div className="flex items-center gap-2.5">
          <span
            className="font-display font-extrabold tracking-tight whitespace-nowrap shrink-0 auth-text-legible"
            style={{ fontSize: '24px' }}
          >
            <span className="text-white">Diadik</span>
            <span className="text-cyan-300">asia</span>
          </span>
        </div>

        {forgotMode ? (
          <form onSubmit={handleResetSubmit} className="mt-5">
            <h1 className="text-2xl font-extrabold text-white auth-text-legible">
              {recoveryLinkMode ? 'Set a new password' : 'Reset your password'}
            </h1>
            <p className="text-sm font-bold text-white auth-text-legible mt-1">
              {recoveryLinkMode
                ? 'Choose a new password for your Diadikasia account.'
                : otpStep
                ? 'Enter the code from your email and choose a new password.'
                : 'Enter your email and we’ll send a reset link or code.'}
            </p>

            {recoveryLinkMode ? (
              <>
                <label
                  htmlFor="reset-link-new-password"
                  className="block text-xs font-extrabold tracking-wide text-white auth-text-legible mt-5 mb-1.5"
                >
                  New password
                </label>
                <div className="relative">
                  <input
                    id="reset-link-new-password"
                    type={showNewPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    className="auth-glass-input w-full border-2 border-white/65 bg-slate-950/20 text-white font-bold placeholder:text-white/80 rounded-xl pl-3.5 pr-11 py-2.5 min-h-[44px] text-sm focus:outline-none focus:bg-slate-950/40 focus:border-cyan-300 focus:ring-2 focus:ring-cyan-300/60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showNewPassword}
                    className="absolute inset-y-0 right-0 flex items-center justify-center px-3 text-white hover:text-cyan-200 focus:outline-none focus:text-cyan-300"
                  >
                    {showNewPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </>
            ) : (
              <>
                <label
                  htmlFor="reset-email"
                  className="block text-xs font-extrabold tracking-wide text-white auth-text-legible mt-5 mb-1.5"
                >
                  Email
                </label>
                <input
                  id="reset-email"
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="auth-glass-input w-full border-2 border-white/65 bg-slate-950/20 text-white font-bold placeholder:text-white/80 rounded-xl px-3.5 py-2.5 min-h-[44px] text-sm focus:outline-none focus:bg-slate-950/40 focus:border-cyan-300 focus:ring-2 focus:ring-cyan-300/60"
                />

                {otpStep && isSupabaseConfigured && (
                  <>
                    <label
                      htmlFor="reset-otp"
                      className="block text-xs font-extrabold tracking-wide text-white auth-text-legible mt-4 mb-1.5"
                    >
                      Recovery code
                    </label>
                    <input
                      id="reset-otp"
                      type="text"
                      inputMode="numeric"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="6-digit code"
                      className="auth-glass-input w-full border-2 border-white/65 bg-slate-950/20 text-white font-bold placeholder:text-white/80 rounded-xl px-3.5 py-2.5 min-h-[44px] text-sm focus:outline-none focus:bg-slate-950/40 focus:border-cyan-300 focus:ring-2 focus:ring-cyan-300/60"
                    />

                    <label
                      htmlFor="reset-new-password"
                      className="block text-xs font-extrabold tracking-wide text-white auth-text-legible mt-4 mb-1.5"
                    >
                      New password
                    </label>
                    <div className="relative">
                      <input
                        id="reset-new-password"
                        type={showNewPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="••••••••"
                        className="auth-glass-input w-full border-2 border-white/65 bg-slate-950/20 text-white font-bold placeholder:text-white/80 rounded-xl pl-3.5 pr-11 py-2.5 min-h-[44px] text-sm focus:outline-none focus:bg-slate-950/40 focus:border-cyan-300 focus:ring-2 focus:ring-cyan-300/60"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword((prev) => !prev)}
                        aria-label={
                          showNewPassword ? 'Hide password' : 'Show password'
                        }
                        aria-pressed={showNewPassword}
                        className="absolute inset-y-0 right-0 flex items-center justify-center px-3 text-white hover:text-cyan-200 focus:outline-none focus:text-cyan-300"
                      >
                        {showNewPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </>
                )}
              </>
            )}

            {infoMsg && (
              <p
                className="text-xs font-bold text-cyan-100 bg-cyan-950/75 border border-cyan-300/50 rounded-xl px-3 py-2 mt-3"
                role="status"
              >
                {infoMsg}
              </p>
            )}

            {error && (
              <p
                className="text-xs font-bold text-rose-100 bg-rose-950/80 border border-rose-300/50 rounded-xl px-3 py-2 mt-2.5"
                role="alert"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full mt-5 bg-gradient-to-r from-[#1e5fb4] to-[#19a9b8] hover:brightness-110 active:brightness-95 disabled:opacity-60 text-white font-extrabold rounded-xl py-3 min-h-[46px] text-sm shadow-lg border border-white/30 transition-all"
            >
              {isSubmitting
                ? 'Please wait…'
                : recoveryLinkMode || otpStep
                ? 'Update password'
                : 'Send reset email'}
            </button>

            <div className="mt-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setForgotMode(false);
                  setRecoveryLinkMode(false);
                  setOtpStep(false);
                  setShowNewPassword(false);
                  setError('');
                  setInfoMsg('');
                }}
                className="text-sm font-extrabold text-cyan-200 hover:text-white auth-text-legible py-2"
              >
                Back to sign in
              </button>

              {isSupabaseConfigured && !otpStep && !recoveryLinkMode && (
                <button
                  type="button"
                  onClick={() => {
                    setOtpStep(true);
                    setError('');
                  }}
                  className="text-xs font-extrabold text-white hover:text-cyan-200 auth-text-legible py-2"
                >
                  I have a code
                </button>
              )}
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5">
            <h1 className="text-2xl font-extrabold text-white auth-text-legible">
              {signupOtpStep
                ? 'Confirm your email'
                : authMode === 'up'
                ? 'Create your account'
                : 'Welcome back'}
            </h1>
            <p className="text-sm font-bold text-white auth-text-legible mt-1">
              Learn clinical procedures from instructors across Africa, Europe
              and Asia.
            </p>

            <div className="grid grid-cols-2 bg-slate-950/25 border-2 border-white/45 rounded-xl p-1 gap-1 mt-5">
              <button
                type="button"
                onClick={() => {
                  onChangeAuthMode('in');
                  setSignupOtpStep(false);
                  setSignupOtpCode('');
                  setShowPassword(false);
                  setError('');
                  setInfoMsg('');
                }}
                className={`py-2 rounded-lg text-sm transition-colors min-h-[40px] auth-text-legible ${
                  authMode === 'in' && !signupOtpStep
                    ? 'bg-slate-950/45 border border-white/60 text-white font-extrabold'
                    : 'text-white font-bold hover:bg-white/10'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeAuthMode('up');
                  setSignupOtpStep(false);
                  setSignupOtpCode('');
                  setShowPassword(false);
                  setError('');
                  setInfoMsg('');
                }}
                className={`py-2 rounded-lg text-sm transition-colors min-h-[40px] auth-text-legible ${
                  authMode === 'up' || signupOtpStep
                    ? 'bg-slate-950/45 border border-white/60 text-white font-extrabold'
                    : 'text-white font-bold hover:bg-white/10'
                }`}
              >
                Create account
              </button>
            </div>

            {signupOtpStep ? (
              <div>
                <p className="text-xs font-bold text-white auth-text-legible mt-4">
                  Open the confirmation link in your email to activate your
                  account and continue automatically.
                </p>
                <label
                  htmlFor="signup-otp"
                  className="block text-xs font-extrabold tracking-wide text-white auth-text-legible mt-3 mb-1.5"
                >
                  Verification code (optional)
                </label>
                <input
                  id="signup-otp"
                  type="text"
                  inputMode="numeric"
                  value={signupOtpCode}
                  onChange={(e) => setSignupOtpCode(e.target.value)}
                  placeholder="6-digit code (if provided)"
                  className="auth-glass-input w-full border-2 border-white/65 bg-slate-950/20 text-white font-bold placeholder:text-white/80 rounded-xl px-3.5 py-2.5 min-h-[44px] text-sm focus:outline-none focus:bg-slate-950/40 focus:border-cyan-300 focus:ring-2 focus:ring-cyan-300/60"
                />
              </div>
            ) : (
              <>
                {authMode === 'up' && (
                  <div>
                    <label
                      htmlFor="auth-name"
                      className="block text-xs font-extrabold tracking-wide text-white auth-text-legible mt-4 mb-1.5"
                    >
                      Full name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Chidi Okafor"
                      className="auth-glass-input w-full border-2 border-white/65 bg-slate-950/20 text-white font-bold placeholder:text-white/80 rounded-xl px-3.5 py-2.5 min-h-[44px] text-sm focus:outline-none focus:bg-slate-950/40 focus:border-cyan-300 focus:ring-2 focus:ring-cyan-300/60"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-xs font-extrabold tracking-wide text-white auth-text-legible mt-4 mb-1.5"
                  >
                    Email
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="auth-glass-input w-full border-2 border-white/65 bg-slate-950/20 text-white font-bold placeholder:text-white/80 rounded-xl px-3.5 py-2.5 min-h-[44px] text-sm focus:outline-none focus:bg-slate-950/40 focus:border-cyan-300 focus:ring-2 focus:ring-cyan-300/60"
                  />
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-extrabold tracking-wide text-white auth-text-legible mt-4 mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={
                        authMode === 'up' ? 'new-password' : 'current-password'
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="auth-glass-input w-full border-2 border-white/65 bg-slate-950/20 text-white font-bold placeholder:text-white/80 rounded-xl pl-3.5 pr-11 py-2.5 min-h-[44px] text-sm focus:outline-none focus:bg-slate-950/40 focus:border-cyan-300 focus:ring-2 focus:ring-cyan-300/60"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword ? 'Hide password' : 'Show password'
                      }
                      aria-pressed={showPassword}
                      className="absolute inset-y-0 right-0 flex items-center justify-center px-3 text-white hover:text-cyan-200 focus:outline-none focus:text-cyan-300"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {authMode === 'up' && (
                  <p className="text-xs font-bold text-white auth-text-legible mt-3">
                    All new accounts start as a standard profile. Clinical
                    instructors can apply for verification inside Profile after
                    signing in.
                  </p>
                )}
              </>
            )}

            {infoMsg && (
              <p
                className="text-xs font-bold text-cyan-100 bg-cyan-950/75 border border-cyan-300/50 rounded-xl px-3 py-2 mt-3"
                role="status"
              >
                {infoMsg}
              </p>
            )}

            {error && (
              <p
                className="text-xs font-bold text-rose-100 bg-rose-950/80 border border-rose-300/50 rounded-xl px-3 py-2 mt-2.5"
                role="alert"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={isSubmitting || oauthBusy !== null}
              className="w-full mt-5 bg-gradient-to-r from-[#1e5fb4] to-[#19a9b8] hover:brightness-110 active:brightness-95 disabled:opacity-60 text-white font-extrabold rounded-xl py-3 min-h-[46px] text-sm shadow-lg border border-white/30 transition-all"
            >
              {isSubmitting
                ? 'Please wait…'
                : signupOtpStep
                ? 'Verify & continue'
                : authMode === 'up'
                ? 'Create account'
                : 'Sign in'}
            </button>

            {signupOtpStep ? (
              <div className="mt-2.5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSignupOtpStep(false);
                    setSignupOtpCode('');
                    onChangeAuthMode('in');
                    setError('');
                    setInfoMsg('');
                  }}
                  className="text-sm font-extrabold text-cyan-200 hover:text-white auth-text-legible py-2"
                >
                  Already confirmed via link? Sign in
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleResendSignupOtp}
                  className="text-xs font-extrabold text-white hover:text-cyan-200 auth-text-legible disabled:opacity-50 py-2"
                >
                  Resend confirmation email
                </button>
              </div>
            ) : (
              <>
                {authMode === 'in' && (
                  <button
                    type="button"
                    disabled={isSubmitting || oauthBusy !== null}
                    onClick={() => {
                      setForgotMode(true);
                      setOtpStep(false);
                      if (!resetEmail && email) setResetEmail(email);
                      setError('');
                      setInfoMsg('');
                    }}
                    className="mt-2.5 text-sm font-extrabold text-cyan-200 hover:text-white auth-text-legible disabled:opacity-50 py-2"
                  >
                    Forgot password?
                  </button>
                )}

                <div className="flex items-center gap-3 my-4">
                  <span className="h-px flex-1 bg-white/40" aria-hidden="true" />
                  <span className="text-xs font-extrabold text-white/95 auth-text-legible">
                    or continue with
                  </span>
                  <span className="h-px flex-1 bg-white/40" aria-hidden="true" />
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={isSubmitting || oauthBusy !== null}
                    onClick={() => void handleOAuthContinue('google')}
                    className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl bg-white/95 hover:bg-white active:scale-[0.99] disabled:opacity-60 text-slate-900 font-bold text-sm py-2.5 px-4 min-h-[46px] border border-white shadow-md transition-all"
                  >
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                      className="shrink-0"
                    >
                      <path
                        fill="#4285F4"
                        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3c-1.07.72-2.45 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.25v3.1A12 12 0 0 0 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.25 14.27a7.21 7.21 0 0 1 0-4.54v-3.1H1.25a12 12 0 0 0 0 10.74l4-3.1Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.77c1.76 0 3.35.61 4.6 1.8l3.45-3.45C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.25 6.63l4 3.1C6.2 6.89 8.86 4.77 12 4.77Z"
                      />
                    </svg>
                    <span>
                      {oauthBusy === 'google'
                        ? 'Connecting to Google…'
                        : 'Continue with Google'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isSubmitting || oauthBusy !== null}
                    onClick={() => void handleOAuthContinue('apple')}
                    className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl bg-slate-950/90 hover:bg-slate-950 active:scale-[0.99] disabled:opacity-60 text-white font-bold text-sm py-2.5 px-4 min-h-[46px] border border-white/35 shadow-md transition-all"
                  >
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      aria-hidden="true"
                      className="shrink-0"
                    >
                      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43Zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45Z" />
                    </svg>
                    <span>
                      {oauthBusy === 'apple'
                        ? 'Connecting to Apple…'
                        : 'Continue with Apple'}
                    </span>
                  </button>
                </div>
              </>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
