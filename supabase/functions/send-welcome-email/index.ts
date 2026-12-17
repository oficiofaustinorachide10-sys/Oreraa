import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface WelcomePayload {
  userId?: string;
  email?: string;
  displayName?: string;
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
      Deno.env.get('RESEND_FROM_EMAIL') || 'ORERA <notificacoes@orera.org>';
    const publicSiteUrl = (
      Deno.env.get('PUBLIC_SITE_URL') || 'https://oficiofaustinorachide10-sys.github.io/Oreraa/'
    ).replace(/\/$/, '');

    const body = (await req.json()) as WelcomePayload;
    const recipientEmail = (body.email ?? '').trim().toLowerCase();
    const displayName = (body.displayName ?? 'Membro ORERA').trim();

    if (!recipientEmail || !recipientEmail.includes('@')) {
      return new Response(JSON.stringify({ error: 'Endereço de e-mail inválido.' }), {
        status: 400,
        headers: CORS_HEADERS,
      });
    }

    if (supabaseUrl && serviceRoleKey && body.userId) {
      const adminClient = createClient(supabaseUrl, serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      await adminClient
        .from('profiles')
        .update({ welcome_email_sent: true, updated_at: new Date().toISOString() })
        .eq('id', body.userId);
    }

    if (!resendApiKey) {
      return new Response(
        JSON.stringify({
          ok: true,
          sent: false,
          note: 'Configure RESEND_API_KEY nas Edge Functions para envio de e-mails de boas-vindas.',
        }),
        { status: 200, headers: CORS_HEADERS },
      );
    }

    const safeName = escapeHtml(displayName);
    const safeSite = escapeHtml(publicSiteUrl);

    const html = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #ede9fe; border-radius: 16px; overflow: hidden; background: #ffffff;">
        <div style="background: linear-gradient(135deg, #4C1D95, #6D28D9); padding: 28px; color: #ffffff;">
          <p style="margin: 0; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; opacity: 0.9;">ORERA — Associação Rede de Raparigas em Acção</p>
          <h1 style="margin: 8px 0 0; font-size: 22px; line-height: 1.3;">Bem-vinda(o) à nossa rede!</h1>
        </div>
        <div style="padding: 28px; color: #1c1917;">
          <p style="margin: 0 0 14px; font-size: 15px;">Olá, <strong>${safeName}</strong>,</p>
          <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.65; color: #44403c;">
            A sua conta foi criada e autenticada com sucesso na plataforma digital da <strong>ORERA — Associação Rede de Raparigas em Acção</strong>.
          </p>
          <p style="margin: 0 0 22px; font-size: 14px; line-height: 1.65; color: #44403c;">
            Já pode personalizar a sua fotografia de perfil, participar com estrelas e comentários e acompanhar os eventos da nossa rede comunitária.
          </p>
          <a href="${safeSite}" style="display: inline-block; background: #5B21B6; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 13px; padding: 12px 24px; border-radius: 999px;">
            Abrir Plataforma ORERA →
          </a>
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
        to: [recipientEmail],
        subject: 'Bem-vinda(o) à ORERA — Rede de Raparigas em Acção!',
        html,
      }),
    });

    return new Response(
      JSON.stringify({ ok: res.ok, sent: res.ok }),
      { status: 200, headers: CORS_HEADERS },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Erro interno.' }),
      { status: 500, headers: CORS_HEADERS },
    );
  }
});
