import React from 'react';
import { ArrowRight, Mail, ShieldCheck } from 'lucide-react';
import { GoogleSignInButton, googleSignInConfigured } from '../common/GoogleSignInButton';
import { LEGAL_LINKS, LEGAL_LINK_PROPS } from '../../constants/legal';

interface SignUpScreenProps {
  onContinueEmail: () => void;
  onLogIn: () => void;
  onGoogleCredential: (credential: string, nonce: string) => void;
  onGoogleError: (message: string) => void;
  googleBusy: boolean;
}

export const SignUpScreen: React.FC<SignUpScreenProps> = ({
  onContinueEmail,
  onLogIn,
  onGoogleCredential,
  onGoogleError,
  googleBusy
}) => (
  <div>
    <div className="text-center">
      <p className="font-['Space_Mono',monospace] text-[0.62rem] uppercase tracking-[0.24em] text-[#B85A3C]">
        Private membership
      </p>
      <h1 className="mt-3 font-['Cormorant_Garamond',serif] text-[2.15rem] leading-[1.08] font-semibold tracking-[-0.01em] text-[#1A1816]">
        Meet someone worth your time.
      </h1>
      <p className="mt-3 text-[0.9rem] leading-relaxed text-[#6B665F]">
        A considered community for military, uniformed and civilian professionals.
      </p>
    </div>

    <div className="mt-6 space-y-3">
      <button type="button" onClick={onContinueEmail} className="btn btn-primary btn-block">
        <Mail className="h-[18px] w-[18px]" />
        Create account with email
        <ArrowRight className="ml-auto h-4 w-4 opacity-80" />
      </button>

      {googleSignInConfigured && (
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

    <p className="mt-4 text-center text-[0.72rem] leading-relaxed text-[#8A837A]">
      By continuing, you agree to our{' '}
      <a
        href={LEGAL_LINKS.terms.href}
        {...LEGAL_LINK_PROPS}
        className="font-semibold text-[#6B665F] underline underline-offset-2 hover:text-[#1A1816]"
      >
        Terms
      </a>{' '}
      and{' '}
      <a
        href={LEGAL_LINKS.privacy.href}
        {...LEGAL_LINK_PROPS}
        className="font-semibold text-[#6B665F] underline underline-offset-2 hover:text-[#1A1816]"
      >
        Privacy Policy
      </a>
      .
    </p>

    <div className="mt-5 flex items-start gap-2.5 rounded-2xl bg-[#F3EDE3] px-4 py-3 text-[0.78rem] leading-relaxed text-[#6B665F]">
      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#2C6B56]" />
      <span>Your email is never shown to other members. You can add identity verification later from Settings.</span>
    </div>

    <div className="mt-6 border-t border-[#E8E0D5] pt-5 text-center">
      <p className="text-sm text-[#6B665F]">
        Already a member?{' '}
        <button
          type="button"
          onClick={onLogIn}
          className="inline-flex items-center px-1 text-[0.9rem] font-semibold text-[#B85A3C] underline underline-offset-2 hover:text-[#A04E33]"
        >
          Sign in
        </button>
      </p>
    </div>
  </div>
);
