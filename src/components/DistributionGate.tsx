import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Info,
  Mail,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { resolveAssetUrl } from '../lib/assets';

interface DistributionInfo {
  appName: string;
  organization: string;
  version: string;
  buildCode: number;
  minAndroid: string;
  minIos: string;
  pwaSupported: boolean;
  hasSignedApk: boolean;
  apkUrl: string | null;
  releaseNotes: string;
}

const DEFAULT_DISTRIBUTION_INFO: DistributionInfo = {
  appName: 'ORERA',
  organization: 'Associação Rede de Raparigas em Acção',
  version: '2.0.0',
  buildCode: 200,
  minAndroid: 'Android 8.0+',
  minIos: 'iOS 15.0+',
  pwaSupported: true,
  hasSignedApk: false,
  apkUrl: null,
  releaseNotes:
    'Aplicação oficial móvel da ORERA com acesso comunitário, notificações em tempo real e apoio directo.',
};

type DeviceKind = 'android' | 'ios' | 'desktop';

function detectDevice(): { kind: DeviceKind; label: string; compatible: boolean; reason: string } {
  if (typeof navigator === 'undefined') {
    return {
      kind: 'desktop',
      label: 'Navegador Web',
      compatible: true,
      reason: 'Compatível com instalação directa.',
    };
  }
  const ua = navigator.userAgent.toLowerCase();
  const secure = typeof window !== 'undefined' ? window.isSecureContext : true;

  if (/iphone|ipad|ipod/.test(ua)) {
    return {
      kind: 'ios',
      label: 'Apple iPhone / iPad (iOS)',
      compatible: secure,
      reason: secure
        ? 'Compatível via Safari (Adicionar ao Ecrã Principal).'
        : 'Requer ligação HTTPS segura para instalação.',
    };
  }
  if (/android/.test(ua)) {
    return {
      kind: 'android',
      label: 'Android',
      compatible: secure,
      reason: secure
        ? 'Dispositivo Android compatível com a aplicação oficial ORERA.'
        : 'Requer ligação HTTPS segura para instalação.',
    };
  }
  return {
    kind: 'desktop',
    label: 'Computador / Navegador Móvel',
    compatible: secure,
    reason: secure
      ? 'Compatível com instalação directa da aplicação ORERA (Chrome / Edge / Android).'
      : 'Requer ligação HTTPS segura para instalação.',
  };
}

export const DistributionGate: React.FC = () => {
  const { isInstallable, isIOS, install } = usePWAInstall();
  const [info, setInfo] = useState<DistributionInfo>(DEFAULT_DISTRIBUTION_INFO);
  const [installing, setInstalling] = useState(false);
  const [installSuccess, setInstallSuccess] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);

  const device = useMemo(() => detectDevice(), []);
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
        // Static GitHub Pages fallback uses DEFAULT_DISTRIBUTION_INFO cleanly
      });
    return () => {
      active = false;
    };
  }, []);

  const handleDownloadClick = async () => {
    // 1. If a real signed APK binary is hosted for Android, start real download
    if (device.kind === 'android' && info.hasSignedApk && info.apkUrl) {
      const link = document.createElement('a');
      link.href = info.apkUrl;
      link.download = `ORERA-v${info.version}.apk`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return;
    }

    // 2. If browser native install prompt is ready (Android Chrome / Desktop Edge/Chrome)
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

    // 3. Otherwise show honest, real step-by-step installation guide for the exact device
    setShowInstructions(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#1C1917] selection:bg-purple-200 selection:text-purple-950">
      {/* Subtle Top Institutional Brand Bar */}
      <div className="h-2 w-full bg-gradient-to-r from-[#4C1D95] via-[#6D28D9] to-[#4C1D95]" />

      <header className="border-b border-purple-100 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src={logoSrc}
              alt="Logótipo Oficial ORERA"
              className="h-12 w-12 rounded-xl border border-purple-100 bg-white object-contain p-0.5 shadow-xs"
            />
            <div className="leading-tight">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#5B21B6]">
                Associação Rede de
              </p>
              <p className="font-serif text-lg font-bold tracking-tight text-[#2E1065]">
                RAPARIGAS EM ACÇÃO · ORERA
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-[#FAF7FF] px-3 py-1 text-xs font-bold text-[#4C1D95]">
            <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
            <span>App Oficial v{info.version}</span>
          </span>
        </div>
      </header>

      {/* Main Exclusive Distribution Hero */}
      <main className="relative flex-1 flex items-center justify-center overflow-hidden px-4 py-12 sm:px-6">
        <div
          className="pointer-events-none absolute -top-32 left-1/2 h-[420px] w-[420px] -translate-x-1/2 rounded-full bg-purple-200/35 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative z-10 w-full max-w-2xl rounded-[32px] border border-purple-200/80 bg-white p-6 sm:p-10 shadow-[0_24px_70px_-22px_rgba(76,29,149,0.28)]">
          {/* Official ORERA Emblem */}
          <div className="flex flex-col items-center text-center">
            <div className="flex h-28 w-28 sm:h-32 sm:w-32 items-center justify-center rounded-3xl border-2 border-purple-200 bg-white p-2 shadow-lg ring-8 ring-purple-50">
              <img
                src={logoSrc}
                alt="Ícone Oficial da Aplicação ORERA"
                className="h-full w-full rounded-2xl object-contain"
              />
            </div>

            <div className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-[#FAF7FF] px-3.5 py-1 text-[11px] font-bold uppercase tracking-widest text-[#5B21B6]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Plataforma Móvel Oficial</span>
            </div>

            <h1 className="mt-4 font-serif text-3xl sm:text-4xl font-bold tracking-tight text-[#2E1065]">
              BEM-VINDO À ORERA
            </h1>

            <p className="mt-4 max-w-xl text-base sm:text-lg font-medium leading-relaxed text-[#3B1976]">
              Para fazer parte da nossa comunidade, acompanhar as nossas iniciativas e participar nas
              actividades da associação, instale a aplicação oficial ORERA.
            </p>

            <p className="mt-3 max-w-lg text-sm leading-relaxed text-stone-600">
              A experiência completa da ORERA — incluindo criação de conta, perfil, participação em
              actividades, notícias, eventos, notificações em tempo real e conversa comunitária —
              funciona exclusivamente dentro da nossa aplicação instalada no seu dispositivo.
            </p>

            {/* Install Status Confirmation */}
            {installSuccess && (
              <div className="mt-6 flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 text-sm font-semibold text-emerald-900">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
                <span>
                  Aplicação ORERA instalada! Abra o ícone ORERA no ecrã inicial do seu telemóvel para
                  entrar ou criar a sua conta.
                </span>
              </div>
            )}

            {/* Primary CTA Button */}
            <div className="mt-8 w-full max-w-md">
              <button
                type="button"
                onClick={handleDownloadClick}
                disabled={installing}
                className="flex w-full items-center justify-center gap-3 rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-8 py-4 text-base font-extrabold tracking-wide text-white shadow-[0_14px_30px_-8px_rgba(76,29,149,0.55)] hover:from-[#4C1D95] hover:to-[#3B0764] transition-all cursor-pointer disabled:opacity-60"
              >
                <Download className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>
                  {installing
                    ? 'A PREPARAR INSTALAÇÃO...'
                    : 'DESCARREGAR A APLICAÇÃO'}
                </span>
              </button>
            </div>

            {/* Honest Device Compatibility & Version Verification */}
            <div className="mt-7 w-full rounded-2xl border border-purple-100 bg-[#FAF7FF] p-4 sm:p-5 text-left">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-100 pb-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#4C1D95]">
                  <ShieldCheck className="h-4 w-4 text-[#5B21B6]" aria-hidden="true" />
                  Verificação do Dispositivo e Versão
                </span>
                <span className="font-mono text-xs font-bold text-[#2E1065]">
                  v{info.version} (Build {info.buildCode})
                </span>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2.5 text-xs text-stone-700 sm:grid-cols-2">
                <div>
                  <span className="font-semibold text-[#2E1065]">Dispositivo detectado:</span>{' '}
                  {device.label}
                </div>
                <div>
                  <span className="font-semibold text-[#2E1065]">Requisitos:</span>{' '}
                  {info.minAndroid} · {info.minIos}
                </div>
                <div className="sm:col-span-2 flex items-start gap-2 text-stone-600">
                  <CheckCircle2
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      device.compatible ? 'text-emerald-600' : 'text-amber-600'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{device.reason}</span>
                </div>
              </div>

              {!info.hasSignedApk && device.kind === 'android' && (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-purple-200/80 bg-white px-3.5 py-2.5 text-[11px] leading-relaxed text-stone-600">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#5B21B6]" aria-hidden="true" />
                  <span>
                    Instalação móvel oficial directa disponível imediatamente através do seu
                    navegador Android sem necessitar de lojas externas (com ícone ORERA, modo ecrã
                    inteiro e notificações activas).
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Honest Institutional Footer */}
      <footer className="border-t border-purple-100 bg-white px-4 py-6 text-center text-xs text-stone-500">
        <p className="font-semibold text-[#2E1065]">
          ORERA — Associação Rede de Raparigas em Acção · Juntas por uma sociedade mais justa e
          igualitária.
        </p>
        <p className="mt-1 inline-flex items-center gap-1.5">
          <Mail className="h-3.5 w-3.5 text-[#5B21B6]" aria-hidden="true" />
          <span>associacaoorera.org@gmail.com</span>
        </p>
      </footer>

      {/* Device-Specific Real Installation Instructions Modal */}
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
                <div>
                  <h2 id="install-guide-title" className="font-serif text-lg font-bold text-[#2E1065]">
                    Instalar Aplicação ORERA
                  </h2>
                  <p className="text-xs text-stone-500">{device.label}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInstructions(false)}
                className="rounded-full p-1.5 text-stone-500 hover:bg-purple-50 hover:text-[#2E1065]"
                aria-label="Fechar instruções"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 space-y-3 rounded-2xl border border-purple-100 bg-[#FAF7FF] p-4 text-sm leading-relaxed text-stone-700">
              {isIOS || device.kind === 'ios' ? (
                <>
                  <p className="font-bold text-[#2E1065]">No iPhone ou iPad (Safari):</p>
                  <ol className="list-decimal space-y-1.5 pl-5 text-xs sm:text-sm">
                    <li>
                      Toque no botão <strong>Partilhar</strong> (ícone de quadrado com seta para
                      cima) na barra do Safari.
                    </li>
                    <li>
                      Desça e toque em <strong>Adicionar ao Ecrã Principal</strong>.
                    </li>
                    <li>
                      Confirme em <strong>Adicionar</strong> e abra a aplicação ORERA a partir do
                      ecrã inicial.
                    </li>
                  </ol>
                </>
              ) : device.kind === 'android' ? (
                <>
                  <p className="font-bold text-[#2E1065]">No Android (Chrome ou Edge):</p>
                  <ol className="list-decimal space-y-1.5 pl-5 text-xs sm:text-sm">
                    <li>
                      Toque no menu do navegador (<strong>⋮</strong> no canto superior direito).
                    </li>
                    <li>
                      Selecione <strong>Instalar aplicação</strong> ou{' '}
                      <strong>Adicionar ao ecrã inicial</strong>.
                    </li>
                    <li>
                      Confirme em <strong>Instalar</strong> e abra a aplicação ORERA através do novo
                      ícone no telemóvel.
                    </li>
                  </ol>
                </>
              ) : (
                <>
                  <p className="font-bold text-[#2E1065]">Instalação no dispositivo:</p>
                  <ol className="list-decimal space-y-1.5 pl-5 text-xs sm:text-sm">
                    <li>
                      Clique no ícone de <strong>Instalar</strong> na barra de endereço do seu
                      navegador (Chrome ou Edge) ou abra o menu do navegador.
                    </li>
                    <li>
                      Escolha <strong>Instalar aplicação ORERA</strong>.
                    </li>
                    <li>
                      Após instalar, abra a aplicação ORERA instalada para criar conta ou entrar.
                    </li>
                  </ol>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowInstructions(false)}
              className="mt-5 w-full rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-5 py-3 text-sm font-bold text-white shadow-sm hover:from-[#4C1D95] hover:to-[#3B0764] transition-all"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
