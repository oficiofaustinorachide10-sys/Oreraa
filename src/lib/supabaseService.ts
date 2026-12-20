import { ensureSupabaseClient, getSupabaseClient } from './supabase';
import {
  deleteMediaFromSupabaseStorage,
  formatSupabaseError,
  ORERA_MEDIA_BUCKET,
  type DiagnosticInfo,
} from './supabaseMedia';
import type {
  ActivityItem,
  AnnouncementItem,
  AppRole,
  ChatGroupItem,
  ChatGroupMemberItem,
  ChatMessageItem,
  ContentRevisionItem,
  DocumentItem,
  EmailLogItem,
  EventItem,
  GalleryItem,
  HeroSlideItem,
  ModerationCaseItem,
  NewsItem,
  NotificationItem,
  OrganizationSettings,
  PartnerItem,
  ProjectItem,
  PublicBootstrapData,
  PublicUserProfile,
  PublicationComment,
  PublicationSummary,
  ResponsibleEntity,
  SupportConfig,
  SupportingCompany,
} from '../types/orera';

export interface ServiceResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
  diagnostic?: DiagnosticInfo;
  warnings?: DiagnosticInfo[];
}

export interface AdminOverviewData {
  kpis: {
    totalMembers: number;
    pendingMembers: number;
    totalPartners: number;
    pendingPartners: number;
    activeProjects: number;
    completedProjects: number;
    totalEvents: number;
    totalRegistrations: number;
    totalNews: number;
    openSosCount: number;
    unreadContacts: number;
  };
  charts: {
    projectsByStatus: Array<{ label: string; value: number }>;
    sosByStatus: Array<{ label: string; value: number }>;
  };
}

export interface AdminUserRecord {
  id: number;
  uid: string;
  displayName: string;
  email: string;
  role: string;
  profileCompleted: boolean;
  createdAt: string;
}

export interface AdminSosRecord {
  id: number;
  referenceCode: string;
  urgency: string;
  reporterName: string | null;
  phone: string;
  location: string | null;
  violenceType: string;
  description: string;
  status: string;
  assignedTo: string | null;
  confidentialNotes: string | null;
  createdAt: string;
}

export interface AdminMemberRecord {
  membershipId: number;
  userId: number;
  userUid: string;
  displayName: string;
  email: string;
  phone: string | null;
  avatarUrl?: string | null;
  province?: string | null;
  district?: string | null;
  bio?: string | null;
  photoConsent?: boolean;
  isMinor?: boolean;
  guardianConsent?: boolean;
  role: string;
  memberType: string;
  status: string;
  motivation: string | null;
  skills?: string | null;
  createdAt?: string;
  cardNumber: string | null;
  cardStatus: string | null;
  cardExpiresAt?: string | null;
}

export interface AdminMonitoringData {
  users: Array<{
    id: number;
    displayName: string;
    email: string;
    role: string;
    profileCompleted: boolean;
    notificationPermissionStatus: string;
    welcomeEmailSent: boolean;
    chatRestrictedUntil: string | null;
    createdAt: string;
  }>;
  publications: {
    news: Array<{
      id: number;
      title: string;
      category: string;
      authorName?: string;
      publishedAt: string;
      status: string;
      sourceTable?: 'news' | 'publications';
      createdAt?: string;
    }>;
    projects: Array<{
      id: number;
      title: string;
      category: string;
      status: string;
      location: string;
      responsibleName?: string;
      createdAt?: string;
    }>;
    events: Array<{
      id: number;
      title: string;
      eventDate: string;
      status: string;
      location: string;
      createdAt?: string;
    }>;
    activities: Array<{
      id: number;
      title: string;
      activityDate: string;
      location: string;
      status: string;
      createdAt?: string;
    }>;
    announcements: Array<{
      id: number;
      title: string;
      audience: string;
      createdAt?: string;
    }>;
    gallery: Array<{
      id: number;
      title: string;
      album: string;
      category: string;
      createdAt?: string;
    }>;
    views: Array<{ entityType: string; entityId: number; viewsCount: number }>;
  };
  comments: Array<{
    id: number;
    entityType: string;
    entityId: number;
    authorName: string;
    content: string;
    status?: string;
    editedAt?: string | null;
    createdAt: string;
  }>;
  stars: Array<{
    id: number;
    entityType: string;
    entityId: number;
    userId: number;
    userName: string;
    userEmail: string;
    rating: number;
    updatedAt: string;
  }>;
  revisions: ContentRevisionItem[];
  auditLogs: Array<{
    id: number;
    actorEmail: string;
    actorRole: string;
    action: string;
    entityType: string;
    details: string | null;
    createdAt: string;
  }>;
}

export interface AdminModerationData {
  cases: ModerationCaseItem[];
  reports: Array<{
    id: number;
    messageId: number;
    reporterId: number;
    reporterName: string;
    messageContent: string;
    reason: string;
    status: string;
    createdAt: string;
  }>;
  groups: ChatGroupItem[];
  recentMessages: Array<{
    id: number;
    groupId: number;
    senderId: number;
    senderName: string;
    content: string;
    moderationStatus: string;
    isHidden: boolean;
    createdAt: string;
  }>;
}

export interface AdminCommunicationsData {
  contacts: Array<{
    id: number;
    name: string;
    email: string;
    subject: string;
    message: string;
    status: string;
  }>;
  suggestions: Array<{
    id: number;
    category: string;
    title: string;
    description: string;
    status: string;
  }>;
  internalMessages: Array<{
    id: number;
    subject: string;
    body: string;
    senderName: string;
    senderEmail: string;
  }>;
  auditLogs: Array<{
    id: number;
    actorEmail: string;
    actorRole: string;
    action: string;
    entityType: string;
    details: string | null;
    createdAt: string;
  }>;
}

export interface MemberDashboardData {
  isApprovedMember: boolean;
  activities: ActivityItem[];
  events: EventItem[];
  documents: DocumentItem[];
  notifications: NotificationItem[];
  messages: Array<{
    id: number;
    recipientRole: string;
    subject: string;
    body: string;
    createdAt: string;
  }>;
  suggestions: Array<{
    id: number;
    category: string;
    title: string;
    description: string;
    status: string;
    createdAt: string;
  }>;
  supportRequests: Array<{
    id: number;
    referenceCode: string;
    violenceType: string;
    urgency: string;
    status: string;
    createdAt: string;
  }>;
  announcements: AnnouncementItem[];
}

export interface PartnerDashboardData {
  partner: PartnerItem | null;
  collaborativeProjects: ProjectItem[];
  institutionalProjects: ProjectItem[];
  documents: DocumentItem[];
  announcements: AnnouncementItem[];
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function numericIdFromString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) || 1;
}

function slugifyText(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || `orera-${Date.now()}`
  );
}

function extractStoragePathFromPublicUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const marker = `/storage/v1/object/public/${ORERA_MEDIA_BUCKET}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  const path = url.slice(idx + marker.length).split('?')[0];
  return path ? decodeURIComponent(path) : null;
}

async function getSbOrError(stage: string, table?: string) {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) {
    const diagnostic: DiagnosticInfo = {
      stage,
      table,
      code: 'SUPABASE_UNAVAILABLE',
      message: 'Cliente Supabase não inicializado. Verifique VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.',
      timestamp: new Date().toISOString(),
    };
    return { sb: null, diagnostic };
  }
  return { sb, diagnostic: null };
}

async function ensureAuthUserId(sb: NonNullable<ReturnType<typeof getSupabaseClient>>, stage: string, table?: string) {
  const { data } = await sb.auth.getSession().catch(() => ({ data: { session: null } }));
  const user = data?.session?.user;
  if (!user?.id) {
    const diagnostic: DiagnosticInfo = {
      stage,
      table,
      code: 'AUTH_MISSING',
      message: 'É necessário iniciar sessão com uma conta autorizada para executar esta acção.',
      hint: 'Inicie sessão novamente através do botão Google.',
      timestamp: new Date().toISOString(),
    };
    return { user: null, diagnostic };
  }
  return { user, diagnostic: null };
}

function mapDiagnostic(
  error: unknown,
  stage: string,
  table: string,
  fallbackMessage: string,
): DiagnosticInfo {
  return formatSupabaseError(error, {
    stage,
    table,
    endpoint: `rest/v1/${table.replace(/^public\./, '')}`,
    fallbackMessage,
  });
}

function mapSettingsRow(row: Record<string, unknown>): OrganizationSettings {
  return {
    id: Number(row.id ?? 1),
    key: String(row.key ?? 'default'),
    name: String(row.name ?? 'Associação Rede de Raparigas em Acção'),
    acronym: String(row.acronym ?? 'ORERA'),
    tagline: String(row.tagline ?? 'Protecção, dignidade e oportunidades para cada rapariga'),
    history: String(row.history ?? ''),
    whoWeAre: String(row.who_we_are ?? ''),
    mission: String(row.mission ?? ''),
    vision: String(row.vision ?? ''),
    valuesText: String(row.values_text ?? ''),
    objectives: String(row.objectives ?? ''),
    orgStructure: String(row.org_structure ?? ''),
    leadershipJson: Array.isArray(row.leadership_json)
      ? (row.leadership_json as OrganizationSettings['leadershipJson'])
      : [],
    email: String(row.email ?? 'contacto@orera.org'),
    phone: String(row.phone ?? ''),
    emergencyPhone: String(row.emergency_phone ?? ''),
    address: String(row.address ?? ''),
    socialLinksJson:
      typeof row.social_links_json === 'object' && row.social_links_json !== null
        ? (row.social_links_json as OrganizationSettings['socialLinksJson'])
        : {},
    supportConfigJson:
      typeof row.support_config_json === 'object' && row.support_config_json !== null
        ? (row.support_config_json as SupportConfig)
        : null,
    footerNote: String(row.footer_note ?? ''),
  };
}

function mapProjectRow(row: Record<string, unknown>, engagement?: PublicationSummary): ProjectItem {
  return {
    id: Number(row.id),
    title: String(row.title ?? ''),
    slug: String(row.slug ?? slugifyText(String(row.title ?? 'projecto'))),
    category: String(row.category ?? 'Geral'),
    description: String(row.description ?? ''),
    objectives: String(row.objectives ?? ''),
    location: String(row.location ?? 'Moçambique'),
    targetAudience: String(row.target_audience ?? 'Comunidade e raparigas'),
    responsibleName: String(row.responsible_name ?? 'ORERA'),
    teamSummary: row.team_summary ? String(row.team_summary) : null,
    budget: row.budget ? String(row.budget) : null,
    status: String(row.status ?? 'Planeado'),
    startDate: String(row.start_date ?? String(row.created_at ?? '').slice(0, 10)),
    endDate: row.end_date ? String(row.end_date) : null,
    indicators: row.indicators ? String(row.indicators) : null,
    results: row.results ? String(row.results) : null,
    imageUrl: row.image_url ? String(row.image_url) : null,
    partnerId: row.partner_id ? Number(row.partner_id) : null,
    isDemo: Boolean(row.is_demo),
    createdAt: row.created_at ? String(row.created_at) : undefined,
    engagement,
  };
}

function mapNewsRow(row: Record<string, unknown>, engagement?: PublicationSummary): NewsItem {
  const createdAt = row.created_at ? String(row.created_at) : new Date().toISOString();
  return {
    id: Number(row.id),
    title: String(row.title ?? ''),
    slug: String(row.slug ?? slugifyText(String(row.title ?? 'noticia'))),
    category: String(row.category ?? 'Institucional'),
    excerpt: String(row.excerpt ?? ''),
    content: String(row.content ?? ''),
    coverImage: row.cover_image ? String(row.cover_image) : null,
    authorName: String(row.author_name ?? 'ORERA'),
    publishedAt: String(row.published_at || createdAt.slice(0, 10)),
    status: String(row.status ?? 'Publicado'),
    isDemo: Boolean(row.is_demo),
    createdAt,
    engagement,
  };
}

function mapPublicationRowToNews(row: Record<string, unknown>, engagement?: PublicationSummary): NewsItem {
  const createdAt = row.created_at ? String(row.created_at) : new Date().toISOString();
  const content = String(row.content ?? '').trim();
  const imageUrl = row.image_url ? String(row.image_url).trim() : '';
  const inferredMode = imageUrl && !content ? 'photo' : imageUrl ? 'text_photo' : 'text';
  const mode = String(row.mode ?? inferredMode);
  const title =
    String(row.title ?? '').trim() ||
    (content ? content.slice(0, 100) : imageUrl ? 'Fotografia ORERA' : 'Publicação ORERA');
  return {
    id: Number(row.id),
    title,
    slug: `pub-${Number(row.id)}`,
    category: mode === 'photo' ? 'Fotografia' : String(row.category ?? 'Comunidade'),
    excerpt: mode === 'photo' && !content ? '' : content.slice(0, 220),
    content: mode === 'photo' && !content ? '' : content,
    coverImage: imageUrl || null,
    authorName: String(row.author_name ?? 'ORERA'),
    publishedAt: createdAt.slice(0, 10),
    status: 'Publicado',
    isDemo: false,
    createdAt,
    engagement,
  };
}

function mapEventRow(row: Record<string, unknown>, engagement?: PublicationSummary, registeredCount = 0): EventItem {
  return {
    id: Number(row.id),
    title: String(row.title ?? ''),
    description: String(row.description ?? ''),
    category: String(row.category ?? 'Evento'),
    eventDate: String(row.event_date ?? ''),
    eventTime: String(row.event_time ?? ''),
    location: String(row.location ?? ''),
    maxParticipants: row.max_participants ? Number(row.max_participants) : null,
    status: String(row.status ?? 'Publicado'),
    imageUrl: row.image_url ? String(row.image_url) : null,
    registeredCount,
    isDemo: Boolean(row.is_demo),
    createdAt: row.created_at ? String(row.created_at) : undefined,
    engagement,
  };
}

function mapGalleryRow(row: Record<string, unknown>): GalleryItem {
  return {
    id: Number(row.id),
    title: String(row.title ?? ''),
    album: String(row.album ?? 'Acções Comunitárias'),
    category: String(row.category ?? 'Comunidade'),
    mediaType: String(row.media_type ?? 'image'),
    mediaUrl: String(row.media_url ?? ''),
    caption: String(row.caption ?? ''),
    hasConsent: row.has_consent !== false,
    isDemo: Boolean(row.is_demo),
    createdAt: row.created_at ? String(row.created_at) : undefined,
  };
}

function mapBannerRowToHeroSlide(row: Record<string, unknown>): HeroSlideItem {
  const image = String(row.image_url ?? '');
  const activeFlag =
    row.active !== undefined
      ? row.active !== false
      : row.is_active !== undefined
        ? row.is_active !== false
        : true;
  return {
    id: Number(row.id),
    image,
    alt: String(row.title ?? 'Banner ORERA'),
    caption: String(row.caption ?? ''),
    mediaType: String(row.mode ?? (image ? 'text_photo' : 'text')),
    isActive: activeFlag,
    storagePath: String(row.storage_path ?? ''),
    createdAt: row.created_at ? String(row.created_at) : undefined,
  };
}

function mapActivityRow(row: Record<string, unknown>): ActivityItem {
  return {
    id: Number(row.id),
    projectId: row.project_id ? Number(row.project_id) : null,
    title: String(row.title ?? ''),
    description: String(row.description ?? ''),
    activityDate: String(row.activity_date ?? ''),
    location: String(row.location ?? 'Sede ORERA'),
    participantsCount: Number(row.participants_count ?? 0),
    status: String(row.status ?? 'Realizada'),
    isDemo: Boolean(row.is_demo),
    createdAt: row.created_at ? String(row.created_at) : undefined,
  };
}

function mapDocumentRow(row: Record<string, unknown>): DocumentItem {
  return {
    id: Number(row.id),
    title: String(row.title ?? ''),
    category: String(row.category ?? 'Documento'),
    description: String(row.description ?? ''),
    visibility: String(row.visibility ?? 'publico'),
    fileUrl: row.file_url ? String(row.file_url) : null,
    contentSummary: row.content_summary ? String(row.content_summary) : null,
    isDemo: Boolean(row.is_demo),
  };
}

function mapAnnouncementRow(row: Record<string, unknown>): AnnouncementItem {
  return {
    id: Number(row.id),
    title: String(row.title ?? ''),
    content: String(row.content ?? ''),
    audience: String(row.audience ?? 'todos'),
    priority: String(row.priority ?? 'normal'),
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapPartnerRow(row: Record<string, unknown>): PartnerItem {
  return {
    id: Number(row.id),
    organizationName: String(row.organization_name ?? ''),
    sector: String(row.sector ?? ''),
    description: String(row.description ?? ''),
    logoUrl: row.logo_url ? String(row.logo_url) : null,
    website: row.website ? String(row.website) : null,
    contactEmail: row.contact_email ? String(row.contact_email) : undefined,
    contactPhone: row.contact_phone ? String(row.contact_phone) : null,
    status: String(row.status ?? 'ativo'),
    isDemo: Boolean(row.is_demo),
  };
}

function mapSupportingCompanyRow(row: Record<string, unknown>): SupportingCompany {
  return {
    id: Number(row.id),
    name: String(row.name ?? ''),
    logoUrl: row.logo_url ? String(row.logo_url) : null,
    description: String(row.description ?? ''),
    website: row.website ? String(row.website) : null,
    supportType: String(row.support_type ?? 'Apoio Institucional'),
    isActive: row.is_active !== false,
    createdAt: row.created_at ? String(row.created_at) : undefined,
  };
}

function mapResponsibleEntityRow(row: Record<string, unknown>): ResponsibleEntity {
  return {
    id: Number(row.id),
    photoUrl: row.photo_url ? String(row.photo_url) : null,
    fullName: String(row.full_name ?? ''),
    roleTitle: String(row.role_title ?? ''),
    biography: String(row.biography ?? ''),
    responsibilityArea: String(row.responsibility_area ?? ''),
    displayOrder: Number(row.display_order ?? 1),
    isActive: row.is_active !== false,
    createdAt: row.created_at ? String(row.created_at) : undefined,
  };
}

function mapNotificationRow(row: Record<string, unknown>): NotificationItem {
  return {
    id: Number(row.id),
    title: String(row.title ?? ''),
    message: String(row.message ?? ''),
    type: String(row.type ?? 'geral'),
    targetType: row.target_type ? String(row.target_type) : null,
    targetId: row.target_id ? Number(row.target_id) : null,
    isRead: Boolean(row.is_read),
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

async function logAuditSafe(
  actorId: string | null,
  actorEmail: string,
  actorRole: string,
  action: string,
  entityType: string,
  entityId?: string | number | null,
  details?: string,
): Promise<void> {
  try {
    const sb = getSupabaseClient();
    if (!sb) return;
    await sb.from('admin_audit_logs').insert({
      actor_id: actorId,
      actor_email: actorEmail,
      actor_role: actorRole,
      action,
      entity_type: entityType,
      entity_id: entityId !== undefined && entityId !== null ? String(entityId) : null,
      details: details || null,
    });
  } catch {
    // Audit logging is best-effort and never blocks the main mutation
  }
}

// =========================================================================
// 1. Public Portal Bootstrap (Direct Supabase Reads)
// =========================================================================
export async function loadPublicBootstrapFromSupabase(
  fallback: PublicBootstrapData,
): Promise<ServiceResult<PublicBootstrapData>> {
  const { sb, diagnostic } = await getSbOrError('Carregar portal público');
  if (!sb) return { ok: false, data: fallback, error: diagnostic?.message, diagnostic };

  const warnings: DiagnosticInfo[] = [];

  const [
    settingsRes,
    projectsRes,
    newsRes,
    publicationsRes,
    eventsRes,
    activitiesRes,
    galleryRes,
    bannersRes,
    docsRes,
    annRes,
    partnersRes,
    companiesRes,
    entitiesRes,
    membersCountRes,
  ] = await Promise.all([
    sb.from('organization_settings').select('*').eq('key', 'default').maybeSingle(),
    sb.from('projects').select('*').order('created_at', { ascending: false }).limit(60),
    sb.from('news').select('*').order('created_at', { ascending: false }).limit(60),
    sb
      .from('publications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(60),
    sb.from('events').select('*').order('created_at', { ascending: false }).limit(60),
    sb.from('activities').select('*').order('created_at', { ascending: false }).limit(60),
    sb.from('gallery').select('*').order('created_at', { ascending: false }).limit(80),
    sb
      .from('banners')
      .select('*')
      .order('display_order', { ascending: true })
      .order('id', { ascending: true }),
    sb.from('documents').select('*').eq('visibility', 'publico').order('created_at', { ascending: false }),
    sb.from('announcements').select('*').order('created_at', { ascending: false }).limit(40),
    sb.from('partners').select('*').order('id', { ascending: true }),
    sb.from('supporting_companies').select('*').eq('is_active', true).order('id', { ascending: true }),
    sb.from('responsible_entities').select('*').eq('is_active', true).order('display_order', { ascending: true }),
    sb.from('profiles').select('id', { count: 'exact', head: true }).eq('profile_completed', true),
  ]);

  const recordIfErr = (err: unknown, table: string) => {
    if (err) {
      warnings.push(mapDiagnostic(err, 'Carregar portal público', table, `Falha ao ler ${table}.`));
    }
  };

  recordIfErr(settingsRes.error, 'public.organization_settings');
  recordIfErr(projectsRes.error, 'public.projects');
  recordIfErr(newsRes.error, 'public.news');
  recordIfErr(publicationsRes.error, 'public.publications');
  recordIfErr(eventsRes.error, 'public.events');
  recordIfErr(activitiesRes.error, 'public.activities');
  recordIfErr(galleryRes.error, 'public.gallery');
  recordIfErr(bannersRes.error, 'public.banners');
  recordIfErr(docsRes.error, 'public.documents');
  recordIfErr(annRes.error, 'public.announcements');
  recordIfErr(partnersRes.error, 'public.partners');
  recordIfErr(companiesRes.error, 'public.supporting_companies');
  recordIfErr(entitiesRes.error, 'public.responsible_entities');

  const settings =
    !settingsRes.error && settingsRes.data
      ? mapSettingsRow(settingsRes.data as Record<string, unknown>)
      : fallback.settings;

  const projects =
    !projectsRes.error && projectsRes.data && projectsRes.data.length > 0
      ? (projectsRes.data as Record<string, unknown>[]).map((r) => mapProjectRow(r))
      : !projectsRes.error
        ? []
        : fallback.projects;

  const newsFromTable =
    !newsRes.error && newsRes.data
      ? (newsRes.data as Record<string, unknown>[]).map((r) => mapNewsRow(r))
      : [];
  const newsFromPublications =
    !publicationsRes.error && publicationsRes.data
      ? (publicationsRes.data as Record<string, unknown>[])
          .filter((r) => !r.status || String(r.status) === 'publicado')
          .map((r) => mapPublicationRowToNews(r))
      : [];

  let combinedNews: NewsItem[];
  if (!newsRes.error || !publicationsRes.error) {
    combinedNews = [...newsFromPublications, ...newsFromTable].sort(
      (a, b) => new Date(b.createdAt || b.publishedAt).getTime() - new Date(a.createdAt || a.publishedAt).getTime(),
    );
    if (combinedNews.length === 0 && newsRes.error && publicationsRes.error) {
      combinedNews = fallback.news;
    }
  } else {
    combinedNews = fallback.news;
  }

  const events =
    !eventsRes.error && eventsRes.data
      ? (eventsRes.data as Record<string, unknown>[]).map((r) => mapEventRow(r))
      : fallback.events;

  const activities =
    !activitiesRes.error && activitiesRes.data
      ? (activitiesRes.data as Record<string, unknown>[]).map((r) => mapActivityRow(r))
      : fallback.activities;

  const gallery =
    !galleryRes.error && galleryRes.data
      ? (galleryRes.data as Record<string, unknown>[])
          .filter((r) => String(r.album ?? '') !== 'Carrossel Hero')
          .map((r) => mapGalleryRow(r))
      : fallback.gallery;

  const activeBanners =
    !bannersRes.error && bannersRes.data
      ? (bannersRes.data as Record<string, unknown>[]).filter(
          (r) => (r.active !== undefined ? r.active !== false : r.is_active !== false),
        )
      : [];

  const heroSlides =
    activeBanners.length > 0
      ? activeBanners.map((r) => mapBannerRowToHeroSlide(r))
      : fallback.heroSlides;

  const documents =
    !docsRes.error && docsRes.data
      ? (docsRes.data as Record<string, unknown>[]).map((r) => mapDocumentRow(r))
      : fallback.documents;

  const announcements =
    !annRes.error && annRes.data
      ? (annRes.data as Record<string, unknown>[]).map((r) => mapAnnouncementRow(r))
      : fallback.announcements;

  const partners =
    !partnersRes.error && partnersRes.data
      ? (partnersRes.data as Record<string, unknown>[]).map((r) => mapPartnerRow(r))
      : fallback.partners;

  const supportingCompanies =
    !companiesRes.error && companiesRes.data
      ? (companiesRes.data as Record<string, unknown>[]).map((r) => mapSupportingCompanyRow(r))
      : fallback.supportingCompanies;

  const responsibleEntities =
    !entitiesRes.error && entitiesRes.data
      ? (entitiesRes.data as Record<string, unknown>[]).map((r) => mapResponsibleEntityRow(r))
      : fallback.responsibleEntities;

  const data: PublicBootstrapData = {
    settings,
    projects,
    news: combinedNews,
    events,
    activities,
    gallery,
    heroSlides,
    documents,
    announcements,
    partners,
    supportingCompanies,
    responsibleEntities,
    supportConfig: settings?.supportConfigJson ?? fallback.supportConfig,
    activeMembersCount:
      !membersCountRes.error && typeof membersCountRes.count === 'number'
        ? membersCountRes.count
        : fallback.activeMembersCount,
  };

  return { ok: true, data, warnings };
}

// =========================================================================
// 2. Public Submissions (SOS, Contact, Event Registration, Card Verification)
// =========================================================================
export async function submitSosRequestSupabase(payload: {
  phone: string;
  violenceType: string;
  urgency: 'critica' | 'alta' | 'media';
  description: string;
  reporterName?: string;
  location?: string;
}): Promise<ServiceResult<{ referenceCode: string; message: string }>> {
  const { sb, diagnostic } = await getSbOrError('Submeter pedido SOS', 'public.support_requests');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };

  const cleanPhone = payload.phone.trim();
  const cleanDesc = payload.description.trim();
  if (cleanPhone.length < 6 || cleanDesc.length < 5) {
    return {
      ok: false,
      error: 'Informe o número de telemóvel e descreva a situação antes de enviar.',
    };
  }

  const refCode = `SOS-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const { error } = await sb.from('support_requests').insert({
    reference_code: refCode,
    phone: cleanPhone,
    violence_type: payload.violenceType,
    urgency: payload.urgency,
    description: cleanDesc,
    reporter_name: payload.reporterName?.trim() || '',
    location: payload.location?.trim() || '',
    status: 'Pendente',
  });

  if (error) {
    const diag = mapDiagnostic(
      error,
      'Submeter pedido SOS (INSERT support_requests)',
      'public.support_requests',
      'Não foi possível registar o pedido de socorro no Supabase.',
    );
    return { ok: false, error: diag.message, diagnostic: diag };
  }

  return {
    ok: true,
    data: {
      referenceCode: refCode,
      message: 'O seu pedido foi recebido com confidencialidade pela equipa ORERA.',
    },
  };
}

export async function lookupSosStatusSupabase(
  referenceCode: string,
): Promise<ServiceResult<{ referenceCode: string; status: string; updatedAt: string }>> {
  const { sb, diagnostic } = await getSbOrError('Consultar estado SOS', 'public.support_requests');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };

  const { data, error } = await sb.rpc('lookup_sos_status', {
    p_reference_code: referenceCode.trim().toUpperCase(),
  });

  if (error) {
    const diag = mapDiagnostic(
      error,
      'Consultar estado SOS (RPC lookup_sos_status)',
      'public.support_requests',
      'Não foi possível consultar o código neste momento.',
    );
    return { ok: false, error: diag.message, diagnostic: diag };
  }

  const result = (data ?? {}) as {
    found?: boolean;
    referenceCode?: string;
    status?: string;
    updatedAt?: string;
    error?: string;
  };
  if (!result.found || !result.referenceCode) {
    return { ok: false, error: result.error || 'Código não encontrado.' };
  }

  return {
    ok: true,
    data: {
      referenceCode: result.referenceCode,
      status: result.status || 'Pendente',
      updatedAt: result.updatedAt || new Date().toISOString(),
    },
  };
}

export async function submitContactMessageSupabase(payload: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Enviar mensagem de contacto', 'public.contact_messages');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };

  const { error } = await sb.from('contact_messages').insert({
    name: payload.name.trim(),
    email: payload.email.trim(),
    subject: payload.subject.trim() || 'Contacto Geral',
    message: payload.message.trim(),
    status: 'Pendente',
  });
  if (error) {
    const diag = mapDiagnostic(error, 'Contacto (INSERT contact_messages)', 'public.contact_messages', 'Não foi possível enviar a mensagem.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return { ok: true };
}

export async function registerForEventSupabase(
  eventId: number,
  payload: {
    participantName: string;
    participantEmail: string;
    participantPhone?: string;
    notes?: string;
  },
): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Inscrição em evento', 'public.event_registrations');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };

  const { error } = await sb.from('event_registrations').insert({
    event_id: eventId,
    participant_name: payload.participantName.trim(),
    participant_email: payload.participantEmail.trim(),
    participant_phone: payload.participantPhone?.trim() || null,
    notes: payload.notes?.trim() || null,
  });
  if (error) {
    const diag = mapDiagnostic(error, 'Inscrição em evento (INSERT)', 'public.event_registrations', 'Não foi possível concluir a inscrição.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return { ok: true };
}

// =========================================================================
// 3. Notifications (Authenticated User Only — RLS)
// =========================================================================
export async function loadUserNotificationsSupabase(
  userId: string,
): Promise<ServiceResult<{ notifications: NotificationItem[]; unreadCount: number }>> {
  const { sb, diagnostic } = await getSbOrError('Carregar notificações', 'public.notifications');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };

  const { data, error } = await sb
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    const diag = mapDiagnostic(error, 'Notificações (SELECT)', 'public.notifications', 'Erro ao carregar notificações.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }

  const notifications = (data ?? []).map((r) => mapNotificationRow(r as Record<string, unknown>));
  return {
    ok: true,
    data: {
      notifications,
      unreadCount: notifications.filter((n) => !n.isRead).length,
    },
  };
}

export async function markNotificationReadSupabase(id: number): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Marcar notificação lida', 'public.notifications');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { error } = await sb.from('notifications').update({ is_read: true }).eq('id', id);
  if (error) {
    const diag = mapDiagnostic(error, 'Notificações (UPDATE)', 'public.notifications', 'Erro ao actualizar notificação.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return { ok: true };
}

export async function markAllNotificationsReadSupabase(userId: string): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Marcar todas lidas', 'public.notifications');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { error } = await sb
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', userId)
    .eq('is_read', false);
  if (error) {
    const diag = mapDiagnostic(error, 'Notificações (UPDATE all)', 'public.notifications', 'Erro ao marcar notificações.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return { ok: true };
}

// =========================================================================
// 4. Member & Partner Dashboards + User Directory / Follows
// =========================================================================
export async function loadMemberDashboardSupabase(
  userId: string,
  role: string,
): Promise<ServiceResult<MemberDashboardData>> {
  const { sb, diagnostic } = await getSbOrError('Painel de membro');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };

  const [actRes, evRes, docRes, notRes, msgRes, sugRes, annRes, memRes] = await Promise.all([
    sb.from('activities').select('*').order('created_at', { ascending: false }).limit(40),
    sb.from('events').select('*').order('created_at', { ascending: false }).limit(40),
    sb.from('documents').select('*').order('created_at', { ascending: false }).limit(40),
    sb.from('notifications').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(40),
    sb.from('internal_messages').select('*').eq('sender_id', userId).order('created_at', { ascending: false }).limit(40),
    sb.from('suggestions').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(40),
    sb.from('announcements').select('*').order('created_at', { ascending: false }).limit(30),
    sb.from('memberships').select('status').eq('user_id', userId).maybeSingle(),
  ]);

  const approved =
    memRes.data?.status === 'aprovado' ||
    ['membro', 'voluntario', 'coordenador', 'editor', 'administrador', 'superadministrador'].includes(role);

  return {
    ok: true,
    data: {
      isApprovedMember: approved,
      activities: (actRes.data ?? []).map((r) => mapActivityRow(r as Record<string, unknown>)),
      events: (evRes.data ?? []).map((r) => mapEventRow(r as Record<string, unknown>)),
      documents: (docRes.data ?? []).map((r) => mapDocumentRow(r as Record<string, unknown>)),
      notifications: (notRes.data ?? []).map((r) => mapNotificationRow(r as Record<string, unknown>)),
      messages: (msgRes.data ?? []).map((r: Record<string, unknown>) => ({
        id: Number(r.id),
        recipientRole: String(r.recipient_role ?? 'coordenacao'),
        subject: String(r.subject ?? ''),
        body: String(r.body ?? ''),
        createdAt: String(r.created_at ?? ''),
      })),
      suggestions: (sugRes.data ?? []).map((r: Record<string, unknown>) => ({
        id: Number(r.id),
        category: String(r.category ?? 'Melhoria'),
        title: String(r.title ?? ''),
        description: String(r.description ?? ''),
        status: String(r.status ?? 'Recebida'),
        createdAt: String(r.created_at ?? ''),
      })),
      supportRequests: [],
      announcements: (annRes.data ?? []).map((r) => mapAnnouncementRow(r as Record<string, unknown>)),
    },
  };
}

export async function sendInternalMessageSupabase(payload: {
  senderId: string;
  senderName: string;
  senderEmail: string;
  recipientRole: string;
  subject: string;
  body: string;
}): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Enviar mensagem interna', 'public.internal_messages');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { error } = await sb.from('internal_messages').insert({
    sender_id: payload.senderId,
    sender_name: payload.senderName,
    sender_email: payload.senderEmail,
    recipient_role: payload.recipientRole || 'coordenacao',
    subject: payload.subject.trim(),
    body: payload.body.trim(),
  });
  if (error) {
    const diag = mapDiagnostic(error, 'Mensagem interna (INSERT)', 'public.internal_messages', 'Não foi possível enviar a mensagem interna.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return { ok: true };
}

export async function submitSuggestionSupabase(payload: {
  userId: string;
  category: string;
  title: string;
  description: string;
}): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Enviar sugestão', 'public.suggestions');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { error } = await sb.from('suggestions').insert({
    user_id: payload.userId,
    category: payload.category,
    title: payload.title.trim(),
    description: payload.description.trim(),
    status: 'Recebida',
  });
  if (error) {
    const diag = mapDiagnostic(error, 'Sugestão (INSERT)', 'public.suggestions', 'Não foi possível registar a sugestão.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return { ok: true };
}

export async function loadPartnerDashboardSupabase(): Promise<ServiceResult<PartnerDashboardData>> {
  const { sb, diagnostic } = await getSbOrError('Painel de parceiros');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };

  const [partnerRes, projRes, docRes, annRes] = await Promise.all([
    sb.from('partners').select('*').limit(1).maybeSingle(),
    sb.from('projects').select('*').order('created_at', { ascending: false }).limit(40),
    sb.from('documents').select('*').order('created_at', { ascending: false }).limit(40),
    sb.from('announcements').select('*').order('created_at', { ascending: false }).limit(20),
  ]);

  const allProjects = (projRes.data ?? []).map((r) => mapProjectRow(r as Record<string, unknown>));
  return {
    ok: true,
    data: {
      partner: partnerRes.data ? mapPartnerRow(partnerRes.data as Record<string, unknown>) : null,
      collaborativeProjects: allProjects.filter((p) => p.partnerId !== null),
      institutionalProjects: allProjects,
      documents: (docRes.data ?? []).map((r) => mapDocumentRow(r as Record<string, unknown>)),
      announcements: (annRes.data ?? []).map((r) => mapAnnouncementRow(r as Record<string, unknown>)),
    },
  };
}

export async function loadUsersDirectorySupabase(
  currentUserId?: string | null,
): Promise<ServiceResult<PublicUserProfile[]>> {
  const { sb, diagnostic } = await getSbOrError('Directório de utilizadores', 'public.profiles');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };

  const [profRes, followsRes] = await Promise.all([
    sb
      .from('profiles')
      .select('id, display_name, avatar_url, role, province, bio, created_at')
      .order('created_at', { ascending: false })
      .limit(100),
    sb.from('user_follows').select('follower_id, following_id'),
  ]);

  if (profRes.error) {
    const diag = mapDiagnostic(profRes.error, 'Directório (SELECT profiles)', 'public.profiles', 'Não foi possível carregar o directório.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }

  const follows = (followsRes.data ?? []) as Array<{ follower_id: string; following_id: string }>;
  const users: PublicUserProfile[] = (profRes.data ?? []).map((row) => {
    const uid = String(row.id);
    return {
      id: numericIdFromString(uid),
      displayName: String(row.display_name || 'Membro ORERA'),
      avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
      role: (row.role || 'visitante') as AppRole,
      province: row.province ? String(row.province) : null,
      bio: row.bio ? String(row.bio) : null,
      followersCount: follows.filter((f) => f.following_id === uid).length,
      followingCount: follows.filter((f) => f.follower_id === uid).length,
      isFollowing: Boolean(currentUserId && follows.some((f) => f.follower_id === currentUserId && f.following_id === uid)),
      createdAt: String(row.created_at ?? ''),
    };
  });

  return { ok: true, data: users };
}

export async function loadFollowCountsForUserSupabase(
  userId: string,
): Promise<{ followers: number; following: number }> {
  const sb = getSupabaseClient();
  if (!sb || !UUID_REGEX.test(userId)) return { followers: 0, following: 0 };
  const [f1, f2] = await Promise.all([
    sb.from('user_follows').select('id', { count: 'exact', head: true }).eq('following_id', userId),
    sb.from('user_follows').select('id', { count: 'exact', head: true }).eq('follower_id', userId),
  ]);
  return {
    followers: typeof f1.count === 'number' ? f1.count : 0,
    following: typeof f2.count === 'number' ? f2.count : 0,
  };
}

export async function loadPublicUserProfileByNumericOrUidSupabase(
  targetId: number | string,
  currentUserId?: string | null,
): Promise<ServiceResult<PublicUserProfile & { uid: string }>> {
  const { sb, diagnostic } = await getSbOrError('Perfil público', 'public.profiles');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };

  const targetStr = String(targetId);
  let row: Record<string, unknown> | null = null;

  if (UUID_REGEX.test(targetStr)) {
    const { data, error } = await sb
      .from('profiles')
      .select('id, display_name, avatar_url, role, province, bio, created_at')
      .eq('id', targetStr)
      .maybeSingle();
    if (error) {
      return { ok: false, error: error.message, diagnostic: mapDiagnostic(error, 'Perfil público', 'public.profiles', 'Erro ao ler perfil.') };
    }
    row = data as Record<string, unknown> | null;
  } else {
    const { data, error } = await sb
      .from('profiles')
      .select('id, display_name, avatar_url, role, province, bio, created_at')
      .limit(200);
    if (error) {
      return { ok: false, error: error.message, diagnostic: mapDiagnostic(error, 'Perfil público', 'public.profiles', 'Erro ao ler perfil.') };
    }
    row = ((data ?? []) as Record<string, unknown>[]).find(
      (r) => numericIdFromString(String(r.id)) === Number(targetId),
    ) ?? null;
  }

  if (!row) {
    return { ok: false, error: 'Perfil não encontrado.' };
  }

  const uid = String(row.id);
  const [followersRes, followingRes, relRes] = await Promise.all([
    sb.from('user_follows').select('id', { count: 'exact', head: true }).eq('following_id', uid),
    sb.from('user_follows').select('id', { count: 'exact', head: true }).eq('follower_id', uid),
    currentUserId
      ? sb.from('user_follows').select('id').eq('follower_id', currentUserId).eq('following_id', uid).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  return {
    ok: true,
    data: {
      uid,
      id: numericIdFromString(uid),
      displayName: String(row.display_name || 'Membro ORERA'),
      avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
      role: (row.role || 'visitante') as AppRole,
      province: row.province ? String(row.province) : null,
      bio: row.bio ? String(row.bio) : null,
      followersCount: followersRes.count ?? 0,
      followingCount: followingRes.count ?? 0,
      isFollowing: Boolean(relRes.data),
      createdAt: String(row.created_at ?? ''),
    },
  };
}

export async function toggleFollowSupabase(
  followerUid: string,
  followingUid: string,
  currentlyFollowing: boolean,
): Promise<ServiceResult<{ isFollowing: boolean; followersCount: number }>> {
  const { sb, diagnostic } = await getSbOrError('Seguir utilizador', 'public.user_follows');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };

  if (currentlyFollowing) {
    const { error } = await sb
      .from('user_follows')
      .delete()
      .eq('follower_id', followerUid)
      .eq('following_id', followingUid);
    if (error) {
      const diag = mapDiagnostic(error, 'Deixar de seguir (DELETE)', 'public.user_follows', 'Não foi possível deixar de seguir.');
      return { ok: false, error: diag.message, diagnostic: diag };
    }
  } else {
    const { error } = await sb
      .from('user_follows')
      .insert({ follower_id: followerUid, following_id: followingUid });
    if (error) {
      const diag = mapDiagnostic(error, 'Seguir (INSERT)', 'public.user_follows', 'Não foi possível seguir este utilizador.');
      return { ok: false, error: diag.message, diagnostic: diag };
    }
  }

  const { count } = await sb
    .from('user_follows')
    .select('id', { count: 'exact', head: true })
    .eq('following_id', followingUid);

  return {
    ok: true,
    data: {
      isFollowing: !currentlyFollowing,
      followersCount: typeof count === 'number' ? count : 0,
    },
  };
}

// =========================================================================
// 5. Community Chat (Direct Supabase + RLS)
// =========================================================================
export async function loadChatGroupsSupabase(currentUserId: string): Promise<
  ServiceResult<{ groups: ChatGroupItem[]; moderationCases: ModerationCaseItem[] }>
> {
  const { sb, diagnostic } = await getSbOrError('Grupos da comunidade', 'public.chat_groups');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };

  const [grpRes, memRes, msgRes, modRes] = await Promise.all([
    sb.from('chat_groups').select('*').order('created_at', { ascending: true }),
    sb.from('chat_group_members').select('group_id'),
    sb.from('chat_messages').select('group_id, content, created_at').order('created_at', { ascending: false }).limit(200),
    sb.from('moderation_cases').select('*').eq('target_user_id', currentUserId).order('created_at', { ascending: false }).limit(20),
  ]);

  if (grpRes.error) {
    const diag = mapDiagnostic(grpRes.error, 'Chat (SELECT chat_groups)', 'public.chat_groups', 'Não foi possível carregar os grupos.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }

  const memCounts = new Map<number, number>();
  for (const m of memRes.data ?? []) {
    const gid = Number(m.group_id);
    memCounts.set(gid, (memCounts.get(gid) ?? 0) + 1);
  }
  const lastMsgMap = new Map<number, { content: string; createdAt: string }>();
  for (const msg of msgRes.data ?? []) {
    const gid = Number(msg.group_id);
    if (!lastMsgMap.has(gid)) {
      lastMsgMap.set(gid, { content: String(msg.content ?? ''), createdAt: String(msg.created_at ?? '') });
    }
  }

  const groups: ChatGroupItem[] = (grpRes.data ?? []).map((g) => {
    const id = Number(g.id);
    const last = lastMsgMap.get(id);
    return {
      id,
      name: String(g.name ?? ''),
      description: String(g.description ?? ''),
      isPrivate: Boolean(g.is_private),
      createdBy: g.created_by ? numericIdFromString(String(g.created_by)) : null,
      memberCount: memCounts.get(id) ?? 0,
      lastMessage: last?.content ?? null,
      lastMessageAt: last?.createdAt ?? null,
      createdAt: String(g.created_at ?? ''),
    };
  });

  const moderationCases: ModerationCaseItem[] = (modRes.data ?? []).map((c) => ({
    id: Number(c.id),
    targetUserId: numericIdFromString(String(c.target_user_id || '')),
    targetUserName: String(c.target_user_name ?? ''),
    targetUserEmail: String(c.target_user_email ?? ''),
    messageId: c.message_id ? Number(c.message_id) : null,
    messageContent: c.message_content ? String(c.message_content) : null,
    commentId: c.comment_id ? Number(c.comment_id) : null,
    aiStatus: String(c.ai_status ?? 'Em revisão'),
    aiRiskScore: Number(c.ai_risk_score ?? 0),
    aiAnalysis: String(c.ai_analysis ?? ''),
    humanDecision: c.human_decision ? String(c.human_decision) : null,
    actionTaken: c.action_taken ? String(c.action_taken) : null,
    appealText: c.appeal_text ? String(c.appeal_text) : null,
    appealStatus: c.appeal_status ? String(c.appeal_status) : null,
    reviewedBy: null,
    createdAt: String(c.created_at ?? ''),
    updatedAt: String(c.updated_at ?? ''),
  }));

  return { ok: true, data: { groups, moderationCases } };
}

export async function createChatGroupSupabase(
  name: string,
  description: string,
): Promise<ServiceResult<ChatGroupItem>> {
  const { sb, diagnostic } = await getSbOrError('Criar grupo', 'public.chat_groups');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { user, diagnostic: authDiag } = await ensureAuthUserId(sb, 'Criar grupo', 'public.chat_groups');
  if (!user) return { ok: false, error: authDiag?.message, diagnostic: authDiag ?? undefined };

  const { data, error } = await sb
    .from('chat_groups')
    .insert({ name: name.trim(), description: description.trim(), is_private: true, created_by: user.id })
    .select('*')
    .single();

  if (error || !data) {
    const diag = mapDiagnostic(error, 'Chat (INSERT chat_groups)', 'public.chat_groups', 'Não foi possível criar o grupo.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }

  return {
    ok: true,
    data: {
      id: Number(data.id),
      name: String(data.name),
      description: String(data.description ?? ''),
      isPrivate: Boolean(data.is_private),
      createdBy: numericIdFromString(user.id),
      memberCount: 1,
      createdAt: String(data.created_at ?? ''),
    },
  };
}

export async function loadGroupMessagesAndMembersSupabase(groupId: number): Promise<
  ServiceResult<{
    messages: ChatMessageItem[];
    members: ChatGroupMemberItem[];
    availableMembers: Array<{ id: number; uid: string; displayName: string; role: string; avatarUrl: string | null }>;
  }>
> {
  const { sb, diagnostic } = await getSbOrError('Mensagens do grupo', 'public.chat_messages');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };

  const [msgRes, memRes, profRes] = await Promise.all([
    sb.from('chat_messages').select('*').eq('group_id', groupId).order('created_at', { ascending: true }).limit(200),
    sb.from('chat_group_members').select('*').eq('group_id', groupId),
    sb.from('profiles').select('id, display_name, role, avatar_url').limit(100),
  ]);

  if (msgRes.error) {
    const diag = mapDiagnostic(msgRes.error, 'Chat (SELECT chat_messages)', 'public.chat_messages', 'Não foi possível carregar mensagens.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }

  const profilesMap = new Map<string, { displayName: string; role: string; avatarUrl: string | null }>();
  const availableMembers = (profRes.data ?? []).map((p) => {
    const uid = String(p.id);
    const info = {
      displayName: String(p.display_name ?? 'Membro ORERA'),
      role: String(p.role ?? 'membro'),
      avatarUrl: p.avatar_url ? String(p.avatar_url) : null,
    };
    profilesMap.set(uid, info);
    return { id: numericIdFromString(uid), uid, ...info };
  });

  const messages: ChatMessageItem[] = (msgRes.data ?? []).map((m) => ({
    id: Number(m.id),
    groupId: Number(m.group_id),
    senderId: numericIdFromString(String(m.sender_id)),
    senderName: String(m.sender_name || profilesMap.get(String(m.sender_id))?.displayName || 'Membro'),
    senderAvatar: m.sender_avatar ? String(m.sender_avatar) : profilesMap.get(String(m.sender_id))?.avatarUrl ?? null,
    senderRole: String(m.sender_role || profilesMap.get(String(m.sender_id))?.role || 'membro'),
    replyToId: m.reply_to_id ? Number(m.reply_to_id) : null,
    content: String(m.content ?? ''),
    attachmentUrl: m.attachment_url ? String(m.attachment_url) : null,
    attachmentType: m.attachment_type ? String(m.attachment_type) : null,
    attachmentName: m.attachment_name ? String(m.attachment_name) : null,
    moderationStatus: String(m.moderation_status ?? 'Aprovada'),
    moderationReason: m.moderation_reason ? String(m.moderation_reason) : null,
    isHidden: Boolean(m.is_hidden),
    createdAt: String(m.created_at ?? ''),
  }));

  const members: ChatGroupMemberItem[] = (memRes.data ?? []).map((gm) => {
    const uid = String(gm.user_id);
    const p = profilesMap.get(uid);
    return {
      id: Number(gm.id),
      groupId: Number(gm.group_id),
      userId: numericIdFromString(uid),
      groupRole: String(gm.group_role ?? 'membro'),
      displayName: p?.displayName ?? 'Membro ORERA',
      avatarUrl: p?.avatarUrl ?? null,
      role: p?.role ?? 'membro',
      joinedAt: String(gm.joined_at ?? ''),
    };
  });

  return { ok: true, data: { messages, members, availableMembers } };
}

export async function sendGroupMessageSupabase(payload: {
  groupId: number;
  senderName: string;
  senderAvatar?: string | null;
  senderRole: string;
  content: string;
  replyToId?: number | null;
  attachmentUrl?: string | null;
  attachmentType?: string | null;
  attachmentName?: string | null;
}): Promise<ServiceResult<ChatMessageItem>> {
  const { sb, diagnostic } = await getSbOrError('Enviar mensagem', 'public.chat_messages');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { user, diagnostic: authDiag } = await ensureAuthUserId(sb, 'Enviar mensagem', 'public.chat_messages');
  if (!user) return { ok: false, error: authDiag?.message, diagnostic: authDiag ?? undefined };

  const { data, error } = await sb
    .from('chat_messages')
    .insert({
      group_id: payload.groupId,
      sender_id: user.id,
      sender_name: payload.senderName,
      sender_avatar: payload.senderAvatar || '',
      sender_role: payload.senderRole,
      reply_to_id: payload.replyToId ?? null,
      content: payload.content.trim(),
      attachment_url: payload.attachmentUrl ?? null,
      attachment_type: payload.attachmentType ?? null,
      attachment_name: payload.attachmentName ?? null,
    })
    .select('*')
    .single();

  if (error || !data) {
    const diag = mapDiagnostic(error, 'Chat (INSERT chat_messages)', 'public.chat_messages', 'Não foi possível enviar a mensagem.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }

  return {
    ok: true,
    data: {
      id: Number(data.id),
      groupId: Number(data.group_id),
      senderId: numericIdFromString(user.id),
      senderName: String(data.sender_name),
      senderAvatar: data.sender_avatar ? String(data.sender_avatar) : null,
      senderRole: String(data.sender_role),
      replyToId: data.reply_to_id ? Number(data.reply_to_id) : null,
      content: String(data.content),
      attachmentUrl: data.attachment_url ? String(data.attachment_url) : null,
      attachmentType: data.attachment_type ? String(data.attachment_type) : null,
      attachmentName: data.attachment_name ? String(data.attachment_name) : null,
      moderationStatus: String(data.moderation_status ?? 'Aprovada'),
      moderationReason: null,
      isHidden: false,
      createdAt: String(data.created_at ?? ''),
    },
  };
}

export async function addGroupMemberSupabase(
  groupId: number,
  userUid: string,
  groupRole: 'membro' | 'admin' = 'membro',
): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Adicionar participante', 'public.chat_group_members');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { error } = await sb
    .from('chat_group_members')
    .upsert({ group_id: groupId, user_id: userUid, group_role: groupRole }, { onConflict: 'group_id,user_id' });
  if (error) {
    const diag = mapDiagnostic(error, 'Chat (UPSERT chat_group_members)', 'public.chat_group_members', 'Sem permissão para gerir participantes.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return { ok: true };
}

export async function reportChatMessageSupabase(
  messageId: number,
  messageContent: string,
  reason: string,
): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Denunciar mensagem', 'public.moderation_cases');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { error } = await sb.from('moderation_cases').insert({
    message_id: messageId,
    message_content: messageContent,
    ai_status: 'Denunciado',
    ai_risk_score: 50,
    ai_analysis: `Denúncia submetida pela comunidade: ${reason.trim()}`,
  });
  if (error) {
    const diag = mapDiagnostic(error, 'Denúncia (INSERT moderation_cases)', 'public.moderation_cases', 'Não foi possível registar a denúncia.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return { ok: true };
}

export async function submitModerationAppealSupabase(
  caseId: number,
  appealText: string,
): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Submeter recurso', 'public.moderation_cases');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { error } = await sb
    .from('moderation_cases')
    .update({ appeal_text: appealText.trim(), appeal_status: 'Pendente', updated_at: new Date().toISOString() })
    .eq('id', caseId);
  if (error) {
    const diag = mapDiagnostic(error, 'Recurso (UPDATE moderation_cases)', 'public.moderation_cases', 'Não foi possível enviar o recurso.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return { ok: true };
}

// =========================================================================
// 6. Admin Workspace Complete Direct Supabase Bundle & Mutations
// =========================================================================
export async function loadAllAdminDataSupabase(memberSearch = ''): Promise<
  ServiceResult<{
    overview: AdminOverviewData;
    sosList: AdminSosRecord[];
    membersList: AdminMemberRecord[];
    usersList: AdminUserRecord[];
    comms: AdminCommunicationsData;
    heroSlides: HeroSlideItem[];
    monitoring: AdminMonitoringData;
    moderation: AdminModerationData;
    emailLogs: EmailLogItem[];
    companiesList: SupportingCompany[];
    entitiesList: ResponsibleEntity[];
  }>
> {
  const { sb, diagnostic } = await getSbOrError('Carregar painel administrativo');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };

  const warnings: DiagnosticInfo[] = [];

  const [
    profilesRes,
    membershipsRes,
    cardsRes,
    sosRes,
    projectsRes,
    newsRes,
    publicationsRes,
    eventsRes,
    regsRes,
    activitiesRes,
    announcementsRes,
    galleryRes,
    bannersRes,
    contactsRes,
    suggestionsRes,
    messagesRes,
    auditRes,
    commentsRes,
    likesRes,
    viewsRes,
    modRes,
    groupsRes,
    chatMsgsRes,
    emailsRes,
    companiesRes,
    entitiesRes,
    partnersRes,
  ] = await Promise.all([
    sb.from('profiles').select('*').order('created_at', { ascending: false }),
    sb.from('memberships').select('*').order('created_at', { ascending: false }),
    sb.from('member_cards').select('*'),
    sb.from('support_requests').select('*').order('created_at', { ascending: false }),
    sb.from('projects').select('*').order('created_at', { ascending: false }),
    sb.from('news').select('*').order('created_at', { ascending: false }),
    sb.from('publications').select('*').order('created_at', { ascending: false }),
    sb.from('events').select('*').order('created_at', { ascending: false }),
    sb.from('event_registrations').select('id, event_id'),
    sb.from('activities').select('*').order('created_at', { ascending: false }),
    sb.from('announcements').select('*').order('created_at', { ascending: false }),
    sb.from('gallery').select('*').order('created_at', { ascending: false }),
    sb.from('banners').select('*').order('display_order', { ascending: true }).order('id', { ascending: true }),
    sb.from('contact_messages').select('*').order('created_at', { ascending: false }),
    sb.from('suggestions').select('*').order('created_at', { ascending: false }),
    sb.from('internal_messages').select('*').order('created_at', { ascending: false }),
    sb.from('admin_audit_logs').select('*').order('created_at', { ascending: false }).limit(120),
    sb.from('publication_comments').select('*').order('created_at', { ascending: false }).limit(120),
    sb.from('publication_likes').select('*').order('created_at', { ascending: false }).limit(200),
    sb.from('publication_views').select('*'),
    sb.from('moderation_cases').select('*').order('created_at', { ascending: false }),
    sb.from('chat_groups').select('*').order('created_at', { ascending: true }),
    sb.from('chat_messages').select('*').order('created_at', { ascending: false }).limit(60),
    sb.from('email_logs').select('*').order('created_at', { ascending: false }).limit(80),
    sb.from('supporting_companies').select('*').order('id', { ascending: true }),
    sb.from('responsible_entities').select('*').order('display_order', { ascending: true }),
    sb.from('partners').select('*'),
  ]);

  const checkErr = (err: unknown, table: string) => {
    if (err) {
      warnings.push(mapDiagnostic(err, `Painel Admin (${table})`, table, `Falha ao carregar ${table}.`));
    }
  };
  checkErr(publicationsRes.error, 'public.publications');
  checkErr(bannersRes.error, 'public.banners');
  checkErr(profilesRes.error, 'public.profiles');
  checkErr(newsRes.error, 'public.news');
  checkErr(projectsRes.error, 'public.projects');
  checkErr(eventsRes.error, 'public.events');
  checkErr(sosRes.error, 'public.support_requests');
  checkErr(membershipsRes.error, 'public.memberships');

  const profileRows = (profilesRes.data ?? []) as Record<string, unknown>[];
  const profileById = new Map<string, Record<string, unknown>>();
  for (const p of profileRows) profileById.set(String(p.id), p);

  const cardByUserId = new Map<string, Record<string, unknown>>();
  for (const c of (cardsRes.data ?? []) as Record<string, unknown>[]) {
    cardByUserId.set(String(c.user_id), c);
  }

  const usersList: AdminUserRecord[] = profileRows.map((p) => {
    const uid = String(p.id);
    return {
      id: numericIdFromString(uid),
      uid,
      displayName: String(p.display_name ?? 'Utilizador'),
      email: String(p.email ?? ''),
      role: String(p.role ?? 'visitante'),
      profileCompleted: Boolean(p.profile_completed),
      createdAt: String(p.created_at ?? ''),
    };
  });

  const q = memberSearch.trim().toLowerCase();
  const membersList: AdminMemberRecord[] = ((membershipsRes.data ?? []) as Record<string, unknown>[])
    .map((m) => {
      const uid = String(m.user_id);
      const p = profileById.get(uid);
      const card = cardByUserId.get(uid);
      return {
        membershipId: Number(m.id),
        userId: numericIdFromString(uid),
        userUid: uid,
        displayName: String(p?.display_name ?? 'Membro'),
        email: String(p?.email ?? ''),
        phone: p?.phone ? String(p.phone) : null,
        avatarUrl: p?.avatar_url ? String(p.avatar_url) : null,
        province: p?.province ? String(p.province) : null,
        district: p?.district ? String(p.district) : null,
        bio: p?.bio ? String(p.bio) : null,
        photoConsent: Boolean(p?.photo_consent),
        isMinor: Boolean(p?.is_minor),
        guardianConsent: Boolean(p?.guardian_consent),
        role: String(p?.role ?? 'visitante'),
        memberType: String(m.member_type ?? 'membro'),
        status: String(m.status ?? 'pendente'),
        motivation: m.motivation ? String(m.motivation) : null,
        skills: m.skills ? String(m.skills) : null,
        createdAt: String(m.created_at ?? ''),
        cardNumber: card?.card_number ? String(card.card_number) : null,
        cardStatus: card?.status ? String(card.status) : null,
        cardExpiresAt: card?.expires_at ? String(card.expires_at) : null,
      };
    })
    .filter((row) =>
      q
        ? row.displayName.toLowerCase().includes(q) ||
          row.email.toLowerCase().includes(q) ||
          (row.cardNumber ?? '').toLowerCase().includes(q)
        : true,
    );

  const sosList: AdminSosRecord[] = ((sosRes.data ?? []) as Record<string, unknown>[]).map((s) => ({
    id: Number(s.id),
    referenceCode: String(s.reference_code ?? ''),
    urgency: String(s.urgency ?? 'alta'),
    reporterName: s.reporter_name ? String(s.reporter_name) : null,
    phone: String(s.phone ?? ''),
    location: s.location ? String(s.location) : null,
    violenceType: String(s.violence_type ?? ''),
    description: String(s.description ?? ''),
    status: String(s.status ?? 'Pendente'),
    assignedTo: s.assigned_to ? String(s.assigned_to) : null,
    confidentialNotes: s.internal_notes ? String(s.internal_notes) : null,
    createdAt: String(s.created_at ?? ''),
  }));

  const projRows = (projectsRes.data ?? []) as Record<string, unknown>[];
  const newsRows = (newsRes.data ?? []) as Record<string, unknown>[];
  const pubRows = (publicationsRes.data ?? []) as Record<string, unknown>[];
  const evRows = (eventsRes.data ?? []) as Record<string, unknown>[];
  const actRows = (activitiesRes.data ?? []) as Record<string, unknown>[];
  const annRows = (announcementsRes.data ?? []) as Record<string, unknown>[];
  const galRows = (galleryRes.data ?? []) as Record<string, unknown>[];
  const partnerRows = (partnersRes.data ?? []) as Record<string, unknown>[];
  const contactRows = (contactsRes.data ?? []) as Record<string, unknown>[];

  const groupCounts = (rows: Record<string, unknown>[], key: string) => {
    const map = new Map<string, number>();
    for (const r of rows) {
      const label = String(r[key] ?? 'Outro');
      map.set(label, (map.get(label) ?? 0) + 1);
    }
    return Array.from(map.entries()).map(([label, value]) => ({ label, value }));
  };

  const overview: AdminOverviewData = {
    kpis: {
      totalMembers: membersList.filter((m) => m.status === 'aprovado').length,
      pendingMembers: membersList.filter((m) => m.status === 'pendente').length,
      totalPartners: partnerRows.length,
      pendingPartners: partnerRows.filter((p) => String(p.status ?? '') === 'pendente').length,
      activeProjects: projRows.filter((p) => String(p.status ?? '') !== 'Concluído').length,
      completedProjects: projRows.filter((p) => String(p.status ?? '') === 'Concluído').length,
      totalEvents: evRows.length,
      totalRegistrations: regsRes.data?.length ?? 0,
      totalNews: newsRows.length + pubRows.length,
      openSosCount: sosList.filter((s) => s.status !== 'Resolvido' && s.status !== 'Encerrado').length,
      unreadContacts: contactRows.filter((c) => String(c.status ?? 'Pendente') === 'Pendente').length,
    },
    charts: {
      projectsByStatus: groupCounts(projRows, 'status'),
      sosByStatus: groupCounts((sosRes.data ?? []) as Record<string, unknown>[], 'status'),
    },
  };

  const auditLogs = ((auditRes.data ?? []) as Record<string, unknown>[]).map((a) => ({
    id: Number(a.id),
    actorEmail: String(a.actor_email ?? ''),
    actorRole: String(a.actor_role ?? ''),
    action: String(a.action ?? ''),
    entityType: String(a.entity_type ?? ''),
    details: a.details ? String(a.details) : null,
    createdAt: String(a.created_at ?? ''),
  }));

  const comms: AdminCommunicationsData = {
    contacts: contactRows.map((c) => ({
      id: Number(c.id),
      name: String(c.name ?? ''),
      email: String(c.email ?? ''),
      subject: String(c.subject ?? ''),
      message: String(c.message ?? ''),
      status: String(c.status ?? 'Pendente'),
    })),
    suggestions: ((suggestionsRes.data ?? []) as Record<string, unknown>[]).map((s) => ({
      id: Number(s.id),
      category: String(s.category ?? ''),
      title: String(s.title ?? ''),
      description: String(s.description ?? ''),
      status: String(s.status ?? 'Recebida'),
    })),
    internalMessages: ((messagesRes.data ?? []) as Record<string, unknown>[]).map((m) => ({
      id: Number(m.id),
      subject: String(m.subject ?? ''),
      body: String(m.body ?? ''),
      senderName: String(m.sender_name ?? ''),
      senderEmail: String(m.sender_email ?? ''),
    })),
    auditLogs,
  };

  const heroSlides: HeroSlideItem[] = ((bannersRes.data ?? []) as Record<string, unknown>[]).map(
    mapBannerRowToHeroSlide,
  );

  const monitoring: AdminMonitoringData = {
    users: profileRows.map((p) => ({
      id: numericIdFromString(String(p.id)),
      displayName: String(p.display_name ?? ''),
      email: String(p.email ?? ''),
      role: String(p.role ?? 'visitante'),
      profileCompleted: Boolean(p.profile_completed),
      notificationPermissionStatus: String(p.notification_permission_status ?? 'default'),
      welcomeEmailSent: true,
      chatRestrictedUntil: p.chat_restricted_until ? String(p.chat_restricted_until) : null,
      createdAt: String(p.created_at ?? ''),
    })),
    publications: {
      news: [
        ...pubRows.map((r) => ({
          id: Number(r.id),
          title: String(r.title ?? '') || 'Publicação ORERA',
          category: String(r.category ?? 'Comunidade'),
          authorName: String(r.author_name ?? 'ORERA'),
          publishedAt: String(r.created_at ?? '').slice(0, 10),
          status: String(r.status ?? 'publicado'),
          sourceTable: 'publications' as const,
          createdAt: String(r.created_at ?? ''),
        })),
        ...newsRows.map((r) => ({
          id: Number(r.id),
          title: String(r.title ?? ''),
          category: String(r.category ?? 'Institucional'),
          authorName: String(r.author_name ?? 'ORERA'),
          publishedAt: String(r.published_at ?? String(r.created_at ?? '').slice(0, 10)),
          status: String(r.status ?? 'Publicado'),
          sourceTable: 'news' as const,
          createdAt: String(r.created_at ?? ''),
        })),
      ],
      projects: projRows.map((r) => ({
        id: Number(r.id),
        title: String(r.title ?? ''),
        category: String(r.category ?? ''),
        status: String(r.status ?? 'Planeado'),
        location: String(r.location ?? ''),
        responsibleName: String(r.responsible_name ?? 'ORERA'),
        createdAt: String(r.created_at ?? ''),
      })),
      events: evRows.map((r) => ({
        id: Number(r.id),
        title: String(r.title ?? ''),
        eventDate: String(r.event_date ?? ''),
        status: String(r.status ?? 'Publicado'),
        location: String(r.location ?? ''),
        createdAt: String(r.created_at ?? ''),
      })),
      activities: actRows.map((r) => ({
        id: Number(r.id),
        title: String(r.title ?? ''),
        activityDate: String(r.activity_date ?? ''),
        location: String(r.location ?? ''),
        status: String(r.status ?? 'Realizada'),
        createdAt: String(r.created_at ?? ''),
      })),
      announcements: annRows.map((r) => ({
        id: Number(r.id),
        title: String(r.title ?? ''),
        audience: String(r.audience ?? 'todos'),
        createdAt: String(r.created_at ?? ''),
      })),
      gallery: galRows
        .filter((r) => String(r.album ?? '') !== 'Carrossel Hero')
        .map((r) => ({
          id: Number(r.id),
          title: String(r.title ?? ''),
          album: String(r.album ?? ''),
          category: String(r.category ?? ''),
          createdAt: String(r.created_at ?? ''),
        })),
      views: ((viewsRes.data ?? []) as Record<string, unknown>[]).map((v) => ({
        entityType: String(v.entity_type ?? ''),
        entityId: Number(v.entity_id ?? 0),
        viewsCount: Number(v.views_count ?? 0),
      })),
    },
    comments: ((commentsRes.data ?? []) as Record<string, unknown>[]).map((c) => ({
      id: Number(c.id),
      entityType: String(c.entity_type ?? ''),
      entityId: Number(c.entity_id ?? 0),
      authorName: String(c.author_name ?? ''),
      content: String(c.content ?? ''),
      createdAt: String(c.created_at ?? ''),
    })),
    stars: ((likesRes.data ?? []) as Record<string, unknown>[]).map((l) => {
      const uid = String(l.user_id ?? '');
      const prof = profileById.get(uid);
      return {
        id: Number(l.id),
        entityType: String(l.entity_type ?? ''),
        entityId: Number(l.entity_id ?? 0),
        userId: numericIdFromString(uid),
        userName: String(prof?.display_name ?? 'Utilizador'),
        userEmail: String(prof?.email ?? ''),
        rating: 5,
        updatedAt: String(l.created_at ?? ''),
      };
    }),
    revisions: [],
    auditLogs,
  };

  const moderation: AdminModerationData = {
    cases: ((modRes.data ?? []) as Record<string, unknown>[]).map((c) => ({
      id: Number(c.id),
      targetUserId: numericIdFromString(String(c.target_user_id ?? '')),
      targetUserName: String(c.target_user_name ?? ''),
      targetUserEmail: String(c.target_user_email ?? ''),
      messageId: c.message_id ? Number(c.message_id) : null,
      messageContent: c.message_content ? String(c.message_content) : null,
      commentId: c.comment_id ? Number(c.comment_id) : null,
      aiStatus: String(c.ai_status ?? 'Em revisão'),
      aiRiskScore: Number(c.ai_risk_score ?? 0),
      aiAnalysis: String(c.ai_analysis ?? ''),
      humanDecision: c.human_decision ? String(c.human_decision) : null,
      actionTaken: c.action_taken ? String(c.action_taken) : null,
      appealText: c.appeal_text ? String(c.appeal_text) : null,
      appealStatus: c.appeal_status ? String(c.appeal_status) : null,
      reviewedBy: null,
      createdAt: String(c.created_at ?? ''),
      updatedAt: String(c.updated_at ?? ''),
    })),
    reports: [],
    groups: ((groupsRes.data ?? []) as Record<string, unknown>[]).map((g) => ({
      id: Number(g.id),
      name: String(g.name ?? ''),
      description: String(g.description ?? ''),
      isPrivate: Boolean(g.is_private),
      createdBy: null,
      memberCount: 0,
      createdAt: String(g.created_at ?? ''),
    })),
    recentMessages: ((chatMsgsRes.data ?? []) as Record<string, unknown>[]).map((m) => ({
      id: Number(m.id),
      groupId: Number(m.group_id ?? 0),
      senderId: numericIdFromString(String(m.sender_id ?? '')),
      senderName: String(m.sender_name ?? ''),
      content: String(m.content ?? ''),
      moderationStatus: String(m.moderation_status ?? 'Aprovada'),
      isHidden: Boolean(m.is_hidden),
      createdAt: String(m.created_at ?? ''),
    })),
  };

  const emailLogs: EmailLogItem[] = ((emailsRes.data ?? []) as Record<string, unknown>[]).map((e) => ({
    id: Number(e.id),
    userId: null,
    recipientEmail: String(e.recipient_email ?? ''),
    template: String(e.template ?? ''),
    subject: String(e.subject ?? ''),
    status: String(e.status ?? ''),
    provider: String(e.provider ?? 'supabase'),
    errorMessage: e.error_message ? String(e.error_message) : null,
    sentAt: e.sent_at ? String(e.sent_at) : null,
    createdAt: String(e.created_at ?? ''),
  }));

  const companiesList = ((companiesRes.data ?? []) as Record<string, unknown>[]).map(
    mapSupportingCompanyRow,
  );
  const entitiesList = ((entitiesRes.data ?? []) as Record<string, unknown>[]).map(
    mapResponsibleEntityRow,
  );

  return {
    ok: true,
    warnings,
    data: {
      overview,
      sosList,
      membersList,
      usersList,
      comms,
      heroSlides,
      monitoring,
      moderation,
      emailLogs,
      companiesList,
      entitiesList,
    },
  };
}

// --- Admin CRUD Helpers (Direct Supabase + RLS) ---

export async function createNewsSupabase(payload: {
  title: string;
  category: string;
  excerpt: string;
  content: string;
  coverImage?: string | null;
  authorName: string;
  actorEmail: string;
  actorRole: string;
}): Promise<ServiceResult<NewsItem>> {
  const { sb, diagnostic } = await getSbOrError('Publicar notícia', 'public.news');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { user, diagnostic: authDiag } = await ensureAuthUserId(sb, 'Publicar notícia', 'public.news');
  if (!user) return { ok: false, error: authDiag?.message, diagnostic: authDiag ?? undefined };

  const safeTitle = payload.title.trim() || 'Publicação ORERA';
  const { data, error } = await sb
    .from('news')
    .insert({
      title: safeTitle,
      slug: `${slugifyText(safeTitle)}-${Date.now().toString().slice(-4)}`,
      category: payload.category.trim() || 'Institucional',
      excerpt: payload.excerpt.trim() || payload.content.trim().slice(0, 220),
      content: payload.content.trim(),
      cover_image: payload.coverImage || '',
      author_name: payload.authorName,
      published_at: new Date().toISOString().slice(0, 10),
      status: 'Publicado',
      is_published: true,
      is_demo: false,
    })
    .select('*')
    .single();

  if (error || !data) {
    const diag = mapDiagnostic(error, 'Publicar notícia (INSERT news)', 'public.news', 'Não foi possível publicar a notícia no Supabase.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  await logAuditSafe(user.id, payload.actorEmail, payload.actorRole, 'PUBLICAR_NOTICIA', 'news', Number(data.id), safeTitle);
  return { ok: true, data: mapNewsRow(data as Record<string, unknown>) };
}

export async function createProjectSupabase(payload: {
  title: string;
  category: string;
  location: string;
  description: string;
  objectives: string;
  status: string;
  imageUrl?: string | null;
  responsibleName: string;
  actorEmail: string;
  actorRole: string;
}): Promise<ServiceResult<ProjectItem>> {
  const { sb, diagnostic } = await getSbOrError('Criar projecto', 'public.projects');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { user, diagnostic: authDiag } = await ensureAuthUserId(sb, 'Criar projecto', 'public.projects');
  if (!user) return { ok: false, error: authDiag?.message, diagnostic: authDiag ?? undefined };

  const safeTitle = payload.title.trim();
  const { data, error } = await sb
    .from('projects')
    .insert({
      title: safeTitle,
      slug: `${slugifyText(safeTitle)}-${Date.now().toString().slice(-4)}`,
      category: payload.category.trim() || 'Geral',
      location: payload.location.trim(),
      description: payload.description.trim(),
      objectives: payload.objectives.trim(),
      status: payload.status || 'Planeado',
      image_url: payload.imageUrl || '',
      responsible_name: payload.responsibleName,
      start_date: new Date().toISOString().slice(0, 10),
      is_published: true,
      is_demo: false,
    })
    .select('*')
    .single();

  if (error || !data) {
    const diag = mapDiagnostic(error, 'Criar projecto (INSERT projects)', 'public.projects', 'Não foi possível criar o projecto no Supabase.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  await logAuditSafe(user.id, payload.actorEmail, payload.actorRole, 'CRIAR_PROJETO', 'projects', Number(data.id), safeTitle);
  return { ok: true, data: mapProjectRow(data as Record<string, unknown>) };
}

export async function createEventSupabase(payload: {
  title: string;
  eventDate: string;
  eventTime: string;
  location: string;
  maxParticipants: number | null;
  description: string;
  imageUrl?: string | null;
  actorEmail: string;
  actorRole: string;
}): Promise<ServiceResult<EventItem>> {
  const { sb, diagnostic } = await getSbOrError('Publicar evento', 'public.events');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { user, diagnostic: authDiag } = await ensureAuthUserId(sb, 'Publicar evento', 'public.events');
  if (!user) return { ok: false, error: authDiag?.message, diagnostic: authDiag ?? undefined };

  const { data, error } = await sb
    .from('events')
    .insert({
      title: payload.title.trim(),
      category: 'Evento',
      description: payload.description.trim(),
      event_date: payload.eventDate,
      event_time: payload.eventTime || '10:00',
      location: payload.location.trim(),
      max_participants: payload.maxParticipants,
      image_url: payload.imageUrl || null,
      status: 'Publicado',
      is_published: true,
      is_demo: false,
    })
    .select('*')
    .single();

  if (error || !data) {
    const diag = mapDiagnostic(error, 'Publicar evento (INSERT events)', 'public.events', 'Não foi possível publicar o evento no Supabase.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  await logAuditSafe(user.id, payload.actorEmail, payload.actorRole, 'CRIAR_EVENTO', 'events', Number(data.id), payload.title);
  return { ok: true, data: mapEventRow(data as Record<string, unknown>) };
}

export async function updateEventStatusSupabase(eventId: number, status: string): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Actualizar evento', 'public.events');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { error } = await sb.from('events').update({ status, updated_at: new Date().toISOString() }).eq('id', eventId);
  if (error) {
    const diag = mapDiagnostic(error, 'Actualizar evento (UPDATE)', 'public.events', 'Não foi possível actualizar o estado do evento.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return { ok: true };
}

export async function loadEventRegistrationsSupabase(
  eventId: number,
): Promise<ServiceResult<Array<{ id: number; participantName: string; participantEmail: string; participantPhone: string | null }>>> {
  const { sb, diagnostic } = await getSbOrError('Listar inscrições', 'public.event_registrations');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { data, error } = await sb
    .from('event_registrations')
    .select('id, participant_name, participant_email, participant_phone')
    .eq('event_id', eventId)
    .order('created_at', { ascending: false });

  if (error) {
    const diag = mapDiagnostic(error, 'Listar inscrições (SELECT)', 'public.event_registrations', 'Não foi possível carregar as inscrições.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return {
    ok: true,
    data: (data ?? []).map((r) => ({
      id: Number(r.id),
      participantName: String(r.participant_name ?? ''),
      participantEmail: String(r.participant_email ?? ''),
      participantPhone: r.participant_phone ? String(r.participant_phone) : null,
    })),
  };
}

export async function createGalleryItemSupabase(payload: {
  title: string;
  album: string;
  category: string;
  mediaUrl: string;
  caption: string;
  actorEmail: string;
  actorRole: string;
}): Promise<ServiceResult<GalleryItem>> {
  const { sb, diagnostic } = await getSbOrError('Publicar na galeria', 'public.gallery');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { user, diagnostic: authDiag } = await ensureAuthUserId(sb, 'Publicar na galeria', 'public.gallery');
  if (!user) return { ok: false, error: authDiag?.message, diagnostic: authDiag ?? undefined };

  const title = payload.title.trim() || payload.caption.trim() || 'Fotografia ORERA';
  const { data, error } = await sb
    .from('gallery')
    .insert({
      title,
      album: payload.album.trim() || 'Acções Comunitárias',
      category: payload.category.trim() || 'Comunidade',
      media_type: 'image',
      media_url: payload.mediaUrl,
      caption: payload.caption.trim(),
      has_consent: true,
      is_demo: false,
    })
    .select('*')
    .single();

  if (error || !data) {
    const diag = mapDiagnostic(error, 'Publicar na galeria (INSERT gallery)', 'public.gallery', 'Não foi possível publicar a fotografia na galeria.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  await logAuditSafe(user.id, payload.actorEmail, payload.actorRole, 'ADICIONAR_GALERIA', 'gallery', Number(data.id), title);
  return { ok: true, data: mapGalleryRow(data as Record<string, unknown>) };
}

export async function createActivitySupabase(payload: {
  title: string;
  activityDate: string;
  location: string;
  participantsCount: number;
  description: string;
}): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Criar actividade', 'public.activities');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { error } = await sb.from('activities').insert({
    title: payload.title.trim(),
    activity_date: payload.activityDate || new Date().toISOString().slice(0, 10),
    location: payload.location.trim() || 'Sede ORERA',
    participants_count: payload.participantsCount || 0,
    description: payload.description.trim(),
    status: 'Realizada',
    is_demo: false,
  });
  if (error) {
    const diag = mapDiagnostic(error, 'Criar actividade (INSERT)', 'public.activities', 'Não foi possível registar a actividade.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return { ok: true };
}

export async function createAnnouncementSupabase(payload: {
  title: string;
  content: string;
  audience: string;
}): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Publicar comunicado', 'public.announcements');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { user } = await ensureAuthUserId(sb, 'Publicar comunicado', 'public.announcements');
  const { error } = await sb.from('announcements').insert({
    title: payload.title.trim(),
    content: payload.content.trim(),
    audience: payload.audience || 'todos',
    created_by: user?.id ?? null,
  });
  if (error) {
    const diag = mapDiagnostic(error, 'Publicar comunicado (INSERT)', 'public.announcements', 'Não foi possível publicar o comunicado.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return { ok: true };
}

export async function createDocumentSupabase(payload: {
  title: string;
  category: string;
  visibility: string;
  description: string;
}): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Adicionar documento', 'public.documents');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { error } = await sb.from('documents').insert({
    title: payload.title.trim(),
    category: payload.category || 'Relatório',
    visibility: payload.visibility || 'publico',
    description: payload.description.trim(),
    is_demo: false,
  });
  if (error) {
    const diag = mapDiagnostic(error, 'Adicionar documento (INSERT)', 'public.documents', 'Não foi possível adicionar o documento.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return { ok: true };
}

export async function deleteUniversalEntitySupabase(
  entityType: 'news' | 'project' | 'event' | 'activity' | 'announcement' | 'gallery' | 'hero_slide',
  id: number,
  sourceTable?: 'news' | 'publications',
): Promise<ServiceResult> {
  const table =
    entityType === 'hero_slide'
      ? 'banners'
      : entityType === 'news'
        ? sourceTable || 'publications'
        : entityType === 'project'
          ? 'projects'
          : entityType === 'event'
            ? 'events'
            : entityType === 'activity'
              ? 'activities'
              : entityType === 'announcement'
                ? 'announcements'
                : 'gallery';

  const { sb, diagnostic } = await getSbOrError(`Eliminar ${entityType}`, `public.${table}`);
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };

  let storagePathToRemove: string | null = null;
  if (table === 'banners' || table === 'publications') {
    const { data: row } = await sb.from(table).select('image_url').eq('id', id).maybeSingle();
    storagePathToRemove = extractStoragePathFromPublicUrl(row?.image_url as string | null);
  } else if (table === 'news') {
    const { data: row } = await sb.from('news').select('cover_image').eq('id', id).maybeSingle();
    storagePathToRemove = extractStoragePathFromPublicUrl(row?.cover_image as string | null);
  } else if (table === 'gallery') {
    const { data: row } = await sb.from('gallery').select('media_url').eq('id', id).maybeSingle();
    storagePathToRemove = extractStoragePathFromPublicUrl(row?.media_url as string | null);
  }

  let { error } = await sb.from(table).delete().eq('id', id);

  // If deleting news without explicit sourceTable failed or had no match, also attempt secondary table
  if (entityType === 'news' && !sourceTable && !error) {
    await sb.from('news').delete().eq('id', id);
  }

  if (error) {
    const diag = mapDiagnostic(error, `Eliminar ${entityType} (DELETE ${table})`, `public.${table}`, `Não foi possível eliminar ${entityType}.`);
    return { ok: false, error: diag.message, diagnostic: diag };
  }

  if (storagePathToRemove) {
    await deleteMediaFromSupabaseStorage(storagePathToRemove);
  }
  return { ok: true };
}

export async function updateSosRequestSupabase(
  id: number,
  updates: { status: string; assignedTo: string; confidentialNotes: string },
): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Actualizar SOS', 'public.support_requests');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { error } = await sb
    .from('support_requests')
    .update({
      status: updates.status,
      assigned_to: updates.assignedTo.trim(),
      internal_notes: updates.confidentialNotes.trim(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);
  if (error) {
    const diag = mapDiagnostic(error, 'Actualizar SOS (UPDATE)', 'public.support_requests', 'Não foi possível actualizar o pedido SOS.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return { ok: true };
}

export async function updateMembershipStatusSupabase(
  membershipId: number,
  status: string,
): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Actualizar candidatura', 'public.memberships');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { user } = await ensureAuthUserId(sb, 'Actualizar candidatura', 'public.memberships');
  const { data, error } = await sb
    .from('memberships')
    .update({
      status,
      reviewed_by: user?.id ?? null,
      reviewed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      ...(status === 'aprovado' ? { joined_at: new Date().toISOString() } : {}),
    })
    .eq('id', membershipId)
    .select('user_id')
    .single();

  if (error) {
    const diag = mapDiagnostic(error, 'Actualizar candidatura (UPDATE)', 'public.memberships', 'Não foi possível actualizar o estado da candidatura.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }

  // If approved, issue a digital member card if not present
  if (status === 'aprovado' && data?.user_id) {
    const cardNumber = `ORERA-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 899))}`;
    await sb.from('member_cards').upsert(
      { user_id: data.user_id, card_number: cardNumber, status: 'ativo' },
      { onConflict: 'user_id', ignoreDuplicates: true },
    );
  }
  return { ok: true };
}

export async function updateMemberCardStatusSupabase(
  userUid: string,
  cardStatus: 'ativo' | 'inativo',
): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Actualizar cartão digital', 'public.member_cards');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { error } = await sb.from('member_cards').update({ status: cardStatus }).eq('user_id', userUid);
  if (error) {
    const diag = mapDiagnostic(error, 'Actualizar cartão (UPDATE)', 'public.member_cards', 'Não foi possível actualizar o estado do cartão.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return { ok: true };
}

export async function updateUserRoleSupabase(userUid: string, role: string): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Actualizar função', 'public.profiles');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { error } = await sb
    .from('profiles')
    .update({ role, updated_at: new Date().toISOString() })
    .eq('id', userUid);
  if (error) {
    const diag = mapDiagnostic(error, 'Actualizar função (UPDATE profiles)', 'public.profiles', 'Não foi possível alterar a função do utilizador.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return { ok: true };
}

export async function decideModerationCaseSupabase(
  caseId: number,
  actionTaken: string,
  humanDecision?: string,
): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Decisão de moderação', 'public.moderation_cases');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { user } = await ensureAuthUserId(sb, 'Decisão de moderação', 'public.moderation_cases');
  const { error } = await sb
    .from('moderation_cases')
    .update({
      action_taken: actionTaken,
      human_decision: humanDecision || null,
      ai_status: 'Resolvido',
      reviewed_by: user?.id ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', caseId);
  if (error) {
    const diag = mapDiagnostic(error, 'Moderação (UPDATE)', 'public.moderation_cases', 'Não foi possível registar a decisão.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return { ok: true };
}

export async function createSupportingCompanySupabase(payload: {
  name: string;
  supportType: string;
  website?: string | null;
  logoUrl?: string | null;
  description: string;
}): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Criar empresa apoiante', 'public.supporting_companies');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { error } = await sb.from('supporting_companies').insert({
    name: payload.name.trim(),
    support_type: payload.supportType,
    website: payload.website || null,
    logo_url: payload.logoUrl || null,
    description: payload.description.trim(),
    is_active: true,
  });
  if (error) {
    const diag = mapDiagnostic(error, 'Empresas apoiantes (INSERT)', 'public.supporting_companies', 'Erro ao registar empresa apoiante.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return { ok: true };
}

export async function toggleSupportingCompanySupabase(id: number, isActive: boolean): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Actualizar empresa apoiante', 'public.supporting_companies');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { error } = await sb.from('supporting_companies').update({ is_active: isActive }).eq('id', id);
  if (error) return { ok: false, error: error.message, diagnostic: mapDiagnostic(error, 'Empresas apoiantes (UPDATE)', 'public.supporting_companies', 'Erro ao actualizar empresa.') };
  return { ok: true };
}

export async function deleteSupportingCompanySupabase(id: number): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Remover empresa apoiante', 'public.supporting_companies');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { error } = await sb.from('supporting_companies').delete().eq('id', id);
  if (error) return { ok: false, error: error.message, diagnostic: mapDiagnostic(error, 'Empresas apoiantes (DELETE)', 'public.supporting_companies', 'Erro ao remover empresa.') };
  return { ok: true };
}

export async function createResponsibleEntitySupabase(payload: {
  fullName: string;
  roleTitle: string;
  responsibilityArea: string;
  displayOrder: number;
  photoUrl?: string | null;
  biography: string;
}): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Criar entidade responsável', 'public.responsible_entities');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { error } = await sb.from('responsible_entities').insert({
    full_name: payload.fullName.trim(),
    role_title: payload.roleTitle.trim(),
    responsibility_area: payload.responsibilityArea.trim(),
    display_order: payload.displayOrder || 1,
    photo_url: payload.photoUrl || null,
    biography: payload.biography.trim(),
    is_active: true,
  });
  if (error) {
    const diag = mapDiagnostic(error, 'Entidades responsáveis (INSERT)', 'public.responsible_entities', 'Erro ao registar entidade responsável.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return { ok: true };
}

export async function toggleResponsibleEntitySupabase(id: number, isActive: boolean): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Actualizar entidade responsável', 'public.responsible_entities');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { error } = await sb.from('responsible_entities').update({ is_active: isActive }).eq('id', id);
  if (error) return { ok: false, error: error.message, diagnostic: mapDiagnostic(error, 'Entidades (UPDATE)', 'public.responsible_entities', 'Erro ao actualizar entidade.') };
  return { ok: true };
}

export async function deleteResponsibleEntitySupabase(id: number): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Remover entidade responsável', 'public.responsible_entities');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { error } = await sb.from('responsible_entities').delete().eq('id', id);
  if (error) return { ok: false, error: error.message, diagnostic: mapDiagnostic(error, 'Entidades (DELETE)', 'public.responsible_entities', 'Erro ao remover entidade.') };
  return { ok: true };
}

export async function saveOrganizationSettingsSupabase(
  settings: Partial<OrganizationSettings>,
  supportConfig: SupportConfig,
): Promise<ServiceResult> {
  const { sb, diagnostic } = await getSbOrError('Guardar configurações', 'public.organization_settings');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };

  const { error } = await sb.from('organization_settings').upsert(
    {
      key: 'default',
      name: settings.name || 'Associação Rede de Raparigas em Acção',
      acronym: settings.acronym || 'ORERA',
      tagline: settings.tagline || '',
      history: settings.history || '',
      who_we_are: settings.whoWeAre || '',
      mission: settings.mission || '',
      vision: settings.vision || '',
      values_text: settings.valuesText || '',
      objectives: settings.objectives || '',
      org_structure: settings.orgStructure || '',
      leadership_json: settings.leadershipJson ?? [],
      email: settings.email || 'contacto@orera.org',
      phone: settings.phone || '',
      emergency_phone: settings.emergencyPhone || '',
      address: settings.address || '',
      social_links_json: settings.socialLinksJson ?? {},
      support_config_json: supportConfig,
      footer_note: settings.footerNote || '',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' },
  );

  if (error) {
    const diag = mapDiagnostic(error, 'Configurações (UPSERT)', 'public.organization_settings', 'Erro ao guardar configurações no Supabase.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return { ok: true };
}

export async function updateCommentSupabase(commentId: number, content: string): Promise<ServiceResult<PublicationComment>> {
  const { sb, diagnostic } = await getSbOrError('Editar comentário', 'public.publication_comments');
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };
  const { data, error } = await sb
    .from('publication_comments')
    .update({ content: content.trim() })
    .eq('id', commentId)
    .select('id, entity_type, entity_id, user_id, author_name, author_avatar, content, created_at')
    .single();
  if (error || !data) {
    const diag = mapDiagnostic(error, 'Comentários (UPDATE)', 'public.publication_comments', 'Não foi possível editar o comentário.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  return {
    ok: true,
    data: {
      id: Number(data.id),
      entityType: data.entity_type as PublicationComment['entityType'],
      entityId: Number(data.entity_id),
      userId: String(data.user_id),
      authorName: String(data.author_name),
      authorAvatar: data.author_avatar ? String(data.author_avatar) : null,
      content: String(data.content),
      createdAt: String(data.created_at),
    },
  };
}

export async function exportAdminCsvSupabase(type: string): Promise<ServiceResult<string>> {
  const table =
    type === 'members'
      ? 'memberships'
      : type === 'sos'
        ? 'support_requests'
        : type === 'events'
          ? 'events'
          : type === 'contacts'
            ? 'contact_messages'
            : 'projects';
  const { sb, diagnostic } = await getSbOrError(`Exportar ${type}`, `public.${table}`);
  if (!sb) return { ok: false, error: diagnostic?.message, diagnostic };

  const { data, error } = await sb.from(table).select('*').limit(1000);
  if (error) {
    const diag = mapDiagnostic(error, `Exportar CSV (${table})`, `public.${table}`, 'Não foi possível exportar os dados.');
    return { ok: false, error: diag.message, diagnostic: diag };
  }
  const rows = (data ?? []) as Record<string, unknown>[];
  if (rows.length === 0) return { ok: true, data: '' };
  const headers = Object.keys(rows[0]);
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\n');
  return { ok: true, data: csv };
}
