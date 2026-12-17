import React, { useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';

export const CloudDynastyEmblem: React.FC<{ size?: number }> = ({ size = 34 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 40 40"
    fill="none"
    aria-hidden="true"
    className="shrink-0"
  >
    <circle
      cx="20"
      cy="20"
      r="17"
      stroke="#AAB7C8"
      strokeOpacity="0.32"
      strokeWidth="1"
      strokeDasharray="3 3"
      className="cd-emblem-orbit"
    />
    <path
      d="M20 4.5L35.5 20L20 35.5L4.5 20L20 4.5Z"
      stroke="#C8A96B"
      strokeWidth="1.35"
    />
    <path
      d="M20 11L29 20L20 29L11 20L20 11Z"
      stroke="#D9E0E8"
      strokeOpacity="0.7"
      strokeWidth="1"
    />
    <circle cx="20" cy="20" r="2.7" fill="#F4F3EF" />
  </svg>
);

export const CelestialProgressBar: React.FC = () => {
  const [scrollPct, setScrollPct] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const total = doc.scrollHeight - doc.clientHeight;
      if (total <= 0) {
        setScrollPct(0);
        return;
      }
      setScrollPct(Math.min(100, Math.round((doc.scrollTop / total) * 100)));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="h-[2px] w-full bg-[#080F1D]">
      <div
        className="h-full bg-gradient-to-r from-[#315D91] via-[#6550A0] to-[#C8A96B] transition-[width] duration-150"
        style={{ width: `${Math.max(12, scrollPct)}%` }}
      />
    </div>
  );
};

export const LightRealmManifesto: React.FC<{ onExploreVision: () => void }> = ({
  onExploreVision,
}) => (
  <section
    aria-label="The Light Realm"
    className="bg-[#F4F3EF] text-[#030509] rounded-[14px] border border-[#D9E0E8] px-6 py-10 sm:px-10 sm:py-12"
  >
    <div className="max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center gap-3 text-xs font-mono tracking-[0.18em] text-[#315D91]">
        <span>A Different Dimension</span>
        <span aria-hidden="true">·</span>
        <span>05</span>
        <span aria-hidden="true">·</span>
        <span>Eternal Philosophy</span>
      </div>

      <h2 className="font-dynasty text-3xl sm:text-4xl font-semibold tracking-tight text-[#030509] text-balance leading-[1.15]">
        Not everything extraordinary lives in darkness.{' '}
        <span className="font-cd-display italic font-normal text-[#315D91]">
          Some things are born in light.
        </span>
      </h2>

      <p className="text-sm sm:text-base text-[#252F3D] max-w-2xl leading-relaxed">
        We were never made to fit the sky—we were made to redefine infinity. Every uninterrupted workload across Cloud Dynasty is built for clarity, verifiable persistence, and sovereignty across compute boundaries.
      </p>

      <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-[#D9E0E8]">
        <div className="text-xs font-mono text-[#252F3D] tracking-wide">
          Built on Vision · United by Purpose · Defined by Infinity
        </div>
        <button
          type="button"
          onClick={onExploreVision}
          className="px-5 py-2.5 rounded-[10px] border border-[#030509] text-[#030509] hover:bg-[#030509] hover:text-[#F4F3EF] font-cd-nav text-xs font-semibold tracking-wide transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          Discover the Vision
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  </section>
);

export const DynastyFooter: React.FC = () => (
  <footer className="border-t border-[#252F3D] bg-[#030509] pt-10 pb-8 mt-auto">
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-2">
          <div className="font-dynasty text-3xl sm:text-4xl font-semibold tracking-[0.14em] text-[#D9E0E8]">
            CLOUD DYNASTY
          </div>
          <p className="font-cd-display italic text-base text-[#C8A96B]">
            Infinite Possibilities, One Eternal Dynasty.
          </p>
        </div>

        <div className="text-xs font-mono text-[#929CAB] space-y-1 md:text-right">
          <div className="text-[#F4F3EF]">Beyond Boundaries. Beyond Time.</div>
          <div>Built on Vision · United by Purpose · Defined by Infinity</div>
        </div>
      </div>

      <div className="pt-4 border-t border-[#252F3D]/70 flex flex-wrap items-center justify-between gap-3 text-[11px] text-[#929CAB]">
        <span>Universal Fault-Tolerant Compute Relay · Checkpoint-First Sovereignty</span>
        <span className="font-mono text-[#AAB7C8]">Celestial Sovereignty Palette</span>
      </div>
    </div>
  </footer>
);
