import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Lock, MessageSquare, Send, Star, Trash2, User } from 'lucide-react';
import { authFetch } from '../lib/authClient';
import {
  addLocalFallbackComment,
  deleteLocalFallbackComment,
  deleteSupabaseComment,
  fetchSupabasePublicationFeedback,
  getLocalFallbackEngagement,
  postSupabaseComment,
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

  const handleStarLikeClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!session) {
      onRequireAuth();
      return;
    }
    if (toggling) return;
    setToggling(true);

    // Optimistic update
    const nextLiked = !localSummary.userLiked;
    const optimisticCount = Math.max(0, (localSummary.likesCount ?? 0) + (nextLiked ? 1 : -1));
    const optimistic: PublicationSummary = {
      ...localSummary,
      userLiked: nextLiked,
      likesCount: optimisticCount,
      ratingsCount: optimisticCount,
      totalStars: optimisticCount,
      averageStars: optimisticCount > 0 ? 5 : 0,
      userRating: nextLiked ? 5 : null,
    };
    setLocalSummary(optimistic);
    onSummaryChange?.(optimistic);

    try {
      let synced = false;

      // 1. Try Express API if active
      try {
        const res = await authFetch(`./api/publications/${entityType}/${entityId}/like`, {
          method: 'POST',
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
        // Static GitHub Pages environment has no /api
      }

      // 2. Sync to Supabase publication_likes
      const sbResult = await toggleSupabaseStarLike(entityType, entityId, session.user.uid);
      if (sbResult?.ok) {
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

      // 3. Local static fallback if neither backend nor Supabase SQL tables are provisioned yet
      if (!synced) {
        const localRes = toggleLocalFallbackStarLike(entityType, entityId, session.user.uid);
        const merged: PublicationSummary = {
          ...optimistic,
          likesCount: localRes.summary.likesCount,
          userLiked: localRes.summary.userLiked,
          ratingsCount: localRes.summary.likesCount,
          totalStars: localRes.summary.likesCount,
        };
        setLocalSummary(merged);
        onSummaryChange?.(merged);
      }
    } finally {
      setToggling(false);
    }
  };

  const likesCount = localSummary.likesCount ?? 0;
  const commentsCount = localSummary.commentsCount ?? 0;
  const viewsCount = localSummary.viewsCount ?? 0;
  const liked = Boolean(localSummary.userLiked);

  return (
    <div
      className="flex flex-wrap items-center gap-2"
      role="group"
      aria-label="Reações, comentários e visualizações"
    >
      {/* Direct Star Like Toggle */}
      <button
        type="button"
        onClick={handleStarLikeClick}
        disabled={toggling}
        aria-pressed={liked}
        title={
          session
            ? liked
              ? 'Remover estrela (descurtir)'
              : 'Dar estrela (curtir)'
            : 'Entre com Google para dar estrela'
        }
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-all tabular-nums ${
          liked
            ? 'border-amber-300 bg-amber-50 text-amber-800 shadow-2xs'
            : 'border-purple-200 bg-[#FAF7FF] text-[#2E1065] hover:border-amber-300 hover:bg-amber-50/70'
        }`}
      >
        <Star
          className={`h-4 w-4 transition-transform ${
            liked ? 'fill-amber-400 text-amber-500 scale-110' : 'text-[#5B21B6]'
          }`}
          aria-hidden="true"
        />
        <span>{likesCount}</span>
      </button>

      {/* Comments Toggle Button */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleComments?.();
        }}
        title="Ver e escrever comentários"
        aria-expanded={commentsExpanded}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors tabular-nums ${
          commentsExpanded
            ? 'border-[#5B21B6] bg-[#5B21B6] text-white'
            : 'border-purple-200 bg-[#FAF7FF] text-[#4C1D95] hover:border-purple-300 hover:bg-purple-50'
        }`}
      >
        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{commentsCount}</span>
      </button>

      {/* Real-time Views Counter */}
      <span
        className="inline-flex items-center gap-1.5 rounded-full border border-purple-100 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-600 tabular-nums"
        title="Total de visualizações em tempo real"
      >
        <Eye className="h-3.5 w-3.5 text-[#5B21B6]" aria-hidden="true" />
        <span>{viewsCount}</span>
      </span>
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
      let loadedFromRemote = false;

      // 1. Check Supabase Realtime database first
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
        loadedFromRemote = true;
      }

      // 2. Also query Express backend if active and merge
      try {
        const url = `./api/publications/${entityType}/${entityId}/feedback`;
        const res = session ? await authFetch(url).catch(() => fetch(url)) : await fetch(url);
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          const json = (await res.json()) as {
            summary?: PublicationSummary;
            comments?: PublicationComment[];
          };
          if (!loadedFromRemote) {
            if (json.summary) setSummary(json.summary);
            if (Array.isArray(json.comments)) setComments(json.comments);
            loadedFromRemote = true;
          } else if (json.summary) {
            setSummary((prev) => ({
              ...prev,
              viewsCount: Math.max(prev.viewsCount ?? 0, json.summary?.viewsCount ?? 0),
            }));
          }
        }
      } catch {
        // Static deployment omits Express API
      }

      // 3. Static local fallback if neither remote source returned records
      if (!loadedFromRemote) {
        const local = getLocalFallbackEngagement(entityType, entityId, session?.user.uid ?? null);
        setSummary((prev) => ({
          ...local.summary,
          viewsCount: Math.max(local.summary.viewsCount, prev.viewsCount ?? 0),
        }));
        setComments(local.comments);
      }
    } finally {
      setLoading(false);
    }
  }, [entityType, entityId, session]);

  useEffect(() => {
    setLoading(true);
    void loadFeedback();
    const unsub = subscribePublicationRealtime(entityType, entityId, () => {
      void loadFeedback();
    });
    return () => unsub();
  }, [entityType, entityId, loadFeedback]);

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

      // 1. Try Express backend if running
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

      // 2. Persist in Supabase real-time comments table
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

      // 3. Fallback local store if neither backend nor Supabase table responded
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

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      {showActionBar && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-purple-100 bg-[#FAF7FF] px-4 py-3">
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
              : 'Entre com Google para dar estrela e comentar'}
          </span>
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

      {/* Real-time Comments Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="font-serif text-sm font-bold text-[#2E1065] flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-[#5B21B6]" aria-hidden="true" />
            <span>Comentários em Tempo Real ({summary.commentsCount ?? comments.length})</span>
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
                rows={compact ? 2 : 2}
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
                Inicie sessão com a sua conta Google para comentar e dar estrela nesta publicação.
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
          <p className="text-xs text-stone-500">Ainda não existem comentários. Seja a primeira pessoa a comentar.</p>
        ) : (
          <div className={`space-y-2.5 ${compact ? 'max-h-56 overflow-y-auto pr-1' : ''}`}>
            {comments.map((c) => {
              const canDelete = Boolean(
                session &&
                  (String(c.userId) === String(session.user.id) ||
                    String(c.userId) === String(session.user.uid) ||
                    isModerator),
              );
              return (
                <div
                  key={c.id}
                  className="rounded-xl border border-purple-100 bg-white p-3 text-sm space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="h-7 w-7 rounded-full overflow-hidden bg-purple-100 flex items-center justify-center shrink-0">
                        {c.authorAvatar ? (
                          <img
                            src={c.authorAvatar}
                            alt={c.authorName}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <User className="h-3.5 w-3.5 text-[#5B21B6]" aria-hidden="true" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#2E1065] truncate">{c.authorName}</p>
                        <p className="text-[10px] text-stone-400">
                          {new Date(c.createdAt).toLocaleString('pt-PT', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </div>
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeleteComment(c.id)}
                        className="rounded-lg p-1 text-stone-400 hover:bg-red-50 hover:text-red-700 shrink-0"
                        aria-label="Eliminar comentário"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-xs leading-relaxed text-stone-700 whitespace-pre-line pl-9">
                    {c.content}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
