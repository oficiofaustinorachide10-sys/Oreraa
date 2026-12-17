import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { resolveAssetUrl } from '../lib/assets';

export interface OnboardingProfilePayload {
  displayName: string;
  notificationPermissionStatus: 'granted' | 'denied' | 'default' | 'unsupported';
  phone: string;
  province: string;
  district: string;
  isMinor: boolean;
  guardianConsent: boolean;
}

interface ProfileOnboardingModalProps {
  isOpen: boolean;
  initialName: string;
  email: string;
  avatarUrl: string;
  onCompleteRegistration: (payload: OnboardingProfilePayload) => Promise<void>;
}

const MOZAMBIQUE_PROVINCES = [
  'Maputo Cidade',
  'Maputo Província',
  'Gaza',
  'Inhambane',
  'Sofala',
  'Manica',
  'Tete',
  'Zambézia',
  'Nampula',
  'Cabo Delgado',
  'Niassa',
  'Outra',
];

export const ProfileOnboardingModal: React.FC<ProfileOnboardingModalProps> = ({
  isOpen,
  initialName,
  email,
  avatarUrl,
  onCompleteRegistration,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [displayName, setDisplayName] = useState(initialName);
  const [notifStatus, setNotifStatus] = useState<
    'granted' | 'denied' | 'default' | 'unsupported'
  >('default');
  const [phone, setPhone] = useState('');
  const [province, setProvince] = useState('Maputo Cidade');
  const [district, setDistrict] = useState('');
  const [isMinor, setIsMinor] = useState(false);
  const [guardianConsent, setGuardianConsent] = useState(false);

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
      setErrorMsg('Introduza o seu nome completo ou de exibição com pelo menos 2 caracteres.');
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
      setNotifStatus('unsupported');
      setStep(3);
      return;
    }

    try {
      let permission = window.Notification.permission;
      if (permission !== 'granted') {
        permission = await window.Notification.requestPermission();
      }

      if (permission === 'granted') {
        setNotifStatus('granted');
        setStep(3);
      } else {
        setNotifBlockedMsg(
          'A permissão de notificações não foi autorizada pelo dispositivo. Permita "Notificações" nas definições e toque novamente em "ACEITAR E CONTINUAR".',
        );
      }
    } catch {
      setNotifStatus('default');
      setNotifBlockedMsg(
        'Não foi possível solicitar permissão de notificações neste dispositivo. Verifique as permissões e tente novamente.',
      );
    }
  };

  const handleCancelNotifications = () => {
    setNotifBlockedMsg(
      'As notificações são necessárias para receber alertas oficiais da ORERA, comunicados e mensagens da comunidade. Toque em "ACEITAR E CONTINUAR" para autorizar no seu dispositivo.',
    );
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanPhone = phone.trim();
    const cleanDistrict = district.trim();
    if (cleanPhone.length < 6) {
      setErrorMsg('Introduza um número de telefone válido para contacto.');
      return;
    }
    if (!province.trim()) {
      setErrorMsg('Selecione a sua província.');
      return;
    }
    if (cleanDistrict.length < 2) {
      setErrorMsg('Introduza o seu distrito ou bairro.');
      return;
    }
    if (isMinor && !guardianConsent) {
      setErrorMsg(
        'Para menores de 18 anos é obrigatória a confirmação de autorização do(a) encarregado(a) de educação.',
      );
      return;
    }

    setSaving(true);
    try {
      await onCompleteRegistration({
        displayName: displayName.trim(),
        notificationPermissionStatus: notifStatus,
        phone: cleanPhone,
        province: province.trim(),
        district: cleanDistrict,
        isMinor,
        guardianConsent,
      });
      setStep(4);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível concluir a criação da conta.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-[#1E103C]/80 p-4 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="my-auto w-full max-w-md overflow-hidden rounded-3xl border border-purple-200 bg-white shadow-2xl">
        <div className="bg-gradient-to-r from-[#4C1D95] to-[#6D28D9] px-6 py-5 text-white">
          <div className="flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-wider text-purple-200">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>
                {step < 4 ? `Registo Oficial · Passo ${step} de 3` : 'Registo Concluído'}
              </span>
            </span>
          </div>
          <h2 id="onboarding-title" className="mt-1 font-serif text-xl font-bold">
            {step === 1 && 'Qual é o seu nome?'}
            {step === 2 && 'Activar Notificações da ORERA'}
            {step === 3 && 'Dados Obrigatórios da Conta'}
            {step === 4 && 'Conta Criada com Sucesso!'}
          </h2>
        </div>

        {/* STEP 1: NOME */}
        {step === 1 && (
          <form onSubmit={handleStep1Continue} className="p-6 space-y-5">
            <div className="flex items-center gap-3.5 rounded-xl border border-purple-100 bg-[#FAF7FF] p-3.5">
              <div className="h-12 w-12 overflow-hidden rounded-full border-2 border-purple-200 bg-purple-100 flex items-center justify-center shrink-0">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={displayName || 'Avatar'}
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
                Nome completo / de exibição *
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
                Este nome aparecerá no seu perfil, comentários, avaliações e na Comunidade ORERA.
              </p>
            </div>

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-5 py-3 text-sm font-bold text-white shadow-sm hover:from-[#4C1D95] hover:to-[#3B0764] transition-all"
            >
              <span>CONTINUAR</span>
            </button>
          </form>
        )}

        {/* STEP 2: NOTIFICAÇÕES */}
        {step === 2 && (
          <div className="p-6 space-y-5">
            <div className="rounded-2xl border border-purple-200 bg-[#FAF7FF] p-4 flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-100 text-[#5B21B6]">
                <Bell className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-1.5 text-xs text-stone-700 leading-relaxed">
                <p className="font-bold text-[#2E1065] text-sm">
                  Receba alertas e notificações no dispositivo
                </p>
                <p>
                  Ao tocar em <strong>ACEITAR E CONTINUAR</strong>, o seu dispositivo irá pedir
                  autorização real para notificações da ORERA sobre novas publicações, eventos,
                  comentários, comunicados e mensagens da comunidade.
                </p>
              </div>
            </div>

            {notifBlockedMsg && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 flex items-start gap-2.5 leading-relaxed">
                <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{notifBlockedMsg}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={handleCancelNotifications}
                className="flex-1 rounded-full border border-stone-300 px-4 py-3 text-xs font-bold text-stone-700 hover:bg-stone-50 transition-colors"
              >
                RECUSAR
              </button>
              <button
                type="button"
                onClick={handleAcceptNotifications}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-5 py-3 text-xs font-bold text-white shadow-sm hover:from-[#4C1D95] hover:to-[#3B0764] transition-all"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                ACEITAR E CONTINUAR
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
                Permissão real do dispositivo
              </span>
            </div>
          </div>
        )}

        {/* STEP 3: CAMPOS OBRIGATÓRIOS RESTANTES */}
        {step === 3 && (
          <form onSubmit={handleCreateAccount} className="p-6 space-y-4">
            {errorMsg && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                {errorMsg}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#2E1065] mb-1">
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-[#5B21B6]" aria-hidden="true" />
                  Telefone / WhatsApp *
                </span>
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Ex: +258 84 000 0000"
                className="w-full rounded-xl border border-purple-200 bg-white px-4 py-2.5 text-sm text-stone-900 focus:border-[#5B21B6] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#2E1065] mb-1">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-[#5B21B6]" aria-hidden="true" />
                    Província *
                  </span>
                </label>
                <select
                  value={province}
                  onChange={(e) => setProvince(e.target.value)}
                  className="w-full rounded-xl border border-purple-200 bg-white px-3 py-2.5 text-sm text-stone-900 focus:border-[#5B21B6] focus:outline-none"
                >
                  {MOZAMBIQUE_PROVINCES.map((prov) => (
                    <option key={prov} value={prov}>
                      {prov}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#2E1065] mb-1">
                  Distrito / Bairro *
                </label>
                <input
                  type="text"
                  required
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  placeholder="Ex: KaMpfumo"
                  className="w-full rounded-xl border border-purple-200 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-[#5B21B6] focus:outline-none"
                />
              </div>
            </div>

            <div className="rounded-xl border border-purple-100 bg-[#FAF7FF] p-3.5 space-y-2.5 text-xs text-stone-700">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isMinor}
                  onChange={(e) => {
                    setIsMinor(e.target.checked);
                    if (!e.target.checked) setGuardianConsent(false);
                  }}
                  className="mt-0.5 accent-[#5B21B6]"
                />
                <span>Tenho menos de 18 anos de idade (protecção especial de menores ORERA).</span>
              </label>

              {isMinor && (
                <label className="flex items-start gap-2 pl-5 cursor-pointer text-[#2E1065] font-medium">
                  <input
                    type="checkbox"
                    checked={guardianConsent}
                    onChange={(e) => setGuardianConsent(e.target.checked)}
                    className="mt-0.5 accent-[#5B21B6]"
                  />
                  <span>
                    Confirmo que o meu encarregado ou responsável legal autoriza o meu registo na
                    ORERA. *
                  </span>
                </label>
              )}
            </div>

            <button
              type="submit"
              disabled={saving}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-5 py-3 text-sm font-bold text-white shadow-sm hover:from-[#4C1D95] hover:to-[#3B0764] transition-all disabled:opacity-60"
            >
              <span>{saving ? 'A criar conta...' : 'CONCLUIR E CRIAR CONTA'}</span>
            </button>

            <button
              type="button"
              onClick={() => setStep(2)}
              className="block w-full text-center text-[11px] font-semibold text-[#5B21B6] hover:underline"
            >
              ← Voltar ao passo anterior
            </button>
          </form>
        )}

        {/* STEP 4: CONFIRMAÇÃO FINAL */}
        {step === 4 && (
          <div className="p-6 text-center space-y-4">
            <img
              src={resolveAssetUrl('assets/aistudio/IMG_20261217_165149_ee4e5934.jpg')}
              alt="ORERA"
              className="mx-auto h-16 w-16 rounded-2xl border border-purple-100 object-contain"
            />
            <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-emerald-800 border border-emerald-200">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>Conta confirmada na aplicação ORERA</span>
            </div>
            <p className="text-sm leading-relaxed text-stone-600">
              Bem-vindo/a, <strong>{displayName}</strong>! O seu e-mail oficial de boas-vindas foi
              preparado e já pode explorar toda a aplicação ORERA.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
