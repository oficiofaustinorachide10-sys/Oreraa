import { count } from 'drizzle-orm';
import { createPool, db, ensureDatabaseReady } from './index.ts';
import {
  activities,
  announcements,
  chatGroups,
  documents,
  events,
  gallery,
  news,
  organizationSettings,
  projects,
} from './schema.ts';

let seedPromise: Promise<void> | null = null;

async function ensureRuntimeSchema(): Promise<void> {
  try {
    const pool = createPool();
    await pool.query(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_completed boolean NOT NULL DEFAULT false;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS welcome_email_sent boolean NOT NULL DEFAULT false;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_welcome_seen boolean NOT NULL DEFAULT false;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS notification_permission_status text NOT NULL DEFAULT 'default';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS chat_restricted_until timestamp;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS chat_suspended_reason text;
      ALTER TABLE organization_settings ADD COLUMN IF NOT EXISTS support_config_json jsonb;
      ALTER TABLE publication_comments ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'ativo';
      ALTER TABLE publication_comments ADD COLUMN IF NOT EXISTS edited_at timestamp;
      ALTER TABLE publication_comments ADD COLUMN IF NOT EXISTS edit_history_json jsonb;
      CREATE TABLE IF NOT EXISTS publication_views (
        id serial PRIMARY KEY,
        entity_type varchar(24) NOT NULL,
        entity_id integer NOT NULL,
        views_count integer NOT NULL DEFAULT 0,
        updated_at timestamp NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS publication_views_unique_idx
        ON publication_views (entity_type, entity_id);
      CREATE TABLE IF NOT EXISTS supporting_companies (
        id serial PRIMARY KEY,
        name text NOT NULL,
        logo_url text,
        description text NOT NULL,
        website text,
        support_type text NOT NULL DEFAULT 'Apoio Institucional',
        is_active boolean NOT NULL DEFAULT true,
        created_by integer REFERENCES users(id) ON DELETE SET NULL,
        created_at timestamp NOT NULL DEFAULT now(),
        updated_at timestamp NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS responsible_entities (
        id serial PRIMARY KEY,
        photo_url text,
        full_name text NOT NULL,
        role_title text NOT NULL,
        biography text NOT NULL,
        responsibility_area text NOT NULL,
        display_order integer NOT NULL DEFAULT 0,
        is_active boolean NOT NULL DEFAULT true,
        created_at timestamp NOT NULL DEFAULT now(),
        updated_at timestamp NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS content_revisions (
        id serial PRIMARY KEY,
        entity_type text NOT NULL,
        entity_id text NOT NULL,
        action text NOT NULL,
        summary text NOT NULL,
        snapshot_json jsonb,
        actor_email text NOT NULL,
        actor_role text NOT NULL,
        created_at timestamp NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS chat_groups (
        id serial PRIMARY KEY,
        name text NOT NULL,
        description text NOT NULL DEFAULT '',
        is_private boolean NOT NULL DEFAULT true,
        created_by integer REFERENCES users(id) ON DELETE SET NULL,
        created_at timestamp NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS chat_group_members (
        id serial PRIMARY KEY,
        group_id integer NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
        user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        group_role text NOT NULL DEFAULT 'membro',
        joined_at timestamp NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS chat_messages (
        id serial PRIMARY KEY,
        group_id integer NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
        sender_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        reply_to_id integer,
        content text NOT NULL,
        attachment_url text,
        attachment_type text,
        attachment_name text,
        moderation_status text NOT NULL DEFAULT 'Normal',
        moderation_reason text,
        is_hidden boolean NOT NULL DEFAULT false,
        created_at timestamp NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS chat_reports (
        id serial PRIMARY KEY,
        message_id integer NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
        group_id integer NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
        reporter_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        reason text NOT NULL,
        status text NOT NULL DEFAULT 'Denunciado',
        created_at timestamp NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS moderation_cases (
        id serial PRIMARY KEY,
        target_user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        message_id integer REFERENCES chat_messages(id) ON DELETE SET NULL,
        comment_id integer REFERENCES publication_comments(id) ON DELETE SET NULL,
        ai_status text NOT NULL DEFAULT 'Em revisão',
        ai_risk_score integer NOT NULL DEFAULT 0,
        ai_analysis text NOT NULL,
        human_decision text,
        action_taken text,
        appeal_text text,
        appeal_status text,
        reviewed_by integer REFERENCES users(id) ON DELETE SET NULL,
        created_at timestamp NOT NULL DEFAULT now(),
        updated_at timestamp NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS email_logs (
        id serial PRIMARY KEY,
        user_id integer REFERENCES users(id) ON DELETE SET NULL,
        recipient_email text NOT NULL,
        template text NOT NULL DEFAULT 'welcome',
        subject text NOT NULL,
        status text NOT NULL DEFAULT 'pending',
        provider text NOT NULL DEFAULT 'resend',
        error_message text,
        sent_at timestamp,
        created_at timestamp NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS ai_audit_logs (
        id serial PRIMARY KEY,
        actor_email text NOT NULL,
        mode text NOT NULL DEFAULT 'assistant',
        prompt text NOT NULL,
        response_summary text NOT NULL,
        justification text,
        created_at timestamp NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS user_follows (
        id serial PRIMARY KEY,
        follower_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        following_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at timestamp NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS user_follows_unique_idx
        ON user_follows (follower_id, following_id);
    `);
  } catch (err) {
    console.warn('Runtime schema sync skipped:', err);
  }
}

async function runSeed(): Promise<void> {
  try {
    const pgReady = await ensureDatabaseReady();
    if (pgReady) {
      await ensureRuntimeSchema();
    }

    const [{ value: settingsCount }] = await db
      .select({ value: count() })
      .from(organizationSettings);

    if (settingsCount === 0) {
      await db.insert(organizationSettings).values({
        key: 'default',
        name: 'Associação Rede de Raparigas em Acção',
        acronym: 'ORERA',
        tagline:
          'Proteção, dignidade, liderança e acção comunitária para raparigas e jovens mulheres.',
        history:
          'A Associação Rede de Raparigas em Acção (ORERA) nasceu da mobilização solidária de raparigas, jovens lideranças e ativistas comunitárias comprometidas com a proteção contra a violência, o acesso à educação e a participação cívica. (Texto institucional editável pela administração)',
        whoWeAre:
          'Somos uma associação dedicada ao empoderamento, acolhimento e defesa dos direitos das raparigas e mulheres jovens, atuando em rede com escolas, comunidades, voluntárias e organizações apoiantes.',
        mission:
          'Promover a proteção integral, o apoio rápido às vítimas de violência, a educação e a liderança comunitária das raparigas para que vivam com segurança, autonomia e dignidade.',
        vision:
          'Uma sociedade justa, segura e inclusiva onde cada rapariga exerce plenamente os seus direitos, livre de violência e com oportunidades reais de liderança.',
        valuesText:
          'Confidencialidade e Acolhimento · Dignidade Humana · Sororidade e Inclusão · Transparência Institucional · Liderança Juvenil · Tolerância Zero à Violência',
        objectives:
          '1. Prestar resposta rápida, escuta segura e encaminhamento em situações de violência baseada no género.\n2. Fortalecer a permanência escolar, o apoio psicossocial e a autonomia das raparigas.\n3. Mobilizar coordenadoras comunitárias, voluntárias e apoiantes locais na prevenção e proteção.',
        orgStructure:
          'Assembleia Geral · Direção Executiva · Conselho Fiscal · Coordenação de Proteção e Apoio · Coordenação de Projetos e Mobilização · Rede de Voluntárias e Núcleos Comunitários. (Estrutura editável pela administração)',
        leadershipJson: [],
        email: 'associacaoorera.org@gmail.com',
        phone: 'A confirmar pela administração',
        emergencyPhone: 'Linha de Apoio Rápido (em configuração pela administração)',
        address: 'Sede Institucional ORERA (Endereço a confirmar pela administração)',
        socialLinksJson: {
          facebook: '',
          instagram: '',
          linkedin: '',
        },
        supportConfigJson: {
          title: 'Apoiar a ORERA',
          subtitle:
            'O apoio à missão da ORERA fortalece a proteção, a escuta segura e a formação de raparigas e jovens mulheres.',
          institutionalText:
            'Empresas, instituições e colectivos interessados em apoiar iniciativas educativas, comunitárias e de proteção podem contactar directamente a nossa equipa institucional.',
          materialText:
            'Recebemos materiais escolares, equipamentos educativos, kits de dignidade e recursos logísticos através dos canais oficiais da associação.',
          technicalText:
            'Profissionais e entidades podem contribuir com mentoria, capacitação jurídica, apoio psicossocial e formações técnicas.',
          volunteerEnabled: true,
          volunteerText:
            'Pessoas singulares podem juntar-se à rede comunitária solicitando adesão como voluntárias ou membras na plataforma.',
          contactNote:
            'Para formalizar qualquer modalidade de apoio, utilize exclusivamente o contacto institucional oficial indicado abaixo.',
        },
        footerNote:
          'Associação Rede de Raparigas em Acção (ORERA). Canal confidencial de apoio ativo 24h via pedido de socorro na plataforma.',
      });
    }

    const demoPartnerId: number | null = null;

    const [{ value: groupCount }] = await db.select({ value: count() }).from(chatGroups);
    if (groupCount === 0) {
      await db.insert(chatGroups).values({
        name: 'Rede Geral ORERA',
        description: 'Espaço privado oficial de articulação, entreajuda e partilha entre membras aprovadas.',
        isPrivate: true,
      });
    }

    const [{ value: projectCount }] = await db.select({ value: count() }).from(projects);
    let firstProjectId: number | null = null;
    if (projectCount === 0) {
      const insertedProjects = await db
        .insert(projects)
        .values([
          {
            title: 'Linha Segura & Acolhimento Comunitário (Demonstração)',
            slug: 'linha-segura-acolhimento-demo',
            category: 'Proteção e Acolhimento',
            description:
              'Registo de demonstração: iniciativa dedicada ao atendimento rápido, escuta empática e encaminhamento seguro de raparigas em risco ou vítimas de violência.',
            objectives:
              'Reduzir o tempo de resposta a pedidos de socorro e assegurar acompanhamento psicossocial e legal confidencial.',
            location: 'Núcleos Comunitários (Demonstração)',
            targetAudience: 'Raparigas adolescentes e jovens mulheres em situação de vulnerabilidade',
            responsibleName: 'Equipa de Proteção ORERA',
            teamSummary: 'Coordenadoras sociais, psicólogas voluntárias e pontos focais comunitários',
            status: 'Em execução',
            startDate: '2026-01-15',
            endDate: '2026-12-30',
            indicators: 'Tempo médio de primeiro contacto telefónico; casos encaminhados com sucesso.',
            results: 'Canal digital de pedido de socorro operacional sem necessidade de cadastro.',
            imageUrl: '/src/assets/images/project_protection_support_1797338956726.jpg',
            partnerId: demoPartnerId,
            isDemo: true,
          },
          {
            title: 'Rede de Mentoria Escolar e Empoderamento (Demonstração)',
            slug: 'academia-lideranca-digital-demo',
            category: 'Educação e Liderança',
            description:
              'Registo de demonstração: programa de acompanhamento escolar, cidadania e apoio entre pares para raparigas.',
            objectives:
              'Fortalecer a autonomia educativa e a participação ativa de jovens mulheres em espaços de decisão.',
            location: 'Escolas Secundárias Parceiras (Demonstração)',
            targetAudience: 'Estudantes entre 14 e 24 anos',
            responsibleName: 'Coordenação de Projetos ORERA',
            teamSummary: 'Coordenadoras de rede e mentoras comunitárias',
            status: 'Em execução',
            startDate: '2026-02-01',
            endDate: '2026-11-20',
            indicators: 'Número de raparigas acompanhadas e sessões comunitárias realizadas.',
            results: 'Núcleos de apoio escolar activos nas escolas parceiras.',
            imageUrl: '/src/assets/images/project_education_girls_1797338954458.jpg',
            partnerId: demoPartnerId,
            isDemo: true,
          },
          {
            title: 'Fórum Comunitário Vozes em Acção (Demonstração)',
            slug: 'forum-comunitario-vozes-demo',
            category: 'Advocacia e Mobilização',
            description:
              'Registo de demonstração: ciclo de diálogos comunitários envolvendo famílias, lideranças locais e jovens na prevenção de casamentos prematuros e violência.',
            objectives:
              'Sensibilizar comunidades e construir redes locais de proteção preventiva.',
            location: 'Bairros e Distritos Piloto (Demonstração)',
            targetAudience: 'Comunidade em geral, famílias, lideranças locais',
            responsibleName: 'Rede de Voluntárias ORERA',
            status: 'Concluído',
            startDate: '2025-06-01',
            endDate: '2025-12-10',
            indicators: 'Sessões comunitárias realizadas e acordos locais de proteção.',
            results: 'Relatório de impacto comunitário disponível para consulta.',
            imageUrl: '/src/assets/images/news_leadership_forum_1797338957356.jpg',
            isDemo: true,
          },
        ])
        .returning();
      firstProjectId = insertedProjects[0]?.id ?? null;
    }

    const [{ value: actCount }] = await db.select({ value: count() }).from(activities);
    if (actCount === 0) {
      await db.insert(activities).values([
        {
          projectId: firstProjectId,
          title: 'Roda de Escuta Segura e Orientação Jurídica (Demonstração)',
          description:
            'Sessão presencial de esclarecimento sobre direitos de proteção e canais confidenciais de denúncia.',
          activityDate: '2026-11-28',
          location: 'Centro Comunitário (Demonstração)',
          participantsCount: 34,
          status: 'Realizada',
          isDemo: true,
        },
        {
          projectId: firstProjectId,
          title: 'Sessão de Segurança Digital e Prevenção ao Assédio (Demonstração)',
          description:
            'Sessão prática de sensibilização para jovens sobre proteção de dados pessoais e resposta a violência online.',
          activityDate: '2026-12-05',
          location: 'Espaço Comunitário ORERA (Demonstração)',
          participantsCount: 28,
          status: 'Realizada',
          isDemo: true,
        },
      ]);
    }

    const [{ value: newsCount }] = await db.select({ value: count() }).from(news);
    if (newsCount === 0) {
      await db.insert(news).values([
        {
          title: 'ORERA Lança Plataforma Digital Integrada e Canal de Socorro Imediato (Demonstração)',
          slug: 'orera-lanca-plataforma-digital-demo',
          category: 'Institucional',
          excerpt:
            'Conteúdo ilustrativo de demonstração: novo ecossistema reúne pedidos de socorro sem registo prévio, gestão de membros, cartão digital e área de parceiros.',
          content:
            'Este artigo demonstra o módulo de notícias do portal público da ORERA.\n\nA nova plataforma digital foi concebida para colocar a proteção contra a violência em primeiro lugar, oferecendo um canal de pedido de socorro imediato onde qualquer pessoa pode descrever a sua situação e deixar um número de contacto telefónico sem precisar de criar conta.\n\nAlém do portal público, membros aprovadas passam a dispor de cartão digital com código QR de verificação e acesso a documentos institucionais. A administração pode editar, publicar ou remover qualquer notícia diretamente pelo painel administrativo.',
          coverImage: '/src/assets/images/hero_orera_community_1797338954566.jpg',
          authorName: 'Redação Institucional ORERA (Demo)',
          publishedAt: '2026-12-10',
          status: 'Publicado',
          isDemo: true,
        },
        {
          title: 'Seminário Juvenil de Liderança e Prevenção Comunitária (Demonstração)',
          slug: 'seminario-juvenil-lideranca-demo',
          category: 'Mobilização',
          excerpt:
            'Conteúdo ilustrativo de demonstração: jovens lideranças reúnem-se para partilhar estratégias locais de prevenção à violência e permanência escolar.',
          content:
            'Este registo exemplifica a publicação de reportagens e comunicados de atividades.\n\nDurante o encontro, foram debatidos mecanismos comunitários de alerta precoce, redes de mentoria escolar e formas de articulação com parceiros locais para apoiar raparigas em situação de risco.',
          coverImage: '/src/assets/images/news_leadership_forum_1797338957356.jpg',
          authorName: 'Coordenação de Comunicação (Demo)',
          publishedAt: '2026-12-02',
          status: 'Publicado',
          isDemo: true,
        },
      ]);
    }

    const [{ value: eventCount }] = await db.select({ value: count() }).from(events);
    if (eventCount === 0) {
      await db.insert(events).values([
        {
          title: 'Encontro Aberto de Acolhimento e Direitos das Raparigas (Demonstração)',
          description:
            'Evento demonstrativo com inscrição online ativa, confirmação automática e controlo de lotação.',
          category: 'Mobilização Comunitária',
          eventDate: '2027-01-22',
          eventTime: '09:30',
          location: 'Auditório Comunitário (Demonstração)',
          maxParticipants: 60,
          status: 'Publicado',
          imageUrl: '/src/assets/images/news_leadership_forum_1797338957356.jpg',
          isDemo: true,
        },
        {
          title: 'Encontro de Orientação de Voluntárias de Escuta Segura (Demonstração)',
          description:
            'Sessão de alinhamento sobre protocolos de acolhimento humanizado, confidencialidade e proteção de menores.',
          category: 'Voluntariado',
          eventDate: '2027-02-06',
          eventTime: '14:00',
          location: 'Centro ORERA / Online (Demonstração)',
          maxParticipants: 35,
          status: 'Publicado',
          imageUrl: '/src/assets/images/project_protection_support_1797338956726.jpg',
          isDemo: true,
        },
      ]);
    }

    const [{ value: galleryCount }] = await db.select({ value: count() }).from(gallery);
    if (galleryCount === 0) {
      await db.insert(gallery).values([
        {
          title: 'Sessão de Trabalho Colaborativo de Jovens (Demonstração)',
          album: 'Vida Associativa',
          category: 'Liderança',
          mediaType: 'image',
          mediaUrl: '/src/assets/images/hero_orera_community_1797338954566.jpg',
          caption: 'Imagem ilustrativa de demonstração com autorização de uso.',
          hasConsent: true,
          isDemo: true,
        },
        {
          title: 'Mentoria Escolar e Apoio Comunitário (Demonstração)',
          album: 'Educação',
          category: 'Educação',
          mediaType: 'image',
          mediaUrl: '/src/assets/images/project_education_girls_1797338954458.jpg',
          caption: 'Imagem ilustrativa de demonstração com consentimento verificado.',
          hasConsent: true,
          isDemo: true,
        },
        {
          title: 'Atendimento e Escuta Confidencial (Demonstração)',
          album: 'Proteção',
          category: 'Acolhimento',
          mediaType: 'image',
          mediaUrl: '/src/assets/images/project_protection_support_1797338956726.jpg',
          caption: 'Ambiente seguro para aconselhamento e apoio psicossocial (demonstração).',
          hasConsent: true,
          isDemo: true,
        },
        {
          title: 'Fórum Cívico da Juventude (Demonstração)',
          album: 'Eventos',
          category: 'Advocacia',
          mediaType: 'image',
          mediaUrl: '/src/assets/images/news_leadership_forum_1797338957356.jpg',
          caption: 'Intervenção comunitária sobre igualdade e participação cívica (demonstração).',
          hasConsent: true,
          isDemo: true,
        },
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
      ]);
    }

    const [{ value: docCount }] = await db.select({ value: count() }).from(documents);
    if (docCount === 0) {
      await db.insert(documents).values([
        {
          title: 'Política de Proteção, Confidencialidade e Salvaguarda de Menores (Modelo Base)',
          category: 'Política',
          description:
            'Diretrizes obrigatórias de sigilo no tratamento de pedidos de socorro, proteção de menores e consentimento fotográfico.',
          visibility: 'publico',
          contentSummary:
            'Estabelece acesso restrito a denúncias, consentimento obrigatório para imagens e proteção de dados pessoais de menores.',
          isDemo: true,
        },
        {
          title: 'Manual da Membro e Código de Conduta ORERA (Demonstração)',
          category: 'Manual',
          description:
            'Guia prático para novas membras e voluntárias aprovadas sobre direitos, deveres e utilização do cartão digital.',
          visibility: 'membros',
          contentSummary:
            'Disponível na área privada de membros aprovados para consulta e descarga.',
          isDemo: true,
        },
        {
          title: 'Termos de Referência para Parcerias Institucionais (Demonstração)',
          category: 'Formulário',
          description:
            'Documento orientador para organizações parceiras interessadas em co-executar projetos com a ORERA.',
          visibility: 'parceiros',
          contentSummary:
            'Critérios de alinhamento ético, transparência e reporte conjunto.',
          isDemo: true,
        },
      ]);
    }

    const [{ value: annCount }] = await db.select({ value: count() }).from(announcements);
    if (annCount === 0) {
      await db.insert(announcements).values([
        {
          title: 'Canal de Pedidos de Socorro Activo na Plataforma',
          content:
            'Lembramos a todas as equipas e membras que o botão de Pedido de Socorro está visível em todo o portal para resposta imediata a situações de violência, sem necessidade de registo.',
          audience: 'todos',
          priority: 'alta',
        },
      ]);
    }
  } catch (error) {
    seedPromise = null;
    console.error('Error during lazy database seed:', error);
    throw error;
  }
}

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed();
  }
  await seedPromise;
}
