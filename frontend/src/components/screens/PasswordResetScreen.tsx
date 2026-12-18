import React, { useEffect, useState } from 'react';
import { Check, Eye, EyeOff, Loader2, Lock, Mail, MailCheck, ShieldCheck } from 'lucide-react';
import {
  ensureRecoverySession,
  requestPasswordReset,
  updatePassword,
} from '../../services/supabase-auth';

interface PasswordResetScreenProps {
  /** `request` asks for an email; `recovery` chooses the new password from a valid link. */
  mode: 'request' | 'recovery';
  initialError?: string | null;
  onBack: () => void;
  onRestartRequest: () => void;
  onComplete: () => void | Promise<void>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;
const MIN_PASSWORD = 8;

function requestErrorMessage(raw: string): string {
  if (/rate|limit|too many/i.test(raw)) return 'Too many requests. Wait a minute and try again.';
  if (/invalid.*email|unable to validate email|email address/i.test(raw)) return 'Enter a valid email address.';
  return raw;
}

function updateErrorMessage(raw: string): string {
  if (/should be different|same.*old|same.*current/i.test(raw)) {
    return 'Choose a password different from your current one.';
  }
  if (/expired|invalid.*token|invalid.*jwt|session/i.test(raw)) {
    return 'This reset link has expired. Request a new one.';
  }
  if (/weak|at least/i.test(raw)) return `Your password needs at least ${MIN_PASSWORD} characters.`;
  return raw;
}

export const PasswordResetScreen: React.FC<PasswordResetScreenProps> = ({
  mode,
  initialError,
  onBack,
  onRestartRequest,
  onComplete,
}) => {
  const isRecovery = mode === 'recovery';

  // Request-link state
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  // New-password state
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [preparing, setPreparing] = useState(isRecovery);
  const [recoveryReady, setRecoveryReady] = useState(!isRecovery);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(isRecovery ? null : initialError || null);

  const trimmedEmail = email.trim().toLowerCase();
  const emailValid = EMAIL_PATTERN.test(trimmedEmail);
  const passwordValid = password.length >= MIN_PASSWORD;
  const confirmValid = confirm.length > 0 && confirm === password;

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    if (!isRecovery) return;
    let active = true;
    ensureRecoverySession()
      .then(() => {
        if (!active) return;
        setRecoveryReady(true);
        setPreparing(false);
      })
      .catch((err) => {
        if (!active) return;
        setRecoveryReady(false);
        setPreparing(false);
        setError(err instanceof Error ? err.message : 'This reset link is invalid or has expired. Request a new one.');
      });
    return () => { active = false; };
  }, [isRecovery]);

  const handleRequest = async () => {
    if (busy) return;
    if (!emailValid) {
      setError('Enter a valid email address.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await requestPasswordReset(trimmedEmail);
      setSent(true);
      setCooldown(60);
    } catch (err) {
      setError(requestErrorMessage(err instanceof Error ? err.message : 'We could not send a reset link right now. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const handleUpdate = async () => {
    if (busy) return;
    if (!passwordValid) {
      setError(`Your password needs at least ${MIN_PASSWORD} characters.`);
      return;
    }
    if (!confirmValid) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await updatePassword(password);
      await onComplete();
    } catch (err) {
      setError(updateErrorMessage(err instanceof Error ? err.message : 'Could not update your password. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const passwordField = (
    id: string,
    labelText: string,
    value: string,
    onValue: (next: string) => void,
    autoComplete: string,
    placeholder: string,
    onEnter: () => void
  ) => (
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
          onKeyDown={(event) => { if (event.key === 'Enter') onEnter(); }}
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

  const errorAlert = error ? (
    <div
      role="alert"
      className="mt-5 rounded-xl border border-[#E8D5CD] bg-[#FDF2EE] p-3.5 text-[0.85rem] font-medium leading-relaxed text-[#9B2C2C]"
    >
      {error}
    </div>
  ) : null;

  if (isRecovery) {
    if (preparing) {
      return (
        <div className="flex flex-col items-center py-10 text-center" role="status" aria-live="polite">
          <Loader2 className="h-6 w-6 animate-spin text-[#B85A3C]" />
          <p className="mt-3 text-[0.85rem] text-[#6B665F]">Checking your reset link...</p>
        </div>
      );
    }

    if (!recoveryReady) {
      return (
        <div>
          <div className="text-center">
            <h1 className="font-['Cormorant_Garamond',serif] text-[2.15rem] leading-[1.08] font-semibold tracking-[-0.01em] text-[#1A1816]">
              Reset link unavailable
            </h1>
            <p className="mt-2.5 text-[0.9rem] leading-relaxed text-[#6B665F]">
              Password reset links are single-use and expire after a short time.
            </p>
          </div>
          {errorAlert}
          <div className="mt-6 space-y-4">
            <button type="button" onClick={onRestartRequest} className="btn btn-primary btn-block">
              Request a new link
            </button>
            <button
              type="button"
              onClick={onBack}
              className="block mx-auto px-1 text-[0.8rem] font-medium text-[#6B665F] underline underline-offset-2 transition-colors hover:text-[#1A1816]"
            >
              Back to sign in
            </button>
          </div>
        </div>
      );
    }

    return (
      <div>
        <div className="text-center">
          <h1 className="font-['Cormorant_Garamond',serif] text-[2.15rem] leading-[1.08] font-semibold tracking-[-0.01em] text-[#1A1816]">
            Choose a new password
          </h1>
          <p className="mt-2.5 text-[0.9rem] leading-relaxed text-[#6B665F]">
            Use at least {MIN_PASSWORD} characters. You will be signed in once it is saved.
          </p>
        </div>

        {errorAlert}

        <div className="mt-6 space-y-4">
          {passwordField(
            'wassaa-new-password',
            'New password',
            password,
            setPassword,
            'new-password',
            'Create a new password',
            () => { if (confirmValid) void handleUpdate(); }
          )}
          {passwordValid && (
            <p className="-mt-1 flex items-center gap-1.5 text-[0.74rem] text-[#2C6B56]">
              <Check className="h-3.5 w-3.5" /> At least {MIN_PASSWORD} characters
            </p>
          )}
          {!passwordValid && password.length > 0 && (
            <p className="-mt-1 text-[0.74rem] text-[#9C958D]">{MIN_PASSWORD} characters minimum</p>
          )}

          {passwordField(
            'wassaa-confirm-password',
            'Confirm new password',
            confirm,
            setConfirm,
            'new-password',
            'Repeat your new password',
            () => { if (passwordValid && confirmValid) void handleUpdate(); }
          )}
          {confirm.length > 0 && !confirmValid && (
            <p className="-mt-1 text-[0.74rem] text-[#9B2C2C]">Passwords don't match yet.</p>
          )}

          <button
            type="button"
            onClick={() => void handleUpdate()}
            disabled={busy || !passwordValid || !confirmValid}
            className="btn btn-primary btn-block"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {busy ? 'Updating password...' : 'Update password'}
          </button>

          <p className="flex items-start gap-2 text-[0.78rem] leading-relaxed text-[#6B665F]">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2C6B56]" />
            Your password is stored securely and never shown to other members.
          </p>

          {error && /expired|invalid/i.test(error) && (
            <button
              type="button"
              onClick={onRestartRequest}
              className="block mx-auto px-1 text-[0.8rem] font-medium text-[#B85A3C] underline underline-offset-2 transition-colors hover:text-[#A04E33]"
            >
              Request a new reset link
            </button>
          )}

          <div className="border-t border-[#E8E0D5] pt-4 text-center">
            <button
              type="button"
              onClick={onBack}
              className="px-1 text-[0.8rem] font-medium text-[#6B665F] underline underline-offset-2 transition-colors hover:text-[#1A1816]"
            >
              Cancel and return to sign in
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="text-center">
        <h1 className="font-['Cormorant_Garamond',serif] text-[2.15rem] leading-[1.08] font-semibold tracking-[-0.01em] text-[#1A1816]">
          {sent ? 'Check your inbox' : 'Reset your password'}
        </h1>
        <p className="mt-2.5 text-[0.9rem] leading-relaxed text-[#6B665F]">
          {sent
            ? 'A secure link is on its way so you can choose a new password.'
            : "Enter your email and we'll send you a secure link to reset it."}
        </p>
      </div>

      {sent ? (
        <div className="mt-6 space-y-4">
          <div className="rounded-2xl border border-[#D9E6DE] bg-[#F2F7F4] p-4">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[#2C6B56]">
                <MailCheck className="h-4.5 w-4.5" />
              </span>
              <div className="text-[0.9rem] leading-relaxed text-[#1A1816]">
                <p className="font-semibold">If an account exists for this email</p>
                <p className="mt-1 text-[0.82rem] text-[#6B665F]">
                  We sent a password reset link to <span className="font-semibold text-[#1A1816]">{trimmedEmail}</span>.
                  Open it to choose a new password. Check spam if it has not arrived.
                </p>
              </div>
            </div>
          </div>
          <p className="text-center text-[0.78rem] leading-relaxed text-[#6B665F]">
            The link can only be used once and expires shortly.
          </p>
          <button
            type="button"
            onClick={() => void handleRequest()}
            disabled={busy || cooldown > 0}
            className="btn btn-primary btn-block"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {cooldown > 0 ? `Resend in ${cooldown}s` : busy ? 'Sending...' : 'Resend reset link'}
          </button>
          <button
            type="button"
            onClick={() => { setSent(false); setEmail(''); setError(null); }}
            className="block mx-auto px-1 text-[0.8rem] text-[#6B665F] underline underline-offset-2 transition-colors hover:text-[#1A1816]"
          >
            Use a different email
          </button>
          <div className="border-t border-[#E8E0D5] pt-4 text-center">
            <button
              type="button"
              onClick={onBack}
              className="px-1 text-[0.8rem] font-medium text-[#6B665F] underline underline-offset-2 transition-colors hover:text-[#1A1816]"
            >
              Back to sign in
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {errorAlert}
          <div>
            <label htmlFor="wassaa-reset-email" className="field-label">Email address</label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#9C958D]" />
              <input
                id="wassaa-reset-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter') void handleRequest(); }}
                placeholder="you@example.com"
                className="field pl-12 font-medium"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleRequest()}
            disabled={busy || !emailValid}
            className="btn btn-primary btn-block"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {busy ? 'Sending link...' : 'Send reset link'}
          </button>

          <p className="flex items-start gap-2 text-[0.78rem] leading-relaxed text-[#6B665F]">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2C6B56]" />
            For your privacy, we show the same confirmation whether or not an account matches that email.
          </p>

          <div className="border-t border-[#E8E0D5] pt-4 text-center">
            <button
              type="button"
              onClick={onBack}
              className="px-1 text-[0.8rem] font-medium text-[#6B665F] underline underline-offset-2 transition-colors hover:text-[#1A1816]"
            >
              Back to sign in
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
