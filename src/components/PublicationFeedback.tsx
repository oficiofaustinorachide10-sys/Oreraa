import React, { useCallback, useEffect, useState } from 'react';
import { Check, Edit3, Lock, MapPin, MessageSquare, Send, ShieldCheck, Star, Trash2, User, UserPlus, X } from 'lucide-react';
import { authFetch } from '../lib/authClient';
import { UserProfileModal } from './UserProfileModal';
import {
  addLocalFallbackComment,
  deleteLocalFallbackComment,
  deleteSupabaseComment,
  fetchSupabasePublicationFeedback,
  getLocalFallbackEngagement,
  postSupabaseComment,
  subscribeExpressRealtime,
  subscribePublicationRealtime,
  toggleLocalFallbackStarLike,
  toggleSupabaseStarLike,
} from '../lib/supabaseData';
import type {
  PublicationComment,
  PublicationEntityType,
  PublicationSummary,
  SessionData,
} from '../types/orera';

function getRoleDisplayLabel(role?: string): string {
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

const EMPTY_SUMMARY: PublicationSummary = {
  averageStars: 0,
  ratingsCount: 0,
  totalStars: 0,
  likesCount: 0,
  userLiked: false,
  viewsCount: 0,
  commentsCount: 0,
  userRating: null,
};

interface PublicationActionBarProps {
  entityType: PublicationEntityType;
  entityId: number;
  summary?: PublicationSummary;
  session: SessionData | null;
  commentsExpanded?: boolean;
  onRequireAuth: () => void;
  onToggleComments?: () => void;
  onSummaryChange?: (next: PublicationSummary) => void;
}

export const PublicationActionBar: React.FC<PublicationActionBarProps> = ({
  entityType,
  entityId,
  summary,
  session,
  commentsExpanded = false,
  onRequireAuth,
  onToggleComments,
  onSummaryChange,
}) => {
  const [localSummary, setLocalSummary] = useState<PublicationSummary>(summary ?? EMPTY_SUMMARY);
  const [toggling, setToggling] = useState(false);

  useEffect(() => {
    if (summary) {
      setLocalSummary(summary);
    }
  }, [summary]);

  const handleStarRateClick = async (e: React.MouseEvent, starValue?: number) => {
    e.stopPropagation();
    if (!session) {
      onRequireAuth();
      return;
    }
    if (toggling) return;

    const alreadyStarred = Boolean(localSummary.userLiked || localSummary.userRating);
    // Stars are permanent once given — never delete, reduce, or overwrite
    if (alreadyStarred) {
      return;
    }

    setToggling(true);

    const targetRating = starValue ?? 5;
    const prevCount = localSummary.ratingsCount ?? localSummary.likesCount ?? 0;
    const prevTotal = localSummary.totalStars ?? prevCount * (localSummary.averageStars || 5);
    const hadRating = Boolean(localSummary.userRating);

    const nextCount = hadRating ? prevCount : prevCount + 1;
    const nextTotal = hadRating
      ? Math.max(0, prevTotal - (localSummary.userRating ?? 5) + targetRating)
      : prevTotal + targetRating;

    const optimistic: PublicationSummary = {
      ...localSummary,
      userLiked: true,
      likesCount: nextCount,
      ratingsCount: nextCount,
      totalStars: nextTotal,
      averageStars: nextCount > 0 ? Number((nextTotal / nextCount).toFixed(1)) : 5,
      userRating: targetRating,
    };
    setLocalSummary(optimistic);
    onSummaryChange?.(optimistic);

    try {
      let synced = false;

      // 1. Primary Express PostgreSQL / Persistent Snapshot backend
      try {
        const res = await authFetch(`./api/publications/${entityType}/${entityId}/stars`, {
          method: 'POST',
          body: JSON.stringify({ rating: targetRating }),
        });
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          const json = (await res.json()) as { summary?: PublicationSummary };
          if (json.summary) {
            setLocalSummary(json.summary);
            onSummaryChange?.(json.summary);
            synced = true;
          }
        }
      } catch {
        // Static GitHub Pages fallback below
      }

      // Mirror permanently to Supabase too so cross-account / static sync stays consistent
      const sbResult = await toggleSupabaseStarLike(entityType, entityId, session.user.uid).catch(
        () => null,
      );
      if (!synced && sbResult?.ok) {
        const refreshed = await fetchSupabasePublicationFeedback(
          entityType,
          entityId,
          session.user.uid,
        );
        if (refreshed.summary) {
          setLocalSummary(refreshed.summary);
          onSummaryChange?.(refreshed.summary);
          synced = true;
        }
      }

      if (!synced) {
        const localRes = toggleLocalFallbackStarLike(entityType, entityId, session.user.uid);
        const merged: PublicationSummary = {
          ...optimistic,
          likesCount: Math.max(optimistic.likesCount, localRes.summary.likesCount),
          userLiked: true,
          ratingsCount: Math.max(optimistic.ratingsCount, localRes.summary.likesCount),
          totalStars: Math.max(optimistic.totalStars, localRes.summary.likesCount * 5),
          userRating: targetRating,
        };
        setLocalSummary(merged);
        onSummaryChange?.(merged);
      }
    } finally {
      setToggling(false);
    }
  };

  const ratingsCount = localSummary.ratingsCount ?? localSummary.likesCount ?? 0;
  const averageStars = localSummary.averageStars ?? 0;
  const commentsCount = localSummary.commentsCount ?? 0;
  const liked = Boolean(localSummary.userLiked || localSummary.userRating);

  return (
    <div
      className="flex flex-wrap items-center gap-2"
      role="group"
      aria-label="Avaliações em estrelas e comentários"
    >
      <button
        type="button"
        onClick={(e) => handleStarRateClick(e)}
        disabled={toggling}
        aria-pressed={liked}
        title={
          session
            ? liked
              ? `Estrela registada permanentemente (${localSummary.userRating ?? 5}★)`
              : 'Dar estrela permanente'
            : 'Entre com Google para dar estrela'
        }
        className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition-all tabular-nums ${
          liked
            ? 'border-amber-300 bg-amber-50 text-amber-900 shadow-2xs cursor-default'
            : 'border-purple-200 bg-[#FAF7FF] text-[#2E1065] hover:border-amber-300 hover:bg-amber-50/70'
        }`}
      >
        <Star
          className={`h-4 w-4 transition-transform ${
            liked ? 'fill-amber-400 text-amber-500 scale-110' : 'text-[#5B21B6]'
          }`}
          aria-hidden="true"
        />
        <span>
          {ratingsCount > 0 ? `${ratingsCount} ★ (${averageStars.toFixed(1)})` : '0 ★'}
        </span>
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleComments?.();
        }}
        title="Ver e escrever comentários"
        aria-expanded={commentsExpanded}
        className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition-colors tabular-nums ${
          commentsExpanded
            ? 'border-[#5B21B6] bg-[#5B21B6] text-white'
            : 'border-purple-200 bg-[#FAF7FF] text-[#4C1D95] hover:border-purple-300 hover:bg-purple-50'
        }`}
      >
        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{commentsCount}</span>
      </button>
    </div>
  );
};

interface PublicationFeedbackPanelProps {
  entityType: PublicationEntityType;
  entityId: number;
  initialSummary?: PublicationSummary;
  session: SessionData | null;
  compact?: boolean;
  showActionBar?: boolean;
  onRequireAuth: () => void;
  onEngagementUpdated?: (nextSummary?: PublicationSummary) => Promise<void> | void;
}

export const PublicationFeedbackPanel: React.FC<PublicationFeedbackPanelProps> = ({
  entityType,
  entityId,
  initialSummary,
  session,
  compact = false,
  showActionBar = true,
  onRequireAuth,
  onEngagementUpdated,
}) => {
  const [summary, setSummary] = useState<PublicationSummary>(initialSummary ?? EMPTY_SUMMARY);
  const [comments, setComments] = useState<PublicationComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);
  const [savingStar, setSavingStar] = useState(false);
  const [hoverStar, setHoverStar] = useState<number | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<number | null>(null);
  const [editingText, setEditingText] = useState('');
  const [selectedAuthorCommentId, setSelectedAuthorCommentId] = useState<number | null>(null);
  const [profileModalUserId, setProfileModalUserId] = useState<number | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (initialSummary) {
      setSummary((prev) => ({
        ...prev,
        ...initialSummary,
        viewsCount: Math.max(prev.viewsCount ?? 0, initialSummary.viewsCount ?? 0),
      }));
    }
  }, [initialSummary]);

  const loadFeedback = useCallback(async () => {
    try {
      let loadedFromExpress = false;

      // 1. Express PostgreSQL backend is authoritative when active
      try {
        const url = `./api/publications/${entityType}/${entityId}/feedback`;
        const res = session ? await authFetch(url).catch(() => fetch(url)) : await fetch(url);
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          const json = (await res.json()) as {
            summary?: PublicationSummary;
            comments?: PublicationComment[];
          };
          if (json.summary) setSummary(json.summary);
          if (Array.isArray(json.comments)) setComments(json.comments);
          loadedFromExpress = true;
        }
      } catch {
        // Static deployment omits Express API
      }

      if (loadedFromExpress) return;

      // 2. Supabase fallback for static deployments
      const sbData = await fetchSupabasePublicationFeedback(
        entityType,
        entityId,
        session?.user.uid ?? null,
      );
      if (sbData.fromSupabase && sbData.summary && sbData.comments) {
        setSummary((prev) => ({
          ...sbData.summary!,
          viewsCount: Math.max(sbData.summary!.viewsCount, prev.viewsCount ?? 0),
        }));
        setComments(sbData.comments);
        return;
      }

      // 3. Static local fallback
      const local = getLocalFallbackEngagement(entityType, entityId, session?.user.uid ?? null);
      setSummary((prev) => ({
        ...local.summary,
        viewsCount: Math.max(local.summary.viewsCount, prev.viewsCount ?? 0),
      }));
      setComments(local.comments);
    } finally {
      setLoading(false);
    }
  }, [entityType, entityId, session]);

  useEffect(() => {
    setLoading(true);
    void loadFeedback();
    const unsubSb = subscribePublicationRealtime(entityType, entityId, () => {
      void loadFeedback();
    });
    const unsubSse = subscribeExpressRealtime((evt) => {
      if (
        !evt.entityType ||
        (evt.entityType === entityType && Number(evt.entityId) === entityId) ||
        evt.topic === 'engagement'
      ) {
        void loadFeedback();
      }
    });
    return () => {
      unsubSb();
      unsubSse();
    };
  }, [entityType, entityId, loadFeedback]);

  const handleSelectStars = async (rating: number) => {
    if (!session) {
      onRequireAuth();
      return;
    }
    if (summary.userRating || summary.userLiked) {
      setFeedbackMsg({
        ok: true,
        text: `A sua avaliação permanente (${summary.userRating ?? 5} estrela(s)) já está registada e não pode ser alterada.`,
      });
      return;
    }
    setSavingStar(true);
    setFeedbackMsg(null);
    try {
      const res = await authFetch(`./api/publications/${entityType}/${entityId}/stars`, {
        method: 'POST',
        body: JSON.stringify({ rating }),
      });
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        const json = (await res.json()) as {
          summary?: PublicationSummary;
          alreadyStarred?: boolean;
          message?: string;
        };
        if (json.summary) {
          setSummary(json.summary);
          await onEngagementUpdated?.(json.summary);
          setFeedbackMsg({
            ok: true,
            text:
              json.message ||
              `Avaliação permanente de ${rating} estrela(s) registada na sua conta.`,
          });
          void toggleSupabaseStarLike(entityType, entityId, session.user.uid).catch(() => null);
          return;
        }
      }
      const sbRes = await toggleSupabaseStarLike(entityType, entityId, session.user.uid);
      if (sbRes?.ok) {
        await loadFeedback();
        setFeedbackMsg({
          ok: true,
          text: 'Estrela registada permanentemente na sua conta.',
        });
      }
    } catch {
      setFeedbackMsg({ ok: false, text: 'Não foi possível guardar a avaliação em estrelas.' });
    } finally {
      setSavingStar(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) {
      onRequireAuth();
      return;
    }
    const clean = commentText.trim();
    if (!clean) return;
    setSubmittingComment(true);
    setFeedbackMsg(null);

    try {
      let postedComment: PublicationComment | null = null;
      let nextSummary: PublicationSummary | null = null;

      try {
        const res = await authFetch(`./api/publications/${entityType}/${entityId}/comments`, {
          method: 'POST',
          body: JSON.stringify({ content: clean }),
        });
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          const json = (await res.json()) as {
            comment?: PublicationComment;
            summary?: PublicationSummary;
          };
          if (json.comment) postedComment = json.comment;
          if (json.summary) nextSummary = json.summary;
        }
      } catch {
        // Static mode
      }

      if (!postedComment) {
        const sbPosted = await postSupabaseComment(
          entityType,
          entityId,
          {
            userId: session.user.uid,
            displayName: session.user.displayName,
            avatarUrl: session.user.avatarUrl || '',
          },
          clean,
        );
        if (sbPosted) {
          postedComment = sbPosted;
        }
      }

      if (!postedComment) {
        const localRes = addLocalFallbackComment(
          entityType,
          entityId,
          {
            userId: session.user.uid,
            displayName: session.user.displayName,
            avatarUrl: session.user.avatarUrl || '',
          },
          clean,
        );
        postedComment = localRes.comment;
        nextSummary = localRes.summary;
      }

      setCommentText('');
      setComments((prev) => {
        if (prev.some((c) => c.id === postedComment!.id)) return prev;
        return [postedComment!, ...prev];
      });
      const updatedSummary: PublicationSummary = nextSummary ?? {
        ...summary,
        commentsCount: (summary.commentsCount ?? 0) + 1,
      };
      setSummary(updatedSummary);
      await onEngagementUpdated?.(updatedSummary);
    } catch {
      setFeedbackMsg({ ok: false, text: 'Não foi possível enviar o comentário.' });
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleSaveEditComment = async (commentId: number) => {
    const clean = editingText.trim();
    if (clean.length < 2) return;
    try {
      const res = await authFetch(`./api/publications/comments/${commentId}`, {
        method: 'PATCH',
        body: JSON.stringify({ content: clean }),
      });
      if (res.ok) {
        const json = (await res.json()) as { comment?: PublicationComment };
        if (json.comment) {
          setComments((prev) => prev.map((c) => (c.id === commentId ? json.comment! : c)));
        }
        setEditingCommentId(null);
        setEditingText('');
      }
    } catch {
      setFeedbackMsg({ ok: false, text: 'Não foi possível editar o comentário.' });
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    if (!session) {
      onRequireAuth();
      return;
    }
    try {
      await authFetch(`./api/publications/comments/${commentId}`, { method: 'DELETE' }).catch(
        () => null,
      );
      await deleteSupabaseComment(commentId);
      deleteLocalFallbackComment(entityType, entityId, commentId);

      setComments((prev) => prev.filter((c) => c.id !== commentId));
      const updatedSummary: PublicationSummary = {
        ...summary,
        commentsCount: Math.max(0, (summary.commentsCount ?? 1) - 1),
      };
      setSummary(updatedSummary);
      await onEngagementUpdated?.(updatedSummary);
    } catch {
      // Ignore error
    }
  };

  const isModerator =
    session &&
    ['editor', 'coordenador', 'administrador', 'superadministrador'].includes(session.user.role);
  const displayedStars = hoverStar ?? summary.userRating ?? 0;

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      {showActionBar && (
        <div className="rounded-2xl border border-purple-100 bg-[#FAF7FF] px-4 py-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <PublicationActionBar
              entityType={entityType}
              entityId={entityId}
              summary={summary}
              session={session}
              onRequireAuth={onRequireAuth}
              onSummaryChange={(next) => {
                setSummary(next);
                void onEngagementUpdated?.(next);
              }}
            />
            <span className="text-[11px] font-medium text-stone-500">
              {session
                ? `Conectada(o) como ${session.user.displayName}`
                : 'Entre com Google para avaliar e comentar'}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-purple-100/80 pt-2">
            <span className="text-xs font-bold text-[#2E1065]">
              {summary.userRating || summary.userLiked
                ? `Avaliação permanente (${summary.userRating ?? 5}★):`
                : 'Avaliar publicação (1 a 5 estrelas):'}
            </span>
            <div className="flex items-center gap-1" role="radiogroup" aria-label="Escolher de 1 a 5 estrelas">
              {[1, 2, 3, 4, 5].map((star) => {
                const active = star <= displayedStars;
                const locked = Boolean(summary.userRating || summary.userLiked);
                return (
                  <button
                    key={star}
                    type="button"
                    disabled={savingStar || locked}
                    onMouseEnter={() => {
                      if (!locked) setHoverStar(star);
                    }}
                    onMouseLeave={() => setHoverStar(null)}
                    onClick={() => void handleSelectStars(star)}
                    aria-label={`${star} estrela${star > 1 ? 's' : ''}`}
                    className={`flex h-9 w-9 items-center justify-center rounded-md transition-transform ${
                      locked ? 'cursor-default' : 'hover:scale-110'
                    } disabled:opacity-90`}
                  >
                    <Star
                      className={`h-5 w-5 ${
                        active ? 'fill-amber-400 text-amber-500' : 'text-stone-300'
                      }`}
                    />
                  </button>
                );
              })}
              <span className="ml-2 text-xs font-bold text-stone-600 tabular-nums">
                {summary.ratingsCount > 0
                  ? `${summary.averageStars.toFixed(1)} ★ (${summary.ratingsCount})`
                  : 'Sem avaliações'}
              </span>
            </div>
          </div>
        </div>
      )}

      {feedbackMsg && (
        <div
          className={`rounded-xl border px-3.5 py-2 text-xs ${
            feedbackMsg.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {feedbackMsg.text}
        </div>
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="font-serif text-sm font-bold text-[#2E1065] flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-[#5B21B6]" aria-hidden="true" />
            <span>Comentários ({summary.commentsCount ?? comments.length})</span>
          </h4>
        </div>

        {session ? (
          <form onSubmit={handlePostComment} className="space-y-2">
            <div className="flex items-start gap-2.5">
              <div className="mt-1 h-8 w-8 overflow-hidden rounded-full border border-purple-200 bg-purple-100 flex items-center justify-center shrink-0">
                {session.user.avatarUrl ? (
                  <img
                    src={session.user.avatarUrl}
                    alt={session.user.displayName}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <User className="h-4 w-4 text-[#5B21B6]" aria-hidden="true" />
                )}
              </div>
              <textarea
                rows={2}
                required
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={`Escreva o seu comentário como ${session.user.displayName}...`}
                className="flex-1 rounded-xl border border-purple-200 bg-white px-3.5 py-2 text-xs sm:text-sm text-stone-900 focus:border-[#5B21B6] focus:outline-none"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submittingComment || !commentText.trim()}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-4 py-1.5 text-xs font-semibold text-white hover:from-[#4C1D95] hover:to-[#3B0764] disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {submittingComment ? 'A publicar...' : 'Publicar Comentário'}
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={onRequireAuth}
            className="w-full rounded-xl border border-dashed border-purple-300 bg-[#FAF7FF] px-4 py-3 text-left transition-colors hover:border-[#5B21B6] hover:bg-purple-50 flex items-center justify-between gap-3"
          >
            <span className="flex items-center gap-2 text-xs text-stone-700">
              <Lock className="h-4 w-4 text-[#5B21B6] shrink-0" aria-hidden="true" />
              <span>
                Inicie sessão com a sua conta Google para comentar e avaliar com estrelas.
              </span>
            </span>
            <span className="rounded-full bg-[#4C1D95] px-3.5 py-1.5 text-[11px] font-bold text-white shrink-0">
              Entrar com Google
            </span>
          </button>
        )}

        {loading ? (
          <p className="text-xs text-stone-500">A carregar comentários...</p>
        ) : comments.length === 0 ? (
          <p className="text-xs text-stone-500">
            Ainda não existem comentários. Seja a primeira pessoa a comentar.
          </p>
        ) : (
          <div className={`space-y-2.5 ${compact ? 'max-h-56 overflow-y-auto pr-1' : ''}`}>
            {comments.map((c) => {
              const isAuthor = Boolean(
                session &&
                  (String(c.userId) === String(session.user.id) ||
                    String(c.userId) === String(session.user.uid)),
              );
              const canEditOrDelete = isAuthor || Boolean(isModerator);
              const isEditing = editingCommentId === c.id;

              return (
                <div
                  key={c.id}
                  className="rounded-xl border border-purple-100 bg-white p-3 text-sm space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const numericUid = Number(c.userId);
                        if (Number.isInteger(numericUid) && numericUid > 0) {
                          setProfileModalUserId(numericUid);
                        } else {
                          setSelectedAuthorCommentId((prev) => (prev === c.id ? null : c.id));
                        }
                      }}
                      className="flex min-h-[44px] items-center gap-2.5 min-w-0 text-left group cursor-pointer"
                      title="Ver perfil e seguir utilizador"
                    >
                      <div className="h-9 w-9 rounded-full overflow-hidden border border-purple-200 bg-purple-100 flex items-center justify-center shrink-0">
                        {c.authorAvatar ? (
                          <img
                            src={c.authorAvatar}
                            alt={c.authorName}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="text-[11px] font-bold text-[#4C1D95]">
                            {(c.authorName || 'O').slice(0, 2).toUpperCase()}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-xs font-bold text-[#2E1065] group-hover:underline truncate">
                            {c.authorName}
                          </p>
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-purple-50 border border-purple-100 px-2 py-0.5 text-[10px] font-semibold text-[#5B21B6]">
                            {c.authorRole === 'superadministrador' && (
                              <ShieldCheck className="h-2.5 w-2.5 text-amber-600" aria-hidden="true" />
                            )}
                            {getRoleDisplayLabel(c.authorRole)}
                          </span>
                          {Number(c.userId) > 0 && session?.user.id !== Number(c.userId) && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#5B21B6] opacity-80 group-hover:opacity-100">
                              <UserPlus className="h-3 w-3" aria-hidden="true" />
                              Perfil
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-stone-400 tabular-nums">
                          {new Date(c.createdAt).toLocaleString('pt-PT', {
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                          {c.editedAt && ' · Editado'}
                        </p>
                      </div>
                    </button>
                    {canEditOrDelete && !isEditing && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCommentId(c.id);
                            setEditingText(c.content);
                          }}
                          className="rounded-lg p-1 text-stone-400 hover:bg-purple-50 hover:text-[#5B21B6]"
                          aria-label="Editar comentário"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteComment(c.id)}
                          className="rounded-lg p-1 text-stone-400 hover:bg-red-50 hover:text-red-700"
                          aria-label="Eliminar comentário"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {selectedAuthorCommentId === c.id && (
                    <div className="ml-10 rounded-xl border border-purple-100 bg-[#FAF7FF] p-3 flex items-center gap-3">
                      <div className="h-10 w-10 rounded-full overflow-hidden border border-purple-200 bg-white flex items-center justify-center shrink-0">
                        {c.authorAvatar ? (
                          <img
                            src={c.authorAvatar}
                            alt={c.authorName}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <User className="h-5 w-5 text-[#5B21B6]" aria-hidden="true" />
                        )}
                      </div>
                      <div className="min-w-0 text-[11px]">
                        <p className="font-bold text-[#2E1065] truncate">{c.authorName}</p>
                        <p className="text-[#5B21B6] font-semibold">
                          {getRoleDisplayLabel(c.authorRole)}
                        </p>
                        {c.authorProvince && (
                          <p className="text-stone-500 flex items-center gap-1 mt-0.5">
                            <MapPin className="h-3 w-3" aria-hidden="true" />
                            <span>{c.authorProvince}</span>
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {isEditing ? (
                    <div className="pl-9 space-y-2">
                      <textarea
                        rows={2}
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        className="w-full rounded-xl border border-purple-200 px-3 py-1.5 text-xs text-stone-900 focus:border-[#5B21B6] focus:outline-none"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingCommentId(null)}
                          className="inline-flex items-center gap-1 rounded-full border border-stone-200 px-2.5 py-1 text-[11px] font-semibold text-stone-600 hover:bg-stone-50"
                        >
                          <X className="h-3 w-3" /> Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSaveEditComment(c.id)}
                          className="inline-flex items-center gap-1 rounded-full bg-[#4C1D95] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#3B0764]"
                        >
                          <Check className="h-3 w-3" /> Guardar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs leading-relaxed text-stone-700 whitespace-pre-line pl-9">
                      {c.content}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <UserProfileModal
        userId={profileModalUserId}
        session={session}
        onClose={() => setProfileModalUserId(null)}
        onRequireAuth={onRequireAuth}
      />
    </div>
  );
};
