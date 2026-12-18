import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Session as SupabaseSession, User as SupabaseUser } from '@supabase/supabase-js';
import { CheckCircle2, RefreshCw, Search, Sparkles, User, X } from 'lucide-react';
import {
  authFetch,
  getCurrentAuthUser,
  hasActiveAuthSession,
  isEmbeddedPreview,
  signInWithGoogleDirectRedirect,
  subscribeAuthChanges,
} from './lib/authClient';
import {
  createStaticAdminDemoCard,
  fetchAllSupabaseEngagementMaps,
  fetchSupabaseActiveMembersCount,
  fetchSupabaseMemberBundle,
  isOwnerAdminEmail,
  saveSupabaseProfileDetails,
  sendSupabaseWelcomeEmail,
  subscribeActiveMembersRealtime,
  subscribeExpressRealtime,
  subscribeGlobalEngagementRealtime,
  syncSupabaseProfile,
} from './lib/supabaseData';
import { subscribePublicationsAndBannersRealtime } from './lib/supabaseMedia';
import { AdminWelcomeScreen } from './components/AdminWelcomeScreen';
import { AdminWorkspace } from './components/AdminWorkspace';
import { AuthModal } from './components/AuthModal';
import { CardVerifyView } from './components/CardVerifyView';
import { DistributionGate } from './components/DistributionGate';
import { Footer } from './components/Footer';
import { Header, type PublicPage, type WorkspaceArea } from './components/Header';
import { MemberWorkspace, type MemberTab } from './components/MemberWorkspace';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  ProfileOnboardingModal,
  type OnboardingProfilePayload,
} from './components/ProfileOnboardingModal';
import { PublicPortal } from './components/PublicPortal';
import { SOSModal } from './components/SOSModal';
import { SplashScreen } from './components/SplashScreen';
import { FALLBACK_PUBLIC_DATA } from './data/fallbackPublicData';
import type {
  AppRole,
  NotificationItem,
  PublicationEntityType,
  PublicationSummary,
  PublicBootstrapData,
  SessionData,
} from './types/orera';

const BADGE_STORAGE_KEY = 'orera_unread_badge_count';

function detectMobileAppRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const standaloneDisplay = window.matchMedia?.('(display-mode: standalone)')?.matches;
  const iosStandalone = (window.navigator as { standalone?: boolean }).standalone === true;
  const capacitorNative = Boolean(
    (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.(),
  );
  return Boolean(standaloneDisplay || iosStandalone || capacitorNative);
}

function syncAppIconBadge(count: number): void {
  const safeCount = Math.max(0, Math.floor(count));
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(BADGE_STORAGE_KEY, String(safeCount));
    }
  } catch {
    // Ignore storage error
  }

  const nav = typeof navigator !== 'undefined'
    ? (navigator as Navigator & {
        setAppBadge?: (contents?: number) => Promise<void>;
        clearAppBadge?: () => Promise<void>;
      })
    : null;

  if (nav) {
    if (safeCount > 0 && typeof nav.setAppBadge === 'function') {
      void nav.setAppBadge(safeCount).catch(() => {});
    } else if (safeCount === 0 && typeof nav.clearAppBadge === 'function') {
      void nav.clearAppBadge().catch(() => {});
    }
  }

  if (typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) {
    navigator.serviceWorker.controller.postMessage({
      type: safeCount > 0 ? 'SET_BADGE' : 'CLEAR_BADGE',
      count: safeCount,
    });
  }
}

function mergeEngagement(
  base: PublicationSummary | undefined,
  sb: PublicationSummary | undefined,
): PublicationSummary | undefined {
  if (!base && !sb) return undefined;
  if (!base) return sb;
  if (!sb) return base;
  const baseHasStars = (base.ratingsCount ?? 0) > 0 || Boolean(base.userRating);
  const ratingsCount = baseHasStars
    ? base.ratingsCount
    : Math.max(base.ratingsCount ?? 0, sb.ratingsCount ?? 0);
  const totalStars = baseHasStars
    ? base.totalStars
    : Math.max(base.totalStars ?? 0, sb.totalStars ?? 0);
  const averageStars =
    ratingsCount > 0
      ? Number((totalStars / ratingsCount).toFixed(1))
      : base.averageStars || sb.averageStars || 0;
  const userStarred = Boolean(base.userLiked || base.userRating || sb.userLiked);
  return {
    averageStars,
    ratingsCount,
    totalStars,
    likesCount: Math.max(base.likesCount ?? 0, sb.likesCount ?? 0, ratingsCount),
    userLiked: userStarred,
    viewsCount: Math.max(base.viewsCount ?? 0, sb.viewsCount ?? 0),
    commentsCount: Math.max(base.commentsCount ?? 0, sb.commentsCount ?? 0),
    userRating: base.userRating ?? (userStarred ? 5 : null),
  };
}

export default function App() {
  const [isMobileAppRuntime, setIsMobileAppRuntime] = useState<boolean>(() =>
    detectMobileAppRuntime(),
  );
  const [showSplash, setShowSplash] = useState<boolean>(() => detectMobileAppRuntime());
  const [swUpdateWaiting, setSwUpdateWaiting] = useState<ServiceWorker | null>(null);

  const [publicData, setPublicData] = useState<PublicBootstrapData>(FALLBACK_PUBLIC_DATA);
  const [loadingPublic, setLoadingPublic] = useState(true);
  const [publicError, setPublicError] = useState<string | null>(null);
  const [activeMembersCount, setActiveMembersCount] = useState<number>(0);

  const [session, setSession] = useState<SessionData | null>(null);
  const [authUser, setAuthUser] = useState<SupabaseUser | null>(null);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [adminWelcomeDismissed, setAdminWelcomeDismissed] = useState(false);
  const [welcomeBanner, setWelcomeBanner] = useState<{
    title: string;
    subtitle: string;
    avatarUrl?: string | null;
  } | null>(null);
  const welcomedUserRef = useRef<string | null>(null);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(() => {
    try {
      const saved =
        typeof window !== 'undefined' ? window.localStorage.getItem(BADGE_STORAGE_KEY) : null;
      return saved ? Math.max(0, Number(saved) || 0) : 0;
    } catch {
      return 0;
    }
  });
  const seenNotifIdsRef = useRef<Set<number>>(new Set());

  const [activeArea, setActiveArea] = useState<WorkspaceArea>('public');
  const [memberInitialTab, setMemberInitialTab] = useState<MemberTab>('overview');
  const [initialChatGroupId, setInitialChatGroupId] = useState<number | null>(null);
  const [activePublicPage, setActivePublicPage] = useState<PublicPage>('home');
  const [deepLinkTarget, setDeepLinkTarget] = useState<{
    entityType: PublicationEntityType | 'activity' | 'announcement';
    entityId: number;
  } | null>(null);

  const [sosOpen, setSosOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [verifyToken, setVerifyToken] = useState<string | null>(null);

  // Listen for runtime mode switches (e.g., immediate transition right after appinstalled) & SW updates
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia?.('(display-mode: standalone)');
    const updateRuntime = () => setIsMobileAppRuntime(detectMobileAppRuntime());
    mq?.addEventListener?.('change', updateRuntime);
    window.addEventListener('appinstalled', updateRuntime);

    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.getRegistration().then((reg) => {
        if (!reg) return;
        if (reg.waiting) setSwUpdateWaiting(reg.waiting);
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              setSwUpdateWaiting(worker);
            }
          });
        });
      });
    }

    return () => {
      mq?.removeEventListener?.('change', updateRuntime);
      window.removeEventListener('appinstalled', updateRuntime);
    };
  }, []);

  // Keep launcher icon red badge synchronized with persisted unread count
  useEffect(() => {
    if (isMobileAppRuntime) {
      syncAppIconBadge(unreadCount);
    }
  }, [isMobileAppRuntime, unreadCount]);

  const showWelcomeToast = useCallback(
    (title: string, subtitle: string, avatarUrl?: string | null) => {
      setWelcomeBanner({ title, subtitle, avatarUrl });
      window.setTimeout(() => {
        setWelcomeBanner((curr) => (curr?.title === title ? null : curr));
      }, 6500);
    },
    [],
  );

  const refreshActiveMembersCount = useCallback(async (backendCount?: number) => {
    const sbCount = await fetchSupabaseActiveMembersCount();
    let apiCount = backendCount;

    if (typeof apiCount !== 'number') {
      try {
        const res = await fetch('./api/public/stats');
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          const json = (await res.json()) as { activeMembersCount?: number };
          if (typeof json.activeMembersCount === 'number') {
            apiCount = json.activeMembersCount;
          }
        }
      } catch {
        // Static deploy without /api
      }
    }

    if (typeof apiCount === 'number' || typeof sbCount === 'number') {
      setActiveMembersCount(Math.max(apiCount ?? 0, sbCount ?? 0));
    }
  }, []);

  const fetchPublicBootstrap = useCallback(
    async (uidOverride?: string | null) => {
      try {
        setPublicError(null);
        const signedIn = await hasActiveAuthSession();
        let nextData: PublicBootstrapData = FALLBACK_PUBLIC_DATA;

        try {
          const res = signedIn
            ? await authFetch('./api/public/bootstrap').catch(() =>
                fetch('./api/public/bootstrap'),
              )
            : await fetch('./api/public/bootstrap');
          const contentType = res.headers.get('content-type') || '';
          if (res.ok && contentType.includes('application/json')) {
            nextData = (await res.json()) as PublicBootstrapData;
          }
        } catch {
          nextData = FALLBACK_PUBLIC_DATA;
        }

        const currentUid = uidOverride ?? authUser?.id ?? null;
        const sbMaps = await fetchAllSupabaseEngagementMaps(currentUid);

        if (sbMaps.hasData) {
          nextData = {
            ...nextData,
            projects: nextData.projects.map((p) => ({
              ...p,
              engagement: mergeEngagement(p.engagement, sbMaps.byKey[`project:${p.id}`]),
            })),
            news: nextData.news.map((n) => ({
              ...n,
              engagement: mergeEngagement(n.engagement, sbMaps.byKey[`news:${n.id}`]),
            })),
            events: nextData.events.map((ev) => ({
              ...ev,
              engagement: mergeEngagement(ev.engagement, sbMaps.byKey[`event:${ev.id}`]),
            })),
          };
        }

        setPublicData(nextData);
        await refreshActiveMembersCount(nextData.activeMembersCount);
      } catch {
        setPublicData(FALLBACK_PUBLIC_DATA);
      } finally {
        setLoadingPublic(false);
      }
    },
    [authUser?.id, refreshActiveMembersCount],
  );

  const routeByTarget = useCallback(
    (targetType?: string | null, targetId?: number | null, fallbackType?: string | null) => {
      const id = Number(targetId || 0);
      if (targetType === 'chat_group' || fallbackType === 'comunidade') {
        if (id > 0) setInitialChatGroupId(id);
        setMemberInitialTab('community');
        setActiveArea('member');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (targetType === 'news' && id > 0) {
        setActiveArea('public');
        setDeepLinkTarget({ entityType: 'news', entityId: id });
        return;
      }
      if (targetType === 'project' && id > 0) {
        setActiveArea('public');
        setDeepLinkTarget({ entityType: 'project', entityId: id });
        return;
      }
      if ((targetType === 'event' && id > 0) || fallbackType === 'evento') {
        setActiveArea('public');
        if (id > 0) {
          setDeepLinkTarget({ entityType: 'event', entityId: id });
        } else {
          setActivePublicPage('events');
        }
        return;
      }
      if (targetType === 'activity') {
        setActiveArea('public');
        setDeepLinkTarget({ entityType: 'activity', entityId: id });
        return;
      }
      if (targetType === 'announcement') {
        setActiveArea('public');
        setDeepLinkTarget({ entityType: 'announcement', entityId: id });
        return;
      }
      if (targetType === 'profile') {
        setMemberInitialTab('profile');
        setActiveArea('member');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (fallbackType === 'urgente') {
        if (session && isOwnerAdminEmail(session.user.email)) {
          setActiveArea('admin');
        } else if (session) {
          setMemberInitialTab('support');
          setActiveArea('member');
        }
        return;
      }
      setActiveArea('public');
      setActivePublicPage('home');
    },
    [session],
  );

  const refreshNotifications = useCallback(async () => {
    const signedIn = await hasActiveAuthSession();
    if (!signedIn) {
      setNotifications([]);
      setUnreadCount(0);
      syncAppIconBadge(0);
      return;
    }
    try {
      const res = await authFetch('./api/notifications/me');
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        const data = (await res.json()) as {
          notifications: NotificationItem[];
          unreadCount: number;
        };
        const items = data.notifications ?? [];
        const nextUnread = data.unreadCount ?? 0;

        if (
          seenNotifIdsRef.current.size > 0 &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          for (const item of items) {
            if (!item.isRead && !seenNotifIdsRef.current.has(item.id)) {
              if (navigator.serviceWorker?.controller) {
                navigator.serviceWorker.controller.postMessage({
                  type: 'SHOW_NOTIFICATION',
                  title: item.title,
                  body: item.message,
                  targetType: item.targetType || '',
                  targetId: item.targetId || '',
                  notificationId: item.id,
                  badgeCount: nextUnread,
                });
              } else {
                try {
                  const n = new Notification(item.title, {
                    body: item.message,
                    icon: './pwa-192x192.png',
                    badge: './pwa-192x192.png',
                  });
                  n.onclick = () => {
                    window.focus();
                    routeByTarget(item.targetType, item.targetId, item.type);
                  };
                } catch {
                  // Ignore Notification construction errors
                }
              }
            }
          }
        }
        for (const item of items) {
          seenNotifIdsRef.current.add(item.id);
        }
        setNotifications(items);
        setUnreadCount(nextUnread);
        syncAppIconBadge(nextUnread);
      }
    } catch {
      // Static environment without /api/notifications/me
    }
  }, [routeByTarget]);

  const handleMarkNotificationRead = useCallback(
    async (id: number) => {
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
      );
      setUnreadCount((prev) => {
        const next = Math.max(0, prev - 1);
        syncAppIconBadge(next);
        return next;
      });
      await authFetch(`./api/notifications/${id}/read`, { method: 'PATCH' }).catch(() => {});
      await refreshNotifications();
    },
    [refreshNotifications],
  );

  const handleMarkAllNotificationsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    syncAppIconBadge(0);
    await authFetch('./api/notifications/read-all', { method: 'PATCH' }).catch(() => {});
    await refreshNotifications();
  }, [refreshNotifications]);

  const handleSelectNotification = useCallback(
    async (notif: NotificationItem) => {
      if (!notif.isRead && notif.id > 0) {
        await handleMarkNotificationRead(notif.id);
      }
      routeByTarget(notif.targetType, notif.targetId, notif.type);
    },
    [handleMarkNotificationRead, routeByTarget],
  );

  const refreshInFlightRef = useRef<Promise<void> | null>(null);

  const syncAuthenticatedSession = useCallback(
    async (explicitSupabaseSession?: SupabaseSession | null) => {
      if (refreshInFlightRef.current) {
        return refreshInFlightRef.current;
      }

      const task = (async () => {
        const sbUser = explicitSupabaseSession?.user ?? (await getCurrentAuthUser());
        if (!sbUser) {
          setAuthUser(null);
          setSession(null);
          setOnboardingOpen(false);
          setNotifications([]);
          setUnreadCount(0);
          syncAppIconBadge(0);
          welcomedUserRef.current = null;
          return;
        }

        setAuthUser(sbUser);

        try {
          const sbOutcome = await syncSupabaseProfile(sbUser);

          let backendSession: SessionData | null = null;
          for (let attempt = 0; attempt < 2 && !backendSession; attempt++) {
            try {
              const res = await authFetch('./api/me');
              const ct = res.headers.get('content-type') || '';
              if (res.ok && ct.includes('application/json')) {
                backendSession = (await res.json()) as SessionData;
              }
            } catch {
              if (attempt === 0) {
                await new Promise((r) => setTimeout(r, 250));
              }
            }
          }

          const resolvedProfileCompleted = Boolean(
            sbOutcome.profile.profile_completed || backendSession?.user.profileCompleted,
          );
          const resolvedDisplayName =
            (sbOutcome.profile.profile_completed
              ? sbOutcome.profile.display_name
              : backendSession?.user.displayName) || sbOutcome.profile.display_name;
          const resolvedAvatar =
            sbOutcome.profile.avatar_url || backendSession?.user.avatarUrl || '';
          const ownerAdmin = isOwnerAdminEmail(sbUser.email);
          const candidateRole = backendSession?.user.role || sbOutcome.profile.role || 'visitante';
          const resolvedRole = (ownerAdmin
            ? 'superadministrador'
            : candidateRole === 'superadministrador' || candidateRole === 'administrador'
              ? 'visitante'
              : candidateRole) as AppRole;

          const sbMemberBundle = !backendSession
            ? await fetchSupabaseMemberBundle(sbUser.id)
            : null;
          const resolvedCard =
            backendSession?.card ??
            sbMemberBundle?.card ??
            (ownerAdmin && !backendSession ? createStaticAdminDemoCard(sbUser.id) : null);

          const mergedSession: SessionData = backendSession
            ? {
                ...backendSession,
                user: {
                  ...backendSession.user,
                  uid: sbUser.id,
                  displayName: resolvedDisplayName,
                  avatarUrl: resolvedAvatar || backendSession.user.avatarUrl,
                  role: resolvedRole,
                  profileCompleted: resolvedProfileCompleted,
                  adminWelcomeSeen: backendSession.user.adminWelcomeSeen,
                  notificationPermissionStatus:
                    backendSession.user.notificationPermissionStatus ??
                    sbOutcome.profile.notification_permission_status,
                },
                needsDisplayNameSetup: !resolvedProfileCompleted,
                needsAdminWelcome:
                  resolvedRole === 'superadministrador' &&
                  Boolean(backendSession.needsAdminWelcome) &&
                  !backendSession.user.adminWelcomeSeen,
                isReturningUser: resolvedProfileCompleted,
              }
            : {
                user: {
                  id: 0,
                  uid: sbUser.id,
                  email: sbOutcome.profile.email || sbUser.email || '',
                  displayName: resolvedDisplayName,
                  avatarUrl: resolvedAvatar || null,
                  phone: sbOutcome.profile.phone || null,
                  province: null,
                  district: null,
                  bio: null,
                  role: resolvedRole,
                  photoConsent: false,
                  isMinor: false,
                  guardianConsent: false,
                  profileCompleted: resolvedProfileCompleted,
                  adminWelcomeSeen: false,
                  notificationPermissionStatus:
                    sbOutcome.profile.notification_permission_status,
                  notificationPrefs: {
                    emailAlerts: sbOutcome.profile.email_notifications ?? true,
                    eventAlerts: true,
                    activityAlerts: true,
                  },
                  createdAt: sbOutcome.profile.created_at || new Date().toISOString(),
                },
                membership: sbMemberBundle?.membership ?? null,
                card: resolvedCard,
                partner: null,
                unreadNotifications: 0,
                needsDisplayNameSetup: !resolvedProfileCompleted,
                needsAdminWelcome: false,
                isReturningUser: resolvedProfileCompleted,
              };

          setSession(mergedSession);
          setAuthOpen(false);

          if (!resolvedProfileCompleted) {
            setOnboardingOpen(true);
          } else {
            setOnboardingOpen(false);
            if (welcomedUserRef.current !== sbUser.id) {
              welcomedUserRef.current = sbUser.id;
              showWelcomeToast(
                ownerAdmin
                  ? `Superadministrador autenticado: ${resolvedDisplayName}`
                  : `Bem-vindo(a) de volta, ${resolvedDisplayName}!`,
                ownerAdmin
                  ? 'Acesso completo à administração e gestão institucional activado.'
                  : 'Sessão iniciada com sucesso.',
                resolvedAvatar,
              );
              if (ownerAdmin && !mergedSession.needsAdminWelcome) {
                setActiveArea('admin');
              }
            }
          }

          await Promise.all([
            refreshNotifications(),
            fetchPublicBootstrap(sbUser.id),
            refreshActiveMembersCount(),
          ]);
        } catch (err) {
          console.error('Session refresh failed:', err);
        }
      })().finally(() => {
        refreshInFlightRef.current = null;
      });

      refreshInFlightRef.current = task;
      return task;
    },
    [fetchPublicBootstrap, refreshActiveMembersCount, refreshNotifications, showWelcomeToast],
  );

  const refreshSession = useCallback(async () => {
    await syncAuthenticatedSession();
  }, [syncAuthenticatedSession]);

  const handleCompleteOnboarding = async (payload: OnboardingProfilePayload) => {
    if (!authUser) return;
    const saved = await saveSupabaseProfileDetails(authUser, {
      displayName: payload.displayName,
      phone: payload.phone,
      notificationPermissionStatus: payload.notificationPermissionStatus,
    });

    let expressWelcomed = false;
    try {
      await authFetch('./api/me/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: saved.display_name,
          phone: payload.phone,
          province: payload.province,
          district: payload.district,
          isMinor: payload.isMinor,
          guardianConsent: payload.guardianConsent,
          notificationPermissionStatus: payload.notificationPermissionStatus,
        }),
      });
      const emailRes = await authFetch('./api/auth/welcome-email', {
        method: 'POST',
      });
      expressWelcomed = emailRes.ok;
    } catch {
      // Static mode skips Express PATCH
    }

    if (!expressWelcomed) {
      await sendSupabaseWelcomeEmail(authUser, saved.display_name);
    }

    setSession((prev) =>
      prev
        ? {
            ...prev,
            user: {
              ...prev.user,
              displayName: saved.display_name,
              avatarUrl: saved.avatar_url || prev.user.avatarUrl,
              phone: payload.phone,
              province: payload.province,
              district: payload.district,
              isMinor: payload.isMinor,
              guardianConsent: payload.guardianConsent,
              profileCompleted: true,
              notificationPermissionStatus: payload.notificationPermissionStatus,
            },
            needsDisplayNameSetup: false,
            isReturningUser: false,
          }
        : prev,
    );

    welcomedUserRef.current = authUser.id;
    window.setTimeout(() => {
      setOnboardingOpen(false);
    }, 1800);

    showWelcomeToast(
      `Bem-vinda(o) à ORERA, ${saved.display_name}!`,
      'A sua conta foi criada na aplicação oficial e o e-mail de boas-vindas foi enviado.',
      saved.avatar_url,
    );
    await refreshActiveMembersCount();
    await refreshNotifications();
  };

  const handleStartSuperAdminMonitoring = async () => {
    try {
      await authFetch('./api/admin/welcome-complete', { method: 'POST' });
    } catch {
      // Continue cleanly even if offline
    }
    setAdminWelcomeDismissed(true);
    setSession((prev) =>
      prev
        ? {
            ...prev,
            needsAdminWelcome: false,
            user: { ...prev.user, adminWelcomeSeen: true },
          }
        : prev,
    );
    setActiveArea('admin');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!isMobileAppRuntime) return;
    void fetchPublicBootstrap();
  }, [fetchPublicBootstrap, isMobileAppRuntime]);

  useEffect(() => {
    const checkHashAndQuery = () => {
      const url = new URL(window.location.href);

      const notifType = url.searchParams.get('notifType');
      const notifId = url.searchParams.get('notifId');
      const readNotif = url.searchParams.get('readNotif');
      if (readNotif && Number.isFinite(Number(readNotif))) {
        void handleMarkNotificationRead(Number(readNotif));
      }
      if (notifType) {
        routeByTarget(notifType, notifId ? Number(notifId) : null);
        url.searchParams.delete('notifType');
        url.searchParams.delete('notifId');
        url.searchParams.delete('readNotif');
        window.history.replaceState(null, '', url.toString());
        return;
      }

      const pubParam = url.searchParams.get('pub');
      if (pubParam) {
        const pubMatch = pubParam.match(/^(project|news|event)-(\d+)$/);
        if (pubMatch) {
          const entityType = pubMatch[1] as PublicationEntityType;
          const entityId = Number(pubMatch[2]);
          if (Number.isFinite(entityId)) {
            setActiveArea('public');
            setDeepLinkTarget({ entityType, entityId });
            return;
          }
        }
      }

      const hash = window.location.hash;
      if (hash.startsWith('#verificar/')) {
        setVerifyToken(hash.replace('#verificar/', '').trim());
        return;
      }
      const contentMatch = hash.match(/^#conteudo\/(project|news|event)\/(\d+)$/);
      if (contentMatch) {
        const entityType = contentMatch[1] as PublicationEntityType;
        const entityId = Number(contentMatch[2]);
        if (Number.isFinite(entityId)) {
          setActiveArea('public');
          setDeepLinkTarget({ entityType, entityId });
        }
      }
    };
    checkHashAndQuery();
    window.addEventListener('hashchange', checkHashAndQuery);
    return () => window.removeEventListener('hashchange', checkHashAndQuery);
  }, [handleMarkNotificationRead, routeByTarget]);

  // Listen for Service Worker notification click deep-links while app is already open
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onSwMessage = (ev: MessageEvent) => {
      const data = ev.data as {
        type?: string;
        targetType?: string;
        targetId?: string | number;
        notificationId?: string | number;
      };
      if (data?.type === 'ORERA_NOTIFICATION_CLICK') {
        if (data.notificationId && Number.isFinite(Number(data.notificationId))) {
          void handleMarkNotificationRead(Number(data.notificationId));
        }
        routeByTarget(data.targetType, data.targetId ? Number(data.targetId) : null);
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
  }, [handleMarkNotificationRead, routeByTarget]);

  useEffect(() => {
    if (!isMobileAppRuntime) return;
    const unsub = subscribeAuthChanges(async (signedIn, authSess) => {
      if (signedIn) {
        await syncAuthenticatedSession(authSess);
      } else {
        setAuthUser(null);
        setSession(null);
        setOnboardingOpen(false);
        setNotifications([]);
        setUnreadCount(0);
        syncAppIconBadge(0);
        welcomedUserRef.current = null;
        setActiveArea('public');
      }
    });
    return () => unsub();
  }, [isMobileAppRuntime, syncAuthenticatedSession]);

  // Real-time subscriptions for Active Members, Live Feed, Engagement & Instant Notifications
  useEffect(() => {
    if (!isMobileAppRuntime) return;
    const uid = authUser?.id ?? null;
    const unsubMembers = subscribeActiveMembersRealtime(() => {
      void refreshActiveMembersCount();
    });
    const unsubEngagement = subscribeGlobalEngagementRealtime(() => {
      void fetchPublicBootstrap(uid);
    });
    const unsubMedia = subscribePublicationsAndBannersRealtime(() => {
      void fetchPublicBootstrap(uid);
    });
    const unsubSse = subscribeExpressRealtime((evt) => {
      if (evt.topic === 'feed' || evt.topic === 'engagement') {
        void fetchPublicBootstrap(uid);
      }
      if (evt.topic === 'notification') {
        void refreshNotifications();
      }
    });
    return () => {
      unsubMembers();
      unsubEngagement();
      unsubMedia();
      unsubSse();
    };
  }, [
    authUser?.id,
    fetchPublicBootstrap,
    isMobileAppRuntime,
    refreshActiveMembersCount,
    refreshNotifications,
  ]);

  // Android hardware / browser back button handling inside mobile app runtime
  useEffect(() => {
    if (!isMobileAppRuntime || typeof window === 'undefined') return;
    const isSubView =
      sosOpen ||
      authOpen ||
      searchOpen ||
      Boolean(verifyToken) ||
      activeArea !== 'public' ||
      activePublicPage !== 'home';

    if (isSubView && !window.history.state?.oreraNav) {
      window.history.pushState({ oreraNav: true }, '');
    }

    const onPopState = () => {
      if (sosOpen) {
        setSosOpen(false);
        return;
      }
      if (searchOpen) {
        setSearchOpen(false);
        return;
      }
      if (authOpen) {
        setAuthOpen(false);
        return;
      }
      if (verifyToken) {
        setVerifyToken(null);
        return;
      }
      if (activeArea !== 'public') {
        setActiveArea('public');
        return;
      }
      if (activePublicPage !== 'home') {
        setActivePublicPage('home');
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isMobileAppRuntime, sosOpen, authOpen, searchOpen, verifyToken, activeArea, activePublicPage]);

  // If opened inside the installed app with ?auth=google, launch direct redirect login automatically
  useEffect(() => {
    if (!isMobileAppRuntime) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('auth') !== 'google') return;
    url.searchParams.delete('auth');
    window.history.replaceState(null, '', url.toString());

    if (!isEmbeddedPreview()) {
      void hasActiveAuthSession().then((signedIn) => {
        if (!signedIn) {
          void signInWithGoogleDirectRedirect().catch(() => {
            setAuthOpen(true);
          });
        }
      });
    }
  }, [isMobileAppRuntime]);

  // Periodically check for new notifications while signed in
  useEffect(() => {
    if (!isMobileAppRuntime || !session) return;
    const timer = window.setInterval(() => {
      void refreshNotifications();
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [isMobileAppRuntime, session, refreshNotifications]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const items: Array<{ kind: string; title: string; page: PublicPage }> = [];
    for (const p of publicData.projects) {
      if (p.title.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)) {
        items.push({ kind: 'Projecto', title: p.title, page: 'projects' });
      }
    }
    for (const n of publicData.news) {
      if (n.title.toLowerCase().includes(q) || n.excerpt.toLowerCase().includes(q)) {
        items.push({ kind: 'Notícia', title: n.title, page: 'news' });
      }
    }
    for (const ev of publicData.events) {
      if (ev.title.toLowerCase().includes(q) || ev.description.toLowerCase().includes(q)) {
        items.push({ kind: 'Evento', title: ev.title, page: 'events' });
      }
    }
    for (const co of publicData.supportingCompanies ?? []) {
      if (co.name.toLowerCase().includes(q) || co.supportType.toLowerCase().includes(q)) {
        items.push({ kind: 'Empresa Apoiante', title: co.name, page: 'companies' });
      }
    }
    for (const ent of publicData.responsibleEntities ?? []) {
      if (ent.fullName.toLowerCase().includes(q) || ent.roleTitle.toLowerCase().includes(q)) {
        items.push({ kind: 'Entidade Responsável', title: ent.fullName, page: 'entities' });
      }
    }
    return items.slice(0, 8);
  }, [publicData, searchQuery]);

  // =========================================================================
  // OFFICIAL WEBSITE MODE (EXCLUSIVE DISTRIBUTION GATE — NO LOGIN / NO BYPASS)
  // =========================================================================
  if (!isMobileAppRuntime) {
    return (
      <>
        <DistributionGate />
        {verifyToken && (
          <CardVerifyView
            token={verifyToken}
            onClose={() => {
              setVerifyToken(null);
              if (window.location.hash.startsWith('#verificar/')) {
                history.replaceState(null, '', window.location.pathname);
              }
            }}
          />
        )}
      </>
    );
  }

  // =========================================================================
  // INSTALLED MOBILE APP MODE (FULL INTELLIGENT ORERA PLATFORM)
  // =========================================================================
  return (
    <div className="min-h-screen flex flex-col bg-white text-[#1C1917]">
      {showSplash && <SplashScreen onComplete={() => setShowSplash(false)} />}
      <Header
        activeArea={activeArea}
        activePublicPage={activePublicPage}
        session={session}
        activeMembersCount={activeMembersCount}
        notifications={notifications}
        unreadCount={unreadCount}
        onNavigatePublic={setActivePublicPage}
        onSelectArea={(area) => {
          setMemberInitialTab('overview');
          setActiveArea(area);
        }}
        onOpenMemberTab={(tab) => {
          setMemberInitialTab(tab);
          setActiveArea('member');
        }}
        onSelectNotification={handleSelectNotification}
        onOpenSOS={() => setSosOpen(true)}
        onOpenAuth={() => setAuthOpen(true)}
        onOpenSearch={() => setSearchOpen(true)}
        onMarkNotificationRead={handleMarkNotificationRead}
        onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
      />

      {/* App Update Prompt Banner */}
      {swUpdateWaiting && (
        <div className="fixed top-[92px] inset-x-0 z-50 mx-auto max-w-md px-4">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-purple-300 bg-[#2E1065] px-4 py-3 text-xs text-white shadow-xl">
            <span className="font-semibold">Nova actualização da ORERA disponível!</span>
            <button
              type="button"
              onClick={() => {
                swUpdateWaiting.postMessage({ type: 'SKIP_WAITING' });
                window.location.reload();
              }}
              className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 font-bold text-[#4C1D95]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Actualizar
            </button>
          </div>
        </div>
      )}

      {/* Smart Personalized Welcome Toast */}
      {welcomeBanner && (
        <div
          className="fixed bottom-5 right-5 z-50 max-w-sm rounded-2xl border border-purple-200 bg-white p-4 shadow-2xl ring-1 ring-[#5B21B6]/15"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 overflow-hidden rounded-full border border-purple-200 bg-purple-100 flex items-center justify-center shrink-0">
              {welcomeBanner.avatarUrl ? (
                <img
                  src={welcomeBanner.avatarUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <User className="h-5 w-5 text-[#5B21B6]" aria-hidden="true" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#4C1D95]">
                <Sparkles className="h-3.5 w-3.5 text-amber-500 shrink-0" aria-hidden="true" />
                <span className="truncate">{welcomeBanner.title}</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-stone-600">
                {welcomeBanner.subtitle}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setWelcomeBanner(null)}
              className="rounded-full p-1 text-stone-400 hover:bg-purple-50 hover:text-stone-700"
              aria-label="Fechar mensagem de boas-vindas"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 pl-[52px]">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sessão activa e vinculada à sua conta</span>
          </div>
        </div>
      )}

      <div className="flex-1">
        {publicError && activeArea === 'public' && (
          <div className="pt-24 px-4 max-w-3xl mx-auto">
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 flex items-center justify-between gap-4">
              <span>{publicError}</span>
              <button
                type="button"
                onClick={() => fetchPublicBootstrap()}
                className="rounded-full bg-red-700 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Tentar novamente
              </button>
            </div>
          </div>
        )}

        {activeArea === 'public' && (
          <>
            {loadingPublic && !publicData.settings ? (
              <div className="pt-24 mx-auto max-w-7xl px-4 py-12 space-y-6">
                <div className="h-64 rounded-2xl bg-purple-100/60 animate-pulse" />
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="h-40 rounded-xl bg-purple-100/60 animate-pulse" />
                  <div className="h-40 rounded-xl bg-purple-100/60 animate-pulse" />
                  <div className="h-40 rounded-xl bg-purple-100/60 animate-pulse" />
                </div>
              </div>
            ) : (
              <PublicPortal
                data={publicData}
                activePage={activePublicPage}
                session={session}
                deepLinkTarget={deepLinkTarget}
                onClearDeepLink={() => setDeepLinkTarget(null)}
                onNavigate={setActivePublicPage}
                onOpenSOS={() => setSosOpen(true)}
                onOpenAuth={() => setAuthOpen(true)}
                onOpenProfile={() => {
                  setMemberInitialTab('profile');
                  setActiveArea('member');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onRefreshPublic={() => fetchPublicBootstrap()}
              />
            )}
          </>
        )}

        {activeArea === 'member' && session && (
          <MemberWorkspace
            session={session}
            settings={publicData.settings}
            initialTab={memberInitialTab}
            initialChatGroupId={initialChatGroupId}
            onClearInitialChatGroup={() => setInitialChatGroupId(null)}
            onSelectArea={(area) => {
              setMemberInitialTab('overview');
              setActiveArea(area);
            }}
            onOpenNotificationTarget={handleSelectNotification}
            onOpenSOS={() => setSosOpen(true)}
            onOpenAuth={() => setAuthOpen(true)}
            onSessionRefresh={refreshSession}
            onVerifyCardToken={(token) => setVerifyToken(token)}
          />
        )}

        {activeArea === 'admin' && session && isOwnerAdminEmail(session.user.email) && (
          <AdminWorkspace
            session={session}
            publicData={publicData}
            onSelectArea={setActiveArea}
            onRefreshPublic={() => fetchPublicBootstrap(authUser?.id ?? null)}
            onSessionRefresh={refreshSession}
          />
        )}
      </div>

      {activeArea === 'public' && (
        <div className="hidden lg:block">
          <Footer
            settings={publicData.settings}
            onNavigatePublic={setActivePublicPage}
            onOpenSOS={() => setSosOpen(true)}
            onOpenAuth={() => setAuthOpen(true)}
          />
        </div>
      )}

      <MobileBottomNav
        activeArea={activeArea}
        activePublicPage={activePublicPage}
        memberTab={memberInitialTab}
        session={session}
        unreadCount={unreadCount}
        onNavigatePublic={setActivePublicPage}
        onSelectArea={(area) => {
          setMemberInitialTab('overview');
          setActiveArea(area);
        }}
        onOpenMemberTab={(tab) => {
          setMemberInitialTab(tab);
          setActiveArea('member');
        }}
        onOpenAuth={() => setAuthOpen(true)}
      />

      <SOSModal isOpen={sosOpen} onClose={() => setSosOpen(false)} />

      <AuthModal
        isOpen={authOpen}
        session={session}
        onClose={() => setAuthOpen(false)}
        onSessionRefresh={refreshSession}
      />

      <ProfileOnboardingModal
        isOpen={onboardingOpen && Boolean(session && authUser)}
        initialName={session?.user.displayName ?? ''}
        email={session?.user.email ?? authUser?.email ?? ''}
        avatarUrl={session?.user.avatarUrl ?? ''}
        onCompleteRegistration={handleCompleteOnboarding}
      />

      <AdminWelcomeScreen
        isOpen={
          !onboardingOpen &&
          !adminWelcomeDismissed &&
          Boolean(session?.needsAdminWelcome && session.user.role === 'superadministrador')
        }
        adminName={session?.user.displayName ?? 'Superadministrador'}
        adminEmail={session?.user.email ?? ''}
        onStartMonitoring={handleStartSuperAdminMonitoring}
      />

      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-[#1E103C]/60 p-4 pt-24"
          role="dialog"
          aria-modal="true"
          aria-label="Pesquisar na plataforma ORERA"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl border border-purple-100">
            <div className="flex items-center gap-2 border-b border-purple-100 pb-3">
              <Search className="h-4 w-4 text-[#5B21B6]" aria-hidden="true" />
              <input
                type="search"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Pesquisar projectos, notícias, eventos, empresas..."
                className="flex-1 text-sm text-stone-900 outline-none"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="rounded-full p-1 text-stone-500 hover:bg-purple-50"
                aria-label="Fechar pesquisa"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 max-h-72 overflow-y-auto divide-y divide-purple-50">
              {!searchQuery.trim() ? (
                <p className="py-4 text-xs text-stone-500">
                  Escreva uma palavra-chave para pesquisar na aplicação.
                </p>
              ) : searchResults.length === 0 ? (
                <p className="py-4 text-xs text-stone-500">
                  Sem resultados para &ldquo;{searchQuery}&rdquo;.
                </p>
              ) : (
                searchResults.map((res, idx) => (
                  <button
                    key={`${res.kind}-${idx}`}
                    type="button"
                    onClick={() => {
                      setActiveArea('public');
                      setActivePublicPage(res.page);
                      setSearchOpen(false);
                      setSearchQuery('');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="flex w-full items-center justify-between py-2.5 text-left hover:bg-purple-50/70 px-2 rounded-lg"
                  >
                    <span className="text-sm font-medium text-[#2E1065]">{res.title}</span>
                    <span className="text-[11px] font-bold text-[#5B21B6] ml-3 shrink-0">
                      {res.kind}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {verifyToken && (
        <CardVerifyView
          token={verifyToken}
          onClose={() => {
            setVerifyToken(null);
            if (window.location.hash.startsWith('#verificar/')) {
              history.replaceState(null, '', window.location.pathname);
            }
          }}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
