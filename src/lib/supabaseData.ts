import type { User as SupabaseUser } from '@supabase/supabase-js';
import { ensureSupabaseClient, getSupabaseClient } from './supabase';
import type {
  MemberCardInfo,
  MembershipInfo,
  PublicationComment,
  PublicationEntityType,
  PublicationSummary,
} from '../types/orera';

export const ADMIN_OWNER_EMAIL = 'oficiorachide2003@gmail.com';

export function isOwnerAdminEmail(email: string | null | undefined): boolean {
  return (email || '').trim().toLowerCase() === ADMIN_OWNER_EMAIL;
}

export interface SupabaseProfileRecord {
  id: string;
  email: string;
  display_name: string;
  avatar_url: string;
  phone?: string;
  role: string;
  profile_completed: boolean;
  email_notifications: boolean;
  notification_permission_status?: string;
  created_at?: string;
}

export interface SyncedProfileOutcome {
  profile: SupabaseProfileRecord;
  needsDisplayNameSetup: boolean;
  isReturningUser: boolean;
}

const LOCAL_PROFILE_PREFIX = 'orera_sb_profile_v1:';
const LOCAL_ENGAGEMENT_PREFIX = 'orera_local_eng_v1:';
const LOCAL_MEMBERSHIP_PREFIX = 'orera_sb_membership_v1:';
const LOCAL_CARD_PREFIX = 'orera_sb_card_v1:';

function getMetadataString(meta: Record<string, unknown> | undefined, key: string): string {
  if (!meta) return '';
  const val = meta[key];
  return typeof val === 'string' ? val.trim() : '';
}

function defaultDisplayNameFromUser(user: SupabaseUser): string {
  const meta = user.user_metadata as Record<string, unknown> | undefined;
  return (
    getMetadataString(meta, 'full_name') ||
    getMetadataString(meta, 'name') ||
    (user.email ? user.email.split('@')[0] : '') ||
    'Membro ORERA'
  );
}

function defaultAvatarFromUser(user: SupabaseUser): string {
  const meta = user.user_metadata as Record<string, unknown> | undefined;
  return getMetadataString(meta, 'avatar_url') || getMetadataString(meta, 'picture') || '';
}

function readLocalProfile(userId: string): SupabaseProfileRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${LOCAL_PROFILE_PREFIX}${userId}`);
    if (!raw) return null;
    return JSON.parse(raw) as SupabaseProfileRecord;
  } catch {
    return null;
  }
}

function writeLocalProfile(record: SupabaseProfileRecord): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${LOCAL_PROFILE_PREFIX}${record.id}`, JSON.stringify(record));
  } catch {
    // Ignore storage quota errors
  }
}

export async function syncSupabaseProfile(
  authUser: SupabaseUser,
): Promise<SyncedProfileOutcome> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  const fallbackName = defaultDisplayNameFromUser(authUser);
  const fallbackAvatar = defaultAvatarFromUser(authUser);
  const email = (authUser.email || '').trim().toLowerCase();
  const ownerAdmin = isOwnerAdminEmail(email);

  const localCached = readLocalProfile(authUser.id);

  if (sb) {
    try {
      const { data: existing, error } = await sb
        .from('profiles')
        .select(
          'id, email, display_name, avatar_url, role, profile_completed, email_notifications, created_at',
        )
        .eq('id', authUser.id)
        .maybeSingle();

      if (!error && existing) {
        const record = existing as SupabaseProfileRecord;
        const updates: Record<string, unknown> = {};
        if (!record.avatar_url && fallbackAvatar) {
          updates.avatar_url = fallbackAvatar;
          record.avatar_url = fallbackAvatar;
        }
        if (ownerAdmin && record.role !== 'superadministrador') {
          updates.role = 'superadministrador';
          record.role = 'superadministrador';
        }
        if (Object.keys(updates).length > 0) {
          updates.updated_at = new Date().toISOString();
          await sb.from('profiles').update(updates).eq('id', authUser.id);
        }
        writeLocalProfile(record);
        return {
          profile: record,
          needsDisplayNameSetup: !record.profile_completed,
          isReturningUser: Boolean(record.profile_completed),
        };
      }

      if (!error && !existing) {
        const newProfile: SupabaseProfileRecord = {
          id: authUser.id,
          email,
          display_name: localCached?.display_name || fallbackName,
          avatar_url: fallbackAvatar,
          role: ownerAdmin ? 'superadministrador' : 'visitante',
          profile_completed: Boolean(localCached?.profile_completed),
          email_notifications: true,
        };
        const { data: inserted, error: insertError } = await sb
          .from('profiles')
          .upsert(
            {
              id: newProfile.id,
              email: newProfile.email,
              display_name: newProfile.display_name,
              avatar_url: newProfile.avatar_url,
              role: newProfile.role,
              profile_completed: newProfile.profile_completed,
              email_notifications: newProfile.email_notifications,
            },
            { onConflict: 'id' },
          )
          .select(
            'id, email, display_name, avatar_url, role, profile_completed, email_notifications, created_at',
          )
          .single();

        if (!insertError && inserted) {
          const saved = inserted as SupabaseProfileRecord;
          if (ownerAdmin) saved.role = 'superadministrador';
          writeLocalProfile(saved);
          return {
            profile: saved,
            needsDisplayNameSetup: !saved.profile_completed,
            isReturningUser: Boolean(saved.profile_completed),
          };
        }
      }
    } catch {
      // Fall back to local cache if profiles table hasn't been created yet
    }
  }

  if (localCached) {
    if (ownerAdmin && localCached.role !== 'superadministrador') {
      localCached.role = 'superadministrador';
      writeLocalProfile(localCached);
    }
    return {
      profile: localCached,
      needsDisplayNameSetup: !localCached.profile_completed,
      isReturningUser: Boolean(localCached.profile_completed),
    };
  }

  const starter: SupabaseProfileRecord = {
    id: authUser.id,
    email,
    display_name: fallbackName,
    avatar_url: fallbackAvatar,
    role: ownerAdmin ? 'superadministrador' : 'visitante',
    profile_completed: false,
    email_notifications: true,
  };
  writeLocalProfile(starter);
  return {
    profile: starter,
    needsDisplayNameSetup: true,
    isReturningUser: false,
  };
}

export async function saveSupabaseDisplayName(
  authUser: SupabaseUser,
  displayName: string,
): Promise<SupabaseProfileRecord> {
  const cleanName = displayName.trim();
  const avatarUrl = defaultAvatarFromUser(authUser);
  const email = (authUser.email || '').trim().toLowerCase();
  const ownerAdmin = isOwnerAdminEmail(email);
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());

  const existingLocal = readLocalProfile(authUser.id);
  const resolvedRole = ownerAdmin
    ? 'superadministrador'
    : existingLocal?.role || 'visitante';

  const nextRecord: SupabaseProfileRecord = {
    id: authUser.id,
    email,
    display_name: cleanName,
    avatar_url: existingLocal?.avatar_url || avatarUrl,
    role: resolvedRole,
    profile_completed: true,
    email_notifications: existingLocal?.email_notifications ?? true,
  };

  if (sb) {
    try {
      const { data, error } = await sb
        .from('profiles')
        .upsert(
          {
            id: authUser.id,
            email,
            display_name: cleanName,
            avatar_url: nextRecord.avatar_url,
            role: resolvedRole,
            profile_completed: true,
            email_notifications: true,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' },
        )
        .select(
          'id, email, display_name, avatar_url, role, profile_completed, email_notifications, created_at',
        )
        .single();

      if (!error && data) {
        const saved = data as SupabaseProfileRecord;
        if (ownerAdmin) saved.role = 'superadministrador';
        writeLocalProfile(saved);
        return saved;
      }
    } catch {
      // Fallback below
    }
  }

  writeLocalProfile(nextRecord);
  return nextRecord;
}

export async function saveSupabaseProfileDetails(
  authUser: SupabaseUser,
  updates: {
    displayName?: string;
    avatarUrl?: string | null;
    phone?: string | null;
    notificationPermissionStatus?: string;
  },
): Promise<SupabaseProfileRecord> {
  const email = (authUser.email || '').trim().toLowerCase();
  const ownerAdmin = isOwnerAdminEmail(email);
  const existingLocal = readLocalProfile(authUser.id);
  const resolvedRole = ownerAdmin
    ? 'superadministrador'
    : existingLocal?.role || 'visitante';

  const cleanName =
    updates.displayName !== undefined
      ? updates.displayName.trim() || existingLocal?.display_name || defaultDisplayNameFromUser(authUser)
      : existingLocal?.display_name || defaultDisplayNameFromUser(authUser);

  const nextAvatar =
    updates.avatarUrl === undefined
      ? existingLocal?.avatar_url || defaultAvatarFromUser(authUser)
      : updates.avatarUrl || '';

  const nextRecord: SupabaseProfileRecord = {
    id: authUser.id,
    email,
    display_name: cleanName,
    avatar_url: nextAvatar,
    phone: updates.phone !== undefined ? updates.phone || '' : existingLocal?.phone || '',
    role: resolvedRole,
    profile_completed: true,
    email_notifications: existingLocal?.email_notifications ?? true,
    notification_permission_status:
      updates.notificationPermissionStatus ?? existingLocal?.notification_permission_status,
  };

  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (sb) {
    try {
      const { data, error } = await sb
        .from('profiles')
        .upsert(
          {
            id: authUser.id,
            email,
            display_name: cleanName,
            avatar_url: nextAvatar,
            role: resolvedRole,
            profile_completed: true,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' },
        )
        .select(
          'id, email, display_name, avatar_url, role, profile_completed, email_notifications, created_at',
        )
        .single();

      if (!error && data) {
        const saved = {
          ...(data as SupabaseProfileRecord),
          phone: nextRecord.phone,
        };
        if (ownerAdmin) saved.role = 'superadministrador';
        writeLocalProfile(saved);
        return saved;
      }
    } catch {
      // Fall back to local cache
    }
  }

  writeLocalProfile(nextRecord);
  return nextRecord;
}

export async function sendSupabaseWelcomeEmail(
  authUser: SupabaseUser,
  displayName: string,
): Promise<void> {
  const email = (authUser.email || '').trim().toLowerCase();
  if (!email) return;

  const sentKey = `orera_welcome_email_sent:${authUser.id}`;
  if (typeof window !== 'undefined' && window.localStorage.getItem(sentKey) === '1') {
    return;
  }

  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) return;

  try {
    await sb.functions.invoke('send-welcome-email', {
      body: {
        userId: authUser.id,
        email,
        displayName,
      },
    });
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(sentKey, '1');
    }
  } catch {
    // Edge function may not be deployed in local dev
  }
}

export async function fetchSupabaseActiveMembersCount(): Promise<number | null> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) return null;
  try {
    const { count, error } = await sb
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('profile_completed', true);
    if (error || typeof count !== 'number') return null;
    return count;
  } catch {
    return null;
  }
}

export function subscribeActiveMembersRealtime(onUpdate: () => void): () => void {
  let active = true;
  let cleanup: (() => void) | null = null;

  void ensureSupabaseClient().then((sb) => {
    if (!active || !sb) return;
    const channel = sb
      .channel('orera-active-members-count')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'profiles' },
        () => {
          onUpdate();
        },
      )
      .subscribe();
    cleanup = () => {
      void sb.removeChannel(channel);
    };
  });

  return () => {
    active = false;
    if (cleanup) cleanup();
  };
}

// =========================================================================
// Engagement Helpers (Star Likes, Comments, Views) with Realtime Support
// =========================================================================

interface LocalEngBucket {
  likesUserIds: string[];
  viewsCount: number;
  comments: PublicationComment[];
}

function getLocalEngKey(entityType: PublicationEntityType, entityId: number) {
  return `${LOCAL_ENGAGEMENT_PREFIX}${entityType}:${entityId}`;
}

function readLocalEng(entityType: PublicationEntityType, entityId: number): LocalEngBucket {
  if (typeof window === 'undefined') {
    return { likesUserIds: [], viewsCount: 0, comments: [] };
  }
  try {
    const raw = window.localStorage.getItem(getLocalEngKey(entityType, entityId));
    if (!raw) return { likesUserIds: [], viewsCount: 0, comments: [] };
    return JSON.parse(raw) as LocalEngBucket;
  } catch {
    return { likesUserIds: [], viewsCount: 0, comments: [] };
  }
}

function writeLocalEng(
  entityType: PublicationEntityType,
  entityId: number,
  bucket: LocalEngBucket,
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getLocalEngKey(entityType, entityId), JSON.stringify(bucket));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchSupabasePublicationFeedback(
  entityType: PublicationEntityType,
  entityId: number,
  currentUserId?: string | number | null,
): Promise<{
  summary: PublicationSummary | null;
  comments: PublicationComment[] | null;
  fromSupabase: boolean;
}> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) {
    return { summary: null, comments: null, fromSupabase: false };
  }

  try {
    const [likesRes, commentsRes, viewsRes] = await Promise.all([
      sb
        .from('publication_likes')
        .select('user_id')
        .eq('entity_type', entityType)
        .eq('entity_id', entityId),
      sb
        .from('publication_comments')
        .select('id, entity_type, entity_id, user_id, author_name, author_avatar, content, created_at')
        .eq('entity_type', entityType)
        .eq('entity_id', entityId)
        .order('created_at', { ascending: false })
        .limit(60),
      sb
        .from('publication_views')
        .select('views_count')
        .eq('entity_type', entityType)
        .eq('entity_id', entityId)
        .maybeSingle(),
    ]);

    if (likesRes.error || commentsRes.error) {
      return { summary: null, comments: null, fromSupabase: false };
    }

    const likesRows = (likesRes.data ?? []) as Array<{ user_id: string }>;
    const likesCount = likesRows.length;
    const userLiked = currentUserId
      ? likesRows.some((l) => String(l.user_id) === String(currentUserId))
      : false;
    const viewsCount = Number(
      (viewsRes.data as { views_count?: number } | null)?.views_count ?? 0,
    );

    const comments: PublicationComment[] = (commentsRes.data ?? []).map((row) => ({
      id: Number(row.id),
      entityType: row.entity_type as PublicationEntityType,
      entityId: Number(row.entity_id),
      userId: String(row.user_id),
      authorName: String(row.author_name || 'Membro ORERA'),
      authorAvatar: String(row.author_avatar || ''),
      content: String(row.content),
      createdAt: String(row.created_at),
    }));

    return {
      fromSupabase: true,
      summary: {
        likesCount,
        userLiked,
        viewsCount,
        commentsCount: comments.length,
        averageStars: userLiked || likesCount > 0 ? 5 : 0,
        ratingsCount: likesCount,
        totalStars: likesCount,
        userRating: userLiked ? 5 : null,
      },
      comments,
    };
  } catch {
    return { summary: null, comments: null, fromSupabase: false };
  }
}

export async function toggleSupabaseStarLike(
  entityType: PublicationEntityType,
  entityId: number,
  userId: string,
): Promise<{ ok: boolean; liked: boolean; permanent?: boolean } | null> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) return null;

  try {
    const { data: existing, error: selErr } = await sb
      .from('publication_likes')
      .select('id')
      .eq('entity_type', entityType)
      .eq('entity_id', entityId)
      .eq('user_id', userId)
      .maybeSingle();

    if (selErr) return null;

    // Stars are permanent once given and cannot be removed
    if (existing) {
      return { ok: true, liked: true, permanent: true };
    }

    const { error: insErr } = await sb.from('publication_likes').insert({
      entity_type: entityType,
      entity_id: entityId,
      user_id: userId,
    });
    if (insErr) return null;
    return { ok: true, liked: true, permanent: true };
  } catch {
    return null;
  }
}

export async function postSupabaseComment(
  entityType: PublicationEntityType,
  entityId: number,
  author: { userId: string; displayName: string; avatarUrl: string },
  content: string,
): Promise<PublicationComment | null> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) return null;

  try {
    const { data, error } = await sb
      .from('publication_comments')
      .insert({
        entity_type: entityType,
        entity_id: entityId,
        user_id: author.userId,
        author_name: author.displayName,
        author_avatar: author.avatarUrl || '',
        content: content.trim(),
      })
      .select('id, entity_type, entity_id, user_id, author_name, author_avatar, content, created_at')
      .single();

    if (error || !data) return null;
    return {
      id: Number(data.id),
      entityType: data.entity_type as PublicationEntityType,
      entityId: Number(data.entity_id),
      userId: String(data.user_id),
      authorName: String(data.author_name),
      authorAvatar: String(data.author_avatar || ''),
      content: String(data.content),
      createdAt: String(data.created_at),
    };
  } catch {
    return null;
  }
}

export async function deleteSupabaseComment(commentId: number): Promise<boolean> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) return false;
  try {
    const { error } = await sb.from('publication_comments').delete().eq('id', commentId);
    return !error;
  } catch {
    return false;
  }
}

export async function incrementSupabaseView(
  entityType: PublicationEntityType,
  entityId: number,
): Promise<number | null> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) return null;
  try {
    const { data, error } = await sb.rpc('increment_publication_view', {
      p_entity_type: entityType,
      p_entity_id: entityId,
    });
    if (error || typeof data !== 'number') return null;
    return data;
  } catch {
    return null;
  }
}

export async function fetchAllSupabaseEngagementMaps(currentUserId?: string | null): Promise<{
  byKey: Record<string, PublicationSummary>;
  hasData: boolean;
}> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) return { byKey: {}, hasData: false };

  try {
    const [likesRes, commentsRes, viewsRes] = await Promise.all([
      sb.from('publication_likes').select('entity_type, entity_id, user_id'),
      sb.from('publication_comments').select('entity_type, entity_id'),
      sb.from('publication_views').select('entity_type, entity_id, views_count'),
    ]);

    if (likesRes.error || commentsRes.error || viewsRes.error) {
      return { byKey: {}, hasData: false };
    }

    const byKey: Record<string, PublicationSummary> = {};
    const ensure = (type: string, id: number): PublicationSummary => {
      const key = `${type}:${id}`;
      if (!byKey[key]) {
        byKey[key] = {
          likesCount: 0,
          userLiked: false,
          viewsCount: 0,
          commentsCount: 0,
          averageStars: 0,
          ratingsCount: 0,
          totalStars: 0,
          userRating: null,
        };
      }
      return byKey[key];
    };

    for (const row of likesRes.data ?? []) {
      const s = ensure(String(row.entity_type), Number(row.entity_id));
      s.likesCount += 1;
      s.ratingsCount += 1;
      s.totalStars += 5;
      s.averageStars = 5;
      if (currentUserId && String(row.user_id) === String(currentUserId)) {
        s.userLiked = true;
        s.userRating = 5;
      }
    }

    for (const row of commentsRes.data ?? []) {
      const s = ensure(String(row.entity_type), Number(row.entity_id));
      s.commentsCount += 1;
    }

    for (const row of viewsRes.data ?? []) {
      const s = ensure(String(row.entity_type), Number(row.entity_id));
      s.viewsCount = Number(row.views_count ?? 0);
    }

    return { byKey, hasData: true };
  } catch {
    return { byKey: {}, hasData: false };
  }
}

export function subscribePublicationRealtime(
  entityType: PublicationEntityType,
  entityId: number,
  onUpdate: () => void,
): () => void {
  let active = true;
  let cleanup: (() => void) | null = null;

  void ensureSupabaseClient().then((sb) => {
    if (!active || !sb) return;
    const channel = sb
      .channel(`orera-pub-${entityType}-${entityId}-${Math.random().toString(36).slice(2, 7)}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'publication_likes',
          filter: `entity_id=eq.${entityId}`,
        },
        () => onUpdate(),
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'publication_comments',
          filter: `entity_id=eq.${entityId}`,
        },
        () => onUpdate(),
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'publication_views',
          filter: `entity_id=eq.${entityId}`,
        },
        () => onUpdate(),
      )
      .subscribe();

    cleanup = () => {
      void sb.removeChannel(channel);
    };
  });

  return () => {
    active = false;
    if (cleanup) cleanup();
  };
}

export function subscribeGlobalEngagementRealtime(onUpdate: () => void): () => void {
  let active = true;
  let cleanup: (() => void) | null = null;

  void ensureSupabaseClient().then((sb) => {
    if (!active || !sb) return;
    const channel = sb
      .channel('orera-global-engagement')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'publication_likes' },
        () => onUpdate(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'publication_comments' },
        () => onUpdate(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'publication_views' },
        () => onUpdate(),
      )
      .subscribe();

    cleanup = () => {
      void sb.removeChannel(channel);
    };
  });

  return () => {
    active = false;
    if (cleanup) cleanup();
  };
}

// Local-mirror helpers for static environments before SQL tables exist
export function getLocalFallbackEngagement(
  entityType: PublicationEntityType,
  entityId: number,
  currentUserId?: string | number | null,
): { summary: PublicationSummary; comments: PublicationComment[] } {
  const bucket = readLocalEng(entityType, entityId);
  const uid = currentUserId ? String(currentUserId) : '';
  const userLiked = uid ? bucket.likesUserIds.includes(uid) : false;
  return {
    summary: {
      likesCount: bucket.likesUserIds.length,
      userLiked,
      viewsCount: bucket.viewsCount,
      commentsCount: bucket.comments.length,
      averageStars: bucket.likesUserIds.length > 0 ? 5 : 0,
      ratingsCount: bucket.likesUserIds.length,
      totalStars: bucket.likesUserIds.length,
      userRating: userLiked ? 5 : null,
    },
    comments: bucket.comments,
  };
}

export function subscribeExpressRealtime(
  onUpdate: (event: { topic?: string; entityType?: string; entityId?: number }) => void,
): () => void {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    return () => {};
  }
  let closed = false;
  let source: EventSource | null = null;
  let reconnectTimer: number | null = null;

  const connect = () => {
    if (closed) return;
    try {
      source = new EventSource('./api/realtime/stream');
      source.addEventListener('orera-update', (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data) as {
            topic?: string;
            entityType?: string;
            entityId?: number;
          };
          onUpdate(parsed);
        } catch {
          onUpdate({});
        }
      });
      source.onerror = () => {
        source?.close();
        source = null;
        if (!closed && reconnectTimer === null) {
          reconnectTimer = window.setTimeout(() => {
            reconnectTimer = null;
            connect();
          }, 5000);
        }
      };
    } catch {
      // Static environment without SSE endpoint
    }
  };

  connect();

  return () => {
    closed = true;
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    source?.close();
  };
}

export function toggleLocalFallbackStarLike(
  entityType: PublicationEntityType,
  entityId: number,
  userId: string,
): { liked: boolean; summary: PublicationSummary } {
  const bucket = readLocalEng(entityType, entityId);
  if (!bucket.likesUserIds.includes(userId)) {
    bucket.likesUserIds = [...bucket.likesUserIds, userId];
    writeLocalEng(entityType, entityId, bucket);
  }
  return {
    liked: true,
    summary: {
      likesCount: bucket.likesUserIds.length,
      userLiked: true,
      viewsCount: bucket.viewsCount,
      commentsCount: bucket.comments.length,
      averageStars: bucket.likesUserIds.length > 0 ? 5 : 0,
      ratingsCount: bucket.likesUserIds.length,
      totalStars: bucket.likesUserIds.length * 5,
      userRating: 5,
    },
  };
}

export function addLocalFallbackComment(
  entityType: PublicationEntityType,
  entityId: number,
  author: { userId: string; displayName: string; avatarUrl: string },
  content: string,
): { comment: PublicationComment; summary: PublicationSummary } {
  const bucket = readLocalEng(entityType, entityId);
  const comment: PublicationComment = {
    id: Date.now(),
    entityType,
    entityId,
    userId: author.userId,
    authorName: author.displayName,
    authorAvatar: author.avatarUrl,
    content: content.trim(),
    createdAt: new Date().toISOString(),
  };
  bucket.comments = [comment, ...bucket.comments];
  writeLocalEng(entityType, entityId, bucket);
  const userLiked = bucket.likesUserIds.includes(author.userId);
  return {
    comment,
    summary: {
      likesCount: bucket.likesUserIds.length,
      userLiked,
      viewsCount: bucket.viewsCount,
      commentsCount: bucket.comments.length,
      averageStars: bucket.likesUserIds.length > 0 ? 5 : 0,
      ratingsCount: bucket.likesUserIds.length,
      totalStars: bucket.likesUserIds.length,
      userRating: userLiked ? 5 : null,
    },
  };
}

export function deleteLocalFallbackComment(
  entityType: PublicationEntityType,
  entityId: number,
  commentId: number,
): void {
  const bucket = readLocalEng(entityType, entityId);
  bucket.comments = bucket.comments.filter((c) => c.id !== commentId);
  writeLocalEng(entityType, entityId, bucket);
}

export function incrementLocalFallbackView(
  entityType: PublicationEntityType,
  entityId: number,
): number {
  const bucket = readLocalEng(entityType, entityId);
  bucket.viewsCount += 1;
  writeLocalEng(entityType, entityId, bucket);
  return bucket.viewsCount;
}

// =========================================================================
// Member Cards & Memberships (Static / Supabase Fallback Support)
// =========================================================================

function generateFallbackCardNumber(userId: string): string {
  const year = new Date().getFullYear();
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) % 900;
  }
  const seq = String(100 + hash).padStart(3, '0');
  return `ORERA-${year}${seq}`;
}

export async function fetchSupabaseMemberBundle(userId: string): Promise<{
  membership: MembershipInfo | null;
  card: MemberCardInfo | null;
}> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  let membership: MembershipInfo | null = null;
  let card: MemberCardInfo | null = null;

  if (sb) {
    try {
      const [memRes, cardRes] = await Promise.all([
        sb
          .from('memberships')
          .select('id, member_type, status, motivation, skills, joined_at')
          .eq('user_id', userId)
          .maybeSingle(),
        sb
          .from('member_cards')
          .select('id, card_number, verification_token, status, issued_at, expires_at')
          .eq('user_id', userId)
          .maybeSingle(),
      ]);

      if (!memRes.error && memRes.data) {
        membership = {
          id: Number(memRes.data.id),
          memberType: String(memRes.data.member_type || 'membro'),
          status: String(memRes.data.status || 'pendente'),
          motivation: memRes.data.motivation ? String(memRes.data.motivation) : null,
          skills: memRes.data.skills ? String(memRes.data.skills) : null,
          joinedAt: memRes.data.joined_at ? String(memRes.data.joined_at) : null,
        };
      }

      if (!cardRes.error && cardRes.data) {
        card = {
          id: Number(cardRes.data.id),
          cardNumber: String(cardRes.data.card_number),
          verificationToken: String(cardRes.data.verification_token),
          status: String(cardRes.data.status || 'ativo'),
          issuedAt: String(cardRes.data.issued_at),
          expiresAt: String(cardRes.data.expires_at),
        };
      }
    } catch {
      // Fallback to local cache below if tables aren't provisioned yet
    }
  }

  if (!membership && typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(`${LOCAL_MEMBERSHIP_PREFIX}${userId}`);
      if (raw) membership = JSON.parse(raw) as MembershipInfo;
    } catch {
      // ignore
    }
  }

  if (!card && typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(`${LOCAL_CARD_PREFIX}${userId}`);
      if (raw) card = JSON.parse(raw) as MemberCardInfo;
    } catch {
      // ignore
    }
  }

  return { membership, card };
}

export async function applySupabaseMembership(
  userId: string,
  memberType: 'membro' | 'voluntario',
  motivation: string,
  skills: string,
): Promise<MembershipInfo> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());

  if (sb) {
    try {
      const { data, error } = await sb
        .from('memberships')
        .upsert(
          {
            user_id: userId,
            member_type: memberType,
            motivation: motivation.trim(),
            skills: skills.trim(),
            status: 'pendente',
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' },
        )
        .select('id, member_type, status, motivation, skills, joined_at')
        .single();

      if (!error && data) {
        const info: MembershipInfo = {
          id: Number(data.id),
          memberType: String(data.member_type),
          status: String(data.status),
          motivation: data.motivation ? String(data.motivation) : null,
          skills: data.skills ? String(data.skills) : null,
          joinedAt: data.joined_at ? String(data.joined_at) : null,
        };
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(`${LOCAL_MEMBERSHIP_PREFIX}${userId}`, JSON.stringify(info));
        }
        return info;
      }
    } catch {
      // Fall back to local cache
    }
  }

  const localMembership: MembershipInfo = {
    id: Date.now(),
    memberType,
    status: 'pendente',
    motivation: motivation.trim(),
    skills: skills.trim() || null,
    joinedAt: null,
  };
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(`${LOCAL_MEMBERSHIP_PREFIX}${userId}`, JSON.stringify(localMembership));
  }
  return localMembership;
}

export async function verifySupabaseCardByToken(token: string): Promise<{
  valid: boolean;
  cardNumber?: string;
  memberName?: string;
  memberRole?: string;
  memberType?: string;
  status?: string;
  issuedAt?: string;
  expiresAt?: string;
  error?: string;
} | null> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) return null;

  try {
    const { data, error } = await sb.rpc('verify_member_card_by_token', {
      p_token: token,
    });
    if (error || !data) return null;
    return data as {
      valid: boolean;
      cardNumber?: string;
      memberName?: string;
      memberRole?: string;
      memberType?: string;
      status?: string;
      issuedAt?: string;
      expiresAt?: string;
      error?: string;
    };
  } catch {
    return null;
  }
}

export function createStaticAdminDemoCard(userId: string): MemberCardInfo {
  const now = new Date();
  const exp = new Date();
  exp.setFullYear(exp.getFullYear() + 2);
  return {
    id: 1,
    cardNumber: generateFallbackCardNumber(userId),
    verificationToken: `orera-static-${userId.slice(0, 12)}`,
    status: 'ativo',
    issuedAt: now.toISOString(),
    expiresAt: exp.toISOString(),
  };
}

