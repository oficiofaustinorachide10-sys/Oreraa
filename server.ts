import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { and, asc, count, desc, eq, ilike, ne, or, sql } from 'drizzle-orm';
import supabaseConfig from './supabase-config.json';
import { db, ensureDatabaseReady } from './src/db/index.ts';
import {
  activities,
  announcements,
  auditLogs,
  contactMessages,
  documents,
  eventRegistrations,
  events,
  gallery,
  internalMessages,
  memberCards,
  memberships,
  news,
  notifications,
  organizationSettings,
  partners,
  projects,
  publicationComments,
  publicationStars,
  publicationViews,
  suggestions,
  supportRequests,
  users,
} from './src/db/schema.ts';
import { ensureSeeded } from './src/db/seed.ts';
import {
  ALL_ROLES,
  optionalAuth,
  requireAuth,
  requireRole,
  type AuthRequest,
} from './src/middleware/auth.ts';

const app = express();
const PORT = Number(process.env['PORT'] || 3000);

app.set('trust proxy', 1);
app.use(express.json({ limit: '8mb' }));

const ADMIN_ROLES = ['administrador', 'superadministrador'];
const COORDINATION_ROLES = ['coordenador', 'administrador', 'superadministrador'];
const EDITORIAL_ROLES = ['editor', 'coordenador', 'administrador', 'superadministrador'];
const MEMBER_CAPABLE_ROLES = [
  'membro',
  'voluntario',
  'coordenador',
  'editor',
  'administrador',
  'superadministrador',
];

function sanitizeText(value: unknown, maxLen = 2000): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeImageSource(value: unknown, maxLen = 4_500_000): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLen) return null;
  if (
    /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)
  ) {
    return trimmed;
  }
  if (/^(\/)?(src\/)?assets\/[A-Za-z0-9/_.-]+$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || `item-${Date.now()}`
  );
}

async function logAudit(
  actorEmail: string,
  actorRole: string,
  action: string,
  entityType: string,
  entityId?: string | number,
  details?: string,
): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorEmail,
      actorRole,
      action,
      entityType,
      entityId: entityId !== undefined ? String(entityId) : null,
      details: details ?? null,
    });
  } catch (err) {
    console.error('Failed to record audit log:', err);
  }
}

async function ensureMemberCardForUser(userId: number): Promise<typeof memberCards.$inferSelect> {
  const existing = await db
    .select()
    .from(memberCards)
    .where(eq(memberCards.userId, userId))
    .limit(1);

  if (existing.length > 0) {
    return existing[0];
  }

  const year = new Date().getFullYear();
  const baseNumber = `ORERA-${year}${String(userId).padStart(3, '0')}`;
  const collision = await db
    .select({ id: memberCards.id })
    .from(memberCards)
    .where(eq(memberCards.cardNumber, baseNumber))
    .limit(1);

  const cardNumber =
    collision.length === 0
      ? baseNumber
      : `${baseNumber}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const verificationToken = crypto.randomBytes(16).toString('hex');
  const expiresAt = new Date();
  expiresAt.setFullYear(expiresAt.getFullYear() + 2);

  const [created] = await db
    .insert(memberCards)
    .values({
      userId,
      cardNumber,
      verificationToken,
      status: 'ativo',
      expiresAt,
    })
    .returning();

  return created;
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Public Supabase client configuration (read from build-time or runtime Secrets)
app.get('/api/auth/config', (_req, res) => {
  const rawUrl = (
    process.env['SUPABASE_URL'] ||
    process.env['VITE_SUPABASE_URL'] ||
    supabaseConfig.supabaseUrl ||
    ''
  ).trim();
  const anonKey = (
    process.env['SUPABASE_ANON_KEY'] ||
    process.env['VITE_SUPABASE_ANON_KEY'] ||
    supabaseConfig.supabaseAnonKey ||
    ''
  ).trim();

  if (!rawUrl || !anonKey) {
    res.json({ configured: false, supabaseUrl: null, supabaseAnonKey: null });
    return;
  }

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') {
      res.json({ configured: false, supabaseUrl: null, supabaseAnonKey: null });
      return;
    }
    res.json({
      configured: true,
      supabaseUrl: parsed.origin,
      supabaseAnonKey: anonKey,
    });
  } catch {
    res.json({ configured: false, supabaseUrl: null, supabaseAnonKey: null });
  }
});

type PublicationEntityType = 'news' | 'project' | 'event';

async function publicationExists(entityType: PublicationEntityType, entityId: number): Promise<boolean> {
  if (entityType === 'news') {
    const [row] = await db.select({ id: news.id }).from(news).where(eq(news.id, entityId)).limit(1);
    return Boolean(row);
  }
  if (entityType === 'project') {
    const [row] = await db.select({ id: projects.id }).from(projects).where(eq(projects.id, entityId)).limit(1);
    return Boolean(row);
  }
  const [row] = await db.select({ id: events.id }).from(events).where(eq(events.id, entityId)).limit(1);
  return Boolean(row);
}

async function getPublicationSummary(
  entityType: PublicationEntityType,
  entityId: number,
  viewerUserId?: number,
) {
  const starRows = await db
    .select({
      rating: publicationStars.rating,
      userId: publicationStars.userId,
    })
    .from(publicationStars)
    .where(and(eq(publicationStars.entityType, entityType), eq(publicationStars.entityId, entityId)));

  const [{ value: commentsCount }] = await db
    .select({ value: count() })
    .from(publicationComments)
    .where(
      and(eq(publicationComments.entityType, entityType), eq(publicationComments.entityId, entityId)),
    );

  const [viewRow] = await db
    .select({ viewsCount: publicationViews.viewsCount })
    .from(publicationViews)
    .where(and(eq(publicationViews.entityType, entityType), eq(publicationViews.entityId, entityId)))
    .limit(1);

  const ratingsCount = starRows.length;
  const totalStars = starRows.reduce((sum, r) => sum + Number(r.rating), 0);
  const averageStars = ratingsCount > 0 ? Number((totalStars / ratingsCount).toFixed(1)) : 0;
  const userRating = viewerUserId
    ? starRows.find((r) => r.userId === viewerUserId)?.rating ?? null
    : null;

  return {
    averageStars,
    ratingsCount,
    totalStars,
    likesCount: ratingsCount,
    userLiked: Boolean(userRating),
    viewsCount: Number(viewRow?.viewsCount ?? 0),
    commentsCount: Number(commentsCount),
    userRating,
  };
}

async function dispatchNewContentNotification(params: {
  contentType: 'news' | 'project' | 'event';
  id: number;
  title: string;
  summary: string;
}): Promise<void> {
  const labelMap = {
    news: 'Nova Publicação',
    project: 'Novo Projecto',
    event: 'Novo Evento',
  } as const;

  const siteBase = (
    process.env['PUBLIC_SITE_URL'] || 'https://oficiofaustinorachide10-sys.github.io/Oreraa'
  ).replace(/\/+$/, '');
  const contentUrl = `${siteBase}/#conteudo/${params.contentType}/${params.id}`;

  try {
    const allUsers = await db
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        notificationPrefs: users.notificationPrefs,
      })
      .from(users);

    const emailRecipients = allUsers.filter(
      (u) => u.email && !u.email.endsWith('@orera.local') && u.notificationPrefs?.emailAlerts !== false,
    );

    if (allUsers.length > 0) {
      await db.insert(notifications).values(
        allUsers.map((u) => ({
          userId: u.id,
          title: `${labelMap[params.contentType]}: ${params.title}`,
          message: `${params.summary.slice(0, 160)} — ${contentUrl}`,
          type: params.contentType === 'event' ? 'evento' : 'info',
        })),
      );
    }

    const resendKey = process.env['RESEND_API_KEY']?.trim();
    const fromEmail =
      process.env['RESEND_FROM_EMAIL']?.trim() || 'ORERA <notificacoes@orera.org>';

    if (resendKey && emailRecipients.length > 0) {
      const subject = `[ORERA] ${labelMap[params.contentType]}: ${params.title}`;
      const safeTitle = escapeHtml(params.title);
      const safeSummary = escapeHtml(params.summary);
      const html = `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; color: #1c1917;">
          <h2 style="color: #4C1D95;">${labelMap[params.contentType]} na Plataforma ORERA</h2>
          <h3 style="margin-bottom: 8px;">${safeTitle}</h3>
          <p style="line-height: 1.6; color: #44403c;">${safeSummary}</p>
          <p style="margin-top: 20px;">
            <a href="${contentUrl}" style="background:#4C1D95;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:bold;">
              Ver conteúdo na plataforma
            </a>
          </p>
        </div>
      `;

      for (let i = 0; i < emailRecipients.length; i += 50) {
        const batch = emailRecipients.slice(i, i + 50).map((r) => ({
          from: fromEmail,
          to: [r.email],
          subject,
          html,
        }));
        await fetch('https://api.resend.com/emails/batch', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(batch),
        }).catch((err) => console.error('Resend batch dispatch error:', err));
      }
      return;
    }

    // Fallback: invoke Supabase Edge Function if service role key is configured
    const serviceRoleKey = process.env['SUPABASE_SERVICE_ROLE_KEY']?.trim();
    const sbUrl = (
      process.env['SUPABASE_URL'] ||
      process.env['VITE_SUPABASE_URL'] ||
      supabaseConfig.supabaseUrl ||
      ''
    ).trim();
    if (serviceRoleKey && sbUrl) {
      await fetch(`${sbUrl.replace(/\/+$/, '')}/functions/v1/notify-new-content`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${serviceRoleKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contentType: params.contentType,
          id: params.id,
          title: params.title,
          summary: params.summary,
          url: contentUrl,
        }),
      }).catch((err) => console.error('Edge function email dispatch error:', err));
    }
  } catch (err) {
    console.error('Failed to dispatch new content notification:', err);
  }
}

async function sendWelcomeEmailForUser(user: {
  id: number;
  email: string;
  displayName: string;
  welcomeEmailSent: boolean;
}): Promise<{ sent: boolean; alreadySent: boolean }> {
  if (user.welcomeEmailSent) {
    return { sent: false, alreadySent: true };
  }
  if (!user.email || user.email.endsWith('@orera.local')) {
    return { sent: false, alreadySent: false };
  }

  try {
    const [marked] = await db
      .update(users)
      .set({ welcomeEmailSent: true, updatedAt: new Date() })
      .where(and(eq(users.id, user.id), eq(users.welcomeEmailSent, false)))
      .returning({ id: users.id });

    if (!marked) {
      return { sent: false, alreadySent: true };
    }

    await db.insert(notifications).values({
      userId: user.id,
      title: 'Bem-vinda(o) à Rede ORERA!',
      message: `Olá ${user.displayName}, a sua conta foi criada e autenticada com sucesso na plataforma ORERA.`,
      type: 'sucesso',
    });

    const siteBase = (
      process.env['PUBLIC_SITE_URL'] || 'https://oficiofaustinorachide10-sys.github.io/Oreraa'
    ).replace(/\/+$/, '');
    const resendKey = process.env['RESEND_API_KEY']?.trim();
    const fromEmail =
      process.env['RESEND_FROM_EMAIL']?.trim() || 'ORERA <notificacoes@orera.org>';

    const safeName = escapeHtml(user.displayName || 'Membro ORERA');
    const html = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #ede9fe; border-radius: 16px; overflow: hidden; background: #ffffff;">
        <div style="background: linear-gradient(135deg, #4C1D95, #6D28D9); padding: 28px; color: #ffffff;">
          <p style="margin: 0; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; opacity: 0.9;">ORERA — Associação Rede de Raparigas em Acção</p>
          <h1 style="margin: 8px 0 0; font-size: 22px; line-height: 1.3;">Bem-vinda(o) à nossa rede!</h1>
        </div>
        <div style="padding: 28px; color: #1c1917;">
          <p style="margin: 0 0 14px; font-size: 15px;">Olá, <strong>${safeName}</strong>,</p>
          <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.65; color: #44403c;">
            É uma alegria receber você na plataforma digital da <strong>ORERA — Associação Rede de Raparigas em Acção</strong>. A sua conta Google foi criada e sincronizada com sucesso.
          </p>
          <p style="margin: 0 0 22px; font-size: 14px; line-height: 1.65; color: #44403c;">
            Já pode personalizar a sua fotografia de perfil, interagir com estrelas e comentários nos projectos, acompanhar eventos comunitários ou submeter a sua candidatura a membro para emissão do Cartão Digital.
          </p>
          <a href="${escapeHtml(siteBase)}" style="display: inline-block; background: #5B21B6; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 13px; padding: 12px 24px; border-radius: 999px;">
            Aceder à Plataforma ORERA →
          </a>
          <p style="margin: 24px 0 0; font-size: 12px; color: #78716c;">
            Juntas por uma sociedade mais justa e igualitária.<br />
            Associação Rede de Raparigas em Acção (ORERA)
          </p>
        </div>
      </div>
    `;

    if (resendKey) {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [user.email],
          subject: 'Bem-vinda(o) à ORERA — Rede de Raparigas em Acção!',
          html,
        }),
      });
      return { sent: response.ok, alreadySent: false };
    }

    const serviceRoleKey = process.env['SUPABASE_SERVICE_ROLE_KEY']?.trim();
    const sbUrl = (
      process.env['SUPABASE_URL'] ||
      process.env['VITE_SUPABASE_URL'] ||
      supabaseConfig.supabaseUrl ||
      ''
    ).trim();
    if (serviceRoleKey && sbUrl) {
      const response = await fetch(`${sbUrl.replace(/\/+$/, '')}/functions/v1/send-welcome-email`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${serviceRoleKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: user.email,
          displayName: user.displayName,
        }),
      });
      return { sent: response.ok, alreadySent: false };
    }

    return { sent: false, alreadySent: false };
  } catch (err) {
    console.error('Failed to send welcome email:', err);
    return { sent: false, alreadySent: false };
  }
}

async function notifyUsersAboutEvent(
  eventRow: typeof events.$inferSelect,
  kind: 'created' | 'updated',
): Promise<void> {
  try {
    const allUsers = await db
      .select({
        id: users.id,
        notificationPrefs: users.notificationPrefs,
      })
      .from(users);

    const recipients = allUsers.filter((u) => u.notificationPrefs?.eventAlerts !== false);
    if (recipients.length === 0) return;

    const title =
      kind === 'created'
        ? `Novo Evento: ${eventRow.title}`
        : `Actualização de Evento: ${eventRow.title}`;
    const message =
      kind === 'created'
        ? `${eventRow.eventDate} às ${eventRow.eventTime} · ${eventRow.location}. ${eventRow.description.slice(0, 140)}`
        : `Estado: ${eventRow.status} · ${eventRow.eventDate} às ${eventRow.eventTime} · ${eventRow.location}.`;
    const type = eventRow.status === 'Cancelado' ? 'urgente' : 'evento';

    await db.insert(notifications).values(
      recipients.map((u) => ({
        userId: u.id,
        title,
        message,
        type,
      })),
    );
  } catch (err) {
    console.error('Failed to broadcast event notification:', err);
  }
}

// Public bootstrap (Portal Público)
app.get('/api/public/bootstrap', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();

    const [settingsRow] = await db.select().from(organizationSettings).limit(1);
    const projectRows = await db.select().from(projects).orderBy(desc(projects.createdAt));
    const activityRows = await db.select().from(activities).orderBy(desc(activities.activityDate));
    const newsRows = await db
      .select()
      .from(news)
      .where(eq(news.status, 'Publicado'))
      .orderBy(desc(news.publishedAt));
    const eventRows = await db.select().from(events).orderBy(events.eventDate);
    const registrationCounts = await db
      .select({
        eventId: eventRegistrations.eventId,
        total: count(),
      })
      .from(eventRegistrations)
      .groupBy(eventRegistrations.eventId);
    const partnerRows = await db
      .select({
        id: partners.id,
        organizationName: partners.organizationName,
        sector: partners.sector,
        description: partners.description,
        logoUrl: partners.logoUrl,
        website: partners.website,
        status: partners.status,
        isDemo: partners.isDemo,
      })
      .from(partners)
      .where(eq(partners.status, 'aprovado'))
      .orderBy(partners.organizationName);
    const allGalleryRows = await db
      .select()
      .from(gallery)
      .where(eq(gallery.hasConsent, true))
      .orderBy(asc(gallery.id));
    const galleryRows = allGalleryRows
      .filter((g) => g.album !== 'Carrossel Hero')
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const heroSlideRows = allGalleryRows
      .filter((g) => g.album === 'Carrossel Hero')
      .map((g) => ({
        id: g.id,
        image: g.mediaUrl,
        alt: g.title,
        caption: g.caption,
        createdAt: new Date(g.createdAt).toISOString(),
      }));
    const publicDocs = await db
      .select()
      .from(documents)
      .where(eq(documents.visibility, 'publico'))
      .orderBy(desc(documents.createdAt));
    const publicAnnouncements = await db
      .select()
      .from(announcements)
      .where(eq(announcements.audience, 'todos'))
      .orderBy(desc(announcements.createdAt))
      .limit(5);

    const allStars = await db
      .select({
        entityType: publicationStars.entityType,
        entityId: publicationStars.entityId,
        userId: publicationStars.userId,
        rating: publicationStars.rating,
      })
      .from(publicationStars);

    const allCommentCounts = await db
      .select({
        entityType: publicationComments.entityType,
        entityId: publicationComments.entityId,
        total: count(),
      })
      .from(publicationComments)
      .groupBy(publicationComments.entityType, publicationComments.entityId);

    const viewerId = req.dbUser?.id;
    const engagementBucket = new Map<
      string,
      { totalStars: number; ratingsCount: number; commentsCount: number; userRating: number | null }
    >();

    for (const s of allStars) {
      const key = `${s.entityType}:${s.entityId}`;
      const cur = engagementBucket.get(key) ?? {
        totalStars: 0,
        ratingsCount: 0,
        commentsCount: 0,
        userRating: null,
      };
      cur.totalStars += Number(s.rating);
      cur.ratingsCount += 1;
      if (viewerId && s.userId === viewerId) {
        cur.userRating = Number(s.rating);
      }
      engagementBucket.set(key, cur);
    }

    for (const c of allCommentCounts) {
      const key = `${c.entityType}:${c.entityId}`;
      const cur = engagementBucket.get(key) ?? {
        totalStars: 0,
        ratingsCount: 0,
        commentsCount: 0,
        userRating: null,
      };
      cur.commentsCount = Number(c.total);
      engagementBucket.set(key, cur);
    }

    const allViewRows = await db
      .select({
        entityType: publicationViews.entityType,
        entityId: publicationViews.entityId,
        viewsCount: publicationViews.viewsCount,
      })
      .from(publicationViews);

    const [{ value: activeMembersCount }] = await db
      .select({ value: count() })
      .from(users);

    const viewMap = new Map<string, number>();
    for (const v of allViewRows) {
      viewMap.set(`${v.entityType}:${v.entityId}`, Number(v.viewsCount));
    }

    const getEngagement = (entityType: PublicationEntityType, id: number) => {
      const key = `${entityType}:${id}`;
      const cur = engagementBucket.get(key);
      const viewsCount = viewMap.get(key) ?? 0;
      if (!cur) {
        return {
          averageStars: 0,
          ratingsCount: 0,
          totalStars: 0,
          likesCount: 0,
          userLiked: false,
          viewsCount,
          commentsCount: 0,
          userRating: null,
        };
      }
      return {
        averageStars:
          cur.ratingsCount > 0 ? Number((cur.totalStars / cur.ratingsCount).toFixed(1)) : 0,
        ratingsCount: cur.ratingsCount,
        totalStars: cur.totalStars,
        likesCount: cur.ratingsCount,
        userLiked: Boolean(cur.userRating),
        viewsCount,
        commentsCount: cur.commentsCount,
        userRating: cur.userRating,
      };
    };

    const regCountMap = new Map<number, number>();
    for (const r of registrationCounts) {
      regCountMap.set(r.eventId, Number(r.total));
    }

    const enrichedProjects = projectRows.map((p) => ({
      ...p,
      engagement: getEngagement('project', p.id),
    }));

    const enrichedNews = newsRows.map((n) => ({
      ...n,
      engagement: getEngagement('news', n.id),
    }));

    const enrichedEvents = eventRows.map((ev) => ({
      ...ev,
      registeredCount: regCountMap.get(ev.id) ?? 0,
      engagement: getEngagement('event', ev.id),
    }));

    res.json({
      settings: settingsRow ?? null,
      projects: enrichedProjects,
      activities: activityRows,
      news: enrichedNews,
      events: enrichedEvents,
      partners: partnerRows,
      gallery: galleryRows,
      heroSlides: heroSlideRows,
      documents: publicDocs,
      announcements: publicAnnouncements,
      activeMembersCount: Number(activeMembersCount),
    });
  } catch (error) {
    console.error('Failed to load public bootstrap:', error);
    res.status(500).json({ error: 'Não foi possível carregar os dados públicos da plataforma.' });
  }
});

app.get('/api/public/stats', async (_req, res) => {
  try {
    await ensureSeeded();
    const [{ value: activeMembersCount }] = await db.select({ value: count() }).from(users);
    res.json({ activeMembersCount: Number(activeMembersCount) });
  } catch {
    res.json({ activeMembersCount: 0 });
  }
});

// Public / Authenticated Publication Comments & Star Ratings (Stars instead of likes)
app.get('/api/publications/:entityType/:entityId/feedback', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const entityTypeRaw = sanitizeText(req.params.entityType, 20);
    if (!['news', 'project', 'event'].includes(entityTypeRaw)) {
      res.status(400).json({ error: 'Tipo de publicação inválido.' });
      return;
    }
    const entityType = entityTypeRaw as PublicationEntityType;
    const entityId = Number(req.params.entityId);
    if (!Number.isInteger(entityId) || entityId <= 0) {
      res.status(400).json({ error: 'Publicação inválida.' });
      return;
    }

    const summary = await getPublicationSummary(entityType, entityId, req.dbUser?.id);
    const comments = await db
      .select()
      .from(publicationComments)
      .where(
        and(eq(publicationComments.entityType, entityType), eq(publicationComments.entityId, entityId)),
      )
      .orderBy(desc(publicationComments.createdAt));

    res.json({ summary, comments });
  } catch (error) {
    console.error('Load publication feedback error:', error);
    res.status(500).json({ error: 'Erro ao carregar comentários e estrelas da publicação.' });
  }
});

app.post('/api/publications/:entityType/:entityId/like', requireAuth, async (req: AuthRequest, res) => {
  try {
    const entityTypeRaw = sanitizeText(req.params.entityType, 20);
    if (!['news', 'project', 'event'].includes(entityTypeRaw)) {
      res.status(400).json({ error: 'Tipo de publicação inválido.' });
      return;
    }
    const entityType = entityTypeRaw as PublicationEntityType;
    const entityId = Number(req.params.entityId);
    if (!Number.isInteger(entityId) || entityId <= 0) {
      res.status(400).json({ error: 'Publicação inválida.' });
      return;
    }

    const exists = await publicationExists(entityType, entityId);
    if (!exists) {
      res.status(404).json({ error: 'Publicação não encontrada.' });
      return;
    }

    const existing = await db
      .select({ id: publicationStars.id })
      .from(publicationStars)
      .where(
        and(
          eq(publicationStars.entityType, entityType),
          eq(publicationStars.entityId, entityId),
          eq(publicationStars.userId, req.dbUser!.id),
        ),
      )
      .limit(1);

    let liked = false;
    if (existing.length > 0) {
      await db
        .delete(publicationStars)
        .where(eq(publicationStars.id, existing[0].id));
      liked = false;
    } else {
      await db.insert(publicationStars).values({
        entityType,
        entityId,
        userId: req.dbUser!.id,
        rating: 1,
      });
      liked = true;
    }

    const summary = await getPublicationSummary(entityType, entityId, req.dbUser!.id);
    res.json({ liked, summary });
  } catch (error) {
    console.error('Toggle star like error:', error);
    res.status(500).json({ error: 'Erro ao registar reacção em estrela.' });
  }
});

app.post('/api/publications/:entityType/:entityId/view', async (req, res) => {
  try {
    await ensureSeeded();
    const entityTypeRaw = sanitizeText(req.params.entityType, 20);
    if (!['news', 'project', 'event'].includes(entityTypeRaw)) {
      res.status(400).json({ error: 'Tipo de publicação inválido.' });
      return;
    }
    const entityType = entityTypeRaw as PublicationEntityType;
    const entityId = Number(req.params.entityId);
    if (!Number.isInteger(entityId) || entityId <= 0) {
      res.status(400).json({ error: 'Publicação inválida.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(publicationViews)
      .where(and(eq(publicationViews.entityType, entityType), eq(publicationViews.entityId, entityId)))
      .limit(1);

    let viewsCount = 1;
    if (existing) {
      viewsCount = Number(existing.viewsCount) + 1;
      await db
        .update(publicationViews)
        .set({ viewsCount, updatedAt: new Date() })
        .where(eq(publicationViews.id, existing.id));
    } else {
      await db.insert(publicationViews).values({
        entityType,
        entityId,
        viewsCount: 1,
      });
    }

    res.json({ viewsCount });
  } catch (error) {
    console.error('Increment view count error:', error);
    res.status(500).json({ error: 'Erro ao registar visualização.' });
  }
});

app.post('/api/publications/:entityType/:entityId/stars', requireAuth, async (req: AuthRequest, res) => {
  try {
    const entityTypeRaw = sanitizeText(req.params.entityType, 20);
    if (!['news', 'project', 'event'].includes(entityTypeRaw)) {
      res.status(400).json({ error: 'Tipo de publicação inválido.' });
      return;
    }
    const entityType = entityTypeRaw as PublicationEntityType;
    const entityId = Number(req.params.entityId);
    const rating = Number(req.body?.rating) || 1;

    if (!Number.isInteger(entityId) || entityId <= 0) {
      res.status(400).json({ error: 'Publicação inválida.' });
      return;
    }

    const exists = await publicationExists(entityType, entityId);
    if (!exists) {
      res.status(404).json({ error: 'Publicação não encontrada.' });
      return;
    }

    await db
      .insert(publicationStars)
      .values({
        entityType,
        entityId,
        userId: req.dbUser!.id,
        rating,
      })
      .onConflictDoUpdate({
        target: [publicationStars.entityType, publicationStars.entityId, publicationStars.userId],
        set: {
          rating,
          updatedAt: new Date(),
        },
      });

    const summary = await getPublicationSummary(entityType, entityId, req.dbUser!.id);
    res.json({ summary, message: 'Estrela registada.' });
  } catch (error) {
    console.error('Rate publication error:', error);
    res.status(500).json({ error: 'Erro ao atribuir estrela à publicação.' });
  }
});

app.post('/api/publications/:entityType/:entityId/comments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const entityTypeRaw = sanitizeText(req.params.entityType, 20);
    if (!['news', 'project', 'event'].includes(entityTypeRaw)) {
      res.status(400).json({ error: 'Tipo de publicação inválido.' });
      return;
    }
    const entityType = entityTypeRaw as PublicationEntityType;
    const entityId = Number(req.params.entityId);
    const content = sanitizeText(req.body?.content, 1500);

    if (!Number.isInteger(entityId) || entityId <= 0) {
      res.status(400).json({ error: 'Publicação inválida.' });
      return;
    }
    if (!content || content.length < 2) {
      res.status(400).json({ error: 'Escreva um comentário antes de publicar.' });
      return;
    }

    const exists = await publicationExists(entityType, entityId);
    if (!exists) {
      res.status(404).json({ error: 'Publicação não encontrada.' });
      return;
    }

    const [created] = await db
      .insert(publicationComments)
      .values({
        entityType,
        entityId,
        userId: req.dbUser!.id,
        authorName: req.dbUser!.displayName,
        authorAvatar: req.dbUser!.avatarUrl,
        content,
      })
      .returning();

    const summary = await getPublicationSummary(entityType, entityId, req.dbUser!.id);
    res.status(201).json({ comment: created, summary });
  } catch (error) {
    console.error('Create publication comment error:', error);
    res.status(500).json({ error: 'Erro ao publicar comentário.' });
  }
});

app.delete('/api/publications/comments/:commentId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const commentId = Number(req.params.commentId);
    if (!Number.isInteger(commentId) || commentId <= 0) {
      res.status(400).json({ error: 'Comentário inválido.' });
      return;
    }
    const [comment] = await db
      .select()
      .from(publicationComments)
      .where(eq(publicationComments.id, commentId))
      .limit(1);

    if (!comment) {
      res.status(404).json({ error: 'Comentário não encontrado.' });
      return;
    }

    const isModerator = EDITORIAL_ROLES.includes(req.dbUser!.role);
    if (comment.userId !== req.dbUser!.id && !isModerator) {
      res.status(403).json({ error: 'Sem permissão para remover este comentário.' });
      return;
    }

    await db.delete(publicationComments).where(eq(publicationComments.id, commentId));
    const summary = await getPublicationSummary(
      comment.entityType as PublicationEntityType,
      comment.entityId,
      req.dbUser!.id,
    );
    res.json({ ok: true, summary });
  } catch (error) {
    console.error('Delete comment error:', error);
    res.status(500).json({ error: 'Erro ao eliminar comentário.' });
  }
});

// EMERGENCY SOS / VIOLENCE COMPLAINT (NO REGISTRATION REQUIRED)
app.post('/api/sos', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const phone = sanitizeText(req.body?.phone, 40);
    const description = sanitizeText(req.body?.description, 4000);
    const violenceType = sanitizeText(req.body?.violenceType, 120) || 'Pedido de Socorro / Violência';
    const reporterName = sanitizeText(req.body?.reporterName, 120) || null;
    const location = sanitizeText(req.body?.location, 200) || null;
    const urgencyRaw = sanitizeText(req.body?.urgency, 20);
    const urgency = ['critica', 'alta', 'media'].includes(urgencyRaw) ? urgencyRaw : 'critica';

    if (!phone || phone.length < 6) {
      res.status(400).json({
        error: 'Por favor, indique o seu número de telemóvel para que a nossa equipa possa ligar.',
      });
      return;
    }

    if (!description || description.length < 8) {
      res.status(400).json({
        error: 'Por favor, descreva brevemente o que está a acontecer para podermos ajudar melhor.',
      });
      return;
    }

    const year = new Date().getFullYear();
    const randomCode = crypto.randomInt(1000, 9999);
    const referenceCode = `SOS-${year}-${randomCode}`;

    const [created] = await db
      .insert(supportRequests)
      .values({
        referenceCode,
        isEmergency: true,
        urgency,
        reporterName,
        phone,
        location,
        violenceType,
        description,
        userId: req.dbUser?.id ?? null,
        status: 'Novo',
      })
      .returning();

    // Notify coordination/admin users internally
    const staffUsers = await db
      .select({ id: users.id })
      .from(users)
      .where(
        or(
          eq(users.role, 'superadministrador'),
          eq(users.role, 'administrador'),
          eq(users.role, 'coordenador'),
        ),
      );

    if (staffUsers.length > 0) {
      await db.insert(notifications).values(
        staffUsers.map((staff) => ({
          userId: staff.id,
          title: `Alerta SOS (${referenceCode})`,
          message: `Novo pedido de socorro urgente (${violenceType}). Contacto telefónico registado para retorno imediato.`,
          type: 'urgente',
        })),
      );
    }

    res.status(201).json({
      referenceCode: created.referenceCode,
      status: created.status,
      message:
        'O seu pedido de socorro foi recebido com sigilo total. A equipa da ORERA já recebeu o seu número e irá contactá-la o mais rapidamente possível.',
    });
  } catch (error) {
    console.error('Failed to submit SOS request:', error);
    res.status(500).json({ error: 'Erro ao registar o pedido de socorro. Tente novamente.' });
  }
});

// Public minimal SOS status lookup (never returns PII or description)
app.get('/api/sos/status/:referenceCode', async (req, res) => {
  try {
    const code = sanitizeText(req.params.referenceCode, 40).toUpperCase();
    if (!code) {
      res.status(400).json({ error: 'Código de referência inválido.' });
      return;
    }
    const [row] = await db
      .select({
        referenceCode: supportRequests.referenceCode,
        status: supportRequests.status,
        updatedAt: supportRequests.updatedAt,
      })
      .from(supportRequests)
      .where(eq(supportRequests.referenceCode, code))
      .limit(1);

    if (!row) {
      res.status(404).json({ error: 'Código de acompanhamento não encontrado.' });
      return;
    }

    res.json(row);
  } catch (error) {
    console.error('Failed to query SOS status:', error);
    res.status(500).json({ error: 'Erro ao consultar o estado do pedido.' });
  }
});

// Public Contact Form
app.post('/api/contact', async (req, res) => {
  try {
    const name = sanitizeText(req.body?.name, 120);
    const email = sanitizeText(req.body?.email, 160);
    const phone = sanitizeText(req.body?.phone, 40) || null;
    const subject = sanitizeText(req.body?.subject, 160);
    const message = sanitizeText(req.body?.message, 3000);

    if (!name || !email || !subject || !message) {
      res.status(400).json({ error: 'Preencha todos os campos obrigatórios.' });
      return;
    }

    await db.insert(contactMessages).values({
      name,
      email,
      phone,
      subject,
      message,
    });

    res.status(201).json({
      message: 'Mensagem enviada com sucesso. A equipa da ORERA responderá em breve.',
    });
  } catch (error) {
    console.error('Failed to save contact message:', error);
    res.status(500).json({ error: 'Erro ao enviar mensagem.' });
  }
});

// Public Online Event Registration
app.post('/api/events/:id/register', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const eventId = Number(req.params.id);
    if (!Number.isInteger(eventId) || eventId <= 0) {
      res.status(400).json({ error: 'Evento inválido.' });
      return;
    }

    const participantName = sanitizeText(req.body?.participantName, 120);
    const participantEmail = sanitizeText(req.body?.participantEmail, 160).toLowerCase();
    const participantPhone = sanitizeText(req.body?.participantPhone, 40) || null;

    if (!participantName || !participantEmail) {
      res.status(400).json({ error: 'Nome e correio electrónico são obrigatórios.' });
      return;
    }

    const [eventRow] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
    if (!eventRow) {
      res.status(404).json({ error: 'Evento não encontrado.' });
      return;
    }
    if (eventRow.status === 'Cancelado') {
      res.status(400).json({ error: 'Este evento foi cancelado.' });
      return;
    }

    const existing = await db
      .select()
      .from(eventRegistrations)
      .where(
        and(
          eq(eventRegistrations.eventId, eventId),
          eq(eventRegistrations.participantEmail, participantEmail),
        ),
      )
      .limit(1);

    if (existing.length > 0) {
      res.status(409).json({ error: 'Este correio electrónico já está inscrito neste evento.' });
      return;
    }

    if (eventRow.maxParticipants !== null && eventRow.maxParticipants > 0) {
      const [{ value: currentRegs }] = await db
        .select({ value: count() })
        .from(eventRegistrations)
        .where(eq(eventRegistrations.eventId, eventId));
      if (Number(currentRegs) >= eventRow.maxParticipants) {
        res.status(400).json({ error: 'Limite de participantes atingido para este evento.' });
        return;
      }
    }

    const [reg] = await db
      .insert(eventRegistrations)
      .values({
        eventId,
        userId: req.dbUser?.id ?? null,
        participantName,
        participantEmail,
        participantPhone,
        status: 'Confirmada',
      })
      .returning();

    res.status(201).json({
      registration: reg,
      message: `Inscrição confirmada para "${eventRow.title}".`,
    });
  } catch (error) {
    console.error('Event registration error:', error);
    res.status(500).json({ error: 'Erro ao concluir inscrição no evento.' });
  }
});

// Public QR Card Verification (privacy-preserving: NO email, phone, address, or personal data)
app.get('/api/cards/verify/:token', async (req, res) => {
  try {
    const token = sanitizeText(req.params.token, 80);
    if (!token) {
      res.status(400).json({ error: 'Token de verificação inválido.' });
      return;
    }

    const rows = await db
      .select({
        cardNumber: memberCards.cardNumber,
        status: memberCards.status,
        issuedAt: memberCards.issuedAt,
        expiresAt: memberCards.expiresAt,
        memberName: users.displayName,
        memberRole: users.role,
        memberType: memberships.memberType,
      })
      .from(memberCards)
      .innerJoin(users, eq(memberCards.userId, users.id))
      .leftJoin(memberships, eq(memberships.userId, users.id))
      .where(eq(memberCards.verificationToken, token))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ valid: false, error: 'Cartão de membro não encontrado ou inválido.' });
      return;
    }

    const card = rows[0];
    const isExpired = new Date(card.expiresAt).getTime() < Date.now();
    const isActive = card.status === 'ativo';
    res.json({
      valid: isActive && !isExpired,
      cardNumber: card.cardNumber,
      memberName: card.memberName,
      memberRole: card.memberRole,
      memberType: card.memberType || 'membro',
      status: isExpired ? 'expirado' : isActive ? 'ativo' : 'inativo',
      issuedAt: card.issuedAt,
      expiresAt: card.expiresAt,
    });
  } catch (error) {
    console.error('Card verification error:', error);
    res.status(500).json({ error: 'Erro ao verificar autenticidade do cartão.' });
  }
});

// Authenticated User Session & Profile
app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const user = req.dbUser!;

    const [membership] = await db
      .select()
      .from(memberships)
      .where(eq(memberships.userId, user.id))
      .limit(1);

    let [card] = await db
      .select()
      .from(memberCards)
      .where(eq(memberCards.userId, user.id))
      .limit(1);

    // If user already holds an approved member/staff role without a card, auto-issue
    if (!card && MEMBER_CAPABLE_ROLES.includes(user.role)) {
      card = await ensureMemberCardForUser(user.id);
    }

    const [partner] = await db
      .select()
      .from(partners)
      .where(eq(partners.userId, user.id))
      .limit(1);

    const [{ value: unreadNotifications }] = await db
      .select({ value: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, user.id), eq(notifications.isRead, false)));

    if (!user.welcomeEmailSent) {
      void sendWelcomeEmailForUser(user);
    }

    res.json({
      user,
      membership: membership ?? null,
      card: card ?? null,
      partner: partner ?? null,
      unreadNotifications: Number(unreadNotifications),
      needsDisplayNameSetup: !user.profileCompleted,
      isReturningUser: Boolean(user.profileCompleted),
    });
  } catch (error) {
    console.error('Failed to fetch session profile:', error);
    res.status(500).json({ error: 'Erro ao carregar o perfil do utilizador.' });
  }
});

app.post('/api/auth/welcome-email', requireAuth, async (req: AuthRequest, res) => {
  try {
    const result = await sendWelcomeEmailForUser(req.dbUser!);
    res.json({ ok: true, ...result });
  } catch (error) {
    console.error('Welcome email endpoint error:', error);
    res.status(500).json({ error: 'Erro ao enviar e-mail de boas-vindas.' });
  }
});

app.patch('/api/me/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const displayName = sanitizeText(req.body?.displayName, 120) || user.displayName;
    const phone = sanitizeText(req.body?.phone, 40) || null;
    const province = sanitizeText(req.body?.province, 80) || null;
    const district = sanitizeText(req.body?.district, 80) || null;
    const bio = sanitizeText(req.body?.bio, 1000) || null;
    const rawAvatar = req.body?.avatarUrl;
    const avatarUrl =
      rawAvatar === undefined
        ? user.avatarUrl
        : rawAvatar === '' || rawAvatar === null
          ? null
          : sanitizeImageSource(rawAvatar) ?? user.avatarUrl;
    const photoConsent =
      req.body?.photoConsent !== undefined ? Boolean(req.body?.photoConsent) : user.photoConsent;
    const isMinor = req.body?.isMinor !== undefined ? Boolean(req.body?.isMinor) : user.isMinor;
    const guardianConsent =
      req.body?.guardianConsent !== undefined
        ? Boolean(req.body?.guardianConsent)
        : user.guardianConsent;
    const prefs = req.body?.notificationPrefs;
    const notificationPrefs =
      prefs && typeof prefs === 'object'
        ? {
            emailAlerts: Boolean(prefs.emailAlerts),
            eventAlerts: Boolean(prefs.eventAlerts),
            activityAlerts: Boolean(prefs.activityAlerts),
          }
        : user.notificationPrefs;

    const [updated] = await db
      .update(users)
      .set({
        displayName,
        phone,
        province,
        district,
        bio,
        avatarUrl,
        photoConsent,
        isMinor,
        guardianConsent,
        profileCompleted: true,
        notificationPrefs,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id))
      .returning();

    res.json({ user: updated, message: 'Perfil atualizado com sucesso.' });
  } catch (error) {
    console.error('Profile update failed:', error);
    res.status(500).json({ error: 'Erro ao atualizar perfil.' });
  }
});

// Apply for Membership / Volunteer (NEVER allows self-assigning admin role)
app.post('/api/memberships/apply', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const memberTypeRaw = sanitizeText(req.body?.memberType, 40);
    const memberType = ['membro', 'voluntario'].includes(memberTypeRaw) ? memberTypeRaw : 'membro';
    const motivation = sanitizeText(req.body?.motivation, 2000);
    const skills = sanitizeText(req.body?.skills, 500);

    if (!motivation) {
      res.status(400).json({ error: 'Indique a sua motivação para aderir à ORERA.' });
      return;
    }

    const existing = await db
      .select()
      .from(memberships)
      .where(eq(memberships.userId, user.id))
      .limit(1);

    if (existing.length > 0) {
      const [updated] = await db
        .update(memberships)
        .set({
          memberType,
          motivation,
          skills,
          status: existing[0].status === 'aprovado' ? 'aprovado' : 'pendente',
          updatedAt: new Date(),
        })
        .where(eq(memberships.id, existing[0].id))
        .returning();
      res.json({
        membership: updated,
        message: 'Pedido de adesão atualizado e submetido para análise da administração.',
      });
      return;
    }

    const [created] = await db
      .insert(memberships)
      .values({
        userId: user.id,
        memberType,
        motivation,
        skills,
        status: 'pendente',
      })
      .returning();

    res.status(201).json({
      membership: created,
      message: 'Candidatura a membro registada! Aguarda aprovação da administração.',
    });
  } catch (error) {
    console.error('Membership apply error:', error);
    res.status(500).json({ error: 'Erro ao submeter pedido de adesão.' });
  }
});

// Apply as Partner Organization
app.post('/api/partners/apply', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const organizationName = sanitizeText(req.body?.organizationName, 160);
    const sector = sanitizeText(req.body?.sector, 120);
    const description = sanitizeText(req.body?.description, 2000);
    const website = sanitizeText(req.body?.website, 240) || null;
    const contactEmail = sanitizeText(req.body?.contactEmail, 160) || user.email;
    const contactPhone = sanitizeText(req.body?.contactPhone, 40) || null;

    if (!organizationName || !sector || !description) {
      res.status(400).json({
        error: 'Nome da organização, sector e descrição da parceria são obrigatórios.',
      });
      return;
    }

    const existing = await db
      .select()
      .from(partners)
      .where(eq(partners.userId, user.id))
      .limit(1);

    if (existing.length > 0) {
      const [updated] = await db
        .update(partners)
        .set({
          organizationName,
          sector,
          description,
          website,
          contactEmail,
          contactPhone,
          status: existing[0].status === 'aprovado' ? 'aprovado' : 'pendente',
          updatedAt: new Date(),
        })
        .where(eq(partners.id, existing[0].id))
        .returning();
      res.json({
        partner: updated,
        message: 'Registo de parceiro atualizado. Aguarda validação institucional.',
      });
      return;
    }

    const [created] = await db
      .insert(partners)
      .values({
        userId: user.id,
        organizationName,
        sector,
        description,
        website,
        contactEmail,
        contactPhone,
        status: 'pendente',
      })
      .returning();

    res.status(201).json({
      partner: created,
      message: 'Pedido de parceria enviado com sucesso! Ficará pendente de aprovação.',
    });
  } catch (error) {
    console.error('Partner apply error:', error);
    res.status(500).json({ error: 'Erro ao submeter candidatura de parceria.' });
  }
});

// Member Workspace Dashboard
app.get('/api/member/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const user = req.dbUser!;

    const isApprovedMember = MEMBER_CAPABLE_ROLES.includes(user.role);

    const activityRows = await db.select().from(activities).orderBy(desc(activities.activityDate));
    const eventRows = await db.select().from(events).orderBy(events.eventDate);
    const myEventRegs = await db
      .select()
      .from(eventRegistrations)
      .where(eq(eventRegistrations.userId, user.id));

    const docRows = await db
      .select()
      .from(documents)
      .where(
        isApprovedMember
          ? or(eq(documents.visibility, 'publico'), eq(documents.visibility, 'membros'))
          : eq(documents.visibility, 'publico'),
      )
      .orderBy(desc(documents.createdAt));

    const myNotifications = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, user.id))
      .orderBy(desc(notifications.createdAt))
      .limit(30);

    const myMessages = await db
      .select()
      .from(internalMessages)
      .where(eq(internalMessages.senderId, user.id))
      .orderBy(desc(internalMessages.createdAt));

    const mySuggestions = await db
      .select()
      .from(suggestions)
      .where(eq(suggestions.userId, user.id))
      .orderBy(desc(suggestions.createdAt));

    const mySupportRequests = await db
      .select({
        id: supportRequests.id,
        referenceCode: supportRequests.referenceCode,
        violenceType: supportRequests.violenceType,
        urgency: supportRequests.urgency,
        status: supportRequests.status,
        createdAt: supportRequests.createdAt,
      })
      .from(supportRequests)
      .where(eq(supportRequests.userId, user.id))
      .orderBy(desc(supportRequests.createdAt));

    const memberAnnouncements = await db
      .select()
      .from(announcements)
      .where(or(eq(announcements.audience, 'todos'), eq(announcements.audience, 'membros')))
      .orderBy(desc(announcements.createdAt));

    res.json({
      isApprovedMember,
      activities: activityRows,
      events: eventRows,
      myEventRegistrations: myEventRegs,
      documents: docRows,
      notifications: myNotifications,
      messages: myMessages,
      suggestions: mySuggestions,
      supportRequests: mySupportRequests,
      announcements: memberAnnouncements,
    });
  } catch (error) {
    console.error('Member dashboard error:', error);
    res.status(500).json({ error: 'Erro ao carregar a área de membros.' });
  }
});

// Member Suggestions & Internal Messages & Notifications
app.post('/api/suggestions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const category = sanitizeText(req.body?.category, 80) || 'Melhoria';
    const title = sanitizeText(req.body?.title, 160);
    const description = sanitizeText(req.body?.description, 2000);

    if (!title || !description) {
      res.status(400).json({ error: 'Título e descrição são obrigatórios.' });
      return;
    }

    const [created] = await db
      .insert(suggestions)
      .values({
        userId: req.dbUser!.id,
        category,
        title,
        description,
      })
      .returning();

    res.status(201).json({ suggestion: created, message: 'Sugestão enviada à coordenação.' });
  } catch (error) {
    console.error('Suggestion submit error:', error);
    res.status(500).json({ error: 'Erro ao enviar sugestão.' });
  }
});

app.post('/api/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const recipientRole = sanitizeText(req.body?.recipientRole, 60) || 'coordenacao';
    const subject = sanitizeText(req.body?.subject, 160);
    const body = sanitizeText(req.body?.body, 3000);

    if (!subject || !body) {
      res.status(400).json({ error: 'Assunto e mensagem são obrigatórios.' });
      return;
    }

    const [created] = await db
      .insert(internalMessages)
      .values({
        senderId: req.dbUser!.id,
        recipientRole,
        subject,
        body,
      })
      .returning();

    res.status(201).json({ messageItem: created, message: 'Mensagem interna enviada.' });
  } catch (error) {
    console.error('Internal message error:', error);
    res.status(500).json({ error: 'Erro ao enviar mensagem interna.' });
  }
});

app.get('/api/notifications/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const items = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.dbUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(25);

    const unreadCount = items.filter((n) => !n.isRead).length;
    res.json({ notifications: items, unreadCount });
  } catch (error) {
    console.error('Notification fetch error:', error);
    res.status(500).json({ error: 'Erro ao carregar notificações.' });
  }
});

app.patch('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.userId, req.dbUser!.id), eq(notifications.isRead, false)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Notification read-all error:', error);
    res.status(500).json({ error: 'Erro ao marcar notificações como lidas.' });
  }
});

app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const notifId = Number(req.params.id);
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, notifId), eq(notifications.userId, req.dbUser!.id)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Notification read error:', error);
    res.status(500).json({ error: 'Erro ao marcar notificação.' });
  }
});

// Partner Portal Workspace
app.get('/api/partner/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const user = req.dbUser!;
    const [partnerProfile] = await db
      .select()
      .from(partners)
      .where(eq(partners.userId, user.id))
      .limit(1);

    const partnerProjects = partnerProfile
      ? await db
          .select()
          .from(projects)
          .where(eq(projects.partnerId, partnerProfile.id))
          .orderBy(desc(projects.createdAt))
      : [];

    const allProjects = await db.select().from(projects).orderBy(desc(projects.createdAt));

    const partnerDocs = await db
      .select()
      .from(documents)
      .where(or(eq(documents.visibility, 'publico'), eq(documents.visibility, 'parceiros')))
      .orderBy(desc(documents.createdAt));

    const partnerAnnouncements = await db
      .select()
      .from(announcements)
      .where(or(eq(announcements.audience, 'todos'), eq(announcements.audience, 'parceiros')))
      .orderBy(desc(announcements.createdAt));

    res.json({
      partner: partnerProfile ?? null,
      collaborativeProjects: partnerProjects,
      institutionalProjects: allProjects,
      documents: partnerDocs,
      announcements: partnerAnnouncements,
    });
  } catch (error) {
    console.error('Partner dashboard error:', error);
    res.status(500).json({ error: 'Erro ao carregar área de parceiros.' });
  }
});

// ============================================================================
// ADMINISTRATIVE PANEL ROUTES (STRICT SERVER-SIDE RBAC)
// ============================================================================

app.get(
  '/api/admin/overview',
  requireAuth,
  requireRole(EDITORIAL_ROLES),
  async (_req: AuthRequest, res) => {
    try {
      await ensureSeeded();

      const [{ value: totalMembers }] = await db
        .select({ value: count() })
        .from(memberships)
        .where(eq(memberships.status, 'aprovado'));
      const [{ value: pendingMembers }] = await db
        .select({ value: count() })
        .from(memberships)
        .where(eq(memberships.status, 'pendente'));
      const [{ value: totalPartners }] = await db
        .select({ value: count() })
        .from(partners)
        .where(eq(partners.status, 'aprovado'));
      const [{ value: pendingPartners }] = await db
        .select({ value: count() })
        .from(partners)
        .where(eq(partners.status, 'pendente'));
      const [{ value: activeProjects }] = await db
        .select({ value: count() })
        .from(projects)
        .where(eq(projects.status, 'Em execução'));
      const [{ value: completedProjects }] = await db
        .select({ value: count() })
        .from(projects)
        .where(eq(projects.status, 'Concluído'));
      const [{ value: totalEvents }] = await db.select({ value: count() }).from(events);
      const [{ value: totalRegistrations }] = await db
        .select({ value: count() })
        .from(eventRegistrations);
      const [{ value: totalNews }] = await db
        .select({ value: count() })
        .from(news)
        .where(eq(news.status, 'Publicado'));
      const [{ value: openSosCount }] = await db
        .select({ value: count() })
        .from(supportRequests)
        .where(
          or(
            eq(supportRequests.status, 'Novo'),
            eq(supportRequests.status, 'Em Contacto'),
            eq(supportRequests.status, 'Em Acompanhamento'),
          ),
        );
      const [{ value: unreadContacts }] = await db
        .select({ value: count() })
        .from(contactMessages)
        .where(eq(contactMessages.status, 'Não lida'));

      const projectsByStatus = await db
        .select({
          status: projects.status,
          total: count(),
        })
        .from(projects)
        .groupBy(projects.status);

      const sosByStatus = await db
        .select({
          status: supportRequests.status,
          total: count(),
        })
        .from(supportRequests)
        .groupBy(supportRequests.status);

      res.json({
        kpis: {
          totalMembers: Number(totalMembers),
          pendingMembers: Number(pendingMembers),
          totalPartners: Number(totalPartners),
          pendingPartners: Number(pendingPartners),
          activeProjects: Number(activeProjects),
          completedProjects: Number(completedProjects),
          totalEvents: Number(totalEvents),
          totalRegistrations: Number(totalRegistrations),
          totalNews: Number(totalNews),
          openSosCount: Number(openSosCount),
          unreadContacts: Number(unreadContacts),
        },
        charts: {
          projectsByStatus: projectsByStatus.map((r) => ({
            label: r.status,
            value: Number(r.total),
          })),
          sosByStatus: sosByStatus.map((r) => ({
            label: r.status,
            value: Number(r.total),
          })),
        },
      });
    } catch (error) {
      console.error('Admin overview error:', error);
      res.status(500).json({ error: 'Erro ao carregar indicadores administrativos.' });
    }
  },
);

// Confidential SOS / Support Requests (Strictly restricted to Coordination & Admin)
app.get(
  '/api/admin/support-requests',
  requireAuth,
  requireRole(COORDINATION_ROLES),
  async (_req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(supportRequests)
        .orderBy(desc(supportRequests.createdAt));
      res.json({ requests: rows });
    } catch (error) {
      console.error('Admin SOS list error:', error);
      res.status(500).json({ error: 'Erro ao consultar pedidos de socorro.' });
    }
  },
);

app.patch(
  '/api/admin/support-requests/:id',
  requireAuth,
  requireRole(COORDINATION_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const status = sanitizeText(req.body?.status, 40);
      const assignedTo = sanitizeText(req.body?.assignedTo, 120) || null;
      const confidentialNotes = sanitizeText(req.body?.confidentialNotes, 3000) || null;

      const allowedStatuses = ['Novo', 'Em Contacto', 'Em Acompanhamento', 'Encaminhado', 'Resolvido'];
      if (!allowedStatuses.includes(status)) {
        res.status(400).json({ error: 'Estado de acompanhamento inválido.' });
        return;
      }

      const [updated] = await db
        .update(supportRequests)
        .set({
          status,
          assignedTo,
          confidentialNotes,
          updatedAt: new Date(),
        })
        .where(eq(supportRequests.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Pedido não encontrado.' });
        return;
      }

      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        'ATUALIZAR_PEDIDO_SOCORRO',
        'support_requests',
        id,
        `Estado alterado para ${status}`,
      );

      res.json({ request: updated });
    } catch (error) {
      console.error('Update SOS error:', error);
      res.status(500).json({ error: 'Erro ao atualizar pedido de socorro.' });
    }
  },
);

// Members Management
app.get(
  '/api/admin/members',
  requireAuth,
  requireRole(COORDINATION_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const search = sanitizeText(req.query.q, 80);
      const rows = await db
        .select({
          membershipId: memberships.id,
          userId: users.id,
          displayName: users.displayName,
          email: users.email,
          phone: users.phone,
          avatarUrl: users.avatarUrl,
          province: users.province,
          district: users.district,
          bio: users.bio,
          photoConsent: users.photoConsent,
          isMinor: users.isMinor,
          guardianConsent: users.guardianConsent,
          role: users.role,
          memberType: memberships.memberType,
          status: memberships.status,
          motivation: memberships.motivation,
          skills: memberships.skills,
          joinedAt: memberships.joinedAt,
          createdAt: memberships.createdAt,
          cardId: memberCards.id,
          cardNumber: memberCards.cardNumber,
          cardStatus: memberCards.status,
          cardIssuedAt: memberCards.issuedAt,
          cardExpiresAt: memberCards.expiresAt,
          verificationToken: memberCards.verificationToken,
        })
        .from(memberships)
        .innerJoin(users, eq(memberships.userId, users.id))
        .leftJoin(memberCards, eq(memberCards.userId, users.id))
        .where(
          search
            ? or(
                ilike(users.displayName, `%${search}%`),
                ilike(users.email, `%${search}%`),
              )
            : undefined,
        )
        .orderBy(asc(memberships.createdAt));

      res.json({ members: rows });
    } catch (error) {
      console.error('Admin members list error:', error);
      res.status(500).json({ error: 'Erro ao carregar gestão de membros.' });
    }
  },
);

app.patch(
  '/api/admin/members/:id/status',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const membershipId = Number(req.params.id);
      const status = sanitizeText(req.body?.status, 30);
      if (!['aprovado', 'rejeitado', 'suspenso', 'pendente'].includes(status)) {
        res.status(400).json({ error: 'Estado inválido.' });
        return;
      }

      const [membership] = await db
        .select()
        .from(memberships)
        .where(eq(memberships.id, membershipId))
        .limit(1);

      if (!membership) {
        res.status(404).json({ error: 'Registo de adesão não encontrado.' });
        return;
      }

      const [updated] = await db
        .update(memberships)
        .set({
          status,
          joinedAt: status === 'aprovado' ? membership.joinedAt ?? new Date() : membership.joinedAt,
          reviewedBy: req.dbUser!.id,
          reviewedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(memberships.id, membershipId))
        .returning();

      const [targetUser] = await db
        .select()
        .from(users)
        .where(eq(users.id, membership.userId))
        .limit(1);

      if (targetUser) {
        if (status === 'aprovado') {
          if (targetUser.role === 'visitante') {
            await db
              .update(users)
              .set({ role: membership.memberType === 'voluntario' ? 'voluntario' : 'membro' })
              .where(eq(users.id, targetUser.id));
          }
          const card = await ensureMemberCardForUser(targetUser.id);
          await db
            .update(memberCards)
            .set({ status: 'ativo' })
            .where(eq(memberCards.id, card.id));
          await db.insert(notifications).values({
            userId: targetUser.id,
            title: 'Pedido de Adesão Aceite',
            message: 'O seu pedido foi aceite, aguarde o cartão de membro.',
            type: 'sucesso',
          });
        } else if (status === 'suspenso' || status === 'rejeitado') {
          await db
            .update(memberCards)
            .set({ status: 'inativo' })
            .where(eq(memberCards.userId, targetUser.id));
          if (status === 'rejeitado') {
            await db.insert(notifications).values({
              userId: targetUser.id,
              title: 'Actualização da Candidatura ORERA',
              message:
                'A sua candidatura a membro não foi aceite neste momento. Poderá actualizar os seus dados e voltar a submeter.',
              type: 'info',
            });
          }
        }
      }

      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        `MEMBRO_${status.toUpperCase()}`,
        'memberships',
        membershipId,
      );

      res.json({ membership: updated });
    } catch (error) {
      console.error('Member status update error:', error);
      res.status(500).json({ error: 'Erro ao atualizar estado do membro.' });
    }
  },
);

app.patch(
  '/api/admin/members/:id/card-status',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const membershipId = Number(req.params.id);
      const cardStatus = sanitizeText(req.body?.cardStatus, 20).toLowerCase();
      if (!['ativo', 'inativo'].includes(cardStatus)) {
        res.status(400).json({ error: 'Estado do cartão inválido. Use Activo ou Inactivo.' });
        return;
      }

      const [membership] = await db
        .select()
        .from(memberships)
        .where(eq(memberships.id, membershipId))
        .limit(1);

      if (!membership) {
        res.status(404).json({ error: 'Registo de adesão não encontrado.' });
        return;
      }

      const card = await ensureMemberCardForUser(membership.userId);
      const [updatedCard] = await db
        .update(memberCards)
        .set({ status: cardStatus })
        .where(eq(memberCards.id, card.id))
        .returning();

      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        `CARTAO_${cardStatus.toUpperCase()}`,
        'member_cards',
        card.id,
        `Cartão ${card.cardNumber} definido como ${cardStatus === 'ativo' ? 'Activo' : 'Inactivo'}`,
      );

      res.json({ card: updatedCard });
    } catch (error) {
      console.error('Card status update error:', error);
      res.status(500).json({ error: 'Erro ao atualizar estado do cartão.' });
    }
  },
);

// Partners Management
app.get(
  '/api/admin/partners',
  requireAuth,
  requireRole(COORDINATION_ROLES),
  async (_req: AuthRequest, res) => {
    try {
      const rows = await db.select().from(partners).orderBy(desc(partners.createdAt));
      res.json({ partners: rows });
    } catch (error) {
      console.error('Admin partners error:', error);
      res.status(500).json({ error: 'Erro ao carregar parceiros.' });
    }
  },
);

app.patch(
  '/api/admin/partners/:id/status',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const status = sanitizeText(req.body?.status, 30);
      if (!['aprovado', 'rejeitado', 'suspenso', 'pendente'].includes(status)) {
        res.status(400).json({ error: 'Estado inválido.' });
        return;
      }

      const [updated] = await db
        .update(partners)
        .set({
          status,
          approvedAt: status === 'aprovado' ? new Date() : null,
          updatedAt: new Date(),
        })
        .where(eq(partners.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Parceiro não encontrado.' });
        return;
      }

      if (updated.userId && status === 'aprovado') {
        const [u] = await db.select().from(users).where(eq(users.id, updated.userId)).limit(1);
        if (u && u.role === 'visitante') {
          await db.update(users).set({ role: 'parceiro' }).where(eq(users.id, u.id));
        }
        await db.insert(notifications).values({
          userId: updated.userId,
          title: 'Parceria Institucional Aprovada',
          message: `A organização "${updated.organizationName}" foi aprovada como parceira oficial na plataforma ORERA.`,
          type: 'sucesso',
        });
      }

      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        `PARCEIRO_${status.toUpperCase()}`,
        'partners',
        id,
      );

      res.json({ partner: updated });
    } catch (error) {
      console.error('Partner status error:', error);
      res.status(500).json({ error: 'Erro ao atualizar parceiro.' });
    }
  },
);

// Users & RBAC Management
app.get(
  '/api/admin/users',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (_req: AuthRequest, res) => {
    try {
      const rows = await db
        .select({
          id: users.id,
          displayName: users.displayName,
          email: users.email,
          role: users.role,
          province: users.province,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt));
      res.json({ users: rows });
    } catch (error) {
      console.error('Admin users list error:', error);
      res.status(500).json({ error: 'Erro ao carregar utilizadores.' });
    }
  },
);

app.patch(
  '/api/admin/users/:id/role',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const targetId = Number(req.params.id);
      const nextRole = sanitizeText(req.body?.role, 40);

      if (!ALL_ROLES.includes(nextRole as (typeof ALL_ROLES)[number])) {
        res.status(400).json({ error: 'Função RBAC inválida.' });
        return;
      }

      const [target] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
      if (!target) {
        res.status(404).json({ error: 'Utilizador não encontrado.' });
        return;
      }

      if (
        (target.role === 'superadministrador' || nextRole === 'superadministrador') &&
        req.dbUser!.role !== 'superadministrador'
      ) {
        res.status(403).json({
          error: 'Apenas Superadministradores podem atribuir ou alterar o nível Superadministrador.',
        });
        return;
      }

      const [updated] = await db
        .update(users)
        .set({ role: nextRole, updatedAt: new Date() })
        .where(eq(users.id, targetId))
        .returning();

      if (MEMBER_CAPABLE_ROLES.includes(nextRole)) {
        await ensureMemberCardForUser(targetId);
      }

      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        'ALTERAR_FUNCAO_RBAC',
        'users',
        targetId,
        `${target.email} -> ${nextRole}`,
      );

      res.json({ user: updated });
    } catch (error) {
      console.error('User role update error:', error);
      res.status(500).json({ error: 'Erro ao atualizar função do utilizador.' });
    }
  },
);

// Projects CRUD
app.post(
  '/api/admin/projects',
  requireAuth,
  requireRole(COORDINATION_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const title = sanitizeText(req.body?.title, 180);
      const category = sanitizeText(req.body?.category, 80);
      const description = sanitizeText(req.body?.description, 3000);
      const objectives = sanitizeText(req.body?.objectives, 2000);
      const location = sanitizeText(req.body?.location, 160);
      const targetAudience = sanitizeText(req.body?.targetAudience, 200);
      const responsibleName = sanitizeText(req.body?.responsibleName, 120);
      const teamSummary = sanitizeText(req.body?.teamSummary, 300) || null;
      const budget = sanitizeText(req.body?.budget, 120) || null;
      const status = sanitizeText(req.body?.status, 40) || 'Planeado';
      const startDate = sanitizeText(req.body?.startDate, 30) || new Date().toISOString().slice(0, 10);
      const endDate = sanitizeText(req.body?.endDate, 30) || null;
      const indicators = sanitizeText(req.body?.indicators, 1000) || null;
      const results = sanitizeText(req.body?.results, 2000) || null;
      const imageUrl =
        sanitizeText(req.body?.imageUrl, 500) ||
        '/src/assets/images/project_education_girls_1797338954458.jpg';

      if (!title || !category || !description || !objectives || !location) {
        res.status(400).json({ error: 'Preencha os campos obrigatórios do projeto.' });
        return;
      }

      const [created] = await db
        .insert(projects)
        .values({
          title,
          slug: `${slugify(title)}-${Date.now().toString().slice(-4)}`,
          category,
          description,
          objectives,
          location,
          targetAudience: targetAudience || 'Comunidade e raparigas',
          responsibleName: responsibleName || req.dbUser!.displayName,
          teamSummary,
          budget,
          status,
          startDate,
          endDate,
          indicators,
          results,
          imageUrl,
          isDemo: false,
        })
        .returning();

      await logAudit(req.dbUser!.email, req.dbUser!.role, 'CRIAR_PROJETO', 'projects', created.id, title);
      await dispatchNewContentNotification({
        contentType: 'project',
        id: created.id,
        title: created.title,
        summary: created.description,
      });
      res.status(201).json({ project: created });
    } catch (error) {
      console.error('Create project error:', error);
      res.status(500).json({ error: 'Erro ao criar projeto.' });
    }
  },
);

app.patch(
  '/api/admin/projects/:id',
  requireAuth,
  requireRole(COORDINATION_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const status = sanitizeText(req.body?.status, 40);
      const results = sanitizeText(req.body?.results, 2000);
      const title = sanitizeText(req.body?.title, 180);

      const updates: Partial<typeof projects.$inferInsert> = { updatedAt: new Date() };
      if (status) updates.status = status;
      if (results) updates.results = results;
      if (title) updates.title = title;

      const [updated] = await db
        .update(projects)
        .set(updates)
        .where(eq(projects.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Projeto não encontrado.' });
        return;
      }
      await logAudit(req.dbUser!.email, req.dbUser!.role, 'ATUALIZAR_PROJETO', 'projects', id);
      res.json({ project: updated });
    } catch (error) {
      console.error('Update project error:', error);
      res.status(500).json({ error: 'Erro ao atualizar projeto.' });
    }
  },
);

app.delete(
  '/api/admin/projects/:id',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      await db.delete(projects).where(eq(projects.id, id));
      await logAudit(req.dbUser!.email, req.dbUser!.role, 'ELIMINAR_PROJETO', 'projects', id);
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete project error:', error);
      res.status(500).json({ error: 'Erro ao eliminar projeto.' });
    }
  },
);

// News CRUD
app.post(
  '/api/admin/news',
  requireAuth,
  requireRole(EDITORIAL_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const title = sanitizeText(req.body?.title, 180);
      const category = sanitizeText(req.body?.category, 80) || 'Institucional';
      const excerpt = sanitizeText(req.body?.excerpt, 400);
      const content = sanitizeText(req.body?.content, 8000);
      const coverImage =
        sanitizeText(req.body?.coverImage, 500) ||
        '/src/assets/images/news_leadership_forum_1797338957356.jpg';

      if (!title || !excerpt || !content) {
        res.status(400).json({ error: 'Título, resumo e conteúdo são obrigatórios.' });
        return;
      }

      const [created] = await db
        .insert(news)
        .values({
          title,
          slug: `${slugify(title)}-${Date.now().toString().slice(-4)}`,
          category,
          excerpt,
          content,
          coverImage,
          authorName: req.dbUser!.displayName,
          publishedAt: new Date().toISOString().slice(0, 10),
          status: 'Publicado',
          isDemo: false,
        })
        .returning();

      await logAudit(req.dbUser!.email, req.dbUser!.role, 'PUBLICAR_NOTICIA', 'news', created.id, title);
      await dispatchNewContentNotification({
        contentType: 'news',
        id: created.id,
        title: created.title,
        summary: created.excerpt,
      });
      res.status(201).json({ article: created });
    } catch (error) {
      console.error('Create news error:', error);
      res.status(500).json({ error: 'Erro ao publicar notícia.' });
    }
  },
);

app.delete(
  '/api/admin/news/:id',
  requireAuth,
  requireRole(EDITORIAL_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      await db.delete(news).where(eq(news.id, id));
      await logAudit(req.dbUser!.email, req.dbUser!.role, 'ELIMINAR_NOTICIA', 'news', id);
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete news error:', error);
      res.status(500).json({ error: 'Erro ao eliminar notícia.' });
    }
  },
);

// Events CRUD & Registrations Export
app.post(
  '/api/admin/events',
  requireAuth,
  requireRole(EDITORIAL_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const title = sanitizeText(req.body?.title, 180);
      const description = sanitizeText(req.body?.description, 2000);
      const category = sanitizeText(req.body?.category, 80) || 'Evento';
      const eventDate = sanitizeText(req.body?.eventDate, 30);
      const eventTime = sanitizeText(req.body?.eventTime, 20) || '10:00';
      const location = sanitizeText(req.body?.location, 180);
      const maxParticipants = req.body?.maxParticipants ? Number(req.body.maxParticipants) : null;

      if (!title || !description || !eventDate || !location) {
        res.status(400).json({ error: 'Preencha todos os campos do evento.' });
        return;
      }

      const [created] = await db
        .insert(events)
        .values({
          title,
          description,
          category,
          eventDate,
          eventTime,
          location,
          maxParticipants,
          status: 'Publicado',
          imageUrl: '/src/assets/images/news_leadership_forum_1797338957356.jpg',
          isDemo: false,
        })
        .returning();

      await notifyUsersAboutEvent(created, 'created');
      await dispatchNewContentNotification({
        contentType: 'event',
        id: created.id,
        title: created.title,
        summary: created.description,
      });
      await logAudit(req.dbUser!.email, req.dbUser!.role, 'CRIAR_EVENTO', 'events', created.id, title);
      res.status(201).json({ event: created });
    } catch (error) {
      console.error('Create event error:', error);
      res.status(500).json({ error: 'Erro ao criar evento.' });
    }
  },
);

app.patch(
  '/api/admin/events/:id',
  requireAuth,
  requireRole(EDITORIAL_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const status = sanitizeText(req.body?.status, 30);
      const title = sanitizeText(req.body?.title, 180);
      const description = sanitizeText(req.body?.description, 2000);
      const eventDate = sanitizeText(req.body?.eventDate, 30);
      const eventTime = sanitizeText(req.body?.eventTime, 20);
      const location = sanitizeText(req.body?.location, 180);

      if (status && !['Publicado', 'Cancelado', 'Concluído'].includes(status)) {
        res.status(400).json({ error: 'Estado inválido.' });
        return;
      }

      const updates: Partial<typeof events.$inferInsert> = {};
      if (status) updates.status = status;
      if (title) updates.title = title;
      if (description) updates.description = description;
      if (eventDate) updates.eventDate = eventDate;
      if (eventTime) updates.eventTime = eventTime;
      if (location) updates.location = location;

      if (Object.keys(updates).length === 0) {
        res.status(400).json({ error: 'Nenhum campo válido fornecido para actualização.' });
        return;
      }

      const [updated] = await db
        .update(events)
        .set(updates)
        .where(eq(events.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Evento não encontrado.' });
        return;
      }

      await notifyUsersAboutEvent(updated, 'updated');
      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        'ATUALIZAR_EVENTO',
        'events',
        id,
        updated.title,
      );
      res.json({ event: updated });
    } catch (error) {
      console.error('Update event error:', error);
      res.status(500).json({ error: 'Erro ao atualizar evento.' });
    }
  },
);

app.get(
  '/api/admin/events/:id/registrations',
  requireAuth,
  requireRole(EDITORIAL_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const eventId = Number(req.params.id);
      const rows = await db
        .select()
        .from(eventRegistrations)
        .where(eq(eventRegistrations.eventId, eventId))
        .orderBy(desc(eventRegistrations.createdAt));
      res.json({ registrations: rows });
    } catch (error) {
      console.error('Event registrations list error:', error);
      res.status(500).json({ error: 'Erro ao listar inscrições.' });
    }
  },
);

// Announcements & Documents & Gallery Admin
app.post(
  '/api/admin/announcements',
  requireAuth,
  requireRole(EDITORIAL_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const title = sanitizeText(req.body?.title, 180);
      const content = sanitizeText(req.body?.content, 3000);
      const audience = sanitizeText(req.body?.audience, 30) || 'todos';
      const priority = sanitizeText(req.body?.priority, 20) || 'normal';

      if (!title || !content) {
        res.status(400).json({ error: 'Título e texto do comunicado são obrigatórios.' });
        return;
      }

      const [created] = await db
        .insert(announcements)
        .values({
          title,
          content,
          audience,
          priority,
          createdBy: req.dbUser!.id,
        })
        .returning();

      res.status(201).json({ announcement: created });
    } catch (error) {
      console.error('Create announcement error:', error);
      res.status(500).json({ error: 'Erro ao publicar comunicado.' });
    }
  },
);

app.post(
  '/api/admin/documents',
  requireAuth,
  requireRole(EDITORIAL_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const title = sanitizeText(req.body?.title, 180);
      const category = sanitizeText(req.body?.category, 60) || 'Documento';
      const description = sanitizeText(req.body?.description, 1000);
      const visibility = sanitizeText(req.body?.visibility, 30) || 'publico';
      const contentSummary = sanitizeText(req.body?.contentSummary, 4000) || null;

      if (!title || !description) {
        res.status(400).json({ error: 'Título e descrição são obrigatórios.' });
        return;
      }

      const [created] = await db
        .insert(documents)
        .values({
          title,
          category,
          description,
          visibility,
          contentSummary,
          isDemo: false,
        })
        .returning();

      res.status(201).json({ document: created });
    } catch (error) {
      console.error('Create document error:', error);
      res.status(500).json({ error: 'Erro ao publicar documento.' });
    }
  },
);

app.delete(
  '/api/admin/documents/:id',
  requireAuth,
  requireRole(EDITORIAL_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      await db.delete(documents).where(eq(documents.id, id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete document error:', error);
      res.status(500).json({ error: 'Erro ao eliminar documento.' });
    }
  },
);

// Hero Carousel Slides Management (stored in gallery with album = 'Carrossel Hero')
app.get(
  '/api/admin/hero-slides',
  requireAuth,
  requireRole(EDITORIAL_ROLES),
  async (_req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      let rows = await db
        .select()
        .from(gallery)
        .where(eq(gallery.album, 'Carrossel Hero'))
        .orderBy(asc(gallery.id));

      if (rows.length === 0) {
        rows = await db
          .insert(gallery)
          .values([
            {
              title: 'Raparigas e jovens mulheres reunidas em acção comunitária pela ORERA',
              album: 'Carrossel Hero',
              category: 'Carrossel Hero',
              mediaType: 'image',
              mediaUrl: 'src/assets/images/hero_orera_community_1797338954566.jpg',
              caption: 'Imagem principal do banner inicial',
              hasConsent: true,
              isDemo: false,
            },
            {
              title: 'Actividades educativas e mentoria comunitária para raparigas',
              album: 'Carrossel Hero',
              category: 'Carrossel Hero',
              mediaType: 'image',
              mediaUrl: 'src/assets/images/project_education_girls_1797338954458.jpg',
              caption: 'Mentoria e capacitação escolar',
              hasConsent: true,
              isDemo: false,
            },
            {
              title: 'Acolhimento seguro, escuta activa e apoio comunitário da ORERA',
              album: 'Carrossel Hero',
              category: 'Carrossel Hero',
              mediaType: 'image',
              mediaUrl: 'src/assets/images/project_protection_support_1797338956726.jpg',
              caption: 'Protecção e apoio psicossocial',
              hasConsent: true,
              isDemo: false,
            },
            {
              title: 'Mobilização comunitária, liderança e cidadania juvenil da ORERA',
              album: 'Carrossel Hero',
              category: 'Carrossel Hero',
              mediaType: 'image',
              mediaUrl: 'src/assets/images/news_leadership_forum_1797338957356.jpg',
              caption: 'Liderança juvenil e cidadania',
              hasConsent: true,
              isDemo: false,
            },
          ])
          .returning();
      }

      res.json({
        slides: rows.map((r) => ({
          id: r.id,
          image: r.mediaUrl,
          alt: r.title,
          caption: r.caption,
          createdAt: new Date(r.createdAt).toISOString(),
        })),
      });
    } catch (error) {
      console.error('Admin hero slides fetch error:', error);
      res.status(500).json({ error: 'Erro ao carregar imagens do carrossel.' });
    }
  },
);

app.post(
  '/api/admin/hero-slides',
  requireAuth,
  requireRole(EDITORIAL_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const safeUrl = sanitizeImageSource(req.body?.image ?? req.body?.mediaUrl);
      const alt = sanitizeText(req.body?.alt ?? req.body?.title, 200) || 'Fotografia institucional ORERA';
      const caption = sanitizeText(req.body?.caption, 300) || '';

      if (!safeUrl) {
        res.status(400).json({
          error: 'Envie uma imagem válida (JPEG, PNG ou WebP até 3MB) ou um URL HTTPS.',
        });
        return;
      }

      const [created] = await db
        .insert(gallery)
        .values({
          title: alt,
          album: 'Carrossel Hero',
          category: 'Carrossel Hero',
          mediaType: 'image',
          mediaUrl: safeUrl,
          caption,
          hasConsent: true,
          isDemo: false,
        })
        .returning();

      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        'ADICIONAR_SLIDE_HERO',
        'gallery',
        created.id,
        alt,
      );

      res.status(201).json({
        slide: {
          id: created.id,
          image: created.mediaUrl,
          alt: created.title,
          caption: created.caption,
          createdAt: new Date(created.createdAt).toISOString(),
        },
        message: 'Fotografia adicionada ao carrossel da página inicial.',
      });
    } catch (error) {
      console.error('Create hero slide error:', error);
      res.status(500).json({ error: 'Erro ao guardar fotografia no carrossel.' });
    }
  },
);

app.delete(
  '/api/admin/hero-slides/:id',
  requireAuth,
  requireRole(EDITORIAL_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Identificador de imagem inválido.' });
        return;
      }

      const currentSlides = await db
        .select({ id: gallery.id })
        .from(gallery)
        .where(eq(gallery.album, 'Carrossel Hero'));

      if (currentSlides.length <= 1) {
        res.status(400).json({
          error: 'O carrossel deve manter pelo menos 1 fotografia activa.',
        });
        return;
      }

      await db
        .delete(gallery)
        .where(and(eq(gallery.id, id), eq(gallery.album, 'Carrossel Hero')));

      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        'REMOVER_SLIDE_HERO',
        'gallery',
        id,
      );

      res.json({ ok: true, message: 'Fotografia removida do carrossel.' });
    } catch (error) {
      console.error('Delete hero slide error:', error);
      res.status(500).json({ error: 'Erro ao remover fotografia do carrossel.' });
    }
  },
);

// Contact messages, Suggestions, Audit Logs & Organization Settings
app.get(
  '/api/admin/communications',
  requireAuth,
  requireRole(COORDINATION_ROLES),
  async (_req: AuthRequest, res) => {
    try {
      const contacts = await db
        .select()
        .from(contactMessages)
        .orderBy(desc(contactMessages.createdAt));
      const suggestionList = await db
        .select()
        .from(suggestions)
        .orderBy(desc(suggestions.createdAt));
      const messagesList = await db
        .select({
          id: internalMessages.id,
          subject: internalMessages.subject,
          body: internalMessages.body,
          recipientRole: internalMessages.recipientRole,
          isRead: internalMessages.isRead,
          createdAt: internalMessages.createdAt,
          senderName: users.displayName,
          senderEmail: users.email,
        })
        .from(internalMessages)
        .innerJoin(users, eq(internalMessages.senderId, users.id))
        .orderBy(desc(internalMessages.createdAt));
      const logs = await db
        .select()
        .from(auditLogs)
        .orderBy(desc(auditLogs.createdAt))
        .limit(50);

      res.json({
        contacts,
        suggestions: suggestionList,
        internalMessages: messagesList,
        auditLogs: logs,
      });
    } catch (error) {
      console.error('Admin communications error:', error);
      res.status(500).json({ error: 'Erro ao carregar comunicações e auditoria.' });
    }
  },
);

app.put(
  '/api/admin/settings',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const [current] = await db.select().from(organizationSettings).limit(1);
      if (!current) {
        res.status(404).json({ error: 'Configurações institucionais não inicializadas.' });
        return;
      }

      const [updated] = await db
        .update(organizationSettings)
        .set({
          name: sanitizeText(body.name, 160) || current.name,
          acronym: sanitizeText(body.acronym, 40) || current.acronym,
          tagline: sanitizeText(body.tagline, 300) || current.tagline,
          history: sanitizeText(body.history, 4000) || current.history,
          whoWeAre: sanitizeText(body.whoWeAre, 4000) || current.whoWeAre,
          mission: sanitizeText(body.mission, 2000) || current.mission,
          vision: sanitizeText(body.vision, 2000) || current.vision,
          valuesText: sanitizeText(body.valuesText, 2000) || current.valuesText,
          objectives: sanitizeText(body.objectives, 3000) || current.objectives,
          orgStructure: sanitizeText(body.orgStructure, 3000) || current.orgStructure,
          email: sanitizeText(body.email, 160) || current.email,
          phone: sanitizeText(body.phone, 80) || current.phone,
          emergencyPhone: sanitizeText(body.emergencyPhone, 120) || current.emergencyPhone,
          address: sanitizeText(body.address, 240) || current.address,
          footerNote: sanitizeText(body.footerNote, 500) || current.footerNote,
          leadershipJson: Array.isArray(body.leadershipJson)
            ? body.leadershipJson
            : current.leadershipJson,
          socialLinksJson:
            body.socialLinksJson && typeof body.socialLinksJson === 'object'
              ? body.socialLinksJson
              : current.socialLinksJson,
          updatedAt: new Date(),
        })
        .where(eq(organizationSettings.id, current.id))
        .returning();

      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        'ATUALIZAR_CONFIGURACOES',
        'organization_settings',
        current.id,
      );

      res.json({ settings: updated, message: 'Configurações institucionais guardadas com sucesso.' });
    } catch (error) {
      console.error('Update settings error:', error);
      res.status(500).json({ error: 'Erro ao guardar configurações institucionais.' });
    }
  },
);

// Reports Export Endpoint (CSV for Excel or Structured JSON for PDF printing)
app.get(
  '/api/admin/reports/export',
  requireAuth,
  requireRole(COORDINATION_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const type = sanitizeText(req.query.type, 40) || 'members';
      let headers: string[] = [];
      let rows: string[][] = [];

      if (type === 'members') {
        const list = await db
          .select({
            name: users.displayName,
            email: users.email,
            role: users.role,
            status: memberships.status,
            type: memberships.memberType,
            province: users.province,
            createdAt: memberships.createdAt,
          })
          .from(memberships)
          .innerJoin(users, eq(memberships.userId, users.id));
        headers = ['Nome', 'Email', 'Função', 'Tipo', 'Estado', 'Província', 'Data'];
        rows = list.map((r) => [
          r.name,
          r.email,
          r.role,
          r.type,
          r.status,
          r.province ?? '',
          new Date(r.createdAt).toISOString().slice(0, 10),
        ]);
      } else if (type === 'projects') {
        const list = await db.select().from(projects);
        headers = ['Título', 'Categoria', 'Estado', 'Localização', 'Responsável', 'Início'];
        rows = list.map((p) => [
          p.title,
          p.category,
          p.status,
          p.location,
          p.responsibleName,
          p.startDate,
        ]);
      } else if (type === 'events') {
        const list = await db.select().from(events);
        headers = ['Evento', 'Categoria', 'Data', 'Hora', 'Local', 'Estado'];
        rows = list.map((e) => [e.title, e.category, e.eventDate, e.eventTime, e.location, e.status]);
      } else if (type === 'partners') {
        const list = await db.select().from(partners);
        headers = ['Organização', 'Sector', 'Email', 'Estado'];
        rows = list.map((p) => [p.organizationName, p.sector, p.contactEmail, p.status]);
      }

      const escapeCsv = (val: string) => `"${String(val ?? '').replace(/"/g, '""')}"`;
      const csv = [headers.map(escapeCsv).join(';'), ...rows.map((r) => r.map(escapeCsv).join(';'))].join(
        '\n',
      );

      await logAudit(req.dbUser!.email, req.dbUser!.role, 'EXPORTAR_RELATORIO', type);

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="orera-relatorio-${type}.csv"`);
      res.send('\uFEFF' + csv);
    } catch (error) {
      console.error('Report export error:', error);
      res.status(500).json({ error: 'Erro ao exportar relatório.' });
    }
  },
);

async function startServer() {
  await ensureDatabaseReady();
  if (process.env['NODE_ENV'] !== 'production') {
    const [{ default: react }, { default: tailwindcss }] = await Promise.all([
      import('@vitejs/plugin-react'),
      import('@tailwindcss/vite'),
    ]);
    const vite = await createViteServer({
      configFile: false,
      base: '/',
      plugins: [react(), tailwindcss()],
      resolve: {
        alias: {
          '@': path.resolve(process.cwd(), '.'),
        },
      },
      server: {
        middlewareMode: true,
        host: '0.0.0.0',
        port: PORT,
        allowedHosts: true as const,
        hmr: process.env['DISABLE_HMR'] !== 'true',
        watch: process.env['DISABLE_HMR'] === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use('/Orera', express.static(distPath));
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ORERA server running on http://0.0.0.0:${PORT}`);
    void ensureSeeded();
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
