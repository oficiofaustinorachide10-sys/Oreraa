import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface ContentNotificationPayload {
  entityType?: 'project' | 'news' | 'event';
  entityId?: number | string;
  title?: string;
  summary?: string;
  table?: string;
  record?: {
    id?: number | string;
    title?: string;
    description?: string;
    excerpt?: string;
    content?: string;
    is_published?: boolean;
  };
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const resendApiKey = Deno.env.get('RESEND_API_KEY') ?? '';
    const fromEmail =
      Deno.env.get('RESEND_FROM_EMAIL') || 'ORERA Notificações <notificacoes@orera.org>';
    const publicSiteUrl = (
      Deno.env.get('PUBLIC_SITE_URL') || 'https://oficiofaustinorachide10-sys.github.io/Oreraa/'
    ).replace(/\/$/, '');

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ error: 'Variáveis SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY em falta.' }),
        { status: 500, headers: CORS_HEADERS },
      );
    }

    const body = (await req.json()) as ContentNotificationPayload;

    // Support both direct payload and Supabase Database Webhook payload ({ table, record })
    let entityType = body.entityType;
    let entityId = body.entityId;
    let title = body.title;
    let summary = body.summary;

    if (!entityType && body.table && body.record) {
      if (body.record.is_published === false) {
        return new Response(JSON.stringify({ ok: true, skipped: 'unpublished' }), {
          status: 200,
          headers: CORS_HEADERS,
        });
      }
      if (body.table === 'projects') entityType = 'project';
      else if (body.table === 'news') entityType = 'news';
      else if (body.table === 'events') entityType = 'event';

      entityId = body.record.id;
      title = body.record.title;
      summary = body.record.excerpt ?? body.record.description ?? body.record.content ?? '';
    }

    if (!entityType || !entityId || !title) {
      return new Response(
        JSON.stringify({ error: 'Payload inválido: entityType, entityId e title são obrigatórios.' }),
        { status: 400, headers: CORS_HEADERS },
      );
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: profiles, error: profilesError } = await adminClient
      .from('profiles')
      .select('email, display_name, email_notifications')
      .eq('email_notifications', true);

    if (profilesError) {
      return new Response(JSON.stringify({ error: profilesError.message }), {
        status: 500,
        headers: CORS_HEADERS,
      });
    }

    interface ProfileRow {
      email: string | null;
      display_name: string | null;
      email_notifications: boolean | null;
    }

    const recipients = ((profiles ?? []) as ProfileRow[]).filter(
      (p): p is ProfileRow & { email: string } => typeof p.email === 'string' && p.email.includes('@'),
    );

    if (recipients.length === 0) {
      return new Response(JSON.stringify({ ok: true, sent: 0, message: 'Sem destinatários.' }), {
        status: 200,
        headers: CORS_HEADERS,
      });
    }

    const kindLabel =
      entityType === 'project'
        ? 'Novo Projecto Publicado'
        : entityType === 'event'
          ? 'Novo Evento Agendado'
          : 'Nova Notícia / Publicação';

    const directUrl = `${publicSiteUrl}/#conteudo/${entityType}/${entityId}`;
    const safeTitle = escapeHtml(title);
    const safeSummary = escapeHtml((summary || '').slice(0, 320));

    if (!resendApiKey) {
      return new Response(
        JSON.stringify({
          ok: true,
          queuedRecipients: recipients.length,
          sent: 0,
          note: 'Configure o secret RESEND_API_KEY nas Edge Functions do Supabase para disparo real de e-mails.',
          directUrl,
        }),
        { status: 200, headers: CORS_HEADERS },
      );
    }

    let sent = 0;
    // Send individualised emails in batches of 10 to protect recipient privacy
    for (let i = 0; i < recipients.length; i += 10) {
      const batch = recipients.slice(i, i + 10);
      await Promise.all(
        batch.map(async (recipient: ProfileRow & { email: string }) => {
          const safeName = escapeHtml(recipient.display_name || 'Membro ORERA');
          const html = `
            <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #ede9fe; border-radius: 16px; overflow: hidden; background: #ffffff;">
              <div style="background: linear-gradient(135deg, #4C1D95, #6D28D9); padding: 24px 28px; color: #ffffff;">
                <p style="margin: 0; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; opacity: 0.85;">ORERA — Rede de Raparigas em Acção</p>
                <h1 style="margin: 6px 0 0; font-size: 20px; line-height: 1.3;">${kindLabel}</h1>
              </div>
              <div style="padding: 28px; color: #1c1917;">
                <p style="margin: 0 0 12px; font-size: 14px;">Olá, <strong>${safeName}</strong>,</p>
                <p style="margin: 0 0 16px; font-size: 14px; color: #44403c;">Foi publicado um novo conteúdo na plataforma ORERA:</p>
                <div style="background: #FAF7FF; border: 1px solid #ede9fe; border-radius: 12px; padding: 18px; margin-bottom: 22px;">
                  <h2 style="margin: 0 0 8px; font-size: 17px; color: #2E1065;">${safeTitle}</h2>
                  <p style="margin: 0; font-size: 13px; line-height: 1.6; color: #57534e;">${safeSummary}</p>
                </div>
                <a href="${directUrl}" style="display: inline-block; background: #5B21B6; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 13px; padding: 12px 22px; border-radius: 999px;">
                  Abrir na Plataforma ORERA →
                </a>
                <p style="margin: 22px 0 0; font-size: 11px; color: #78716c;">
                  Se o botão não funcionar, copie este endereço: ${escapeHtml(directUrl)}
                </p>
              </div>
            </div>
          `;

          const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${resendApiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: fromEmail,
              to: [recipient.email],
              subject: `[ORERA] ${kindLabel}: ${title}`,
              html,
            }),
          });
          if (res.ok) sent += 1;
        }),
      );
    }

    return new Response(JSON.stringify({ ok: true, sent, total: recipients.length, directUrl }), {
      status: 200,
      headers: CORS_HEADERS,
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Erro interno.' }),
      { status: 500, headers: CORS_HEADERS },
    );
  }
});
