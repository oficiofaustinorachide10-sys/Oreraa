import { GoogleGenAI } from '@google/genai';

function createAiClient(): GoogleGenAI | null {
  const apiKey = process.env['GEMINI_API_KEY']?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface AdminAiContextSnapshot {
  kpis: Record<string, number>;
  recentAuditLogs: Array<{
    actorEmail: string;
    actorRole: string;
    action: string;
    entityType: string;
    details: string | null;
    createdAt: string;
  }>;
  recentEmailFailures: Array<{
    recipientEmail: string;
    status: string;
    errorMessage: string | null;
    createdAt: string;
  }>;
  openModerationCases: Array<{
    id: number;
    aiStatus: string;
    aiRiskScore: number;
    aiAnalysis: string;
    appealText: string | null;
    appealStatus: string | null;
  }>;
  pendingCandidatesCount: number;
  openSosCount: number;
}

export interface OreraAiAssistantResult {
  answer: string;
  justification: string;
  alerts: string[];
  modelUsed: string;
}

export async function askOreraAdminAssistant(params: {
  prompt: string;
  mode: 'assistant' | 'insights' | 'alerts' | 'report';
  contextSnapshot: AdminAiContextSnapshot;
}): Promise<OreraAiAssistantResult> {
  const ai = createAiClient();
  if (!ai) {
    throw new Error(
      'A inteligência artificial ORERA AI requer a chave GEMINI_API_KEY configurada nas definições secretas do servidor.',
    );
  }

  const systemInstruction = `És a ORERA AI — Assistente Administrativa Exclusiva da Associação Rede de Raparigas em Acção (ORERA).
Responde SEMPRE em Português europeu/moçambicano institucional, com clareza, rigor, empatia e responsabilidade.

REGRAS CRÍTICAS INVIOLÁVEIS:
1. NUNCA inventes estatísticas, utilizadores, empresas, valores, e-mails ou factos. Usa EXCLUSIVAMENTE os números e registos reais fornecidos no JSON de contexto. Se algo estiver a zero ou não constar do contexto, diz explicitamente que está vazio ou sem registos.
2. Explica sempre a justificação por trás de cada alerta, recomendação ou prioridade.
3. NUNCA executes nem instruas eliminação definitiva de dados, nem banimentos permanentes automáticos sem revisão humana do administrador.
4. Protege estritamente a confidencialidade de pedidos SOS: nunca peças nem exponhas descrições clínicas ou dados sensíveis desnecessários.
5. Devolve JSON válido respeitando o esquema pedido.`;

  const userInput = `Modo solicitado: ${params.mode}
Pergunta / instrução do Administrador: ${params.prompt}

Contexto REAL da base de dados ORERA neste instante (JSON):
${JSON.stringify(params.contextSnapshot, null, 2)}`;

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: userInput,
    system_instruction: systemInstruction,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          answer: { type: 'string' },
          justification: { type: 'string' },
          alerts: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: ['answer', 'justification', 'alerts'],
      },
    },
  });

  const rawText = interaction.output_text || '{}';
  try {
    const parsed = JSON.parse(rawText) as {
      answer?: string;
      justification?: string;
      alerts?: string[];
    };
    return {
      answer: parsed.answer || rawText,
      justification:
        parsed.justification ||
        'Análise gerada exclusivamente a partir do resumo real da base de dados ORERA.',
      alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
      modelUsed: 'gemini-4-hydrogen',
    };
  } catch {
    return {
      answer: rawText,
      justification:
        'Análise gerada exclusivamente a partir do resumo real da base de dados ORERA.',
      alerts: [],
      modelUsed: 'gemini-4-hydrogen',
    };
  }
}

export interface ChatModerationResult {
  status: 'Normal' | 'Necessita de análise' | 'Denunciado' | 'Em revisão' | 'Violação confirmada';
  riskScore: number;
  isSosOrHelp: boolean;
  reason: string;
  recommendedAction: string;
}

const SENSITIVE_TRIGGER_RE =
  /\b(idiota|estupida|burra|cala-te|matar|ameaca|ameaça|agredir|violencia|violência|abuso|bater|odiar|lixo|vergonha|inutil|inútil|socorro|ajuda)\b/i;

export function shouldRunContextualModeration(content: string, isReport = false): boolean {
  if (isReport) return true;
  return SENSITIVE_TRIGGER_RE.test(content);
}

export async function analyzeChatModerationContext(params: {
  content: string;
  recentMessages: string[];
  reporterReason?: string;
}): Promise<ChatModerationResult> {
  const ai = createAiClient();

  if (!ai) {
    if (params.reporterReason) {
      return {
        status: 'Denunciado',
        riskScore: 45,
        isSosOrHelp: false,
        reason: `Denúncia registada por utilizador (${params.reporterReason}). Aguarda revisão humana do administrador.`,
        recommendedAction: 'Revisão humana antes de qualquer medida disciplinar.',
      };
    }
    return {
      status: 'Normal',
      riskScore: 0,
      isSosOrHelp: false,
      reason: 'Sem sinais de abuso que exijam intervenção automática.',
      recommendedAction: 'Nenhuma acção necessária.',
    };
  }

  const systemInstruction = `És o módulo de Moderação Contextual da plataforma ORERA (Associação Rede de Raparigas em Acção).
Avalias mensagens de grupos privados de membras considerando o CONTEXTO COMPLETO da conversa.

REGRAS ESSENCIAIS:
1. NUNCA penalizes palavras isoladas fora de contexto.
2. NUNCA classifiques como violação:
   - Pedidos de ajuda, relatos de violência ou socorro (isSosOrHelp = true -> estado "Normal" e recomenda apoio).
   - Discussões educativas, preventivas, jurídicas ou sobre direitos humanos.
   - Expressões coloquiais, humor amistoso ou sentido figurado sem ataque a ninguém.
3. Só considera "Necessita de análise" ou "Em revisão" quando houver ataque pessoal directo, assédio persistente, intimidação, ameaça real ou exposição indevida de dados privados.
4. NUNCA recomendes bloqueio automático definitivo nem bloqueio de contas Gmail — recomenda sempre verificação humana e medidas proporcionais (orientação educativa, aviso, ocultação temporária).
5. Devolve apenas JSON válido no esquema pedido.`;

  const input = `Mensagem em análise:
"${params.content}"

Contexto recente do grupo:
${params.recentMessages.length > 0 ? params.recentMessages.map((m, idx) => `${idx + 1}. ${m}`).join('\n') : '(Sem mensagens anteriores)'}

${params.reporterReason ? `Motivo da denúncia reportada: ${params.reporterReason}` : 'Triagem preventiva contextual (sem denúncia manual).'}`;

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input,
      system_instruction: systemInstruction,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            status: {
              type: 'string',
              enum: ['Normal', 'Necessita de análise', 'Denunciado', 'Em revisão', 'Violação confirmada'],
            },
            riskScore: { type: 'integer' },
            isSosOrHelp: { type: 'boolean' },
            reason: { type: 'string' },
            recommendedAction: { type: 'string' },
          },
          required: ['status', 'riskScore', 'isSosOrHelp', 'reason', 'recommendedAction'],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text || '{}') as Partial<ChatModerationResult>;
    const isSos = Boolean(parsed.isSosOrHelp);
    const normalizedStatus: ChatModerationResult['status'] = isSos
      ? 'Normal'
      : parsed.status &&
          ['Normal', 'Necessita de análise', 'Denunciado', 'Em revisão', 'Violação confirmada'].includes(
            parsed.status,
          )
        ? parsed.status
        : params.reporterReason
          ? 'Em revisão'
          : 'Normal';

    return {
      status: normalizedStatus,
      riskScore: Math.max(0, Math.min(100, Number(parsed.riskScore ?? 0))),
      isSosOrHelp: isSos,
      reason:
        parsed.reason ||
        'Análise contextual concluída pela ORERA AI para apoiar a decisão humana.',
      recommendedAction:
        parsed.recommendedAction || 'Revisão pelo administrador caso se justifique.',
    };
  } catch (err) {
    console.warn('Contextual moderation fallback:', err);
    return {
      status: params.reporterReason ? 'Em revisão' : 'Normal',
      riskScore: params.reporterReason ? 40 : 0,
      isSosOrHelp: false,
      reason: params.reporterReason
        ? `Denúncia encaminhada para revisão humana (${params.reporterReason}).`
        : 'Mensagem mantida como normal.',
      recommendedAction: 'Revisão humana do administrador.',
    };
  }
}
