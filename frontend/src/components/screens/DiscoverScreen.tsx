import React, { useLayoutEffect, useEffect, useRef, useState } from 'react';
import { motion, animate, useMotionValue, useTransform, useReducedMotion } from 'motion/react';
import {
  Heart,
  X,
  SlidersHorizontal,
  MapPin,
  RotateCcw,
  Coins,
  Maximize2,
  ArrowLeft,
  ArrowRight,
  Loader2
} from 'lucide-react';
import { UserProfile } from '../../types';
import { VerifiedMark } from '../common/VerifiedMark';
import {
  serviceLine,
  locationLine,
  quoteLine,
  interestChips,
  nameLine
} from '../../lib/profile-display';

interface DiscoverScreenProps {
  currentProfile: UserProfile | undefined;
  nextProfile?: UserProfile | undefined;
  /** Current credit balance shown in the top bar (KB §18E). */
  credits?: number;
  /** Notification bell, owned by the shell. */
  headerAction?: React.ReactNode;
  /** True while the deck is being fetched or refreshed. */
  loading?: boolean;
  /** First-run teaching overlay: how the deck works. */
  showSwipeHint?: boolean;
  onDismissSwipeHint?: () => void;
  onSwipeLeft: (profile: UserProfile) => void;
  onSwipeRight: (profile: UserProfile) => void;
  onOpenProfile: (profile: UserProfile) => void;
  onOpenFilter: () => void;
  onOpenStore: () => void;
  onResetDeck: () => void | Promise<void>;
}

export const DiscoverScreen: React.FC<DiscoverScreenProps> = ({
  currentProfile,
  nextProfile,
  credits,
  headerAction,
  loading = false,
  showSwipeHint,
  onDismissSwipeHint,
  onSwipeLeft,
  onSwipeRight,
  onOpenProfile,
  onOpenFilter,
  onOpenStore,
  onResetDeck
}) => {
  const reduceMotion = useReducedMotion();
  const [exitDirection, setExitDirection] = useState<'left' | 'right' | null>(null);
  const [currentPhotoIndex, setCurrentPhotoIndex] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    setCurrentPhotoIndex(0);
  }, [currentProfile?.id]);

  const refreshDeck = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await onResetDeck();
    } finally {
      setRefreshing(false);
    }
  };

  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const cardOpacity = useMotionValue(1);
  const rotate = useTransform(x, [-280, 280], [-12, 12]);

  const likeOpacity = useTransform(x, [20, 80], [0, 1]);
  const likeScale = useTransform(x, [20, 80], [0.82, 1.04]);
  const likeRotate = useTransform(x, [20, 80], [-5, -10]);

  const nopeOpacity = useTransform(x, [-20, -80], [0, 1]);
  const nopeScale = useTransform(x, [-20, -80], [0.82, 1.04]);
  const nopeRotate = useTransform(x, [-20, -80], [5, 10]);

  // A flick needs less travel than a slow drag, so the deck answers the same
  // gesture whether it was thrown or pushed. Travel is deliberately longer than
  // a thumb wobble: a swipe should be a decision, not an accident.
  const SWIPE_TRAVEL = 108;
  const SWIPE_FLICK = 0.16;
  const TAP_SLOP = 10;

  const nextCardScale = useTransform(x, [-220, 0, 220], [1, 0.95, 1]);
  const nextCardY = useTransform(x, [-220, 0, 220], [0, 12, 0]);
  const nextCardOpacity = useTransform(x, [-220, 0, 220], [1, 0.7, 1]);

  // One gesture record decides tap vs drag. Motion only reports a drag after it
  // passes its own threshold, so a short wobble used to fall through to onClick
  // and open the profile mid-swipe. This tracks the pointer path instead, which
  // means any real movement cancels the tap.
  const gesture = useRef<{ x: number; y: number; at: number; moved: boolean } | null>(null);
  const onPointerDownCapture = (event: React.PointerEvent) => {
    gesture.current = { x: event.clientX, y: event.clientY, at: Date.now(), moved: false };
  };
  const onPointerMoveCapture = (event: React.PointerEvent) => {
    const record = gesture.current;
    if (record && Math.hypot(event.clientX - record.x, event.clientY - record.y) > TAP_SLOP) {
      record.moved = true;
    }
  };
  /** True only for a clean, quick press that never travelled. */
  const isTap = () => {
    const record = gesture.current;
    if (!record) return true;
    return !record.moved && Date.now() - record.at < 900;
  };

  // Reset before paint so the next card never flashes at the previous card's
  // flung-off position. Animating motion values directly (instead of relying on
  // AnimatePresence to swap keyed children) keeps the handoff frame-perfect.
  useLayoutEffect(() => {
    // The outgoing card's animation may still be in flight when the next
    // profile renders; stop it before resetting, or it lands the fresh card on
    // the old exit transform.
    x.stop();
    y.stop();
    cardOpacity.stop();
    x.set(0);
    y.set(0);
    cardOpacity.set(1);
    setExitDirection(null);
  }, [currentProfile?.id, x, y, cardOpacity]);

  const settleDeck = (direction: 'left' | 'right') => {
    if (!currentProfile || exitDirection) return;
    setExitDirection(direction);
    const ease = [0.22, 0.61, 0.36, 1] as const;
    animate(x, direction === 'left' ? -520 : 520, { duration: 0.24, ease });
    animate(y, 0, { duration: 0.24, ease });
    animate(cardOpacity, 0, { duration: 0.22, ease });
    window.setTimeout(() => {
      if (direction === 'left') onSwipeLeft(currentProfile);
      if (direction === 'right') onSwipeRight(currentProfile);
      setExitDirection(null);
    }, 245);
  };

  const handleDragEnd = (_: unknown, info: { offset: { x: number; y: number }; velocity: { x: number; y: number } }) => {
    if (!currentProfile || exitDirection) return;

    const travelX = info.offset.x + info.velocity.x * SWIPE_FLICK;
    const travelY = Math.abs(info.offset.y + info.velocity.y * SWIPE_FLICK);
    // The swipe has to be mostly horizontal. A diagonal push is usually a
    // scroll or an unsure thumb, and should settle back rather than decide.
    const horizontal = Math.abs(travelX) >= travelY * 1.1;
    if (horizontal && travelX > SWIPE_TRAVEL) {
      settleDeck('right');
      return;
    }
    if (horizontal && travelX < -SWIPE_TRAVEL) {
      settleDeck('left');
      return;
    }

    // Under threshold: spring home instead of leaving the card half-offset.
    animate(x, 0, { type: 'spring', stiffness: 480, damping: 34 });
    animate(y, 0, { type: 'spring', stiffness: 480, damping: 34 });
  };

  const canCyclePhotos = () => {
    if (!currentProfile || currentProfile.photos.length < 2) return false;
    return isTap();
  };

  const showPrevPhoto = () => {
    if (!canCyclePhotos()) return;
    setCurrentPhotoIndex((i) => (i > 0 ? i - 1 : currentProfile!.photos.length - 1));
  };

  const showNextPhoto = () => {
    if (!canCyclePhotos()) return;
    setCurrentPhotoIndex((i) => (i + 1) % currentProfile!.photos.length);
  };

  const photosCount = currentProfile?.photos.length || 0;
  const hobbies = currentProfile ? interestChips(currentProfile, 3) : [];

  return (
    <div className="flex h-full min-h-0 w-full flex-1 select-none flex-col">
      {/* Top bar: credits live here, not in the dock. It stays visible because
          the deck itself fits the viewport and never scrolls the page. */}
      <div
        className="mb-2.5 flex shrink-0 items-center justify-between"
        data-discover-header
      >
        <h1 className="t-title">Swipe</h1>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenStore}
            className="chip"
            title="Credits — tap to top up"
            aria-label={`Credits: ${typeof credits === 'number' ? credits : 0}. Open the credit store.`}
          >
            <Coins className="h-4 w-4 text-brand" />
            <span className="tabular-nums">{typeof credits === 'number' ? credits : 0}</span>
          </button>
          <button
            type="button"
            onClick={onOpenFilter}
            className="icon-btn icon-btn-ghost"
            aria-label="Discovery filters"
            title="Filters"
          >
            <SlidersHorizontal className="h-5 w-5" />
          </button>
          {headerAction}
        </div>
      </div>

      {/* Stage — takes every pixel the header, actions and dock leave over, so
          the card is as bold as the device allows without page scrolling. */}
      <div
        className="relative min-h-0 w-full flex-1"
        onPointerDownCapture={onPointerDownCapture}
        onPointerMoveCapture={onPointerMoveCapture}
      >
        {nextProfile && currentProfile && (
          <motion.div
            style={{ scale: nextCardScale, y: nextCardY, opacity: nextCardOpacity }}
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-[1.75rem] bg-black will-change-transform"
            aria-hidden="true"
          >
            {nextProfile.photos[0] ? (
              <img
                src={nextProfile.photos[0]}
                alt=""
                className="h-full w-full object-cover object-[50%_32%] brightness-90"
                referrerPolicy="no-referrer"
              />
            ) : null}
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
          </motion.div>
        )}

        {currentProfile ? (
            <motion.div
              key={currentProfile.id}
              style={{ x, y, rotate, opacity: cardOpacity }}
              drag={exitDirection ? false : true}
              dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
              dragElastic={0.72}
              dragMomentum={false}
              onDragEnd={handleDragEnd}
              className="absolute inset-0 flex cursor-grab touch-none flex-col justify-end overflow-hidden rounded-[1.75rem] bg-black shadow-[0_18px_50px_-18px_rgba(26,24,22,0.55)] select-none will-change-transform active:cursor-grabbing"
            >
              {currentProfile.photos[currentPhotoIndex] ? (
                <img
                  src={currentProfile.photos[currentPhotoIndex]}
                  alt={currentProfile.name}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[50%_32%]"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center bg-surface-subtle text-sm text-ink-soft">
                  No photo available
                </div>
              )}

              {/* Readability scrim — kept light so the photo stays dominant */}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />

              {/* Photo progress */}
              {photosCount > 1 && (
                <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex gap-1.5 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
                  {currentProfile.photos.map((_, idx) => (
                    <span
                      key={idx}
                      className={`h-[3px] flex-1 rounded-full transition-all duration-300 ${
                        idx === currentPhotoIndex ? 'bg-white' : 'bg-white/30'
                      }`}
                    />
                  ))}
                </div>
              )}

              {/* Decorative cue that the centre opens the full profile */}
              <div className="pointer-events-none absolute right-3.5 top-3.5 z-30 flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-black/30 text-white/80 backdrop-blur-md">
                <Maximize2 className="h-3.5 w-3.5" />
              </div>

              {/* Tap zones: left / right cycle photos, centre opens the profile */}
              <div className="absolute inset-0 z-10 flex" aria-hidden="false">
                <button
                  type="button"
                  onClick={showPrevPhoto}
                  className="h-full w-[32%] cursor-pointer bg-transparent"
                  aria-label={photosCount > 1 ? 'Previous photo' : undefined}
                  tabIndex={-1}
                />
                <button
                  type="button"
                  onClick={() => {
                    // A swipe that ends here must never also open the profile.
                    if (!isTap()) return;
                    onOpenProfile(currentProfile);
                  }}
                  className="h-full w-[36%] cursor-pointer bg-transparent"
                  aria-label={`Open ${currentProfile.name}'s full profile`}
                  tabIndex={-1}
                />
                <button
                  type="button"
                  onClick={showNextPhoto}
                  className="h-full w-[32%] cursor-pointer bg-transparent"
                  aria-label={photosCount > 1 ? 'Next photo' : undefined}
                  tabIndex={-1}
                />
              </div>

              {/* Drag stamps */}
              <motion.div
                style={{ opacity: likeOpacity, scale: likeScale, rotate: likeRotate }}
                className="pointer-events-none absolute left-5 top-[22%] z-30 rounded-xl border-2 border-emerald-300/90 px-3.5 py-1.5 text-base font-extrabold uppercase tracking-[0.2em] text-emerald-200 backdrop-blur-sm"
              >
                Like
              </motion.div>
              <motion.div
                style={{ opacity: nopeOpacity, scale: nopeScale, rotate: nopeRotate }}
                className="pointer-events-none absolute right-5 top-[22%] z-30 rounded-xl border-2 border-rose-300/90 px-3.5 py-1.5 text-base font-extrabold uppercase tracking-[0.2em] text-rose-200 backdrop-blur-sm"
              >
                Pass
              </motion.div>

              {/* The card's story: name → service → place → words → hobbies.
                  Sized to sit over the lower third only, so the face shows. */}
              <div className="pointer-events-none relative z-20 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-white">
                <div className="flex items-end gap-1.5">
                  <h2 className="font-['Cormorant_Garamond',serif] text-[1.8rem] font-semibold leading-[1.05] tracking-tight text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.4)]">
                    {nameLine(currentProfile)}
                  </h2>
                  {currentProfile.verification?.status === 'verified' && (
                    <VerifiedMark size={17} variant="onPhoto" className="mb-1.5" />
                  )}
                </div>

                <p className="mt-0.5 truncate text-[0.6875rem] font-bold uppercase tracking-[0.14em] text-white/85">
                  {serviceLine(currentProfile)}
                </p>

                {locationLine(currentProfile) && (
                  <p className="mt-0.5 flex items-center gap-1.5 text-[0.78125rem] text-white/70">
                    <MapPin className="h-3 w-3 shrink-0 text-white/50" />
                    {locationLine(currentProfile)}
                  </p>
                )}

                {quoteLine(currentProfile) && (
                  <p className="mt-2 line-clamp-2 text-[0.8125rem] leading-snug text-white/85">
                    {quoteLine(currentProfile)}
                  </p>
                )}

                {hobbies.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {hobbies.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-white/18 bg-white/12 px-2 py-[0.125rem] text-[0.65625rem] font-medium text-white/90 backdrop-blur-sm"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          ) : loading ? (
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.25 }}
              className="absolute inset-0 flex flex-col items-center justify-center rounded-[1.75rem] border border-line bg-surface px-8 text-center"
              role="status"
              aria-live="polite"
            >
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-brand-tint">
                <Loader2 className="h-7 w-7 animate-spin text-brand" />
              </div>
              <h3 className="font-['Cormorant_Garamond',serif] text-2xl font-semibold">Finding profiles</h3>
              <p className="mt-2 max-w-[16rem] text-sm leading-relaxed text-ink-soft">
                Matching people to your preferences. This only takes a moment.
              </p>
            </motion.div>
          ) : (
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.25 }}
              className="absolute inset-0 flex flex-col items-center justify-center rounded-[1.75rem] border border-line bg-surface px-8 text-center"
            >
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-brand-tint">
                <Heart className="h-7 w-7 text-brand" />
              </div>
              <h3 className="font-['Cormorant_Garamond',serif] text-2xl font-semibold">You're all caught up</h3>
              <p className="mt-2 mb-6 max-w-[16rem] text-sm leading-relaxed text-ink-soft">
                You've seen everyone matching your preferences. Check back soon, or widen your filters.
              </p>
              <button
                type="button"
                onClick={() => void refreshDeck()}
                disabled={refreshing}
                className="btn btn-primary btn-sm disabled:opacity-60"
              >
                <RotateCcw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
                {refreshing ? 'Refreshing...' : 'Refresh'}
              </button>
            </motion.div>
        )}

        {/* First-run teaching: a ghost card performs the gesture once, then the
            overlay explains it in words. It never blocks the real card, and it
            retires itself the moment the member makes a decision. */}
        {showSwipeHint && currentProfile && (
          <div className="pointer-events-none absolute inset-0 z-40 overflow-hidden rounded-[1.75rem]">
            <div className="absolute inset-0 bg-black/55 backdrop-blur-[1.5px]" />
            <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
              <motion.div
                className="relative h-36 w-26 overflow-hidden rounded-2xl border border-white/55 bg-white/25 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.7)] backdrop-blur-md"
                animate={reduceMotion ? undefined : { x: [0, 66, 0, -66, 0], rotate: [0, 7, 0, -7, 0] }}
                transition={{ duration: 4.2, times: [0, 0.2, 0.5, 0.7, 1], repeat: Infinity, repeatDelay: 0.5, ease: 'easeInOut' }}
              >
                <motion.span
                  className="absolute -top-2 right-2 rotate-[-8deg] rounded-md border border-emerald-300/90 px-1.5 py-0.5 text-[0.5625rem] font-extrabold uppercase tracking-[0.18em] text-emerald-200"
                  animate={reduceMotion ? { opacity: 1 } : { opacity: [0, 1, 0, 0, 0] }}
                  transition={{ duration: 4.2, times: [0, 0.2, 0.42, 0.7, 1], repeat: Infinity, repeatDelay: 0.5 }}
                >
                  Like
                </motion.span>
                <motion.span
                  className="absolute -top-2 left-2 rotate-[8deg] rounded-md border border-rose-300/90 px-1.5 py-0.5 text-[0.5625rem] font-extrabold uppercase tracking-[0.18em] text-rose-200"
                  animate={reduceMotion ? { opacity: 1 } : { opacity: [0, 0, 0, 1, 0] }}
                  transition={{ duration: 4.2, times: [0, 0.3, 0.52, 0.7, 1], repeat: Infinity, repeatDelay: 0.5 }}
                >
                  Pass
                </motion.span>
                <span className="absolute inset-x-3 bottom-4 h-1.5 rounded-full bg-white/30" />
                <span className="absolute inset-x-5 bottom-8 h-1.5 rounded-full bg-white/20" />
              </motion.div>

              <div className="mt-6 flex items-center gap-5 text-white">
                <span className="flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase tracking-[0.14em] text-rose-200">
                  <ArrowLeft className="h-3.5 w-3.5" /> Pass
                </span>
                <span className="flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase tracking-[0.14em] text-emerald-200">
                  Like <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>

              <p className="mt-3 max-w-[16rem] text-[0.8125rem] leading-snug text-white/85">
                Drag the card right to like, left to pass — or tap the buttons below.
              </p>

              {/* Themed control on purpose: a literal white pill keeps its white
                  fill in dark mode while the remapped ink goes near-white, which
                  made the label disappear. */}
              <button
                type="button"
                onClick={onDismissSwipeHint}
                className="btn btn-primary btn-sm pointer-events-auto mt-4"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="flex shrink-0 items-center justify-center gap-[1.1rem] pb-1 pt-3">
        <button
          type="button"
          onClick={() => settleDeck('left')}
          disabled={!currentProfile || !!exitDirection}
          className="flex h-[3.5rem] w-[3.5rem] items-center justify-center rounded-full border border-line bg-surface text-ink-muted shadow-[0_2px_10px_-2px_rgba(26,24,22,0.14)] transition-colors hover:border-danger/30 hover:text-danger disabled:cursor-not-allowed disabled:opacity-30"
          aria-label="Pass"
          title="Pass"
        >
          <X className="h-[1.5rem] w-[1.5rem]" strokeWidth={2.3} />
        </button>

        <button
          type="button"
          onClick={() => settleDeck('right')}
          disabled={!currentProfile || !!exitDirection}
          className="flex h-[3.5rem] w-[3.5rem] items-center justify-center rounded-full bg-brand text-white shadow-[0_8px_22px_-8px_rgba(184,90,60,0.75)] transition-colors hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-30"
          aria-label="Like"
          title="Like"
        >
          <Heart className="h-[1.5rem] w-[1.5rem] fill-white" />
        </button>
      </div>
    </div>
  );
};
