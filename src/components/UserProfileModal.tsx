import React, { useCallback, useEffect, useState } from 'react';
import { MapPin, RefreshCw, ShieldCheck, User, UserCheck, UserPlus, X } from 'lucide-react';
import { authFetch } from '../lib/authClient';
import type { PublicUserProfile, SessionData } from '../types/orera';

interface UserProfileModalProps {
  userId: number | null;
  session: SessionData | null;
  onClose: () => void;
  onRequireAuth: () => void;
}

function getRoleBadgeLabel(role?: string): string {
  switch (role) {
    case 'superadministrador':
      return 'Superadministrador';
    case 'administrador':
      return 'Administrador';
    case 'coordenador':
      return 'Coordenador(a)';
    case 'editor':
      return 'Editor(a)';
    case 'voluntario':
      return 'Voluntário(a)';
    case 'membro':
      return 'Membro ORERA';
    default:
      return 'Comunidade ORERA';
  }
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  userId,
  session,
  onClose,
  onRequireAuth,
}) => {
  const [profile, setProfile] = useState<PublicUserProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [togglingFollow, setTogglingFollow] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadProfile = useCallback(async (id: number) => {
    setLoading(true);
    setError(null);
    try {
      const url = `./api/users/${id}/profile`;
      const res = session ? await authFetch(url).catch(() => fetch(url)) : await fetch(url);
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        const json = (await res.json()) as { profile?: PublicUserProfile };
        if (json.profile) {
          setProfile(json.profile);
          return;
        }
      }
      setError('Não foi possível carregar os dados deste perfil.');
    } catch {
      setError('Erro de ligação ao carregar o perfil.');
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    if (userId && userId > 0) {
      void loadProfile(userId);
    } else {
      setProfile(null);
    }
  }, [userId, loadProfile]);

  if (!userId) return null;

  const isOwnProfile = Boolean(session && session.user.id === userId);

  const handleToggleFollow = async () => {
    if (!session) {
      onRequireAuth();
      return;
    }
    if (!profile || isOwnProfile || togglingFollow) return;

    setTogglingFollow(true);
    setError(null);
    try {
      const endpoint = profile.isFollowing
        ? `./api/users/${profile.id}/unfollow`
        : `./api/users/${profile.id}/follow`;
      const method = profile.isFollowing ? 'DELETE' : 'POST';
      const res = await authFetch(endpoint, { method });
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        const json = (await res.json()) as {
          isFollowing?: boolean;
          followersCount?: number;
        };
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                isFollowing: Boolean(json.isFollowing),
                followersCount:
                  typeof json.followersCount === 'number'
                    ? json.followersCount
                    : prev.followersCount,
              }
            : null,
        );
      } else {
        const errJson = ct.includes('application/json') ? await res.json().catch(() => ({})) : {};
        setError((errJson as { error?: string }).error || 'Não foi possível actualizar.');
      }
    } catch {
      setError('Erro ao actualizar ligação com este perfil.');
    } finally {
      setTogglingFollow(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E103C]/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Perfil da comunidade ORERA"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-3xl border border-purple-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-purple-100 bg-[#FAF7FF] px-6 py-4">
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#5B21B6]">
            Perfil Comunitário ORERA
          </span>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full text-stone-500 hover:bg-purple-100 hover:text-[#2E1065]"
            aria-label="Fechar perfil"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <RefreshCw className="h-6 w-6 animate-spin text-[#5B21B6]" aria-hidden="true" />
              <p className="mt-2 text-xs text-stone-500">A carregar perfil...</p>
            </div>
          ) : error && !profile ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-center text-sm text-rose-800">
              {error}
            </div>
          ) : profile ? (
            <div className="flex flex-col items-center text-center">
              <div className="h-24 w-24 overflow-hidden rounded-full border-4 border-purple-100 bg-purple-100 shadow-sm flex items-center justify-center">
                {profile.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.displayName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <User className="h-10 w-10 text-[#5B21B6]" aria-hidden="true" />
                )}
              </div>

              <h2 className="mt-4 font-serif text-xl font-bold text-[#2E1065]">
                {profile.displayName}
              </h2>

              <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-purple-100 px-3 py-1 text-xs font-bold text-[#4C1D95]">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {getRoleBadgeLabel(profile.role)}
              </span>

              {profile.province && (
                <p className="mt-2 inline-flex items-center gap-1 text-xs text-stone-500">
                  <MapPin className="h-3.5 w-3.5 text-[#5B21B6]" aria-hidden="true" />
                  <span>{profile.province}</span>
                </p>
              )}

              <div className="mt-5 grid w-full grid-cols-2 gap-3 rounded-2xl border border-purple-100 bg-[#FAF7FF] p-3.5">
                <div>
                  <p className="text-lg font-extrabold text-[#2E1065] tabular-nums">
                    {profile.followersCount}
                  </p>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                    Seguidores
                  </p>
                </div>
                <div className="border-l border-purple-200/80">
                  <p className="text-lg font-extrabold text-[#2E1065] tabular-nums">
                    {profile.followingCount}
                  </p>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                    A seguir
                  </p>
                </div>
              </div>

              {profile.bio && (
                <p className="mt-4 text-sm leading-relaxed text-stone-600">{profile.bio}</p>
              )}

              {error && (
                <p className="mt-3 text-xs font-semibold text-rose-700">{error}</p>
              )}

              {!isOwnProfile && (
                <button
                  type="button"
                  onClick={handleToggleFollow}
                  disabled={togglingFollow}
                  className={`mt-6 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-bold transition-all cursor-pointer disabled:opacity-60 ${
                    profile.isFollowing
                      ? 'border border-purple-300 bg-purple-50 text-[#4C1D95] hover:border-rose-300 hover:bg-rose-50 hover:text-rose-800'
                      : 'bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] text-white shadow-sm hover:from-[#4C1D95] hover:to-[#3B0764]'
                  }`}
                >
                  {profile.isFollowing ? (
                    <>
                      <UserCheck className="h-4 w-4" aria-hidden="true" />
                      <span>{togglingFollow ? 'A actualizar...' : 'A seguir · Deixar de seguir'}</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-4 w-4" aria-hidden="true" />
                      <span>{togglingFollow ? 'A seguir...' : 'Seguir Utilizador'}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
