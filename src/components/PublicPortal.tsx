import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Eye,
  FileText,
  Gem,
  Globe,
  Heart,
  HeartHandshake,
  Mail,
  MapPin,
  MoreHorizontal,
  Phone,
  Scale,
  Search,
  ShieldAlert,
  Sparkles,
  Target,
  Trash2,
  User,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import { ImageLightbox, InteractivePhoto, type LightboxImageItem } from './ImageLightbox';
import { OreraLogo } from './OreraLogo';
import {
  PublicationActionBar,
  PublicationFeedbackPanel,
} from './PublicationFeedback';
import { SafeImage } from './SafeImage';
import { ShareMenu } from './ShareMenu';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { resolveAssetUrl } from '../lib/assets';
import {
  incrementLocalFallbackView,
  incrementSupabaseView,
  isOwnerAdminEmail,
} from '../lib/supabaseData';
import {
  buildExceptionDiagnostic,
  formatDiagnosticText,
} from '../lib/supabaseMedia';
import {
  deleteUniversalEntitySupabase,
  registerForEventSupabase,
  submitContactMessageSupabase,
} from '../lib/supabaseService';
import type { PublicPage } from './Header';
import type {
  EventItem,
  HeroSlideItem,
  NewsItem,
  ProjectItem,
  PublicationEntityType,
  PublicationSummary,
  PublicBootstrapData,
  ResponsibleEntity,
  SessionData,
} from '../types/orera';

interface PublicPortalProps {
  data: PublicBootstrapData;
  activePage: PublicPage;
  session: SessionData | null;
  deepLinkTarget?: {
    entityType: PublicationEntityType | 'activity' | 'announcement';
    entityId: number;
  } | null;
  onClearDeepLink?: () => void;
  onNavigate: (page: PublicPage) => void;
  onBack?: () => void;
  onOpenSOS: () => void;
  onOpenAuth: () => void;
  onOpenProfile: () => void;
  onRefreshPublic: () => Promise<void>;
}

const HERO_CAROUSEL_INTERVAL_MS = 10_000;

const DEFAULT_HERO_SLIDES: HeroSlideItem[] = [
  {
    id: -1,
    image: 'src/assets/images/hero_orera_community_1797338954566.jpg',
    alt: 'Raparigas e jovens mulheres reunidas em acção comunitária pela ORERA',
  },
  {
    id: -2,
    image: 'src/assets/images/project_education_girls_1797338954458.jpg',
    alt: 'Actividades educativas e mentoria comunitária para raparigas',
  },
  {
    id: -3,
    image: 'src/assets/images/project_protection_support_1797338956726.jpg',
    alt: 'Acolhimento seguro, escuta activa e apoio comunitário da ORERA',
  },
  {
    id: -4,
    image: 'src/assets/images/news_leadership_forum_1797338957356.jpg',
    alt: 'Mobilização comunitária, liderança e cidadania juvenil da ORERA',
  },
];

export const PublicPortal: React.FC<PublicPortalProps> = ({
  data,
  activePage,
  session,
  deepLinkTarget,
  onClearDeepLink,
  onNavigate,
  onBack,
  onOpenSOS,
  onOpenAuth,
  onOpenProfile,
  onRefreshPublic,
}) => {
  const settings = data.settings;

  const heroSlides = useMemo(
    () =>
      data.heroSlides !== undefined
        ? data.heroSlides
        : DEFAULT_HERO_SLIDES,
    [data.heroSlides],
  );

  const isSuperAdmin = Boolean(
    session &&
      session.user.role === 'superadministrador' &&
      isOwnerAdminEmail(session.user.email),
  );

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showAppGuide, setShowAppGuide] = useState(false);
  const [appInstalling, setAppInstalling] = useState(false);
  const [appInstallDone, setAppInstallDone] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<{
    entityType: 'news' | 'project' | 'event' | 'activity' | 'gallery';
    id: number;
    title: string;
  } | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [portalNotice, setPortalNotice] = useState<string | null>(null);

  // Hero background carousel (auto-rotates every 10 seconds)
  const [heroSlideIdx, setHeroSlideIdx] = useState(0);
  const safeSlideIdx = heroSlides.length > 0 ? heroSlideIdx % heroSlides.length : 0;

  useEffect(() => {
    if (heroSlideIdx >= heroSlides.length && heroSlides.length > 0) {
      setHeroSlideIdx(0);
    }
  }, [heroSlideIdx, heroSlides.length]);

  useEffect(() => {
    if (activePage !== 'home' || heroSlides.length <= 1) return;
    const timer = window.setInterval(() => {
      setHeroSlideIdx((prev) => (prev + 1) % heroSlides.length);
    }, HERO_CAROUSEL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [activePage, heroSlides.length]);

  // Lightbox & inline card interaction states
  const [lightboxImage, setLightboxImage] = useState<LightboxImageItem | null>(null);
  const [expandedCardCommentsKey, setExpandedCardCommentsKey] = useState<string | null>(null);
  const [summaryOverrides, setSummaryOverrides] = useState<Record<string, PublicationSummary>>({});
  const [feedVisibleCount, setFeedVisibleCount] = useState<number>(6);
  const viewedInSessionRef = useRef<Set<string>>(new Set());

  // Reset optimistic overrides whenever the authenticated user changes
  useEffect(() => {
    setSummaryOverrides({});
  }, [session?.user.id, session?.user.uid]);

  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleConfirmSuperadminDelete = async () => {
    if (!deleteTarget || !isSuperAdmin) return;
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      const res = await deleteUniversalEntitySupabase(
        deleteTarget.entityType,
        deleteTarget.id,
      );
      if (res.ok) {
        setDeleteTarget(null);
        setDeleteError(null);
        await onRefreshPublic();
        setPortalNotice('Publicação eliminada com sucesso no Supabase.');
        window.setTimeout(() => setPortalNotice(null), 4000);
      } else {
        const text = res.diagnostic
          ? formatDiagnosticText(res.diagnostic)
          : res.error || 'Não foi possível eliminar esta publicação.';
        setDeleteError(text);
        setPortalNotice(res.error || 'Não foi possível eliminar esta publicação.');
        window.setTimeout(() => setPortalNotice(null), 6000);
      }
    } catch (err) {
      const diag = buildExceptionDiagnostic(
        err,
        `Supabase DELETE ${deleteTarget.entityType}`,
        `Eliminar ${deleteTarget.entityType}`,
        'Erro de ligação ao eliminar a publicação no Supabase.',
      );
      setDeleteError(formatDiagnosticText(diag));
      setPortalNotice(diag.message);
      window.setTimeout(() => setPortalNotice(null), 6000);
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleFeedAppDownload = async () => {
    if (isInstallable) {
      setAppInstalling(true);
      try {
        const accepted = await install();
        if (accepted) {
          setAppInstallDone(true);
          return;
        }
      } finally {
        setAppInstalling(false);
      }
    }

    setShowAppGuide(true);
  };

  // Project filters
  const [projectCat, setProjectCat] = useState('Todos');
  const [projectStatus, setProjectStatus] = useState('Todos');
  const [selectedProject, setSelectedProject] = useState<ProjectItem | null>(null);

  // News filters & reader
  const [newsSearch, setNewsSearch] = useState('');
  const [newsCategory, setNewsCategory] = useState('Todas');
  const [selectedArticle, setSelectedArticle] = useState<NewsItem | null>(null);
  const [selectedEntity, setSelectedEntity] = useState<ResponsibleEntity | null>(null);

  // Event registration & discussion modal
  const [registeringEvent, setRegisteringEvent] = useState<EventItem | null>(null);
  const [selectedEventFeedback, setSelectedEventFeedback] = useState<EventItem | null>(null);
  const [regName, setRegName] = useState(session?.user.displayName ?? '');
  const [regEmail, setRegEmail] = useState(session?.user.email ?? '');
  const [regPhone, setRegPhone] = useState(session?.user.phone ?? '');
  const [regStatus, setRegStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [regLoading, setRegLoading] = useState(false);

  // Gallery filter
  const [galleryCategory, setGalleryCategory] = useState('Todas');

  // Unified Real-Time Feed & collapsible categories (keeps Home feed clean)
  type FeedCategory = 'all' | 'news' | 'project' | 'event' | 'activity' | 'companies' | 'entities';
  const [feedCategory, setFeedCategory] = useState<FeedCategory>('all');
  const [showMoreCategories, setShowMoreCategories] = useState(false);
  const [openCardOptionsKey, setOpenCardOptionsKey] = useState<string | null>(null);
  const [showQuickContact, setShowQuickContact] = useState(false);
  const [feedNow, setFeedNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setFeedNow(new Date()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const formatFeedDateTime = useCallback((iso?: string | null, fallback?: string | null): string => {
    if (iso) {
      const parsed = new Date(iso);
      if (!Number.isNaN(parsed.getTime())) {
        return `${parsed.toLocaleDateString('pt-PT', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        })} · ${parsed.toLocaleTimeString('pt-PT', {
          hour: '2-digit',
          minute: '2-digit',
        })}`;
      }
    }
    return fallback || 'Recente';
  }, []);

  const unifiedFeedItems = useMemo(() => {
    type UnifiedItem = {
      key: string;
      kind: 'news' | 'project' | 'event' | 'activity';
      label: string;
      id: number;
      title: string;
      excerpt: string;
      meta: string;
      imageUrl?: string | null;
      dateLabel: string;
      sortMs: number;
      news?: NewsItem;
      project?: ProjectItem;
      event?: EventItem;
    };

    const items: UnifiedItem[] = [];

    for (const n of data.news) {
      const ts = n.createdAt || n.publishedAt;
      const ms = ts ? new Date(ts).getTime() : 0;
      items.push({
        key: `news:${n.id}`,
        kind: 'news',
        label: 'Notícia',
        id: n.id,
        title: n.title,
        excerpt: n.excerpt,
        meta: `${n.category} · Por ${n.authorName}`,
        imageUrl: n.coverImage,
        dateLabel: formatFeedDateTime(n.createdAt, n.publishedAt),
        sortMs: Number.isNaN(ms) ? 0 : ms,
        news: n,
      });
    }

    for (const p of data.projects) {
      const ts = p.createdAt || p.startDate;
      const ms = ts ? new Date(ts).getTime() : 0;
      items.push({
        key: `project:${p.id}`,
        kind: 'project',
        label: 'Projecto',
        id: p.id,
        title: p.title,
        excerpt: p.description,
        meta: `${p.category} · ${p.status} · ${p.location}`,
        imageUrl: p.imageUrl,
        dateLabel: formatFeedDateTime(p.createdAt, p.startDate),
        sortMs: Number.isNaN(ms) ? 0 : ms,
        project: p,
      });
    }

    for (const ev of data.events) {
      const ts = ev.createdAt || ev.eventDate;
      const ms = ts ? new Date(ts).getTime() : 0;
      items.push({
        key: `event:${ev.id}`,
        kind: 'event',
        label: 'Evento',
        id: ev.id,
        title: ev.title,
        excerpt: ev.description,
        meta: `${ev.category} · ${ev.location} (${ev.eventDate} ${ev.eventTime})`,
        imageUrl: ev.imageUrl,
        dateLabel: formatFeedDateTime(ev.createdAt, `${ev.eventDate} · ${ev.eventTime}`),
        sortMs: Number.isNaN(ms) ? 0 : ms,
        event: ev,
      });
    }

    for (const act of data.activities) {
      const ts = act.createdAt || act.activityDate;
      const ms = ts ? new Date(ts).getTime() : 0;
      items.push({
        key: `activity:${act.id}`,
        kind: 'activity',
        label: 'Actividade',
        id: act.id,
        title: act.title,
        excerpt: act.description,
        meta: `${act.location} · ${act.participantsCount} participantes`,
        imageUrl: null,
        dateLabel: formatFeedDateTime(act.createdAt, act.activityDate),
        sortMs: Number.isNaN(ms) ? 0 : ms,
      });
    }

    items.sort((a, b) => {
      if (b.sortMs !== a.sortMs) return b.sortMs - a.sortMs;
      return b.id - a.id;
    });

    return items;
  }, [data.activities, data.events, data.news, data.projects, formatFeedDateTime]);

  const filteredFeedItems = useMemo(() => {
    if (feedCategory === 'all') return unifiedFeedItems;
    if (feedCategory === 'companies' || feedCategory === 'entities') return [];
    return unifiedFeedItems.filter((item) => item.kind === feedCategory);
  }, [feedCategory, unifiedFeedItems]);

  const visibleFeedItems = useMemo(
    () => filteredFeedItems.slice(0, feedVisibleCount),
    [filteredFeedItems, feedVisibleCount],
  );
  const hasMoreFeedItems = filteredFeedItems.length > feedVisibleCount;

  const getSummary = useCallback(
    (entityType: PublicationEntityType, entityId: number, base?: PublicationSummary): PublicationSummary => {
      const key = `${entityType}:${entityId}`;
      const override = summaryOverrides[key];
      if (!override) {
        return (
          base ?? {
            averageStars: 0,
            ratingsCount: 0,
            totalStars: 0,
            likesCount: 0,
            userLiked: false,
            viewsCount: 0,
            commentsCount: 0,
            userRating: null,
          }
        );
      }
      return {
        ...(base ?? {
          averageStars: 0,
          ratingsCount: 0,
          totalStars: 0,
          likesCount: 0,
          userLiked: false,
          viewsCount: 0,
          commentsCount: 0,
          userRating: null,
        }),
        ...override,
      };
    },
    [summaryOverrides],
  );

  const handleSummaryChange = useCallback(
    (entityType: PublicationEntityType, entityId: number, next: PublicationSummary) => {
      setSummaryOverrides((prev) => ({
        ...prev,
        [`${entityType}:${entityId}`]: next,
      }));
    },
    [],
  );

  const recordPublicationView = useCallback(
    async (entityType: PublicationEntityType, entityId: number, currentBase?: PublicationSummary) => {
      const key = `${entityType}:${entityId}`;
      if (viewedInSessionRef.current.has(key)) return;
      viewedInSessionRef.current.add(key);

      let nextViews: number | null = await incrementSupabaseView(entityType, entityId);

      if (nextViews === null) {
        nextViews = incrementLocalFallbackView(entityType, entityId);
      }

      setSummaryOverrides((prev) => {
        const existing = prev[key] ?? currentBase ?? {
          averageStars: 0,
          ratingsCount: 0,
          totalStars: 0,
          likesCount: 0,
          userLiked: false,
          viewsCount: 0,
          commentsCount: 0,
          userRating: null,
        };
        return {
          ...prev,
          [key]: {
            ...existing,
            viewsCount: Math.max(existing.viewsCount ?? 0, nextViews ?? 1),
          },
        };
      });
    },
    [],
  );

  const openProjectModal = useCallback(
    (proj: ProjectItem) => {
      setSelectedProject(proj);
      void recordPublicationView('project', proj.id, proj.engagement);
    },
    [recordPublicationView],
  );

  const openArticleModal = useCallback(
    (article: NewsItem) => {
      setSelectedArticle(article);
      void recordPublicationView('news', article.id, article.engagement);
    },
    [recordPublicationView],
  );

  const openEventModal = useCallback(
    (ev: EventItem) => {
      setSelectedEventFeedback(ev);
      void recordPublicationView('event', ev.id, ev.engagement);
    },
    [recordPublicationView],
  );

  const toggleCardComments = useCallback(
    (entityType: PublicationEntityType, entityId: number, base?: PublicationSummary) => {
      const key = `${entityType}:${entityId}`;
      setExpandedCardCommentsKey((prev) => {
        const opening = prev !== key;
        if (opening) {
          void recordPublicationView(entityType, entityId, base);
        }
        return opening ? key : null;
      });
    },
    [recordPublicationView],
  );

  useEffect(() => {
    if (!deepLinkTarget) return;
    const { entityType, entityId } = deepLinkTarget;
    if (entityType === 'project') {
      const found = data.projects.find((p) => p.id === entityId);
      onNavigate('projects');
      if (found) openProjectModal(found);
      onClearDeepLink?.();
    } else if (entityType === 'news') {
      const found = data.news.find((n) => n.id === entityId);
      onNavigate('news');
      if (found) openArticleModal(found);
      onClearDeepLink?.();
    } else if (entityType === 'event') {
      const found = data.events.find((ev) => ev.id === entityId);
      onNavigate('events');
      if (found) openEventModal(found);
      onClearDeepLink?.();
    } else if (entityType === 'activity') {
      onNavigate('home');
      setFeedCategory('activity');
      onClearDeepLink?.();
      window.scrollTo({ top: 450, behavior: 'smooth' });
    } else if (entityType === 'announcement') {
      onNavigate('home');
      setFeedCategory('all');
      onClearDeepLink?.();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [
    data.events,
    data.news,
    data.projects,
    deepLinkTarget,
    onClearDeepLink,
    onNavigate,
    openArticleModal,
    openEventModal,
    openProjectModal,
  ]);

  // Contact form
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactFeedback, setContactFeedback] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const [contactLoading, setContactLoading] = useState(false);

  const projectCategories = useMemo(() => {
    const set = new Set(data.projects.map((p) => p.category));
    return ['Todos', ...Array.from(set)];
  }, [data.projects]);

  const filteredProjects = useMemo(() => {
    return data.projects.filter((p) => {
      const catMatch = projectCat === 'Todos' || p.category === projectCat;
      const statusMatch = projectStatus === 'Todos' || p.status === projectStatus;
      return catMatch && statusMatch;
    });
  }, [data.projects, projectCat, projectStatus]);

  const newsCategories = useMemo(() => {
    const set = new Set(data.news.map((n) => n.category));
    return ['Todas', ...Array.from(set)];
  }, [data.news]);

  const filteredNews = useMemo(() => {
    const q = newsSearch.trim().toLowerCase();
    return data.news.filter((n) => {
      const catOk = newsCategory === 'Todas' || n.category === newsCategory;
      const textOk =
        !q ||
        n.title.toLowerCase().includes(q) ||
        n.excerpt.toLowerCase().includes(q) ||
        n.authorName.toLowerCase().includes(q);
      return catOk && textOk;
    });
  }, [data.news, newsCategory, newsSearch]);

  const galleryCategories = useMemo(() => {
    const set = new Set(data.gallery.map((g) => g.category));
    return ['Todas', ...Array.from(set)];
  }, [data.gallery]);

  const filteredGallery = useMemo(() => {
    return data.gallery.filter(
      (g) => galleryCategory === 'Todas' || g.category === galleryCategory,
    );
  }, [data.gallery, galleryCategory]);

  const handleEventRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!registeringEvent) return;
    setRegLoading(true);
    setRegStatus(null);
    try {
      const res = await registerForEventSupabase(registeringEvent.id, {
        participantName: regName,
        participantEmail: regEmail,
        participantPhone: regPhone,
      });
      if (!res.ok) {
        setRegStatus({
          ok: false,
          text: res.diagnostic
            ? formatDiagnosticText(res.diagnostic)
            : res.error || 'Não foi possível concluir a inscrição.',
        });
      } else {
        setRegStatus({ ok: true, text: 'Inscrição confirmada com sucesso no evento!' });
        await onRefreshPublic();
      }
    } catch (err) {
      setRegStatus({
        ok: false,
        text: err instanceof Error ? err.message : 'Erro de comunicação ao inscrever-se.',
      });
    } finally {
      setRegLoading(false);
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactLoading(true);
    setContactFeedback(null);
    try {
      const composedMessage = contactPhone.trim()
        ? `${contactMessage.trim()}\n\nTelefone: ${contactPhone.trim()}`
        : contactMessage.trim();
      const res = await submitContactMessageSupabase({
        name: contactName,
        email: contactEmail,
        subject: contactSubject,
        message: composedMessage,
      });
      if (!res.ok) {
        setContactFeedback({
          ok: false,
          text: res.diagnostic
            ? formatDiagnosticText(res.diagnostic)
            : res.error || 'Erro ao enviar mensagem.',
        });
      } else {
        setContactFeedback({
          ok: true,
          text: 'Mensagem enviada com sucesso! A equipa ORERA entrará em contacto brevemente.',
        });
        setContactName('');
        setContactEmail('');
        setContactPhone('');
        setContactSubject('');
        setContactMessage('');
      }
    } catch (err) {
      setContactFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Falha de ligação ao Supabase.',
      });
    } finally {
      setContactLoading(false);
    }
  };

  const activeSlide = heroSlides.length > 0 ? (heroSlides[safeSlideIdx] ?? heroSlides[0]) : null;
  const activeSlideHasPhoto = Boolean(activeSlide?.image && activeSlide.image.trim().length > 0);
  const activeSlideCaption = activeSlide?.caption?.trim() || '';
  const activeSlideIsTextMode = Boolean(
    activeSlide &&
      (!activeSlideHasPhoto ||
        activeSlide.mediaType === 'text' ||
        activeSlide.mediaType === 'text_photo' ||
        Boolean(activeSlideCaption)),
  );

  return (
    <div className="pt-[64px] lg:pt-[84px] pb-24 lg:pb-0 bg-white">
      {portalNotice && (
        <div className="fixed bottom-20 lg:bottom-5 right-4 lg:right-5 z-50 flex items-center gap-2 rounded-2xl border border-purple-200 bg-[#2E1065] px-4 py-3 text-xs sm:text-sm font-semibold text-white shadow-xl">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
          <span>{portalNotice}</span>
        </div>
      )}

      {activePage !== 'home' && (
        <div className="border-b border-purple-100 bg-white">
          <div className="mx-auto flex max-w-[1380px] flex-wrap items-center gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
            <button
              type="button"
              onClick={() => {
                if (onBack) {
                  onBack();
                } else {
                  onNavigate('home');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-purple-200 bg-white px-4 py-2 text-xs font-semibold text-[#4C1D95] hover:bg-purple-50 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Voltar</span>
            </button>
            <nav aria-label="Caminho de navegação" className="flex items-center gap-2 text-xs text-stone-500">
              <button
                type="button"
                onClick={() => {
                  onNavigate('home');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="hover:text-[#4C1D95] hover:underline"
              >
                Página Inicial
              </button>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-[#2E1065]">
                {(
                  {
                    about: 'Sobre Nós',
                    projects: 'Projectos',
                    news: 'Notícias',
                    events: 'Eventos',
                    gallery: 'Galeria',
                    companies: 'Empresas Apoiantes',
                    entities: 'Entidades Responsáveis',
                    support: 'Apoiar a ORERA',
                    contact: 'Contactos',
                  } as Record<string, string>
                )[activePage] || activePage}
              </span>
            </nav>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* HOME PAGE                                                             */}
      {/* ===================================================================== */}
      {activePage === 'home' && (
        <div>
          {/* 1. HERO SECTION */}
          <section className="relative overflow-hidden bg-[#3B0764] min-h-[540px] sm:min-h-[580px] lg:min-h-[615px] flex items-center">
            {/* Background Media Layer (Auto-rotating 10s cross-fade carousel: Photo, Text, or Text+Photo) */}
            <div className="absolute inset-0">
              {heroSlides.length === 0 ? (
                <div
                  className="absolute inset-0 bg-gradient-to-br from-[#2E1065] via-[#4C1D95] to-[#6D28D9]"
                  aria-hidden="true"
                />
              ) : (
                heroSlides.map((slide, idx) =>
                  slide.image && slide.image.trim().length > 0 ? (
                    <img
                      key={`${slide.id}-${idx}`}
                      src={resolveAssetUrl(slide.image)}
                      alt={slide.alt || 'ORERA — Associação Rede de Raparigas em Acção'}
                      aria-hidden={safeSlideIdx !== idx}
                      className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-1000 ease-in-out ${
                        safeSlideIdx === idx ? 'opacity-100' : 'opacity-0'
                      }`}
                    />
                  ) : (
                    <div
                      key={`${slide.id}-${idx}`}
                      aria-hidden={safeSlideIdx !== idx}
                      className={`absolute inset-0 bg-gradient-to-br from-[#2E1065] via-[#4C1D95] to-[#7C3AED] transition-opacity duration-1000 ease-in-out ${
                        safeSlideIdx === idx ? 'opacity-100' : 'opacity-0'
                      }`}
                    />
                  ),
                )
              )}

              {/* Purple Translucent Gradient Overlay (Exact Reference Tonalidade) */}
              <div
                className="absolute inset-0 bg-gradient-to-r from-[#2E1065]/92 via-[#4C1D95]/72 to-[#6D28D9]/20"
                aria-hidden="true"
              />
              <div
                className="absolute inset-0 bg-gradient-to-t from-[#3B0764]/65 via-transparent to-[#2E1065]/30"
                aria-hidden="true"
              />
            </div>

            {/* Decorative Translucent Curved Purple Ribbons on Right & Bottom */}
            <svg
              viewBox="0 0 1440 620"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full"
              aria-hidden="true"
            >
              <path
                d="M1440,210 C1310,360 1180,470 920,520 C680,565 360,545 0,465 L0,620 L1440,620 Z"
                fill="rgba(124, 58, 237, 0.22)"
              />
              <path
                d="M1440,340 C1270,455 1030,525 740,545 C470,564 230,540 0,485 L0,620 L1440,620 Z"
                fill="rgba(76, 29, 149, 0.48)"
              />
            </svg>

            {/* Left-Aligned White Text Content + Optional Banner Highlight */}
            <div className="relative z-10 mx-auto w-full max-w-[1380px] px-4 sm:px-6 lg:px-8 pt-12 pb-28">
              <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
                <div className="max-w-[640px]">
                  <h1 className="font-serif text-[2.35rem] sm:text-5xl lg:text-[3.45rem] font-bold text-white leading-[1.06] tracking-tight drop-shadow-sm">
                    Protecção, dignidade e oportunidades para cada rapariga.
                  </h1>

                  <div
                    className="mt-4 mb-4 h-[2.5px] w-44 rounded-full bg-gradient-to-r from-[#A78BFA] via-[#8B5CF6]/70 to-transparent"
                    aria-hidden="true"
                  />

                  <p className="max-w-xl text-base sm:text-[17px] leading-relaxed text-purple-50/95">
                    Uma rede de união, participação e acção comunitária, dedicada à promoção dos
                    direitos, da liderança e do desenvolvimento das raparigas e jovens mulheres.
                  </p>

                  <div className="mt-7 flex flex-wrap items-center gap-3.5">
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate('about');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-white px-6 py-3 text-xs font-bold uppercase tracking-wider text-[#4C1D95] shadow-md hover:bg-purple-50 transition-all whitespace-nowrap shrink-0"
                    >
                      <span>CONHEÇA A ORERA</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>

                    {session ? (
                      <button
                        type="button"
                        onClick={onOpenProfile}
                        title="Abrir o meu perfil ORERA"
                        className="inline-flex min-h-[44px] items-center gap-2.5 rounded-full border border-white/85 bg-[#4C1D95]/55 pl-2 pr-5 py-1.5 text-xs font-bold text-white backdrop-blur-sm hover:bg-[#4C1D95]/80 transition-all whitespace-nowrap shrink-0 shadow-md"
                      >
                        <span className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-white/25 ring-2 ring-white/75 shrink-0">
                          {session.user.avatarUrl ? (
                            <img
                              src={session.user.avatarUrl}
                              alt={session.user.displayName}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <User className="h-4 w-4 text-white" aria-hidden="true" />
                          )}
                        </span>
                        <span className="max-w-[200px] truncate text-sm font-bold tracking-normal">
                          {session.user.displayName}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onOpenAuth}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/85 bg-[#4C1D95]/35 px-6 py-3 text-xs font-bold uppercase tracking-wider text-white backdrop-blur-sm hover:bg-[#4C1D95]/65 transition-all whitespace-nowrap shrink-0"
                      >
                        <Users className="h-4 w-4" aria-hidden="true" />
                        <span>JUNTE-SE À NOSSA REDE</span>
                      </button>
                    )}
                  </div>
                </div>

                {activeSlide &&
                  activeSlideIsTextMode &&
                  (activeSlideCaption || !activeSlideHasPhoto) && (
                    <div className="max-w-md rounded-2xl border border-white/25 bg-[#2E1065]/70 p-5 text-white shadow-xl backdrop-blur-md">
                      {activeSlide.alt && (
                        <p className="font-serif text-base sm:text-lg font-bold leading-snug text-white">
                          {activeSlide.alt}
                        </p>
                      )}
                      {activeSlideCaption && (
                        <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-purple-100">
                          {activeSlideCaption}
                        </p>
                      )}
                    </div>
                  )}
              </div>
            </div>

            {/* Banner Navigation Indicators & Lightbox Trigger */}
            {heroSlides.length > 0 && (
              <div
                className="absolute bottom-14 left-1/2 z-20 -translate-x-1/2 flex items-center gap-2 rounded-full bg-[#2E1065]/60 px-3 py-1.5 backdrop-blur-sm"
                role="tablist"
                aria-label="Diapositivos do banner institucional"
              >
                {heroSlides.map((slide, idx) => (
                  <button
                    key={`${slide.id}-${idx}`}
                    type="button"
                    onClick={() => setHeroSlideIdx(idx)}
                    aria-label={`Ver destaque ${idx + 1} do banner`}
                    aria-selected={safeSlideIdx === idx}
                    className={`h-2.5 rounded-full transition-all ${
                      safeSlideIdx === idx ? 'w-3 bg-white' : 'w-2.5 bg-white/50 hover:bg-white/80'
                    }`}
                  />
                ))}
                {activeSlide && activeSlideHasPhoto && (
                  <>
                    <span className="mx-1 h-3 w-px bg-white/30" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxImage({
                          src: activeSlide.image,
                          alt: activeSlide.alt,
                          caption:
                            activeSlideCaption || 'ORERA — Associação Rede de Raparigas em Acção',
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-white/20 transition-colors cursor-zoom-in"
                      title="Ampliar fotografia do banner"
                    >
                      <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="hidden sm:inline">Ampliar foto</span>
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Organic White Wave Transition into PUBLICAÇÕES */}
            <div
              className="pointer-events-none absolute bottom-0 left-0 right-0 z-10 overflow-hidden leading-none"
              aria-hidden="true"
            >
              <svg
                viewBox="0 0 1440 86"
                preserveAspectRatio="none"
                className="h-12 sm:h-16 lg:h-[78px] w-full"
              >
                <path
                  d="M0,26 C240,-10 560,6 880,38 C1130,63 1300,68 1440,38 L1440,86 L0,86 Z"
                  fill="#FFFFFF"
                />
              </svg>
            </div>
          </section>

          {/* 2. SECÇÃO PUBLICAÇÕES (IMEDIATAMENTE A SEGUIR AO BANNER PRINCIPAL) */}

          {/* INSTITUTIONAL FEED */}
          <section className="border-b border-purple-100 bg-white py-10 sm:py-14">
            <div className="mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-8">
              <div className="flex flex-col gap-3 border-b border-purple-100 pb-5 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="font-serif text-2xl font-bold text-[#2E1065] sm:text-3xl">
                  Publicações
                </h2>

                <div className="inline-flex items-center gap-2 self-start sm:self-auto rounded-xl border border-purple-100 bg-[#FAF7FF] px-3 py-1.5 text-xs font-semibold text-[#4C1D95] tabular-nums">
                  <Clock className="h-3.5 w-3.5 text-[#5B21B6]" aria-hidden="true" />
                  <span>
                    {feedNow.toLocaleDateString('pt-PT', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                    })}{' '}
                    ·{' '}
                    {feedNow.toLocaleTimeString('pt-PT', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>

              {/* Clean Category Selector + Hidden Secondary Categories Drawer */}
              <div className="mt-6 flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'all', label: 'Tudo (Recentes)' },
                    { id: 'news', label: 'Notícias' },
                    { id: 'project', label: 'Projectos' },
                    { id: 'event', label: 'Eventos' },
                  ] as Array<{ id: FeedCategory; label: string }>
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setFeedCategory(cat.id);
                      setFeedVisibleCount(6);
                      setShowMoreCategories(false);
                    }}
                    className={`min-h-[40px] rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                      feedCategory === cat.id
                        ? 'bg-[#4C1D95] text-white shadow-xs'
                        : 'border border-purple-200 bg-white text-[#2E1065] hover:bg-purple-50'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => setShowMoreCategories((prev) => !prev)}
                  aria-expanded={showMoreCategories}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                    showMoreCategories ||
                    feedCategory === 'activity' ||
                    feedCategory === 'companies' ||
                    feedCategory === 'entities'
                      ? 'bg-[#2E1065] text-white'
                      : 'border border-purple-200 bg-[#FAF7FF] text-[#4C1D95] hover:bg-purple-100'
                  }`}
                >
                  <span>Mais Categorias</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${showMoreCategories ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              </div>

              {/* Collapsed Secondary Categories Menu (only visible when clicked) */}
              {showMoreCategories && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-purple-100 bg-[#FAF7FF] p-3">
                  <span className="px-2 text-[11px] font-bold uppercase tracking-wider text-[#5B21B6]">
                    Opções Adicionais:
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setFeedCategory('activity');
                      setShowMoreCategories(false);
                    }}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                      feedCategory === 'activity'
                        ? 'bg-[#4C1D95] text-white'
                        : 'border border-purple-200 bg-white text-[#2E1065] hover:bg-purple-50'
                    }`}
                  >
                    Actividades
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFeedCategory('companies');
                      setShowMoreCategories(false);
                    }}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                      feedCategory === 'companies'
                        ? 'bg-[#4C1D95] text-white'
                        : 'border border-purple-200 bg-white text-[#2E1065] hover:bg-purple-50'
                    }`}
                  >
                    Empresas que Apoiam ({(data.supportingCompanies ?? []).length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFeedCategory('entities');
                      setShowMoreCategories(false);
                    }}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                      feedCategory === 'entities'
                        ? 'bg-[#4C1D95] text-white'
                        : 'border border-purple-200 bg-white text-[#2E1065] hover:bg-purple-50'
                    }`}
                  >
                    Entidades Responsáveis ({(data.responsibleEntities ?? []).length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('support');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#5B21B6] hover:bg-purple-50"
                  >
                    <HeartHandshake className="h-3.5 w-3.5" aria-hidden="true" />
                    Apoiar a ORERA
                  </button>
                </div>
              )}

              {/* Category View: Supporting Companies (on-demand, keeps feed clean) */}
              {feedCategory === 'companies' && (
                <div className="mt-8 rounded-2xl border border-purple-100 bg-[#FAF7FF]/50 p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="font-serif text-xl font-bold text-[#2E1065]">
                      Empresas que Apoiam a ORERA
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate('companies');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="text-xs font-bold text-[#5B21B6] hover:underline"
                    >
                      Ver página completa →
                    </button>
                  </div>
                  {(data.supportingCompanies ?? []).length === 0 ? (
                    <p className="mt-4 text-sm text-stone-500">
                      Nenhuma empresa apoiante publicada pela administração de momento.
                    </p>
                  ) : (
                    <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {(data.supportingCompanies ?? []).map((company) => (
                        <div
                          key={company.id}
                          className="flex items-center gap-3 rounded-xl border border-purple-100 bg-white p-4"
                        >
                          {company.logoUrl ? (
                            <img
                              src={resolveAssetUrl(company.logoUrl)}
                              alt={company.name}
                              className="h-11 w-11 rounded-lg border border-purple-100 object-contain bg-white p-1 shrink-0"
                            />
                          ) : (
                            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-purple-50 text-[#5B21B6] shrink-0">
                              <Building2 className="h-5 w-5" aria-hidden="true" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#2E1065] truncate">{company.name}</p>
                            <p className="text-xs text-stone-500 truncate">{company.supportType}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Category View: Responsible Entities (on-demand, keeps feed clean) */}
              {feedCategory === 'entities' && (
                <div className="mt-8 rounded-2xl border border-purple-100 bg-[#FAF7FF]/50 p-6">
                  <h3 className="font-serif text-xl font-bold text-[#2E1065]">
                    Entidades Responsáveis
                  </h3>
                  {(data.responsibleEntities ?? []).length === 0 ? (
                    <p className="mt-4 text-sm text-stone-500">
                      Nenhuma entidade responsável publicada pela administração de momento.
                    </p>
                  ) : (
                    <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                      {(data.responsibleEntities ?? []).map((ent) => (
                        <button
                          key={ent.id}
                          type="button"
                          onClick={() => setSelectedEntity(ent)}
                          className="group text-left rounded-2xl border border-purple-100 bg-white p-4 hover:border-[#7C3AED] transition-all shadow-xs"
                        >
                          <div className="flex items-center gap-3">
                            <div className="h-12 w-12 overflow-hidden rounded-full border-2 border-purple-200 bg-purple-100 flex items-center justify-center shrink-0">
                              {ent.photoUrl ? (
                                <img
                                  src={resolveAssetUrl(ent.photoUrl)}
                                  alt={ent.fullName}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <User className="h-5 w-5 text-[#5B21B6]" aria-hidden="true" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[#5B21B6] truncate">{ent.roleTitle}</p>
                              <h4 className="font-serif text-sm font-bold text-[#2E1065] truncate">
                                {ent.fullName}
                              </h4>
                            </div>
                          </div>
                          <span className="mt-3 inline-block text-xs font-bold text-[#4C1D95] group-hover:underline">
                            Ler biografia →
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Chronological Feed Cards */}
              {feedCategory !== 'companies' && feedCategory !== 'entities' && (
                <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
                  {visibleFeedItems.length === 0 ? (
                    <div className="col-span-full rounded-2xl border border-purple-100 bg-[#FAF7FF]/50 p-10 text-center text-sm text-stone-500">
                      Nenhuma publicação encontrada nesta categoria de momento.
                    </div>
                  ) : (
                    visibleFeedItems.map((item) => {
                      const isRateable = item.kind === 'news' || item.kind === 'project' || item.kind === 'event';
                      const entityType = item.kind === 'news' || item.kind === 'project' || item.kind === 'event' ? item.kind : null;
                      const baseEngagement =
                        item.news?.engagement ?? item.project?.engagement ?? item.event?.engagement;
                      const summary = entityType
                        ? getSummary(entityType, item.id, baseEngagement)
                        : undefined;
                      const commentsOpen = expandedCardCommentsKey === item.key;
                      const optionsOpen = openCardOptionsKey === item.key;

                      return (
                        <article
                          key={item.key}
                          className="flex flex-col justify-between overflow-hidden rounded-2xl border border-purple-100 bg-white shadow-[0_8px_24px_-14px_rgba(76,29,149,0.16)]"
                        >
                          <div>
                            {item.imageUrl && (
                              <div className="aspect-[16/9] w-full overflow-hidden bg-purple-50">
                                <InteractivePhoto
                                  src={item.imageUrl}
                                  alt={item.title}
                                  caption={`${item.label} · ${item.dateLabel}`}
                                  fallbackTitle={item.title}
                                  onOpenLightbox={setLightboxImage}
                                />
                              </div>
                            )}

                            <div className="p-5 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <span className="rounded-full bg-purple-100/80 px-2.5 py-0.5 font-bold text-[#4C1D95]">
                                  {item.label}
                                </span>
                                <span className="inline-flex items-center gap-1 font-medium text-stone-500 tabular-nums">
                                  <Clock className="h-3 w-3 text-[#5B21B6]" aria-hidden="true" />
                                  {item.dateLabel}
                                </span>
                              </div>

                              <h3 className="font-serif text-lg font-bold text-[#2E1065] leading-snug">
                                {item.title}
                              </h3>
                              <p className="text-xs font-medium text-[#5B21B6]">{item.meta}</p>
                              {item.excerpt && (
                                <p className="text-sm text-stone-600 line-clamp-3">{item.excerpt}</p>
                              )}
                            </div>
                          </div>

                          <div className="px-5 pb-5 pt-3 border-t border-purple-50 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              {isRateable && entityType && summary ? (
                                <PublicationActionBar
                                  entityType={entityType}
                                  entityId={item.id}
                                  summary={summary}
                                  session={session}
                                  commentsExpanded={commentsOpen}
                                  onRequireAuth={onOpenAuth}
                                  onToggleComments={() =>
                                    toggleCardComments(entityType, item.id, baseEngagement)
                                  }
                                  onSummaryChange={(next) =>
                                    handleSummaryChange(entityType, item.id, next)
                                  }
                                />
                              ) : (
                                <span className="text-xs font-semibold text-[#5B21B6]">
                                  Registo de Actividade Comunitária
                                </span>
                              )}

                              <div className="flex items-center gap-1.5">
                                {isSuperAdmin && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDeleteTarget({
                                        entityType: item.kind,
                                        id: item.id,
                                        title: item.title,
                                      })
                                    }
                                    className="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                                    title="Eliminar publicação (Superadministrador)"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span className="hidden sm:inline">Eliminar</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOpenCardOptionsKey((prev) => (prev === item.key ? null : item.key))
                                  }
                                  aria-expanded={optionsOpen}
                                  className="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-purple-200 bg-white px-3 py-1.5 text-xs font-bold text-[#4C1D95] hover:bg-purple-50"
                                >
                                  <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Opções</span>
                                </button>
                              </div>
                            </div>

                            {optionsOpen && (
                              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-purple-100 bg-[#FAF7FF] px-3 py-2.5">
                                {entityType && (
                                  <ShareMenu
                                    entityType={entityType}
                                    entityId={item.id}
                                    title={item.title}
                                    summary={item.excerpt}
                                    compact
                                  />
                                )}
                                <div className="flex flex-wrap items-center gap-2 ml-auto">
                                  {item.news && (
                                    <button
                                      type="button"
                                      onClick={() => openArticleModal(item.news!)}
                                      className="rounded-lg bg-[#4C1D95] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#3B0764]"
                                    >
                                      Ler publicação →
                                    </button>
                                  )}
                                  {item.project && (
                                    <button
                                      type="button"
                                      onClick={() => openProjectModal(item.project!)}
                                      className="rounded-lg bg-[#4C1D95] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#3B0764]"
                                    >
                                      Ver detalhes do projecto →
                                    </button>
                                  )}
                                  {item.event && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => openEventModal(item.event!)}
                                        className="rounded-lg border border-purple-200 bg-white px-3 py-1.5 text-xs font-bold text-[#4C1D95] hover:bg-purple-50"
                                      >
                                        Ver evento
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setRegisteringEvent(item.event!);
                                          setRegStatus(null);
                                        }}
                                        className="rounded-lg bg-[#4C1D95] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#3B0764]"
                                      >
                                        Inscrever-se
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            )}

                            {commentsOpen && entityType && summary && (
                              <div className="rounded-xl border border-purple-100 bg-[#FAF7FF]/80 p-3.5">
                                <PublicationFeedbackPanel
                                  entityType={entityType}
                                  entityId={item.id}
                                  initialSummary={summary}
                                  session={session}
                                  compact
                                  showActionBar={false}
                                  onRequireAuth={onOpenAuth}
                                  onEngagementUpdated={(next) => {
                                    if (next) handleSummaryChange(entityType, item.id, next);
                                  }}
                                />
                              </div>
                            )}
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              )}

              {feedCategory !== 'companies' && feedCategory !== 'entities' && hasMoreFeedItems && (
                <div className="mt-8 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setFeedVisibleCount((prev) => prev + 6)}
                    className="min-h-[46px] rounded-full border border-purple-300 bg-white px-7 py-2.5 text-xs font-bold text-[#4C1D95] hover:bg-purple-50 transition-colors"
                  >
                    Ver mais publicações ({filteredFeedItems.length - feedVisibleCount})
                  </button>
                </div>
              )}

              {/* Feed-End Official Mobile App Download Block */}
              {!isInstalled && (
                <div className="mt-10 rounded-3xl border border-purple-200 bg-gradient-to-br from-[#FAF7FF] via-white to-purple-50/70 p-6 sm:p-7 shadow-[0_14px_34px_-18px_rgba(76,29,149,0.25)]">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-5">
                    <div className="flex items-center gap-4">
                      <img
                        src={resolveAssetUrl('assets/aistudio/IMG_20261217_165149_ee4e5934.jpg')}
                        alt="Aplicação Oficial ORERA"
                        loading="lazy"
                        className="h-14 w-14 rounded-2xl border border-purple-200 bg-white object-contain p-1 shadow-xs shrink-0"
                      />
                      <div>
                        <h3 className="font-serif text-lg sm:text-xl font-bold text-[#2E1065]">
                          Descarregar Aplicação Oficial ORERA
                        </h3>
                        <p className="mt-1 text-xs sm:text-sm text-stone-600">
                          Acompanhe as publicações, receba notificações e participe na
                          comunidade directamente no seu telemóvel.
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {appInstallDone ? (
                        <div className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-5 py-2.5 text-xs font-bold text-emerald-900">
                          <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                          <span>Aplicação instalada!</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={handleFeedAppDownload}
                          disabled={appInstalling}
                          className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-6 py-3 text-xs sm:text-sm font-bold text-white shadow-md hover:from-[#4C1D95] hover:to-[#3B0764] transition-all cursor-pointer disabled:opacity-60"
                        >
                          <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>
                            {appInstalling ? 'A preparar...' : 'Descarregar Aplicação ORERA'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* 3. COMUNICADO INSTITUCIONAL */}
          {data.announcements.length > 0 && (
            <section className="border-b border-purple-100 bg-purple-50/50">
              <div className="mx-auto max-w-[1380px] px-4 py-4 sm:px-6 lg:px-8">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-sm">
                  <div className="flex items-center gap-2 text-[#2E1065]">
                    <span className="font-bold text-[#5B21B6]">Comunicado:</span>
                    <span>{data.announcements[0].title}</span>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenSOS}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-red-700 hover:underline text-left whitespace-nowrap shrink-0"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    Abrir Canal de Socorro →
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* 4. COMPACT CONFIDENTIAL SOS & COLLAPSIBLE QUICK CONTACT */}
          <section className="bg-[#FAF7FF]/60 py-10">
            <div className="mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-8 space-y-6">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 rounded-2xl bg-gradient-to-br from-[#4C1D95] via-[#5B21B6] to-[#3B0764] p-6 text-white shadow-lg">
                <div className="max-w-2xl">
                  <h3 className="font-serif text-xl font-bold">
                    Precisa de Ajuda ou Quer Denunciar Violência?
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-purple-100">
                    Canal confidencial 24h sem necessidade de registo. Conte o que está a acontecer e receba acompanhamento discreto.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={onOpenSOS}
                    className="inline-flex items-center gap-2 rounded-full bg-red-600 px-5 py-2.5 text-xs font-bold text-white shadow hover:bg-red-700 transition-colors"
                  >
                    <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                    Pedir Socorro Agora
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowQuickContact((prev) => !prev)}
                    aria-expanded={showQuickContact}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/50 px-5 py-2.5 text-xs font-bold text-white hover:bg-white/10 transition-colors"
                  >
                    <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{showQuickContact ? 'Ocultar Contacto' : 'Contacto Rápido'}</span>
                  </button>
                </div>
              </div>

              {showQuickContact && (
                <div className="rounded-2xl border border-purple-100 bg-white p-6 shadow-xs">
                  <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
                    <div className="lg:col-span-5 space-y-3">
                      <span className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#5B21B6]">
                        Fale Connosco
                      </span>
                      <h3 className="font-serif text-2xl font-bold text-[#2E1065]">
                        Contacto Rápido
                      </h3>
                      <p className="text-sm leading-relaxed text-stone-600">
                        Para parcerias institucionais, imprensa, voluntariado ou informações gerais, utilize o formulário ou os canais oficiais.
                      </p>
                      <div className="pt-2 space-y-2 text-sm text-stone-700">
                        <p className="flex items-center gap-2">
                          <Mail className="h-4 w-4 text-[#5B21B6]" aria-hidden="true" />
                          <span>{settings?.email || 'associacaoorera.org@gmail.com'}</span>
                        </p>
                        <p className="flex items-center gap-2">
                          <Phone className="h-4 w-4 text-[#5B21B6]" aria-hidden="true" />
                          <span>{settings?.phone}</span>
                        </p>
                      </div>
                    </div>

                    <form onSubmit={handleContactSubmit} className="lg:col-span-7 space-y-4">
                      {contactFeedback && (
                        <div
                          className={`rounded-xl border px-4 py-2.5 text-sm ${
                            contactFeedback.ok
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                              : 'border-red-200 bg-red-50 text-red-800'
                          }`}
                        >
                          {contactFeedback.text}
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <input
                          type="text"
                          required
                          value={contactName}
                          onChange={(e) => setContactName(e.target.value)}
                          placeholder="Nome completo *"
                          className="rounded-xl border border-purple-200 bg-white px-3.5 py-2.5 text-sm"
                        />
                        <input
                          type="email"
                          required
                          value={contactEmail}
                          onChange={(e) => setContactEmail(e.target.value)}
                          placeholder="Correio electrónico *"
                          className="rounded-xl border border-purple-200 bg-white px-3.5 py-2.5 text-sm"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <input
                          type="tel"
                          value={contactPhone}
                          onChange={(e) => setContactPhone(e.target.value)}
                          placeholder="Telefone (opcional)"
                          className="rounded-xl border border-purple-200 bg-white px-3.5 py-2.5 text-sm"
                        />
                        <input
                          type="text"
                          required
                          value={contactSubject}
                          onChange={(e) => setContactSubject(e.target.value)}
                          placeholder="Assunto *"
                          className="rounded-xl border border-purple-200 bg-white px-3.5 py-2.5 text-sm"
                        />
                      </div>
                      <textarea
                        required
                        rows={3}
                        value={contactMessage}
                        onChange={(e) => setContactMessage(e.target.value)}
                        placeholder="Escreva a sua mensagem... *"
                        className="w-full rounded-xl border border-purple-200 bg-white px-3.5 py-2.5 text-sm"
                      />
                      <button
                        type="submit"
                        disabled={contactLoading}
                        className="rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-sm hover:from-[#4C1D95] hover:to-[#3B0764] disabled:opacity-60"
                      >
                        {contactLoading ? 'A enviar...' : 'Enviar Mensagem'}
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* 5. QUEM SOMOS — LAYOUT HORIZONTAL (INTRO + MISSÃO, VISÃO E VALORES LADO A LADO) */}
          <section className="relative overflow-hidden border-t border-purple-100 bg-white py-12 sm:py-16">
            <div className="mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-8 space-y-10">
              {/* Top horizontal row: Institutional summary + featured photo */}
              <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-12">
                <div className="md:col-span-7 lg:col-span-8">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#5B21B6]">
                      QUEM SOMOS
                    </span>
                    <span
                      className="h-[1.5px] flex-1 max-w-[160px] bg-gradient-to-r from-[#7C3AED]/60 to-transparent"
                      aria-hidden="true"
                    />
                  </div>

                  <h2 className="mt-3 font-serif text-3xl sm:text-[2.2rem] font-bold leading-[1.12] text-[#1E103C] max-w-2xl">
                    Uma associação comprometida com o futuro das raparigas.
                  </h2>

                  <p className="mt-3.5 max-w-2xl text-sm sm:text-base leading-relaxed text-stone-600">
                    A ORERA é uma rede que inspira, apoia e mobiliza raparigas e jovens mulheres
                    para uma sociedade mais justa, igualitária e inclusiva.
                  </p>

                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('about');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="mt-6 inline-flex min-h-[42px] items-center gap-2 rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-6 py-2.5 text-xs font-semibold text-white shadow-sm hover:from-[#4C1D95] hover:to-[#3B0764] transition-all"
                  >
                    <span>Saber Mais</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="md:col-span-5 lg:col-span-4">
                  <div className="relative mx-auto w-full max-w-[420px] overflow-hidden rounded-[24px] border border-purple-200/80 bg-purple-50 shadow-[0_18px_40px_-14px_rgba(76,29,149,0.22)] aspect-[16/10]">
                    <InteractivePhoto
                      src="/src/assets/images/project_education_girls_1797338954458.jpg"
                      alt="Raparigas em actividade educativa e comunitária da ORERA"
                      caption="Actividades educativas e comunitárias da ORERA"
                      onOpenLightbox={setLightboxImage}
                    />
                  </div>
                </div>
              </div>

              {/* Horizontal 3-column grid: Missão, Visão e Valores side by side */}
              <div className="grid grid-cols-1 gap-5 md:grid-cols-3 items-stretch">
                <div className="flex flex-col rounded-2xl border border-purple-100 bg-[#FAF7FF]/60 p-6 transition-colors hover:border-purple-300">
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-purple-100/90 text-[#5B21B6]">
                      <Target className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h3 className="font-serif text-xl font-bold text-[#2E1065]">Missão</h3>
                  </div>
                  <p className="mt-3.5 text-sm leading-relaxed text-stone-600">
                    Promover a igualdade, a educação e a participação das raparigas.
                  </p>
                </div>

                <div className="flex flex-col rounded-2xl border border-purple-100 bg-[#FAF7FF]/60 p-6 transition-colors hover:border-purple-300">
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-purple-100/90 text-[#5B21B6]">
                      <Eye className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h3 className="font-serif text-xl font-bold text-[#2E1065]">Visão</h3>
                  </div>
                  <p className="mt-3.5 text-sm leading-relaxed text-stone-600">
                    Uma sociedade onde todas as raparigas tenham oportunidades.
                  </p>
                </div>

                <div className="flex flex-col rounded-2xl border border-purple-100 bg-[#FAF7FF]/60 p-6 transition-colors hover:border-purple-300">
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-purple-100/90 text-[#5B21B6]">
                      <Gem className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h3 className="font-serif text-xl font-bold text-[#2E1065]">Valores</h3>
                  </div>
                  <p className="mt-3.5 text-sm leading-relaxed text-stone-600">
                    Igualdade, Solidariedade, Respeito e Liderança.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* 6. AS NOSSAS ÁREAS DE INTERVENÇÃO + FAÇA PARTE DA TRANSFORMAÇÃO (POSIÇÃO FINAL) */}
          <section className="relative overflow-hidden border-t border-purple-100 bg-gradient-to-b from-[#FAF7FF]/70 via-white to-[#FAF7FF]/60 py-12 sm:py-16">
            <div className="mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-8">
              <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
                {/* Left 5 Intervention Area Cards */}
                <div className="lg:col-span-8 flex flex-col justify-center">
                  <div className="flex items-center justify-center gap-4">
                    <span
                      className="hidden sm:block h-[1.5px] flex-1 bg-gradient-to-r from-transparent to-[#7C3AED]/50"
                      aria-hidden="true"
                    />
                    <h2 className="font-serif text-2xl sm:text-[1.75rem] font-bold text-[#2E1065] text-center">
                      As Nossas Áreas de Intervenção
                    </h2>
                    <span
                      className="hidden sm:block h-[1.5px] flex-1 bg-gradient-to-l from-transparent to-[#7C3AED]/50"
                      aria-hidden="true"
                    />
                  </div>

                  <div className="mt-7 grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
                    {[
                      {
                        label: 'Educação e Liderança',
                        icon: <BookOpen className="h-5 w-5" aria-hidden="true" />,
                        target: 'projects' as PublicPage,
                      },
                      {
                        label: 'Saúde e Bem-Estar',
                        icon: <Heart className="h-5 w-5" aria-hidden="true" />,
                        target: 'projects' as PublicPage,
                      },
                      {
                        label: 'Participação Comunitária',
                        icon: <Users className="h-5 w-5" aria-hidden="true" />,
                        target: 'events' as PublicPage,
                      },
                      {
                        label: 'Direitos e Cidadania',
                        icon: <Scale className="h-5 w-5" aria-hidden="true" />,
                        target: 'projects' as PublicPage,
                      },
                      {
                        label: 'Apoiar a ORERA',
                        icon: <HeartHandshake className="h-5 w-5" aria-hidden="true" />,
                        target: 'support' as PublicPage,
                      },
                    ].map((area) => (
                      <button
                        key={area.label}
                        type="button"
                        onClick={() => {
                          onNavigate(area.target);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="group rounded-2xl border border-purple-200/80 bg-white px-3 py-5 text-center shadow-[0_8px_24px_-12px_rgba(91,33,182,0.14)] hover:border-[#7C3AED] hover:-translate-y-0.5 transition-all"
                      >
                        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-purple-100/85 text-[#5B21B6] group-hover:bg-[#5B21B6] group-hover:text-white transition-colors">
                          {area.icon}
                        </div>
                        <p className="mt-3 text-xs font-bold leading-snug text-[#2E1065]">
                          {area.label}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Right Purple Visual Card: Faça parte da transformação */}
                <div className="lg:col-span-4">
                  <div className="relative flex h-full min-h-[210px] items-center overflow-hidden rounded-[26px] shadow-[0_18px_42px_-12px_rgba(76,29,149,0.45)] p-6 sm:p-7">
                    <SafeImage
                      src="/src/assets/images/news_leadership_forum_1797338957356.jpg"
                      alt="Mobilização comunitária da ORERA"
                      className="absolute inset-0 h-full w-full object-cover object-center"
                    />
                    <div
                      className="absolute inset-0 bg-gradient-to-r from-[#3B0764]/88 via-[#5B21B6]/82 to-[#6D28D9]/90"
                      aria-hidden="true"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxImage({
                          src: '/src/assets/images/news_leadership_forum_1797338957356.jpg',
                          alt: 'Mobilização comunitária da ORERA',
                        })
                      }
                      className="absolute left-3.5 top-3.5 z-10 inline-flex items-center gap-1 rounded-full bg-black/45 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-black/65 transition-colors cursor-zoom-in"
                      title="Ampliar fotografia"
                    >
                      <ZoomIn className="h-3 w-3" aria-hidden="true" />
                      <span>Ver foto</span>
                    </button>
                    <div
                      className="pointer-events-none absolute -left-8 -bottom-10 h-44 w-44 rounded-full bg-purple-400/20 blur-xl"
                      aria-hidden="true"
                    />

                    <div className="relative z-10 ml-auto max-w-[235px] text-left">
                      <h3 className="font-serif text-[1.65rem] font-bold leading-[1.15] text-white">
                        Faça parte da transformação.
                      </h3>
                      <button
                        type="button"
                        onClick={session ? onOpenProfile : onOpenAuth}
                        className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-bold text-[#4C1D95] shadow hover:bg-purple-50 transition-colors"
                      >
                        <span>{session ? 'Abrir Meu Perfil' : 'Juntar-me à ORERA'}</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ABOUT PAGE                                                            */}
      {/* ===================================================================== */}
      {activePage === 'about' && (
        <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8 space-y-12">
          <div className="border-b border-purple-100 pb-8 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#5B21B6]">
                Sobre a Associação
              </p>
              <h1 className="mt-2 font-serif text-3xl font-bold text-[#2E1065] sm:text-4xl">
                {settings?.name || 'Associação Rede de Raparigas em Acção'}
              </h1>
              <p className="mt-3 max-w-2xl text-base leading-relaxed text-stone-600">
                {settings?.whoWeAre}
              </p>
            </div>
            <OreraLogo variant="full" className="w-full max-w-[260px] shrink-0" />
          </div>

          <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
            <div>
              <h2 className="font-serif text-xl font-bold text-[#2E1065]">História</h2>
              <p className="mt-3 text-sm leading-relaxed text-stone-700 whitespace-pre-line">
                {settings?.history}
              </p>
            </div>
            <div>
              <h2 className="font-serif text-xl font-bold text-[#2E1065]">
                Objectivos Estratégicos
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-stone-700 whitespace-pre-line">
                {settings?.objectives}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            <div className="rounded-2xl border border-purple-100 bg-[#FAF7FF]/50 p-6">
              <h3 className="font-serif text-lg font-bold text-[#2E1065]">Missão</h3>
              <p className="mt-2 text-sm leading-relaxed text-stone-700">{settings?.mission}</p>
            </div>
            <div className="rounded-2xl border border-purple-100 bg-[#FAF7FF]/50 p-6">
              <h3 className="font-serif text-lg font-bold text-[#2E1065]">Visão</h3>
              <p className="mt-2 text-sm leading-relaxed text-stone-700">{settings?.vision}</p>
            </div>
            <div className="rounded-2xl border border-purple-100 bg-[#FAF7FF]/50 p-6">
              <h3 className="font-serif text-lg font-bold text-[#2E1065]">Valores</h3>
              <p className="mt-2 text-sm leading-relaxed text-stone-700">{settings?.valuesText}</p>
            </div>
          </div>

          <div className="rounded-2xl border border-purple-100 bg-white p-6">
            <h2 className="font-serif text-xl font-bold text-[#2E1065]">
              Estrutura Organizacional
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-stone-700">{settings?.orgStructure}</p>
          </div>

          <div>
            <h2 className="font-serif text-xl font-bold text-[#2E1065]">Entidades Responsáveis</h2>
            <p className="mt-1 text-xs text-stone-500">
              Perfis oficiais geridos exclusivamente pela administração da ORERA. Clique num cartão para consultar a biografia completa.
            </p>
            {(data.responsibleEntities ?? []).length === 0 ? (
              <div className="mt-4 rounded-2xl border border-purple-100 bg-white p-6 text-sm text-stone-500">
                Nenhuma entidade responsável publicada pela administração de momento.
              </div>
            ) : (
              <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-3">
                {(data.responsibleEntities ?? []).map((ent) => (
                  <button
                    key={ent.id}
                    type="button"
                    onClick={() => setSelectedEntity(ent)}
                    className="text-left rounded-2xl border border-purple-100 bg-white p-5 hover:border-[#7C3AED] transition-colors shadow-xs"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-12 w-12 overflow-hidden rounded-full border border-purple-200 bg-purple-100 flex items-center justify-center shrink-0">
                        {ent.photoUrl ? (
                          <img
                            src={resolveAssetUrl(ent.photoUrl)}
                            alt={ent.fullName}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <User className="h-5 w-5 text-[#5B21B6]" aria-hidden="true" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#5B21B6] truncate">{ent.roleTitle}</p>
                        <h3 className="text-base font-bold text-[#2E1065] truncate">{ent.fullName}</h3>
                        {ent.responsibilityArea && (
                          <p className="text-[11px] text-stone-500 truncate">{ent.responsibilityArea}</p>
                        )}
                      </div>
                    </div>
                    <p className="mt-3 text-sm text-stone-600 line-clamp-3">{ent.biography}</p>
                    <span className="mt-3 inline-block text-xs font-bold text-[#4C1D95] hover:underline">
                      Ver biografia completa →
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* PROJECTS PAGE                                                         */}
      {/* ===================================================================== */}
      {activePage === 'projects' && (
        <section className="mx-auto max-w-[1380px] px-4 py-12 sm:px-6 lg:px-8">
          <div className="border-b border-purple-100 pb-6">
            <h1 className="font-serif text-3xl font-bold text-[#2E1065]">Projectos e Programas</h1>
            <p className="mt-2 text-sm text-stone-600">
              Filtre por área de intervenção e estado de execução.
            </p>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-1.5">
                {projectCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setProjectCat(cat)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      projectCat === cat
                        ? 'bg-[#5B21B6] text-white'
                        : 'border border-purple-200 bg-white text-[#2E1065] hover:bg-purple-50'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {['Todos', 'Planeado', 'Em execução', 'Suspenso', 'Concluído'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setProjectStatus(st)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      projectStatus === st
                        ? 'bg-[#2E1065] text-white'
                        : 'border border-purple-200 bg-white text-[#2E1065] hover:bg-purple-50'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredProjects.length === 0 ? (
            <div className="mt-10 rounded-2xl border border-purple-100 bg-white p-10 text-center">
              <p className="text-sm text-stone-600">
                Nenhum projecto encontrado para os filtros selecionados.
              </p>
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {filteredProjects.map((proj) => {
                const summary = getSummary('project', proj.id, proj.engagement);
                const commentsOpen = expandedCardCommentsKey === `project:${proj.id}`;
                return (
                  <article
                    key={proj.id}
                    className="flex flex-col overflow-hidden rounded-2xl border border-purple-100 bg-white shadow-xs"
                  >
                    {proj.imageUrl && (
                      <div className="aspect-[4/3] w-full overflow-hidden bg-purple-50">
                        <InteractivePhoto
                          src={proj.imageUrl}
                          alt={proj.title}
                          caption={`${proj.category} · ${proj.location}`}
                          fallbackTitle={proj.title}
                          onOpenLightbox={setLightboxImage}
                        />
                      </div>
                    )}
                    <div className="flex flex-1 flex-col justify-between p-5 space-y-4">
                      <div>
                        <p className="text-xs font-semibold text-[#5B21B6]">
                          {proj.category} · {proj.status} · {proj.location}
                        </p>
                        <h2 className="mt-2 font-serif text-lg font-bold text-[#2E1065]">
                          {proj.title}
                        </h2>
                        <p className="mt-2 text-sm text-stone-600 line-clamp-3">{proj.description}</p>
                        <div className="mt-3 text-xs text-stone-500 tabular-nums">
                          Início: {proj.startDate}
                          {proj.endDate ? ` · Conclusão: ${proj.endDate}` : ''}
                        </div>
                      </div>

                      <div className="space-y-3 pt-3 border-t border-purple-50">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <PublicationActionBar
                            entityType="project"
                            entityId={proj.id}
                            summary={summary}
                            session={session}
                            commentsExpanded={commentsOpen}
                            onRequireAuth={onOpenAuth}
                            onToggleComments={() =>
                              toggleCardComments('project', proj.id, proj.engagement)
                            }
                            onSummaryChange={(next) =>
                              handleSummaryChange('project', proj.id, next)
                            }
                          />
                          <div className="flex items-center gap-2">
                            {isSuperAdmin && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    entityType: 'project',
                                    id: proj.id,
                                    title: proj.title,
                                  })
                                }
                                className="inline-flex min-h-[40px] items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-bold text-red-700 hover:bg-red-100"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Eliminar
                              </button>
                            )}
                            <ShareMenu
                              entityType="project"
                              entityId={proj.id}
                              title={proj.title}
                              summary={proj.description}
                              compact
                            />
                            <button
                              type="button"
                              onClick={() => openProjectModal(proj)}
                              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#5B21B6] hover:underline"
                            >
                              Ver detalhes →
                            </button>
                          </div>
                        </div>

                        {commentsOpen && (
                          <div className="rounded-xl border border-purple-100 bg-[#FAF7FF]/80 p-3.5">
                            <PublicationFeedbackPanel
                              entityType="project"
                              entityId={proj.id}
                              initialSummary={summary}
                              session={session}
                              compact
                              showActionBar={false}
                              onRequireAuth={onOpenAuth}
                              onEngagementUpdated={(next) => {
                                if (next) handleSummaryChange('project', proj.id, next);
                              }}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ===================================================================== */}
      {/* NEWS PAGE                                                             */}
      {/* ===================================================================== */}
      {activePage === 'news' && (
        <section className="mx-auto max-w-[1380px] px-4 py-12 sm:px-6 lg:px-8">
          <div className="border-b border-purple-100 pb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <h1 className="font-serif text-3xl font-bold text-[#2E1065]">
                Notícias e Publicações
              </h1>
              <p className="mt-2 text-sm text-stone-600">
                Acompanhe comunicados, reportagens e atualizações da rede.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-purple-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={newsSearch}
                  onChange={(e) => setNewsSearch(e.target.value)}
                  placeholder="Pesquisar notícias..."
                  className="w-full sm:w-64 rounded-full border border-purple-200 bg-white pl-9 pr-4 py-2 text-sm"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {newsCategories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewsCategory(c)}
                    className={`rounded-full px-3.5 py-2 text-xs font-semibold ${
                      newsCategory === c
                        ? 'bg-[#5B21B6] text-white'
                        : 'border border-purple-200 bg-white text-[#2E1065]'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredNews.length === 0 ? (
            <div className="mt-10 rounded-2xl border border-purple-100 bg-white p-10 text-center text-sm text-stone-600">
              Nenhuma notícia encontrada para a pesquisa atual.
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-2">
              {filteredNews.map((item) => {
                const summary = getSummary('news', item.id, item.engagement);
                const commentsOpen = expandedCardCommentsKey === `news:${item.id}`;
                return (
                  <article
                    key={item.id}
                    className="flex flex-col overflow-hidden rounded-2xl border border-purple-100 bg-white shadow-xs"
                  >
                    {item.coverImage && (
                      <div className="aspect-[16/9] w-full overflow-hidden bg-purple-50">
                        <InteractivePhoto
                          src={item.coverImage}
                          alt={item.title}
                          caption={`${item.category} · ${item.publishedAt} · ${item.authorName}`}
                          fallbackTitle={item.title}
                          onOpenLightbox={setLightboxImage}
                        />
                      </div>
                    )}
                    <div className="flex flex-1 flex-col justify-between p-6 space-y-4">
                      <div>
                        <p className="text-xs font-semibold text-[#5B21B6]">
                          {item.category} · {item.publishedAt} · Por {item.authorName}
                        </p>
                        <h2 className="mt-2 font-serif text-xl font-bold text-[#2E1065]">
                          {item.title}
                        </h2>
                        {item.excerpt && (
                          <p className="mt-2.5 text-sm leading-relaxed text-stone-600">
                            {item.excerpt}
                          </p>
                        )}
                      </div>

                      <div className="space-y-3 border-t border-purple-100 pt-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <PublicationActionBar
                            entityType="news"
                            entityId={item.id}
                            summary={summary}
                            session={session}
                            commentsExpanded={commentsOpen}
                            onRequireAuth={onOpenAuth}
                            onToggleComments={() =>
                              toggleCardComments('news', item.id, item.engagement)
                            }
                            onSummaryChange={(next) =>
                              handleSummaryChange('news', item.id, next)
                            }
                          />
                          <div className="flex items-center gap-3">
                            {isSuperAdmin && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    entityType: 'news',
                                    id: item.id,
                                    title: item.title,
                                  })
                                }
                                className="inline-flex min-h-[40px] items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-bold text-red-700 hover:bg-red-100"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Eliminar
                              </button>
                            )}
                            <ShareMenu
                              entityType="news"
                              entityId={item.id}
                              title={item.title}
                              summary={item.excerpt}
                              compact
                            />
                            <button
                              type="button"
                              onClick={() => openArticleModal(item)}
                              className="text-xs font-bold text-[#5B21B6] hover:underline"
                            >
                              Ler publicação →
                            </button>
                          </div>
                        </div>

                        {commentsOpen && (
                          <div className="rounded-xl border border-purple-100 bg-[#FAF7FF]/80 p-4">
                            <PublicationFeedbackPanel
                              entityType="news"
                              entityId={item.id}
                              initialSummary={summary}
                              session={session}
                              compact
                              showActionBar={false}
                              onRequireAuth={onOpenAuth}
                              onEngagementUpdated={(next) => {
                                if (next) handleSummaryChange('news', item.id, next);
                              }}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ===================================================================== */}
      {/* EVENTS PAGE                                                           */}
      {/* ===================================================================== */}
      {activePage === 'events' && (
        <section className="mx-auto max-w-[1380px] px-4 py-12 sm:px-6 lg:px-8">
          <div className="border-b border-purple-100 pb-6">
            <h1 className="font-serif text-3xl font-bold text-[#2E1065]">Calendário de Eventos</h1>
            <p className="mt-2 text-sm text-stone-600">
              Encontros comunitários, seminários e sessões abertas com inscrição online.
            </p>
          </div>

          {data.events.length === 0 ? (
            <div className="mt-10 rounded-2xl border border-purple-100 bg-white p-10 text-center text-sm text-stone-600">
              Não existem eventos agendados de momento.
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
              {data.events.map((ev) => {
                const countRegs = ev.registeredCount ?? 0;
                const isFull = ev.maxParticipants !== null && countRegs >= ev.maxParticipants;
                const summary = getSummary('event', ev.id, ev.engagement);
                const commentsOpen = expandedCardCommentsKey === `event:${ev.id}`;
                return (
                  <div
                    key={ev.id}
                    className="flex flex-col justify-between overflow-hidden rounded-2xl border border-purple-100 bg-white shadow-xs"
                  >
                    {ev.imageUrl && (
                      <div className="aspect-[16/9] w-full overflow-hidden bg-purple-50">
                        <InteractivePhoto
                          src={ev.imageUrl}
                          alt={ev.title}
                          caption={`${ev.eventDate} · ${ev.location}`}
                          fallbackTitle={ev.title}
                          onOpenLightbox={setLightboxImage}
                        />
                      </div>
                    )}
                    <div className="flex flex-1 flex-col justify-between p-6 space-y-4">
                      <div>
                        <p className="text-xs font-semibold text-[#5B21B6]">
                          {ev.category} · Estado: {ev.status}
                        </p>
                        <h2 className="mt-2 font-serif text-xl font-bold text-[#2E1065]">
                          {ev.title}
                        </h2>
                        <p className="mt-2 text-sm leading-relaxed text-stone-600">
                          {ev.description}
                        </p>
                        <div className="mt-4 space-y-1.5 text-xs text-stone-700 tabular-nums">
                          <p className="flex items-center gap-2">
                            <Calendar className="h-4 w-4 text-[#5B21B6]" aria-hidden="true" />
                            <span>
                              {ev.eventDate} às {ev.eventTime}
                            </span>
                          </p>
                          <p className="flex items-center gap-2">
                            <MapPin className="h-4 w-4 text-[#5B21B6]" aria-hidden="true" />
                            <span>{ev.location}</span>
                          </p>
                          <p className="flex items-center gap-2">
                            <Users className="h-4 w-4 text-[#5B21B6]" aria-hidden="true" />
                            <span>
                              Inscritas: {countRegs}
                              {ev.maxParticipants ? ` / ${ev.maxParticipants} vagas` : ''}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="space-y-3 pt-4 border-t border-purple-100">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <PublicationActionBar
                            entityType="event"
                            entityId={ev.id}
                            summary={summary}
                            session={session}
                            commentsExpanded={commentsOpen}
                            onRequireAuth={onOpenAuth}
                            onToggleComments={() =>
                              toggleCardComments('event', ev.id, ev.engagement)
                            }
                            onSummaryChange={(next) =>
                              handleSummaryChange('event', ev.id, next)
                            }
                          />

                          <div className="flex items-center gap-2">
                            {isSuperAdmin && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    entityType: 'event',
                                    id: ev.id,
                                    title: ev.title,
                                  })
                                }
                                className="inline-flex min-h-[40px] items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-bold text-red-700 hover:bg-red-100"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Eliminar
                              </button>
                            )}
                            <ShareMenu
                              entityType="event"
                              entityId={ev.id}
                              title={ev.title}
                              summary={`${ev.eventDate} · ${ev.location}`}
                              compact
                            />
                            <button
                              type="button"
                              onClick={() => openEventModal(ev)}
                              className="text-xs font-bold text-[#5B21B6] hover:underline"
                            >
                              Ver detalhes
                            </button>
                            <button
                              type="button"
                              disabled={ev.status === 'Cancelado' || isFull}
                              onClick={() => {
                                setRegisteringEvent(ev);
                                setRegStatus(null);
                                setRegName(session?.user.displayName ?? '');
                                setRegEmail(session?.user.email ?? '');
                              }}
                              className="rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-4 py-2 text-xs font-bold text-white hover:from-[#4C1D95] hover:to-[#3B0764] disabled:bg-stone-300 disabled:text-stone-600"
                            >
                              {ev.status === 'Cancelado'
                                ? 'Evento Cancelado'
                                : isFull
                                  ? 'Lotação Esgotada'
                                  : 'Inscrever-me Online'}
                            </button>
                          </div>
                        </div>

                        {commentsOpen && (
                          <div className="rounded-xl border border-purple-100 bg-[#FAF7FF]/80 p-4">
                            <PublicationFeedbackPanel
                              entityType="event"
                              entityId={ev.id}
                              initialSummary={summary}
                              session={session}
                              compact
                              showActionBar={false}
                              onRequireAuth={onOpenAuth}
                              onEngagementUpdated={(next) => {
                                if (next) handleSummaryChange('event', ev.id, next);
                              }}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ===================================================================== */}
      {/* GALLERY PAGE                                                          */}
      {/* ===================================================================== */}
      {activePage === 'gallery' && (
        <section className="mx-auto max-w-[1380px] px-4 py-12 sm:px-6 lg:px-8">
          <div className="border-b border-purple-100 pb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <div>
              <h1 className="font-serif text-3xl font-bold text-[#2E1065]">Galeria Multimédia</h1>
              <p className="mt-2 text-sm text-stone-600">
                Clique em qualquer fotografia para ampliar. Registos publicados com consentimento verificado.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {galleryCategories.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setGalleryCategory(c)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                    galleryCategory === c
                      ? 'bg-[#5B21B6] text-white'
                      : 'border border-purple-200 bg-white text-[#2E1065]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredGallery.map((item) => (
              <figure
                key={item.id}
                className="overflow-hidden rounded-2xl border border-purple-100 bg-white shadow-xs"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-purple-50">
                  <InteractivePhoto
                    src={item.mediaUrl}
                    alt={item.title}
                    caption={`${item.album} · ${item.caption}`}
                    fallbackTitle={item.title}
                    onOpenLightbox={setLightboxImage}
                  />
                </div>
                <figcaption className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#5B21B6]">
                        {item.album} · {item.category}
                      </p>
                      <p className="mt-1 font-serif text-sm font-bold text-[#2E1065]">{item.title}</p>
                      {item.caption && (
                        <p className="mt-1 text-xs text-stone-600">{item.caption}</p>
                      )}
                    </div>
                    {isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            entityType: 'gallery',
                            id: item.id,
                            title: item.title,
                          })
                        }
                        className="inline-flex shrink-0 items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-700 hover:bg-red-100"
                        title="Eliminar fotografia (Superadministrador)"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Eliminar
                      </button>
                    )}
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* SUPPORTING COMPANIES PAGE ("EMPRESAS QUE APOIAM A ORERA")             */}
      {/* ===================================================================== */}
      {activePage === 'companies' && (
        <section className="mx-auto max-w-[1380px] px-4 py-12 sm:px-6 lg:px-8 space-y-8">
          <div className="border-b border-purple-100 pb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <div>
              <span className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#5B21B6]">
                Reconhecimento Institucional
              </span>
              <h1 className="mt-1 font-serif text-3xl font-bold text-[#2E1065]">
                Empresas que Apoiam a ORERA
              </h1>
              <p className="mt-2 text-sm text-stone-600 max-w-2xl">
                Empresas e organizações oficialmente registadas pela administração pelo seu contributo
                para a protecção, educação e empoderamento das raparigas.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onNavigate('support');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:from-[#4C1D95] hover:to-[#3B0764] whitespace-nowrap shrink-0"
            >
              <HeartHandshake className="h-4 w-4" aria-hidden="true" />
              Como Apoiar a ORERA
            </button>
          </div>

          {(data.supportingCompanies ?? []).length === 0 ? (
            <div className="rounded-2xl border border-purple-100 bg-[#FAF7FF]/60 p-10 text-center space-y-3">
              <Building2 className="mx-auto h-10 w-10 text-[#5B21B6]/50" aria-hidden="true" />
              <h2 className="font-serif text-lg font-bold text-[#2E1065]">
                Lista de Empresas Apoiantes em Actualização
              </h2>
              <p className="mx-auto max-w-lg text-sm text-stone-600">
                Ainda não existem empresas publicadas nesta secção. Apenas organizações reais
                validadas pelo superadministrador da ORERA são exibidas aqui.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('support')}
                className="inline-flex items-center gap-2 rounded-full border border-purple-200 bg-white px-4 py-2 text-xs font-bold text-[#4C1D95] hover:bg-purple-50"
              >
                Consultar modalidades de apoio →
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {(data.supportingCompanies ?? []).map((company) => (
                <div
                  key={company.id}
                  className="rounded-2xl border border-purple-100 bg-white p-6 space-y-4 shadow-xs"
                >
                  <div className="flex items-start gap-4">
                    <div className="h-14 w-14 overflow-hidden rounded-xl border border-purple-100 bg-purple-50 flex items-center justify-center shrink-0">
                      {company.logoUrl ? (
                        <img
                          src={resolveAssetUrl(company.logoUrl)}
                          alt={company.name}
                          className="h-full w-full object-contain p-1.5"
                        />
                      ) : (
                        <Building2 className="h-6 w-6 text-[#5B21B6]" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#5B21B6]">{company.supportType}</p>
                      <h2 className="mt-0.5 font-serif text-lg font-bold text-[#2E1065]">
                        {company.name}
                      </h2>
                    </div>
                  </div>
                  <p className="text-sm leading-relaxed text-stone-600">{company.description}</p>
                  {company.website && (
                    <a
                      href={company.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5B21B6] hover:underline break-all"
                    >
                      <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {company.website}
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ===================================================================== */}
      {/* RESPONSIBLE ENTITIES PAGE ("ENTIDADES RESPONSÁVEIS")                  */}
      {/* ===================================================================== */}
      {activePage === 'entities' && (
        <section className="mx-auto max-w-[1380px] px-4 py-12 sm:px-6 lg:px-8 space-y-8">
          <div className="border-b border-purple-100 pb-6">
            <h1 className="font-serif text-3xl font-bold text-[#2E1065]">
              Entidades Responsáveis da ORERA
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-stone-600">
              Coordenação, liderança institucional e responsáveis pelas diferentes áreas de
              actuação da ORERA — Associação Rede de Raparigas em Acção.
            </p>
          </div>

          {(data.responsibleEntities ?? []).length === 0 ? (
            <div className="rounded-2xl border border-purple-100 bg-[#FAF7FF]/60 p-10 text-center space-y-2">
              <Users className="mx-auto h-10 w-10 text-[#5B21B6]/50" aria-hidden="true" />
              <p className="text-sm text-stone-600">
                Ainda não existem entidades responsáveis publicadas pela administração.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {(data.responsibleEntities ?? []).map((ent) => (
                <button
                  key={ent.id}
                  type="button"
                  onClick={() => setSelectedEntity(ent)}
                  className="text-left rounded-2xl border border-purple-100 bg-white p-6 hover:border-[#7C3AED] transition-colors shadow-xs"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="h-14 w-14 overflow-hidden rounded-full border border-purple-200 bg-purple-100 flex items-center justify-center shrink-0">
                      {ent.photoUrl ? (
                        <img
                          src={resolveAssetUrl(ent.photoUrl)}
                          alt={ent.fullName}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <User className="h-6 w-6 text-[#5B21B6]" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#5B21B6] truncate">{ent.roleTitle}</p>
                      <h2 className="text-base font-bold text-[#2E1065] truncate">
                        {ent.fullName}
                      </h2>
                      {ent.responsibilityArea && (
                        <p className="text-[11px] text-stone-500 truncate">
                          {ent.responsibilityArea}
                        </p>
                      )}
                    </div>
                  </div>
                  <p className="mt-4 text-sm leading-relaxed text-stone-600 line-clamp-3">
                    {ent.biography}
                  </p>
                  <span className="mt-3 inline-block text-xs font-bold text-[#4C1D95] hover:underline">
                    Ver biografia completa →
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ===================================================================== */}
      {/* SUPPORT ORERA PAGE ("APOIAR A ORERA")                                 */}
      {/* ===================================================================== */}
      {activePage === 'support' && (
        <section className="mx-auto max-w-[1380px] px-4 py-12 sm:px-6 lg:px-8 space-y-12">
          <div className="rounded-3xl bg-gradient-to-br from-[#3B0764] via-[#4C1D95] to-[#5B21B6] p-8 sm:p-10 text-white shadow-xl">
            <div className="max-w-3xl space-y-4">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-purple-100">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Solidariedade e Impacto Social
              </span>
              <h1 className="font-serif text-3xl sm:text-4xl font-bold leading-tight">
                {data.supportConfig?.title || 'Apoiar a ORERA'}
              </h1>
              <p className="text-sm sm:text-base leading-relaxed text-purple-100">
                {data.supportConfig?.subtitle ||
                  'Qualquer apoio institucional, material, técnico ou voluntário contribui para ampliar a protecção, educação e dignidade das raparigas e jovens mulheres.'}
              </p>
              <div className="pt-2 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('contact')}
                  className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-bold text-[#4C1D95] hover:bg-purple-50"
                >
                  <Mail className="h-4 w-4" aria-hidden="true" />
                  Contactar a Administração
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('companies')}
                  className="inline-flex items-center gap-2 rounded-full border border-white/40 px-5 py-2.5 text-xs font-bold text-white hover:bg-white/10"
                >
                  <Building2 className="h-4 w-4" aria-hidden="true" />
                  Empresas que Apoiam a ORERA
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-purple-100 bg-white p-6 space-y-2.5 shadow-xs">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-100 text-[#5B21B6]">
                <Building2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="font-serif text-xl font-bold text-[#2E1065]">Apoio Institucional</h2>
              <p className="text-sm leading-relaxed text-stone-600">
                {data.supportConfig?.institutionalText}
              </p>
            </div>

            <div className="rounded-2xl border border-purple-100 bg-white p-6 space-y-2.5 shadow-xs">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-100 text-[#5B21B6]">
                <HeartHandshake className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="font-serif text-xl font-bold text-[#2E1065]">Apoio Material</h2>
              <p className="text-sm leading-relaxed text-stone-600">
                {data.supportConfig?.materialText}
              </p>
            </div>

            <div className="rounded-2xl border border-purple-100 bg-white p-6 space-y-2.5 shadow-xs">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-100 text-[#5B21B6]">
                <Award className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="font-serif text-xl font-bold text-[#2E1065]">
                Apoio Técnico e Formação
              </h2>
              <p className="text-sm leading-relaxed text-stone-600">
                {data.supportConfig?.technicalText}
              </p>
            </div>

            {data.supportConfig?.volunteerEnabled !== false && (
              <div className="rounded-2xl border border-purple-100 bg-white p-6 space-y-2.5 shadow-xs">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-100 text-[#5B21B6]">
                  <Users className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="font-serif text-xl font-bold text-[#2E1065]">
                  Voluntariado e Critérios de Adesão
                </h2>
                <p className="text-sm leading-relaxed text-stone-600">
                  {data.supportConfig?.volunteerText}
                </p>
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-[#5B21B6] hover:underline"
                >
                  Candidatar-me a Voluntária / Membro →
                </button>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-purple-200 bg-[#FAF7FF] p-6 sm:p-8 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <h2 className="font-serif text-xl font-bold text-[#2E1065]">
                Canais Oficiais de Coordenação e Contacto
              </h2>
              <p className="text-sm text-stone-600">
                {data.supportConfig?.contactNote ||
                  'Para formalizar apoios ou obter orientações institucionais, utilize exclusivamente os canais oficiais da ORERA.'}
              </p>
              <div className="pt-2 flex flex-wrap gap-5 text-sm text-[#2E1065] font-medium">
                <span className="inline-flex items-center gap-2">
                  <Mail className="h-4 w-4 text-[#5B21B6]" aria-hidden="true" />
                  {settings?.email || 'associacaoorera.org@gmail.com'}
                </span>
                <span className="inline-flex items-center gap-2">
                  <Phone className="h-4 w-4 text-[#5B21B6]" aria-hidden="true" />
                  {settings?.phone}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('contact')}
              className="rounded-full bg-[#4C1D95] px-6 py-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#3B0764] shrink-0"
            >
              Enviar Proposta de Apoio
            </button>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* CONTACT & PUBLIC DOCUMENTS PAGE                                       */}
      {/* ===================================================================== */}
      {activePage === 'contact' && (
        <section className="mx-auto max-w-[1380px] px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5 space-y-6">
              <div>
                <h1 className="font-serif text-3xl font-bold text-[#2E1065]">
                  Contactos e Documentos
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-stone-600">
                  Canal oficial de comunicação institucional da ORERA. Para situações urgentes de
                  violência, utilize o botão Pedir Socorro para resposta prioritária sem registo.
                </p>
              </div>

              <div className="rounded-2xl border border-purple-100 bg-white p-5 space-y-3 text-sm">
                <p className="flex items-start gap-2.5">
                  <Mail className="mt-0.5 h-4 w-4 text-[#5B21B6]" aria-hidden="true" />
                  <span>{settings?.email || 'associacaoorera.org@gmail.com'}</span>
                </p>
                <p className="flex items-start gap-2.5">
                  <Phone className="mt-0.5 h-4 w-4 text-[#5B21B6]" aria-hidden="true" />
                  <span>{settings?.phone}</span>
                </p>
                <p className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 text-[#5B21B6]" aria-hidden="true" />
                  <span>{settings?.address}</span>
                </p>
              </div>

              <div className="rounded-2xl border border-purple-100 bg-white p-5">
                <h2 className="font-serif text-base font-bold text-[#2E1065]">
                  Documentos Públicos
                </h2>
                <div className="mt-3 divide-y divide-purple-100">
                  {data.documents.map((doc) => (
                    <div key={doc.id} className="py-3">
                      <p className="flex items-center gap-2 text-sm font-semibold text-[#2E1065]">
                        <FileText className="h-4 w-4 text-[#5B21B6]" aria-hidden="true" />
                        <span>{doc.title}</span>
                      </p>
                      <p className="mt-1 text-xs text-stone-600">{doc.description}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              <form
                onSubmit={handleContactSubmit}
                className="rounded-2xl border border-purple-100 bg-[#FAF7FF]/50 p-6 sm:p-8 space-y-4"
              >
                <h2 className="font-serif text-xl font-bold text-[#2E1065]">Enviar Mensagem</h2>
                {contactFeedback && (
                  <div
                    className={`rounded-xl border px-4 py-2.5 text-sm ${
                      contactFeedback.ok
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-red-200 bg-red-50 text-red-800'
                    }`}
                  >
                    {contactFeedback.text}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Nome completo *"
                    className="rounded-xl border border-purple-200 bg-white px-3.5 py-2.5 text-sm"
                  />
                  <input
                    type="email"
                    required
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="Correio electrónico *"
                    className="rounded-xl border border-purple-200 bg-white px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input
                    type="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="Telefone (opcional)"
                    className="rounded-xl border border-purple-200 bg-white px-3.5 py-2.5 text-sm"
                  />
                  <input
                    type="text"
                    required
                    value={contactSubject}
                    onChange={(e) => setContactSubject(e.target.value)}
                    placeholder="Assunto *"
                    className="rounded-xl border border-purple-200 bg-white px-3.5 py-2.5 text-sm"
                  />
                </div>
                <textarea
                  required
                  rows={5}
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  placeholder="Escreva a sua mensagem... *"
                  className="w-full rounded-xl border border-purple-200 bg-white px-3.5 py-2.5 text-sm"
                />
                <button
                  type="submit"
                  disabled={contactLoading}
                  className="rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-6 py-3 text-xs font-bold uppercase tracking-wider text-white hover:from-[#4C1D95] hover:to-[#3B0764] disabled:opacity-60"
                >
                  {contactLoading ? 'A enviar...' : 'Enviar Mensagem'}
                </button>
              </form>
            </div>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* PROJECT DETAIL MODAL                                                  */}
      {/* ===================================================================== */}
      {selectedProject && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E103C]/60 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="my-auto w-full max-w-2xl rounded-2xl bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-purple-100 px-6 py-4">
              <div>
                <p className="text-xs font-semibold text-[#5B21B6]">
                  {selectedProject.category} · {selectedProject.status}
                </p>
                <h3 className="font-serif text-lg font-bold text-[#2E1065]">
                  {selectedProject.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProject(null)}
                className="rounded-full p-1.5 text-stone-500 hover:bg-purple-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-5 max-h-[78vh] overflow-y-auto text-sm text-stone-700">
              {selectedProject.imageUrl && (
                <div className="aspect-[16/9] w-full overflow-hidden rounded-xl bg-purple-50">
                  <InteractivePhoto
                    src={selectedProject.imageUrl}
                    alt={selectedProject.title}
                    caption={`${selectedProject.category} · ${selectedProject.location}`}
                    fallbackTitle={selectedProject.title}
                    onOpenLightbox={setLightboxImage}
                  />
                </div>
              )}

              {/* Social & Link Sharing */}
              <ShareMenu
                entityType="project"
                entityId={selectedProject.id}
                title={selectedProject.title}
                summary={selectedProject.description}
              />

              {/* Prominent Star Likes, Views & Comments at visible top/body of modal */}
              <PublicationFeedbackPanel
                entityType="project"
                entityId={selectedProject.id}
                initialSummary={getSummary(
                  'project',
                  selectedProject.id,
                  selectedProject.engagement,
                )}
                session={session}
                onRequireAuth={onOpenAuth}
                onEngagementUpdated={(next) => {
                  if (next) handleSummaryChange('project', selectedProject.id, next);
                }}
              />

              <p className="leading-relaxed border-t border-purple-100 pt-4">
                {selectedProject.description}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-purple-100 bg-[#FAF7FF] p-4 text-xs">
                <div>
                  <span className="font-bold text-[#2E1065]">Localização:</span>{' '}
                  {selectedProject.location}
                </div>
                <div>
                  <span className="font-bold text-[#2E1065]">Público-alvo:</span>{' '}
                  {selectedProject.targetAudience}
                </div>
                <div>
                  <span className="font-bold text-[#2E1065]">Responsável:</span>{' '}
                  {selectedProject.responsibleName}
                </div>
                <div>
                  <span className="font-bold text-[#2E1065]">Cronograma:</span>{' '}
                  {selectedProject.startDate}
                  {selectedProject.endDate ? ` até ${selectedProject.endDate}` : ''}
                </div>
              </div>
              <div>
                <h4 className="font-bold text-[#2E1065]">Objectivos</h4>
                <p className="mt-1 leading-relaxed">{selectedProject.objectives}</p>
              </div>
              {selectedProject.indicators && (
                <div>
                  <h4 className="font-bold text-[#2E1065]">Indicadores</h4>
                  <p className="mt-1 leading-relaxed">{selectedProject.indicators}</p>
                </div>
              )}
              {selectedProject.results && (
                <div>
                  <h4 className="font-bold text-[#2E1065]">Resultados Publicados</h4>
                  <p className="mt-1 leading-relaxed">{selectedProject.results}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* NEWS ARTICLE READER MODAL                                             */}
      {/* ===================================================================== */}
      {selectedArticle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E103C]/60 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="my-auto w-full max-w-2xl rounded-2xl bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-purple-100 px-6 py-4">
              <p className="text-xs font-semibold text-[#5B21B6]">
                {selectedArticle.category} · {selectedArticle.publishedAt} ·{' '}
                {selectedArticle.authorName}
              </p>
              <button
                type="button"
                onClick={() => setSelectedArticle(null)}
                className="rounded-full p-1.5 text-stone-500 hover:bg-purple-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-5 max-h-[78vh] overflow-y-auto">
              <h2 className="font-serif text-2xl font-bold text-[#2E1065]">
                {selectedArticle.title}
              </h2>
              {selectedArticle.coverImage && (
                <div className="aspect-[16/9] w-full overflow-hidden rounded-xl bg-purple-50">
                  <InteractivePhoto
                    src={selectedArticle.coverImage}
                    alt={selectedArticle.title}
                    caption={`${selectedArticle.category} · ${selectedArticle.publishedAt}`}
                    fallbackTitle={selectedArticle.title}
                    onOpenLightbox={setLightboxImage}
                  />
                </div>
              )}

              <ShareMenu
                entityType="news"
                entityId={selectedArticle.id}
                title={selectedArticle.title}
                summary={selectedArticle.excerpt}
              />

              {/* Prominent Star Likes, Views & Comments at visible top/body of modal */}
              <PublicationFeedbackPanel
                entityType="news"
                entityId={selectedArticle.id}
                initialSummary={getSummary('news', selectedArticle.id, selectedArticle.engagement)}
                session={session}
                onRequireAuth={onOpenAuth}
                onEngagementUpdated={(next) => {
                  if (next) handleSummaryChange('news', selectedArticle.id, next);
                }}
              />

              {selectedArticle.content && (
                <div className="space-y-4 border-t border-purple-100 pt-4 text-base leading-relaxed text-stone-700 whitespace-pre-line">
                  {selectedArticle.content}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* EVENT DISCUSSION & STAR LIKE MODAL                                    */}
      {/* ===================================================================== */}
      {selectedEventFeedback && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E103C]/60 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="my-auto w-full max-w-2xl rounded-2xl bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-purple-100 px-6 py-4">
              <div>
                <p className="text-xs font-semibold text-[#5B21B6]">
                  {selectedEventFeedback.category} · {selectedEventFeedback.eventDate} às{' '}
                  {selectedEventFeedback.eventTime}
                </p>
                <h3 className="font-serif text-lg font-bold text-[#2E1065]">
                  {selectedEventFeedback.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEventFeedback(null)}
                className="rounded-full p-1.5 text-stone-500 hover:bg-purple-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-5 max-h-[78vh] overflow-y-auto">
              {selectedEventFeedback.imageUrl && (
                <div className="aspect-[16/9] w-full overflow-hidden rounded-xl bg-purple-50">
                  <InteractivePhoto
                    src={selectedEventFeedback.imageUrl}
                    alt={selectedEventFeedback.title}
                    caption={`${selectedEventFeedback.eventDate} · ${selectedEventFeedback.location}`}
                    fallbackTitle={selectedEventFeedback.title}
                    onOpenLightbox={setLightboxImage}
                  />
                </div>
              )}
              <p className="text-sm leading-relaxed text-stone-600">
                {selectedEventFeedback.description}
              </p>
              <ShareMenu
                entityType="event"
                entityId={selectedEventFeedback.id}
                title={selectedEventFeedback.title}
                summary={`${selectedEventFeedback.eventDate} · ${selectedEventFeedback.location}`}
              />
              <PublicationFeedbackPanel
                entityType="event"
                entityId={selectedEventFeedback.id}
                initialSummary={getSummary(
                  'event',
                  selectedEventFeedback.id,
                  selectedEventFeedback.engagement,
                )}
                session={session}
                onRequireAuth={onOpenAuth}
                onEngagementUpdated={(next) => {
                  if (next) handleSummaryChange('event', selectedEventFeedback.id, next);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* EVENT ONLINE REGISTRATION MODAL                                       */}
      {/* ===================================================================== */}
      {registeringEvent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E103C]/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-serif text-lg font-bold text-[#2E1065]">
                  Inscrição no Evento
                </h3>
                <p className="mt-1 text-xs text-stone-500">{registeringEvent.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setRegisteringEvent(null)}
                className="rounded-full p-1 text-stone-500 hover:bg-purple-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {regStatus?.ok ? (
              <div className="mt-5 space-y-4">
                <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                  <span>{regStatus.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setRegisteringEvent(null)}
                  className="w-full rounded-full bg-[#4C1D95] py-2.5 text-sm font-semibold text-white"
                >
                  Concluir
                </button>
              </div>
            ) : (
              <form onSubmit={handleEventRegister} className="mt-4 space-y-3">
                {regStatus && (
                  <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                    {regStatus.text}
                  </p>
                )}
                <input
                  type="text"
                  required
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="Nome completo *"
                  className="w-full rounded-xl border border-purple-200 px-3.5 py-2.5 text-sm"
                />
                <input
                  type="email"
                  required
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="Correio electrónico *"
                  className="w-full rounded-xl border border-purple-200 px-3.5 py-2.5 text-sm"
                />
                <input
                  type="tel"
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  placeholder="Telemóvel (opcional)"
                  className="w-full rounded-xl border border-purple-200 px-3.5 py-2.5 text-sm"
                />
                <button
                  type="submit"
                  disabled={regLoading}
                  className="w-full rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] py-2.5 text-sm font-semibold text-white hover:from-[#4C1D95] hover:to-[#3B0764] disabled:opacity-60"
                >
                  {regLoading ? 'A registar...' : 'Confirmar Inscrição'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {selectedEntity && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E103C]/65 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="my-auto w-full max-w-lg rounded-2xl bg-white shadow-2xl overflow-hidden border border-purple-100">
            <div className="flex items-center justify-between border-b border-purple-100 px-6 py-4 bg-[#FAF7FF]">
              <div>
                <p className="text-xs font-bold text-[#5B21B6]">{selectedEntity.roleTitle}</p>
                <h3 className="font-serif text-lg font-bold text-[#2E1065]">
                  {selectedEntity.fullName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEntity(null)}
                className="rounded-full p-1.5 text-stone-500 hover:bg-purple-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex items-center gap-4">
                <div className="h-20 w-20 overflow-hidden rounded-full border-2 border-purple-200 bg-purple-100 flex items-center justify-center shrink-0">
                  {selectedEntity.photoUrl ? (
                    <img
                      src={resolveAssetUrl(selectedEntity.photoUrl)}
                      alt={selectedEntity.fullName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <User className="h-8 w-8 text-[#5B21B6]" aria-hidden="true" />
                  )}
                </div>
                <div>
                  <p className="text-xs text-stone-500">Área de Responsabilidade</p>
                  <p className="text-sm font-bold text-[#2E1065]">
                    {selectedEntity.responsibilityArea || 'Direcção Institucional'}
                  </p>
                </div>
              </div>
              <div className="rounded-xl border border-purple-100 bg-[#FAF7FF]/60 p-4 text-sm leading-relaxed text-stone-700 whitespace-pre-line">
                {selectedEntity.biography}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Superadmin Publication Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E103C]/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="public-delete-confirm-title"
        >
          <div className="w-full max-w-md rounded-3xl border border-red-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <h3
                id="public-delete-confirm-title"
                className="font-serif text-lg font-bold text-[#2E1065]"
              >
                Eliminar Publicação
              </h3>
              <button
                type="button"
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteError(null);
                }}
                disabled={deleteLoading}
                className="flex h-9 w-9 items-center justify-center rounded-full text-stone-500 hover:bg-purple-50"
                aria-label="Cancelar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-stone-700">
              Tem a certeza de que pretende eliminar permanentemente{' '}
              <strong className="text-[#2E1065]">&ldquo;{deleteTarget.title}&rdquo;</strong>? Esta
              acção removerá o conteúdo, comentários e avaliações associadas.
            </p>
            {deleteError && (
              <pre
                role="alert"
                className="mt-3 whitespace-pre-wrap break-words rounded-xl border border-rose-300 bg-rose-50 p-3 font-mono text-[11px] leading-relaxed text-rose-950"
              >
                {deleteError}
              </pre>
            )}
            <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteError(null);
                }}
                disabled={deleteLoading}
                className="min-h-[44px] rounded-full border border-purple-200 bg-white px-5 py-2.5 text-xs font-bold text-[#4C1D95] hover:bg-purple-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmSuperadminDelete}
                disabled={deleteLoading}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-red-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>{deleteLoading ? 'A eliminar...' : 'Confirmar Eliminação'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Feed-End App Installation Instructions Modal */}
      {showAppGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E103C]/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-3xl border border-purple-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <img
                  src={resolveAssetUrl('assets/aistudio/IMG_20261217_165149_ee4e5934.jpg')}
                  alt="ORERA"
                  className="h-11 w-11 rounded-xl border border-purple-100 object-contain"
                />
                <h3 className="font-serif text-lg font-bold text-[#2E1065]">
                  Instalar Aplicação ORERA
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAppGuide(false)}
                className="flex h-10 w-10 items-center justify-center rounded-full text-stone-500 hover:bg-purple-50"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5 rounded-2xl border border-purple-100 bg-[#FAF7FF] p-4 text-xs sm:text-sm text-stone-700">
              {isIOS ? (
                <ol className="list-decimal space-y-1.5 pl-5">
                  <li>
                    Toque no botão <strong>Partilhar</strong> no Safari.
                  </li>
                  <li>
                    Seleccione <strong>Adicionar ao Ecrã Principal</strong>.
                  </li>
                  <li>
                    Confirme em <strong>Adicionar</strong> e abra o ícone ORERA.
                  </li>
                </ol>
              ) : (
                <ol className="list-decimal space-y-1.5 pl-5">
                  <li>
                    Abra o menu do navegador (<strong>⋮</strong>) ou o ícone de instalação na barra.
                  </li>
                  <li>
                    Seleccione <strong>Instalar aplicação</strong> ou{' '}
                    <strong>Adicionar ao ecrã inicial</strong>.
                  </li>
                  <li>Confirme para abrir a aplicação ORERA directamente no dispositivo.</li>
                </ol>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowAppGuide(false)}
              className="mt-5 min-h-[44px] w-full rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-5 py-3 text-sm font-bold text-white"
            >
              Entendido
            </button>
          </div>
        </div>
      )}

      <ImageLightbox image={lightboxImage} onClose={() => setLightboxImage(null)} />
    </div>
  );
};
