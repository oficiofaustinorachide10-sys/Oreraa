import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Bot,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  FolderKanban,
  HeartHandshake,
  History,
  Image as ImageIcon,
  Lock,
  LogOut,
  Mail,
  MessageCircleWarning,
  MessageSquare,
  Newspaper,
  Printer,
  RefreshCw,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Upload,
  User,
  UserCheck,
  Users,
  UsersRound,
  X,
  XCircle,
} from 'lucide-react';
import { getCurrentAuthUser, logOut } from '../lib/authClient';
import { resolveAssetUrl } from '../lib/assets';
import {
  deleteSupabaseComment,
  saveSupabaseProfileDetails,
} from '../lib/supabaseData';
import {
  buildExceptionDiagnostic,
  createSupabaseBanner,
  createSupabasePublication,
  formatDiagnosticText,
  subscribePublicationsAndBannersRealtime,
  updateSupabaseBanner,
  uploadMediaToSupabaseStorage,
  type DiagnosticInfo,
} from '../lib/supabaseMedia';
import {
  createActivitySupabase,
  createAnnouncementSupabase,
  createChatGroupSupabase,
  createDocumentSupabase,
  createEventSupabase,
  createGalleryItemSupabase,
  createNewsSupabase,
  createProjectSupabase,
  createResponsibleEntitySupabase,
  createSupportingCompanySupabase,
  decideModerationCaseSupabase,
  deleteResponsibleEntitySupabase,
  deleteSupportingCompanySupabase,
  deleteUniversalEntitySupabase,
  exportAdminCsvSupabase,
  loadAllAdminDataSupabase,
  loadEventRegistrationsSupabase,
  saveOrganizationSettingsSupabase,
  toggleResponsibleEntitySupabase,
  toggleSupportingCompanySupabase,
  updateEventStatusSupabase,
  updateMemberCardStatusSupabase,
  updateMembershipStatusSupabase,
  updateSosRequestSupabase,
  updateUserRoleSupabase,
} from '../lib/supabaseService';
import { DevicePhotoPicker, type SelectedPhotoPayload } from './DevicePhotoPicker';
import type {
  AiAuditLogItem,
  ChatGroupItem,
  ContentRevisionItem,
  EmailLogItem,
  HeroSlideItem,
  ModerationCaseItem,
  OrganizationSettings,
  PublicBootstrapData,
  ResponsibleEntity,
  SessionData,
  SupportConfig,
  SupportingCompany,
} from '../types/orera';
import type { WorkspaceArea } from './Header';

type AdminTab =
  // DASHBOARD
  | 'overview'
  | 'admin_profile'
  | 'kpis'
  | 'recent'
  // MONITORIZAÇÃO
  | 'mon_publications'
  | 'mon_comments'
  | 'mon_stars'
  | 'mon_members'
  | 'mon_revisions'
  | 'mon_audit'
  // ORERA AI
  | 'ai_assistant'
  | 'ai_insights'
  | 'ai_alerts'
  | 'ai_reports'
  // COMUNIDADE
  | 'comm_groups'
  | 'comm_messages'
  | 'comm_reports'
  | 'comm_moderation'
  // CONTEÚDOS
  | 'quick_publish'
  | 'news'
  | 'projects'
  | 'events'
  | 'gallery'
  | 'carousel'
  | 'documents'
  // GESTÃO INSTITUCIONAL
  | 'candidates'
  | 'members'
  | 'companies'
  | 'entities'
  | 'activities'
  | 'sos'
  | 'support_page'
  // CONFIGURAÇÕES
  | 'users'
  | 'rbac'
  | 'notifications_comms'
  | 'emails'
  | 'security'
  | 'settings';

type AdminRoute =
  | { view: 'hub' }
  | { view: 'group'; groupTitle: string }
  | { view: 'tab'; tab: AdminTab; groupTitle?: string };

const ADMIN_GROUP_DESCRIPTIONS: Record<string, string> = {
  DASHBOARD: 'Visão geral da plataforma, perfil do administrador, indicadores e actividade recente.',
  MONITORIZAÇÃO: 'Acompanhamento de publicações, comentários, avaliações por estrelas, membros e auditoria.',
  'ORERA AI': 'Assistente inteligente, análises operacionais, alertas e relatórios administrativos.',
  COMUNIDADE: 'Gestão de grupos privados, conversas, denúncias e moderação humana.',
  CONTEÚDOS: 'Publicação rápida, notícias, projectos, eventos, galeria, banner principal e documentos.',
  'GESTÃO INSTITUCIONAL': 'Candidatos, membros e cartões, empresas apoiantes, entidades, actividades e pedidos SOS.',
  CONFIGURAÇÕES: 'Utilizadores, permissões, notificações, e-mails automáticos, segurança e definições gerais.',
};

interface AdminOverview {
  kpis: {
    totalMembers: number;
    pendingMembers: number;
    totalPartners: number;
    pendingPartners: number;
    activeProjects: number;
    completedProjects: number;
    totalEvents: number;
    totalRegistrations: number;
    totalNews: number;
    openSosCount: number;
    unreadContacts: number;
  };
  charts: {
    projectsByStatus: Array<{ label: string; value: number }>;
    sosByStatus: Array<{ label: string; value: number }>;
  };
}

interface SosRecord {
  id: number;
  referenceCode: string;
  urgency: string;
  reporterName: string | null;
  phone: string;
  location: string | null;
  violenceType: string;
  description: string;
  status: string;
  assignedTo: string | null;
  confidentialNotes: string | null;
  createdAt: string;
}

interface MemberAdminRow {
  membershipId: number;
  userId: number;
  userUid?: string;
  displayName: string;
  email: string;
  phone: string | null;
  avatarUrl?: string | null;
  province?: string | null;
  district?: string | null;
  bio?: string | null;
  photoConsent?: boolean;
  isMinor?: boolean;
  guardianConsent?: boolean;
  role: string;
  memberType: string;
  status: string;
  motivation: string | null;
  skills?: string | null;
  createdAt?: string;
  cardNumber: string | null;
  cardStatus: string | null;
  cardExpiresAt?: string | null;
}

interface MonitoringPayload {
  users: Array<{
    id: number;
    displayName: string;
    email: string;
    role: string;
    profileCompleted: boolean;
    notificationPermissionStatus: string;
    welcomeEmailSent: boolean;
    chatRestrictedUntil: string | null;
    createdAt: string;
  }>;
  publications: {
    news: Array<{
      id: number;
      title: string;
      category: string;
      authorName?: string;
      publishedAt: string;
      status: string;
      sourceTable?: 'news' | 'publications';
      createdAt?: string;
    }>;
    projects: Array<{
      id: number;
      title: string;
      category: string;
      status: string;
      location: string;
      responsibleName?: string;
      createdAt?: string;
    }>;
    events: Array<{
      id: number;
      title: string;
      eventDate: string;
      status: string;
      location: string;
      createdAt?: string;
    }>;
    activities?: Array<{
      id: number;
      title: string;
      activityDate: string;
      location: string;
      status: string;
      createdAt?: string;
    }>;
    announcements?: Array<{
      id: number;
      title: string;
      audience: string;
      createdAt?: string;
    }>;
    gallery?: Array<{
      id: number;
      title: string;
      album: string;
      category: string;
      createdAt?: string;
    }>;
    views: Array<{ entityType: string; entityId: number; viewsCount: number }>;
  };
  comments: Array<{
    id: number;
    entityType: string;
    entityId: number;
    authorName: string;
    content: string;
    status?: string;
    editedAt?: string | null;
    createdAt: string;
  }>;
  stars: Array<{
    id: number;
    entityType: string;
    entityId: number;
    userId: number;
    userName: string;
    userEmail: string;
    rating: number;
    updatedAt: string;
  }>;
  revisions: ContentRevisionItem[];
  auditLogs: Array<{
    id: number;
    actorEmail: string;
    actorRole: string;
    action: string;
    entityType: string;
    details: string | null;
    createdAt: string;
  }>;
}

interface ModerationPayload {
  cases: ModerationCaseItem[];
  reports: Array<{
    id: number;
    messageId: number;
    reporterId: number;
    reporterName: string;
    messageContent: string;
    reason: string;
    status: string;
    createdAt: string;
  }>;
  groups: ChatGroupItem[];
  recentMessages: Array<{
    id: number;
    groupId: number;
    senderId: number;
    senderName: string;
    content: string;
    moderationStatus: string;
    isHidden: boolean;
    createdAt: string;
  }>;
}

interface AiInsightsPayload {
  snapshot: {
    kpis: Record<string, number>;
    pendingCandidatesCount: number;
    openSosCount: number;
    recentEmailFailures: Array<{ recipientEmail: string; errorMessage: string | null; createdAt: string }>;
    openModerationCases: Array<{
      id: number;
      aiStatus: string;
      aiRiskScore: number;
      aiAnalysis: string;
      appealText: string | null;
    }>;
  };
  aiLogs: AiAuditLogItem[];
}

async function compressImageFile(file: File, maxW = 1600, maxH = 900): Promise<string> {
  const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (!allowed.includes(file.type.toLowerCase())) {
    throw new Error('Formato inválido. Carregue uma imagem JPEG, PNG ou WebP.');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('A imagem excede 8MB. Seleccione um ficheiro mais pequeno.');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        const ratio = Math.min(maxW / width, maxH / height, 1);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Não foi possível processar a imagem.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => reject(new Error('Erro ao abrir a imagem.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Erro ao ler o ficheiro.'));
    reader.readAsDataURL(file);
  });
}

interface AdminUserRow {
  id: number;
  uid?: string;
  displayName: string;
  email: string;
  role: string;
  province?: string | null;
  profileCompleted?: boolean;
  createdAt: string;
}

interface AdminWorkspaceProps {
  session: SessionData;
  publicData: PublicBootstrapData;
  onSelectArea: (area: WorkspaceArea) => void;
  onRefreshPublic: () => Promise<void>;
  onSessionRefresh?: () => Promise<void>;
}

const ASSIGNABLE_RBAC_ROLES = [
  'visitante',
  'membro',
  'voluntario',
  'coordenador',
  'editor',
];

const DEFAULT_SUPPORT_CONFIG: SupportConfig = {
  title: 'Apoiar a ORERA',
  subtitle:
    'Qualquer apoio institucional, material, técnico ou voluntário contribui para ampliar a protecção, educação e dignidade das raparigas e jovens mulheres.',
  institutionalText:
    'Empresas e organizações podem estabelecer acordos de responsabilidade social, bolsas de formação e co-financiamento de programas comunitários.',
  materialText:
    'Recepção organizada de material escolar, kits de higiene menstrual, equipamento informático e livros para núcleos comunitários.',
  technicalText:
    'Mentoria profissional, formações jurídicas, psicossociais, digitais e capacitação de jovens líderes.',
  volunteerEnabled: true,
  volunteerText:
    'A adesão como voluntária está sujeita a candidatura, alinhamento com os princípios da ORERA e aprovação pela administração.',
  contactNote:
    'Para formalizar apoios ou agendar reuniões, utilize exclusivamente o correio electrónico e telefone oficiais da ORERA.',
};

interface FeedbackState {
  kind: 'success' | 'error' | 'warning';
  text: string;
  diagnostic?: DiagnosticInfo;
  warningText?: string;
}

const DiagnosticFeedbackBox: React.FC<{ feedback: FeedbackState }> = ({ feedback }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const parts: string[] = [feedback.text];
    if (feedback.warningText) parts.push(`Aviso Storage: ${feedback.warningText}`);
    if (feedback.diagnostic) parts.push(formatDiagnosticText(feedback.diagnostic));
    try {
      await navigator.clipboard.writeText(parts.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable in restricted iframe
    }
  };

  if (feedback.kind === 'success') {
    return (
      <div className="space-y-2">
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800"
        >
          {feedback.text}
        </div>
        {(feedback.warningText || feedback.diagnostic) && (
          <div
            role="alert"
            className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 space-y-2"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
                <p className="font-semibold break-words">
                  {feedback.warningText || 'Aviso ao enviar imagem para o armazenamento Supabase (bucket Midia).'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100 shrink-0"
              >
                <Copy className="h-3 w-3" aria-hidden="true" />
                {copied ? 'Copiado' : 'Copiar'}
              </button>
            </div>
            {feedback.diagnostic && (
              <pre className="whitespace-pre-wrap break-words rounded-lg border border-amber-200 bg-white/80 p-2.5 font-mono text-[11px] leading-relaxed text-amber-950">
                {formatDiagnosticText(feedback.diagnostic)}
              </pre>
            )}
          </div>
        )}
      </div>
    );
  }

  const isWarn = feedback.kind === 'warning';
  return (
    <div
      role="alert"
      className={`rounded-xl border px-4 py-3 text-xs space-y-2 ${
        isWarn
          ? 'border-amber-300 bg-amber-50 text-amber-950'
          : 'border-rose-300 bg-rose-50 text-rose-950'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <AlertTriangle
            className={`h-4 w-4 shrink-0 mt-0.5 ${isWarn ? 'text-amber-700' : 'text-rose-700'}`}
            aria-hidden="true"
          />
          <p className="font-bold break-words">{feedback.text}</p>
        </div>
        {(feedback.diagnostic || feedback.warningText) && (
          <button
            type="button"
            onClick={handleCopy}
            className={`inline-flex items-center gap-1 rounded-lg border bg-white px-2.5 py-1 text-[11px] font-bold shrink-0 ${
              isWarn
                ? 'border-amber-300 text-amber-900 hover:bg-amber-100'
                : 'border-rose-300 text-rose-900 hover:bg-rose-100'
            }`}
          >
            <Copy className="h-3 w-3" aria-hidden="true" />
            {copied ? 'Copiado' : 'Copiar diagnóstico'}
          </button>
        )}
      </div>
      {feedback.warningText && (
        <p className="break-words text-[11px] opacity-90">{feedback.warningText}</p>
      )}
      {feedback.diagnostic && (
        <pre
          className={`whitespace-pre-wrap break-words rounded-lg border bg-white/90 p-2.5 font-mono text-[11px] leading-relaxed ${
            isWarn ? 'border-amber-200 text-amber-950' : 'border-rose-200 text-rose-950'
          }`}
        >
          {formatDiagnosticText(feedback.diagnostic)}
        </pre>
      )}
    </div>
  );
};

export const AdminWorkspace: React.FC<AdminWorkspaceProps> = ({
  session,
  publicData,
  onSelectArea,
  onRefreshPublic,
  onSessionRefresh,
}) => {
  const isSuperAdmin = session.user.role === 'superadministrador';
  const [route, setRoute] = useState<AdminRoute>({ view: 'hub' });
  const [navHistory, setNavHistory] = useState<AdminRoute[]>([]);
  const tab: AdminTab = route.view === 'tab' ? route.tab : 'overview';
  const [nowTick, setNowTick] = useState<Date>(() => new Date());
  const [adminProfileName, setAdminProfileName] = useState(session.user.displayName);
  const [adminProfilePhone, setAdminProfilePhone] = useState(session.user.phone ?? '');
  const [adminProfileProvince, setAdminProfileProvince] = useState(session.user.province ?? '');
  const [adminProfileBio, setAdminProfileBio] = useState(session.user.bio ?? '');
  const [adminProfileAvatar, setAdminProfileAvatar] = useState(session.user.avatarUrl ?? '');
  const [adminProfileSaving, setAdminProfileSaving] = useState(false);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [sosList, setSosList] = useState<SosRecord[]>([]);
  const [membersList, setMembersList] = useState<MemberAdminRow[]>([]);
  const [selectedCandidate, setSelectedCandidate] = useState<MemberAdminRow | null>(null);
  const [candidateSaving, setCandidateSaving] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');

  const [heroSlides, setHeroSlides] = useState<HeroSlideItem[]>(publicData.heroSlides ?? []);
  const [slideMode, setSlideMode] = useState<'photo' | 'text' | 'text_photo'>('text_photo');
  const [slideAlt, setSlideAlt] = useState('');
  const [slideCaption, setSlideCaption] = useState('');
  const [slideFileData, setSlideFileData] = useState('');
  const [slideFilePayload, setSlideFilePayload] = useState<SelectedPhotoPayload | null>(null);
  const [slideUploading, setSlideUploading] = useState(false);
  const [slideFeedback, setSlideFeedback] = useState<FeedbackState | null>(null);

  const [editingSlideId, setEditingSlideId] = useState<number | null>(null);
  const [editSlideAlt, setEditSlideAlt] = useState('');
  const [editSlideCaption, setEditSlideCaption] = useState('');
  const [editSlideImageData, setEditSlideImageData] = useState('');
  const [editSlideFilePayload, setEditSlideFilePayload] = useState<SelectedPhotoPayload | null>(null);
  const [editSlideSaving, setEditSlideSaving] = useState(false);

  // Superadmin 3-Mode Quick Publisher State
  const [pubMode, setPubMode] = useState<'text' | 'photo' | 'text_photo'>('text_photo');
  const [pubTitle, setPubTitle] = useState('');
  const [pubCategory, setPubCategory] = useState('Comunidade');
  const [pubText, setPubText] = useState('');
  const [pubImageData, setPubImageData] = useState('');
  const [pubFilePayload, setPubFilePayload] = useState<SelectedPhotoPayload | null>(null);
  const [pubSubmitting, setPubSubmitting] = useState(false);
  const [pubFeedback, setPubFeedback] = useState<FeedbackState | null>(null);
  const [contentBusy, setContentBusy] = useState(false);

  // Styled Confirmation Modal for Deleting ANY Publication (Superadmin exclusive)
  const [deleteTarget, setDeleteTarget] = useState<{
    entityType: 'news' | 'project' | 'event' | 'activity' | 'announcement' | 'gallery' | 'hero_slide';
    id: number;
    title: string;
    meta: string;
    sourceTable?: 'news' | 'publications';
  } | null>(null);
  const [deletingPub, setDeletingPub] = useState(false);
  const [adminLoading, setAdminLoading] = useState(false);

  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [monitoring, setMonitoring] = useState<MonitoringPayload | null>(null);
  const [moderation, setModeration] = useState<ModerationPayload | null>(null);
  const [emailLogs, setEmailLogs] = useState<EmailLogItem[]>([]);
  const [companiesList, setCompaniesList] = useState<SupportingCompany[]>([]);
  const [entitiesList, setEntitiesList] = useState<ResponsibleEntity[]>([]);
  const [aiInsights, setAiInsights] = useState<AiInsightsPayload | null>(null);

  const [comms, setComms] = useState<{
    contacts: Array<{ id: number; name: string; email: string; subject: string; message: string; status: string }>;
    suggestions: Array<{ id: number; category: string; title: string; description: string; status: string }>;
    internalMessages: Array<{ id: number; subject: string; body: string; senderName: string; senderEmail: string }>;
    auditLogs: Array<{ id: number; actorEmail: string; actorRole: string; action: string; entityType: string; details: string | null; createdAt: string }>;
  } | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorDiag, setErrorDiag] = useState<DiagnosticInfo | null>(null);
  const [newsFeedback, setNewsFeedback] = useState<FeedbackState | null>(null);
  const [projFeedback, setProjFeedback] = useState<FeedbackState | null>(null);
  const [evFeedback, setEvFeedback] = useState<FeedbackState | null>(null);
  const [galFeedback, setGalFeedback] = useState<FeedbackState | null>(null);

  // SOS triage drawer
  const [editingSos, setEditingSos] = useState<SosRecord | null>(null);
  const [sosStatus, setSosStatus] = useState('Em Contacto');
  const [sosAssigned, setSosAssigned] = useState('');
  const [sosNotes, setSosNotes] = useState('');

  // Projects / News / Announcements / Documents / Gallery / Activities / Events forms
  const [projTitle, setProjTitle] = useState('');
  const [projCat, setProjCat] = useState('Proteção e Acolhimento');
  const [projLocation, setProjLocation] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projObj, setProjObj] = useState('');
  const [projStatus, setProjStatus] = useState('Planeado');
  const [projImageData, setProjImageData] = useState('');
  const [projFilePayload, setProjFilePayload] = useState<SelectedPhotoPayload | null>(null);

  const [newsTitle, setNewsTitle] = useState('');
  const [newsCat, setNewsCat] = useState('Institucional');
  const [newsExcerpt, setNewsExcerpt] = useState('');
  const [newsContent, setNewsContent] = useState('');
  const [newsCoverData, setNewsCoverData] = useState('');
  const [newsFilePayload, setNewsFilePayload] = useState<SelectedPhotoPayload | null>(null);

  const [annTitle, setAnnTitle] = useState('');
  const [annContent, setAnnContent] = useState('');
  const [annAudience, setAnnAudience] = useState('todos');

  const [docTitle, setDocTitle] = useState('');
  const [docCat, setDocCat] = useState('Relatório');
  const [docVis, setDocVis] = useState('publico');
  const [docDesc, setDocDesc] = useState('');

  const [galTitle, setGalTitle] = useState('');
  const [galAlbum, setGalAlbum] = useState('Acções Comunitárias');
  const [galCat, setGalCat] = useState('Comunidade');
  const [galUrl, setGalUrl] = useState('');
  const [galFilePayload, setGalFilePayload] = useState<SelectedPhotoPayload | null>(null);
  const [galCaption, setGalCaption] = useState('');

  const [actTitle, setActTitle] = useState('');
  const [actDate, setActDate] = useState('');
  const [actLoc, setActLoc] = useState('');
  const [actPart, setActPart] = useState('25');
  const [actDesc, setActDesc] = useState('');

  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState('');
  const [evTime, setEvTime] = useState('10:00');
  const [evLoc, setEvLoc] = useState('');
  const [evMax, setEvMax] = useState('');
  const [evDesc, setEvDesc] = useState('');
  const [evImageData, setEvImageData] = useState('');
  const [evFilePayload, setEvFilePayload] = useState<SelectedPhotoPayload | null>(null);
  const [eventRegs, setEventRegs] = useState<{
    eventId: number;
    rows: Array<{ id: number; participantName: string; participantEmail: string; participantPhone: string | null }>;
  } | null>(null);

  // Supporting Company form
  const [coName, setCoName] = useState('');
  const [coType, setCoType] = useState('Apoio Institucional');
  const [coWebsite, setCoWebsite] = useState('');
  const [coLogoUrl, setCoLogoUrl] = useState('');
  const [coDesc, setCoDesc] = useState('');

  // Responsible Entity form
  const [entName, setEntName] = useState('');
  const [entRole, setEntRole] = useState('');
  const [entArea, setEntArea] = useState('');
  const [entOrder, setEntOrder] = useState('1');
  const [entPhotoUrl, setEntPhotoUrl] = useState('');
  const [entBio, setEntBio] = useState('');

  // ORERA AI Assistant state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiHistory, setAiHistory] = useState<
    Array<{
      mode: string;
      prompt: string;
      answer: string;
      justification: string;
      recommendedActions: string[];
    }>
  >([]);

  // Moderation human decision note
  const [modDecisionNotes, setModDecisionNotes] = useState<Record<number, string>>({});
  const [modRestrictDays, setModRestrictDays] = useState<Record<number, number>>({});

  // Community new group form
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');

  // Institutional settings + Support Config form
  const [settingsForm, setSettingsForm] = useState<OrganizationSettings | null>(publicData.settings);
  const [supportForm, setSupportForm] = useState<SupportConfig>(
    publicData.supportConfig ?? publicData.settings?.supportConfigJson ?? DEFAULT_SUPPORT_CONFIG,
  );

  useEffect(() => {
    setSettingsForm(publicData.settings);
    if (publicData.supportConfig ?? publicData.settings?.supportConfigJson) {
      setSupportForm(
        publicData.supportConfig ?? publicData.settings?.supportConfigJson ?? DEFAULT_SUPPORT_CONFIG,
      );
    }
  }, [publicData.settings, publicData.supportConfig]);

  const showSuccess = (msg: string) => {
    setErrorMsg(null);
    setErrorDiag(null);
    setNotice(msg);
    setTimeout(() => setNotice(null), 4500);
  };

  const setDetailedError = (msg: string, diag?: DiagnosticInfo | null) => {
    setErrorMsg(msg);
    setErrorDiag(diag ?? null);
  };

  const loadAllAdmin = async () => {
    setAdminLoading(true);
    try {
      const res = await loadAllAdminDataSupabase(memberSearch);
      if (!res.ok || !res.data) {
        setDetailedError(
          res.error || 'Erro ao carregar dados do painel administrativo no Supabase.',
          res.diagnostic ?? null,
        );
        return;
      }

      setOverview(res.data.overview);
      setSosList(res.data.sosList);
      setMembersList(res.data.membersList);
      setUsersList(res.data.usersList);
      setComms(res.data.comms);
      setHeroSlides(res.data.heroSlides);
      setMonitoring(res.data.monitoring);
      setModeration(res.data.moderation);
      setEmailLogs(res.data.emailLogs);
      setCompaniesList(res.data.companiesList);
      setEntitiesList(res.data.entitiesList);

      // Compute local live insights snapshot directly from Supabase data (no private server keys needed)
      const recentEmailFailures = res.data.emailLogs
        .filter((e) => e.status === 'falhou' || Boolean(e.errorMessage))
        .slice(0, 5)
        .map((e) => ({
          recipientEmail: e.recipientEmail,
          errorMessage: e.errorMessage,
          createdAt: e.createdAt,
        }));
      const openModerationCases = res.data.moderation.cases
        .filter((c) => ['Necessita de análise', 'Denunciado', 'Em revisão'].includes(c.aiStatus))
        .slice(0, 10)
        .map((c) => ({
          id: c.id,
          aiStatus: c.aiStatus,
          aiRiskScore: c.aiRiskScore,
          aiAnalysis: c.aiAnalysis || '',
          appealText: c.appealText ?? null,
        }));
      setAiInsights({
        snapshot: {
          kpis: { ...res.data.overview.kpis },
          pendingCandidatesCount: res.data.overview.kpis.pendingMembers,
          openSosCount: res.data.overview.kpis.openSosCount,
          recentEmailFailures,
          openModerationCases,
        },
        aiLogs: [],
      });

      if (res.warnings && res.warnings.length > 0) {
        const first = res.warnings[0];
        setDetailedError(
          `Algumas tabelas do Supabase ainda não estão acessíveis (${res.warnings.length} aviso(s)). Execute as migrações SQL 001–006 no Supabase SQL Editor.`,
          first,
        );
      } else {
        setErrorMsg(null);
        setErrorDiag(null);
      }
    } catch (err) {
      const diag = buildExceptionDiagnostic(
        err,
        'Supabase SDK (AdminWorkspace)',
        'Carregamento do painel administrativo',
        'Erro ao carregar dados do painel administrativo no Supabase.',
      );
      setDetailedError(diag.message, diag);
      console.error('Admin load error:', err);
    } finally {
      setAdminLoading(false);
    }
  };

  useEffect(() => {
    void loadAllAdmin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.view, route.view === 'tab' ? route.tab : '']);

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setAdminProfileName(session.user.displayName);
    setAdminProfilePhone(session.user.phone ?? '');
    setAdminProfileProvince(session.user.province ?? '');
    setAdminProfileBio(session.user.bio ?? '');
    setAdminProfileAvatar(session.user.avatarUrl ?? '');
  }, [
    session.user.avatarUrl,
    session.user.bio,
    session.user.displayName,
    session.user.phone,
    session.user.province,
  ]);

  useEffect(() => {
    const unsub = subscribePublicationsAndBannersRealtime(() => {
      void loadAllAdmin();
      void onRefreshPublic();
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAdminAvatarSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 480, 480);
      setAdminProfileAvatar(dataUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao carregar foto de perfil.');
    }
  };

  const handleSaveAdminProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminProfileSaving(true);
    setErrorMsg(null);
    try {
      const authUser = await getCurrentAuthUser();
      if (!authUser) {
        setErrorMsg('Sessão expirada. Entre novamente com a sua conta Google.');
        return;
      }
      await saveSupabaseProfileDetails(authUser, {
        displayName: adminProfileName.trim(),
        phone: adminProfilePhone.trim(),
        avatarUrl: adminProfileAvatar || undefined,
      });
      await Promise.all([onSessionRefresh?.() ?? Promise.resolve(), loadAllAdmin(), onRefreshPublic()]);
      showSuccess('Perfil do administrador actualizado com sucesso no Supabase.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível guardar o perfil do administrador.');
    } finally {
      setAdminProfileSaving(false);
    }
  };

  const pendingCandidates = useMemo(() => {
    return membersList
      .filter((m) => m.status === 'pendente')
      .slice()
      .sort(
        (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime(),
      );
  }, [membersList]);

  const pendingModerationCount = useMemo(
    () =>
      (moderation?.cases ?? []).filter((c) =>
        ['Necessita de análise', 'Denunciado', 'Em revisão'].includes(c.aiStatus),
      ).length,
    [moderation?.cases],
  );

  // Handlers
  const handleAskOreraAi = async (
    mode: 'assistant' | 'insights' | 'alerts' | 'report',
    customPrompt?: string,
  ) => {
    const promptToSend = (customPrompt ?? aiPrompt).trim();
    if (!promptToSend) return;
    setAiLoading(true);
    setErrorMsg(null);
    try {
      setAiHistory((prev) => [
        {
          mode,
          prompt: promptToSend,
          answer:
            'O assistente ORERA AI requer uma Supabase Edge Function com a chave GEMINI_API_KEY configurada no servidor (por segurança, chaves privadas nunca são expostas no cliente). Os indicadores operacionais abaixo já estão carregados em tempo real directamente do Supabase.',
          justification:
            'Proteção de credenciais: nenhuma chave de API privada está incluída no código frontend.',
          recommendedActions: [
            'Publicar a Edge Function orera-ai no Supabase com GEMINI_API_KEY.',
            'Enquanto isso, consultar os KPIs e filas de moderação actualizados directamente do Supabase.',
          ],
        },
        ...prev,
      ]);
      if (!customPrompt) setAiPrompt('');
    } finally {
      setAiLoading(false);
    }
  };

  const handleModerationDecision = async (
    caseId: number,
    actionTaken:
      | 'arquivar_normal'
      | 'aviso_educativo'
      | 'ocultar_mensagem'
      | 'restringir_chat'
      | 'suspender_membro',
  ) => {
    const res = await decideModerationCaseSupabase(
      caseId,
      actionTaken,
      modDecisionNotes[caseId] || undefined,
    );
    if (!res.ok) {
      setDetailedError(res.error || 'Não foi possível registar a decisão.', res.diagnostic);
      return;
    }
    await loadAllAdmin();
    showSuccess('Decisão humana registada no histórico de moderação no Supabase.');
  };

  const handleResendEmail = async (_logId: number) => {
    setErrorMsg(
      'O reenvio de e-mails (Resend) requer a Supabase Edge Function "send-welcome-email" configurada com RESEND_API_KEY no servidor.',
    );
    setErrorDiag(null);
  };

  const handleSaveSos = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSos) return;
    const res = await updateSosRequestSupabase(editingSos.id, {
      status: sosStatus,
      assignedTo: sosAssigned,
      confidentialNotes: sosNotes,
    });
    if (!res.ok) {
      setDetailedError(res.error || 'Erro ao actualizar registo SOS.', res.diagnostic);
      return;
    }
    setEditingSos(null);
    await loadAllAdmin();
    showSuccess('Registo SOS actualizado com segurança no Supabase.');
  };

  const handleMemberStatus = async (membershipId: number, status: string) => {
    setCandidateSaving(true);
    try {
      const res = await updateMembershipStatusSupabase(membershipId, status);
      if (res.ok) {
        if (selectedCandidate?.membershipId === membershipId) setSelectedCandidate(null);
        await loadAllAdmin();
        showSuccess(
          status === 'aprovado'
            ? 'Membro aprovado no Supabase.'
            : `Estado do membro actualizado para "${status}".`,
        );
      } else {
        setDetailedError(res.error || 'Erro na operação.', res.diagnostic);
      }
    } finally {
      setCandidateSaving(false);
    }
  };

  const handleCardStatusToggle = async (
    membershipId: number,
    currentCardStatus: string | null,
    userUid?: string,
  ) => {
    const memberRow = membersList.find((m) => m.membershipId === membershipId);
    const resolvedUid = userUid || memberRow?.userUid;
    if (!resolvedUid) {
      setErrorMsg('Identificador UUID do utilizador não encontrado para actualizar o cartão.');
      return;
    }
    const nextStatus: 'ativo' | 'inativo' = currentCardStatus === 'ativo' ? 'inativo' : 'ativo';
    const res = await updateMemberCardStatusSupabase(resolvedUid, nextStatus);
    if (res.ok) {
      await loadAllAdmin();
      showSuccess(`Cartão definido como ${nextStatus === 'ativo' ? 'Activo' : 'Inactivo'}.`);
    } else {
      setDetailedError(res.error || 'Erro ao actualizar cartão.', res.diagnostic);
    }
  };

  const handleRoleChange = async (userId: number, role: string) => {
    const targetUser = usersList.find((u) => u.id === userId);
    if (!targetUser?.uid) {
      setErrorMsg('Identificador UUID do utilizador não encontrado.');
      return;
    }
    const res = await updateUserRoleSupabase(targetUser.uid, role);
    if (res.ok) {
      await loadAllAdmin();
      showSuccess(`Função institucional actualizada para ${role} no Supabase.`);
    } else {
      setDetailedError(res.error || 'Não foi possível alterar a função.', res.diagnostic);
    }
  };

  const resolveImageForSubmit = async (
    payload: SelectedPhotoPayload | null,
    fallbackDataUrl: string,
    folder: 'publications' | 'banners' | 'news' | 'projects' | 'events' | 'gallery',
  ): Promise<{
    url: string;
    storagePath?: string;
    mimeType?: string;
    uploadDiag?: DiagnosticInfo;
  }> => {
    if (!fallbackDataUrl && !payload) return { url: '' };
    if (payload?.blob) {
      const uploaded = await uploadMediaToSupabaseStorage(
        payload.blob,
        folder,
        session.user.uid || String(session.user.id),
      );
      if (uploaded.ok && uploaded.publicUrl) {
        return {
          url: uploaded.publicUrl,
          storagePath: uploaded.storagePath,
          mimeType: payload.mimeType || payload.blob.type || 'image/jpeg',
        };
      }
      return {
        url: '',
        uploadDiag: uploaded.diagnostics,
      };
    }
    return { url: fallbackDataUrl };
  };

  const handleQuickPublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setDetailedError('', null);
    setErrorMsg(null);
    setPubFeedback(null);

    if (pubMode === 'text' && !pubText.trim() && !pubTitle.trim()) {
      const msg = 'Escreva o texto da publicação antes de confirmar.';
      setDetailedError(msg);
      setPubFeedback({ kind: 'error', text: msg });
      return;
    }
    if (pubMode === 'photo' && !pubImageData) {
      const msg = 'Seleccione uma fotografia da galeria do dispositivo para publicar.';
      setDetailedError(msg);
      setPubFeedback({ kind: 'error', text: msg });
      return;
    }
    if (pubMode === 'text_photo' && (!pubImageData || (!pubText.trim() && !pubTitle.trim()))) {
      const msg = 'Escreva um texto e seleccione uma fotografia da galeria.';
      setDetailedError(msg);
      setPubFeedback({ kind: 'error', text: msg });
      return;
    }

    if (!session.user.uid) {
      const msg = 'Sessão Supabase inválida. Inicie sessão novamente.';
      setDetailedError(msg);
      setPubFeedback({ kind: 'error', text: msg });
      return;
    }

    setPubSubmitting(true);
    try {
      const imageOutcome =
        pubMode === 'text'
          ? { url: '', storagePath: undefined, mimeType: undefined, uploadDiag: undefined }
          : await resolveImageForSubmit(pubFilePayload, pubImageData, 'publications');

      if (pubMode !== 'text' && imageOutcome.uploadDiag && !imageOutcome.url) {
        setDetailedError(imageOutcome.uploadDiag.message, imageOutcome.uploadDiag);
        setPubFeedback({
          kind: 'error',
          text: `Falha ao enviar fotografia para o bucket Midia no Supabase.`,
          diagnostic: imageOutcome.uploadDiag,
        });
        return;
      }

      const dbRes = await createSupabasePublication({
        authorId: session.user.uid,
        authorName: session.user.displayName || 'Superadministrador',
        authorAvatar: session.user.avatarUrl,
        authorRole: session.user.role,
        mode: pubMode,
        title: pubTitle.trim(),
        category: pubCategory.trim() || 'Comunidade',
        content: pubText.trim(),
        imageUrl: pubMode === 'text' ? '' : imageOutcome.url,
        storagePath: imageOutcome.storagePath,
        mediaMimeType: imageOutcome.mimeType,
      });

      if (!dbRes.ok) {
        const diag = dbRes.diagnostics;
        setDetailedError(dbRes.error || 'Não foi possível guardar a publicação.', diag ?? null);
        setPubFeedback({
          kind: 'error',
          text: dbRes.error || 'Não foi possível guardar a publicação no Supabase.',
          diagnostic: diag,
        });
        return;
      }

      setPubTitle('');
      setPubText('');
      setPubImageData('');
      setPubFilePayload(null);
      await Promise.all([loadAllAdmin(), onRefreshPublic()]);
      setPubFeedback({
        kind: 'success',
        text: 'Publicação guardada com sucesso directamente no Supabase!',
      });
      showSuccess('Publicação concluída no Supabase.');
    } catch (err) {
      const diag = buildExceptionDiagnostic(
        err,
        'Supabase DB (publications)',
        'Publicar no mural',
        'Não foi possível publicar. Tentar novamente.',
      );
      setDetailedError(diag.message, diag);
      setPubFeedback({ kind: 'error', text: diag.message, diagnostic: diag });
    } finally {
      setPubSubmitting(false);
    }
  };

  const handleAddHeroSlide = async (e: React.FormEvent) => {
    e.preventDefault();
    setDetailedError('', null);
    setErrorMsg(null);
    setSlideFeedback(null);
    const hasPhoto = slideMode !== 'text' && Boolean(slideFileData);
    const hasText = slideMode !== 'photo' && Boolean(slideCaption.trim() || slideAlt.trim());

    if (slideMode === 'photo' && !hasPhoto) {
      const msg = 'Seleccione uma fotografia da galeria do dispositivo para o banner.';
      setDetailedError(msg);
      setSlideFeedback({ kind: 'error', text: msg });
      return;
    }
    if (slideMode === 'text' && !hasText) {
      const msg = 'Escreva o texto para publicar no banner principal.';
      setDetailedError(msg);
      setSlideFeedback({ kind: 'error', text: msg });
      return;
    }
    if (slideMode === 'text_photo' && (!hasPhoto || !hasText)) {
      const msg = 'Seleccione uma fotografia e escreva o texto do banner.';
      setDetailedError(msg);
      setSlideFeedback({ kind: 'error', text: msg });
      return;
    }

    setSlideUploading(true);
    try {
      const imageOutcome =
        slideMode === 'text'
          ? { url: '', storagePath: undefined, mimeType: undefined, uploadDiag: undefined }
          : await resolveImageForSubmit(slideFilePayload, slideFileData, 'banners');

      if (slideMode !== 'text' && imageOutcome.uploadDiag && !imageOutcome.url) {
        setDetailedError(imageOutcome.uploadDiag.message, imageOutcome.uploadDiag);
        setSlideFeedback({
          kind: 'error',
          text: 'Falha ao enviar imagem do banner para o bucket Midia no Supabase.',
          diagnostic: imageOutcome.uploadDiag,
        });
        return;
      }

      const dbRes = await createSupabaseBanner({
        title: slideAlt.trim() || slideCaption.trim() || 'Banner ORERA',
        caption: slideCaption.trim(),
        mode: slideMode,
        imageUrl: slideMode === 'text' ? '' : imageOutcome.url,
        storagePath: imageOutcome.storagePath,
        mediaMimeType: imageOutcome.mimeType,
        isActive: true,
        displayOrder: heroSlides.length,
        authorId: session.user.uid || null,
        authorName: session.user.displayName || 'ORERA',
      });

      if (!dbRes.ok) {
        setDetailedError(dbRes.error || 'Erro ao publicar banner.', dbRes.diagnostics ?? null);
        setSlideFeedback({
          kind: 'error',
          text: dbRes.error || 'Não foi possível guardar o banner no Supabase.',
          diagnostic: dbRes.diagnostics,
        });
        return;
      }

      setSlideAlt('');
      setSlideCaption('');
      setSlideFileData('');
      setSlideFilePayload(null);
      await Promise.all([loadAllAdmin(), onRefreshPublic()]);
      setSlideFeedback({
        kind: 'success',
        text: 'Banner publicado com sucesso directamente no Supabase!',
      });
      showSuccess('Banner principal actualizado.');
    } catch (err) {
      const diag = buildExceptionDiagnostic(
        err,
        'Supabase DB (banners)',
        'Publicar banner',
        'Não foi possível publicar o banner. Tentar novamente.',
      );
      setDetailedError(diag.message, diag);
      setSlideFeedback({ kind: 'error', text: diag.message, diagnostic: diag });
    } finally {
      setSlideUploading(false);
    }
  };

  const handleStartEditSlide = (slide: HeroSlideItem) => {
    setEditingSlideId(slide.id);
    setEditSlideAlt(slide.alt || '');
    setEditSlideCaption(slide.caption || '');
    setEditSlideImageData(slide.image || '');
    setEditSlideFilePayload(null);
    setSlideFeedback(null);
  };

  const handleSaveEditSlide = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSlideId) return;
    setEditSlideSaving(true);
    setDetailedError('', null);
    setErrorMsg(null);
    setSlideFeedback(null);
    try {
      const imageOutcome = editSlideFilePayload
        ? await resolveImageForSubmit(editSlideFilePayload, editSlideImageData, 'banners')
        : { url: editSlideImageData, storagePath: undefined, mimeType: undefined, uploadDiag: undefined };

      if (editSlideFilePayload && imageOutcome.uploadDiag && !imageOutcome.url) {
        setDetailedError(imageOutcome.uploadDiag.message, imageOutcome.uploadDiag);
        setSlideFeedback({
          kind: 'error',
          text: 'Falha ao enviar nova fotografia para o bucket Midia.',
          diagnostic: imageOutcome.uploadDiag,
        });
        return;
      }

      const dbRes = await updateSupabaseBanner(editingSlideId, {
        title: editSlideAlt.trim() || 'Banner ORERA',
        caption: editSlideCaption.trim(),
        imageUrl: imageOutcome.url,
        storagePath: imageOutcome.storagePath,
        mediaMimeType: imageOutcome.mimeType,
      });

      if (!dbRes.ok) {
        setDetailedError(dbRes.error || 'Erro ao actualizar banner.', dbRes.diagnostics ?? null);
        setSlideFeedback({
          kind: 'error',
          text: dbRes.error || 'Não foi possível actualizar o banner no Supabase.',
          diagnostic: dbRes.diagnostics,
        });
        return;
      }

      setEditingSlideId(null);
      setEditSlideFilePayload(null);
      await Promise.all([loadAllAdmin(), onRefreshPublic()]);
      setSlideFeedback({
        kind: 'success',
        text: 'Banner actualizado com sucesso no Supabase.',
      });
      showSuccess('Banner actualizado.');
    } catch (err) {
      const diag = buildExceptionDiagnostic(
        err,
        `Supabase DB (banners/${editingSlideId})`,
        'Editar banner',
        'Não foi possível actualizar o banner.',
      );
      setDetailedError(diag.message, diag);
      setSlideFeedback({ kind: 'error', text: diag.message, diagnostic: diag });
    } finally {
      setEditSlideSaving(false);
    }
  };

  const handleToggleSlideActive = async (slide: HeroSlideItem) => {
    setErrorMsg(null);
    setErrorDiag(null);
    setSlideFeedback(null);
    const nextActive = slide.isActive === false;
    try {
      const dbRes = await updateSupabaseBanner(slide.id, { isActive: nextActive });
      if (!dbRes.ok) {
        setDetailedError(dbRes.error || 'Erro ao alterar estado do banner.', dbRes.diagnostics ?? null);
        setSlideFeedback({
          kind: 'error',
          text: dbRes.error || 'Não foi possível alterar o estado do banner.',
          diagnostic: dbRes.diagnostics,
        });
        return;
      }
      await Promise.all([loadAllAdmin(), onRefreshPublic()]);
      showSuccess(nextActive ? 'Banner activado.' : 'Banner desactivado.');
    } catch (err) {
      const diag = buildExceptionDiagnostic(
        err,
        `Supabase DB (banners/${slide.id})`,
        'Activar/Desactivar banner',
        'Não foi possível alterar o estado do banner.',
      );
      setDetailedError(diag.message, diag);
      setSlideFeedback({ kind: 'error', text: diag.message, diagnostic: diag });
    }
  };

  const handleConfirmUniversalDelete = async () => {
    if (!deleteTarget || deletingPub) return;
    setDeletingPub(true);
    setErrorMsg(null);
    setErrorDiag(null);
    try {
      const res = await deleteUniversalEntitySupabase(
        deleteTarget.entityType,
        deleteTarget.id,
        deleteTarget.sourceTable,
      );
      if (!res.ok) {
        setDetailedError(
          res.error || 'Não foi possível eliminar a publicação no Supabase.',
          res.diagnostic ?? null,
        );
        return;
      }
      setDeleteTarget(null);
      await Promise.all([loadAllAdmin(), onRefreshPublic()]);
      showSuccess('Publicação eliminada com sucesso no Supabase.');
    } catch (err) {
      const diag = buildExceptionDiagnostic(
        err,
        `Supabase DELETE ${deleteTarget.entityType}`,
        `Eliminar ${deleteTarget.entityType}`,
        'Não foi possível eliminar a publicação.',
      );
      setDetailedError(diag.message, diag);
    } finally {
      setDeletingPub(false);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setErrorDiag(null);
    setProjFeedback(null);
    setContentBusy(true);
    try {
      const imageOutcome = projImageData
        ? await resolveImageForSubmit(projFilePayload, projImageData, 'projects')
        : { url: '', uploadDiag: undefined };

      if (projImageData && imageOutcome.uploadDiag && !imageOutcome.url) {
        setDetailedError(imageOutcome.uploadDiag.message, imageOutcome.uploadDiag);
        setProjFeedback({
          kind: 'error',
          text: 'Falha ao enviar imagem do projecto para o bucket Midia.',
          diagnostic: imageOutcome.uploadDiag,
        });
        return;
      }

      const res = await createProjectSupabase({
        title: projTitle,
        category: projCat,
        location: projLocation,
        description: projDesc,
        objectives: projObj,
        status: projStatus,
        imageUrl: imageOutcome.url || undefined,
        responsibleName: session.user.displayName || 'ORERA',
        actorEmail: session.user.email,
        actorRole: session.user.role,
      });
      if (!res.ok) {
        setDetailedError(res.error || 'Não foi possível criar o projecto.', res.diagnostic ?? null);
        setProjFeedback({
          kind: 'error',
          text: res.error || 'Não foi possível criar o projecto no Supabase.',
          diagnostic: res.diagnostic,
        });
        return;
      }
      setProjTitle('');
      setProjLocation('');
      setProjDesc('');
      setProjObj('');
      setProjImageData('');
      setProjFilePayload(null);
      await Promise.all([onRefreshPublic(), loadAllAdmin()]);
      setProjFeedback({
        kind: 'success',
        text: 'Projecto publicado com sucesso no Supabase.',
      });
      showSuccess('Publicação concluída.');
    } catch (err) {
      const diag = buildExceptionDiagnostic(
        err,
        'Supabase DB (projects)',
        'Criar projecto',
        'Não foi possível criar o projecto. Tentar novamente.',
      );
      setDetailedError(diag.message, diag);
      setProjFeedback({ kind: 'error', text: diag.message, diagnostic: diag });
    } finally {
      setContentBusy(false);
    }
  };

  const handleCreateNews = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setErrorDiag(null);
    setNewsFeedback(null);
    setContentBusy(true);
    try {
      const imageOutcome = newsCoverData
        ? await resolveImageForSubmit(newsFilePayload, newsCoverData, 'news')
        : { url: '', uploadDiag: undefined };

      if (newsCoverData && imageOutcome.uploadDiag && !imageOutcome.url) {
        setDetailedError(imageOutcome.uploadDiag.message, imageOutcome.uploadDiag);
        setNewsFeedback({
          kind: 'error',
          text: 'Falha ao enviar imagem da notícia para o bucket Midia.',
          diagnostic: imageOutcome.uploadDiag,
        });
        return;
      }

      const res = await createNewsSupabase({
        title: newsTitle,
        category: newsCat,
        excerpt: newsExcerpt,
        content: newsContent,
        coverImage: imageOutcome.url || null,
        authorName: session.user.displayName || 'ORERA',
        actorEmail: session.user.email,
        actorRole: session.user.role,
      });
      if (!res.ok) {
        setDetailedError(res.error || 'Não foi possível publicar a notícia.', res.diagnostic ?? null);
        setNewsFeedback({
          kind: 'error',
          text: res.error || 'Não foi possível publicar a notícia no Supabase.',
          diagnostic: res.diagnostic,
        });
        return;
      }
      setNewsTitle('');
      setNewsExcerpt('');
      setNewsContent('');
      setNewsCoverData('');
      setNewsFilePayload(null);
      await Promise.all([onRefreshPublic(), loadAllAdmin()]);
      setNewsFeedback({
        kind: 'success',
        text: 'Notícia publicada com sucesso no Supabase.',
      });
      showSuccess('Publicação concluída.');
    } catch (err) {
      const diag = buildExceptionDiagnostic(
        err,
        'Supabase DB (news)',
        'Publicar notícia',
        'Não foi possível publicar a notícia. Tentar novamente.',
      );
      setDetailedError(diag.message, diag);
      setNewsFeedback({ kind: 'error', text: diag.message, diagnostic: diag });
    } finally {
      setContentBusy(false);
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setErrorDiag(null);
    setEvFeedback(null);
    setContentBusy(true);
    try {
      const imageOutcome = evImageData
        ? await resolveImageForSubmit(evFilePayload, evImageData, 'events')
        : { url: '', uploadDiag: undefined };

      if (evImageData && imageOutcome.uploadDiag && !imageOutcome.url) {
        setDetailedError(imageOutcome.uploadDiag.message, imageOutcome.uploadDiag);
        setEvFeedback({
          kind: 'error',
          text: 'Falha ao enviar imagem do evento para o bucket Midia.',
          diagnostic: imageOutcome.uploadDiag,
        });
        return;
      }

      const res = await createEventSupabase({
        title: evTitle,
        eventDate: evDate,
        eventTime: evTime,
        location: evLoc,
        maxParticipants: evMax ? Number(evMax) : null,
        description: evDesc,
        imageUrl: imageOutcome.url || null,
        actorEmail: session.user.email,
        actorRole: session.user.role,
      });
      if (!res.ok) {
        setDetailedError(res.error || 'Não foi possível publicar o evento.', res.diagnostic ?? null);
        setEvFeedback({
          kind: 'error',
          text: res.error || 'Não foi possível publicar o evento no Supabase.',
          diagnostic: res.diagnostic,
        });
        return;
      }
      setEvTitle('');
      setEvDate('');
      setEvLoc('');
      setEvMax('');
      setEvDesc('');
      setEvImageData('');
      setEvFilePayload(null);
      await Promise.all([onRefreshPublic(), loadAllAdmin()]);
      setEvFeedback({
        kind: 'success',
        text: 'Evento publicado com sucesso no Supabase.',
      });
      showSuccess('Evento publicado.');
    } catch (err) {
      const diag = buildExceptionDiagnostic(
        err,
        'Supabase DB (events)',
        'Publicar evento',
        'Não foi possível publicar o evento. Tentar novamente.',
      );
      setDetailedError(diag.message, diag);
      setEvFeedback({ kind: 'error', text: diag.message, diagnostic: diag });
    } finally {
      setContentBusy(false);
    }
  };

  const handleUpdateEventStatus = async (eventId: number, status: string) => {
    try {
      const res = await updateEventStatusSupabase(eventId, status);
      if (!res.ok) {
        setDetailedError(res.error || 'Erro ao actualizar estado do evento.', res.diagnostic ?? null);
        setEvFeedback({
          kind: 'error',
          text: res.error || 'Não foi possível actualizar o estado do evento.',
          diagnostic: res.diagnostic,
        });
        return;
      }
      await Promise.all([onRefreshPublic(), loadAllAdmin()]);
      showSuccess(`Evento actualizado (${status}).`);
    } catch (err) {
      const diag = buildExceptionDiagnostic(
        err,
        `Supabase DB (events/${eventId})`,
        'Actualizar evento',
        'Erro ao actualizar evento.',
      );
      setDetailedError(diag.message, diag);
      setEvFeedback({ kind: 'error', text: diag.message, diagnostic: diag });
    }
  };

  const handleViewRegistrations = async (eventId: number) => {
    try {
      const res = await loadEventRegistrationsSupabase(eventId);
      if (!res.ok || !res.data) {
        setDetailedError(res.error || 'Erro ao listar inscrições.', res.diagnostic ?? null);
        return;
      }
      setEventRegs({ eventId, rows: res.data });
    } catch (err) {
      const diag = buildExceptionDiagnostic(
        err,
        `Supabase DB (event_registrations/${eventId})`,
        'Carregar inscrições',
        'Erro ao listar inscrições.',
      );
      setDetailedError(diag.message, diag);
    }
  };

  const handleCreateGalleryItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setErrorDiag(null);
    setGalFeedback(null);
    if (!galUrl) {
      const msg = 'Seleccione uma fotografia da galeria do dispositivo.';
      setDetailedError(msg);
      setGalFeedback({ kind: 'error', text: msg });
      return;
    }
    setContentBusy(true);
    try {
      const imageOutcome = await resolveImageForSubmit(galFilePayload, galUrl, 'gallery');
      if (imageOutcome.uploadDiag && !imageOutcome.url) {
        setDetailedError(imageOutcome.uploadDiag.message, imageOutcome.uploadDiag);
        setGalFeedback({
          kind: 'error',
          text: 'Falha ao enviar fotografia para o bucket Midia no Supabase.',
          diagnostic: imageOutcome.uploadDiag,
        });
        return;
      }

      const res = await createGalleryItemSupabase({
        title: galTitle,
        album: galAlbum,
        category: galCat,
        mediaUrl: imageOutcome.url,
        caption: galCaption,
        actorEmail: session.user.email,
        actorRole: session.user.role,
      });
      if (!res.ok) {
        setDetailedError(res.error || 'Erro ao publicar na galeria.', res.diagnostic ?? null);
        setGalFeedback({
          kind: 'error',
          text: res.error || 'Não foi possível publicar na galeria no Supabase.',
          diagnostic: res.diagnostic,
        });
        return;
      }
      setGalTitle('');
      setGalUrl('');
      setGalFilePayload(null);
      setGalCaption('');
      await Promise.all([onRefreshPublic(), loadAllAdmin()]);
      setGalFeedback({
        kind: 'success',
        text: 'Fotografia publicada na galeria no Supabase.',
      });
      showSuccess('Fotografia publicada na galeria.');
    } catch (err) {
      const diag = buildExceptionDiagnostic(
        err,
        'Supabase DB (gallery)',
        'Publicar na galeria',
        'Não foi possível publicar na galeria. Tentar novamente.',
      );
      setDetailedError(diag.message, diag);
      setGalFeedback({ kind: 'error', text: diag.message, diagnostic: diag });
    } finally {
      setContentBusy(false);
    }
  };

  const handleCreateActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await createActivitySupabase({
      title: actTitle,
      activityDate: actDate,
      location: actLoc,
      participantsCount: Number(actPart) || 0,
      description: actDesc,
    });
    if (res.ok) {
      setActTitle('');
      setActDate('');
      setActLoc('');
      setActDesc('');
      await Promise.all([onRefreshPublic(), loadAllAdmin()]);
      showSuccess('Actividade registada no Supabase.');
    } else {
      setDetailedError(res.error || 'Erro ao registar actividade.', res.diagnostic ?? null);
    }
  };

  const handleDeleteActivity = async (id: number) => {
    const res = await deleteUniversalEntitySupabase('activity', id);
    if (res.ok) {
      await Promise.all([onRefreshPublic(), loadAllAdmin()]);
      showSuccess('Actividade removida.');
    } else {
      setDetailedError(res.error || 'Erro ao remover actividade.', res.diagnostic ?? null);
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await createAnnouncementSupabase({
      title: annTitle,
      content: annContent,
      audience: annAudience,
    });
    if (res.ok) {
      setAnnTitle('');
      setAnnContent('');
      await onRefreshPublic();
      showSuccess('Comunicado publicado no Supabase.');
    } else {
      setDetailedError(res.error || 'Erro ao publicar comunicado.', res.diagnostic ?? null);
    }
  };

  const handleCreateDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await createDocumentSupabase({
      title: docTitle,
      category: docCat,
      visibility: docVis,
      description: docDesc,
    });
    if (res.ok) {
      setDocTitle('');
      setDocDesc('');
      await onRefreshPublic();
      showSuccess('Documento adicionado à biblioteca no Supabase.');
    } else {
      setDetailedError(res.error || 'Erro ao adicionar documento.', res.diagnostic ?? null);
    }
  };

  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await createSupportingCompanySupabase({
      name: coName,
      supportType: coType,
      website: coWebsite || null,
      logoUrl: coLogoUrl || null,
      description: coDesc,
    });
    if (!res.ok) {
      setDetailedError(res.error || 'Erro ao registar empresa apoiante.', res.diagnostic ?? null);
      return;
    }
    setCoName('');
    setCoWebsite('');
    setCoLogoUrl('');
    setCoDesc('');
    await Promise.all([onRefreshPublic(), loadAllAdmin()]);
    showSuccess('Empresa apoiante registada no Supabase.');
  };

  const handleToggleCompanyActive = async (company: SupportingCompany) => {
    const res = await toggleSupportingCompanySupabase(company.id, !company.isActive);
    if (res.ok) {
      await Promise.all([onRefreshPublic(), loadAllAdmin()]);
      showSuccess('Estado da empresa apoiante actualizado.');
    } else {
      setDetailedError(res.error || 'Erro ao actualizar empresa.', res.diagnostic ?? null);
    }
  };

  const handleDeleteCompany = async (id: number) => {
    const res = await deleteSupportingCompanySupabase(id);
    if (res.ok) {
      await Promise.all([onRefreshPublic(), loadAllAdmin()]);
      showSuccess('Empresa apoiante removida.');
    } else {
      setDetailedError(res.error || 'Erro ao remover empresa.', res.diagnostic ?? null);
    }
  };

  const handleCreateEntity = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await createResponsibleEntitySupabase({
      fullName: entName,
      roleTitle: entRole,
      responsibilityArea: entArea,
      displayOrder: Number(entOrder) || 0,
      photoUrl: entPhotoUrl || null,
      biography: entBio,
    });
    if (!res.ok) {
      setDetailedError(res.error || 'Erro ao registar entidade responsável.', res.diagnostic ?? null);
      return;
    }
    setEntName('');
    setEntRole('');
    setEntArea('');
    setEntPhotoUrl('');
    setEntBio('');
    await Promise.all([onRefreshPublic(), loadAllAdmin()]);
    showSuccess('Entidade responsável adicionada no Supabase.');
  };

  const handleToggleEntityActive = async (entity: ResponsibleEntity) => {
    const res = await toggleResponsibleEntitySupabase(entity.id, !entity.isActive);
    if (res.ok) {
      await Promise.all([onRefreshPublic(), loadAllAdmin()]);
      showSuccess('Estado da entidade responsável actualizado.');
    } else {
      setDetailedError(res.error || 'Erro ao actualizar entidade.', res.diagnostic ?? null);
    }
  };

  const handleDeleteEntity = async (id: number) => {
    const res = await deleteResponsibleEntitySupabase(id);
    if (res.ok) {
      await Promise.all([onRefreshPublic(), loadAllAdmin()]);
      showSuccess('Entidade responsável removida.');
    } else {
      setDetailedError(res.error || 'Erro ao remover entidade.', res.diagnostic ?? null);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await createChatGroupSupabase(newGroupName, newGroupDesc);
    if (res.ok) {
      setNewGroupName('');
      setNewGroupDesc('');
      await loadAllAdmin();
      showSuccess('Grupo privado criado na Comunidade ORERA no Supabase.');
    } else {
      setDetailedError(res.error || 'Erro ao criar grupo.', res.diagnostic ?? null);
    }
  };

  const handleDownloadCsv = async (type: string) => {
    const res = await exportAdminCsvSupabase(type);
    if (!res.ok || !res.data) {
      setDetailedError(res.error || 'Erro ao exportar relatório CSV.', res.diagnostic ?? null);
      return;
    }
    const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `orera-relatorio-${type}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsForm) return;
    const res = await saveOrganizationSettingsSupabase(settingsForm, supportForm);
    if (res.ok) {
      await onRefreshPublic();
      showSuccess('Configurações guardadas no Supabase.');
    } else {
      setDetailedError(res.error || 'Erro ao guardar configurações.', res.diagnostic ?? null);
    }
  };

  const handleSaveSupportConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await saveOrganizationSettingsSupabase(settingsForm ?? {}, supportForm);
    if (res.ok) {
      await onRefreshPublic();
      showSuccess('Secção "Apoiar a ORERA" actualizada com sucesso no Supabase.');
    } else {
      setDetailedError(res.error || 'Erro ao guardar informações de apoio.', res.diagnostic ?? null);
    }
  };

  const sidebarGroups: Array<{
    groupTitle: string;
    items: Array<{ id: AdminTab; label: string; icon: React.ReactNode; badge?: number }>;
  }> = [
    {
      groupTitle: 'DASHBOARD',
      items: [
        { id: 'overview', label: 'Visão geral', icon: <BarChart3 className="h-4 w-4" /> },
        { id: 'admin_profile', label: 'Perfil do Administrador', icon: <User className="h-4 w-4" /> },
        { id: 'kpis', label: 'Indicadores', icon: <Activity className="h-4 w-4" /> },
        { id: 'recent', label: 'Actividade recente', icon: <Clock className="h-4 w-4" /> },
      ],
    },
    {
      groupTitle: 'MONITORIZAÇÃO',
      items: [
        { id: 'mon_publications', label: 'Publicações', icon: <Eye className="h-4 w-4" /> },
        { id: 'mon_comments', label: 'Comentários', icon: <MessageSquare className="h-4 w-4" /> },
        { id: 'mon_stars', label: 'Avaliações (Estrelas)', icon: <Star className="h-4 w-4" /> },
        { id: 'mon_members', label: 'Membros', icon: <Users className="h-4 w-4" /> },
        { id: 'mon_revisions', label: 'Alterações', icon: <History className="h-4 w-4" /> },
        { id: 'mon_audit', label: 'Auditoria', icon: <ShieldCheck className="h-4 w-4" /> },
      ],
    },
    {
      groupTitle: 'ORERA AI',
      items: [
        { id: 'ai_assistant', label: 'Assistente', icon: <Bot className="h-4 w-4" /> },
        { id: 'ai_insights', label: 'Análises', icon: <Sparkles className="h-4 w-4" /> },
        { id: 'ai_alerts', label: 'Alertas', icon: <AlertTriangle className="h-4 w-4" />, badge: pendingModerationCount },
        { id: 'ai_reports', label: 'Relatórios', icon: <FileText className="h-4 w-4" /> },
      ],
    },
    {
      groupTitle: 'COMUNIDADE',
      items: [
        { id: 'comm_groups', label: 'Grupos', icon: <UsersRound className="h-4 w-4" /> },
        { id: 'comm_messages', label: 'Conversas', icon: <MessageSquare className="h-4 w-4" /> },
        { id: 'comm_reports', label: 'Denúncias', icon: <MessageCircleWarning className="h-4 w-4" /> },
        { id: 'comm_moderation', label: 'Moderação', icon: <ShieldAlert className="h-4 w-4" />, badge: pendingModerationCount },
      ],
    },
    {
      groupTitle: 'CONTEÚDOS',
      items: [
        ...(isSuperAdmin
          ? [
              {
                id: 'quick_publish' as AdminTab,
                label: 'Publicar (3 Modos)',
                icon: <Sparkles className="h-4 w-4" />,
              },
            ]
          : []),
        { id: 'news', label: 'Notícias', icon: <Newspaper className="h-4 w-4" /> },
        { id: 'projects', label: 'Projectos', icon: <FolderKanban className="h-4 w-4" /> },
        { id: 'events', label: 'Eventos', icon: <Calendar className="h-4 w-4" /> },
        { id: 'gallery', label: 'Galeria', icon: <ImageIcon className="h-4 w-4" /> },
        { id: 'carousel', label: 'Banner Principal', icon: <Upload className="h-4 w-4" /> },
        { id: 'documents', label: 'Documentos', icon: <FileText className="h-4 w-4" /> },
      ],
    },
    {
      groupTitle: 'GESTÃO INSTITUCIONAL',
      items: [
        { id: 'candidates', label: 'Candidatos a Membro', icon: <UserCheck className="h-4 w-4" />, badge: pendingCandidates.length },
        { id: 'members', label: 'Membros & Cartões', icon: <CreditCard className="h-4 w-4" /> },
        { id: 'companies', label: 'Empresas apoiantes', icon: <Building2 className="h-4 w-4" /> },
        { id: 'entities', label: 'Entidades responsáveis', icon: <Users className="h-4 w-4" /> },
        { id: 'activities', label: 'Actividades', icon: <Activity className="h-4 w-4" /> },
        { id: 'sos', label: 'Pedidos SOS', icon: <ShieldAlert className="h-4 w-4" />, badge: overview?.kpis.openSosCount ?? 0 },
        { id: 'support_page', label: 'Apoiar a ORERA', icon: <HeartHandshake className="h-4 w-4" /> },
      ],
    },
    {
      groupTitle: 'CONFIGURAÇÕES',
      items: [
        { id: 'users', label: 'Utilizadores', icon: <Users className="h-4 w-4" /> },
        { id: 'rbac', label: 'Permissões', icon: <Lock className="h-4 w-4" /> },
        { id: 'notifications_comms', label: 'Notificações & Contactos', icon: <MessageSquare className="h-4 w-4" /> },
        { id: 'emails', label: 'E-mails Automáticos', icon: <Mail className="h-4 w-4" /> },
        { id: 'security', label: 'Segurança', icon: <ShieldCheck className="h-4 w-4" /> },
        { id: 'settings', label: 'Configurações gerais', icon: <Settings className="h-4 w-4" /> },
      ],
    },
  ];

  const renderBarChart = (title: string, items: Array<{ label: string; value: number }>, barColor: string) => {
    const maxVal = Math.max(1, ...items.map((i) => i.value));
    return (
      <div className="rounded-xl border border-stone-200 bg-white p-5">
        <h3 className="text-sm font-semibold text-stone-900">{title}</h3>
        {items.length === 0 ? (
          <p className="mt-4 text-xs text-stone-500">Sem registos para representar.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {items.map((item) => (
              <div key={item.label} className="space-y-1">
                <div className="flex justify-between text-xs text-stone-700">
                  <span>{item.label}</span>
                  <span className="font-mono font-semibold tabular-nums">{item.value}</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone-100">
                  <div
                    className={`h-full rounded-full ${barColor}`}
                    style={{ width: `${Math.round((item.value / maxVal) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const formattedDate = nowTick.toLocaleDateString('pt-PT', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const formattedTime = nowTick.toLocaleTimeString('pt-PT', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const scrollTopSmooth = () => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const navigateToHub = () => {
    setNavHistory([]);
    setRoute({ view: 'hub' });
    scrollTopSmooth();
  };

  const navigateToGroup = (groupTitle: string) => {
    setNavHistory((prev) => [...prev, route]);
    setRoute({ view: 'group', groupTitle });
    scrollTopSmooth();
  };

  const selectTabWithGroup = (nextTab: AdminTab) => {
    const parent = sidebarGroups.find((g) => g.items.some((item) => item.id === nextTab));
    if (route.view === 'tab' && route.tab === nextTab) return;
    setNavHistory((prev) => [...prev, route]);
    setRoute({ view: 'tab', tab: nextTab, groupTitle: parent?.groupTitle });
    scrollTopSmooth();
  };

  const navigateBack = () => {
    if (navHistory.length > 0) {
      const previous = navHistory[navHistory.length - 1];
      setNavHistory((prev) => prev.slice(0, -1));
      setRoute(previous);
      scrollTopSmooth();
      return;
    }
    if (route.view === 'tab' && route.groupTitle) {
      setRoute({ view: 'group', groupTitle: route.groupTitle });
      scrollTopSmooth();
      return;
    }
    setRoute({ view: 'hub' });
    scrollTopSmooth();
  };

  const activeGroupObj =
    route.view === 'group'
      ? sidebarGroups.find((g) => g.groupTitle === route.groupTitle) ?? null
      : route.view === 'tab' && route.groupTitle
        ? sidebarGroups.find((g) => g.groupTitle === route.groupTitle) ?? null
        : null;

  const activeTabItem =
    route.view === 'tab'
      ? sidebarGroups.flatMap((g) => g.items).find((it) => it.id === route.tab) ?? null
      : null;

  const previousLabel = (() => {
    const prev = navHistory[navHistory.length - 1];
    if (!prev || prev.view === 'hub') return 'Menu Admin';
    if (prev.view === 'group') return prev.groupTitle;
    const item = sidebarGroups.flatMap((g) => g.items).find((it) => it.id === prev.tab);
    return item?.label || 'Anterior';
  })();

  return (
    <div className="pt-[64px] lg:pt-[84px] pb-24 lg:pb-0 min-h-screen bg-[#F5F4F8]">
      {/* Top Admin Header with Verified Admin Profile & Live Date/Time */}
      <div className="border-b border-stone-200 bg-white no-print">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={() => selectTabWithGroup('admin_profile')}
              className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#5B21B6] bg-purple-100 text-sm font-bold text-[#4C1D95] shadow-xs hover:opacity-90"
              title="Abrir Perfil do Administrador"
            >
              {session.user.avatarUrl ? (
                <img
                  src={session.user.avatarUrl}
                  alt={session.user.displayName}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <span>{session.user.displayName.slice(0, 2).toUpperCase()}</span>
              )}
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-bold text-stone-950">
                  {session.user.displayName}
                </span>
                <span className="rounded-full bg-[#4C1D95] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                  {isSuperAdmin ? 'Superadministrador Exclusivo' : session.user.role}
                </span>
              </div>
              <p className="truncate text-xs text-stone-500">
                {session.user.email}
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#5B21B6] tabular-nums">
                <Clock className="h-3 w-3 shrink-0" />
                <span>
                  {formattedDate} · {formattedTime}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => selectTabWithGroup('admin_profile')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-[#4C1D95] hover:bg-purple-100"
            >
              <User className="h-3.5 w-3.5" />
              Perfil do Adm
            </button>
            <button
              type="button"
              onClick={() => onSelectArea('public')}
              className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              Portal Público
            </button>
            <button
              type="button"
              onClick={() => onSelectArea('member')}
              className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              Área de Membros
            </button>
            <button
              type="button"
              onClick={async () => {
                await logOut();
                onSelectArea('public');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sair
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">
        {notice && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {adminLoading && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-purple-100 bg-purple-50/70 px-4 py-2.5 text-xs font-medium text-[#4C1D95]">
            <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
            <span>A sincronizar dados directamente com o Supabase...</span>
          </div>
        )}
        {errorMsg && (
          <div className="mb-4">
            <DiagnosticFeedbackBox
              feedback={{ kind: 'error', text: errorMsg, diagnostic: errorDiag ?? undefined }}
            />
          </div>
        )}

        {/* ================================================================ */}
        {/* VIEW 1: ADMIN HUB (DEDICATED MAIN MENU PAGE — NO INLINE EXPAND)  */}
        {/* ================================================================ */}
        {route.view === 'hub' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-purple-100 pb-4">
              <div>
                <p className="text-xs font-semibold text-[#5B21B6]">
                  Painel Administrativo
                </p>
                <h1 className="mt-1 font-serif text-2xl sm:text-3xl font-bold text-[#2E1065]">
                  Centro de Gestão ORERA
                </h1>
              </div>
              <button
                type="button"
                onClick={() => void loadAllAdmin()}
                disabled={adminLoading}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-purple-200 bg-white px-4 py-2 text-xs font-semibold text-[#4C1D95] hover:bg-purple-50 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${adminLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>Actualizar dados</span>
              </button>
            </div>

            {overview && (
              <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
                {[
                  { label: 'Pedidos SOS Abertos', val: overview.kpis.openSosCount, urgent: true, target: 'sos' as AdminTab },
                  { label: 'Membros Aprovados', val: overview.kpis.totalMembers, target: 'members' as AdminTab },
                  { label: 'Candidatos Pendentes', val: overview.kpis.pendingMembers, target: 'candidates' as AdminTab },
                  { label: 'Utilizadores Google', val: monitoring?.users.length ?? usersList.length, target: 'users' as AdminTab },
                  { label: 'Projectos Activos', val: overview.kpis.activeProjects, target: 'projects' as AdminTab },
                  { label: 'Notícias Publicadas', val: overview.kpis.totalNews, target: 'news' as AdminTab },
                  { label: 'Estrelas Registadas', val: monitoring?.stars.length ?? 0, target: 'mon_stars' as AdminTab },
                  { label: 'Casos Moderação AI', val: pendingModerationCount, urgent: pendingModerationCount > 0, target: 'comm_moderation' as AdminTab },
                ].map((kpi) => (
                  <button
                    key={kpi.label}
                    type="button"
                    onClick={() => selectTabWithGroup(kpi.target)}
                    className={`rounded-xl border p-4 text-left transition-colors hover:border-[#5B21B6] ${
                      kpi.urgent && Number(kpi.val) > 0
                        ? 'border-red-300 bg-red-50/40'
                        : 'border-stone-200 bg-white'
                    }`}
                  >
                    <p className="text-xs text-stone-500">{kpi.label}</p>
                    <p
                      className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                        kpi.urgent && Number(kpi.val) > 0 ? 'text-red-700' : 'text-stone-950'
                      }`}
                    >
                      {kpi.val}
                    </p>
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-stone-700">
                Áreas de Administração
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {sidebarGroups.map((grp) => {
                  const groupBadges = grp.items.reduce((acc, it) => acc + (it.badge ?? 0), 0);
                  const previewIcon = grp.items[0]?.icon;
                  return (
                    <button
                      key={grp.groupTitle}
                      type="button"
                      onClick={() => navigateToGroup(grp.groupTitle)}
                      className="group flex h-full flex-col justify-between rounded-2xl border border-stone-200 bg-white p-5 text-left transition-all hover:border-[#5B21B6] hover:shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-purple-100/80 text-[#4C1D95] group-hover:bg-[#4C1D95] group-hover:text-white transition-colors">
                          {previewIcon}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-stone-500 tabular-nums">
                          {groupBadges > 0 && (
                            <span className="font-mono font-bold text-amber-800">
                              {groupBadges} pendente{groupBadges === 1 ? '' : 's'}
                            </span>
                          )}
                          <ChevronRight className="h-4 w-4 text-stone-400 group-hover:text-[#4C1D95] group-hover:translate-x-0.5 transition-all" aria-hidden="true" />
                        </div>
                      </div>

                      <div className="mt-4">
                        <h3 className="text-sm font-bold text-[#2E1065]">
                          {grp.groupTitle}
                        </h3>
                        <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
                          {ADMIN_GROUP_DESCRIPTIONS[grp.groupTitle] || ''}
                        </p>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-stone-100 pt-3 text-xs text-stone-500 tabular-nums">
                        <span>{grp.items.length} secções</span>
                        <span className="font-semibold text-[#4C1D95] group-hover:underline">
                          Abrir →
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* VIEW 2: DEDICATED CATEGORY SUBMENU VIEW (WITH BACK BUTTON)       */}
        {/* ================================================================ */}
        {route.view === 'group' && activeGroupObj && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-purple-100 pb-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={navigateBack}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-purple-200 bg-white px-4 py-2 text-xs font-semibold text-[#4C1D95] hover:bg-purple-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Voltar</span>
                  </button>
                  <nav aria-label="Caminho de navegação" className="flex items-center gap-2 text-xs text-stone-500">
                    <button
                      type="button"
                      onClick={navigateToHub}
                      className="hover:text-[#4C1D95] hover:underline"
                    >
                      Administração
                    </button>
                    <span aria-hidden="true">/</span>
                    <span className="font-semibold text-[#2E1065]">{activeGroupObj.groupTitle}</span>
                  </nav>
                </div>
                <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#2E1065]">
                  {activeGroupObj.groupTitle}
                </h1>
                <p className="text-sm text-stone-600 max-w-2xl">
                  {ADMIN_GROUP_DESCRIPTIONS[activeGroupObj.groupTitle] || 'Seleccione uma secção para abrir a página correspondente.'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {activeGroupObj.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTabWithGroup(item.id)}
                  className="group flex items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5 text-left transition-all hover:border-[#5B21B6] hover:shadow-sm"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-purple-100/80 text-[#4C1D95] group-hover:bg-[#4C1D95] group-hover:text-white transition-colors">
                      {item.icon}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#2E1065] truncate">{item.label}</p>
                      <p className="mt-0.5 text-xs text-stone-500">
                        {item.badge !== undefined && item.badge > 0
                          ? `${item.badge} pendente${item.badge === 1 ? '' : 's'}`
                          : 'Abrir página'}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-stone-400 group-hover:text-[#4C1D95] group-hover:translate-x-0.5 transition-all" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* VIEW 3: DEDICATED DETAIL / PAGE VIEW (FULL WIDTH + BACK BUTTON)  */}
        {/* ================================================================ */}
        {route.view === 'tab' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-purple-100 pb-4 no-print">
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={navigateBack}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-purple-200 bg-white px-4 py-2 text-xs font-semibold text-[#4C1D95] hover:bg-purple-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Voltar</span>
                  </button>
                  <nav aria-label="Caminho de navegação" className="flex flex-wrap items-center gap-1.5 text-xs text-stone-500">
                    <button
                      type="button"
                      onClick={navigateToHub}
                      className="hover:text-[#4C1D95] hover:underline"
                    >
                      Administração
                    </button>
                    {activeGroupObj && (
                      <>
                        <span aria-hidden="true">/</span>
                        <button
                          type="button"
                          onClick={() => navigateToGroup(activeGroupObj.groupTitle)}
                          className="hover:text-[#4C1D95] hover:underline"
                        >
                          {activeGroupObj.groupTitle}
                        </button>
                      </>
                    )}
                    <span aria-hidden="true">/</span>
                    <span className="font-semibold text-[#2E1065]">
                      {activeTabItem?.label || previousLabel}
                    </span>
                  </nav>
                </div>
                <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#2E1065]">
                  {activeTabItem?.label || 'Gestão Administrativa'}
                </h1>
              </div>

              <button
                type="button"
                onClick={navigateToHub}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 whitespace-nowrap shrink-0"
              >
                Início Admin
              </button>
            </div>

            <main className="space-y-6">
            {/* ============================================================== */}
            {/* 1. DASHBOARD                                                   */}
            {/* ============================================================== */}
            {tab === 'overview' && overview && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  {[
                    { label: 'Pedidos SOS Abertos', val: overview.kpis.openSosCount, urgent: true },
                    { label: 'Membros Aprovados', val: overview.kpis.totalMembers },
                    { label: 'Candidatos Pendentes', val: overview.kpis.pendingMembers },
                    { label: 'Utilizadores Google', val: monitoring?.users.length ?? usersList.length },
                    { label: 'Projectos Activos', val: overview.kpis.activeProjects },
                    { label: 'Notícias Publicadas', val: overview.kpis.totalNews },
                    { label: 'Estrelas Registadas', val: monitoring?.stars.length ?? 0 },
                    { label: 'Casos Moderação AI', val: pendingModerationCount, urgent: pendingModerationCount > 0 },
                  ].map((kpi) => (
                    <div
                      key={kpi.label}
                      className={`rounded-xl border p-4 bg-white ${
                        kpi.urgent && Number(kpi.val) > 0 ? 'border-red-300 bg-red-50/40' : 'border-stone-200'
                      }`}
                    >
                      <p className="text-xs text-stone-500">{kpi.label}</p>
                      <p
                        className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                          kpi.urgent && Number(kpi.val) > 0 ? 'text-red-700' : 'text-stone-950'
                        }`}
                      >
                        {kpi.val}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  {renderBarChart('Projectos por Estado', overview.charts.projectsByStatus, 'bg-[#4C1D95]')}
                  {renderBarChart('Pedidos de Socorro (SOS) por Estado', overview.charts.sosByStatus, 'bg-red-700')}
                </div>
              </div>
            )}

            {tab === 'kpis' && (
              <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-5">
                <h2 className="text-lg font-semibold text-stone-950">Indicadores Operacionais em Tempo Real</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="rounded-xl border border-purple-100 bg-[#FAF7FF] p-4">
                    <p className="text-xs text-stone-500">Comentários Monitorizados</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-[#4C1D95]">{monitoring?.comments.length ?? 0}</p>
                  </div>
                  <div className="rounded-xl border border-purple-100 bg-[#FAF7FF] p-4">
                    <p className="text-xs text-stone-500">Avaliações por Estrelas</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-[#4C1D95]">{monitoring?.stars.length ?? 0}</p>
                  </div>
                  <div className="rounded-xl border border-purple-100 bg-[#FAF7FF] p-4">
                    <p className="text-xs text-stone-500">E-mails de Boas-Vindas</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-[#4C1D95]">
                      {emailLogs.filter((e) => e.status === 'sent').length} enviados
                    </p>
                  </div>
                  <div className="rounded-xl border border-purple-100 bg-[#FAF7FF] p-4">
                    <p className="text-xs text-stone-500">Empresas Apoiantes Activas</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-[#4C1D95]">
                      {companiesList.filter((c) => c.isActive).length}
                    </p>
                  </div>
                  <div className="rounded-xl border border-purple-100 bg-[#FAF7FF] p-4">
                    <p className="text-xs text-stone-500">Entidades Responsáveis</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-[#4C1D95]">{entitiesList.length}</p>
                  </div>
                  <div className="rounded-xl border border-purple-100 bg-[#FAF7FF] p-4">
                    <p className="text-xs text-stone-500">Salas Privadas Comunidade</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-[#4C1D95]">{moderation?.groups.length ?? 0}</p>
                  </div>
                </div>
              </div>
            )}

            {tab === 'recent' && (
              <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                <h2 className="text-lg font-semibold text-stone-950">Actividade Recente da Plataforma</h2>
                <div className="divide-y divide-stone-100 text-xs">
                  {(monitoring?.auditLogs ?? []).slice(0, 25).map((log) => (
                    <div key={log.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <span className="font-mono font-bold text-[#4C1D95]">{log.action}</span>{' '}
                        <span className="text-stone-700">· {log.actorEmail} ({log.actorRole})</span>
                        {log.details && <span className="text-stone-500"> — {log.details}</span>}
                      </div>
                      <span className="text-stone-400 tabular-nums shrink-0">
                        {new Date(log.createdAt).toLocaleString('pt-PT')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* 2. MONITORIZAÇÃO                                               */}
            {/* ============================================================== */}
            {tab === 'mon_publications' && (
              <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-stone-950">Monitorização Global de Publicações</h2>
                    <p className="text-xs text-stone-500">
                      Controlo total sobre todas as publicações, projectos, eventos, actividades, comunicados e galeria da plataforma.
                    </p>
                  </div>
                  {isSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => selectTabWithGroup('quick_publish')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#4C1D95] px-4 py-2 text-xs font-bold text-white hover:bg-[#3B0764]"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Nova Publicação
                    </button>
                  )}
                </div>
                <div className="space-y-4 text-xs">
                  <div>
                    <h3 className="font-bold text-[#4C1D95] mb-2">Notícias & Mural ({monitoring?.publications.news.length ?? 0})</h3>
                    <div className="divide-y divide-stone-100 border border-stone-200 rounded-xl">
                      {(monitoring?.publications.news ?? []).map((n) => {
                        const views = monitoring?.publications.views.find(
                          (v) => v.entityType === 'news' && v.entityId === n.id,
                        )?.viewsCount ?? 0;
                        return (
                          <div key={n.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-semibold text-stone-900 truncate">{n.title}</p>
                              <p className="text-stone-500 tabular-nums">
                                {n.category} · {n.authorName || 'ORERA'} · {n.publishedAt} · {views} visualizações
                              </p>
                            </div>
                            {isSuperAdmin && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    entityType: 'news',
                                    id: n.id,
                                    title: n.title,
                                    meta: `${n.category} · Autor: ${n.authorName || 'ORERA'} · ${n.publishedAt}`,
                                    sourceTable: n.sourceTable,
                                  })
                                }
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 shrink-0"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Eliminar
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <h3 className="font-bold text-[#4C1D95] mb-2">Projectos ({monitoring?.publications.projects.length ?? 0})</h3>
                    <div className="divide-y divide-stone-100 border border-stone-200 rounded-xl">
                      {(monitoring?.publications.projects ?? []).map((p) => {
                        const views = monitoring?.publications.views.find(
                          (v) => v.entityType === 'project' && v.entityId === p.id,
                        )?.viewsCount ?? 0;
                        return (
                          <div key={p.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-semibold text-stone-900 truncate">{p.title}</p>
                              <p className="text-stone-500 tabular-nums">
                                {p.status} · {p.location} · {views} visualizações
                              </p>
                            </div>
                            {isSuperAdmin && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    entityType: 'project',
                                    id: p.id,
                                    title: p.title,
                                    meta: `Projecto · ${p.status} · ${p.location}`,
                                  })
                                }
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 shrink-0"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Eliminar
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <h3 className="font-bold text-[#4C1D95] mb-2">Eventos ({monitoring?.publications.events.length ?? 0})</h3>
                    <div className="divide-y divide-stone-100 border border-stone-200 rounded-xl">
                      {(monitoring?.publications.events ?? []).map((ev) => {
                        const views = monitoring?.publications.views.find(
                          (v) => v.entityType === 'event' && v.entityId === ev.id,
                        )?.viewsCount ?? 0;
                        return (
                          <div key={ev.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-semibold text-stone-900 truncate">{ev.title}</p>
                              <p className="text-stone-500 tabular-nums">
                                {ev.eventDate} · {ev.status} · {views} visualizações
                              </p>
                            </div>
                            {isSuperAdmin && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    entityType: 'event',
                                    id: ev.id,
                                    title: ev.title,
                                    meta: `Evento · ${ev.eventDate} · ${ev.location}`,
                                  })
                                }
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 shrink-0"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Eliminar
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <h3 className="font-bold text-[#4C1D95] mb-2">Actividades ({monitoring?.publications.activities?.length ?? 0})</h3>
                    <div className="divide-y divide-stone-100 border border-stone-200 rounded-xl">
                      {(monitoring?.publications.activities ?? []).map((act) => (
                        <div key={act.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-semibold text-stone-900 truncate">{act.title}</p>
                            <p className="text-stone-500 tabular-nums">
                              {act.activityDate} · {act.location} · {act.status}
                            </p>
                          </div>
                          {isSuperAdmin && (
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  entityType: 'activity',
                                  id: act.id,
                                  title: act.title,
                                  meta: `Actividade · ${act.activityDate} · ${act.location}`,
                                })
                              }
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 shrink-0"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Eliminar
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h3 className="font-bold text-[#4C1D95] mb-2">Comunicados & Galeria/Banner ({(monitoring?.publications.announcements?.length ?? 0) + (monitoring?.publications.gallery?.length ?? 0)})</h3>
                    <div className="divide-y divide-stone-100 border border-stone-200 rounded-xl">
                      {(monitoring?.publications.announcements ?? []).map((ann) => (
                        <div key={`ann-${ann.id}`} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-semibold text-stone-900 truncate">{ann.title}</p>
                            <p className="text-stone-500">Comunicado · Público: {ann.audience}</p>
                          </div>
                          {isSuperAdmin && (
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  entityType: 'announcement',
                                  id: ann.id,
                                  title: ann.title,
                                  meta: `Comunicado · Público: ${ann.audience}`,
                                })
                              }
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 shrink-0"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Eliminar
                            </button>
                          )}
                        </div>
                      ))}
                      {(monitoring?.publications.gallery ?? []).map((gal) => (
                        <div key={`gal-${gal.id}`} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-semibold text-stone-900 truncate">{gal.title}</p>
                            <p className="text-stone-500">
                              {gal.album} · {gal.category}
                            </p>
                          </div>
                          {isSuperAdmin && (
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  entityType: 'gallery',
                                  id: gal.id,
                                  title: gal.title,
                                  meta: `Galeria / Banner · Álbum: ${gal.album}`,
                                })
                              }
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 shrink-0"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Eliminar
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'mon_comments' && (
              <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                <h2 className="text-lg font-semibold text-stone-950">Monitorização de Comentários ({monitoring?.comments.length ?? 0})</h2>
                <div className="divide-y divide-stone-100 text-xs">
                  {(monitoring?.comments ?? []).map((c) => (
                    <div key={c.id} className="py-3 flex items-start justify-between gap-4">
                      <div>
                        <p className="font-semibold text-stone-900">
                          {c.authorName} · <span className="text-[#5B21B6]">{c.entityType} #{c.entityId}</span>
                          {c.editedAt && <span className="ml-1.5 text-stone-400">(Editado)</span>}
                        </p>
                        <p className="mt-1 text-stone-700">{c.content}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteSupabaseComment(c.id);
                          await loadAllAdmin();
                          showSuccess('Comentário removido pela moderação no Supabase.');
                        }}
                        className="rounded border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 shrink-0"
                      >
                        Remover
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'mon_stars' && (
              <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                <h2 className="text-lg font-semibold text-stone-950">Monitorização de Avaliações por Estrelas (1–5)</h2>
                <div className="divide-y divide-stone-100 text-xs">
                  {(monitoring?.stars ?? []).length === 0 ? (
                    <p className="py-6 text-center text-stone-500">Ainda sem avaliações por estrelas registadas.</p>
                  ) : (
                    (monitoring?.stars ?? []).map((s) => (
                      <div key={s.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div>
                          <span className="font-semibold text-stone-900">{s.userName}</span> ({s.userEmail}) ·{' '}
                          <span className="text-[#5B21B6] font-semibold">{s.entityType} #{s.entityId}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 font-bold text-amber-800">
                            <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                            {s.rating}/5
                          </span>
                          <span className="text-stone-400 tabular-nums">
                            {new Date(s.updatedAt).toLocaleDateString('pt-PT')}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {tab === 'mon_members' && (
              <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                <h2 className="text-lg font-semibold text-stone-950">Monitorização de Contas e Consentimentos</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-stone-200 text-stone-500">
                      <tr>
                        <th className="py-2 pr-3">Utilizador</th>
                        <th className="py-2 pr-3">Função</th>
                        <th className="py-2 pr-3">Notificações Navegador</th>
                        <th className="py-2 pr-3">E-mail Boas-Vindas</th>
                        <th className="py-2">Estado Chat</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {(monitoring?.users ?? []).map((u) => (
                        <tr key={u.id}>
                          <td className="py-2.5 pr-3">
                            <p className="font-semibold text-stone-900">{u.displayName}</p>
                            <p className="text-stone-500">{u.email}</p>
                          </td>
                          <td className="py-2.5 pr-3 font-mono">{u.role}</td>
                          <td className="py-2.5 pr-3">{u.notificationPermissionStatus}</td>
                          <td className="py-2.5 pr-3">{u.welcomeEmailSent ? 'Enviado' : 'Pendente'}</td>
                          <td className="py-2.5">
                            {u.chatRestrictedUntil && new Date(u.chatRestrictedUntil) > new Date()
                              ? `Restrito até ${new Date(u.chatRestrictedUntil).toLocaleDateString('pt-PT')}`
                              : 'Activo'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'mon_revisions' && (
              <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                <h2 className="text-lg font-semibold text-stone-950">Histórico de Alterações de Conteúdo ({monitoring?.revisions.length ?? 0})</h2>
                <div className="divide-y divide-stone-100 text-xs">
                  {(monitoring?.revisions ?? []).length === 0 ? (
                    <p className="py-6 text-center text-stone-500">Sem alterações registadas até ao momento.</p>
                  ) : (
                    (monitoring?.revisions ?? []).map((rev) => (
                      <div key={rev.id} className="py-3 space-y-1">
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-mono font-bold text-[#4C1D95]">
                            {rev.action} · {rev.entityType} #{rev.entityId}
                          </span>
                          <span className="text-stone-400 tabular-nums">
                            {new Date(rev.createdAt).toLocaleString('pt-PT')}
                          </span>
                        </div>
                        <p className="text-stone-800">{rev.summary}</p>
                        <p className="text-stone-500">Por {rev.actorEmail} ({rev.actorRole})</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {tab === 'mon_audit' && (
              <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                <h2 className="text-lg font-semibold text-stone-950">Registos de Auditoria Completa</h2>
                <div className="divide-y divide-stone-100 text-xs">
                  {(monitoring?.auditLogs ?? comms?.auditLogs ?? []).map((log) => (
                    <div key={log.id} className="py-2 flex items-center justify-between gap-3">
                      <div>
                        <span className="font-mono font-semibold text-[#4C1D95]">{log.action}</span> ·{' '}
                        {log.actorEmail} ({log.actorRole})
                        {log.details ? ` — ${log.details}` : ''}
                      </div>
                      <span className="text-stone-400 tabular-nums whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString('pt-PT')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* 3. ORERA AI                                                    */}
            {/* ============================================================== */}
            {(tab === 'ai_assistant' || tab === 'ai_insights' || tab === 'ai_alerts' || tab === 'ai_reports') && (
              <div className="space-y-6">
                <div className="rounded-2xl border border-purple-200 bg-white p-6 space-y-4 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#5B21B6]">
                        <Bot className="h-4 w-4" />
                        ORERA AI · Assistente Exclusivo de Administração
                      </span>
                      <h2 className="mt-1 text-lg font-bold text-[#2E1065]">
                        {tab === 'ai_assistant' && 'Assistente Operacional Baseado em Dados Reais'}
                        {tab === 'ai_insights' && 'Análises e Tendências da Plataforma'}
                        {tab === 'ai_alerts' && 'Alertas Críticos e Moderação Pendente'}
                        {tab === 'ai_reports' && 'Relatórios Executivos e Exportação'}
                      </h2>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={() =>
                          handleAskOreraAi(
                            'insights',
                            'Analisa os indicadores actuais reais da ORERA e sugere prioridades administrativas.',
                          )
                        }
                        className="rounded-full border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-[#4C1D95] hover:bg-purple-100"
                      >
                        Gerar Análise Rápida
                      </button>
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={() =>
                          handleAskOreraAi(
                            'alerts',
                            'Resume os alertas pendentes (SOS abertos, casos de moderação e falhas de e-mail).',
                          )
                        }
                        className="rounded-full border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-[#4C1D95] hover:bg-purple-100"
                      >
                        Verificar Alertas
                      </button>
                    </div>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleAskOreraAi(
                        tab === 'ai_insights'
                          ? 'insights'
                          : tab === 'ai_alerts'
                            ? 'alerts'
                            : tab === 'ai_reports'
                              ? 'report'
                              : 'assistant',
                      );
                    }}
                    className="flex flex-col sm:flex-row gap-2"
                  >
                    <input
                      type="text"
                      value={aiPrompt}
                      onChange={(e) => setAiPrompt(e.target.value)}
                      placeholder="Pergunte à ORERA AI sobre métricas reais, candidatos, moderação ou relatórios..."
                      className="flex-1 rounded-xl border border-purple-200 px-4 py-2.5 text-sm"
                    />
                    <button
                      type="submit"
                      disabled={aiLoading || !aiPrompt.trim()}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#4C1D95] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#3B0764] disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {aiLoading ? 'A analisar...' : 'Consultar ORERA AI'}
                    </button>
                  </form>

                  <p className="text-[11px] text-stone-500">
                    Salvaguarda institucional: a ORERA AI analisa exclusivamente registos reais da base de dados, justifica sempre as recomendações e nunca elimina dados nem bloqueia contas automaticamente.
                  </p>
                </div>

                {aiHistory.map((item, idx) => (
                  <div key={idx} className="rounded-2xl border border-purple-200 bg-white p-6 space-y-3">
                    <p className="text-xs font-bold text-[#5B21B6]">Pergunta ({item.mode}): {item.prompt}</p>
                    <div className="text-sm leading-relaxed text-stone-800 whitespace-pre-line">{item.answer}</div>
                    {item.justification && (
                      <div className="rounded-xl border border-purple-100 bg-[#FAF7FF] p-3 text-xs text-[#2E1065]">
                        <strong>Justificação técnica:</strong> {item.justification}
                      </div>
                    )}
                    {item.recommendedActions.length > 0 && (
                      <div className="text-xs text-stone-700">
                        <strong className="text-[#2E1065]">Acções recomendadas:</strong>
                        <ul className="mt-1 list-disc pl-5 space-y-0.5">
                          {item.recommendedActions.map((act, i) => (
                            <li key={i}>{act}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ))}

                {tab === 'ai_reports' && (
                  <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="text-base font-bold text-stone-950">Exportação Oficial CSV / PDF</h3>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-4 py-2 text-xs font-semibold text-white"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Imprimir / PDF
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {[
                        { id: 'members', label: 'Relatório de Membros e Adesões' },
                        { id: 'projects', label: 'Relatório de Projectos' },
                        { id: 'events', label: 'Relatório de Eventos' },
                        { id: 'companies', label: 'Relatório de Empresas Apoiantes' },
                      ].map((rep) => (
                        <div key={rep.id} className="flex items-center justify-between rounded-xl border border-stone-200 bg-[#FAF7FF] p-4">
                          <span className="text-sm font-medium text-stone-900">{rep.label}</span>
                          <button
                            type="button"
                            onClick={() => handleDownloadCsv(rep.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-800"
                          >
                            <Download className="h-3.5 w-3.5" />
                            CSV
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {aiInsights && (
                  <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-3">
                    <h3 className="text-sm font-bold text-stone-950">Registo de Consultas ORERA AI ({aiInsights.aiLogs.length})</h3>
                    <div className="divide-y divide-stone-100 text-xs">
                      {aiInsights.aiLogs.slice(0, 10).map((log) => (
                        <div key={log.id} className="py-2.5">
                          <p className="font-semibold text-[#4C1D95]">
                            [{log.mode}] {log.prompt}
                          </p>
                          <p className="mt-0.5 text-stone-600 line-clamp-2">{log.responseSummary}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* 4. COMUNIDADE (GRUPOS, CONVERSAS, DENÚNCIAS, MODERAÇÃO)        */}
            {/* ============================================================== */}
            {tab === 'comm_groups' && (
              <div className="space-y-6">
                <form onSubmit={handleCreateGroup} className="rounded-xl border border-stone-200 bg-white p-6 space-y-3">
                  <h2 className="text-lg font-semibold text-stone-950">Criar Grupo Privado de Membros</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={newGroupName}
                      onChange={(e) => setNewGroupName(e.target.value)}
                      placeholder="Nome do grupo *"
                      className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      value={newGroupDesc}
                      onChange={(e) => setNewGroupDesc(e.target.value)}
                      placeholder="Finalidade / descrição do grupo"
                      className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <button type="submit" className="rounded-lg bg-[#4C1D95] px-4 py-2 text-xs font-semibold text-white">
                    Criar Sala Privada
                  </button>
                </form>

                <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-3">
                  <h3 className="text-base font-semibold text-stone-950">Grupos Activos ({moderation?.groups.length ?? 0})</h3>
                  <div className="divide-y divide-stone-100 text-sm">
                    {(moderation?.groups ?? []).map((g) => (
                      <div key={g.id} className="py-3 flex items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold text-stone-900">{g.name}</p>
                          <p className="text-xs text-stone-500">{g.description || 'Grupo privado exclusivo para membros ORERA'}</p>
                        </div>
                        <span className="text-xs font-mono text-[#5B21B6]">ID #{g.id}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === 'comm_messages' && (
              <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                <h2 className="text-lg font-semibold text-stone-950">Mensagens Recentes da Comunidade</h2>
                <div className="divide-y divide-stone-100 text-xs">
                  {(moderation?.recentMessages ?? []).map((m) => (
                    <div key={m.id} className="py-3 flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-stone-900">
                          {m.senderName} · Sala #{m.groupId} · <span className="text-[#5B21B6]">{m.moderationStatus}</span>
                          {m.isHidden && <span className="ml-2 text-red-700">(Ocultada)</span>}
                        </p>
                        <p className="mt-1 text-stone-700">{m.content}</p>
                      </div>
                      <span className="text-stone-400 tabular-nums shrink-0">
                        {new Date(m.createdAt).toLocaleString('pt-PT')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'comm_reports' && (
              <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                <h2 className="text-lg font-semibold text-stone-950">Denúncias de Mensagens ({moderation?.reports.length ?? 0})</h2>
                {(moderation?.reports ?? []).length === 0 ? (
                  <p className="py-6 text-center text-sm text-stone-500">Nenhuma denúncia submetida pelos membros.</p>
                ) : (
                  <div className="divide-y divide-stone-100 text-xs">
                    {(moderation?.reports ?? []).map((r) => (
                      <div key={r.id} className="py-3 space-y-1">
                        <p className="font-semibold text-stone-900">
                          Denunciado por {r.reporterName} · Estado: <span className="text-[#5B21B6]">{r.status}</span>
                        </p>
                        <p className="text-stone-600">Motivo: {r.reason}</p>
                        <p className="rounded-lg bg-stone-50 p-2 text-stone-800">{r.messageContent}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'comm_moderation' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-purple-200 bg-[#FAF7FF] p-4 text-xs text-[#2E1065]">
                  <strong>Moderação Contextual com Supervisão Humana:</strong> A IA distingue pedidos de ajuda/SOS, debates educativos e linguagem figurada de assédio real. Nenhuma conta Gmail é bloqueada automaticamente; cabe sempre ao administrador validar e decidir.
                </div>

                {(moderation?.cases ?? []).length === 0 ? (
                  <div className="rounded-xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-500">
                    Nenhum caso pendente de revisão contextual.
                  </div>
                ) : (
                  (moderation?.cases ?? []).map((c) => (
                    <div key={c.id} className="rounded-xl border border-stone-200 bg-white p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-stone-900">
                            Caso #{c.id} · {c.targetUserName || `Utilizador #${c.targetUserId}`}
                          </p>
                          <p className="text-xs text-stone-500">
                            Estado: <strong className="text-[#5B21B6]">{c.aiStatus}</strong> · Risco contextual: {c.aiRiskScore}/100
                          </p>
                        </div>
                        <span className="text-xs text-stone-400 tabular-nums">
                          {new Date(c.createdAt).toLocaleString('pt-PT')}
                        </span>
                      </div>

                      {c.messageContent && (
                        <p className="rounded-lg bg-stone-50 p-3 text-xs text-stone-800">
                          <strong>Conteúdo:</strong> {c.messageContent}
                        </p>
                      )}
                      <p className="text-xs text-stone-700">
                        <strong>Análise ORERA AI:</strong> {c.aiAnalysis}
                      </p>

                      {c.appealText && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                          <strong>Recurso do Membro ({c.appealStatus || 'pendente'}):</strong> {c.appealText}
                        </div>
                      )}

                      {c.humanDecision && (
                        <p className="text-xs font-semibold text-emerald-700">
                          Decisão humana registada: {c.humanDecision} ({c.actionTaken})
                        </p>
                      )}

                      <div className="border-t border-stone-100 pt-3 space-y-2">
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={modDecisionNotes[c.id] ?? ''}
                            onChange={(e) =>
                              setModDecisionNotes((prev) => ({ ...prev, [c.id]: e.target.value }))
                            }
                            placeholder="Nota explicativa / orientação educativa ao membro (opcional)..."
                            className="flex-1 rounded-lg border border-stone-300 px-3 py-1.5 text-xs"
                          />
                          <input
                            type="number"
                            min={1}
                            max={90}
                            value={modRestrictDays[c.id] ?? 3}
                            onChange={(e) =>
                              setModRestrictDays((prev) => ({ ...prev, [c.id]: Number(e.target.value) || 3 }))
                            }
                            className="w-24 rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs"
                            title="Dias de restrição no chat"
                          />
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleModerationDecision(c.id, 'arquivar_normal')}
                            className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800"
                          >
                            Arquivar como Normal
                          </button>
                          <button
                            type="button"
                            onClick={() => handleModerationDecision(c.id, 'aviso_educativo')}
                            className="rounded-lg border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-[#4C1D95]"
                          >
                            Aviso Educativo
                          </button>
                          <button
                            type="button"
                            onClick={() => handleModerationDecision(c.id, 'ocultar_mensagem')}
                            className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800"
                          >
                            Ocultar Mensagem
                          </button>
                          <button
                            type="button"
                            onClick={() => handleModerationDecision(c.id, 'restringir_chat')}
                            className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            Restringir Chat ({modRestrictDays[c.id] ?? 3}d)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleModerationDecision(c.id, 'suspender_membro')}
                            className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            Suspender Membro
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* 5. CONTEÚDOS                                                   */}
            {/* ============================================================== */}
            {tab === 'quick_publish' && isSuperAdmin && (
              <div className="space-y-6">
                <form
                  onSubmit={handleQuickPublish}
                  className="rounded-2xl border border-purple-200 bg-white p-6 space-y-5 shadow-xs"
                >
                  <div>
                    <span className="text-[11px] font-extrabold uppercase tracking-widest text-[#5B21B6]">
                      Exclusivo Superadministrador
                    </span>
                    <h2 className="mt-1 font-serif text-xl font-bold text-[#2E1065]">
                      Publicação no Mural ORERA
                    </h2>
                    <p className="mt-1 text-xs text-stone-500">
                      Escolha o formato da publicação: apenas texto, apenas fotografia da galeria do dispositivo, ou texto acompanhado de fotografia.
                    </p>
                  </div>

                  {/* 3-Mode Selector */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {[
                      { id: 'text', label: 'Apenas Texto', desc: 'Mensagem ou comunicado directo' },
                      { id: 'photo', label: 'Apenas Fotografia', desc: 'Imagem directa da galeria' },
                      { id: 'text_photo', label: 'Texto + Fotografia', desc: 'Publicação completa' },
                    ].map((modeOpt) => {
                      const active = pubMode === modeOpt.id;
                      return (
                        <button
                          key={modeOpt.id}
                          type="button"
                          onClick={() => setPubMode(modeOpt.id as 'text' | 'photo' | 'text_photo')}
                          className={`min-h-[54px] rounded-xl border p-3 text-left transition-all cursor-pointer ${
                            active
                              ? 'border-[#5B21B6] bg-[#FAF7FF] ring-2 ring-[#5B21B6]/20'
                              : 'border-stone-200 bg-white hover:bg-stone-50'
                          }`}
                        >
                          <p className="text-xs font-extrabold text-[#2E1065]">{modeOpt.label}</p>
                          <p className="mt-0.5 text-[11px] text-stone-500">{modeOpt.desc}</p>
                        </button>
                      );
                    })}
                  </div>

                  {pubMode !== 'photo' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={pubTitle}
                          onChange={(e) => setPubTitle(e.target.value)}
                          placeholder="Título (opcional)"
                          className="rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm"
                        />
                        <input
                          type="text"
                          value={pubCategory}
                          onChange={(e) => setPubCategory(e.target.value)}
                          placeholder="Categoria (ex: Comunidade)"
                          className="rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm"
                        />
                      </div>
                      <textarea
                        rows={4}
                        value={pubText}
                        onChange={(e) => setPubText(e.target.value)}
                        placeholder="Escreva o conteúdo da sua publicação..."
                        className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm"
                      />
                    </div>
                  )}

                  {pubMode !== 'text' && (
                    <DevicePhotoPicker
                      value={pubImageData}
                      onChange={setPubImageData}
                      onFileSelect={setPubFilePayload}
                      label="Fotografia da Galeria do Dispositivo"
                      helperText={
                        pubMode === 'photo'
                          ? 'Seleccione uma fotografia da galeria para publicar.'
                          : 'Seleccione uma fotografia da galeria para acompanhar o texto.'
                      }
                      disabled={pubSubmitting}
                    />
                  )}

                  {pubFeedback && <DiagnosticFeedbackBox feedback={pubFeedback} />}

                  <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-purple-100">
                    {(pubTitle || pubText || pubImageData) && (
                      <button
                        type="button"
                        disabled={pubSubmitting}
                        onClick={() => {
                          setPubTitle('');
                          setPubText('');
                          setPubImageData('');
                          setPubFilePayload(null);
                          setPubFeedback(null);
                        }}
                        className="min-h-[44px] rounded-full border border-stone-300 px-5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-60"
                      >
                        Limpar
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={pubSubmitting}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-6 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white shadow-sm hover:from-[#4C1D95] hover:to-[#3B0764] disabled:opacity-60"
                    >
                      {pubSubmitting && <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                      {pubSubmitting ? 'A publicar...' : 'Publicar'}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {tab === 'news' && (
              <div className="space-y-6">
                <form onSubmit={handleCreateNews} className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                  <h2 className="text-lg font-semibold text-stone-950">Publicar Notícia</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input type="text" required value={newsTitle} onChange={(e) => setNewsTitle(e.target.value)} placeholder="Título da notícia *" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    <input type="text" required value={newsCat} onChange={(e) => setNewsCat(e.target.value)} placeholder="Categoria" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  </div>
                  <input type="text" required value={newsExcerpt} onChange={(e) => setNewsExcerpt(e.target.value)} placeholder="Resumo breve *" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  <textarea required rows={3} value={newsContent} onChange={(e) => setNewsContent(e.target.value)} placeholder="Corpo completo da notícia *" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  <DevicePhotoPicker
                    value={newsCoverData}
                    onChange={setNewsCoverData}
                    onFileSelect={setNewsFilePayload}
                    label="Fotografia de Capa (opcional — Galeria do Dispositivo)"
                  />
                  {newsFeedback && <DiagnosticFeedbackBox feedback={newsFeedback} />}
                  <button type="submit" disabled={contentBusy} className="min-h-[44px] rounded-lg bg-[#4C1D95] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-60">{contentBusy ? 'A publicar...' : 'Publicar Notícia'}</button>
                </form>

                <div className="rounded-xl border border-stone-200 bg-white p-6 divide-y divide-stone-100">
                  {publicData.news.map((n) => (
                    <div key={n.id} className="py-3 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium text-stone-900">{n.title}</p>
                        <p className="text-xs text-stone-500">{n.category} · {n.publishedAt} · Por {n.authorName}</p>
                      </div>
                      {isSuperAdmin && (
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              entityType: 'news',
                              id: n.id,
                              title: n.title,
                              meta: `Notícia · ${n.category} · ${n.publishedAt}`,
                            })
                          }
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Eliminar
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'projects' && (
              <div className="space-y-6">
                <form onSubmit={handleCreateProject} className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                  <h2 className="text-lg font-semibold text-stone-950">Novo Projecto</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input type="text" required value={projTitle} onChange={(e) => setProjTitle(e.target.value)} placeholder="Título do projecto *" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    <input type="text" required value={projCat} onChange={(e) => setProjCat(e.target.value)} placeholder="Categoria *" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    <input type="text" required value={projLocation} onChange={(e) => setProjLocation(e.target.value)} placeholder="Localização *" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <textarea required rows={2} value={projDesc} onChange={(e) => setProjDesc(e.target.value)} placeholder="Descrição *" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    <textarea required rows={2} value={projObj} onChange={(e) => setProjObj(e.target.value)} placeholder="Objectivos *" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  </div>
                  <DevicePhotoPicker
                    value={projImageData}
                    onChange={setProjImageData}
                    onFileSelect={setProjFilePayload}
                    label="Fotografia do Projecto (opcional — Galeria do Dispositivo)"
                  />
                  {projFeedback && <DiagnosticFeedbackBox feedback={projFeedback} />}
                  <div className="flex items-center justify-between gap-3">
                    <select value={projStatus} onChange={(e) => setProjStatus(e.target.value)} className="rounded-lg border border-stone-300 px-3 py-2 text-sm">
                      {['Planeado', 'Em execução', 'Suspenso', 'Concluído'].map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                    <button type="submit" disabled={contentBusy} className="min-h-[44px] rounded-lg bg-[#4C1D95] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-60">{contentBusy ? 'A publicar...' : 'Criar Projecto'}</button>
                  </div>
                </form>

                <div className="rounded-xl border border-stone-200 bg-white p-6 divide-y divide-stone-200">
                  {publicData.projects.map((p) => (
                    <div key={p.id} className="py-3 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-stone-900">{p.title}</p>
                        <p className="text-xs text-stone-500">{p.category} · {p.status} · {p.location}</p>
                      </div>
                      {isSuperAdmin && (
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              entityType: 'project',
                              id: p.id,
                              title: p.title,
                              meta: `Projecto · ${p.status} · ${p.location}`,
                            })
                          }
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Eliminar
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'events' && (
              <div className="space-y-6">
                <form onSubmit={handleCreateEvent} className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                  <h2 className="text-lg font-semibold text-stone-950">Criar Evento</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input type="text" required value={evTitle} onChange={(e) => setEvTitle(e.target.value)} placeholder="Título do evento *" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    <input type="date" required value={evDate} onChange={(e) => setEvDate(e.target.value)} className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    <input type="text" required value={evLoc} onChange={(e) => setEvLoc(e.target.value)} placeholder="Local *" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input type="time" value={evTime} onChange={(e) => setEvTime(e.target.value)} className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    <input type="number" value={evMax} onChange={(e) => setEvMax(e.target.value)} placeholder="Limite de participantes (opcional)" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  </div>
                  <textarea required rows={2} value={evDesc} onChange={(e) => setEvDesc(e.target.value)} placeholder="Descrição do evento *" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  <DevicePhotoPicker
                    value={evImageData}
                    onChange={setEvImageData}
                    onFileSelect={setEvFilePayload}
                    label="Fotografia do Evento (opcional — Galeria do Dispositivo)"
                  />
                  {evFeedback && <DiagnosticFeedbackBox feedback={evFeedback} />}
                  <button type="submit" disabled={contentBusy} className="min-h-[44px] rounded-lg bg-[#4C1D95] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-60">
                    {contentBusy ? 'A publicar...' : 'Publicar Evento'}
                  </button>
                </form>

                <div className="rounded-xl border border-stone-200 bg-white p-6 divide-y divide-stone-100">
                  {publicData.events.map((ev) => (
                    <div key={ev.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-stone-900">{ev.title}</p>
                        <p className="text-xs text-stone-500 tabular-nums">
                          {ev.eventDate} · {ev.location} · Estado: {ev.status} · Inscritas: {ev.registeredCount ?? 0}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <select value={ev.status} onChange={(e) => handleUpdateEventStatus(ev.id, e.target.value)} className="rounded border border-stone-300 px-2 py-1 text-xs font-medium text-stone-800">
                          <option value="Publicado">Publicado</option>
                          <option value="Concluído">Concluído</option>
                          <option value="Cancelado">Cancelado</option>
                        </select>
                        <button type="button" onClick={() => handleViewRegistrations(ev.id)} className="rounded border border-stone-300 px-3 py-1 text-xs font-semibold text-stone-700">
                          Ver Inscritas
                        </button>
                        {isSuperAdmin && (
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                entityType: 'event',
                                id: ev.id,
                                title: ev.title,
                                meta: `Evento · ${ev.eventDate} · ${ev.location}`,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Eliminar
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {eventRegs && (
                    <div className="pt-4 mt-2">
                      <p className="text-xs font-semibold text-[#4C1D95]">Inscritas no Evento #{eventRegs.eventId} ({eventRegs.rows.length})</p>
                      <ul className="mt-2 space-y-1 text-xs text-stone-700">
                        {eventRegs.rows.map((r) => (
                          <li key={r.id}>· {r.participantName} ({r.participantEmail})</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === 'gallery' && (
              <div className="space-y-6">
                <form onSubmit={handleCreateGalleryItem} className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                  <h2 className="text-lg font-semibold text-stone-950">Adicionar Fotografia à Galeria Pública</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input type="text" value={galTitle} onChange={(e) => setGalTitle(e.target.value)} placeholder="Título (opcional)" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    <input type="text" value={galAlbum} onChange={(e) => setGalAlbum(e.target.value)} placeholder="Álbum" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    <input type="text" value={galCat} onChange={(e) => setGalCat(e.target.value)} placeholder="Categoria" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  </div>
                  <input type="text" value={galCaption} onChange={(e) => setGalCaption(e.target.value)} placeholder="Legenda (opcional)" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  <DevicePhotoPicker
                    value={galUrl}
                    onChange={setGalUrl}
                    onFileSelect={setGalFilePayload}
                    label="Seleccionar Fotografia da Galeria do Dispositivo *"
                  />
                  {galFeedback && <DiagnosticFeedbackBox feedback={galFeedback} />}
                  <button type="submit" disabled={!galUrl || contentBusy} className="min-h-[44px] rounded-lg bg-[#4C1D95] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50">
                    {contentBusy ? 'A publicar...' : 'Publicar na Galeria'}
                  </button>
                </form>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {publicData.gallery.map((g) => (
                    <div key={g.id} className="rounded-xl border border-stone-200 bg-white overflow-hidden">
                      <img src={resolveAssetUrl(g.mediaUrl)} alt={g.title} className="h-44 w-full object-cover" />
                      <div className="p-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#5B21B6]">{g.album} · {g.category}</p>
                          <p className="text-sm font-semibold text-stone-900 truncate">{g.title}</p>
                        </div>
                        {isSuperAdmin && (
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                entityType: 'gallery',
                                id: g.id,
                                title: g.title,
                                meta: `Galeria · ${g.album}`,
                              })
                            }
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 shrink-0"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Eliminar
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'carousel' && (
              <div className="space-y-6">
                <form onSubmit={handleAddHeroSlide} className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                  <div>
                    <h2 className="text-lg font-semibold text-stone-950">Banner Principal</h2>
                    <p className="text-xs text-stone-500 mt-0.5">
                      Publique fotografia, texto institucional ou texto com fotografia no carrossel inicial.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {[
                      { id: 'photo', label: 'Apenas Fotografia' },
                      { id: 'text', label: 'Apenas Texto' },
                      { id: 'text_photo', label: 'Texto + Fotografia' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSlideMode(opt.id as 'photo' | 'text' | 'text_photo')}
                        className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                          slideMode === opt.id
                            ? 'border-[#5B21B6] bg-[#FAF7FF] text-[#4C1D95]'
                            : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {slideMode !== 'text' && (
                    <DevicePhotoPicker
                      value={slideFileData}
                      onChange={setSlideFileData}
                      onFileSelect={setSlideFilePayload}
                      label="Fotografia do Banner (Galeria do Dispositivo)"
                      disabled={slideUploading}
                    />
                  )}

                  {slideMode !== 'photo' && (
                    <div className="space-y-3">
                      <input
                        type="text"
                        value={slideAlt}
                        onChange={(e) => setSlideAlt(e.target.value)}
                        placeholder="Título do banner"
                        className="w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm"
                      />
                      <textarea
                        rows={2}
                        value={slideCaption}
                        onChange={(e) => setSlideCaption(e.target.value)}
                        placeholder="Legenda ou texto exibido no banner..."
                        className="w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm"
                      />
                    </div>
                  )}

                  {slideFeedback && <DiagnosticFeedbackBox feedback={slideFeedback} />}

                  <button
                    type="submit"
                    disabled={slideUploading}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#4C1D95] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#3B0764] disabled:opacity-50"
                  >
                    {slideUploading && <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                    {slideUploading ? 'A publicar...' : 'Publicar no Banner'}
                  </button>
                </form>

                {editingSlideId !== null && (
                  <form
                    onSubmit={handleSaveEditSlide}
                    className="rounded-xl border border-purple-300 bg-[#FAF7FF] p-5 space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-[#2E1065]">
                        Editar Banner #{editingSlideId}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setEditingSlideId(null)}
                        className="rounded-full p-1.5 text-stone-500 hover:bg-purple-100"
                        aria-label="Cancelar edição"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={editSlideAlt}
                      onChange={(e) => setEditSlideAlt(e.target.value)}
                      placeholder="Título do banner"
                      className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                    />
                    <textarea
                      rows={2}
                      value={editSlideCaption}
                      onChange={(e) => setEditSlideCaption(e.target.value)}
                      placeholder="Legenda ou texto"
                      className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                    />
                    <DevicePhotoPicker
                      value={editSlideImageData}
                      onChange={setEditSlideImageData}
                      onFileSelect={setEditSlideFilePayload}
                      label="Substituir Fotografia (opcional)"
                      disabled={editSlideSaving}
                    />
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingSlideId(null)}
                        className="min-h-[44px] rounded-full border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-stone-700"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={editSlideSaving}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#4C1D95] px-5 py-2 text-xs font-bold text-white disabled:opacity-60"
                      >
                        {editSlideSaving ? 'A guardar...' : 'Guardar Alterações'}
                      </button>
                    </div>
                  </form>
                )}

                <div className="rounded-xl border border-stone-200 bg-white p-4 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {heroSlides.length === 0 ? (
                    <p className="col-span-full py-6 text-center text-xs text-stone-500">
                      Ainda sem banners publicados.
                    </p>
                  ) : (
                    heroSlides.map((slide, index) => {
                      const active = slide.isActive !== false;
                      return (
                        <div
                          key={slide.id}
                          className={`overflow-hidden rounded-xl border bg-[#FAF9FC] ${
                            active ? 'border-stone-200' : 'border-amber-200 opacity-80'
                          }`}
                        >
                          {slide.image ? (
                            <img
                              src={resolveAssetUrl(slide.image)}
                              alt={slide.alt}
                              loading="lazy"
                              className="aspect-[16/9] w-full object-cover"
                            />
                          ) : (
                            <div className="aspect-[16/9] w-full bg-gradient-to-br from-[#2E1065] via-[#4C1D95] to-[#5B21B6] p-5 flex flex-col justify-center text-white">
                              <p className="text-[10px] font-bold uppercase tracking-wider text-purple-200">
                                Texto Institucional
                              </p>
                              <p className="mt-1 font-serif text-base font-bold line-clamp-2">
                                {slide.alt}
                              </p>
                              {slide.caption && (
                                <p className="mt-1 text-xs text-purple-100 line-clamp-2">
                                  {slide.caption}
                                </p>
                              )}
                            </div>
                          )}
                          <div className="space-y-3 p-3.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-stone-900">
                                  #{index + 1} · {slide.alt}
                                </p>
                                {slide.caption && (
                                  <p className="truncate text-[11px] text-stone-500">
                                    {slide.caption}
                                  </p>
                                )}
                              </div>
                              <span
                                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  active
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                                }`}
                              >
                                {active ? 'Activo' : 'Inactivo'}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleToggleSlideActive(slide)}
                                className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                              >
                                {active ? (
                                  <>
                                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                                    Ocultar
                                  </>
                                ) : (
                                  <>
                                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                    Activar
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStartEditSlide(slide)}
                                className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-purple-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#4C1D95] hover:bg-purple-50"
                              >
                                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                                Editar
                              </button>
                              {isSuperAdmin && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteTarget({
                                      entityType: 'hero_slide',
                                      id: slide.id,
                                      title: slide.alt,
                                      meta: `Banner Principal #${index + 1}`,
                                    })
                                  }
                                  className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 ml-auto"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  Eliminar
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {tab === 'documents' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <form onSubmit={handleCreateAnnouncement} className="rounded-xl border border-stone-200 bg-white p-5 space-y-3">
                    <h3 className="text-base font-semibold text-stone-950">Publicar Comunicado</h3>
                    <input type="text" required value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} placeholder="Título *" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    <select value={annAudience} onChange={(e) => setAnnAudience(e.target.value)} className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm">
                      <option value="todos">Todos (Público e Membros)</option>
                      <option value="membros">Apenas Membros</option>
                    </select>
                    <textarea required rows={2} value={annContent} onChange={(e) => setAnnContent(e.target.value)} placeholder="Texto do comunicado *" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    <button type="submit" className="rounded-lg bg-[#4C1D95] px-4 py-2 text-xs font-semibold text-white">Publicar Comunicado</button>
                  </form>

                  <form onSubmit={handleCreateDocument} className="rounded-xl border border-stone-200 bg-white p-5 space-y-3">
                    <h3 className="text-base font-semibold text-stone-950">Adicionar Documento</h3>
                    <input type="text" required value={docTitle} onChange={(e) => setDocTitle(e.target.value)} placeholder="Título do documento *" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    <div className="grid grid-cols-2 gap-2">
                      <select value={docCat} onChange={(e) => setDocCat(e.target.value)} className="rounded-lg border border-stone-300 px-3 py-2 text-sm">
                        <option value="Relatório">Relatório</option>
                        <option value="Estatutos">Estatutos</option>
                        <option value="Manual">Manual</option>
                        <option value="Política">Política</option>
                      </select>
                      <select value={docVis} onChange={(e) => setDocVis(e.target.value)} className="rounded-lg border border-stone-300 px-3 py-2 text-sm">
                        <option value="publico">Público</option>
                        <option value="membros">Membros</option>
                      </select>
                    </div>
                    <textarea required rows={2} value={docDesc} onChange={(e) => setDocDesc(e.target.value)} placeholder="Descrição *" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    <button type="submit" className="rounded-lg bg-[#4C1D95] px-4 py-2 text-xs font-semibold text-white">Guardar Documento</button>
                  </form>
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* 6. GESTÃO INSTITUCIONAL                                        */}
            {/* ============================================================== */}
            {tab === 'candidates' && (
              <div className="rounded-xl border border-stone-200 bg-white p-6">
                {selectedCandidate ? (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between border-b border-stone-100 pb-4">
                      <button type="button" onClick={() => setSelectedCandidate(null)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4C1D95] hover:underline">
                        <ArrowLeft className="h-4 w-4" />
                        Voltar à lista de candidatos
                      </button>
                      {selectedCandidate.createdAt && (
                        <span className="text-xs text-stone-400 tabular-nums">
                          {new Date(selectedCandidate.createdAt).toLocaleString('pt-PT')}
                        </span>
                      )}
                    </div>
                    <h2 className="text-xl font-bold text-stone-950">{selectedCandidate.displayName}</h2>
                    <p className="text-xs text-stone-500">{selectedCandidate.email} · {selectedCandidate.memberType}</p>
                    <p className="rounded-xl bg-[#FAF9FC] p-4 text-sm text-stone-800">{selectedCandidate.motivation || 'Sem motivação registada.'}</p>
                    <div className="flex justify-end gap-3">
                      <button type="button" disabled={candidateSaving} onClick={() => handleMemberStatus(selectedCandidate.membershipId, 'rejeitado')} className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700">
                        <XCircle className="h-4 w-4" />
                        Rejeitar
                      </button>
                      <button type="button" disabled={candidateSaving} onClick={() => handleMemberStatus(selectedCandidate.membershipId, 'aprovado')} className="inline-flex items-center gap-1.5 rounded-lg bg-[#4C1D95] px-4 py-2 text-xs font-semibold text-white">
                        <CheckCircle2 className="h-4 w-4" />
                        Aceitar Membro
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <h2 className="text-lg font-semibold text-stone-950">Candidatos a Membro ({pendingCandidates.length})</h2>
                    {pendingCandidates.length === 0 ? (
                      <p className="py-8 text-center text-sm text-stone-500">Não existem candidatos pendentes neste momento.</p>
                    ) : (
                      <ol className="divide-y divide-stone-100 rounded-xl border border-stone-200">
                        {pendingCandidates.map((c) => (
                          <li key={c.membershipId}>
                            <button type="button" onClick={() => setSelectedCandidate(c)} className="w-full px-4 py-3 text-left text-sm font-medium text-stone-900 hover:bg-purple-50">
                              {c.displayName}
                            </button>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}
              </div>
            )}

            {tab === 'members' && (
              <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-semibold text-stone-950">Membros &amp; Cartões Digitais</h2>
                  <div className="flex gap-2">
                    <input type="search" value={memberSearch} onChange={(e) => setMemberSearch(e.target.value)} placeholder="Pesquisar membro..." className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs" />
                    <button type="button" onClick={loadAllAdmin} className="rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white">Filtrar</button>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-stone-200 text-stone-500">
                      <tr>
                        <th className="py-2 pr-3">Membro</th>
                        <th className="py-2 pr-3">Estado</th>
                        <th className="py-2 pr-3">Cartão</th>
                        <th className="py-2 text-right">Acções</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {membersList.map((m) => (
                        <tr key={m.membershipId}>
                          <td className="py-2.5 pr-3">
                            <p className="font-semibold text-stone-900">{m.displayName}</p>
                            <p className="text-stone-500">{m.email}</p>
                          </td>
                          <td className="py-2.5 pr-3 capitalize">{m.status}</td>
                          <td className="py-2.5 pr-3 font-mono">{m.cardNumber ?? '—'} ({m.cardStatus ?? 'N/E'})</td>
                          <td className="py-2.5 text-right space-x-1 whitespace-nowrap">
                            <button type="button" onClick={() => handleMemberStatus(m.membershipId, 'aprovado')} className="rounded bg-emerald-700 px-2.5 py-1 text-white font-semibold">
                              Aprovar
                            </button>
                            {m.cardNumber && (
                              <button type="button" onClick={() => handleCardStatusToggle(m.membershipId, m.cardStatus, m.userUid)} className="rounded bg-[#4C1D95] px-2.5 py-1 text-white font-semibold">
                                {m.cardStatus === 'ativo' ? 'Desactivar' : 'Activar'}
                              </button>
                            )}
                            <button type="button" onClick={() => handleMemberStatus(m.membershipId, 'suspenso')} className="rounded bg-amber-600 px-2.5 py-1 text-white font-semibold">
                              Suspender
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'companies' && (
              <div className="space-y-6">
                <form onSubmit={handleCreateCompany} className="rounded-xl border border-stone-200 bg-white p-6 space-y-3">
                  <h2 className="text-lg font-semibold text-stone-950">Registar Empresa que Apoia a ORERA</h2>
                  <p className="text-xs text-stone-500">Nenhuma empresa fictícia existe por defeito. Adicione aqui apenas empresas reais verificadas pela administração.</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input type="text" required value={coName} onChange={(e) => setCoName(e.target.value)} placeholder="Nome da empresa / instituição *" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    <input type="text" required value={coType} onChange={(e) => setCoType(e.target.value)} placeholder="Tipo de apoio (Ex: Material escolar, Bolsas)" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input type="url" value={coWebsite} onChange={(e) => setCoWebsite(e.target.value)} placeholder="Website oficial (https://...)" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    <div className="flex gap-2">
                      <input type="url" value={coLogoUrl} onChange={(e) => setCoLogoUrl(e.target.value)} placeholder="URL do logótipo (opcional)" className="flex-1 rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                      <label className="cursor-pointer rounded-lg border border-purple-200 bg-purple-50 px-3 py-2 text-xs font-semibold text-[#4C1D95] whitespace-nowrap">
                        Upload Logo
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="sr-only"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (f) setCoLogoUrl(await compressImageFile(f, 600, 600));
                          }}
                        />
                      </label>
                    </div>
                  </div>
                  <textarea required rows={3} value={coDesc} onChange={(e) => setCoDesc(e.target.value)} placeholder="Descrição institucional do apoio prestado à ORERA *" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  <button type="submit" className="rounded-lg bg-[#4C1D95] px-5 py-2 text-xs font-semibold text-white">Publicar Empresa Apoiante</button>
                </form>

                <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-3">
                  <h3 className="text-base font-semibold text-stone-950">Empresas Registadas ({companiesList.length})</h3>
                  {companiesList.length === 0 ? (
                    <p className="text-sm text-stone-500">Nenhuma empresa registada até ao momento.</p>
                  ) : (
                    <div className="divide-y divide-stone-100">
                      {companiesList.map((co) => (
                        <div key={co.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-bold text-stone-900">{co.name} · <span className="text-xs font-semibold text-[#5B21B6]">{co.supportType}</span></p>
                            <p className="text-xs text-stone-600">{co.description}</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button type="button" onClick={() => handleToggleCompanyActive(co)} className="rounded border border-stone-300 px-2.5 py-1 text-xs font-semibold">
                              {co.isActive ? 'Ocultar' : 'Publicar'}
                            </button>
                            <button type="button" onClick={() => handleDeleteCompany(co.id)} className="rounded border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700">
                              Remover
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === 'entities' && (
              <div className="space-y-6">
                <form onSubmit={handleCreateEntity} className="rounded-xl border border-stone-200 bg-white p-6 space-y-3">
                  <h2 className="text-lg font-semibold text-stone-950">Adicionar Entidade Responsável</h2>
                  <p className="text-xs text-stone-500">Registe apenas titulares e cargos reais aprovados pela ORERA.</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input type="text" required value={entName} onChange={(e) => setEntName(e.target.value)} placeholder="Nome completo *" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    <input type="text" required value={entRole} onChange={(e) => setEntRole(e.target.value)} placeholder="Cargo / Função oficial *" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input type="text" required value={entArea} onChange={(e) => setEntArea(e.target.value)} placeholder="Área de responsabilidade *" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    <input type="number" value={entOrder} onChange={(e) => setEntOrder(e.target.value)} placeholder="Ordem" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    <label className="cursor-pointer flex items-center justify-center rounded-lg border border-purple-200 bg-purple-50 px-3 py-2 text-xs font-semibold text-[#4C1D95]">
                      {entPhotoUrl ? 'Foto carregada' : 'Upload Fotografia'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (f) setEntPhotoUrl(await compressImageFile(f, 600, 600));
                        }}
                      />
                    </label>
                  </div>
                  <textarea required rows={3} value={entBio} onChange={(e) => setEntBio(e.target.value)} placeholder="Biografia institucional completa *" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  <button type="submit" className="rounded-lg bg-[#4C1D95] px-5 py-2 text-xs font-semibold text-white">Guardar Entidade Responsável</button>
                </form>

                <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-3">
                  <h3 className="text-base font-semibold text-stone-950">Entidades Registadas ({entitiesList.length})</h3>
                  {entitiesList.length === 0 ? (
                    <p className="text-sm text-stone-500">Nenhuma entidade registada até ao momento.</p>
                  ) : (
                    <div className="divide-y divide-stone-100">
                      {entitiesList.map((ent) => (
                        <div key={ent.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-bold text-stone-900">#{ent.displayOrder} {ent.fullName} · <span className="text-xs font-semibold text-[#5B21B6]">{ent.roleTitle}</span></p>
                            <p className="text-xs text-stone-600">{ent.responsibilityArea}</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button type="button" onClick={() => handleToggleEntityActive(ent)} className="rounded border border-stone-300 px-2.5 py-1 text-xs font-semibold">
                              {ent.isActive ? 'Ocultar' : 'Publicar'}
                            </button>
                            <button type="button" onClick={() => handleDeleteEntity(ent.id)} className="rounded border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700">
                              Remover
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === 'activities' && (
              <div className="space-y-6">
                <form onSubmit={handleCreateActivity} className="rounded-xl border border-stone-200 bg-white p-6 space-y-3">
                  <h2 className="text-lg font-semibold text-stone-950">Registar Actividade Associativa</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input type="text" required value={actTitle} onChange={(e) => setActTitle(e.target.value)} placeholder="Título *" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    <input type="date" value={actDate} onChange={(e) => setActDate(e.target.value)} className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    <input type="text" value={actLoc} onChange={(e) => setActLoc(e.target.value)} placeholder="Local" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  </div>
                  <input type="number" value={actPart} onChange={(e) => setActPart(e.target.value)} placeholder="Participantes" className="w-40 rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  <textarea required rows={2} value={actDesc} onChange={(e) => setActDesc(e.target.value)} placeholder="Descrição da actividade *" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  <button type="submit" className="rounded-lg bg-[#4C1D95] px-4 py-2 text-xs font-semibold text-white">Registar Actividade</button>
                </form>

                <div className="rounded-xl border border-stone-200 bg-white p-6 divide-y divide-stone-100">
                  {publicData.activities.map((a) => (
                    <div key={a.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-stone-900">{a.title}</p>
                        <p className="text-xs text-stone-500">{a.activityDate} · {a.location} · {a.participantsCount} participantes</p>
                      </div>
                      <button type="button" onClick={() => handleDeleteActivity(a.id)} className="text-xs text-red-700 hover:underline">
                        Remover
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'sos' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900">
                  <strong>Área Confidencial SOS:</strong> Acesso exclusivo para triagem e protecção urgente de vítimas.
                </div>
                {sosList.map((sr) => (
                  <div key={sr.id} className="rounded-xl border border-stone-200 bg-white p-5 space-y-2">
                    <div className="flex flex-wrap justify-between gap-2">
                      <span className="font-mono text-sm font-bold text-red-700">{sr.referenceCode} · {sr.violenceType} ({sr.urgency})</span>
                      <span className="text-xs font-semibold text-[#4C1D95]">{sr.status}</span>
                    </div>
                    <p className="text-sm font-semibold text-stone-900">Telemóvel: {sr.phone} {sr.location ? `· ${sr.location}` : ''}</p>
                    <p className="rounded-lg bg-stone-50 p-3 text-xs text-stone-700">{sr.description}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSos(sr);
                        setSosStatus(sr.status);
                        setSosAssigned(sr.assignedTo ?? session.user.displayName);
                        setSosNotes(sr.confidentialNotes ?? '');
                      }}
                      className="rounded-lg bg-[#4C1D95] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Atualizar Atendimento
                    </button>
                  </div>
                ))}

                {editingSos && (
                  <form onSubmit={handleSaveSos} className="rounded-xl border border-purple-200 bg-white p-5 space-y-3">
                    <h3 className="text-sm font-bold text-stone-950">Atualizar Caso {editingSos.referenceCode}</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <select value={sosStatus} onChange={(e) => setSosStatus(e.target.value)} className="rounded-lg border border-stone-300 px-3 py-2 text-sm">
                        {['Novo', 'Em Contacto', 'Em Acompanhamento', 'Encaminhado', 'Resolvido'].map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                      <input type="text" value={sosAssigned} onChange={(e) => setSosAssigned(e.target.value)} placeholder="Responsável" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    </div>
                    <textarea rows={3} value={sosNotes} onChange={(e) => setSosNotes(e.target.value)} placeholder="Notas confidenciais..." className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                    <div className="flex gap-2">
                      <button type="submit" className="rounded-lg bg-[#4C1D95] px-4 py-2 text-xs font-semibold text-white">Guardar</button>
                      <button type="button" onClick={() => setEditingSos(null)} className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700">Cancelar</button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {tab === 'support_page' && (
              <form onSubmit={handleSaveSupportConfig} className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                <h2 className="text-lg font-semibold text-stone-950">Conteúdo da Secção &ldquo;Apoiar a ORERA&rdquo;</h2>
                <p className="text-xs text-stone-500">Nenhuma conta bancária ou dado financeiro fictício é exibido; use apenas os canais oficiais confirmados pela administração.</p>
                <input type="text" value={supportForm.title} onChange={(e) => setSupportForm({ ...supportForm, title: e.target.value })} placeholder="Título principal" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                <textarea rows={2} value={supportForm.subtitle} onChange={(e) => setSupportForm({ ...supportForm, subtitle: e.target.value })} placeholder="Introdução" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <textarea rows={3} value={supportForm.institutionalText} onChange={(e) => setSupportForm({ ...supportForm, institutionalText: e.target.value })} placeholder="Apoio Institucional" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  <textarea rows={3} value={supportForm.materialText} onChange={(e) => setSupportForm({ ...supportForm, materialText: e.target.value })} placeholder="Apoio Material" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  <textarea rows={3} value={supportForm.technicalText} onChange={(e) => setSupportForm({ ...supportForm, technicalText: e.target.value })} placeholder="Apoio Técnico" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  <textarea rows={3} value={supportForm.volunteerText} onChange={(e) => setSupportForm({ ...supportForm, volunteerText: e.target.value })} placeholder="Voluntariado" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                </div>
                <label className="flex items-center gap-2 text-xs text-stone-700">
                  <input type="checkbox" checked={supportForm.volunteerEnabled} onChange={(e) => setSupportForm({ ...supportForm, volunteerEnabled: e.target.checked })} />
                  Mostrar cartão e opção de candidatura para voluntariado
                </label>
                <textarea rows={2} value={supportForm.contactNote} onChange={(e) => setSupportForm({ ...supportForm, contactNote: e.target.value })} placeholder="Nota sobre contactos oficiais" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                <button type="submit" className="rounded-lg bg-[#4C1D95] px-5 py-2.5 text-xs font-semibold text-white">Guardar Secção Apoiar a ORERA</button>
              </form>
            )}

            {/* ============================================================== */}
            {/* 7. CONFIGURAÇÕES                                               */}
            {/* ============================================================== */}
            {tab === 'users' && (
              <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                <h2 className="text-lg font-semibold text-stone-950">Utilizadores Registados ({usersList.length})</h2>
                <div className="divide-y divide-stone-100 text-xs">
                  {usersList.map((u) => (
                    <div key={u.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-stone-900">{u.displayName}</p>
                        <p className="text-stone-500">{u.email}</p>
                      </div>
                      <span className="rounded-full bg-purple-50 px-2.5 py-0.5 font-mono font-bold text-[#4C1D95]">{u.role}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'rbac' && (
              <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                <h2 className="text-lg font-semibold text-stone-950">Permissões e Hierarquia</h2>
                <p className="text-xs text-stone-500">
                  A função <strong>superadministrador</strong> é verificada exclusivamente via conta Google confirmada (<code>oficiorachide2003@gmail.com</code>) e nunca pode ser atribuída por formulário.
                </p>
                <div className="divide-y divide-stone-100">
                  {usersList.map((u) => (
                    <div key={u.id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-stone-900">{u.displayName}</p>
                        <p className="text-xs text-stone-500">{u.email}</p>
                      </div>
                      {u.role === 'superadministrador' ? (
                        <span className="rounded-full bg-[#4C1D95] px-3 py-1 text-xs font-bold text-white">
                          superadministrador (Verificado)
                        </span>
                      ) : (
                        <select
                          value={u.role}
                          onChange={(e) => handleRoleChange(u.id, e.target.value)}
                          className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-800"
                        >
                          {ASSIGNABLE_RBAC_ROLES.map((r) => (
                            <option key={r} value={r}>{r}</option>
                          ))}
                        </select>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'notifications_comms' && comms && (
              <div className="space-y-6">
                <div className="rounded-xl border border-stone-200 bg-white p-6">
                  <h2 className="text-lg font-semibold text-stone-950">Mensagens de Contacto Público ({comms.contacts.length})</h2>
                  <div className="mt-3 divide-y divide-stone-100 text-xs">
                    {comms.contacts.map((c) => (
                      <div key={c.id} className="py-3">
                        <p className="font-semibold text-stone-900">{c.subject} — {c.name} ({c.email})</p>
                        <p className="mt-1 text-stone-600">{c.message}</p>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="rounded-xl border border-stone-200 bg-white p-6">
                  <h3 className="text-base font-semibold text-stone-950">Sugestões de Membros ({comms.suggestions.length})</h3>
                  <div className="mt-3 divide-y divide-stone-100 text-xs">
                    {comms.suggestions.map((s) => (
                      <div key={s.id} className="py-3">
                        <p className="font-semibold text-stone-900">[{s.category}] {s.title}</p>
                        <p className="mt-1 text-stone-600">{s.description}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === 'emails' && (
              <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-stone-950">E-mails Automáticos de Boas-Vindas (ORERA AI)</h2>
                    <p className="text-xs text-stone-500">Registo de disparos institucionais com opção de reenvio administrativo.</p>
                  </div>
                </div>
                {emailLogs.length === 0 ? (
                  <p className="py-8 text-center text-sm text-stone-500">Sem registos de e-mails enviados até ao momento.</p>
                ) : (
                  <div className="divide-y divide-stone-100 text-xs">
                    {emailLogs.map((log) => (
                      <div key={log.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold text-stone-900">{log.recipientEmail} · <span className="text-[#5B21B6]">{log.subject}</span></p>
                          <p className="text-stone-500">
                            Estado: <strong>{log.status}</strong> · {log.provider} · {new Date(log.createdAt).toLocaleString('pt-PT')}
                          </p>
                          {log.errorMessage && <p className="text-red-700 mt-0.5">{log.errorMessage}</p>}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleResendEmail(log.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-purple-200 bg-purple-50 px-3 py-1.5 font-semibold text-[#4C1D95] hover:bg-purple-100"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Reenviar
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'security' && (
              <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                <h2 className="text-lg font-semibold text-stone-950">Políticas Activas de Segurança</h2>
                <ul className="space-y-2.5 text-sm text-stone-700">
                  <li className="rounded-xl border border-purple-100 bg-[#FAF7FF] p-3.5">
                    <strong>Superadministrador Verificado:</strong> Apenas a conta Google com e-mail verificado <code>oficiorachide2003@gmail.com</code> tem acesso total de superadministrador.
                  </li>
                  <li className="rounded-xl border border-purple-100 bg-[#FAF7FF] p-3.5">
                    <strong>Privacidade na Comunidade:</strong> Salas e mensagens de grupo são estritamente privadas para membros autenticados e aprovados; nunca são indexadas publicamente nem partilhadas externamente.
                  </li>
                  <li className="rounded-xl border border-purple-100 bg-[#FAF7FF] p-3.5">
                    <strong>Moderação com Supervisão Humana:</strong> Todas as acções sancionatórias exigem validação humana explícita, com suporte a recurso pelos membros e registo de auditoria.
                  </li>
                </ul>
              </div>
            )}

            {tab === 'settings' && settingsForm && (
              <form onSubmit={handleSaveSettings} className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                <h2 className="text-lg font-semibold text-stone-950">Configurações Institucionais Editáveis</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input type="text" value={settingsForm.name} onChange={(e) => setSettingsForm({ ...settingsForm, name: e.target.value })} placeholder="Nome da Associação" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  <input type="email" value={settingsForm.email} onChange={(e) => setSettingsForm({ ...settingsForm, email: e.target.value })} placeholder="E-mail oficial" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  <input type="text" value={settingsForm.phone} onChange={(e) => setSettingsForm({ ...settingsForm, phone: e.target.value })} placeholder="Telefone" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  <input type="text" value={settingsForm.address} onChange={(e) => setSettingsForm({ ...settingsForm, address: e.target.value })} placeholder="Endereço" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                </div>
                <input type="text" value={settingsForm.tagline} onChange={(e) => setSettingsForm({ ...settingsForm, tagline: e.target.value })} placeholder="Lema" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <textarea rows={3} value={settingsForm.history} onChange={(e) => setSettingsForm({ ...settingsForm, history: e.target.value })} placeholder="História" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  <textarea rows={3} value={settingsForm.whoWeAre} onChange={(e) => setSettingsForm({ ...settingsForm, whoWeAre: e.target.value })} placeholder="Quem Somos" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  <textarea rows={3} value={settingsForm.mission} onChange={(e) => setSettingsForm({ ...settingsForm, mission: e.target.value })} placeholder="Missão" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                  <textarea rows={3} value={settingsForm.vision} onChange={(e) => setSettingsForm({ ...settingsForm, vision: e.target.value })} placeholder="Visão" className="rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                </div>
                <input type="text" value={settingsForm.valuesText} onChange={(e) => setSettingsForm({ ...settingsForm, valuesText: e.target.value })} placeholder="Valores" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                <input type="text" value={settingsForm.footerNote} onChange={(e) => setSettingsForm({ ...settingsForm, footerNote: e.target.value })} placeholder="Rodapé" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
                <button type="submit" className="rounded-lg bg-[#4C1D95] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#3B0764]">
                  Guardar Configurações Institucionais
                </button>
              </form>
            )}
            {tab === 'admin_profile' && (
              <div className="space-y-6">
                <div className="rounded-2xl border border-purple-200 bg-white p-6 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-purple-100 pb-5">
                    <div className="flex items-center gap-4">
                      <div className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-[#4C1D95] bg-purple-100 text-xl font-bold text-[#4C1D95]">
                        {adminProfileAvatar ? (
                          <img
                            src={adminProfileAvatar}
                            alt={adminProfileName}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span>{adminProfileName.slice(0, 2).toUpperCase()}</span>
                        )}
                      </div>
                      <div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#4C1D95] px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Superadministrador Exclusivo ORERA
                        </span>
                        <h2 className="mt-1.5 font-serif text-2xl font-bold text-stone-950">
                          {session.user.displayName}
                        </h2>
                        <p className="text-xs text-stone-600">{session.user.email}</p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-purple-100 bg-[#FAF7FF] px-4 py-3 text-right">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#5B21B6]">
                        Data e Hora em Tempo Real
                      </p>
                      <p className="mt-0.5 font-mono text-sm font-bold text-stone-950 tabular-nums">
                        {formattedDate}
                      </p>
                      <p className="font-mono text-lg font-extrabold text-[#4C1D95] tabular-nums">
                        {formattedTime}
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleSaveAdminProfile} className="mt-5 space-y-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-purple-200 bg-purple-50 px-3.5 py-2 text-xs font-semibold text-[#4C1D95] hover:bg-purple-100">
                        <Camera className="h-4 w-4" />
                        <span>Alterar Foto do Administrador</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handleAdminAvatarSelect}
                          className="hidden"
                        />
                      </label>
                      <span className="text-xs text-stone-500">
                        Acesso reservado exclusivamente ao e-mail verificado oficiorachide2003@gmail.com.
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div>
                        <label className="block text-xs font-semibold text-stone-700 mb-1">
                          Nome de Exibição
                        </label>
                        <input
                          type="text"
                          required
                          value={adminProfileName}
                          onChange={(e) => setAdminProfileName(e.target.value)}
                          className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-stone-700 mb-1">
                          Telefone
                        </label>
                        <input
                          type="text"
                          value={adminProfilePhone}
                          onChange={(e) => setAdminProfilePhone(e.target.value)}
                          placeholder="+258 ..."
                          className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-stone-700 mb-1">
                          Província
                        </label>
                        <input
                          type="text"
                          value={adminProfileProvince}
                          onChange={(e) => setAdminProfileProvince(e.target.value)}
                          placeholder="Cidade / Província"
                          className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1">
                        Biografia / Nota Institucional
                      </label>
                      <textarea
                        rows={3}
                        value={adminProfileBio}
                        onChange={(e) => setAdminProfileBio(e.target.value)}
                        placeholder="Função e nota institucional do administrador..."
                        className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={adminProfileSaving}
                      className="rounded-lg bg-[#4C1D95] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#3B0764] disabled:opacity-60"
                    >
                      {adminProfileSaving ? 'A guardar...' : 'Guardar Perfil do Administrador'}
                    </button>
                  </form>
                </div>
              </div>
            )}
            </main>
          </div>
        )}
      </div>

      {/* Styled Confirmation Modal for Superadmin Universal Deletion */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E103C]/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-pub-title"
          onClick={() => !deletingPub && setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-red-200 bg-white p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-red-100 text-red-700">
                  <Trash2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 id="confirm-delete-pub-title" className="font-serif text-lg font-bold text-stone-950">
                    Eliminar Publicação
                  </h3>
                  <p className="text-xs text-stone-500">Acção exclusiva do superadministrador</p>
                </div>
              </div>
              <button
                type="button"
                disabled={deletingPub}
                onClick={() => setDeleteTarget(null)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                aria-label="Cancelar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4 space-y-1">
              <p className="text-sm font-bold text-stone-900">{deleteTarget.title}</p>
              <p className="text-xs text-stone-600">{deleteTarget.meta}</p>
            </div>

            <p className="text-xs leading-relaxed text-stone-600">
              Esta publicação e todos os seus comentários e avaliações associados serão removidos permanentemente em tempo real. Deseja continuar?
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deletingPub}
                onClick={() => setDeleteTarget(null)}
                className="min-h-[44px] rounded-full border border-stone-300 px-5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingPub}
                onClick={handleConfirmUniversalDelete}
                className="min-h-[44px] rounded-full bg-red-700 px-5 py-2 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-60"
              >
                {deletingPub ? 'A eliminar...' : 'Confirmar Eliminação'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
