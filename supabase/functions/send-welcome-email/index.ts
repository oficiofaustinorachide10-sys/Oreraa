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
    const logoUrl = `${safeSite}/assets/aistudio/IMG_20261217_165149_ee4e5934.jpg`;

    const html = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 620px; margin: 0 auto; border: 1px solid #e9d5ff; border-radius: 20px; overflow: hidden; background: #ffffff;">
        <div style="background: #ffffff; padding: 26px 28px 18px; text-align: center; border-bottom: 1px solid #f3e8ff;">
          <img src="${logoUrl}" alt="ORERA — Associação Rede de Raparigas em Acção" style="height: 76px; width: 76px; object-fit: contain; margin: 0 auto 10px; border-radius: 16px;" />
          <p style="margin: 0; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #6d28d9; font-weight: 700;">ORERA AI · Assistente da Associação Rede de Raparigas em Acção</p>
        </div>
        <div style="background: linear-gradient(135deg, #4C1D95, #6D28D9); padding: 24px 28px; color: #ffffff;">
          <h1 style="margin: 0; font-size: 21px; line-height: 1.35;">Bem-vindo/a à ORERA — É bom ter-te na nossa rede!</h1>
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
          <a href="${safeSite}" style="display: inline-block; background: #5B21B6; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 13px; padding: 12px 26px; border-radius: 999px;">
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

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [recipientEmail],
        subject: 'Bem-vindo/a à ORERA — É bom ter-te na nossa rede!',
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
