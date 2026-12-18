import React, { useEffect, useRef, useState } from 'react';

const POSTER = '/media/homepage-hero-poster.jpg';
const VIDEO_MOBILE = '/media/homepage-hero-540.mp4';
const VIDEO_DESKTOP = '/media/homepage-hero-720.mp4';

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

/**
 * Cinematic homepage film.
 *
 * The poster paints immediately. The optimised, silent, fast-start MP4 is
 * chosen by viewport (540p phones / 720p larger screens) and skipped entirely
 * for reduced-motion or Save-Data visitors, who keep the poster. Playback pauses
 * when the tab is hidden and also falls back to the poster if the video errors.
 */
export const HeroFilm: React.FC<{ className?: string }> = ({ className = '' }) => {
  const [src, setSrc] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const connection = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
    const saveData = connection?.saveData === true;
    const verySlow = /(^|-)2g$/.test(connection?.effectiveType || '');
    if (reduce || saveData || verySlow) return;

    const mq = window.matchMedia('(max-width: 640px)');
    const choose = () => {
      setReady(false);
      setSrc(mq.matches ? VIDEO_MOBILE : VIDEO_DESKTOP);
    };
    choose();
    const onChange = () => choose();
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onChange);
    else mq.addListener?.(onChange);
    return () => {
      if (typeof mq.removeEventListener === 'function') mq.removeEventListener('change', onChange);
      else mq.removeListener?.(onChange);
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src || failed) return;
    video.muted = true;

    const start = () => {
      if (document.hidden) return;
      const attempt = video.play();
      if (attempt && typeof attempt.catch === 'function') attempt.catch(() => {});
    };

    start();
    const onVisibility = () => {
      if (document.hidden) video.pause();
      else start();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      video.pause();
    };
  }, [src, failed]);

  return (
    <div className={`absolute inset-0 overflow-hidden bg-[#0C0908] ${className}`}>
      <img
        src={POSTER}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="absolute inset-0 h-full w-full object-cover object-[50%_34%]"
      />

      {src && !failed && (
        <video
          key={src}
          ref={videoRef}
          src={src}
          poster={POSTER}
          muted
          loop
          playsInline
          autoPlay
          preload="auto"
          disablePictureInPicture
          aria-hidden="true"
          tabIndex={-1}
          onCanPlay={() => setReady(true)}
          onError={() => setFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover object-[50%_34%] transition-opacity duration-700 ease-out ${
            ready ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {/* Cinematic falloff: keeps faces visible while giving type a clean bed. */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090706] via-[#090706]/25 to-[#090706]/70" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_28%,rgba(7,5,4,0.6)_100%)]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-gradient-to-b from-[#090706]/70 to-transparent" />
      <div className="hero-grain pointer-events-none absolute inset-0 opacity-40" />
    </div>
  );
};
