import React, { useState } from 'react';
import { ArrowRight, ShieldCheck, Sparkles } from 'lucide-react';

interface AdminWelcomeScreenProps {
  isOpen: boolean;
  adminName: string;
  adminEmail: string;
  onStartMonitoring: () => Promise<void>;
}

export const AdminWelcomeScreen: React.FC<AdminWelcomeScreenProps> = ({
  isOpen,
  adminName,
  adminEmail,
  onStartMonitoring,
}) => {
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await onStartMonitoring();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-gradient-to-br from-[#1E103C]/95 via-[#2E1065]/95 to-[#4C1D95]/95 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="superadmin-welcome-title"
    >
      <div className="w-full max-w-xl overflow-hidden rounded-3xl border border-purple-300/40 bg-white shadow-2xl">
        <div className="border-b border-purple-100 bg-white px-8 pt-8 pb-5 text-center">
          <img
            src="assets/aistudio/orera-logo-full.png"
            alt="ORERA — Associação Rede de Raparigas em Acção"
            className="mx-auto h-16 w-auto object-contain"
          />
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-[#FAF7FF] px-3.5 py-1 text-[11px] font-bold uppercase tracking-widest text-[#5B21B6]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Superadministrador Verificado · Primeiro Acesso
          </p>
        </div>

        <div className="p-8 space-y-6">
          <div className="space-y-3 text-center">
            <h2
              id="superadmin-welcome-title"
              className="font-serif text-2xl font-bold text-[#2E1065]"
            >
              Bem-vindo, Administrador Principal da ORERA
            </h2>
            <p className="text-xs font-semibold text-stone-500">
              {adminName} · {adminEmail}
            </p>
          </div>

          <div className="rounded-2xl border border-purple-200 bg-[#FAF7FF] p-5 space-y-3 text-sm text-stone-700 leading-relaxed">
            <p>
              Esta conta detém privilégios exclusivos de <strong>Superadministrador</strong> para a
              monitorização integral da plataforma ORERA, gestão de utilizadores e permissões,
              aprovação institucional, moderação comunitária e acompanhamento estratégico com a{' '}
              <strong>ORERA AI</strong>.
            </p>
            <p className="text-xs text-stone-600 flex items-start gap-2">
              <Sparkles className="h-4 w-4 text-[#5B21B6] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Todas as acções administrativas ficam registadas no Centro de Auditoria para
                segurança, rastreabilidade e protecção da nossa rede. Esta mensagem de boas-vindas é
                apresentada apenas neste primeiro acesso.
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-6 py-4 text-sm font-bold tracking-wide text-white shadow-lg hover:from-[#4C1D95] hover:to-[#3B0764] transition-all disabled:opacity-60"
          >
            <span>{submitting ? 'A preparar painel...' : 'INICIAR MONITORIZAÇÃO'}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};
