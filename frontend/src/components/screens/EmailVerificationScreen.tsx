import React, { useEffect, useState } from 'react';
import { Check, Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck } from 'lucide-react';
import { WassaaApi } from '../../services/api';
import { signInWithPassword, signUpWithPassword } from '../../services/supabase-auth';
import { UserProfile } from '../../types';
import { GoogleSignInButton, googleSignInConfigured } from '../common/GoogleSignInButton';

interface EmailVerificationScreenProps {
  /** `signup` asks for password + confirmation (and emails a link only when confirmation is required); `signin` is password only. */
  mode: 'signup' | 'signin';
  onVerified: (user: UserProfile) => void;
  onGoogleCredential: (credential: string, nonce: string) => void;
  onGoogleError: (message: string) => void;
  googleBusy: boolean;
  onSwitchMode: () => void;
  onForgotPassword: () => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;
const MIN_PASSWORD = 8;

export const EmailVerificationScreen: React.FC<EmailVerificationScreenProps> = ({ mode, onVerified, onGoogleCredential, onGoogleError, googleBusy, onSwitchMode, onForgotPassword }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [sent, setSent] = useState(false); // sign-up: verification link e-mailed
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  const trimmedEmail = email.trim().toLowerCase();
  const emailValid = EMAIL_PATTERN.test(trimmedEmail);
  const passwordValid = password.length >= MIN_PASSWORD;
  const confirmValid = confirm.length > 0 && confirm === password;
  const isSignup = mode === 'signup';

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    setSent(false);
  }, [isSignup]);

  const advance = async () => {
    const user = await WassaaApi.fetchSession();
    if (!user) throw new Error('Signed in, but your profile could not be loaded yet. Try again.');
    onVerified(user);
  };

  const handleSubmit = async () => {
    if (busy) return;
    if (!emailValid) { setError('Enter a valid email address.'); return; }
    if (!passwordValid) { setError(`Your password needs at least ${MIN_PASSWORD} characters.`); return; }
    if (isSignup && !confirmValid) { setError('The two passwords do not match.'); return; }
    setBusy(true);
    setError(null);
    try {
      if (isSignup) {
        const result = await signUpWithPassword(trimmedEmail, password);
        if (result.confirmed) {
          await advance(); // auto-confirm is on: straight into onboarding
        } else {
          setSent(true);
          setCooldown(60);
        }
      } else {
        await signInWithPassword(trimmedEmail, password);
        await advance();
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Something went wrong. Try again.';
      // Supabase rejects unconfirmed accounts at sign-in; nudge to the inbox.
      setError(/confirm/i.test(raw)
        ? 'Your email is not verified yet. Open the verification link we emailed you, or sign up again to resend it.'
        : /already/i.test(raw)
          ? 'That email already has an account. Try signing in with your password.'
          : (/invalid/i.test(raw) && isSignup)
            ? 'That email is already registered. Try signing in instead.'
            : raw);
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (busy || cooldown > 0) return;
    setBusy(true);
    setError(null);
    try {
      await signUpWithPassword(trimmedEmail, password);
      setCooldown(60);
    } catch {
      setError('We could not resend the link right now. Try again in a minute.');
    } finally {
      setBusy(false);
    }
  };

  const passwordField = (id: string, labelText: string, value: string, onValue: (next: string) => void, autoComplete: string, placeholder: string) => (
    <div>
      <label htmlFor={id} className="field-label">{labelText}</label>
      <div className="relative">
        <Lock className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#9C958D]" />
        <input
          id={id}
          type={showPassword ? 'text' : 'password'}
          autoComplete={autoComplete}
          value={value}
          onChange={(event) => onValue(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter' && (!isSignup || confirmValid)) void handleSubmit(); }}
          placeholder={placeholder}
          className="field pl-12 pr-12 font-medium"
        />
        <button
          type="button"
          onClick={() => setShowPassword((visible) => !visible)}
          aria-label={showPassword ? 'Hide password' : 'Show password'}
          className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-2 text-[#9C958D] transition-colors hover:text-[#1A1816]"
        >
          {showPassword ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
        </button>
      </div>
    </div>
  );

  return (
    <div>
      <div className="text-center">
        <h1 className="font-['Cormorant_Garamond',serif] text-[2.15rem] leading-[1.08] font-semibold tracking-[-0.01em] text-[#1A1816]">
          {isSignup ? 'Create your account' : 'Welcome back'}
        </h1>
        <p className="mt-2.5 text-[0.9rem] leading-relaxed text-[#6B665F]">
          {isSignup ? 'Just your email and a password. No phone number needed.' : 'Sign in with the email and password you chose.'}
        </p>
      </div>

      {error && (
        <div className="mt-5 rounded-xl border border-[#E8D5CD] bg-[#FDF2EE] p-3.5 text-[0.85rem] font-medium leading-relaxed text-[#9B2C2C]">
          {error}
        </div>
      )}

      {sent ? (
        <div className="mt-6 space-y-4">
          <div className="rounded-2xl border border-[#D9E6DE] bg-[#F2F7F4] p-4">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[#2C6B56]">
                <Mail className="h-4.5 w-4.5" />
              </span>
              <div className="text-[0.9rem] leading-relaxed text-[#1A1816]">
                <p className="font-semibold">Check your inbox</p>
                <p className="mt-1 text-[0.82rem] text-[#6B665F]">
                  We sent a verification link to <span className="font-semibold text-[#1A1816]">{trimmedEmail}</span>.
                  Tap it to confirm your email and finish setting up your profile.
                </p>
              </div>
            </div>
          </div>
          <p className="text-center text-[0.78rem] leading-relaxed text-[#6B665F]">
            Can't find it? Check spam, or resend below.
          </p>
          <button
            type="button"
            onClick={() => void resend()}
            disabled={busy || cooldown > 0}
            className="btn btn-primary btn-block"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {cooldown > 0 ? `Resend in ${cooldown}s` : busy ? 'Resending...' : 'Resend verification link'}
          </button>
          <button
            type="button"
            onClick={() => { setSent(false); setEmail(''); setPassword(''); setConfirm(''); setError(null); }}
            className="block mx-auto text-[0.8rem] text-[#6B665F] underline underline-offset-2 transition-colors hover:text-[#1A1816]"
          >
            Use a different email
          </button>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          <div>
            <label htmlFor="wassaa-email" className="field-label">Email address</label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#9C958D]" />
              <input
                id="wassaa-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter' && (!isSignup || confirmValid)) void handleSubmit(); }}
                placeholder="you@example.com"
                className="field pl-12 font-medium"
              />
            </div>
          </div>

          {passwordField(
            'wassaa-password',
            'Password',
            password,
            setPassword,
            isSignup ? 'new-password' : 'current-password',
            isSignup ? 'Create a password' : 'Enter your password'
          )}
          {passwordValid && (
            <p className="-mt-1 flex items-center gap-1.5 text-[0.74rem] text-[#2C6B56]">
              <Check className="h-3.5 w-3.5" /> At least {MIN_PASSWORD} characters
            </p>
          )}
          {!passwordValid && password.length > 0 && (
            <p className="-mt-1 text-[0.74rem] text-[#9C958D]">{MIN_PASSWORD} characters minimum</p>
          )}

          {!isSignup && (
            <div className="-mt-2 flex justify-end">
              <button
                type="button"
                onClick={onForgotPassword}
                className="px-1 text-[0.78rem] font-medium text-[#B85A3C] underline underline-offset-2 transition-colors hover:text-[#A04E33]"
              >
                Forgot password?
              </button>
            </div>
          )}

          {isSignup && passwordField('wassaa-confirm', 'Confirm password', confirm, setConfirm, 'new-password', 'Repeat your password')}
          {isSignup && confirm.length > 0 && !confirmValid && (
            <p className="-mt-1 text-[0.74rem] text-[#9B2C2C]">Passwords don't match yet.</p>
          )}

          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={busy || !emailValid || !passwordValid || (isSignup && !confirmValid)}
            className="btn btn-primary btn-block"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {busy ? (isSignup ? 'Creating account...' : 'Signing in...') : isSignup ? 'Sign up' : 'Sign in'}
          </button>

          <p className="flex items-start gap-2 text-[0.78rem] leading-relaxed text-[#6B665F]">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2C6B56]" />
            {isSignup
              ? 'Your email is never shown to other members. You can add identity verification later from Settings.'
              : 'Your email is never shown to other members.'}
          </p>
          {!isSignup && googleSignInConfigured && (
            <>
              <div className="flex items-center gap-3 py-1" aria-hidden="true">
                <span className="h-px flex-1 bg-[#E8E0D5]" />
                <span className="text-[0.7rem] uppercase tracking-[0.14em] text-[#9C958D]">or</span>
                <span className="h-px flex-1 bg-[#E8E0D5]" />
              </div>
              <GoogleSignInButton onCredential={onGoogleCredential} onError={onGoogleError} disabled={googleBusy} />
            </>
          )}
        </div>
      )}

      {!sent && (
        <div className="mt-5 border-t border-[#E8E0D5] pt-4 text-center">
          <p className="text-[0.82rem] text-[#6B665F]">
            {isSignup ? 'Already a member?' : 'New to WASSAA?'}{' '}
            <button
              type="button"
              onClick={onSwitchMode}
              className="inline-flex items-center px-1 font-semibold text-[#B85A3C] underline underline-offset-2 hover:text-[#A04E33]"
            >
              {isSignup ? 'Sign in' : 'Create an account'}
            </button>
          </p>
        </div>
      )}
    </div>
  );
};
