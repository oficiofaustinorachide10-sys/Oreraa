import React, { useEffect, useState } from 'react';
import { resolveAssetUrl } from '../lib/assets';

interface SplashScreenProps {
  onComplete: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const [fading, setFading] = useState(false);
  const logoSrc = resolveAssetUrl('assets/aistudio/IMG_20261217_165149_ee4e5934.jpg');

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => {
      setFading(true);
    }, 1550);

    const doneTimer = window.setTimeout(() => {
      onComplete();
    }, 1950);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onComplete]);

  return (
    <div
      role="status"
      aria-label="A carregar aplicação ORERA"
      className={`fixed inset-0 z-[100] flex min-h-[100dvh] flex-col justify-between bg-white px-6 pt-[max(1.75rem,env(safe-area-inset-top))] pb-[max(2.75rem,env(safe-area-inset-bottom))] transition-opacity duration-400 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Top subtle institutional purple accent */}
      <div className="mx-auto h-1 w-16 rounded-full bg-[#5B21B6]/20" aria-hidden="true" />

      {/* Center official emblem & animated wordmark */}
      <div className="my-auto flex flex-col items-center justify-center text-center">
        <div className="orera-splash-logo relative flex h-32 w-32 sm:h-36 sm:w-36 items-center justify-center rounded-3xl border border-purple-200 bg-white p-2.5 shadow-[0_20px_50px_-14px_rgba(76,29,149,0.28)] ring-8 ring-purple-50">
          <img
            src={logoSrc}
            alt="Logótipo Oficial ORERA"
            className="h-full w-full rounded-2xl object-contain"
          />
        </div>

        <div className="orera-splash-text mt-6 space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#5B21B6]">
            Associação Rede de Raparigas em Acção
          </p>
          <h1 className="font-serif text-4xl font-extrabold tracking-tight text-[#2E1065]">
            ORERA
          </h1>
        </div>

        <div
          className="mt-7 h-1.5 w-40 overflow-hidden rounded-full bg-purple-100"
          aria-hidden="true"
        >
          <div className="orera-splash-bar h-full w-full rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95]" />
        </div>
      </div>

      {/* Bottom full institutional sentence with guaranteed safe-area clearance */}
      <div className="orera-splash-text mx-auto max-w-sm text-center">
        <p className="text-sm font-semibold leading-relaxed text-[#3B1976]">
          Protecção, dignidade, liderança e acção comunitária.
        </p>
      </div>
    </div>
  );
};
