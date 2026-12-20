import { ensureSupabaseClient, getSupabaseClient } from './supabase';

export const ORERA_MEDIA_BUCKET = 'Midia';
export type MediaFolder = 'publications' | 'banners' | 'news' | 'projects' | 'events' | 'gallery' | 'avatars';

export interface DiagnosticInfo {
  stage: string;
  endpoint?: string;
  httpStatus?: number;
  code?: string;
  message: string;
  details?: string;
  hint?: string;
  bucket?: string;
  path?: string;
  table?: string;
  timestamp: string;
}

export interface MediaUploadResult {
  ok: boolean;
  publicUrl?: string;
  storagePath?: string;
  mimeType?: string;
  size?: number;
  error?: string;
  diagnostics?: DiagnosticInfo;
}

export interface SupabasePublicationRow {
  id: number;
  author_id?: string | null;
  author_name?: string;
  author_avatar?: string;
  author_role?: string;
  mode?: 'text' | 'photo' | 'text_photo';
  title: string;
  category?: string;
  content: string;
  image_url: string;
  storage_path?: string;
  media_mime_type?: string;
  status?: string;
  created_at: string;
  updated_at?: string;
}

export interface SupabaseBannerRow {
  id: number;
  title: string;
  caption?: string;
  mode?: 'text' | 'photo' | 'text_photo';
  image_url: string;
  storage_path?: string;
  media_mime_type?: string;
  active?: boolean;
  is_active?: boolean;
  link_url?: string | null;
  display_order: number;
  author_id: string | null;
  author_name: string;
  created_at: string;
  updated_at?: string;
}

export interface OperationResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
  diagnostics?: DiagnosticInfo;
}

function nowIso(): string {
  return new Date().toISOString();
}

function sanitizeDiagnosticString(value: unknown, maxLen = 400): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g, '[JWT_REDACTED]')
    .trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

export function formatSupabaseError(
  error: unknown,
  context: {
    stage: string;
    bucket?: string;
    path?: string;
    table?: string;
    endpoint?: string;
    fallbackMessage: string;
  },
): DiagnosticInfo {
  const errObj =
    typeof error === 'object' && error !== null
      ? (error as {
          message?: unknown;
          code?: unknown;
          status?: unknown;
          statusCode?: unknown;
          details?: unknown;
          hint?: unknown;
          name?: unknown;
        })
      : {};

  const rawStatus = errObj.status ?? errObj.statusCode;
  const httpStatus =
    typeof rawStatus === 'number'
      ? rawStatus
      : typeof rawStatus === 'string' && /^\d+$/.test(rawStatus)
        ? Number(rawStatus)
        : undefined;

  const code = sanitizeDiagnosticString(errObj.code ?? errObj.name, 80);
  const rawMessage =
    sanitizeDiagnosticString(errObj.message, 320) ??
    (error instanceof Error ? sanitizeDiagnosticString(error.message, 320) : undefined);
  const details = sanitizeDiagnosticString(errObj.details, 320);
  const hint = sanitizeDiagnosticString(errObj.hint, 320);

  let message = rawMessage || context.fallbackMessage;
  if (code === '42501') {
    message = `Permissão negada no Supabase (${context.table || context.bucket || 'recurso'}).`;
  } else if (code === 'PGRST205') {
    message = `Tabela inexistente no Supabase (${context.table || 'desconhecida'}).`;
  } else if (rawMessage && /row-level security/i.test(rawMessage)) {
    message = `Bloqueado pela política RLS do Supabase (${context.table || context.bucket || 'recurso'}).`;
  } else if (rawMessage && /bucket not found|NoSuchBucket/i.test(rawMessage)) {
    message = `Bucket de armazenamento "${context.bucket || ORERA_MEDIA_BUCKET}" não encontrado (verifique maiúsculas/minúsculas).`;
  }

  return {
    stage: context.stage,
    endpoint: context.endpoint,
    httpStatus,
    code,
    message,
    details: details ?? (rawMessage && rawMessage !== message ? rawMessage : undefined),
    hint,
    bucket: context.bucket,
    path: context.path,
    table: context.table,
    timestamp: nowIso(),
  };
}

export function formatDiagnosticText(diag: DiagnosticInfo): string {
  const lines: string[] = [];
  lines.push(`Etapa: ${diag.stage}`);
  if (diag.endpoint) lines.push(`Recurso/Endpoint: ${diag.endpoint}`);
  if (diag.bucket) lines.push(`Bucket: ${diag.bucket}`);
  if (diag.table) lines.push(`Tabela: ${diag.table}`);
  if (diag.path) lines.push(`Caminho: ${diag.path}`);
  if (diag.httpStatus !== undefined) lines.push(`Estado HTTP: ${diag.httpStatus}`);
  if (diag.code) lines.push(`Código: ${diag.code}`);
  lines.push(`Mensagem: ${diag.message}`);
  if (diag.details) lines.push(`Detalhe: ${diag.details}`);
  if (diag.hint) lines.push(`Sugestão: ${diag.hint}`);
  lines.push(`Hora: ${diag.timestamp}`);
  return lines.join('\n');
}

export async function parseApiErrorResponse(
  res: Response,
  endpoint: string,
  stage: string,
  fallbackMessage: string,
): Promise<DiagnosticInfo> {
  const contentType = res.headers.get('content-type') || '';
  const httpStatus = res.status;

  if (contentType.includes('application/json')) {
    const json = (await res.json().catch(() => ({}))) as {
      error?: unknown;
      message?: unknown;
      code?: unknown;
      details?: unknown;
      detail?: unknown;
      hint?: unknown;
      stage?: unknown;
    };

    const rawMsg =
      sanitizeDiagnosticString(json.error, 320) ??
      sanitizeDiagnosticString(json.message, 320);

    let message = rawMsg || fallbackMessage;
    let hint = sanitizeDiagnosticString(json.hint, 320);

    if (httpStatus === 401 && !hint) {
      hint = 'Sessão expirada ou ausente. Volte a iniciar sessão com a conta Google autorizada.';
    } else if (httpStatus === 403 && !hint) {
      hint = 'A sua conta não tem permissão para executar esta acção (requer Superadministrador/equipa editorial).';
    } else if (httpStatus === 413 && !hint) {
      hint = 'A imagem ou pedido excedeu o tamanho máximo aceite pelo servidor.';
    }

    return {
      stage: sanitizeDiagnosticString(json.stage, 80) || stage,
      endpoint,
      httpStatus,
      code: sanitizeDiagnosticString(json.code, 80) || `HTTP_${httpStatus}`,
      message,
      details: sanitizeDiagnosticString(json.details ?? json.detail, 320),
      hint,
      timestamp: nowIso(),
    };
  }

  const rawText = await res.text().catch(() => '');
  const looksLikeHtml = /<!doctype html|<html/i.test(rawText);

  if (looksLikeHtml || httpStatus === 404) {
    return {
      stage,
      endpoint,
      httpStatus,
      code: looksLikeHtml ? 'NON_JSON_HTML' : `HTTP_${httpStatus}`,
      message: `O servidor não devolveu resposta JSON para ${endpoint} (HTTP ${httpStatus}).`,
      details: looksLikeHtml
        ? 'Foi recebida uma página HTML em vez da API. Este ambiente pode estar publicado como site estático (ex.: GitHub Pages / APK sem servidor Node).'
        : sanitizeDiagnosticString(rawText, 240),
      hint: 'Verifique se a aplicação está ligada ao servidor backend (Node/Express) ou se as políticas/tabelas do Supabase estão configuradas.',
      timestamp: nowIso(),
    };
  }

  return {
    stage,
    endpoint,
    httpStatus,
    code: `HTTP_${httpStatus}`,
    message: fallbackMessage,
    details: sanitizeDiagnosticString(rawText, 280),
    hint: `Tipo de resposta inesperado: ${contentType || 'desconhecido'}.`,
    timestamp: nowIso(),
  };
}

export function buildExceptionDiagnostic(
  err: unknown,
  endpoint: string,
  stage: string,
  fallbackMessage: string,
): DiagnosticInfo {
  const message =
    err instanceof Error && err.message
      ? sanitizeDiagnosticString(err.message, 320) || fallbackMessage
      : fallbackMessage;
  const isAuthMissing = /iniciar sessão/i.test(message);
  const isTimeout = /tempo limite|demasiado tempo|abort/i.test(message);
  const isNetwork = /failed to fetch|networkerror|load failed/i.test(message);

  return {
    stage,
    endpoint,
    code: isAuthMissing
      ? 'AUTH_MISSING'
      : isTimeout
        ? 'TIMEOUT'
        : isNetwork
          ? 'NETWORK_ERROR'
          : 'CLIENT_ERROR',
    message,
    hint: isAuthMissing
      ? 'Inicie sessão novamente com a conta Google autorizada.'
      : isTimeout
        ? 'Verifique a ligação à internet e tente reduzir o tamanho da imagem.'
        : isNetwork
          ? 'Sem comunicação com o servidor. Confirme se há internet e se a API está activa.'
          : undefined,
    timestamp: nowIso(),
  };
}

/**
 * Fetch wrapper with AbortController timeout so requests never hang indefinitely on slow mobile networks.
 */
export async function fetchWithTimeout(
  executor: (signal: AbortSignal) => Promise<Response>,
  timeoutMs = 20_000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await executor(controller.signal);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('O pedido demorou demasiado tempo. Verifique a sua ligação e tente novamente.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

function extensionFromMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('png')) return 'png';
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('gif')) return 'gif';
  if (lower.includes('heic')) return 'heic';
  if (lower.includes('heif')) return 'heif';
  return 'jpg';
}

function sanitizeSegment(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 48) || 'media'
  );
}

export async function uploadMediaToSupabaseStorage(
  blobOrFile: Blob | File,
  folder: MediaFolder,
  ownerId?: string | null,
): Promise<MediaUploadResult> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) {
    const diagnostics: DiagnosticInfo = {
      stage: 'Supabase Storage (init)',
      bucket: ORERA_MEDIA_BUCKET,
      code: 'SUPABASE_UNAVAILABLE',
      message: 'Cliente Supabase indisponível neste momento.',
      hint: 'Verifique a configuração de VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.',
      timestamp: nowIso(),
    };
    return { ok: false, error: diagnostics.message, diagnostics };
  }

  const mimeType = blobOrFile.type || 'image/jpeg';
  if (!mimeType.startsWith('image/')) {
    const diagnostics: DiagnosticInfo = {
      stage: 'Validação de ficheiro',
      bucket: ORERA_MEDIA_BUCKET,
      code: 'INVALID_MIME',
      message: `Ficheiro inválido (${mimeType}). Seleccione uma imagem.`,
      timestamp: nowIso(),
    };
    return { ok: false, error: diagnostics.message, diagnostics };
  }
  if (blobOrFile.size > 10 * 1024 * 1024) {
    const diagnostics: DiagnosticInfo = {
      stage: 'Validação de ficheiro',
      bucket: ORERA_MEDIA_BUCKET,
      code: 'FILE_TOO_LARGE',
      message: `A imagem excede o limite de 10 MB (${(blobOrFile.size / (1024 * 1024)).toFixed(1)} MB).`,
      timestamp: nowIso(),
    };
    return { ok: false, error: diagnostics.message, diagnostics };
  }

  const { data: sessionData } = await sb.auth.getSession().catch(() => ({ data: { session: null } }));
  if (!sessionData?.session?.access_token) {
    const diagnostics: DiagnosticInfo = {
      stage: 'Supabase Storage (autenticação)',
      bucket: ORERA_MEDIA_BUCKET,
      code: 'AUTH_MISSING',
      message: 'Sessão Supabase ausente ou expirada antes do envio da fotografia.',
      hint: 'Inicie sessão novamente com a conta Google autorizada antes de publicar.',
      timestamp: nowIso(),
    };
    return { ok: false, error: diagnostics.message, diagnostics };
  }

  const safeFolder = sanitizeSegment(folder);
  const safeOwner = ownerId ? sanitizeSegment(ownerId) : 'institucional';
  const ext = extensionFromMime(mimeType);
  const randomSuffix = Math.random().toString(36).slice(2, 10);
  const storagePath = `${safeFolder}/${safeOwner}/${Date.now()}-${randomSuffix}.${ext}`;

  try {
    const uploadPromise = sb.storage.from(ORERA_MEDIA_BUCKET).upload(storagePath, blobOrFile, {
      contentType: mimeType,
      cacheControl: '31536000',
      upsert: false,
    });

    const timeoutPromise = new Promise<never>((_, reject) => {
      window.setTimeout(
        () => reject(new Error('Tempo limite excedido ao enviar a fotografia para o bucket Midia.')),
        25_000,
      );
    });

    const { error } = await Promise.race([uploadPromise, timeoutPromise]);
    if (error) {
      const diagnostics = formatSupabaseError(error, {
        stage: 'Supabase Storage (upload)',
        bucket: ORERA_MEDIA_BUCKET,
        path: storagePath,
        endpoint: `storage/v1/object/${ORERA_MEDIA_BUCKET}/${storagePath}`,
        fallbackMessage: 'Não foi possível carregar a fotografia no bucket Midia.',
      });
      if (!diagnostics.hint) {
        diagnostics.hint =
          'Confirme se o bucket "Midia" existe (com M maiúsculo) e se a política RLS de INSERT para authenticated permite este utilizador.';
      }
      return { ok: false, error: diagnostics.message, diagnostics };
    }

    const { data: pub } = sb.storage.from(ORERA_MEDIA_BUCKET).getPublicUrl(storagePath);
    if (!pub?.publicUrl) {
      const diagnostics: DiagnosticInfo = {
        stage: 'Supabase Storage (URL público)',
        bucket: ORERA_MEDIA_BUCKET,
        path: storagePath,
        code: 'PUBLIC_URL_MISSING',
        message: 'Ficheiro enviado, mas não foi possível gerar o URL público.',
        timestamp: nowIso(),
      };
      return { ok: false, error: diagnostics.message, diagnostics };
    }

    return {
      ok: true,
      publicUrl: pub.publicUrl,
      storagePath,
      mimeType,
      size: blobOrFile.size,
    };
  } catch (err) {
    const diagnostics = buildExceptionDiagnostic(
      err,
      `storage/v1/object/${ORERA_MEDIA_BUCKET}/${storagePath}`,
      'Supabase Storage (upload)',
      'Não foi possível enviar a fotografia neste momento.',
    );
    diagnostics.bucket = ORERA_MEDIA_BUCKET;
    diagnostics.path = storagePath;
    return { ok: false, error: diagnostics.message, diagnostics };
  }
}

export async function deleteMediaFromSupabaseStorage(storagePath?: string | null): Promise<void> {
  if (!storagePath || storagePath.trim().length === 0) return;
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) return;
  try {
    await sb.storage.from(ORERA_MEDIA_BUCKET).remove([storagePath.trim()]);
  } catch {
    // Non-fatal cleanup
  }
}

export async function fetchSupabasePublications(options?: {
  limit?: number;
  offset?: number;
}): Promise<OperationResult<SupabasePublicationRow[]>> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) return { ok: false, error: 'Serviço Supabase indisponível.' };
  const limit = Math.min(Math.max(options?.limit ?? 20, 1), 100);
  const offset = Math.max(options?.offset ?? 0, 0);

  try {
    const { data, error } = await sb
      .from('publications')
      .select('*')
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) {
      const diagnostics = formatSupabaseError(error, {
        stage: 'Supabase DB (SELECT publications)',
        table: 'public.publications',
        endpoint: 'rest/v1/publications',
        fallbackMessage: 'Erro ao carregar publicações do Supabase.',
      });
      return { ok: false, error: diagnostics.message, diagnostics };
    }
    const rows = ((data ?? []) as SupabasePublicationRow[]).filter(
      (r) => !r.status || r.status === 'publicado',
    );
    return { ok: true, data: rows };
  } catch (err) {
    const diagnostics = buildExceptionDiagnostic(
      err,
      'rest/v1/publications',
      'Supabase DB (SELECT publications)',
      'Erro ao carregar publicações.',
    );
    return { ok: false, error: diagnostics.message, diagnostics };
  }
}

export async function createSupabasePublication(payload: {
  authorId: string;
  authorName: string;
  authorAvatar?: string | null;
  authorRole?: string;
  mode: 'text' | 'photo' | 'text_photo';
  title: string;
  category: string;
  content: string;
  imageUrl?: string;
  storagePath?: string;
  mediaMimeType?: string;
}): Promise<OperationResult<SupabasePublicationRow>> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) return { ok: false, error: 'Serviço Supabase indisponível.' };

  const { data: sessionData } = await sb.auth.getSession().catch(() => ({ data: { session: null } }));
  if (!sessionData?.session?.access_token) {
    const diagnostics: DiagnosticInfo = {
      stage: 'Supabase DB (autenticação)',
      table: 'public.publications',
      code: 'AUTH_MISSING',
      message: 'Sessão Supabase ausente ou expirada ao gravar publicação.',
      timestamp: nowIso(),
    };
    return { ok: false, error: diagnostics.message, diagnostics };
  }

  try {
    const cleanTitle = payload.title.trim();
    const cleanContent = payload.content.trim();
    const cleanImage = payload.mode === 'text' ? '' : payload.imageUrl || '';
    const resolvedTitle =
      cleanTitle ||
      (cleanContent ? cleanContent.slice(0, 100) : cleanImage ? 'Fotografia ORERA' : 'Publicação ORERA');

    const insertRow: Record<string, unknown> = {
      author_name: payload.authorName || 'ORERA',
      title: resolvedTitle,
      content: cleanContent,
      image_url: cleanImage,
    };
    if (payload.authorId) {
      insertRow.author_id = payload.authorId;
    }

    const { data, error } = await sb
      .from('publications')
      .insert(insertRow)
      .select('*')
      .single();

    if (error || !data) {
      const diagnostics = formatSupabaseError(error ?? new Error('Registo não devolvido.'), {
        stage: 'Supabase DB (INSERT publications)',
        table: 'public.publications',
        endpoint: 'rest/v1/publications',
        fallbackMessage: 'Não foi possível guardar a publicação no Supabase.',
      });
      return { ok: false, error: diagnostics.message, diagnostics };
    }
    return { ok: true, data: data as SupabasePublicationRow };
  } catch (err) {
    const diagnostics = buildExceptionDiagnostic(
      err,
      'rest/v1/publications',
      'Supabase DB (INSERT publications)',
      'Não foi possível guardar a publicação no Supabase.',
    );
    return { ok: false, error: diagnostics.message, diagnostics };
  }
}

export async function deleteSupabasePublication(
  id: number,
  storagePath?: string | null,
): Promise<OperationResult> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) return { ok: false, error: 'Serviço Supabase indisponível.' };
  try {
    const { error } = await sb.from('publications').delete().eq('id', id);
    if (error) {
      const diagnostics = formatSupabaseError(error, {
        stage: 'Supabase DB (DELETE publications)',
        table: 'public.publications',
        endpoint: `rest/v1/publications?id=eq.${id}`,
        fallbackMessage: 'Não foi possível eliminar a publicação no Supabase.',
      });
      return { ok: false, error: diagnostics.message, diagnostics };
    }
    if (storagePath) {
      await deleteMediaFromSupabaseStorage(storagePath);
    }
    return { ok: true };
  } catch (err) {
    const diagnostics = buildExceptionDiagnostic(
      err,
      `rest/v1/publications?id=eq.${id}`,
      'Supabase DB (DELETE publications)',
      'Não foi possível eliminar a publicação.',
    );
    return { ok: false, error: diagnostics.message, diagnostics };
  }
}

export async function fetchSupabaseBanners(): Promise<OperationResult<SupabaseBannerRow[]>> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) return { ok: false, error: 'Serviço Supabase indisponível.' };
  try {
    const { data, error } = await sb
      .from('banners')
      .select('*')
      .order('display_order', { ascending: true })
      .order('id', { ascending: true });
    if (error) {
      const diagnostics = formatSupabaseError(error, {
        stage: 'Supabase DB (SELECT banners)',
        table: 'public.banners',
        endpoint: 'rest/v1/banners',
        fallbackMessage: 'Erro ao carregar banners do Supabase.',
      });
      return { ok: false, error: diagnostics.message, diagnostics };
    }
    return { ok: true, data: (data ?? []) as SupabaseBannerRow[] };
  } catch (err) {
    const diagnostics = buildExceptionDiagnostic(
      err,
      'rest/v1/banners',
      'Supabase DB (SELECT banners)',
      'Erro ao carregar banners.',
    );
    return { ok: false, error: diagnostics.message, diagnostics };
  }
}

export async function createSupabaseBanner(payload: {
  title: string;
  caption: string;
  mode: 'text' | 'photo' | 'text_photo';
  imageUrl?: string;
  storagePath?: string;
  mediaMimeType?: string;
  isActive?: boolean;
  displayOrder?: number;
  authorId?: string | null;
  authorName?: string;
}): Promise<OperationResult<SupabaseBannerRow>> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) return { ok: false, error: 'Serviço Supabase indisponível.' };

  const { data: sessionData } = await sb.auth.getSession().catch(() => ({ data: { session: null } }));
  if (!sessionData?.session?.access_token) {
    const diagnostics: DiagnosticInfo = {
      stage: 'Supabase DB (autenticação)',
      table: 'public.banners',
      code: 'AUTH_MISSING',
      message: 'Sessão Supabase ausente ou expirada ao gravar banner.',
      timestamp: nowIso(),
    };
    return { ok: false, error: diagnostics.message, diagnostics };
  }

  try {
    const cleanTitle = payload.title.trim();
    const cleanCaption = payload.caption.trim();
    const resolvedTitle =
      cleanTitle && cleanCaption && cleanTitle !== cleanCaption
        ? `${cleanTitle} — ${cleanCaption}`
        : cleanTitle || cleanCaption || 'Banner ORERA';

    const insertRow: Record<string, unknown> = {
      title: resolvedTitle,
      image_url: payload.mode === 'text' ? '' : payload.imageUrl || '',
      active: payload.isActive ?? true,
      display_order: payload.displayOrder ?? 0,
      author_name: payload.authorName || 'ORERA',
    };
    if (payload.authorId) {
      insertRow.author_id = payload.authorId;
    }

    const { data, error } = await sb
      .from('banners')
      .insert(insertRow)
      .select('*')
      .single();

    if (error || !data) {
      const diagnostics = formatSupabaseError(error ?? new Error('Registo não devolvido.'), {
        stage: 'Supabase DB (INSERT banners)',
        table: 'public.banners',
        endpoint: 'rest/v1/banners',
        fallbackMessage: 'Não foi possível guardar o banner no Supabase.',
      });
      return { ok: false, error: diagnostics.message, diagnostics };
    }
    return { ok: true, data: data as SupabaseBannerRow };
  } catch (err) {
    const diagnostics = buildExceptionDiagnostic(
      err,
      'rest/v1/banners',
      'Supabase DB (INSERT banners)',
      'Não foi possível guardar o banner no Supabase.',
    );
    return { ok: false, error: diagnostics.message, diagnostics };
  }
}

export async function updateSupabaseBanner(
  id: number,
  updates: {
    title?: string;
    caption?: string;
    mode?: 'text' | 'photo' | 'text_photo';
    imageUrl?: string;
    storagePath?: string;
    mediaMimeType?: string;
    isActive?: boolean;
    displayOrder?: number;
  },
): Promise<OperationResult<SupabaseBannerRow>> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) return { ok: false, error: 'Serviço Supabase indisponível.' };

  const patch: Record<string, unknown> = {};
  if (updates.title !== undefined || updates.caption !== undefined) {
    const cleanTitle = (updates.title ?? '').trim();
    const cleanCaption = (updates.caption ?? '').trim();
    patch.title =
      cleanTitle && cleanCaption && cleanTitle !== cleanCaption
        ? `${cleanTitle} — ${cleanCaption}`
        : cleanTitle || cleanCaption || 'Banner ORERA';
  }
  if (updates.imageUrl !== undefined) patch.image_url = updates.imageUrl;
  if (updates.isActive !== undefined) patch.active = updates.isActive;
  if (updates.displayOrder !== undefined) patch.display_order = updates.displayOrder;

  if (Object.keys(patch).length === 0) {
    return { ok: true };
  }

  try {
    const { data, error } = await sb
      .from('banners')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) {
      const diagnostics = formatSupabaseError(error ?? new Error('Registo não devolvido.'), {
        stage: 'Supabase DB (UPDATE banners)',
        table: 'public.banners',
        endpoint: `rest/v1/banners?id=eq.${id}`,
        fallbackMessage: 'Não foi possível actualizar o banner no Supabase.',
      });
      return { ok: false, error: diagnostics.message, diagnostics };
    }
    return { ok: true, data: data as SupabaseBannerRow };
  } catch (err) {
    const diagnostics = buildExceptionDiagnostic(
      err,
      `rest/v1/banners?id=eq.${id}`,
      'Supabase DB (UPDATE banners)',
      'Não foi possível actualizar o banner.',
    );
    return { ok: false, error: diagnostics.message, diagnostics };
  }
}

export async function deleteSupabaseBanner(
  id: number,
  storagePath?: string | null,
): Promise<OperationResult> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) return { ok: false, error: 'Serviço Supabase indisponível.' };
  try {
    const { error } = await sb.from('banners').delete().eq('id', id);
    if (error) {
      const diagnostics = formatSupabaseError(error, {
        stage: 'Supabase DB (DELETE banners)',
        table: 'public.banners',
        endpoint: `rest/v1/banners?id=eq.${id}`,
        fallbackMessage: 'Não foi possível eliminar o banner no Supabase.',
      });
      return { ok: false, error: diagnostics.message, diagnostics };
    }
    if (storagePath) {
      await deleteMediaFromSupabaseStorage(storagePath);
    }
    return { ok: true };
  } catch (err) {
    const diagnostics = buildExceptionDiagnostic(
      err,
      `rest/v1/banners?id=eq.${id}`,
      'Supabase DB (DELETE banners)',
      'Não foi possível eliminar o banner.',
    );
    return { ok: false, error: diagnostics.message, diagnostics };
  }
}

let rtChannelCounter = 0;

export function subscribePublicationsAndBannersRealtime(onChange: () => void): () => void {
  const sb = getSupabaseClient();
  if (!sb) return () => {};

  const channelName = `orera-publications-banners-rt-${++rtChannelCounter}-${Math.random().toString(36).slice(2, 7)}`;
  let channel: ReturnType<typeof sb.channel> | null = null;
  try {
    channel = sb
      .channel(channelName)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'publications' }, () => {
        onChange();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'banners' }, () => {
        onChange();
      })
      .subscribe();
  } catch (err) {
    console.warn('Realtime subscription warning (publications/banners):', err);
    return () => {};
  }

  return () => {
    if (channel) {
      try {
        void sb.removeChannel(channel);
      } catch {
        // Ignore cleanup errors
      }
    }
  };
}
