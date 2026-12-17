import React, { useEffect, useState } from 'react';
import { AlertCircle, Bell, CheckCircle2, ShieldCheck, Sparkles, User } from 'lucide-react';

interface ProfileOnboardingModalProps {
  isOpen: boolean;
  initialName: string;
  email: string;
  avatarUrl: string;
  onSaveDisplayName: (
    displayName: string,
    notificationPermissionStatus: 'granted' | 'denied' | 'default' | 'unsupported',
  ) => Promise<void>;
}

export const ProfileOnboardingModal: React.FC<ProfileOnboardingModalProps> = ({
  isOpen,
  initialName,
  email,
  avatarUrl,
  onSaveDisplayName,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [displayName, setDisplayName] = useState(initialName);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notifBlockedMsg, setNotifBlockedMsg] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(initialName);
    setStep(1);
    setErrorMsg(null);
    setNotifBlockedMsg(null);
  }, [initialName, isOpen]);

  if (!isOpen) return null;

  const handleStep1Continue = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (trimmed.length < 2) {
      setErrorMsg('Introduza um nome de exibição com pelo menos 2 caracteres.');
      return;
    }
    setErrorMsg(null);
    setNotifBlockedMsg(null);
    setStep(2);
  };

  const handleAcceptNotifications = async () => {
    setErrorMsg(null);
    setNotifBlockedMsg(null);

    if (typeof window === 'undefined' || !('Notification' in window)) {
      setSaving(true);
      try {
        await onSaveDisplayName(displayName.trim(), 'unsupported');
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Não foi possível concluir o seu registo.',
        );
      } finally {
        setSaving(false);
      }
      return;
    }

    try {
      let permission = window.Notification.permission;
      if (permission !== 'granted') {
        permission = await window.Notification.requestPermission();
      }

      if (permission === 'granted') {
        setSaving(true);
        await onSaveDisplayName(displayName.trim(), 'granted');
      } else {
        setNotifBlockedMsg(
          'A permissão de notificações não foi autorizada. Para concluir o registo, clique no ícone de cadeado ou definições junto à barra de endereço do seu navegador, permita "Notificações" e clique novamente em "ACEITAR E CONTINUAR".',
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível solicitar permissão de notificações neste navegador.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCancelNotifications = () => {
    setNotifBlockedMsg(
      'As notificações são obrigatórias para concluir o registo e receber alertas importantes da rede ORERA (avisos comunitários, estado de adesão e apoio). Clique em "ACEITAR E CONTINUAR" para autorizar no navegador.',
    );
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-[#1E103C]/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-purple-200 bg-white shadow-2xl">
        <div className="bg-gradient-to-r from-[#4C1D95] to-[#6D28D9] px-6 py-5 text-white">
          <div className="flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-wider text-purple-200">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Primeiro Acesso · Passo {step} de 2</span>
            </span>
          </div>
          <h2 id="onboarding-title" className="mt-1 font-serif text-xl font-bold">
            {step === 1
              ? 'Como gostaria de ser apresentada(o)?'
              : 'Activar Notificações da ORERA'}
          </h2>
        </div>

        {step === 1 ? (
          <form onSubmit={handleStep1Continue} className="p-6 space-y-5">
            <div className="flex items-center gap-3.5 rounded-xl border border-purple-100 bg-[#FAF7FF] p-3.5">
              <div className="h-12 w-12 overflow-hidden rounded-full border-2 border-purple-200 bg-purple-100 flex items-center justify-center shrink-0">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={displayName || 'Avatar Google'}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <User className="h-5 w-5 text-[#5B21B6]" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#2E1065] truncate">Conta Google sincronizada</p>
                <p className="text-xs text-stone-500 truncate">{email}</p>
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                {errorMsg}
              </div>
            )}

            <div>
              <label
                htmlFor="onboarding-display-name"
                className="block text-xs font-bold text-[#2E1065] mb-1.5"
              >
                Nome de exibição na plataforma *
              </label>
              <input
                id="onboarding-display-name"
                type="text"
                required
                autoFocus
                minLength={2}
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ex: Ana Maria Sitoe"
                className="w-full rounded-xl border border-purple-200 bg-white px-4 py-2.5 text-sm text-stone-900 focus:border-[#5B21B6] focus:outline-none"
              />
              <p className="mt-1.5 text-[11px] leading-relaxed text-stone-500">
                Este nome aparecerá junto à sua fotografia nos comentários, avaliações por estrelas e
                na Comunidade ORERA.
              </p>
            </div>

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-5 py-3 text-sm font-bold text-white shadow-sm hover:from-[#4C1D95] hover:to-[#3B0764] transition-all"
            >
              <span>CONTINUAR</span>
            </button>
          </form>
        ) : (
          <div className="p-6 space-y-5">
            <div className="rounded-2xl border border-purple-200 bg-[#FAF7FF] p-4 flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-100 text-[#5B21B6]">
                <Bell className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-1.5 text-xs text-stone-700 leading-relaxed">
                <p className="font-bold text-[#2E1065] text-sm">
                  Permissão obrigatória para concluir o registo
                </p>
                <p>
                  Ao clicar em <strong>ACEITAR E CONTINUAR</strong>, o seu navegador irá solicitar
                  autorização para notificações da ORERA sobre comunicados oficiais, aprovações de
                  adesão, mensagens da comunidade e actualizações urgentes.
                </p>
                {typeof window !== 'undefined' && !('Notification' in window) && (
                  <p className="text-amber-800 font-medium">
                    Nota: este dispositivo ou navegador não suporta notificações web nativas. Esse
                    estado será registado com transparência ao concluir.
                  </p>
                )}
              </div>
            </div>

            {notifBlockedMsg && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 flex items-start gap-2.5 leading-relaxed">
                <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{notifBlockedMsg}</span>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                {errorMsg}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={handleCancelNotifications}
                disabled={saving}
                className="flex-1 rounded-full border border-stone-300 px-4 py-3 text-xs font-bold text-stone-700 hover:bg-stone-50 transition-colors disabled:opacity-60"
              >
                CANCELAR
              </button>
              <button
                type="button"
                onClick={handleAcceptNotifications}
                disabled={saving}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-5 py-3 text-xs font-bold text-white shadow-sm hover:from-[#4C1D95] hover:to-[#3B0764] transition-all disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                {saving ? 'A finalizar...' : 'ACEITAR E CONTINUAR'}
              </button>
            </div>

            <div className="flex items-center justify-between pt-1 text-[11px] text-stone-500">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="font-semibold text-[#5B21B6] hover:underline"
              >
                ← Alterar nome ({displayName})
              </button>
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-[#5B21B6]" aria-hidden="true" />
                Privacidade protegida
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
