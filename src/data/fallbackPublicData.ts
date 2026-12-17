import type { PublicBootstrapData } from '../types/orera';

export const FALLBACK_PUBLIC_DATA: PublicBootstrapData = {
  settings: {
    id: 1,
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
  },
  supportingCompanies: [],
  responsibleEntities: [],
  supportConfig: {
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
  projects: [
    {
      id: 1,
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
      budget: null,
      status: 'Em execução',
      startDate: '2026-01-15',
      endDate: '2026-12-30',
      indicators: 'Tempo médio de primeiro contacto telefónico; casos encaminhados com sucesso.',
      results: 'Canal digital de pedido de socorro operacional sem necessidade de cadastro.',
      imageUrl: 'src/assets/images/project_protection_support_1797338956726.jpg',
      partnerId: 1,
      isDemo: true,
    },
    {
      id: 2,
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
      budget: null,
      status: 'Em execução',
      startDate: '2026-02-01',
      endDate: '2026-11-20',
      indicators: 'Número de raparigas acompanhadas e sessões comunitárias realizadas.',
      results: 'Núcleos de apoio escolar activos nas escolas parceiras.',
      imageUrl: 'src/assets/images/project_education_girls_1797338954458.jpg',
      partnerId: 1,
      isDemo: true,
    },
    {
      id: 3,
      title: 'Fórum Comunitário Vozes em Acção (Demonstração)',
      slug: 'forum-comunitario-vozes-demo',
      category: 'Advocacia e Mobilização',
      description:
        'Registo de demonstração: ciclo de diálogos comunitários envolvendo famílias, lideranças locais e jovens na prevenção de casamentos prematuros e violência.',
      objectives: 'Sensibilizar comunidades e construir redes locais de proteção preventiva.',
      location: 'Bairros e Distritos Piloto (Demonstração)',
      targetAudience: 'Comunidade em geral, famílias, lideranças locais',
      responsibleName: 'Rede de Voluntárias ORERA',
      teamSummary: null,
      budget: null,
      status: 'Concluído',
      startDate: '2025-06-01',
      endDate: '2025-12-10',
      indicators: 'Sessões comunitárias realizadas e acordos locais de proteção.',
      results: 'Relatório de impacto comunitário disponível para consulta.',
      imageUrl: 'src/assets/images/news_leadership_forum_1797338957356.jpg',
      partnerId: null,
      isDemo: true,
    },
  ],
  activities: [
    {
      id: 1,
      projectId: 1,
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
      id: 2,
      projectId: 1,
      title: 'Sessão de Segurança Digital e Prevenção ao Assédio (Demonstração)',
      description:
        'Sessão prática de sensibilização para jovens sobre proteção de dados pessoais e resposta a violência online.',
      activityDate: '2026-12-05',
      location: 'Espaço Comunitário ORERA (Demonstração)',
      participantsCount: 28,
      status: 'Realizada',
      isDemo: true,
    },
  ],
  news: [
    {
      id: 1,
      title: 'ORERA Lança Plataforma Digital Integrada e Canal de Socorro Imediato (Demonstração)',
      slug: 'orera-lanca-plataforma-digital-demo',
      category: 'Institucional',
      excerpt:
        'Conteúdo ilustrativo de demonstração: novo ecossistema reúne pedidos de socorro sem registo prévio, gestão de membros, cartão digital e participação comunitária.',
      content:
        'Este artigo demonstra o módulo de notícias do portal público da ORERA.\n\nA nova plataforma digital foi concebida para colocar a proteção contra a violência em primeiro lugar, oferecendo um canal de pedido de socorro imediato onde qualquer pessoa pode descrever a sua situação e deixar um número de contacto telefónico sem precisar de criar conta.',
      coverImage: 'src/assets/images/hero_orera_community_1797338954566.jpg',
      authorName: 'Redação Institucional ORERA (Demo)',
      publishedAt: '2026-12-10',
      status: 'Publicado',
      isDemo: true,
    },
    {
      id: 2,
      title: 'Seminário Juvenil de Liderança e Prevenção Comunitária (Demonstração)',
      slug: 'seminario-juvenil-lideranca-demo',
      category: 'Mobilização',
      excerpt:
        'Conteúdo ilustrativo de demonstração: jovens lideranças reúnem-se para partilhar estratégias locais de prevenção à violência e permanência escolar.',
      content:
        'Este registo exemplifica a publicação de reportagens e comunicados de atividades.',
      coverImage: 'src/assets/images/news_leadership_forum_1797338957356.jpg',
      authorName: 'Coordenação de Comunicação (Demo)',
      publishedAt: '2026-12-02',
      status: 'Publicado',
      isDemo: true,
    },
  ],
  events: [
    {
      id: 1,
      title: 'Encontro Aberto de Acolhimento e Direitos das Raparigas (Demonstração)',
      description:
        'Evento demonstrativo com inscrição online ativa, confirmação automática e controlo de lotação.',
      category: 'Mobilização Comunitária',
      eventDate: '2027-01-22',
      eventTime: '09:30',
      location: 'Auditório Comunitário (Demonstração)',
      maxParticipants: 60,
      status: 'Publicado',
      imageUrl: 'src/assets/images/news_leadership_forum_1797338957356.jpg',
      registeredCount: 0,
      isDemo: true,
    },
    {
      id: 2,
      title: 'Encontro de Orientação de Voluntárias de Escuta Segura (Demonstração)',
      description:
        'Sessão de alinhamento sobre protocolos de acolhimento humanizado, confidencialidade e proteção de menores.',
      category: 'Voluntariado',
      eventDate: '2027-02-06',
      eventTime: '14:00',
      location: 'Centro ORERA / Online (Demonstração)',
      maxParticipants: 35,
      status: 'Publicado',
      imageUrl: 'src/assets/images/project_protection_support_1797338956726.jpg',
      registeredCount: 0,
      isDemo: true,
    },
  ],
  partners: [],
  gallery: [
    {
      id: 1,
      title: 'Sessão de Trabalho Colaborativo de Jovens (Demonstração)',
      album: 'Vida Associativa',
      category: 'Liderança',
      mediaType: 'image',
      mediaUrl: 'src/assets/images/hero_orera_community_1797338954566.jpg',
      caption: 'Imagem ilustrativa de demonstração com autorização de uso.',
      hasConsent: true,
      isDemo: true,
    },
    {
      id: 2,
      title: 'Mentoria Escolar e Apoio Comunitário (Demonstração)',
      album: 'Educação',
      category: 'Educação',
      mediaType: 'image',
      mediaUrl: 'src/assets/images/project_education_girls_1797338954458.jpg',
      caption: 'Imagem ilustrativa de demonstração com consentimento verificado.',
      hasConsent: true,
      isDemo: true,
    },
    {
      id: 3,
      title: 'Atendimento e Escuta Confidencial (Demonstração)',
      album: 'Proteção',
      category: 'Acolhimento',
      mediaType: 'image',
      mediaUrl: 'src/assets/images/project_protection_support_1797338956726.jpg',
      caption: 'Ambiente seguro para aconselhamento e apoio psicossocial (demonstração).',
      hasConsent: true,
      isDemo: true,
    },
    {
      id: 4,
      title: 'Fórum Cívico da Juventude (Demonstração)',
      album: 'Eventos',
      category: 'Advocacia',
      mediaType: 'image',
      mediaUrl: 'src/assets/images/news_leadership_forum_1797338957356.jpg',
      caption: 'Intervenção comunitária sobre igualdade e participação cívica (demonstração).',
      hasConsent: true,
      isDemo: true,
    },
  ],
  documents: [
    {
      id: 1,
      title: 'Política de Proteção, Confidencialidade e Salvaguarda de Menores (Modelo Base)',
      category: 'Política',
      description:
        'Diretrizes obrigatórias de sigilo no tratamento de pedidos de socorro, proteção de menores e consentimento fotográfico.',
      visibility: 'publico',
      fileUrl: null,
      contentSummary:
        'Estabelece acesso restrito a denúncias, consentimento obrigatório para imagens e proteção de dados pessoais de menores.',
      isDemo: true,
    },
  ],
  announcements: [
    {
      id: 1,
      title: 'Canal de Pedidos de Socorro Activo na Plataforma',
      content:
        'Lembramos a todas as equipas e membras que o botão de Pedido de Socorro está visível em todo o portal para resposta imediata a situações de violência, sem necessidade de registo.',
      audience: 'todos',
      priority: 'alta',
      createdAt: '2026-12-15T00:00:00.000Z',
    },
  ],
};
