import React, { useEffect, useState } from 'react';
import { CheckCircle2, Sparkles, User } from 'lucide-react';

interface ProfileOnboardingModalProps {
  isOpen: boolean;
  initialName: string;
  email: string;
  avatarUrl: string;
  onSaveDisplayName: (displayName: string) => Promise<void>;
}

export const ProfileOnboardingModal: React.FC<ProfileOnboardingModalProps> = ({
  isOpen,
  initialName,
  email,
  avatarUrl,
  onSaveDisplayName,
}) => {
  const [displayName, setDisplayName] = useState(initialName);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(initialName);
    setErrorMsg(null);
  }, [initialName, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (trimmed.length < 2) {
      setErrorMsg('Introduza um nome de exibição com pelo menos 2 caracteres.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      await onSaveDisplayName(trimmed);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível guardar o seu nome de exibição.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-[#1E103C]/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-purple-200 bg-white shadow-2xl">
        <div className="bg-gradient-to-r from-[#4C1D95] to-[#6D28D9] px-6 py-5 text-white">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-purple-200">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>Primeiro Acesso na Plataforma ORERA</span>
          </div>
          <h2 id="onboarding-title" className="mt-1 font-serif text-xl font-bold">
            Como gostaria de ser apresentada(o)?
          </h2>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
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
              Este nome aparecerá junto à sua fotografia nos comentários, reações em estrela e na
              sua área pessoal.
            </p>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-5 py-3 text-sm font-bold text-white shadow-sm hover:from-[#4C1D95] hover:to-[#3B0764] transition-all disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {saving ? 'A guardar perfil...' : 'Confirmar Nome e Entrar'}
          </button>
        </form>
      </div>
    </div>
  );
};
