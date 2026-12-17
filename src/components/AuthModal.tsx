import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Lock,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  authFetch,
  ensureAuthInitialized,
  formatGoogleAuthError,
  getDirectGoogleAuthUrl,
  hasActiveAuthSession,
  signInWithGoogle,
  signInWithGoogleDirectRedirect,
} from '../lib/authClient';
import { applySupabaseMembership } from '../lib/supabaseData';
import type { SessionData } from '../types/orera';

interface AuthModalProps {
  isOpen: boolean;
  session: SessionData | null;
  onClose: () => void;
  onSessionRefresh: () => Promise<void>;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  session,
  onClose,
  onSessionRefresh,
}) => {
  const [signingIn, setSigningIn] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [retryRedirect, setRetryRedirect] = useState(false);
  const [newTabAuthUrl, setNewTabAuthUrl] = useState<string | null>(null);
  // Member application fields
  const [memberType, setMemberType] = useState<'membro' | 'voluntario'>('membro');
  const [motivation, setMotivation] = useState('');
  const [skills, setSkills] = useState('');

  useEffect(() => {
    if (isOpen && !session) {
      void ensureAuthInitialized();
    }
  }, [isOpen, session]);

  useEffect(() => {
    if (session) {
      setSigningIn(false);
      setErrorMsg(null);
      setStatusNote(null);
      setRetryRedirect(false);
      setNewTabAuthUrl(null);
    }
  }, [session]);

  if (!isOpen) return null;

  const handleGoogleLogin = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setStatusNote(null);
    setRetryRedirect(false);
    setNewTabAuthUrl(null);
    setSigningIn(true);

    // Invoke signInWithGoogle synchronously on user click before any await
    void signInWithGoogle()
      .then(async (outcome) => {
        if (outcome.status === 'redirecting') {
          setStatusNote('A encaminhar para a sua conta Google...');
          return;
        }
        if (outcome.status === 'needs-new-tab') {
          setNewTabAuthUrl(outcome.redirectUrl);
          setStatusNote(
            'Clique no botão abaixo para concluir o acesso rápido com a sua conta Google.',
          );
          setSigningIn(false);
          return;
        }
        await onSessionRefresh();
        setSuccessMsg('Conta Google sincronizada com sucesso!');
        setSigningIn(false);
      })
      .catch(async (err) => {
        const alreadySignedIn = await hasActiveAuthSession().catch(() => false);
        if (alreadySignedIn) {
          await onSessionRefresh();
          setSuccessMsg('Conta Google sincronizada com sucesso!');
          setSigningIn(false);
          return;
        }
        console.error('Login error:', err);
        const formatted = formatGoogleAuthError(err);
        setErrorMsg(formatted.message);
        setRetryRedirect(formatted.canRetryRedirect);
        if (formatted.suggestNewTab) {
          setNewTabAuthUrl(getDirectGoogleAuthUrl());
        }
        setSigningIn(false);
      });
  };

  const handleDirectRedirectRetry = async () => {
    setErrorMsg(null);
    setStatusNote('A encaminhar para a sua conta Google...');
    setSigningIn(true);
    try {
      await signInWithGoogleDirectRedirect();
    } catch (err) {
      const formatted = formatGoogleAuthError(err);
      setErrorMsg(formatted.message);
      setStatusNote(null);
      setSigningIn(false);
    }
  };

  const handleMemberApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await authFetch('./api/memberships/apply', {
        method: 'POST',
        body: JSON.stringify({ memberType, motivation, skills }),
      });
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        const data = await res.json();
        if (!res.ok) {
          setErrorMsg(data.error || 'Erro ao submeter candidatura.');
        } else {
          setSuccessMsg(data.message);
          await onSessionRefresh();
        }
        return;
      }
      throw new Error('Static deployment fallback');
    } catch {
      if (session?.user.uid) {
        await applySupabaseMembership(session.user.uid, memberType, motivation, skills);
        setSuccessMsg(
          'Candidatura a membro registada! O seu cartão ficará em estado Candidato Pendente até aprovação da administração.',
        );
        await onSessionRefresh();
      } else {
        setErrorMsg('Erro de ligação ao servidor.');
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="my-auto w-full max-w-lg rounded-2xl border border-stone-200 bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4">
          <div>
            <h2 id="auth-modal-title" className="text-lg font-bold text-stone-900">
              {session ? 'Candidatura a Membro ORERA' : 'Entrar na Plataforma ORERA'}
            </h2>
            <p className="text-xs text-stone-500">
              Acesso seguro com Google à Área de Membros e Comunidade ORERA
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100"
            aria-label="Fechar janela"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          {errorMsg && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
              {errorMsg}
            </div>
          )}
          {statusNote && !errorMsg && (
            <div className="mb-4 rounded-lg border border-purple-200 bg-purple-50 px-3.5 py-2.5 text-sm text-[#3B0764]">
              {statusNote}
            </div>
          )}
          {successMsg && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <span>{successMsg}</span>
            </div>
          )}

          {!session ? (
            <div className="space-y-4">
              <p className="text-sm leading-relaxed text-stone-600">
                Inicie sessão com a sua conta Google para comentar publicações, atribuir estrelas,
                receber notificações de novos eventos e aceder à sua área reservada.
              </p>

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={signingIn}
                className="flex w-full items-center justify-center gap-3 rounded-xl bg-[#4C1D95] px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#3B0764] transition-colors disabled:opacity-60"
              >
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                {signingIn ? 'A sincronizar Conta Google...' : 'Continuar com Conta Google'}
              </button>

              {retryRedirect && (
                <button
                  type="button"
                  onClick={handleDirectRedirectRetry}
                  disabled={signingIn}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-purple-200 bg-purple-50 px-4 py-2.5 text-xs font-semibold text-[#4C1D95] hover:bg-purple-100 transition-colors"
                >
                  Entrar directamente com Google (sem janela popup)
                </button>
              )}

              {newTabAuthUrl && (
                <a
                  href={newTabAuthUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={onClose}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-purple-300 bg-purple-50 px-4 py-2.5 text-xs font-semibold text-[#4C1D95] hover:bg-purple-100 transition-colors"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  Abrir acesso rápido Google num separador seguro
                </a>
              )}

              <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-xs leading-relaxed text-stone-600">
                <div className="flex items-center gap-1.5 font-semibold text-stone-800 mb-1">
                  <Lock className="h-3.5 w-3.5 text-[#4C1D95]" aria-hidden="true" />
                  Controlo de Permissões e Segurança
                </div>
                Novos registos iniciam como visitante com alertas activos e podem submeter
                candidatura para adesão como membro ou voluntária sujeita a aprovação administrativa.
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-stone-900">{session.user.displayName}</p>
                  <p className="text-xs text-stone-500">
                    {session.user.email} · Perfil: {session.user.role}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-lg bg-purple-50 px-3.5 py-2.5 text-xs font-semibold text-[#4C1D95]">
                <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Formulário de Candidatura a Membro / Voluntária</span>
              </div>

              <form onSubmit={handleMemberApply} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-800 mb-1.5">
                    Modalidade de Adesão
                  </label>
                  <select
                    value={memberType}
                    onChange={(e) => setMemberType(e.target.value as 'membro' | 'voluntario')}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900"
                  >
                    <option value="membro">Membro da Associação</option>
                    <option value="voluntario">Voluntária Comunitária</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-800 mb-1.5">
                    Motivação para aderir à ORERA *
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={motivation}
                    onChange={(e) => setMotivation(e.target.value)}
                    placeholder="Conte como gostaria de contribuir para a rede..."
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-800 mb-1.5">
                    Áreas de Interesse / Competências
                  </label>
                  <input
                    type="text"
                    value={skills}
                    onChange={(e) => setSkills(e.target.value)}
                    placeholder="Ex: Mentoria escolar, apoio social, comunicação..."
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-lg bg-[#4C1D95] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#3B0764]"
                >
                  Submeter Pedido de Adesão
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
