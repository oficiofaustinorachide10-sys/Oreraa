import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { and, asc, count, desc, eq, ilike, or } from 'drizzle-orm';
import supabaseConfig from './supabase-config.json';
import { db, ensureDatabaseReady } from './src/db/index.ts';
import {
  activities,
  aiAuditLogs,
  announcements,
  auditLogs,
  chatGroupMembers,
  chatGroups,
  chatMessages,
  chatReports,
  contactMessages,
  contentRevisions,
  documents,
  emailLogs,
  eventRegistrations,
  events,
  gallery,
  internalMessages,
  memberCards,
  memberships,
  moderationCases,
  news,
  notifications,
  organizationSettings,
  partners,
  projects,
  publicationComments,
  publicationStars,
  publicationViews,
  responsibleEntities,
  suggestions,
  supportingCompanies,
  supportRequests,
  userFollows,
  users,
} from './src/db/schema.ts';
import { ensureSeeded } from './src/db/seed.ts';
import {
  ALL_ROLES,
  INITIAL_ADMIN_EMAIL,
  optionalAuth,
  requireAuth,
  requireRole,
  requireSuperAdmin,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  analyzeChatModerationContext,
  askOreraAdminAssistant,
  shouldRunContextualModeration,
} from './src/lib/oreraAi.ts';

const app = express();
const PORT = Number(process.env['PORT'] || 3000);

app.set('trust proxy', 1);
app.use(express.json({ limit: '8mb' }));

const realtimeClients = new Set<express.Response>();

function broadcastRealtime(
  topic: 'engagement' | 'feed' | 'community' | 'notification',
  payload: Record<string, unknown> = {},
) {
  const message = `event: orera-update\ndata: ${JSON.stringify({ topic, at: new Date().toISOString(), ...payload })}\n\n`;
  for (const client of realtimeClients) {
    try {
      client.write(message);
    } catch {
      realtimeClients.delete(client);
    }
  }
}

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

function sanitizeImageSource(value: unknown, maxLen = 8_000_000): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLen) return null;
  if (
    /^data:image\/(jpeg|jpg|png|webp|gif|heic|heif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)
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

const ORERA_STORAGE_BUCKET = 'Midia';

interface StorageUploadOutcome {
  url: string | null;
  warning?: string;
  code?: string;
  httpStatus?: number;
}

function sanitizeServerDiag(value: unknown, maxLen = 280): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = value
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g, '[JWT_REDACTED]')
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, '[DATABASE_URL_REDACTED]')
    .trim();
  return cleaned ? cleaned.slice(0, maxLen) : undefined;
}

function buildSafeServerError(
  error: unknown,
  stage: string,
  fallbackMessage: string,
): { error: string; stage: string; code?: string; detail?: string; hint?: string } {
  const errObj =
    typeof error === 'object' && error !== null
      ? (error as { code?: unknown; message?: unknown; detail?: unknown; hint?: unknown; cause?: unknown })
      : {};
  const causeObj =
    typeof errObj.cause === 'object' && errObj.cause !== null
      ? (errObj.cause as { code?: unknown; message?: unknown; detail?: unknown; hint?: unknown })
      : {};

  const code = sanitizeServerDiag(errObj.code ?? causeObj.code, 64);
  const rawMessage = sanitizeServerDiag(errObj.message ?? causeObj.message, 260);
  const detail = sanitizeServerDiag(errObj.detail ?? causeObj.detail, 260) ?? (rawMessage && rawMessage !== fallbackMessage ? rawMessage : undefined);
  const hint = sanitizeServerDiag(errObj.hint ?? causeObj.hint, 260);

  return {
    error: fallbackMessage,
    stage,
    ...(code ? { code } : {}),
    ...(detail ? { detail } : {}),
    ...(hint ? { hint } : {}),
  };
}

async function tryUploadDataUrlToSupabaseStorage(
  source: string | null,
  folder: string,
): Promise<StorageUploadOutcome> {
  if (!source) return { url: null };
  if (!source.startsWith('data:image/')) return { url: source };

  const sbUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!sbUrl || !serviceKey) {
    return {
      url: source,
      code: 'SERVER_STORAGE_KEY_MISSING',
      warning: 'Envio servidor para o bucket Midia ignorado: SUPABASE_SERVICE_ROLE_KEY não está configurada neste ambiente.',
    };
  }

  const match = source.match(/^data:image\/(jpeg|jpg|png|webp|gif|heic|heif);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    return {
      url: source,
      code: 'INVALID_IMAGE_DATA',
      warning: 'Formato de dados de imagem não reconhecido para envio ao bucket Midia.',
    };
  }

  const extRaw = match[1].toLowerCase();
  const ext = extRaw === 'jpeg' ? 'jpg' : extRaw;
  const contentType = `image/${extRaw === 'jpg' ? 'jpeg' : extRaw}`;
  const buffer = Buffer.from(match[2], 'base64');
  const safeFolder = folder.replace(/[^a-z0-9_-]/gi, '').toLowerCase() || 'media';
  const objectPath = `${safeFolder}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;

  try {
    const uploadRes = await fetch(`${sbUrl}/storage/v1/object/${ORERA_STORAGE_BUCKET}/${objectPath}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        'Content-Type': contentType,
        'x-upsert': 'false',
      },
      body: buffer,
    });
    if (!uploadRes.ok) {
      const errBody = await uploadRes.text().catch(() => '');
      const cleanDetail = sanitizeServerDiag(errBody, 220);
      console.error(`Supabase Storage upload failed (${uploadRes.status}) on ${objectPath}:`, cleanDetail);
      return {
        url: source,
        code: `STORAGE_HTTP_${uploadRes.status}`,
        httpStatus: uploadRes.status,
        warning: `Falha ao enviar para o bucket "${ORERA_STORAGE_BUCKET}" (HTTP ${uploadRes.status})${cleanDetail ? `: ${cleanDetail}` : ''}`,
      };
    }
    return { url: `${sbUrl}/storage/v1/object/public/${ORERA_STORAGE_BUCKET}/${objectPath}` };
  } catch (err) {
    const cleanDetail = sanitizeServerDiag(err instanceof Error ? err.message : String(err), 220);
    console.error(`Supabase Storage upload exception on ${objectPath}:`, cleanDetail);
    return {
      url: source,
      code: 'STORAGE_NETWORK_ERROR',
      warning: `Excepção ao enviar para o bucket "${ORERA_STORAGE_BUCKET}"${cleanDetail ? `: ${cleanDetail}` : ''}`,
    };
  }
}

async function tryDeleteSupabaseStorageByUrl(url: string | null | undefined): Promise<void> {
  if (!url) return;
  const marker = `/storage/v1/object/public/${ORERA_STORAGE_BUCKET}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return;

  const sbUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!sbUrl || !serviceKey) return;

  const objectPath = url.slice(idx + marker.length).split('?')[0];
  if (!objectPath) return;

  try {
    await fetch(`${sbUrl}/storage/v1/object/${ORERA_STORAGE_BUCKET}/${objectPath}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
      },
    });
  } catch {
    // Non-fatal cleanup
  }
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

function sanitizeAttachmentSource(
  value: unknown,
  maxLen = 5_000_000,
): { url: string; type: 'image' | 'document' } | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLen) return null;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return { url: trimmed, type: 'image' };
  }
  if (/^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return { url: trimmed, type: 'document' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return { url: parsed.toString(), type: 'document' };
    }
  } catch {
    return null;
  }
  return null;
}

async function recordRevision(params: {
  entityType: string;
  entityId: string | number;
  action: string;
  summary: string;
  snapshot?: Record<string, unknown> | null;
  actorEmail: string;
  actorRole: string;
}): Promise<void> {
  try {
    await db.insert(contentRevisions).values({
      entityType: params.entityType,
      entityId: String(params.entityId),
      action: params.action,
      summary: params.summary,
      snapshotJson: params.snapshot ?? null,
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
    });
  } catch (err) {
    console.error('Failed to record content revision:', err);
  }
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

// Mobile App Distribution Metadata (never fakes an unavailable APK binary)
app.get('/api/app/distribution-info', async (_req, res) => {
  const localApkPath = path.resolve(process.cwd(), 'public/downloads/orera-android.apk');
  let hasLocalApk = false;
  try {
    await fs.access(localApkPath);
    hasLocalApk = true;
  } catch {
    hasLocalApk = false;
  }
  const externalApkUrl = (process.env['ORERA_APK_URL'] || '').trim();
  const hasSignedApk = hasLocalApk || Boolean(externalApkUrl);

  res.json({
    appName: 'ORERA',
    organization: 'Associação Rede de Raparigas em Acção',
    version: '2.0.0',
    buildCode: 200,
    minAndroid: 'Android 8.0+',
    minIos: 'iOS 15.0+',
    pwaSupported: true,
    hasSignedApk,
    apkUrl: hasLocalApk ? './downloads/orera-android.apk' : externalApkUrl || null,
    releaseNotes:
      'Versão oficial móvel ORERA com instalação directa, notificações em tempo real, contador de mensagens no ícone, Comunidade privada e verificação QR.',
  });
});

// Real-time Server-Sent Events stream for stars, comments, and live feed
app.get('/api/realtime/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, at: new Date().toISOString() })}\n\n`);
  realtimeClients.add(res);

  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
      realtimeClients.delete(res);
    }
  }, 25_000);

  req.on('close', () => {
    clearInterval(keepAlive);
    realtimeClients.delete(res);
  });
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

  const commentRows = await db
    .select({ status: publicationComments.status })
    .from(publicationComments)
    .where(
      and(eq(publicationComments.entityType, entityType), eq(publicationComments.entityId, entityId)),
    );
  const commentsCount = commentRows.filter((c) => !c.status || c.status === 'ativo').length;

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
    commentsCount,
    userRating,
  };
}

async function dispatchNewContentNotification(params: {
  contentType: 'news' | 'project' | 'event' | 'announcement' | 'activity';
  id: number;
  title: string;
  summary: string;
}): Promise<void> {
  // IMPORTANT: Email is strictly reserved for the Welcome Email on registration.
  // All new publications, announcements, projects, events, and activities notify inside the mobile app only.
  const titleMap: Record<typeof params.contentType, string> = {
    news: 'ORERA — Nova publicação!',
    project: 'ORERA — Nova publicação!',
    activity: 'ORERA — Nova actividade!',
    announcement: `ORERA — Comunicado: ${params.title}`,
    event: `ORERA — Novo evento: ${params.title}`,
  };
  const bodyMap: Record<typeof params.contentType, string> = {
    news: 'A associação publicou uma nova actualização. Entre na aplicação para consultar.',
    project: 'A associação publicou uma nova actualização. Entre na aplicação para consultar.',
    activity: `Nova actividade registada: ${params.title}. Entre na aplicação para consultar.`,
    announcement: params.summary.slice(0, 180) || 'Novo comunicado oficial da ORERA.',
    event: params.summary.slice(0, 180) || 'Novo evento disponível na ORERA.',
  };
  const notifType =
    params.contentType === 'event'
      ? 'evento'
      : params.contentType === 'announcement'
        ? 'aviso'
        : 'publicacao';

  try {
    const allUsers = await db.select({ id: users.id }).from(users);
    if (allUsers.length > 0) {
      await db.insert(notifications).values(
        allUsers.map((u) => ({
          userId: u.id,
          title: titleMap[params.contentType],
          message: bodyMap[params.contentType],
          type: notifType,
          targetType: params.contentType,
          targetId: params.id,
        })),
      );
    }
    broadcastRealtime('notification', {
      targetType: params.contentType,
      targetId: params.id,
      title: titleMap[params.contentType],
    });
  } catch (err) {
    console.error('Failed to dispatch mobile content notification:', err);
  }
}

async function sendWelcomeEmailForUser(
  user: {
    id: number;
    email: string;
    displayName: string;
    welcomeEmailSent: boolean;
  },
  forceResend = false,
): Promise<{ sent: boolean; alreadySent: boolean; error?: string }> {
  if (user.welcomeEmailSent && !forceResend) {
    return { sent: false, alreadySent: true };
  }
  if (!user.email || user.email.endsWith('@orera.local')) {
    return { sent: false, alreadySent: false, error: 'Endereço de e-mail inválido.' };
  }

  const subject = 'Bem-vindo/a à ORERA — É bom ter-te na nossa rede!';

  try {
    if (!forceResend) {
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
        title: subject,
        message: `Olá ${user.displayName}, a sua conta foi criada com sucesso na aplicação oficial ORERA.`,
        type: 'sucesso',
        targetType: 'profile',
        targetId: user.id,
      });
      broadcastRealtime('notification', {
        targetType: 'profile',
        targetId: user.id,
        userId: user.id,
      });
    }

    const siteBase = (
      process.env['PUBLIC_SITE_URL'] || 'https://oficiofaustinorachide10-sys.github.io/Oreraa'
    ).replace(/\/+$/, '');
    const logoUrl = `${siteBase}/assets/aistudio/IMG_20261217_165149_ee4e5934.jpg`;
    const resendKey = process.env['RESEND_API_KEY']?.trim();
    const fromEmail =
      process.env['RESEND_FROM_EMAIL']?.trim() || 'ORERA <notificacoes@orera.org>';

    const safeName = escapeHtml(user.displayName || 'Membro ORERA');
    const html = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 620px; margin: 0 auto; border: 1px solid #e9d5ff; border-radius: 20px; overflow: hidden; background: #ffffff;">
        <div style="background: #ffffff; padding: 26px 28px 18px; text-align: center; border-bottom: 1px solid #f3e8ff;">
          <img src="${escapeHtml(logoUrl)}" alt="ORERA — Associação Rede de Raparigas em Acção" style="height: 76px; width: 76px; object-fit: contain; margin: 0 auto 10px; border-radius: 16px;" />
          <p style="margin: 0; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #6d28d9; font-weight: 700;">ORERA AI · Assistente da Associação Rede de Raparigas em Acção</p>
        </div>
        <div style="background: linear-gradient(135deg, #4C1D95, #6D28D9); padding: 24px 28px; color: #ffffff;">
          <h1 style="margin: 0; font-size: 21px; line-height: 1.35;">${escapeHtml(subject)}</h1>
        </div>
        <div style="padding: 28px; color: #1c1917; background: #ffffff; font-size: 14px; line-height: 1.7;">
          <p style="margin: 0 0 14px; font-size: 15px;">Olá <strong>${safeName}</strong>,</p>
          <p style="margin: 0 0 14px; color: #44403c;">
            É com grande alegria que lhe damos as boas-vindas à <strong>ORERA — Associação Rede de Raparigas em Acção</strong>.
          </p>
          <p style="margin: 0 0 14px; color: #44403c;">
            A sua conta foi criada com sucesso na nossa aplicação oficial. A partir de agora faz parte da nossa rede comunitária de protecção, dignidade, liderança e apoio mútuo.
          </p>
          <p style="margin: 0 0 14px; color: #44403c;">
            Na aplicação ORERA poderá acompanhar as nossas iniciativas, receber actualizações da associação, participar nas conversas da comunidade, comentar publicações, aceder aos serviços de apoio e interagir com outros membros da nossa rede.
          </p>
          <p style="margin: 0 0 14px; color: #44403c;">
            Estamos muito felizes por contar consigo nesta caminhada por uma sociedade mais justa, segura e igualitária.
          </p>
          <p style="margin: 0 0 14px; color: #44403c;">
            Caso tenha dúvidas ou precise de apoio, utilize os canais internos da aplicação ORERA ou contacte a nossa equipa oficial.
          </p>
          <p style="margin: 0 0 20px; font-weight: 700; color: #4C1D95;">
            Seja muito bem-vindo/a à ORERA!
          </p>
          <p style="margin: 0 0 22px; color: #1c1917;">
            Com os melhores cumprimentos,<br />
            <strong style="color: #4C1D95;">ORERA AI</strong><br />
            <span style="font-size: 13px; color: #57534e;">Assistente da Associação Rede de Raparigas em Acção.</span>
          </p>
          <a href="${escapeHtml(siteBase)}" style="display: inline-block; background: #5B21B6; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 13px; padding: 12px 26px; border-radius: 999px;">
            Abrir Aplicação ORERA →
          </a>
          <div style="margin-top: 28px; padding-top: 18px; border-top: 1px solid #f5f5f4; font-size: 12px; color: #78716c; line-height: 1.6;">
            <strong style="color: #4C1D95;">ORERA — Associação Rede de Raparigas em Acção</strong><br />
            Juntas por uma sociedade mais justa e igualitária.<br />
            Contacto oficial: associacaoorera.org@gmail.com
          </div>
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
          subject,
          html,
        }),
      });
      const errText = response.ok ? null : await response.text().catch(() => 'Falha Resend');
      await db.insert(emailLogs).values({
        userId: user.id,
        recipientEmail: user.email,
        template: 'welcome',
        subject,
        status: response.ok ? 'sent' : 'failed',
        provider: 'resend',
        errorMessage: errText ? errText.slice(0, 400) : null,
        sentAt: response.ok ? new Date() : null,
      });
      return { sent: response.ok, alreadySent: false, error: errText || undefined };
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
      const errText = response.ok ? null : await response.text().catch(() => 'Falha Edge Function');
      await db.insert(emailLogs).values({
        userId: user.id,
        recipientEmail: user.email,
        template: 'welcome',
        subject,
        status: response.ok ? 'sent' : 'failed',
        provider: 'edge-function',
        errorMessage: errText ? errText.slice(0, 400) : null,
        sentAt: response.ok ? new Date() : null,
      });
      return { sent: response.ok, alreadySent: false, error: errText || undefined };
    }

    await db.insert(emailLogs).values({
      userId: user.id,
      recipientEmail: user.email,
      template: 'welcome',
      subject,
      status: 'failed',
      provider: 'unconfigured',
      errorMessage: 'RESEND_API_KEY não configurada no servidor.',
    });
    return {
      sent: false,
      alreadySent: false,
      error: 'Serviço de e-mail (RESEND_API_KEY) não configurado no servidor.',
    };
  } catch (err) {
    console.error('Failed to send welcome email:', err);
    const errMsg = err instanceof Error ? err.message : 'Erro desconhecido';
    await db
      .insert(emailLogs)
      .values({
        userId: user.id,
        recipientEmail: user.email,
        template: 'welcome',
        subject,
        status: 'failed',
        provider: 'resend',
        errorMessage: errMsg.slice(0, 400),
      })
      .catch(() => {});
    return { sent: false, alreadySent: false, error: errMsg };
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
        targetType: 'event',
        targetId: eventRow.id,
      })),
    );
    broadcastRealtime('notification', {
      targetType: 'event',
      targetId: eventRow.id,
      title,
    });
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
    const companyRows = await db
      .select()
      .from(supportingCompanies)
      .where(eq(supportingCompanies.isActive, true))
      .orderBy(desc(supportingCompanies.createdAt));

    const entityRows = await db
      .select()
      .from(responsibleEntities)
      .where(eq(responsibleEntities.isActive, true))
      .orderBy(asc(responsibleEntities.displayOrder), asc(responsibleEntities.id));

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
        mediaType: g.mediaType || (g.mediaUrl ? 'image' : 'text'),
        isActive: g.hasConsent,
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

    const allCommentRows = await db
      .select({
        entityType: publicationComments.entityType,
        entityId: publicationComments.entityId,
        status: publicationComments.status,
      })
      .from(publicationComments);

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

    for (const c of allCommentRows) {
      if (c.status && c.status !== 'ativo') continue;
      const key = `${c.entityType}:${c.entityId}`;
      const cur = engagementBucket.get(key) ?? {
        totalStars: 0,
        ratingsCount: 0,
        commentsCount: 0,
        userRating: null,
      };
      cur.commentsCount += 1;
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
      .from(users)
      .where(eq(users.profileCompleted, true));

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
      partners: [],
      supportingCompanies: companyRows,
      responsibleEntities: entityRows,
      supportConfig: settingsRow?.supportConfigJson ?? null,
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
    const [{ value: activeMembersCount }] = await db
      .select({ value: count() })
      .from(users)
      .where(eq(users.profileCompleted, true));
    res.json({ activeMembersCount: Number(activeMembersCount) });
  } catch {
    res.json({ activeMembersCount: 0 });
  }
});

// Public / Authenticated Publication Comments & Star Ratings (1..5 stars + persistent comments)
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
    const allComments = await db
      .select()
      .from(publicationComments)
      .where(
        and(eq(publicationComments.entityType, entityType), eq(publicationComments.entityId, entityId)),
      )
      .orderBy(desc(publicationComments.createdAt));

    const allUsersList = await db
      .select({
        id: users.id,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        role: users.role,
        province: users.province,
      })
      .from(users);
    const usersById = new Map(allUsersList.map((u) => [u.id, u]));

    const comments = allComments
      .filter((c) => !c.status || c.status === 'ativo')
      .map((c) => {
        const author = usersById.get(c.userId);
        return {
          ...c,
          authorName: author?.displayName || c.authorName,
          authorAvatar: author?.avatarUrl ?? c.authorAvatar,
          authorRole: author?.role || 'visitante',
          authorProvince: author?.province ?? null,
        };
      });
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
      .select({ id: publicationStars.id, rating: publicationStars.rating })
      .from(publicationStars)
      .where(
        and(
          eq(publicationStars.entityType, entityType),
          eq(publicationStars.entityId, entityId),
          eq(publicationStars.userId, req.dbUser!.id),
        ),
      )
      .limit(1);

    // Stars are permanent and cannot be removed once given
    if (existing.length === 0) {
      await db.insert(publicationStars).values({
        entityType,
        entityId,
        userId: req.dbUser!.id,
        rating: 5,
      });
    }

    const summary = await getPublicationSummary(entityType, entityId, req.dbUser!.id);
    if (existing.length === 0) {
      broadcastRealtime('engagement', { entityType, entityId });
    }
    res.json({
      liked: true,
      permanent: true,
      alreadyStarred: existing.length > 0,
      summary,
      message:
        existing.length > 0
          ? 'A sua estrela já está registada permanentemente.'
          : 'Estrela registada permanentemente.',
    });
  } catch (error) {
    console.error('Permanent star like error:', error);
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

    broadcastRealtime('engagement', { entityType, entityId });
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
    const parsedRating = Math.round(Number(req.body?.rating));
    const rating = parsedRating >= 1 && parsedRating <= 5 ? parsedRating : 0;

    if (!Number.isInteger(entityId) || entityId <= 0) {
      res.status(400).json({ error: 'Publicação inválida.' });
      return;
    }
    if (rating < 1 || rating > 5) {
      res.status(400).json({ error: 'Indique uma avaliação válida entre 1 e 5 estrelas.' });
      return;
    }

    const exists = await publicationExists(entityType, entityId);
    if (!exists) {
      res.status(404).json({ error: 'Publicação não encontrada.' });
      return;
    }

    const existingStar = await db
      .select({ id: publicationStars.id, rating: publicationStars.rating })
      .from(publicationStars)
      .where(
        and(
          eq(publicationStars.entityType, entityType),
          eq(publicationStars.entityId, entityId),
          eq(publicationStars.userId, req.dbUser!.id),
        ),
      )
      .limit(1);

    if (existingStar.length > 0) {
      const summary = await getPublicationSummary(entityType, entityId, req.dbUser!.id);
      res.json({
        summary,
        permanent: true,
        alreadyStarred: true,
        message: 'A sua avaliação em estrelas já está registada permanentemente.',
      });
      return;
    }

    await db.insert(publicationStars).values({
      entityType,
      entityId,
      userId: req.dbUser!.id,
      rating,
    });

    const summary = await getPublicationSummary(entityType, entityId, req.dbUser!.id);
    broadcastRealtime('engagement', { entityType, entityId });
    res.json({
      summary,
      permanent: true,
      alreadyStarred: false,
      message: 'Avaliação por estrelas guardada permanentemente.',
    });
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
        status: 'ativo',
      })
      .returning();

    const summary = await getPublicationSummary(entityType, entityId, req.dbUser!.id);
    broadcastRealtime('engagement', { entityType, entityId });

    // Notify previous commenters and admin/coordination about the new comment (in-app notification only)
    void (async () => {
      try {
        const previousCommenters = await db
          .select({ userId: publicationComments.userId })
          .from(publicationComments)
          .where(
            and(
              eq(publicationComments.entityType, entityType),
              eq(publicationComments.entityId, entityId),
            ),
          );
        const adminStaff = await db
          .select({ id: users.id })
          .from(users)
          .where(or(eq(users.role, 'superadministrador'), eq(users.role, 'administrador')));

        const recipientIds = new Set<number>();
        for (const c of previousCommenters) recipientIds.add(c.userId);
        for (const s of adminStaff) recipientIds.add(s.id);
        recipientIds.delete(req.dbUser!.id);

        if (recipientIds.size > 0) {
          await db.insert(notifications).values(
            Array.from(recipientIds).map((uid) => ({
              userId: uid,
              title: 'ORERA — Novo comentário',
              message: `${req.dbUser!.displayName} comentou: "${content.slice(0, 110)}"`,
              type: 'comentario',
              targetType: entityType,
              targetId: entityId,
            })),
          );
          broadcastRealtime('notification', {
            targetType: entityType,
            targetId: entityId,
            title: 'ORERA — Novo comentário',
          });
        }
      } catch (notifErr) {
        console.error('Comment notification error:', notifErr);
      }
    })();

    res.status(201).json({
      comment: {
        ...created,
        authorRole: req.dbUser!.role,
        authorProvince: req.dbUser!.province ?? null,
      },
      summary,
    });
  } catch (error) {
    console.error('Create publication comment error:', error);
    res.status(500).json({ error: 'Erro ao publicar comentário.' });
  }
});

app.patch('/api/publications/comments/:commentId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const commentId = Number(req.params.commentId);
    const content = sanitizeText(req.body?.content, 1500);
    if (!Number.isInteger(commentId) || commentId <= 0 || !content || content.length < 2) {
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
      res.status(403).json({ error: 'Sem permissão para editar este comentário.' });
      return;
    }

    const prevHistory = Array.isArray(comment.editHistoryJson) ? comment.editHistoryJson : [];
    const nextHistory = [
      ...prevHistory,
      { content: comment.content, editedAt: new Date().toISOString() },
    ];

    const [updated] = await db
      .update(publicationComments)
      .set({
        content,
        editedAt: new Date(),
        editHistoryJson: nextHistory,
      })
      .where(eq(publicationComments.id, commentId))
      .returning();

    await recordRevision({
      entityType: 'publication_comments',
      entityId: commentId,
      action: 'EDITAR_COMENTARIO',
      summary: `Comentário editado em ${comment.entityType}#${comment.entityId}`,
      snapshot: { anterior: comment.content, novo: content },
      actorEmail: req.dbUser!.email,
      actorRole: req.dbUser!.role,
    });

    broadcastRealtime('engagement', {
      entityType: comment.entityType,
      entityId: comment.entityId,
    });
    const [author] = await db
      .select({ displayName: users.displayName, avatarUrl: users.avatarUrl, role: users.role, province: users.province })
      .from(users)
      .where(eq(users.id, updated.userId))
      .limit(1);
    res.json({
      comment: {
        ...updated,
        authorName: author?.displayName || updated.authorName,
        authorAvatar: author?.avatarUrl ?? updated.authorAvatar,
        authorRole: author?.role || 'visitante',
        authorProvince: author?.province ?? null,
      },
    });
  } catch (error) {
    console.error('Edit comment error:', error);
    res.status(500).json({ error: 'Erro ao editar comentário.' });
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
    await recordRevision({
      entityType: 'publication_comments',
      entityId: commentId,
      action: 'ELIMINAR_COMENTARIO',
      summary: `Comentário removido de ${comment.entityType}#${comment.entityId}`,
      snapshot: { content: comment.content, authorName: comment.authorName },
      actorEmail: req.dbUser!.email,
      actorRole: req.dbUser!.role,
    });

    const summary = await getPublicationSummary(
      comment.entityType as PublicationEntityType,
      comment.entityId,
      req.dbUser!.id,
    );
    broadcastRealtime('engagement', {
      entityType: comment.entityType,
      entityId: comment.entityId,
    });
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
      needsAdminWelcome: user.role === 'superadministrador' && !user.adminWelcomeSeen,
    });
  } catch (error) {
    console.error('Failed to fetch session profile:', error);
    res.status(500).json({ error: 'Erro ao carregar o perfil do utilizador.' });
  }
});

app.post('/api/admin/welcome-complete', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const [updated] = await db
      .update(users)
      .set({ adminWelcomeSeen: true, updatedAt: new Date() })
      .where(eq(users.id, req.dbUser!.id))
      .returning();

    await logAudit(
      req.dbUser!.email,
      req.dbUser!.role,
      'SUPERADMIN_BOAS_VINDAS_CONCLUIDAS',
      'users',
      req.dbUser!.id,
      'Primeiro acesso do superadministrador confirmado.',
    );

    res.json({ ok: true, user: updated });
  } catch (error) {
    console.error('Admin welcome complete error:', error);
    res.status(500).json({ error: 'Erro ao confirmar boas-vindas administrativas.' });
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
    const rawNotifPerm = sanitizeText(req.body?.notificationPermissionStatus, 24);
    const notificationPermissionStatus = ['granted', 'denied', 'default', 'unsupported'].includes(
      rawNotifPerm,
    )
      ? rawNotifPerm
      : user.notificationPermissionStatus;
    const prefs = req.body?.notificationPrefs;
    const notificationPrefs =
      prefs && typeof prefs === 'object'
        ? {
            emailAlerts: Boolean(prefs.emailAlerts),
            eventAlerts: Boolean(prefs.eventAlerts),
            activityAlerts: Boolean(prefs.activityAlerts),
          }
        : user.notificationPrefs;

    const wasCompleted = Boolean(user.profileCompleted);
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
        notificationPermissionStatus,
        notificationPrefs,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id))
      .returning();

    await db
      .update(publicationComments)
      .set({
        authorName: updated.displayName,
        authorAvatar: updated.avatarUrl,
      })
      .where(eq(publicationComments.userId, user.id));

    broadcastRealtime('engagement', {
      action: wasCompleted ? 'profile-sync' : 'member-registered',
      userId: user.id,
    });
    res.json({ user: updated, message: 'Perfil atualizado com sucesso.' });
  } catch (error) {
    console.error('Profile update failed:', error);
    res.status(500).json({ error: 'Erro ao atualizar perfil.' });
  }
});

// Public / Authenticated User Directory, Profiles & Follow System
app.get('/api/users/directory', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const viewerId = req.dbUser?.id ?? null;
    const allCompletedUsers = await db
      .select({
        id: users.id,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        role: users.role,
        province: users.province,
        bio: users.bio,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.profileCompleted, true))
      .orderBy(desc(users.createdAt));

    const allFollows = await db.select().from(userFollows);
    const followersMap = new Map<number, number>();
    const followingMap = new Map<number, number>();
    const viewerFollowingSet = new Set<number>();

    for (const f of allFollows) {
      followersMap.set(f.followingId, (followersMap.get(f.followingId) ?? 0) + 1);
      followingMap.set(f.followerId, (followingMap.get(f.followerId) ?? 0) + 1);
      if (viewerId && f.followerId === viewerId) {
        viewerFollowingSet.add(f.followingId);
      }
    }

    res.json({
      users: allCompletedUsers.map((u) => ({
        id: u.id,
        displayName: u.displayName,
        avatarUrl: u.avatarUrl,
        role: u.role,
        province: u.province,
        bio: u.bio,
        followersCount: followersMap.get(u.id) ?? 0,
        followingCount: followingMap.get(u.id) ?? 0,
        isFollowing: viewerFollowingSet.has(u.id),
        createdAt: new Date(u.createdAt).toISOString(),
      })),
    });
  } catch (error) {
    console.error('User directory error:', error);
    res.status(500).json({ error: 'Erro ao carregar utilizadores da comunidade.' });
  }
});

app.get('/api/users/:userId/profile', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const targetId = Number(req.params.userId);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      res.status(400).json({ error: 'Utilizador inválido.' });
      return;
    }

    const [target] = await db
      .select({
        id: users.id,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        role: users.role,
        province: users.province,
        bio: users.bio,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, targetId))
      .limit(1);

    if (!target) {
      res.status(404).json({ error: 'Utilizador não encontrado.' });
      return;
    }

    const [{ value: followersCount }] = await db
      .select({ value: count() })
      .from(userFollows)
      .where(eq(userFollows.followingId, targetId));

    const [{ value: followingCount }] = await db
      .select({ value: count() })
      .from(userFollows)
      .where(eq(userFollows.followerId, targetId));

    let isFollowing = false;
    if (req.dbUser && req.dbUser.id !== targetId) {
      const [rel] = await db
        .select({ id: userFollows.id })
        .from(userFollows)
        .where(and(eq(userFollows.followerId, req.dbUser.id), eq(userFollows.followingId, targetId)))
        .limit(1);
      isFollowing = Boolean(rel);
    }

    res.json({
      profile: {
        ...target,
        followersCount: Number(followersCount),
        followingCount: Number(followingCount),
        isFollowing,
        createdAt: new Date(target.createdAt).toISOString(),
      },
    });
  } catch (error) {
    console.error('Load user public profile error:', error);
    res.status(500).json({ error: 'Erro ao carregar perfil do utilizador.' });
  }
});

app.post('/api/users/:userId/follow', requireAuth, async (req: AuthRequest, res) => {
  try {
    const followerId = req.dbUser!.id;
    const followingId = Number(req.params.userId);
    if (!Number.isInteger(followingId) || followingId <= 0) {
      res.status(400).json({ error: 'Utilizador inválido.' });
      return;
    }
    if (followerId === followingId) {
      res.status(400).json({ error: 'Não é possível seguir a sua própria conta.' });
      return;
    }

    const [target] = await db
      .select({ id: users.id, displayName: users.displayName })
      .from(users)
      .where(eq(users.id, followingId))
      .limit(1);
    if (!target) {
      res.status(404).json({ error: 'Utilizador não encontrado.' });
      return;
    }

    const existing = await db
      .select({ id: userFollows.id })
      .from(userFollows)
      .where(and(eq(userFollows.followerId, followerId), eq(userFollows.followingId, followingId)))
      .limit(1);

    if (existing.length === 0) {
      await db.insert(userFollows).values({ followerId, followingId });
      await db.insert(notifications).values({
        userId: followingId,
        title: 'ORERA — Novo seguidor',
        message: `${req.dbUser!.displayName} começou a seguir o seu perfil na comunidade ORERA.`,
        type: 'comunidade',
        targetType: 'profile',
        targetId: followerId,
      });
      broadcastRealtime('notification', { targetType: 'profile', targetId: followingId });
      broadcastRealtime('engagement', { action: 'follow', targetId: followingId });
    }

    const [{ value: followersCount }] = await db
      .select({ value: count() })
      .from(userFollows)
      .where(eq(userFollows.followingId, followingId));

    res.json({
      isFollowing: true,
      followersCount: Number(followersCount),
      message: `Agora está a seguir ${target.displayName}.`,
    });
  } catch (error) {
    console.error('Follow user error:', error);
    res.status(500).json({ error: 'Erro ao seguir utilizador.' });
  }
});

app.delete('/api/users/:userId/unfollow', requireAuth, async (req: AuthRequest, res) => {
  try {
    const followerId = req.dbUser!.id;
    const followingId = Number(req.params.userId);
    if (!Number.isInteger(followingId) || followingId <= 0) {
      res.status(400).json({ error: 'Utilizador inválido.' });
      return;
    }

    await db
      .delete(userFollows)
      .where(and(eq(userFollows.followerId, followerId), eq(userFollows.followingId, followingId)));

    const [{ value: followersCount }] = await db
      .select({ value: count() })
      .from(userFollows)
      .where(eq(userFollows.followingId, followingId));

    broadcastRealtime('engagement', { action: 'unfollow', targetId: followingId });
    res.json({
      isFollowing: false,
      followersCount: Number(followersCount),
      message: 'Deixou de seguir este utilizador.',
    });
  } catch (error) {
    console.error('Unfollow user error:', error);
    res.status(500).json({ error: 'Erro ao deixar de seguir utilizador.' });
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

// Public partner registration discontinued (use Apoiar a ORERA / Contactos)
app.post('/api/partners/apply', requireAuth, (_req: AuthRequest, res) => {
  res.status(410).json({
    error:
      'A inscrição pública de parceiros foi descontinuada. Utilize o canal institucional Apoiar a ORERA ou Contactos.',
  });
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

// Partner portal workspace discontinued
app.get('/api/partner/dashboard', requireAuth, (_req: AuthRequest, res) => {
  res.status(410).json({
    error: 'A área pública de parceiros foi descontinuada. Consulte Apoiar a ORERA e Empresas Apoiantes.',
  });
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
        target.email.toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase() &&
        nextRole !== 'superadministrador'
      ) {
        res.status(403).json({
          error: 'A conta principal de Superadministrador não pode perder privilégios administrativos.',
        });
        return;
      }

      if (
        (nextRole === 'superadministrador' || nextRole === 'administrador') &&
        target.email.toLowerCase() !== INITIAL_ADMIN_EMAIL.toLowerCase()
      ) {
        res.status(403).json({
          error: `Apenas ${INITIAL_ADMIN_EMAIL} pode deter funções de Administrador / Superadministrador.`,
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
        sanitizeImageSource(req.body?.imageUrl) ||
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
      await recordRevision({
        entityType: 'project',
        entityId: created.id,
        action: 'CRIAR',
        summary: `Projecto criado: ${created.title}`,
        snapshot: { title: created.title, category: created.category, status: created.status },
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
      });
      await dispatchNewContentNotification({
        contentType: 'project',
        id: created.id,
        title: created.title,
        summary: created.description,
      });
      broadcastRealtime('feed', { entityType: 'project', id: created.id });
      res.status(201).json({ project: created });
    } catch (error) {
      console.error('Create project error:', error);
      res.status(500).json(buildSafeServerError(error, 'POST /api/admin/projects', 'Erro ao criar projeto.'));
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
      await recordRevision({
        entityType: 'project',
        entityId: id,
        action: 'ATUALIZAR',
        summary: `Projecto actualizado: ${updated.title} (${updated.status})`,
        snapshot: { title: updated.title, status: updated.status },
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
      });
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
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      await db
        .delete(publicationStars)
        .where(and(eq(publicationStars.entityType, 'project'), eq(publicationStars.entityId, id)));
      await db
        .delete(publicationComments)
        .where(and(eq(publicationComments.entityType, 'project'), eq(publicationComments.entityId, id)));
      await db
        .delete(publicationViews)
        .where(and(eq(publicationViews.entityType, 'project'), eq(publicationViews.entityId, id)));
      await db.delete(projects).where(eq(projects.id, id));
      await logAudit(req.dbUser!.email, req.dbUser!.role, 'ELIMINAR_PROJETO', 'projects', id);
      await recordRevision({
        entityType: 'project',
        entityId: id,
        action: 'ELIMINAR',
        summary: `Projecto #${id} eliminado pelo superadministrador`,
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
      });
      broadcastRealtime('feed', { action: 'delete', entityType: 'project', id });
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
      const coverImage = req.body?.coverImage ? sanitizeImageSource(req.body.coverImage) : null;

      if (!title && !coverImage) {
        res.status(400).json({ error: 'Escreva um texto ou seleccione uma fotografia para publicar.' });
        return;
      }

      const safeTitle = title || 'Publicação ORERA';
      const safeExcerpt = excerpt || (content ? content.slice(0, 220) : '');

      const [created] = await db
        .insert(news)
        .values({
          title: safeTitle,
          slug: `${slugify(safeTitle)}-${Date.now().toString().slice(-4)}`,
          category,
          excerpt: safeExcerpt,
          content,
          coverImage,
          authorName: req.dbUser!.displayName,
          publishedAt: new Date().toISOString().slice(0, 10),
          status: 'Publicado',
          isDemo: false,
        })
        .returning();

      await logAudit(req.dbUser!.email, req.dbUser!.role, 'PUBLICAR_NOTICIA', 'news', created.id, safeTitle);
      await recordRevision({
        entityType: 'news',
        entityId: created.id,
        action: 'PUBLICAR',
        summary: `Notícia publicada: ${created.title}`,
        snapshot: { title: created.title, category: created.category },
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
      });
      await dispatchNewContentNotification({
        contentType: 'news',
        id: created.id,
        title: created.title,
        summary: created.excerpt || created.title,
      });
      broadcastRealtime('feed', { entityType: 'news', id: created.id });
      res.status(201).json({ article: created });
    } catch (error) {
      console.error('Create news error:', error);
      res.status(500).json(buildSafeServerError(error, 'POST /api/admin/news', 'Erro ao publicar notícia.'));
    }
  },
);

app.delete(
  '/api/admin/news/:id',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      await db
        .delete(publicationStars)
        .where(and(eq(publicationStars.entityType, 'news'), eq(publicationStars.entityId, id)));
      await db
        .delete(publicationComments)
        .where(and(eq(publicationComments.entityType, 'news'), eq(publicationComments.entityId, id)));
      await db
        .delete(publicationViews)
        .where(and(eq(publicationViews.entityType, 'news'), eq(publicationViews.entityId, id)));
      await db.delete(news).where(eq(news.id, id));
      await logAudit(req.dbUser!.email, req.dbUser!.role, 'ELIMINAR_NOTICIA', 'news', id);
      await recordRevision({
        entityType: 'news',
        entityId: id,
        action: 'ELIMINAR',
        summary: `Publicação #${id} eliminada pelo superadministrador`,
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
      });
      broadcastRealtime('feed', { action: 'delete', entityType: 'news', id });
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
      const imageUrl = req.body?.imageUrl ? sanitizeImageSource(req.body.imageUrl) : null;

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
          imageUrl,
          isDemo: false,
        })
        .returning();

      await notifyUsersAboutEvent(created, 'created');
      await logAudit(req.dbUser!.email, req.dbUser!.role, 'CRIAR_EVENTO', 'events', created.id, title);
      await recordRevision({
        entityType: 'event',
        entityId: created.id,
        action: 'CRIAR',
        summary: `Evento criado: ${created.title}`,
        snapshot: { title: created.title, eventDate: created.eventDate, location: created.location },
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
      });
      broadcastRealtime('feed', { entityType: 'event', id: created.id });
      res.status(201).json({ event: created });
    } catch (error) {
      console.error('Create event error:', error);
      res.status(500).json(buildSafeServerError(error, 'POST /api/admin/events', 'Erro ao criar evento.'));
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
      await recordRevision({
        entityType: 'event',
        entityId: id,
        action: 'ATUALIZAR',
        summary: `Evento actualizado: ${updated.title} (${updated.status})`,
        snapshot: { title: updated.title, status: updated.status },
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
      });
      res.json({ event: updated });
    } catch (error) {
      console.error('Update event error:', error);
      res.status(500).json({ error: 'Erro ao atualizar evento.' });
    }
  },
);

app.delete(
  '/api/admin/events/:id',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      await db
        .delete(publicationStars)
        .where(and(eq(publicationStars.entityType, 'event'), eq(publicationStars.entityId, id)));
      await db
        .delete(publicationComments)
        .where(and(eq(publicationComments.entityType, 'event'), eq(publicationComments.entityId, id)));
      await db
        .delete(publicationViews)
        .where(and(eq(publicationViews.entityType, 'event'), eq(publicationViews.entityId, id)));
      await db.delete(events).where(eq(events.id, id));
      await logAudit(req.dbUser!.email, req.dbUser!.role, 'ELIMINAR_EVENTO', 'events', id);
      await recordRevision({
        entityType: 'event',
        entityId: id,
        action: 'ELIMINAR',
        summary: `Evento #${id} eliminado pelo superadministrador`,
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
      });
      broadcastRealtime('feed', { action: 'delete', entityType: 'event', id });
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete event error:', error);
      res.status(500).json({ error: 'Erro ao eliminar evento.' });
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

      await dispatchNewContentNotification({
        contentType: 'announcement',
        id: created.id,
        title: created.title,
        summary: created.content,
      });
      await logAudit(req.dbUser!.email, req.dbUser!.role, 'CRIAR_COMUNICADO', 'announcements', created.id, title);
      broadcastRealtime('feed', { entityType: 'announcement', id: created.id });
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

app.post(
  '/api/admin/gallery',
  requireAuth,
  requireRole(EDITORIAL_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const rawTitle = sanitizeText(req.body?.title, 160);
      const album = sanitizeText(req.body?.album, 80) || 'Acções Comunitárias';
      const category = sanitizeText(req.body?.category, 80) || 'Comunidade';
      const caption = sanitizeText(req.body?.caption, 300) || '';
      const mediaUrl = sanitizeImageSource(req.body?.mediaUrl);
      if (!mediaUrl) {
        res.status(400).json({ error: 'Seleccione uma fotografia válida da galeria do dispositivo.' });
        return;
      }
      const title = rawTitle || caption || 'Fotografia ORERA';
      const [created] = await db
        .insert(gallery)
        .values({
          title,
          album,
          category,
          mediaType: 'image',
          mediaUrl,
          caption: caption || (rawTitle || ''),
          hasConsent: true,
          isDemo: false,
        })
        .returning();
      await logAudit(req.dbUser!.email, req.dbUser!.role, 'ADICIONAR_GALERIA', 'gallery', created.id, title);
      broadcastRealtime('feed', { entityType: 'gallery', id: created.id });
      res.status(201).json({ item: created });
    } catch (error) {
      console.error('Add gallery item error:', error);
      res.status(500).json(buildSafeServerError(error, 'POST /api/admin/gallery', 'Erro ao adicionar fotografia à galeria.'));
    }
  },
);

app.delete(
  '/api/admin/gallery/:id',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      await db.delete(gallery).where(eq(gallery.id, id));
      await logAudit(req.dbUser!.email, req.dbUser!.role, 'REMOVER_GALERIA', 'gallery', id);
      broadcastRealtime('feed', { action: 'delete', entityType: 'gallery', id });
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete gallery item error:', error);
      res.status(500).json({ error: 'Erro ao remover fotografia da galeria.' });
    }
  },
);

app.post(
  '/api/admin/activities',
  requireAuth,
  requireRole(COORDINATION_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const title = sanitizeText(req.body?.title, 180);
      const description = sanitizeText(req.body?.description, 2000);
      const activityDate = sanitizeText(req.body?.activityDate, 30) || new Date().toISOString().slice(0, 10);
      const location = sanitizeText(req.body?.location, 140) || 'Sede ORERA';
      const participantsCount = Number(req.body?.participantsCount) || 0;
      const status = sanitizeText(req.body?.status, 40) || 'Realizada';
      if (!title || !description) {
        res.status(400).json({ error: 'Título e descrição da actividade são obrigatórios.' });
        return;
      }
      const [created] = await db
        .insert(activities)
        .values({
          title,
          description,
          activityDate,
          location,
          participantsCount,
          status,
        })
        .returning();
      await dispatchNewContentNotification({
        contentType: 'activity',
        id: created.id,
        title: created.title,
        summary: created.description,
      });
      await logAudit(req.dbUser!.email, req.dbUser!.role, 'CRIAR_ACTIVIDADE', 'activities', created.id, title);
      broadcastRealtime('feed', { entityType: 'activity', id: created.id });
      res.status(201).json({ activity: created });
    } catch (error) {
      console.error('Create activity error:', error);
      res.status(500).json({ error: 'Erro ao registar actividade.' });
    }
  },
);

app.delete(
  '/api/admin/activities/:id',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      await db.delete(activities).where(eq(activities.id, id));
      await logAudit(req.dbUser!.email, req.dbUser!.role, 'REMOVER_ACTIVIDADE', 'activities', id);
      broadcastRealtime('feed', { action: 'delete', entityType: 'activity', id });
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete activity error:', error);
      res.status(500).json({ error: 'Erro ao remover actividade.' });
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
          mediaType: r.mediaType || (r.mediaUrl ? 'image' : 'text'),
          isActive: r.hasConsent,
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
      const sanitizedInputUrl = sanitizeImageSource(req.body?.image ?? req.body?.mediaUrl);
      const rawAlt = sanitizeText(req.body?.alt ?? req.body?.title, 200);
      const caption = sanitizeText(req.body?.caption, 400);
      const textContent = caption || rawAlt;

      if (!sanitizedInputUrl && !textContent) {
        res.status(400).json({
          error: 'Adicione uma fotografia da galeria do dispositivo ou escreva um texto para publicar no banner.',
        });
        return;
      }

      const storageOutcome = await tryUploadDataUrlToSupabaseStorage(sanitizedInputUrl, 'banners');
      const storedUrl = storageOutcome.url;
      const mediaType = storedUrl ? (textContent ? 'text_photo' : 'image') : 'text';
      const title = rawAlt || caption || 'Banner institucional ORERA';

      const [created] = await db
        .insert(gallery)
        .values({
          title,
          album: 'Carrossel Hero',
          category: 'Carrossel Hero',
          mediaType,
          mediaUrl: storedUrl || '',
          caption: caption || '',
          hasConsent: req.body?.isActive !== false,
          isDemo: false,
        })
        .returning();

      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        'ADICIONAR_SLIDE_HERO',
        'gallery',
        created.id,
        title,
      );
      broadcastRealtime('feed', { entityType: 'hero_slide', id: created.id });

      res.status(201).json({
        slide: {
          id: created.id,
          image: created.mediaUrl,
          alt: created.title,
          caption: created.caption,
          mediaType: created.mediaType,
          isActive: created.hasConsent,
          createdAt: new Date(created.createdAt).toISOString(),
        },
        ...(storageOutcome.warning ? { storageWarning: storageOutcome.warning } : {}),
        message: 'Publicação adicionada ao banner principal.',
      });
    } catch (error) {
      console.error('Create hero slide error:', error);
      res.status(500).json(
        buildSafeServerError(error, 'POST /api/admin/hero-slides', 'Não foi possível guardar o banner. Tente novamente.'),
      );
    }
  },
);

app.patch(
  '/api/admin/hero-slides/:id',
  requireAuth,
  requireRole(EDITORIAL_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Identificador de banner inválido.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(gallery)
        .where(and(eq(gallery.id, id), eq(gallery.album, 'Carrossel Hero')));
      if (!existing) {
        res.status(404).json({ error: 'Banner não encontrado.' });
        return;
      }

      const updates: Partial<typeof gallery.$inferInsert> = {};
      if (req.body?.alt !== undefined || req.body?.title !== undefined) {
        const nextTitle = sanitizeText(req.body?.alt ?? req.body?.title, 200);
        if (nextTitle) updates.title = nextTitle;
      }
      if (req.body?.caption !== undefined) {
        updates.caption = sanitizeText(req.body?.caption, 400);
      }
      if (typeof req.body?.isActive === 'boolean') {
        updates.hasConsent = req.body.isActive;
      }
      let storageWarning: string | undefined;
      if (req.body?.image !== undefined || req.body?.mediaUrl !== undefined) {
        const incoming = req.body?.image ?? req.body?.mediaUrl;
        if (incoming === '' || incoming === null) {
          if (existing.mediaUrl) {
            await tryDeleteSupabaseStorageByUrl(existing.mediaUrl);
          }
          updates.mediaUrl = '';
        } else {
          const sanitized = sanitizeImageSource(incoming);
          if (!sanitized) {
            res.status(400).json({ error: 'Formato de imagem inválido.', stage: 'PATCH /api/admin/hero-slides/:id' });
            return;
          }
          const storageOutcome = await tryUploadDataUrlToSupabaseStorage(sanitized, 'banners');
          storageWarning = storageOutcome.warning;
          const storedUrl = storageOutcome.url;
          if (existing.mediaUrl && existing.mediaUrl !== storedUrl) {
            await tryDeleteSupabaseStorageByUrl(existing.mediaUrl);
          }
          updates.mediaUrl = storedUrl || '';
        }
      }

      const nextMediaUrl = updates.mediaUrl !== undefined ? updates.mediaUrl : existing.mediaUrl;
      const nextCaption = updates.caption !== undefined ? updates.caption : existing.caption;
      const nextTitle = updates.title !== undefined ? updates.title : existing.title;
      updates.mediaType = nextMediaUrl ? (nextCaption || nextTitle ? 'text_photo' : 'image') : 'text';

      const [updated] = await db
        .update(gallery)
        .set(updates)
        .where(and(eq(gallery.id, id), eq(gallery.album, 'Carrossel Hero')))
        .returning();

      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        'ACTUALIZAR_SLIDE_HERO',
        'gallery',
        id,
        updated.title,
      );
      broadcastRealtime('feed', { action: 'update', entityType: 'hero_slide', id });

      res.json({
        slide: {
          id: updated.id,
          image: updated.mediaUrl,
          alt: updated.title,
          caption: updated.caption,
          mediaType: updated.mediaType,
          isActive: updated.hasConsent,
          createdAt: new Date(updated.createdAt).toISOString(),
        },
        ...(storageWarning ? { storageWarning } : {}),
        message: 'Banner actualizado com sucesso.',
      });
    } catch (error) {
      console.error('Update hero slide error:', error);
      res.status(500).json(
        buildSafeServerError(error, 'PATCH /api/admin/hero-slides/:id', 'Não foi possível actualizar o banner.'),
      );
    }
  },
);

app.delete(
  '/api/admin/hero-slides/:id',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Identificador de publicação inválido.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(gallery)
        .where(and(eq(gallery.id, id), eq(gallery.album, 'Carrossel Hero')));

      await db
        .delete(gallery)
        .where(and(eq(gallery.id, id), eq(gallery.album, 'Carrossel Hero')));

      if (existing?.mediaUrl) {
        await tryDeleteSupabaseStorageByUrl(existing.mediaUrl);
      }

      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        'REMOVER_SLIDE_HERO',
        'gallery',
        id,
      );
      broadcastRealtime('feed', { action: 'delete', entityType: 'hero_slide', id });

      res.json({ ok: true, message: 'Banner eliminado.' });
    } catch (error) {
      console.error('Delete hero slide error:', error);
      res.status(500).json(
        buildSafeServerError(error, 'DELETE /api/admin/hero-slides/:id', 'Não foi possível remover o banner.'),
      );
    }
  },
);

// Superadmin Exclusive 3-Mode Quick Publisher & Universal Delete Any Publication
app.post(
  '/api/admin/publications',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    try {
      const modeRaw = sanitizeText(req.body?.mode, 20);
      const mode = ['text', 'photo', 'text_photo'].includes(modeRaw) ? modeRaw : 'text_photo';
      const category = sanitizeText(req.body?.category, 80) || 'Comunidade';
      const rawTitle = sanitizeText(req.body?.title, 180);
      const rawText = sanitizeText(req.body?.text ?? req.body?.content, 8000);
      const rawImageInput = req.body?.imageUrl ?? req.body?.imageData;
      const sanitizedImage = rawImageInput ? sanitizeImageSource(rawImageInput) : null;
      const storageOutcome =
        mode === 'text'
          ? { url: null as string | null }
          : await tryUploadDataUrlToSupabaseStorage(sanitizedImage, 'publications');
      const safeImage = storageOutcome.url;

      if (mode === 'text' && !rawText && !rawTitle) {
        res.status(400).json({ error: 'Escreva um texto para publicar.', stage: 'POST /api/admin/publications' });
        return;
      }
      if (mode === 'photo' && !safeImage) {
        res.status(400).json({ error: 'Seleccione uma fotografia válida da galeria do dispositivo.', stage: 'POST /api/admin/publications' });
        return;
      }
      if (mode === 'text_photo' && (!safeImage || (!rawText && !rawTitle))) {
        res.status(400).json({ error: 'Escreva um texto e seleccione uma fotografia para este modo.', stage: 'POST /api/admin/publications' });
        return;
      }

      const firstLine = rawText.split(/\r?\n/)[0]?.trim() ?? '';
      const computedTitle =
        rawTitle ||
        (firstLine ? firstLine.slice(0, 110) : '') ||
        (mode === 'photo' ? 'Fotografia ORERA' : 'Publicação ORERA');
      const computedExcerpt =
        mode === 'photo'
          ? ''
          : rawText
            ? rawText.slice(0, 220)
            : rawTitle;
      const computedContent = mode === 'photo' ? '' : rawText || rawTitle;

      const [created] = await db
        .insert(news)
        .values({
          title: computedTitle,
          slug: `${slugify(computedTitle)}-${Date.now().toString().slice(-4)}`,
          category: mode === 'photo' ? 'Fotografia' : category,
          excerpt: computedExcerpt,
          content: computedContent,
          coverImage: mode === 'text' ? null : safeImage,
          authorName: req.dbUser!.displayName,
          publishedAt: new Date().toISOString().slice(0, 10),
          status: 'Publicado',
          isDemo: false,
        })
        .returning();

      if (safeImage) {
        await db.insert(gallery).values({
          title: computedTitle,
          album: 'Publicações ORERA',
          category,
          mediaType: 'image',
          mediaUrl: safeImage,
          caption: rawText ? rawText.slice(0, 240) : '',
          hasConsent: true,
          isDemo: false,
        });
      }

      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        'PUBLICACAO_SUPERADMIN',
        'news',
        created.id,
        `Modo: ${mode} · ${computedTitle}`,
      );
      await recordRevision({
        entityType: 'news',
        entityId: created.id,
        action: 'PUBLICAR',
        summary: `Publicação (${mode}) criada pelo superadministrador: ${computedTitle}`,
        snapshot: { mode, title: computedTitle, hasPhoto: Boolean(safeImage) },
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
      });
      await dispatchNewContentNotification({
        contentType: 'news',
        id: created.id,
        title: created.title,
        summary: created.excerpt || 'Nova fotografia publicada no mural oficial ORERA.',
      });
      broadcastRealtime('feed', { action: 'create', entityType: 'news', id: created.id });

      res.status(201).json({
        publication: created,
        mode,
        ...(storageOutcome.warning ? { storageWarning: storageOutcome.warning } : {}),
        message: 'Publicação concluída.',
      });
    } catch (error) {
      console.error('Superadmin quick publish error:', error);
      res.status(500).json(
        buildSafeServerError(error, 'POST /api/admin/publications', 'Não foi possível publicar. Tentar novamente.'),
      );
    }
  },
);

app.delete(
  '/api/admin/publications/:entityType/:id',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    try {
      const entityType = sanitizeText(req.params.entityType, 30);
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Publicação inválida.' });
        return;
      }

      const allowed = ['news', 'project', 'event', 'activity', 'announcement', 'gallery'];
      if (!allowed.includes(entityType)) {
        res.status(400).json({ error: 'Tipo de publicação não suportado.' });
        return;
      }

      let mediaToDelete: string | null = null;
      if (entityType === 'news') {
        const [row] = await db.select().from(news).where(eq(news.id, id));
        mediaToDelete = row?.coverImage ?? null;
      } else if (entityType === 'project') {
        const [row] = await db.select().from(projects).where(eq(projects.id, id));
        mediaToDelete = row?.imageUrl ?? null;
      } else if (entityType === 'event') {
        const [row] = await db.select().from(events).where(eq(events.id, id));
        mediaToDelete = row?.imageUrl ?? null;
      } else if (entityType === 'gallery') {
        const [row] = await db.select().from(gallery).where(eq(gallery.id, id));
        mediaToDelete = row?.mediaUrl ?? null;
      }

      if (entityType === 'news' || entityType === 'project' || entityType === 'event') {
        await db
          .delete(publicationStars)
          .where(
            and(eq(publicationStars.entityType, entityType), eq(publicationStars.entityId, id)),
          );
        await db
          .delete(publicationComments)
          .where(
            and(
              eq(publicationComments.entityType, entityType),
              eq(publicationComments.entityId, id),
            ),
          );
        await db
          .delete(publicationViews)
          .where(
            and(eq(publicationViews.entityType, entityType), eq(publicationViews.entityId, id)),
          );
      }

      if (entityType === 'news') {
        await db.delete(news).where(eq(news.id, id));
      } else if (entityType === 'project') {
        await db.delete(projects).where(eq(projects.id, id));
      } else if (entityType === 'event') {
        await db.delete(events).where(eq(events.id, id));
      } else if (entityType === 'activity') {
        await db.delete(activities).where(eq(activities.id, id));
      } else if (entityType === 'announcement') {
        await db.delete(announcements).where(eq(announcements.id, id));
      } else if (entityType === 'gallery') {
        await db.delete(gallery).where(eq(gallery.id, id));
      }

      if (mediaToDelete) {
        await tryDeleteSupabaseStorageByUrl(mediaToDelete);
      }

      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        'ELIMINAR_PUBLICACAO_SUPERADMIN',
        entityType,
        id,
      );
      await recordRevision({
        entityType,
        entityId: id,
        action: 'ELIMINAR',
        summary: `Publicação (${entityType} #${id}) eliminada permanentemente pelo superadministrador`,
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
      });

      broadcastRealtime('feed', { action: 'delete', entityType, id });
      res.json({ ok: true, message: 'Publicação eliminada permanentemente.' });
    } catch (error) {
      console.error('Universal delete publication error:', error);
      res.status(500).json(
        buildSafeServerError(error, 'DELETE /api/admin/publications/:entityType/:id', 'Erro ao eliminar publicação.'),
      );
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
          supportConfigJson:
            body.supportConfigJson && typeof body.supportConfigJson === 'object'
              ? {
                  title: sanitizeText(body.supportConfigJson.title, 120) || 'Apoiar a ORERA',
                  subtitle: sanitizeText(body.supportConfigJson.subtitle, 400),
                  institutionalText: sanitizeText(body.supportConfigJson.institutionalText, 1200),
                  materialText: sanitizeText(body.supportConfigJson.materialText, 1200),
                  technicalText: sanitizeText(body.supportConfigJson.technicalText, 1200),
                  volunteerEnabled: Boolean(body.supportConfigJson.volunteerEnabled),
                  volunteerText: sanitizeText(body.supportConfigJson.volunteerText, 1200),
                  contactNote: sanitizeText(body.supportConfigJson.contactNote, 600),
                }
              : current.supportConfigJson,
          updatedAt: new Date(),
        })
        .where(eq(organizationSettings.id, current.id))
        .returning();

      await recordRevision({
        entityType: 'organization_settings',
        entityId: current.id,
        action: 'ATUALIZAR_CONFIGURACOES',
        summary: 'Configurações institucionais actualizadas',
        snapshot: { name: updated.name, email: updated.email },
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
      });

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

// ============================================================================
// SUPPORTING COMPANIES & RESPONSIBLE ENTITIES (ADMIN CRUD)
// ============================================================================

app.get(
  '/api/admin/supporting-companies',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (_req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(supportingCompanies)
        .orderBy(desc(supportingCompanies.createdAt));
      res.json({ companies: rows });
    } catch (error) {
      console.error('Supporting companies list error:', error);
      res.status(500).json({ error: 'Erro ao carregar empresas apoiantes.' });
    }
  },
);

app.post(
  '/api/admin/supporting-companies',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const name = sanitizeText(req.body?.name, 160);
      const description = sanitizeText(req.body?.description, 1500);
      const supportType = sanitizeText(req.body?.supportType, 80) || 'Apoio Institucional';
      const website = sanitizeText(req.body?.website, 240) || null;
      const logoUrl = req.body?.logoUrl ? sanitizeImageSource(req.body.logoUrl) : null;
      const isActive = req.body?.isActive !== false;

      if (!name || !description) {
        res.status(400).json({ error: 'Nome da empresa e descrição do apoio são obrigatórios.' });
        return;
      }

      const [created] = await db
        .insert(supportingCompanies)
        .values({
          name,
          description,
          supportType,
          website,
          logoUrl,
          isActive,
          createdBy: req.dbUser!.id,
        })
        .returning();

      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        'CRIAR_EMPRESA_APOIANTE',
        'supporting_companies',
        created.id,
        name,
      );
      broadcastRealtime('feed', { entityType: 'supporting_company', id: created.id });
      res.status(201).json({ company: created });
    } catch (error) {
      console.error('Create supporting company error:', error);
      res.status(500).json({ error: 'Erro ao registar empresa apoiante.' });
    }
  },
);

app.patch(
  '/api/admin/supporting-companies/:id',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const updates: Partial<typeof supportingCompanies.$inferInsert> = { updatedAt: new Date() };
      if (req.body?.name !== undefined) updates.name = sanitizeText(req.body.name, 160);
      if (req.body?.description !== undefined) updates.description = sanitizeText(req.body.description, 1500);
      if (req.body?.supportType !== undefined) updates.supportType = sanitizeText(req.body.supportType, 80);
      if (req.body?.website !== undefined) updates.website = sanitizeText(req.body.website, 240) || null;
      if (req.body?.logoUrl !== undefined) {
        updates.logoUrl = req.body.logoUrl ? sanitizeImageSource(req.body.logoUrl) : null;
      }
      if (req.body?.isActive !== undefined) updates.isActive = Boolean(req.body.isActive);

      const [updated] = await db
        .update(supportingCompanies)
        .set(updates)
        .where(eq(supportingCompanies.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Empresa apoiante não encontrada.' });
        return;
      }
      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        'ATUALIZAR_EMPRESA_APOIANTE',
        'supporting_companies',
        id,
      );
      res.json({ company: updated });
    } catch (error) {
      console.error('Update supporting company error:', error);
      res.status(500).json({ error: 'Erro ao actualizar empresa apoiante.' });
    }
  },
);

app.delete(
  '/api/admin/supporting-companies/:id',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      await db.delete(supportingCompanies).where(eq(supportingCompanies.id, id));
      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        'ELIMINAR_EMPRESA_APOIANTE',
        'supporting_companies',
        id,
      );
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete supporting company error:', error);
      res.status(500).json({ error: 'Erro ao remover empresa apoiante.' });
    }
  },
);

app.get(
  '/api/admin/responsible-entities',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (_req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(responsibleEntities)
        .orderBy(asc(responsibleEntities.displayOrder), asc(responsibleEntities.id));
      res.json({ entities: rows });
    } catch (error) {
      console.error('Responsible entities list error:', error);
      res.status(500).json({ error: 'Erro ao carregar entidades responsáveis.' });
    }
  },
);

app.post(
  '/api/admin/responsible-entities',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const fullName = sanitizeText(req.body?.fullName, 140);
      const roleTitle = sanitizeText(req.body?.roleTitle, 140);
      const biography = sanitizeText(req.body?.biography, 3000);
      const responsibilityArea = sanitizeText(req.body?.responsibilityArea, 140);
      const displayOrder = Number(req.body?.displayOrder) || 0;
      const photoUrl = req.body?.photoUrl ? sanitizeImageSource(req.body.photoUrl) : null;
      const isActive = req.body?.isActive !== false;

      if (!fullName || !roleTitle || !biography || !responsibilityArea) {
        res.status(400).json({ error: 'Nome completo, cargo, área de responsabilidade e biografia são obrigatórios.' });
        return;
      }

      const [created] = await db
        .insert(responsibleEntities)
        .values({
          fullName,
          roleTitle,
          biography,
          responsibilityArea,
          displayOrder,
          photoUrl,
          isActive,
        })
        .returning();

      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        'CRIAR_ENTIDADE_RESPONSAVEL',
        'responsible_entities',
        created.id,
        fullName,
      );
      broadcastRealtime('feed', { entityType: 'responsible_entity', id: created.id });
      res.status(201).json({ entity: created });
    } catch (error) {
      console.error('Create responsible entity error:', error);
      res.status(500).json({ error: 'Erro ao registar entidade responsável.' });
    }
  },
);

app.patch(
  '/api/admin/responsible-entities/:id',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const updates: Partial<typeof responsibleEntities.$inferInsert> = { updatedAt: new Date() };
      if (req.body?.fullName !== undefined) updates.fullName = sanitizeText(req.body.fullName, 140);
      if (req.body?.roleTitle !== undefined) updates.roleTitle = sanitizeText(req.body.roleTitle, 140);
      if (req.body?.biography !== undefined) updates.biography = sanitizeText(req.body.biography, 3000);
      if (req.body?.responsibilityArea !== undefined) {
        updates.responsibilityArea = sanitizeText(req.body.responsibilityArea, 140);
      }
      if (req.body?.displayOrder !== undefined) updates.displayOrder = Number(req.body.displayOrder) || 0;
      if (req.body?.photoUrl !== undefined) {
        updates.photoUrl = req.body.photoUrl ? sanitizeImageSource(req.body.photoUrl) : null;
      }
      if (req.body?.isActive !== undefined) updates.isActive = Boolean(req.body.isActive);

      const [updated] = await db
        .update(responsibleEntities)
        .set(updates)
        .where(eq(responsibleEntities.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Entidade responsável não encontrada.' });
        return;
      }
      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        'ATUALIZAR_ENTIDADE_RESPONSAVEL',
        'responsible_entities',
        id,
      );
      res.json({ entity: updated });
    } catch (error) {
      console.error('Update responsible entity error:', error);
      res.status(500).json({ error: 'Erro ao actualizar entidade responsável.' });
    }
  },
);

app.delete(
  '/api/admin/responsible-entities/:id',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      await db.delete(responsibleEntities).where(eq(responsibleEntities.id, id));
      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        'ELIMINAR_ENTIDADE_RESPONSAVEL',
        'responsible_entities',
        id,
      );
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete responsible entity error:', error);
      res.status(500).json({ error: 'Erro ao remover entidade responsável.' });
    }
  },
);

// ============================================================================
// MONITORING, EMAIL LOGS & ORERA AI (ADMIN EXCLUSIVE)
// ============================================================================

app.get(
  '/api/admin/monitoring',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (_req: AuthRequest, res) => {
    try {
      const [
        allUsers,
        allNews,
        allProjects,
        allEvents,
        allActivities,
        allAnnouncements,
        allGallery,
        allComments,
        allStars,
        allViews,
        revisions,
        logs,
      ] = await Promise.all([
        db
          .select({
            id: users.id,
            displayName: users.displayName,
            email: users.email,
            role: users.role,
            profileCompleted: users.profileCompleted,
            notificationPermissionStatus: users.notificationPermissionStatus,
            welcomeEmailSent: users.welcomeEmailSent,
            chatRestrictedUntil: users.chatRestrictedUntil,
            createdAt: users.createdAt,
          })
          .from(users)
          .orderBy(desc(users.createdAt)),
        db.select().from(news).orderBy(desc(news.createdAt)),
        db.select().from(projects).orderBy(desc(projects.createdAt)),
        db.select().from(events).orderBy(desc(events.createdAt)),
        db.select().from(activities).orderBy(desc(activities.createdAt)),
        db.select().from(announcements).orderBy(desc(announcements.createdAt)),
        db.select().from(gallery).orderBy(desc(gallery.createdAt)),
        db.select().from(publicationComments).orderBy(desc(publicationComments.createdAt)).limit(150),
        db.select().from(publicationStars).orderBy(desc(publicationStars.updatedAt)).limit(250),
        db.select().from(publicationViews),
        db.select().from(contentRevisions).orderBy(desc(contentRevisions.createdAt)).limit(150),
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(150),
      ]);

      const userById = new Map(allUsers.map((u) => [u.id, u]));
      const enrichedStars = allStars.map((s) => ({
        ...s,
        userName: userById.get(s.userId)?.displayName || `Utilizador #${s.userId}`,
        userEmail: userById.get(s.userId)?.email || '',
      }));

      res.json({
        users: allUsers,
        publications: {
          news: allNews,
          projects: allProjects,
          events: allEvents,
          activities: allActivities,
          announcements: allAnnouncements,
          gallery: allGallery,
          views: allViews,
        },
        comments: allComments,
        stars: enrichedStars,
        revisions,
        auditLogs: logs,
      });
    } catch (error) {
      console.error('Admin monitoring error:', error);
      res.status(500).json({ error: 'Erro ao carregar Centro de Monitorização.' });
    }
  },
);

app.get(
  '/api/admin/emails',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (_req: AuthRequest, res) => {
    try {
      const logs = await db
        .select()
        .from(emailLogs)
        .orderBy(desc(emailLogs.createdAt))
        .limit(150);
      res.json({ logs });
    } catch (error) {
      console.error('Admin email logs error:', error);
      res.status(500).json({ error: 'Erro ao carregar histórico de e-mails automáticos.' });
    }
  },
);

app.post(
  '/api/admin/emails/:id/resend',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const logId = Number(req.params.id);
      const [logRow] = await db.select().from(emailLogs).where(eq(emailLogs.id, logId)).limit(1);
      if (!logRow) {
        res.status(404).json({ error: 'Registo de e-mail não encontrado.' });
        return;
      }

      let userRecord = null;
      if (logRow.userId) {
        const [u] = await db.select().from(users).where(eq(users.id, logRow.userId)).limit(1);
        userRecord = u ?? null;
      }
      if (!userRecord) {
        const [u] = await db
          .select()
          .from(users)
          .where(eq(users.email, logRow.recipientEmail))
          .limit(1);
        userRecord = u ?? null;
      }

      const targetUser = userRecord ?? {
        id: 0,
        email: logRow.recipientEmail,
        displayName: logRow.recipientEmail.split('@')[0],
        welcomeEmailSent: false,
      };

      const result = await sendWelcomeEmailForUser(targetUser, true);
      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        'REENVIAR_EMAIL_BOAS_VINDAS',
        'email_logs',
        logId,
        `${logRow.recipientEmail} -> ${result.sent ? 'enviado' : 'falhou'}`,
      );
      res.json(result);
    } catch (error) {
      console.error('Resend welcome email error:', error);
      res.status(500).json({ error: 'Erro ao reenviar e-mail.' });
    }
  },
);

async function buildAdminAiSnapshot() {
  const [
    [{ value: totalUsers }],
    [{ value: totalMembers }],
    [{ value: pendingCandidatesCount }],
    [{ value: openSosCount }],
    [{ value: totalNews }],
    [{ value: totalProjects }],
    [{ value: totalEvents }],
    [{ value: totalComments }],
    [{ value: totalStars }],
    recentAuditLogs,
    recentEmailFailures,
    openModerationCases,
  ] = await Promise.all([
    db.select({ value: count() }).from(users),
    db.select({ value: count() }).from(memberships).where(eq(memberships.status, 'aprovado')),
    db.select({ value: count() }).from(memberships).where(eq(memberships.status, 'pendente')),
    db
      .select({ value: count() })
      .from(supportRequests)
      .where(
        or(
          eq(supportRequests.status, 'Novo'),
          eq(supportRequests.status, 'Em Contacto'),
          eq(supportRequests.status, 'Em Acompanhamento'),
        ),
      ),
    db.select({ value: count() }).from(news),
    db.select({ value: count() }).from(projects),
    db.select({ value: count() }).from(events),
    db.select({ value: count() }).from(publicationComments),
    db.select({ value: count() }).from(publicationStars),
    db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(15),
    db
      .select()
      .from(emailLogs)
      .where(eq(emailLogs.status, 'failed'))
      .orderBy(desc(emailLogs.createdAt))
      .limit(10),
    db.select().from(moderationCases).orderBy(desc(moderationCases.createdAt)).limit(15),
  ]);

  return {
    kpis: {
      totalUsers: Number(totalUsers),
      totalMembers: Number(totalMembers),
      pendingCandidatesCount: Number(pendingCandidatesCount),
      openSosCount: Number(openSosCount),
      totalNews: Number(totalNews),
      totalProjects: Number(totalProjects),
      totalEvents: Number(totalEvents),
      totalComments: Number(totalComments),
      totalStars: Number(totalStars),
    },
    pendingCandidatesCount: Number(pendingCandidatesCount),
    openSosCount: Number(openSosCount),
    recentAuditLogs: recentAuditLogs.map((l) => ({
      actorEmail: l.actorEmail,
      actorRole: l.actorRole,
      action: l.action,
      entityType: l.entityType,
      details: l.details,
      createdAt: new Date(l.createdAt).toISOString(),
    })),
    recentEmailFailures: recentEmailFailures.map((e) => ({
      recipientEmail: e.recipientEmail,
      status: e.status,
      errorMessage: e.errorMessage,
      createdAt: new Date(e.createdAt).toISOString(),
    })),
    openModerationCases: openModerationCases.map((m) => ({
      id: m.id,
      aiStatus: m.aiStatus,
      aiRiskScore: m.aiRiskScore,
      aiAnalysis: m.aiAnalysis,
      appealText: m.appealText,
      appealStatus: m.appealStatus,
    })),
  };
}

app.get(
  '/api/admin/ai/insights',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (_req: AuthRequest, res) => {
    try {
      const [snapshot, aiLogs] = await Promise.all([
        buildAdminAiSnapshot(),
        db.select().from(aiAuditLogs).orderBy(desc(aiAuditLogs.createdAt)).limit(40),
      ]);
      res.json({ snapshot, aiLogs });
    } catch (error) {
      console.error('Admin AI insights error:', error);
      res.status(500).json({ error: 'Erro ao carregar painel ORERA AI.' });
    }
  },
);

app.post(
  '/api/admin/ai/chat',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const prompt = sanitizeText(req.body?.prompt, 2000);
      const modeRaw = sanitizeText(req.body?.mode, 30);
      const mode = ['assistant', 'insights', 'alerts', 'report'].includes(modeRaw)
        ? (modeRaw as 'assistant' | 'insights' | 'alerts' | 'report')
        : 'assistant';

      if (!prompt) {
        res.status(400).json({ error: 'Escreva uma instrução ou pergunta para a ORERA AI.' });
        return;
      }

      const contextSnapshot = await buildAdminAiSnapshot();
      const result = await askOreraAdminAssistant({ prompt, mode, contextSnapshot });

      await db.insert(aiAuditLogs).values({
        actorEmail: req.dbUser!.email,
        mode,
        prompt,
        responseSummary: result.answer.slice(0, 2000),
        justification: result.justification,
      });

      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        'CONSULTA_ORERA_AI',
        'ai_audit_logs',
        undefined,
        `Modo: ${mode}`,
      );

      res.json({ ...result, snapshot: contextSnapshot });
    } catch (error) {
      console.error('Admin AI chat error:', error);
      const msg = error instanceof Error ? error.message : 'Erro ao consultar ORERA AI.';
      res.status(500).json({ error: msg });
    }
  },
);

// ============================================================================
// COMUNIDADE ORERA — PRIVATE GROUP CHAT & INTELLIGENT MODERATION
// ============================================================================

app.get(
  '/api/community/groups',
  requireAuth,
  requireRole(MEMBER_CAPABLE_ROLES),
  async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      const user = req.dbUser!;
      const allGroups = await db.select().from(chatGroups).orderBy(asc(chatGroups.id));
      const allGroupMembers = await db.select().from(chatGroupMembers);
      const allMessages = await db.select().from(chatMessages).orderBy(desc(chatMessages.createdAt));

      const isAdmin = ADMIN_ROLES.includes(user.role);
      const myMemberGroupIds = new Set(
        allGroupMembers.filter((m) => m.userId === user.id).map((m) => m.groupId),
      );

      // Ensure approved members automatically participate in the primary Rede Geral group
      const primaryGroup = allGroups[0];
      if (primaryGroup && !myMemberGroupIds.has(primaryGroup.id)) {
        await db.insert(chatGroupMembers).values({
          groupId: primaryGroup.id,
          userId: user.id,
          groupRole: isAdmin ? 'admin' : 'membro',
        });
        myMemberGroupIds.add(primaryGroup.id);
      }

      const visibleGroups = isAdmin
        ? allGroups
        : allGroups.filter((g) => !g.isPrivate || myMemberGroupIds.has(g.id));

      const myModerationCases = await db
        .select()
        .from(moderationCases)
        .where(eq(moderationCases.targetUserId, user.id))
        .orderBy(desc(moderationCases.createdAt))
        .limit(10);

      res.json({
        groups: visibleGroups.map((g) => {
          const membersCount = allGroupMembers.filter((m) => m.groupId === g.id).length;
          const groupMsgs = allMessages.filter((m) => m.groupId === g.id && !m.isHidden);
          const last = groupMsgs[0] ?? null;
          return {
            ...g,
            memberCount: membersCount,
            lastMessage: last ? last.content.slice(0, 90) : null,
            lastMessageAt: last ? new Date(last.createdAt).toISOString() : null,
          };
        }),
        moderationCases: myModerationCases,
      });
    } catch (error) {
      console.error('Community groups fetch error:', error);
      res.status(500).json({ error: 'Erro ao carregar grupos da comunidade.' });
    }
  },
);

app.post(
  '/api/community/groups',
  requireAuth,
  requireRole(MEMBER_CAPABLE_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const name = sanitizeText(req.body?.name, 100);
      const description = sanitizeText(req.body?.description, 300);
      if (!name || name.length < 3) {
        res.status(400).json({ error: 'Indique um nome válido para o grupo.' });
        return;
      }

      const [created] = await db
        .insert(chatGroups)
        .values({
          name,
          description,
          isPrivate: true,
          createdBy: req.dbUser!.id,
        })
        .returning();

      await db.insert(chatGroupMembers).values({
        groupId: created.id,
        userId: req.dbUser!.id,
        groupRole: 'admin',
      });

      res.status(201).json({ group: created });
    } catch (error) {
      console.error('Create chat group error:', error);
      res.status(500).json({ error: 'Erro ao criar grupo.' });
    }
  },
);

app.get(
  '/api/community/groups/:id/members',
  requireAuth,
  requireRole(MEMBER_CAPABLE_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const groupId = Number(req.params.id);
      const rows = await db
        .select({
          id: chatGroupMembers.id,
          groupId: chatGroupMembers.groupId,
          userId: chatGroupMembers.userId,
          groupRole: chatGroupMembers.groupRole,
          joinedAt: chatGroupMembers.joinedAt,
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
          role: users.role,
        })
        .from(chatGroupMembers)
        .innerJoin(users, eq(chatGroupMembers.userId, users.id))
        .where(eq(chatGroupMembers.groupId, groupId));

      const approvedUsers = await db
        .select({
          id: users.id,
          displayName: users.displayName,
          role: users.role,
          avatarUrl: users.avatarUrl,
        })
        .from(users);

      res.json({
        members: rows,
        availableMembers: approvedUsers.filter((u) => MEMBER_CAPABLE_ROLES.includes(u.role)),
      });
    } catch (error) {
      console.error('Group members error:', error);
      res.status(500).json({ error: 'Erro ao carregar participantes do grupo.' });
    }
  },
);

app.post(
  '/api/community/groups/:id/members',
  requireAuth,
  requireRole(MEMBER_CAPABLE_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const groupId = Number(req.params.id);
      const targetUserId = Number(req.body?.userId);
      const groupRole = req.body?.groupRole === 'admin' ? 'admin' : 'membro';

      const [requesterMembership] = await db
        .select()
        .from(chatGroupMembers)
        .where(and(eq(chatGroupMembers.groupId, groupId), eq(chatGroupMembers.userId, req.dbUser!.id)))
        .limit(1);

      const isSystemAdmin = ADMIN_ROLES.includes(req.dbUser!.role);
      if (!isSystemAdmin && requesterMembership?.groupRole !== 'admin') {
        res.status(403).json({ error: 'Apenas administradores do grupo podem gerir participantes.' });
        return;
      }

      const [targetUser] = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1);
      if (!targetUser || !MEMBER_CAPABLE_ROLES.includes(targetUser.role)) {
        res.status(400).json({ error: 'Apenas membros aprovados podem participar nos grupos privados.' });
        return;
      }

      const existing = await db
        .select()
        .from(chatGroupMembers)
        .where(and(eq(chatGroupMembers.groupId, groupId), eq(chatGroupMembers.userId, targetUserId)))
        .limit(1);

      if (existing.length > 0) {
        const [updated] = await db
          .update(chatGroupMembers)
          .set({ groupRole })
          .where(eq(chatGroupMembers.id, existing[0].id))
          .returning();
        res.json({ member: updated });
        return;
      }

      const [created] = await db
        .insert(chatGroupMembers)
        .values({ groupId, userId: targetUserId, groupRole })
        .returning();
      res.status(201).json({ member: created });
    } catch (error) {
      console.error('Add group member error:', error);
      res.status(500).json({ error: 'Erro ao adicionar participante ao grupo.' });
    }
  },
);

app.get(
  '/api/community/groups/:id/messages',
  requireAuth,
  requireRole(MEMBER_CAPABLE_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const groupId = Number(req.params.id);
      const isAdmin = ADMIN_ROLES.includes(req.dbUser!.role);
      const [membership] = await db
        .select()
        .from(chatGroupMembers)
        .where(and(eq(chatGroupMembers.groupId, groupId), eq(chatGroupMembers.userId, req.dbUser!.id)))
        .limit(1);

      if (!membership && !isAdmin) {
        res.status(403).json({ error: 'Não tem acesso a este grupo privado.' });
        return;
      }

      const rows = await db
        .select({
          id: chatMessages.id,
          groupId: chatMessages.groupId,
          senderId: chatMessages.senderId,
          replyToId: chatMessages.replyToId,
          content: chatMessages.content,
          attachmentUrl: chatMessages.attachmentUrl,
          attachmentType: chatMessages.attachmentType,
          attachmentName: chatMessages.attachmentName,
          moderationStatus: chatMessages.moderationStatus,
          moderationReason: chatMessages.moderationReason,
          isHidden: chatMessages.isHidden,
          createdAt: chatMessages.createdAt,
          senderName: users.displayName,
          senderAvatar: users.avatarUrl,
          senderRole: users.role,
        })
        .from(chatMessages)
        .innerJoin(users, eq(chatMessages.senderId, users.id))
        .where(eq(chatMessages.groupId, groupId))
        .orderBy(asc(chatMessages.createdAt));

      const visibleRows = isAdmin ? rows : rows.filter((r) => !r.isHidden);
      const byId = new Map(visibleRows.map((r) => [r.id, r]));

      res.json({
        messages: visibleRows.map((r) => {
          const parent = r.replyToId ? byId.get(r.replyToId) : null;
          return {
            ...r,
            replyToPreview: parent
              ? { senderName: parent.senderName, content: parent.content.slice(0, 90) }
              : null,
          };
        }),
      });
    } catch (error) {
      console.error('Load group messages error:', error);
      res.status(500).json({ error: 'Erro ao carregar mensagens do grupo.' });
    }
  },
);

app.post(
  '/api/community/groups/:id/messages',
  requireAuth,
  requireRole(MEMBER_CAPABLE_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      if (user.chatRestrictedUntil && new Date(user.chatRestrictedUntil).getTime() > Date.now()) {
        res.status(403).json({
          error: `A participação no chat encontra-se temporariamente restrita até ${new Date(user.chatRestrictedUntil).toLocaleDateString('pt-PT')}. Motivo: ${user.chatSuspendedReason || 'Decisão de moderação'}.`,
        });
        return;
      }

      const groupId = Number(req.params.id);
      const isAdmin = ADMIN_ROLES.includes(user.role);
      const [membership] = await db
        .select()
        .from(chatGroupMembers)
        .where(and(eq(chatGroupMembers.groupId, groupId), eq(chatGroupMembers.userId, user.id)))
        .limit(1);

      if (!membership && !isAdmin) {
        res.status(403).json({ error: 'Adira ao grupo antes de enviar mensagens.' });
        return;
      }

      const content = sanitizeText(req.body?.content, 3000);
      const replyToId = req.body?.replyToId ? Number(req.body.replyToId) : null;
      const parsedAttachment = req.body?.attachmentUrl
        ? sanitizeAttachmentSource(req.body.attachmentUrl)
        : null;
      const attachmentName = sanitizeText(req.body?.attachmentName, 140) || null;

      if (!content && !parsedAttachment) {
        res.status(400).json({ error: 'Escreva uma mensagem ou anexe uma imagem/documento válido.' });
        return;
      }

      const recentMsgs = await db
        .select({ content: chatMessages.content })
        .from(chatMessages)
        .where(eq(chatMessages.groupId, groupId))
        .orderBy(desc(chatMessages.createdAt))
        .limit(6);

      let moderationStatus = 'Normal';
      let moderationReason: string | null = null;

      const textToCheck = content || attachmentName || '';
      const checkResult = shouldRunContextualModeration(textToCheck)
        ? await analyzeChatModerationContext({
            content: textToCheck,
            recentMessages: recentMsgs.map((m) => m.content).reverse(),
          })
        : null;

      if (checkResult && checkResult.status !== 'Normal' && !checkResult.isSosOrHelp) {
        moderationStatus = checkResult.status;
        moderationReason = checkResult.reason;
      }

      const [created] = await db
        .insert(chatMessages)
        .values({
          groupId,
          senderId: user.id,
          replyToId,
          content: content || (attachmentName ? `[Anexo: ${attachmentName}]` : '[Anexo]'),
          attachmentUrl: parsedAttachment?.url ?? null,
          attachmentType: parsedAttachment?.type ?? null,
          attachmentName,
          moderationStatus,
          moderationReason,
          isHidden: false,
        })
        .returning();

      if (moderationStatus !== 'Normal' && checkResult) {
        await db.insert(moderationCases).values({
          targetUserId: user.id,
          messageId: created.id,
          aiStatus: moderationStatus,
          aiRiskScore: checkResult.riskScore,
          aiAnalysis: `${checkResult.reason} — Recomendação: ${checkResult.recommendedAction}`,
        });
      }

      // Notify group participants inside the app about the new community message
      void (async () => {
        try {
          const [grp] = await db
            .select({ name: chatGroups.name })
            .from(chatGroups)
            .where(eq(chatGroups.id, groupId))
            .limit(1);
          const groupMembers = await db
            .select({ userId: chatGroupMembers.userId })
            .from(chatGroupMembers)
            .where(eq(chatGroupMembers.groupId, groupId));
          const recipients = groupMembers.map((m) => m.userId).filter((uid) => uid !== user.id);
          if (recipients.length > 0) {
            await db.insert(notifications).values(
              recipients.map((uid) => ({
                userId: uid,
                title: `Comunidade ORERA · ${grp?.name || 'Grupo'}`,
                message: `${user.displayName} enviou uma nova mensagem. Entre na aplicação para consultar.`,
                type: 'comunidade',
                targetType: 'chat_group',
                targetId: groupId,
              })),
            );
            broadcastRealtime('notification', {
              targetType: 'chat_group',
              targetId: groupId,
              title: `Comunidade ORERA · ${grp?.name || 'Grupo'}`,
            });
          }
        } catch (chatNotifErr) {
          console.error('Community chat notification error:', chatNotifErr);
        }
      })();

      res.status(201).json({
        message: {
          ...created,
          senderName: user.displayName,
          senderAvatar: user.avatarUrl,
          senderRole: user.role,
        },
      });
    } catch (error) {
      console.error('Send group message error:', error);
      res.status(500).json({ error: 'Erro ao enviar mensagem.' });
    }
  },
);

app.post(
  '/api/community/messages/:id/report',
  requireAuth,
  requireRole(MEMBER_CAPABLE_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const messageId = Number(req.params.id);
      const reason = sanitizeText(req.body?.reason, 600);
      if (!reason) {
        res.status(400).json({ error: 'Indique o motivo da denúncia.' });
        return;
      }

      const [msg] = await db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.id, messageId))
        .limit(1);
      if (!msg) {
        res.status(404).json({ error: 'Mensagem não encontrada.' });
        return;
      }

      await db.insert(chatReports).values({
        messageId,
        groupId: msg.groupId,
        reporterId: req.dbUser!.id,
        reason,
        status: 'Denunciado',
      });

      const recentMsgs = await db
        .select({ content: chatMessages.content })
        .from(chatMessages)
        .where(eq(chatMessages.groupId, msg.groupId))
        .orderBy(desc(chatMessages.createdAt))
        .limit(6);

      const aiReview = await analyzeChatModerationContext({
        content: msg.content,
        recentMessages: recentMsgs.map((m) => m.content).reverse(),
        reporterReason: reason,
      });

      const nextStatus = aiReview.isSosOrHelp ? 'Em revisão' : aiReview.status === 'Normal' ? 'Denunciado' : aiReview.status;

      await db
        .update(chatMessages)
        .set({ moderationStatus: nextStatus, moderationReason: aiReview.reason })
        .where(eq(chatMessages.id, messageId));

      await db.insert(moderationCases).values({
        targetUserId: msg.senderId,
        messageId,
        aiStatus: nextStatus,
        aiRiskScore: aiReview.riskScore,
        aiAnalysis: `${aiReview.reason} — Recomendação: ${aiReview.recommendedAction}`,
      });

      res.status(201).json({
        ok: true,
        message: 'Denúncia registada e encaminhada para análise contextual e revisão humana.',
      });
    } catch (error) {
      console.error('Report message error:', error);
      res.status(500).json({ error: 'Erro ao registar denúncia.' });
    }
  },
);

app.post(
  '/api/community/moderation/:caseId/appeal',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const caseId = Number(req.params.caseId);
      const appealText = sanitizeText(req.body?.appealText, 1500);
      if (!appealText || appealText.length < 5) {
        res.status(400).json({ error: 'Descreva a sua explicação para o recurso.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(moderationCases)
        .where(eq(moderationCases.id, caseId))
        .limit(1);

      if (!existing || existing.targetUserId !== req.dbUser!.id) {
        res.status(404).json({ error: 'Caso de moderação não encontrado.' });
        return;
      }

      const [updated] = await db
        .update(moderationCases)
        .set({
          appealText,
          appealStatus: 'pendente',
          aiStatus: 'Em revisão',
          updatedAt: new Date(),
        })
        .where(eq(moderationCases.id, caseId))
        .returning();

      res.json({ moderationCase: updated, message: 'Recurso submetido para análise humana.' });
    } catch (error) {
      console.error('Appeal moderation error:', error);
      res.status(500).json({ error: 'Erro ao submeter recurso.' });
    }
  },
);

app.get(
  '/api/admin/moderation',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (_req: AuthRequest, res) => {
    try {
      const [cases, reports, msgs, allUsers, groups] = await Promise.all([
        db.select().from(moderationCases).orderBy(desc(moderationCases.createdAt)),
        db.select().from(chatReports).orderBy(desc(chatReports.createdAt)),
        db.select().from(chatMessages).orderBy(desc(chatMessages.createdAt)).limit(200),
        db.select().from(users),
        db.select().from(chatGroups),
      ]);

      const userById = new Map(allUsers.map((u) => [u.id, u]));
      const msgById = new Map(msgs.map((m) => [m.id, m]));

      res.json({
        cases: cases.map((c) => ({
          ...c,
          targetUserName: userById.get(c.targetUserId)?.displayName || `Utilizador #${c.targetUserId}`,
          targetUserEmail: userById.get(c.targetUserId)?.email || '',
          messageContent: c.messageId ? msgById.get(c.messageId)?.content || null : null,
        })),
        reports: reports.map((r) => ({
          ...r,
          messageContent: msgById.get(r.messageId)?.content || '',
          reporterName: userById.get(r.reporterId)?.displayName || `Utilizador #${r.reporterId}`,
        })),
        groups,
        recentMessages: msgs.map((m) => ({
          ...m,
          senderName: userById.get(m.senderId)?.displayName || `Utilizador #${m.senderId}`,
        })),
      });
    } catch (error) {
      console.error('Admin moderation fetch error:', error);
      res.status(500).json({ error: 'Erro ao carregar moderação comunitária.' });
    }
  },
);

app.patch(
  '/api/admin/moderation/:caseId/decide',
  requireAuth,
  requireRole(ADMIN_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const caseId = Number(req.params.caseId);
      const actionTaken = sanitizeText(req.body?.actionTaken, 60);
      const humanDecision = sanitizeText(req.body?.humanDecision, 1000);
      const restrictDays = Number(req.body?.restrictDays) || 3;

      const allowedActions = [
        'arquivar_normal',
        'aviso_educativo',
        'ocultar_mensagem',
        'restringir_chat',
        'suspender_membro',
      ];
      if (!allowedActions.includes(actionTaken)) {
        res.status(400).json({ error: 'Acção de moderação inválida.' });
        return;
      }

      const [modCase] = await db
        .select()
        .from(moderationCases)
        .where(eq(moderationCases.id, caseId))
        .limit(1);

      if (!modCase) {
        res.status(404).json({ error: 'Caso de moderação não encontrado.' });
        return;
      }

      const nextStatus = actionTaken === 'arquivar_normal' ? 'Resolvido' : 'Violação confirmada';

      if (actionTaken === 'ocultar_mensagem' && modCase.messageId) {
        await db
          .update(chatMessages)
          .set({ isHidden: true, moderationStatus: 'Violação confirmada' })
          .where(eq(chatMessages.id, modCase.messageId));
      } else if (modCase.messageId && actionTaken === 'arquivar_normal') {
        await db
          .update(chatMessages)
          .set({ moderationStatus: 'Resolvido' })
          .where(eq(chatMessages.id, modCase.messageId));
      }

      if (actionTaken === 'restringir_chat') {
        const until = new Date(Date.now() + Math.max(1, restrictDays) * 24 * 60 * 60 * 1000);
        await db
          .update(users)
          .set({
            chatRestrictedUntil: until,
            chatSuspendedReason: humanDecision || 'Restrição temporária de participação no chat.',
            updatedAt: new Date(),
          })
          .where(eq(users.id, modCase.targetUserId));
      }

      if (actionTaken === 'suspender_membro') {
        await db
          .update(memberships)
          .set({ status: 'suspenso', updatedAt: new Date() })
          .where(eq(memberships.userId, modCase.targetUserId));
        await db
          .update(users)
          .set({
            chatSuspendedReason: humanDecision || 'Conta de membro suspensa na ORERA.',
            updatedAt: new Date(),
          })
          .where(eq(users.id, modCase.targetUserId));
      }

      await db.insert(notifications).values({
        userId: modCase.targetUserId,
        title:
          actionTaken === 'arquivar_normal'
            ? 'Revisão de Moderação Concluída'
            : 'Orientação da Moderação ORERA',
        message:
          humanDecision ||
          (actionTaken === 'arquivar_normal'
            ? 'A equipa de moderação concluiu a análise e manteve o registo sem penalização.'
            : 'Por favor, observe as regras de respeito mútuo e convivência na Comunidade ORERA. Pode apresentar recurso na área de conversas.'),
        type: actionTaken === 'arquivar_normal' ? 'info' : 'alerta',
      });

      const [updated] = await db
        .update(moderationCases)
        .set({
          aiStatus: nextStatus,
          humanDecision: humanDecision || actionTaken,
          actionTaken,
          appealStatus: modCase.appealText ? 'analisado' : modCase.appealStatus,
          reviewedBy: req.dbUser!.id,
          updatedAt: new Date(),
        })
        .where(eq(moderationCases.id, caseId))
        .returning();

      await logAudit(
        req.dbUser!.email,
        req.dbUser!.role,
        `MODERACAO_${actionTaken.toUpperCase()}`,
        'moderation_cases',
        caseId,
        humanDecision,
      );

      res.json({ moderationCase: updated });
    } catch (error) {
      console.error('Decide moderation error:', error);
      res.status(500).json({ error: 'Erro ao registar decisão de moderação.' });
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
      } else if (type === 'companies') {
        const list = await db.select().from(supportingCompanies);
        headers = ['Empresa', 'Tipo de Apoio', 'Website', 'Estado'];
        rows = list.map((c) => [c.name, c.supportType, c.website ?? '', c.isActive ? 'Activo' : 'Inactivo']);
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

async function injectDynamicOpenGraph(html: string, req: express.Request): Promise<string> {
  try {
    const pubRaw = typeof req.query.pub === 'string' ? req.query.pub.trim() : '';
    const match = pubRaw.match(/^(news|project|event)-(\d+)$/);
    if (!match) return html;

    await ensureSeeded();
    const kind = match[1] as PublicationEntityType;
    const id = Number(match[2]);
    let ogTitle = 'ORERA — Associação Rede de Raparigas em Acção';
    let ogDescription =
      'Plataforma digital da ORERA: protecção, apoio rápido contra violência, projectos e liderança feminina.';
    let ogImage = 'assets/aistudio/orera-logo-full.png';

    if (kind === 'news') {
      const [item] = await db.select().from(news).where(eq(news.id, id)).limit(1);
      if (!item || item.status !== 'Publicado') return html;
      ogTitle = `${item.title} | ORERA`;
      ogDescription = item.excerpt;
      if (item.coverImage && !item.coverImage.startsWith('data:')) ogImage = item.coverImage;
    } else if (kind === 'project') {
      const [item] = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
      if (!item) return html;
      ogTitle = `${item.title} | Projectos ORERA`;
      ogDescription = item.description.slice(0, 220);
      if (item.imageUrl && !item.imageUrl.startsWith('data:')) ogImage = item.imageUrl;
    } else if (kind === 'event') {
      const [item] = await db.select().from(events).where(eq(events.id, id)).limit(1);
      if (!item || item.status !== 'Publicado') return html;
      ogTitle = `${item.title} | Eventos ORERA`;
      ogDescription = `${item.eventDate} · ${item.location} — ${item.description.slice(0, 180)}`;
      if (item.imageUrl && !item.imageUrl.startsWith('data:')) ogImage = item.imageUrl;
    }

    const baseSite = `${req.protocol}://${req.get('host')}`;
    const resolvedImg = /^https?:\/\//i.test(ogImage)
      ? ogImage
      : `${baseSite}/${ogImage.replace(/^\/+/, '')}`;
    const resolvedUrl = `${baseSite}/?pub=${pubRaw}`;

    return html
      .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(ogTitle)}</title>`)
      .replace(
        /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:title" content="${escapeHtml(ogTitle)}" />`,
      )
      .replace(
        /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:description" content="${escapeHtml(ogDescription)}" />`,
      )
      .replace(
        /<\/head>/i,
        `  <meta property="og:image" content="${escapeHtml(resolvedImg)}" />\n  <meta property="og:url" content="${escapeHtml(resolvedUrl)}" />\n  <meta property="og:type" content="article" />\n  </head>`,
      );
  } catch {
    return html;
  }
}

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
      appType: 'custom',
    });
    app.use(vite.middlewares);
    app.use('*', async (req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) {
        next();
        return;
      }
      try {
        const rawHtml = await fs.readFile(path.resolve(process.cwd(), 'index.html'), 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const withOg = await injectDynamicOpenGraph(transformed, req);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(withOg);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use('/Oreraa', express.static(distPath));
    app.use('/Orera', express.static(distPath));
    app.use(express.static(distPath));
    app.get('*', async (req, res) => {
      const rawHtml = await fs.readFile(path.join(distPath, 'index.html'), 'utf-8');
      const withOg = await injectDynamicOpenGraph(rawHtml, req);
      res.status(200).set({ 'Content-Type': 'text/html' }).send(withOg);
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
