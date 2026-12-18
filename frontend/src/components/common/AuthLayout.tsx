import React from 'react';
import { ArrowLeft, LockKeyhole, ShieldCheck } from 'lucide-react';
import { WassaaLogo } from './WassaaLogo';
import { LEGAL_LINKS, LEGAL_LINK_PROPS } from '../../constants/legal';

interface AuthLayoutProps {
  onBack: () => void;
  children: React.ReactNode;
}

/**
 * Shared dark editorial shell for the sign-up and sign-in steps. Keeps the
 * homepage's film, palette and serif display type while leaving the form on a
 * warm, high-contrast card.
 */
export const AuthLayout: React.FC<AuthLayoutProps> = ({ onBack, children }) => (
  <div className="relative min-h-[100dvh] bg-[#0C0A08] text-white lg:grid lg:grid-cols-[minmax(0,0.94fr)_minmax(0,1.06fr)]">
    {/* Desktop visual panel */}
    <aside className="relative hidden min-h-[100dvh] overflow-hidden lg:block">
      <img
        src="/media/auth-visual.jpg"
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover object-[50%_30%]"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090706] via-[#090706]/20 to-[#090706]/55" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_35%,rgba(7,5,4,0.55)_100%)]" />
      <div className="hero-grain pointer-events-none absolute inset-0 opacity-35" />

      <div className="relative z-10 flex h-full flex-col justify-between p-10 xl:p-14">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex w-fit items-center gap-2 rounded-full border border-white/15 bg-black/25 px-4 py-2 text-[0.72rem] font-semibold tracking-[0.08em] text-white/85 backdrop-blur-md transition-colors hover:bg-black/40"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>

        <div className="max-w-[30rem]">
          <WassaaLogo size="lg" variant="light" showTagline={false} />
          <p className="mt-8 font-['Cormorant_Garamond',serif] text-[2.6rem] leading-[1.02] text-white xl:text-[3.1rem]">
            Real chemistry.
            <br />
            <span className="italic text-[#F0C9A9]">No performance.</span>
          </p>
          <p className="mt-4 max-w-[24rem] text-[0.95rem] leading-relaxed text-white/70">
            A private community for military, uniformed and civilian professionals who are ready for something real.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[0.74rem] font-medium text-white/65">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-[#E8B49B]" />
            ID verification available
          </span>
          <span className="inline-flex items-center gap-1.5">
            <LockKeyhole className="h-3.5 w-3.5 text-[#E8B49B]" />
            Private by design
          </span>
        </div>
      </div>
    </aside>

    {/* Form panel */}
    <main className="relative flex min-h-[100dvh] flex-col bg-[#0E0C0A]">
      {/* Phone header visual */}
      <div className="relative h-[23dvh] min-h-[150px] max-h-[220px] shrink-0 overflow-hidden lg:hidden">
        <img
          src="/media/auth-visual.jpg"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover object-[50%_28%]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0E0C0A] via-[#0E0C0A]/15 to-black/45" />
        <div className="hero-grain pointer-events-none absolute inset-0 opacity-30" />

        <div className="relative z-10 flex items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))]">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/30 text-white backdrop-blur-md"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
          </button>
          <WassaaLogo size="sm" variant="light" showTagline={false} />
          <span className="h-11 w-11" aria-hidden="true" />
        </div>
      </div>

      <div className="relative flex flex-1 flex-col items-center px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] lg:justify-center lg:px-10 lg:py-12">
        <div className="auth-light -mt-8 w-full max-w-[29rem] rounded-[1.75rem] border border-white/10 bg-[#FBF8F3] p-5 text-[#1A1816] shadow-[0_35px_90px_-25px_rgba(0,0,0,0.85)] sm:p-8 lg:mt-0">
          {children}
        </div>

        <div className="mt-4 flex w-full max-w-[29rem] flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[0.68rem] text-white/55">
          <span className="font-['Space_Mono',monospace] uppercase tracking-[0.14em]">18+</span>
          <a href={LEGAL_LINKS.terms.href} {...LEGAL_LINK_PROPS} className="transition-colors hover:text-white/85">
            Terms
          </a>
          <a href={LEGAL_LINKS.privacy.href} {...LEGAL_LINK_PROPS} className="transition-colors hover:text-white/75">
            Privacy
          </a>
          <a
            href={LEGAL_LINKS.automatedProfiles.href}
            {...LEGAL_LINK_PROPS}
            className="transition-colors hover:text-white/75"
          >
            How profiles work
          </a>
        </div>
      </div>
    </main>
  </div>
);
