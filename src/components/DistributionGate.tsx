import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { resolveAssetUrl } from '../lib/assets';

interface DistributionInfo {
  appName: string;
  version: string;
  hasSignedApk: boolean;
  apkUrl: string | null;
}

const DEFAULT_DISTRIBUTION_INFO: DistributionInfo = {
  appName: 'ORERA',
  version: '2.0.0',
  hasSignedApk: false,
  apkUrl: null,
};

type DeviceKind = 'android' | 'ios' | 'desktop';

function detectDeviceKind(): DeviceKind {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/android/.test(ua)) return 'android';
  return 'desktop';
}

export const DistributionGate: React.FC = () => {
  const { isInstallable, isIOS, install } = usePWAInstall();
  const [info, setInfo] = useState<DistributionInfo>(DEFAULT_DISTRIBUTION_INFO);
  const [installing, setInstalling] = useState(false);
  const [installSuccess, setInstallSuccess] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);

  const deviceKind = useMemo(() => detectDeviceKind(), []);
  const logoSrc = resolveAssetUrl('assets/aistudio/IMG_20261217_165149_ee4e5934.jpg');

  useEffect(() => {
    let active = true;
    fetch('./api/app/distribution-info')
      .then(async (res) => {
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          const data = (await res.json()) as DistributionInfo;
          if (active && data?.version) {
            setInfo(data);
          }
        }
      })
      .catch(() => {
        // Static deploy fallback
      });
    return () => {
      active = false;
    };
  }, []);

  const handleDownloadClick = async () => {
    if (deviceKind === 'android' && info.hasSignedApk && info.apkUrl) {
      const link = document.createElement('a');
      link.href = info.apkUrl;
      link.download = `ORERA-v${info.version}.apk`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return;
    }

    if (isInstallable) {
      setInstalling(true);
      try {
        const accepted = await install();
        if (accepted) {
          setInstallSuccess(true);
          return;
        }
      } finally {
        setInstalling(false);
      }
    }

    setShowInstructions(true);
  };

  return (
    <div className="min-h-[100dvh] flex flex-col justify-center bg-white px-5 py-10 text-[#1C1917] selection:bg-purple-200 selection:text-purple-950">
      <main className="mx-auto w-full max-w-md rounded-3xl border border-purple-200/80 bg-white p-8 text-center shadow-[0_24px_65px_-22px_rgba(76,29,149,0.24)]">
        <div className="mx-auto flex h-28 w-28 items-center justify-center rounded-3xl border border-purple-200 bg-white p-2 shadow-md ring-8 ring-purple-50">
          <img
            src={logoSrc}
            alt="Logótipo Oficial ORERA"
            className="h-full w-full rounded-2xl object-contain"
          />
        </div>

        <h1 className="mt-6 font-serif text-2xl sm:text-3xl font-bold tracking-tight text-[#2E1065]">
          ORERA — Aplicação Oficial
        </h1>

        <p className="mt-3 text-sm sm:text-base leading-relaxed text-[#3B1976]">
          Descarregue a aplicação oficial da Associação Rede de Raparigas em Acção para aceder à
          nossa comunidade.
        </p>

        {installSuccess && (
          <div className="mt-5 flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-left text-xs sm:text-sm font-semibold text-emerald-900">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
            <span>Aplicação instalada! Abra o ícone ORERA no seu telemóvel para entrar.</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleDownloadClick}
          disabled={installing}
          className="mt-7 flex min-h-[52px] w-full items-center justify-center gap-3 rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-7 py-3.5 text-sm sm:text-base font-extrabold tracking-wide text-white shadow-[0_14px_30px_-8px_rgba(76,29,149,0.5)] hover:from-[#4C1D95] hover:to-[#3B0764] transition-all cursor-pointer disabled:opacity-60"
        >
          <Download className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{installing ? 'A PREPARAR...' : 'DESCARREGAR APLICAÇÃO'}</span>
        </button>

        <p className="mt-5 text-xs font-medium text-stone-400">v{info.version}</p>
      </main>

      {showInstructions && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E103C]/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
        >
          <div className="w-full max-w-md rounded-3xl border border-purple-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <img
                  src={logoSrc}
                  alt="ORERA"
                  className="h-11 w-11 rounded-xl border border-purple-100 object-contain"
                />
                <h2 id="install-guide-title" className="font-serif text-lg font-bold text-[#2E1065]">
                  Instalar Aplicação ORERA
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowInstructions(false)}
                className="flex h-10 w-10 items-center justify-center rounded-full text-stone-500 hover:bg-purple-50 hover:text-[#2E1065]"
                aria-label="Fechar instruções"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 space-y-3 rounded-2xl border border-purple-100 bg-[#FAF7FF] p-4 text-sm leading-relaxed text-stone-700">
              {isIOS || deviceKind === 'ios' ? (
                <>
                  <p className="font-bold text-[#2E1065]">No iPhone ou iPad (Safari):</p>
                  <ol className="list-decimal space-y-1.5 pl-5 text-xs sm:text-sm">
                    <li>
                      Toque no botão <strong>Partilhar</strong> na barra do Safari.
                    </li>
                    <li>
                      Escolha <strong>Adicionar ao Ecrã Principal</strong>.
                    </li>
                    <li>
                      Confirme em <strong>Adicionar</strong> e abra a aplicação ORERA.
                    </li>
                  </ol>
                </>
              ) : deviceKind === 'android' ? (
                <>
                  <p className="font-bold text-[#2E1065]">No telemóvel Android:</p>
                  <ol className="list-decimal space-y-1.5 pl-5 text-xs sm:text-sm">
                    <li>
                      Toque no menu do navegador (<strong>⋮</strong> no canto superior direito).
                    </li>
                    <li>
                      Selecione <strong>Instalar aplicação</strong> ou{' '}
                      <strong>Adicionar ao ecrã inicial</strong>.
                    </li>
                    <li>
                      Confirme em <strong>Instalar</strong> e abra o ícone ORERA.
                    </li>
                  </ol>
                </>
              ) : (
                <>
                  <p className="font-bold text-[#2E1065]">Instalação no dispositivo:</p>
                  <ol className="list-decimal space-y-1.5 pl-5 text-xs sm:text-sm">
                    <li>
                      Toque no ícone de instalação na barra de endereço ou abra o menu do navegador.
                    </li>
                    <li>
                      Escolha <strong>Instalar aplicação ORERA</strong>.
                    </li>
                    <li>Abra o ícone instalado para aceder à plataforma ORERA.</li>
                  </ol>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowInstructions(false)}
              className="mt-5 min-h-[44px] w-full rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-5 py-3 text-sm font-bold text-white shadow-sm hover:from-[#4C1D95] hover:to-[#3B0764] transition-all"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
