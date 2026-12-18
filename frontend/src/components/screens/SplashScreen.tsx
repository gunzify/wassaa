import React from 'react';
import { ArrowRight, LockKeyhole, ShieldCheck, Sparkles } from 'lucide-react';
import { WassaaLogo } from '../common/WassaaLogo';
import { HeroFilm } from '../common/HeroFilm';
import { LEGAL_LINKS, LEGAL_LINK_PROPS } from '../../constants/legal';

interface SplashScreenProps {
  onCreateAccount: () => void;
  onLogIn: () => void;
}

const reveal = (delay: number): React.CSSProperties => ({
  animation: 'hero-rise 900ms cubic-bezier(0.22, 0.61, 0.36, 1) both',
  animationDelay: `${delay}ms`,
});

export const SplashScreen: React.FC<SplashScreenProps> = ({
  onCreateAccount,
  onLogIn
}) => {
  return (
    <div className="relative min-h-[100dvh] w-full overflow-hidden bg-[#0B0908] text-white">
      {/* Desktop ambience: the same poster, blurred and warmed behind the film. */}
      <div className="pointer-events-none absolute inset-0 hidden lg:block">
        <img
          src="/media/homepage-hero-poster.jpg"
          alt=""
          aria-hidden="true"
          className="h-full w-full scale-110 object-cover opacity-25 saturate-75 blur-3xl"
        />
        <div className="absolute inset-0 bg-[linear-gradient(115deg,#0B0908_0%,rgba(11,9,8,0.95)_44%,rgba(38,24,17,0.72)_100%)]" />
        <div className="absolute -left-40 top-1/3 h-[34rem] w-[34rem] rounded-full bg-[#B85A3C]/20 blur-[120px]" />
        <div className="absolute -right-32 bottom-0 h-[28rem] w-[28rem] rounded-full bg-[#D8B48C]/10 blur-[120px]" />
        <div className="hero-grain absolute inset-0 opacity-30" />
      </div>

      <div className="relative z-10 mx-auto grid min-h-[100dvh] w-full max-w-[1440px] grid-cols-1 lg:grid-cols-[1.04fr_0.96fr] lg:items-center lg:gap-12 lg:px-10 xl:gap-20 xl:px-16">
        {/* Mobile: full-bleed video. Desktop: a framed vertical film. */}
        <div className="absolute inset-0 lg:relative lg:inset-auto lg:order-2 lg:my-8 lg:h-[min(80dvh,820px)] lg:overflow-hidden lg:rounded-[2.25rem] lg:border lg:border-white/10 lg:shadow-[0_40px_120px_-30px_rgba(0,0,0,0.92)] lg:ring-1 lg:ring-[#D8B48C]/20">
          <HeroFilm />

          <div className="absolute left-5 top-5 hidden items-center gap-2 rounded-full border border-white/15 bg-black/35 px-3 py-1.5 backdrop-blur-md lg:flex">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#E8B49B] opacity-75" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#E8B49B]" />
            </span>
            <span className="font-['Space_Mono',monospace] text-[0.62rem] uppercase tracking-[0.24em] text-white/80">
              The WASSAA film
            </span>
          </div>

          <div className="absolute inset-x-5 bottom-5 hidden rounded-2xl border border-white/15 bg-black/35 p-4 backdrop-blur-xl lg:block">
            <p className="font-['Cormorant_Garamond',serif] text-2xl leading-tight text-white">
              “Real chemistry. No performance.”
            </p>
            <p className="mt-1 font-['Space_Mono',monospace] text-[0.62rem] uppercase tracking-[0.2em] text-white/55">
              Uniformed &amp; civilian professionals
            </p>
          </div>
        </div>

        <div className="relative flex min-h-[100dvh] flex-col px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-8 lg:order-1 lg:min-h-0 lg:px-0 lg:py-10">
          <header className="flex items-center justify-between gap-4">
            <WassaaLogo size="md" variant="light" layout="horizontal" showTagline={false} />
            <button
              type="button"
              onClick={onLogIn}
              className="hidden items-center rounded-full border border-white/20 bg-white/[0.06] px-4 py-2 text-[0.72rem] font-semibold tracking-[0.08em] text-white/85 backdrop-blur-md transition-colors hover:bg-white/10 sm:inline-flex"
            >
              Member sign in
            </button>
          </header>

          <main className="flex flex-1 items-end pb-8 pt-16 lg:items-center lg:pb-0 lg:pt-0">
            <div className="w-full max-w-[38rem]">
              <div className="flex items-center gap-2.5 text-[#E8B49B]" style={reveal(60)}>
                <span className="h-px w-8 bg-[#E8B49B]/60" />
                <span className="font-['Space_Mono',monospace] text-[0.64rem] uppercase tracking-[0.27em] sm:text-[0.68rem]">
                  Private dating for professionals
                </span>
              </div>

              <h1
                className="mt-5 font-['Cormorant_Garamond',serif] text-[clamp(2.9rem,12vw,4.7rem)] font-medium leading-[0.9] tracking-[-0.03em] text-white lg:text-[clamp(4rem,5.2vw,5.7rem)]"
                style={reveal(140)}
              >
                Real chemistry.
                <br />
                Shared standards.
                <br />
                <span className="italic text-[#F0C9A9]">Lasting connections.</span>
              </h1>

              <p
                className="mt-5 max-w-[34rem] text-[0.98rem] leading-relaxed text-white/75 sm:text-[1.05rem]"
                style={reveal(230)}
              >
                A considered dating community for military, uniformed and civilian professionals — built on
                verification, privacy and intention.
              </p>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center" style={reveal(320)}>
                <button
                  type="button"
                  onClick={onCreateAccount}
                  className="group inline-flex min-h-[3.35rem] items-center justify-center gap-3 rounded-full bg-[#C46A48] px-7 text-[0.96rem] font-semibold text-white shadow-[0_18px_45px_-16px_rgba(196,106,72,0.95)] transition-colors hover:bg-[#B85A3C]"
                >
                  Create your account
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                </button>
                <button
                  type="button"
                  onClick={onLogIn}
                  className="inline-flex min-h-[3.35rem] items-center justify-center rounded-full border border-white/25 bg-white/[0.06] px-6 text-[0.93rem] font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/10"
                >
                  Sign in
                </button>
              </div>

              <div
                className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.74rem] font-medium text-white/65"
                style={reveal(410)}
              >
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#E8B49B]" />
                  ID verification available
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <LockKeyhole className="h-3.5 w-3.5 text-[#E8B49B]" />
                  Private by design
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-[#E8B49B]" />
                  25 welcome credits
                </span>
              </div>
            </div>
          </main>

          <footer className="flex flex-col gap-3 border-t border-white/10 pt-4 text-[0.68rem] text-white/45 sm:flex-row sm:items-center sm:justify-between">
            <span className="font-['Space_Mono',monospace] uppercase tracking-[0.16em]">18+ · Adults only</span>
            <div className="flex items-center gap-4">
              <a href={LEGAL_LINKS.privacy.href} {...LEGAL_LINK_PROPS} className="transition-colors hover:text-white/80">
                Privacy
              </a>
              <a href={LEGAL_LINKS.terms.href} {...LEGAL_LINK_PROPS} className="transition-colors hover:text-white/80">
                Terms
              </a>
              <span className="hidden sm:inline">© WASSAA</span>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
};
