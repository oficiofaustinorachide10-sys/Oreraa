import { ensureSupabaseClient, getSupabaseClient } from './supabase';

export const ORERA_MEDIA_BUCKET = 'orera-media';
export type MediaFolder = 'publications' | 'banners' | 'news' | 'projects' | 'events' | 'gallery' | 'avatars';

export interface MediaUploadResult {
  ok: boolean;
  publicUrl?: string;
  storagePath?: string;
  mimeType?: string;
  size?: number;
  error?: string;
}

export interface SupabasePublicationRow {
  id: number;
  author_id: string;
  author_name: string;
  author_avatar: string;
  author_role: string;
  mode: 'text' | 'photo' | 'text_photo';
  title: string;
  category: string;
  content: string;
  image_url: string;
  storage_path: string;
  media_mime_type: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface SupabaseBannerRow {
  id: number;
  title: string;
  caption: string;
  mode: 'text' | 'photo' | 'text_photo';
  image_url: string;
  storage_path: string;
  media_mime_type: string;
  is_active: boolean;
  display_order: number;
  author_id: string | null;
  author_name: string;
  created_at: string;
  updated_at: string;
}

export interface OperationResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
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
  return input
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 48) || 'media';
}

export async function uploadMediaToSupabaseStorage(
  blobOrFile: Blob | File,
  folder: MediaFolder,
  ownerId?: string | null,
): Promise<MediaUploadResult> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) {
    return { ok: false, error: 'Serviço de armazenamento indisponível neste momento.' };
  }

  const mimeType = blobOrFile.type || 'image/jpeg';
  if (!mimeType.startsWith('image/')) {
    return { ok: false, error: 'Seleccione um ficheiro de imagem válido.' };
  }
  if (blobOrFile.size > 10 * 1024 * 1024) {
    return { ok: false, error: 'A imagem excede o limite máximo de 10 MB.' };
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
        () => reject(new Error('Tempo limite excedido ao enviar a fotografia.')),
        25_000,
      );
    });

    const { error } = await Promise.race([uploadPromise, timeoutPromise]);
    if (error) {
      return {
        ok: false,
        error: 'Não foi possível carregar a fotografia. Tente novamente.',
      };
    }

    const { data: pub } = sb.storage.from(ORERA_MEDIA_BUCKET).getPublicUrl(storagePath);
    if (!pub?.publicUrl) {
      return { ok: false, error: 'Não foi possível obter o endereço da fotografia enviada.' };
    }

    return {
      ok: true,
      publicUrl: pub.publicUrl,
      storagePath,
      mimeType,
      size: blobOrFile.size,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Não foi possível enviar a fotografia neste momento.',
    };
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
  if (!sb) return { ok: false, error: 'Serviço indisponível.' };
  const limit = Math.min(Math.max(options?.limit ?? 20, 1), 100);
  const offset = Math.max(options?.offset ?? 0, 0);

  try {
    const { data, error } = await sb
      .from('publications')
      .select('*')
      .eq('status', 'publicado')
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true, data: (data ?? []) as SupabasePublicationRow[] };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erro ao carregar publicações.' };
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
  if (!sb) return { ok: false, error: 'Serviço indisponível.' };

  try {
    const { data, error } = await sb
      .from('publications')
      .insert({
        author_id: payload.authorId,
        author_name: payload.authorName,
        author_avatar: payload.authorAvatar || '',
        author_role: payload.authorRole || 'superadministrador',
        mode: payload.mode,
        title: payload.title,
        category: payload.category || 'Comunidade',
        content: payload.content,
        image_url: payload.imageUrl || '',
        storage_path: payload.storagePath || '',
        media_mime_type: payload.mediaMimeType || '',
        status: 'publicado',
      })
      .select('*')
      .single();

    if (error || !data) {
      return {
        ok: false,
        error: 'Não foi possível guardar a publicação. Tente novamente.',
      };
    }
    return { ok: true, data: data as SupabasePublicationRow };
  } catch {
    return { ok: false, error: 'Não foi possível guardar a publicação. Tente novamente.' };
  }
}

export async function deleteSupabasePublication(
  id: number,
  storagePath?: string | null,
): Promise<OperationResult> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) return { ok: false, error: 'Serviço indisponível.' };
  try {
    const { error } = await sb.from('publications').delete().eq('id', id);
    if (error) {
      return { ok: false, error: 'Não foi possível eliminar a publicação.' };
    }
    if (storagePath) {
      await deleteMediaFromSupabaseStorage(storagePath);
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Não foi possível eliminar a publicação.' };
  }
}

export async function fetchSupabaseBanners(): Promise<OperationResult<SupabaseBannerRow[]>> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) return { ok: false, error: 'Serviço indisponível.' };
  try {
    const { data, error } = await sb
      .from('banners')
      .select('*')
      .order('display_order', { ascending: true })
      .order('id', { ascending: true });
    if (error) return { ok: false, error: error.message };
    return { ok: true, data: (data ?? []) as SupabaseBannerRow[] };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erro ao carregar banners.' };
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
  if (!sb) return { ok: false, error: 'Serviço indisponível.' };
  try {
    const { data, error } = await sb
      .from('banners')
      .insert({
        title: payload.title,
        caption: payload.caption,
        mode: payload.mode,
        image_url: payload.imageUrl || '',
        storage_path: payload.storagePath || '',
        media_mime_type: payload.mediaMimeType || '',
        is_active: payload.isActive ?? true,
        display_order: payload.displayOrder ?? 0,
        author_id: payload.authorId ?? null,
        author_name: payload.authorName || 'ORERA',
      })
      .select('*')
      .single();

    if (error || !data) {
      return { ok: false, error: 'Não foi possível guardar o banner.' };
    }
    return { ok: true, data: data as SupabaseBannerRow };
  } catch {
    return { ok: false, error: 'Não foi possível guardar o banner.' };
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
  if (!sb) return { ok: false, error: 'Serviço indisponível.' };

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (updates.title !== undefined) patch.title = updates.title;
  if (updates.caption !== undefined) patch.caption = updates.caption;
  if (updates.mode !== undefined) patch.mode = updates.mode;
  if (updates.imageUrl !== undefined) patch.image_url = updates.imageUrl;
  if (updates.storagePath !== undefined) patch.storage_path = updates.storagePath;
  if (updates.mediaMimeType !== undefined) patch.media_mime_type = updates.mediaMimeType;
  if (updates.isActive !== undefined) patch.is_active = updates.isActive;
  if (updates.displayOrder !== undefined) patch.display_order = updates.displayOrder;

  try {
    const { data, error } = await sb
      .from('banners')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) {
      return { ok: false, error: 'Não foi possível actualizar o banner.' };
    }
    return { ok: true, data: data as SupabaseBannerRow };
  } catch {
    return { ok: false, error: 'Não foi possível actualizar o banner.' };
  }
}

export async function deleteSupabaseBanner(
  id: number,
  storagePath?: string | null,
): Promise<OperationResult> {
  const sb = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (!sb) return { ok: false, error: 'Serviço indisponível.' };
  try {
    const { error } = await sb.from('banners').delete().eq('id', id);
    if (error) {
      return { ok: false, error: 'Não foi possível eliminar o banner.' };
    }
    if (storagePath) {
      await deleteMediaFromSupabaseStorage(storagePath);
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Não foi possível eliminar o banner.' };
  }
}

export function subscribePublicationsAndBannersRealtime(onChange: () => void): () => void {
  const sb = getSupabaseClient();
  if (!sb) return () => {};

  const channel = sb
    .channel('orera-publications-banners-rt')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'publications' }, () => {
      onChange();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'banners' }, () => {
      onChange();
    })
    .subscribe();

  return () => {
    void sb.removeChannel(channel);
  };
}
