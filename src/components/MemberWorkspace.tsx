import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BookOpen,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  FileText,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  MessageSquare,
  Settings,
  ShieldAlert,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { getCurrentAuthUser, logOut } from '../lib/authClient';
import { saveSupabaseProfileDetails } from '../lib/supabaseData';
import {
  loadFollowCountsForUserSupabase,
  loadMemberDashboardSupabase,
  loadUsersDirectorySupabase,
  markNotificationReadSupabase,
  sendInternalMessageSupabase,
  submitSuggestionSupabase,
} from '../lib/supabaseService';
import { MemberDigitalCard } from './MemberDigitalCard';
import { CommunityChat } from './CommunityChat';
import { UserProfileModal } from './UserProfileModal';
import type {
  ActivityItem,
  AnnouncementItem,
  DocumentItem,
  EventItem,
  NotificationItem,
  OrganizationSettings,
  PublicUserProfile,
  SessionData,
} from '../types/orera';
import type { WorkspaceArea } from './Header';

export type MemberTab =
  | 'overview'
  | 'community'
  | 'profile'
  | 'card'
  | 'activities'
  | 'events'
  | 'documents'
  | 'notifications'
  | 'messages'
  | 'suggestions'
  | 'support'
  | 'settings';

interface MemberDashboardPayload {
  isApprovedMember: boolean;
  activities: ActivityItem[];
  events: EventItem[];
  documents: DocumentItem[];
  notifications: NotificationItem[];
  messages: Array<{
    id: number;
    recipientRole: string;
    subject: string;
    body: string;
    createdAt: string;
  }>;
  suggestions: Array<{
    id: number;
    category: string;
    title: string;
    description: string;
    status: string;
    createdAt: string;
  }>;
  supportRequests: Array<{
    id: number;
    referenceCode: string;
    violenceType: string;
    urgency: string;
    status: string;
    createdAt: string;
  }>;
  announcements: AnnouncementItem[];
}

interface MemberWorkspaceProps {
  session: SessionData;
  settings?: OrganizationSettings | null;
  initialTab?: MemberTab;
  initialChatGroupId?: number | null;
  onClearInitialChatGroup?: () => void;
  onSelectArea: (area: WorkspaceArea) => void;
  onOpenNotificationTarget?: (notif: NotificationItem) => Promise<void> | void;
  onOpenSOS: () => void;
  onOpenAuth: () => void;
  onSessionRefresh: () => Promise<void>;
  onVerifyCardToken: (token: string) => void;
}

async function compressAvatarFile(file: File): Promise<string> {
  const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (!allowed.includes(file.type.toLowerCase())) {
    throw new Error('Formato não suportado. Use uma imagem JPEG, PNG ou WebP.');
  }
  if (file.size > 6 * 1024 * 1024) {
    throw new Error('A imagem excede 6MB. Escolha um ficheiro mais leve.');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 400;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Não foi possível processar a imagem.'));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.onerror = () => reject(new Error('Não foi possível ler a imagem seleccionada.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Erro ao carregar o ficheiro.'));
    reader.readAsDataURL(file);
  });
}

export const MemberWorkspace: React.FC<MemberWorkspaceProps> = ({
  session,
  settings,
  initialTab = 'overview',
  initialChatGroupId = null,
  onClearInitialChatGroup,
  onSelectArea,
  onOpenNotificationTarget,
  onOpenSOS,
  onOpenAuth,
  onSessionRefresh,
  onVerifyCardToken,
}) => {
  const [viewMode, setViewMode] = useState<'hub' | 'tab'>(
    initialTab && initialTab !== 'overview' ? 'tab' : 'hub',
  );
  const [tab, setTab] = useState<MemberTab>(initialTab);
  const [tabHistory, setTabHistory] = useState<Array<'hub' | MemberTab>>([]);
  const [data, setData] = useState<MemberDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [directoryUsers, setDirectoryUsers] = useState<PublicUserProfile[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [myFollowCounts, setMyFollowCounts] = useState<{ followers: number; following: number }>({
    followers: 0,
    following: 0,
  });

  useEffect(() => {
    if (initialTab && initialTab !== 'overview') {
      setTab(initialTab);
      setViewMode('tab');
      setTabHistory(['hub']);
    } else if (initialTab === 'overview') {
      setTab('overview');
      setViewMode('hub');
      setTabHistory([]);
    }
  }, [initialTab]);

  const navigateMemberTab = (nextTab: MemberTab) => {
    if (nextTab === 'overview') {
      setTabHistory([]);
      setTab('overview');
      setViewMode('hub');
    } else {
      setTabHistory((prev) => [...prev, viewMode === 'hub' ? 'hub' : tab]);
      setTab(nextTab);
      setViewMode('tab');
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const navigateMemberBack = () => {
    if (tabHistory.length > 0) {
      const prevTarget = tabHistory[tabHistory.length - 1];
      setTabHistory((prev) => prev.slice(0, -1));
      if (prevTarget === 'hub') {
        setTab('overview');
        setViewMode('hub');
      } else {
        setTab(prevTarget);
        setViewMode('tab');
      }
    } else {
      setTab('overview');
      setViewMode('hub');
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Profile form state
  const [displayName, setDisplayName] = useState(session.user.displayName);
  const [phone, setPhone] = useState(session.user.phone ?? '');
  const [province, setProvince] = useState(session.user.province ?? '');
  const [district, setDistrict] = useState(session.user.district ?? '');
  const [bio, setBio] = useState(session.user.bio ?? '');
  const [avatarUrl, setAvatarUrl] = useState(session.user.avatarUrl ?? '');
  const [photoConsent, setPhotoConsent] = useState(session.user.photoConsent);
  const [isMinor, setIsMinor] = useState(session.user.isMinor);
  const [guardianConsent, setGuardianConsent] = useState(session.user.guardianConsent);
  const [prefs, setPrefs] = useState(
    session.user.notificationPrefs ?? {
      emailAlerts: true,
      eventAlerts: true,
      activityAlerts: true,
    },
  );

  // Internal message & suggestion forms
  const [msgSubject, setMsgSubject] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [sugCategory, setSugCategory] = useState('Melhoria');
  const [sugTitle, setSugTitle] = useState('');
  const [sugDesc, setSugDesc] = useState('');

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const uid = session.user.uid;
      if (!uid) return;
      const res = await loadMemberDashboardSupabase(uid, session.user.role);
      if (res.ok && res.data) {
        setData(res.data);
      } else if (res.error) {
        showNotice(res.error);
      }
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Erro ao carregar área de membros.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setDisplayName(session.user.displayName);
    setPhone(session.user.phone ?? '');
    setProvince(session.user.province ?? '');
    setDistrict(session.user.district ?? '');
    setBio(session.user.bio ?? '');
    setAvatarUrl(session.user.avatarUrl ?? '');
    setPhotoConsent(session.user.photoConsent);
    setIsMinor(session.user.isMinor);
    setGuardianConsent(session.user.guardianConsent);
    if (session.user.notificationPrefs) {
      setPrefs(session.user.notificationPrefs);
    }
  }, [session.user]);

  const loadDirectoryAndFollowStats = async () => {
    setDirectoryLoading(true);
    try {
      const uid = session.user.uid || null;
      const [dirRes, counts] = await Promise.all([
        loadUsersDirectorySupabase(uid),
        uid ? loadFollowCountsForUserSupabase(uid) : Promise.resolve({ followers: 0, following: 0 }),
      ]);
      if (dirRes.ok && dirRes.data) {
        setDirectoryUsers(dirRes.data);
      }
      setMyFollowCounts(counts);
    } catch {
      // Keep previous state cleanly
    } finally {
      setDirectoryLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
    void loadDirectoryAndFollowStats();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.user.id, session.user.uid]);

  const showNotice = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 5000);
  };

  const persistProfileChanges = async (overrideAvatar?: string) => {
    const nextAvatar = overrideAvatar !== undefined ? overrideAvatar : avatarUrl;
    const authUser = await getCurrentAuthUser();
    if (!authUser) {
      showNotice('Sessão expirada. Entre novamente com a sua conta Google.');
      return;
    }
    try {
      await saveSupabaseProfileDetails(authUser, {
        displayName,
        avatarUrl: nextAvatar,
        phone,
      });
      await onSessionRefresh();
      showNotice('Perfil actualizado com sucesso no Supabase.');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Erro ao actualizar perfil no Supabase.');
    }
  };

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoUploading(true);
    try {
      const compressed = await compressAvatarFile(file);
      setAvatarUrl(compressed);
      await persistProfileChanges(compressed);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Erro ao actualizar fotografia.');
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistProfileChanges();
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session.user.uid) {
      showNotice('Inicie sessão para enviar mensagens internas.');
      return;
    }
    const res = await sendInternalMessageSupabase({
      senderId: session.user.uid,
      senderName: session.user.displayName,
      senderEmail: session.user.email,
      recipientRole: 'coordenacao',
      subject: msgSubject,
      body: msgBody,
    });
    if (res.ok) {
      setMsgSubject('');
      setMsgBody('');
      await loadDashboard();
      showNotice('Mensagem interna enviada à coordenação.');
    } else {
      showNotice(res.error || 'Não foi possível enviar a mensagem.');
    }
  };

  const handleSendSuggestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session.user.uid) {
      showNotice('Inicie sessão para registar sugestões.');
      return;
    }
    const res = await submitSuggestionSupabase({
      userId: session.user.uid,
      category: sugCategory,
      title: sugTitle,
      description: sugDesc,
    });
    if (res.ok) {
      setSugTitle('');
      setSugDesc('');
      await loadDashboard();
      showNotice('Sugestão registada com sucesso.');
    } else {
      showNotice(res.error || 'Não foi possível registar a sugestão.');
    }
  };

  const handleReadNotification = async (id: number) => {
    await markNotificationReadSupabase(id);
    await loadDashboard();
    await onSessionRefresh();
  };

  const menuItems: Array<{ id: MemberTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Visão Geral', icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'community', label: 'Comunidade (Chat)', icon: <Users className="h-4 w-4" /> },
    { id: 'profile', label: 'Meu Perfil', icon: <User className="h-4 w-4" /> },
    { id: 'card', label: 'Meu Cartão', icon: <CreditCard className="h-4 w-4" /> },
    { id: 'activities', label: 'Actividades', icon: <BookOpen className="h-4 w-4" /> },
    { id: 'events', label: 'Eventos', icon: <Calendar className="h-4 w-4" /> },
    { id: 'documents', label: 'Documentos', icon: <FileText className="h-4 w-4" /> },
    { id: 'notifications', label: 'Notificações', icon: <Bell className="h-4 w-4" /> },
    { id: 'messages', label: 'Mensagens', icon: <MessageSquare className="h-4 w-4" /> },
    { id: 'suggestions', label: 'Sugestões', icon: <Lightbulb className="h-4 w-4" /> },
    { id: 'support', label: 'Pedidos de Apoio', icon: <ShieldAlert className="h-4 w-4" /> },
    { id: 'settings', label: 'Configurações', icon: <Settings className="h-4 w-4" /> },
  ];

  const isStaff = ['administrador', 'superadministrador', 'coordenador', 'editor'].includes(
    session.user.role,
  );
  const verifyUrl = session.card
    ? `${window.location.origin}${window.location.pathname}#verificar/${session.card.verificationToken}`
    : '';

  return (
    <div className="pt-[64px] lg:pt-[84px] pb-24 lg:pb-0 min-h-screen bg-[#F8F7FB]">
      {/* Workspace Top Bar */}
      <div className="border-b border-stone-200 bg-white no-print">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 overflow-hidden rounded-full border border-purple-200 bg-purple-100 flex items-center justify-center shrink-0">
              {session.user.avatarUrl ? (
                <img
                  src={session.user.avatarUrl}
                  alt={session.user.displayName}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <User className="h-5 w-5 text-[#5B21B6]" aria-hidden="true" />
              )}
            </div>
            <div>
              <p className="text-xs text-stone-500">
                Área Privada de Membros · {session.user.email} · Perfil: {session.user.role}
              </p>
              <h1 className="text-lg font-bold text-stone-950">{session.user.displayName}</h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectArea('public')}
              className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              Portal Público
            </button>
            {isStaff && (
              <button
                type="button"
                onClick={() => onSelectArea('admin')}
                className="rounded-lg bg-[#4C1D95] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3B0764]"
              >
                Painel Administrativo
              </button>
            )}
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

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {feedback && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            <span>{feedback}</span>
          </div>
        )}

        {viewMode === 'hub' ? (
          <div className="space-y-6">
            {loading && !data ? (
              <div className="rounded-xl border border-stone-200 bg-white p-8 text-sm text-stone-500">
                A carregar a sua área de membro...
              </div>
            ) : (
              <>
                {!data?.isApprovedMember && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
                    <h2 className="text-base font-semibold text-stone-900">
                      Estado da Adesão:{' '}
                      {session.membership ? session.membership.status : 'Ainda não solicitada'}
                    </h2>
                    <p className="mt-1 text-sm text-stone-700">
                      {session.membership?.status === 'pendente'
                        ? 'A sua candidatura foi recebida e encontra-se em análise pela administração para emissão do Cartão Digital.'
                        : 'Para receber o seu Cartão Digital de Membro ORERA e acesso completo a documentos internos, submeta a sua candidatura.'}
                    </p>
                    {!session.membership && (
                      <button
                        type="button"
                        onClick={onOpenAuth}
                        className="mt-3 rounded-lg bg-[#4C1D95] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3B0764]"
                      >
                        Candidatar-me a Membro / Voluntária
                      </button>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <button
                    type="button"
                    onClick={() => navigateMemberTab('card')}
                    className="rounded-xl border border-stone-200 bg-white p-4 text-left hover:border-purple-300 transition-colors"
                  >
                    <p className="text-xs text-stone-500">Cartão Digital</p>
                    <p className="mt-1 font-mono text-sm font-bold text-stone-950">
                      {session.card ? session.card.cardNumber : 'Candidato Pendente'}
                    </p>
                    <p className="mt-0.5 text-[11px] font-semibold text-[#4C1D95]">
                      {session.card ? 'Ver cartão →' : 'Ver modelo →'}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateMemberTab('events')}
                    className="rounded-xl border border-stone-200 bg-white p-4 text-left hover:border-purple-300 transition-colors"
                  >
                    <p className="text-xs text-stone-500">Eventos Disponíveis</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-stone-950 tabular-nums">
                      {data?.events.length ?? 0}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateMemberTab('documents')}
                    className="rounded-xl border border-stone-200 bg-white p-4 text-left hover:border-purple-300 transition-colors"
                  >
                    <p className="text-xs text-stone-500">Documentos</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-stone-950 tabular-nums">
                      {data?.documents.length ?? 0}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateMemberTab('notifications')}
                    className="rounded-xl border border-stone-200 bg-white p-4 text-left hover:border-purple-300 transition-colors"
                  >
                    <p className="text-xs text-stone-500">Notificações</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-[#4C1D95] tabular-nums">
                      {session.unreadNotifications}
                    </p>
                  </button>
                </div>

                <div className="space-y-3">
                  <h2 className="text-sm font-semibold text-stone-700">
                    Secções da Área de Membros
                  </h2>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {menuItems
                      .filter((item) => item.id !== 'overview')
                      .map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => navigateMemberTab(item.id)}
                          className="group flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-4 text-left transition-all hover:border-[#5B21B6] hover:shadow-sm"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-100/80 text-[#4C1D95] group-hover:bg-[#4C1D95] group-hover:text-white transition-colors">
                              {item.icon}
                            </span>
                            <div className="min-w-0">
                              <span className="block truncate text-sm font-bold text-[#2E1065]">
                                {item.label}
                              </span>
                              {item.id === 'notifications' && session.unreadNotifications > 0 && (
                                <span className="block text-xs text-[#5B21B6] tabular-nums">
                                  {session.unreadNotifications} por ler
                                </span>
                              )}
                            </div>
                          </div>
                          <ChevronRight className="h-4 w-4 shrink-0 text-stone-400 group-hover:text-[#4C1D95]" aria-hidden="true" />
                        </button>
                      ))}
                  </div>
                </div>

                {data && data.announcements.length > 0 && (
                  <div className="rounded-xl border border-stone-200 bg-white p-6">
                    <h2 className="text-base font-semibold text-stone-950">
                      Comunicados Internos
                    </h2>
                    <div className="mt-4 divide-y divide-stone-100">
                      {data.announcements.map((ann) => (
                        <div key={ann.id} className="py-3">
                          <p className="text-sm font-semibold text-stone-900">{ann.title}</p>
                          <p className="mt-1 text-sm text-stone-600">{ann.content}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-purple-100 pb-4 no-print">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={navigateMemberBack}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-purple-200 bg-white px-4 py-2 text-xs font-semibold text-[#4C1D95] hover:bg-purple-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Voltar</span>
                  </button>
                  <nav aria-label="Caminho de navegação" className="flex items-center gap-2 text-xs text-stone-500">
                    <button
                      type="button"
                      onClick={() => navigateMemberTab('overview')}
                      className="hover:text-[#4C1D95] hover:underline"
                    >
                      Área de Membros
                    </button>
                    <span aria-hidden="true">/</span>
                    <span className="font-semibold text-[#2E1065]">
                      {menuItems.find((m) => m.id === tab)?.label || 'Secção'}
                    </span>
                  </nav>
                </div>
                <h2 className="font-serif text-2xl font-bold text-[#2E1065]">
                  {menuItems.find((m) => m.id === tab)?.label || 'Área de Membros'}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => navigateMemberTab('overview')}
                className="inline-flex min-h-[40px] items-center rounded-lg border border-stone-200 bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 whitespace-nowrap shrink-0"
              >
                Menu de Membros
              </button>
            </div>

            <main className="space-y-6">
              {loading && !data ? (
                <div className="rounded-xl border border-stone-200 bg-white p-8 text-sm text-stone-500">
                  A carregar conteúdo...
                </div>
              ) : (
                <>
                {/* VISÃO GERAL */}
                {tab === 'overview' && (
                  <div className="space-y-6">
                    {!data?.isApprovedMember && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
                        <h2 className="text-base font-semibold text-stone-900">
                          Estado da Adesão:{' '}
                          {session.membership ? session.membership.status : 'Ainda não solicitada'}
                        </h2>
                        <p className="mt-1 text-sm text-stone-700">
                          {session.membership?.status === 'pendente'
                            ? 'A sua candidatura foi recebida e encontra-se em análise pela administração para emissão do Cartão Digital.'
                            : 'Para receber o seu Cartão Digital de Membro ORERA e acesso completo a documentos internos, submeta a sua candidatura.'}
                        </p>
                        {!session.membership && (
                          <button
                            type="button"
                            onClick={onOpenAuth}
                            className="mt-3 rounded-lg bg-[#4C1D95] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3B0764]"
                          >
                            Candidatar-me a Membro / Voluntária
                          </button>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                      <button
                        type="button"
                        onClick={() => setTab('card')}
                        className="rounded-xl border border-stone-200 bg-white p-4 text-left hover:border-purple-300 transition-colors"
                      >
                        <p className="text-xs text-stone-500">Cartão Digital</p>
                        <p className="mt-1 font-mono text-sm font-bold text-stone-950">
                          {session.card ? session.card.cardNumber : 'Candidato Pendente'}
                        </p>
                        <p className="mt-0.5 text-[11px] font-semibold text-[#4C1D95]">
                          {session.card ? 'Candidato Aceite · Ver cartão →' : 'Ver modelo →'}
                        </p>
                      </button>
                      <div className="rounded-xl border border-stone-200 bg-white p-4">
                        <p className="text-xs text-stone-500">Eventos Disponíveis</p>
                        <p className="mt-1 font-mono text-2xl font-bold text-stone-950 tabular-nums">
                          {data?.events.length ?? 0}
                        </p>
                      </div>
                      <div className="rounded-xl border border-stone-200 bg-white p-4">
                        <p className="text-xs text-stone-500">Documentos</p>
                        <p className="mt-1 font-mono text-2xl font-bold text-stone-950 tabular-nums">
                          {data?.documents.length ?? 0}
                        </p>
                      </div>
                      <div className="rounded-xl border border-stone-200 bg-white p-4">
                        <p className="text-xs text-stone-500">Notificações</p>
                        <p className="mt-1 font-mono text-2xl font-bold text-[#4C1D95] tabular-nums">
                          {session.unreadNotifications}
                        </p>
                      </div>
                    </div>

                    {data && data.announcements.length > 0 && (
                      <div className="rounded-xl border border-stone-200 bg-white p-6">
                        <h2 className="text-base font-semibold text-stone-950">
                          Comunicados Internos
                        </h2>
                        <div className="mt-4 divide-y divide-stone-100">
                          {data.announcements.map((ann) => (
                            <div key={ann.id} className="py-3">
                              <p className="text-sm font-semibold text-stone-900">{ann.title}</p>
                              <p className="mt-1 text-sm text-stone-600">{ann.content}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* COMUNIDADE ORERA — CHAT PRIVADO + DIRECTÓRIO DE SEGUIDORES */}
                {tab === 'community' && (
                  <div className="space-y-6">
                    <CommunityChat
                      session={session}
                      initialGroupId={initialChatGroupId}
                      onClearInitialGroup={onClearInitialChatGroup}
                    />

                    <div className="rounded-xl border border-stone-200 bg-white p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-base font-bold text-[#2E1065]">
                            Pessoas na Comunidade ORERA
                          </h3>
                          <p className="text-xs text-stone-500">
                            Abra o perfil de qualquer membro para ver informações e seguir.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void loadDirectoryAndFollowStats()}
                          className="min-h-[40px] rounded-full border border-purple-200 px-3.5 py-1.5 text-xs font-semibold text-[#4C1D95] hover:bg-purple-50"
                        >
                          Actualizar Lista
                        </button>
                      </div>

                      {directoryLoading && directoryUsers.length === 0 ? (
                        <p className="text-xs text-stone-500">A carregar utilizadores...</p>
                      ) : directoryUsers.filter((u) => u.id !== session.user.id).length === 0 ? (
                        <p className="text-xs text-stone-500">
                          Ainda não existem outros perfis registados.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                          {directoryUsers
                            .filter((u) => u.id !== session.user.id)
                            .map((person) => (
                              <button
                                key={person.id}
                                type="button"
                                onClick={() => setSelectedUserId(person.id)}
                                className="flex items-center gap-3 rounded-xl border border-purple-100 bg-[#FAF7FF]/60 p-3 text-left hover:border-[#5B21B6] transition-colors"
                              >
                                <span className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border border-purple-200 bg-purple-100 shrink-0">
                                  {person.avatarUrl ? (
                                    <img
                                      src={person.avatarUrl}
                                      alt={person.displayName}
                                      referrerPolicy="no-referrer"
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    <User className="h-4 w-4 text-[#5B21B6]" aria-hidden="true" />
                                  )}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-sm font-bold text-[#2E1065]">
                                    {person.displayName}
                                  </span>
                                  <span className="block text-[11px] text-stone-500 tabular-nums">
                                    {person.followersCount} seguidores · {person.isFollowing ? 'A seguir' : 'Ver perfil'}
                                  </span>
                                </span>
                              </button>
                            ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* MEU PERFIL */}
                {tab === 'profile' && (
                  <form
                    onSubmit={handleSaveProfile}
                    className="rounded-xl border border-stone-200 bg-white p-6 space-y-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h2 className="text-xl font-semibold text-stone-950">Meu Perfil</h2>
                      <div className="flex items-center gap-2 text-xs font-bold text-[#4C1D95] tabular-nums">
                        <span className="rounded-full border border-purple-200 bg-purple-50 px-3 py-1">
                          {myFollowCounts.followers}{' '}
                          {myFollowCounts.followers === 1 ? 'Seguidor' : 'Seguidores'}
                        </span>
                        <span className="rounded-full border border-purple-200 bg-purple-50 px-3 py-1">
                          {myFollowCounts.following} A seguir
                        </span>
                      </div>
                    </div>

                    {/* Circular Profile Photo Uploader */}
                    <div className="flex flex-col sm:flex-row sm:items-center gap-4 rounded-xl border border-purple-100 bg-[#FAF7FF] p-4">
                      <div className="h-20 w-20 overflow-hidden rounded-full border-2 border-[#5B21B6]/40 bg-purple-100 flex items-center justify-center shrink-0 shadow-xs">
                        {avatarUrl ? (
                          <img
                            src={avatarUrl}
                            alt={displayName}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <User className="h-8 w-8 text-[#5B21B6]" aria-hidden="true" />
                        )}
                      </div>
                      <div className="flex-1 space-y-2">
                        <div>
                          <p className="text-sm font-bold text-[#2E1065]">Fotografia de Perfil</p>
                          <p className="text-xs text-stone-600">
                            Esta foto aparece no seu perfil, nos comentários e no seu Cartão Digital de Membro.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#4C1D95] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#3B0764] transition-colors">
                            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {photoUploading ? 'A carregar...' : 'Carregar Nova Foto'}
                            </span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              onChange={handleAvatarFileChange}
                              disabled={photoUploading}
                              className="sr-only"
                            />
                          </label>
                          {avatarUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                setAvatarUrl('');
                                void persistProfileChanges('');
                              }}
                              className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Remover foto
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-stone-700 mb-1">
                          Nome Completo
                        </label>
                        <input
                          type="text"
                          required
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-stone-700 mb-1">
                          Telemóvel
                        </label>
                        <input
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-stone-700 mb-1">
                          Província
                        </label>
                        <input
                          type="text"
                          value={province}
                          onChange={(e) => setProvince(e.target.value)}
                          className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-stone-700 mb-1">
                          Distrito / Cidade
                        </label>
                        <input
                          type="text"
                          value={district}
                          onChange={(e) => setDistrict(e.target.value)}
                          className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1">
                        Ou cole um URL externo da Fotografia (opcional)
                      </label>
                      <input
                        type="url"
                        value={avatarUrl.startsWith('data:') ? '' : avatarUrl}
                        onChange={(e) => setAvatarUrl(e.target.value)}
                        placeholder="https://..."
                        className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1">
                        Biografia / Apresentação
                      </label>
                      <textarea
                        rows={3}
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                      />
                    </div>

                    <div className="space-y-2 border-t border-stone-200 pt-4 text-sm text-stone-700">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={photoConsent}
                          onChange={(e) => setPhotoConsent(e.target.checked)}
                        />
                        <span>Autorizo a utilização institucional da minha imagem fotográfica.</span>
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={isMinor}
                          onChange={(e) => setIsMinor(e.target.checked)}
                        />
                        <span>Sou menor de 18 anos (aplica proteção reforçada de dados).</span>
                      </label>
                      {isMinor && (
                        <label className="flex items-center gap-2 pl-5">
                          <input
                            type="checkbox"
                            checked={guardianConsent}
                            onChange={(e) => setGuardianConsent(e.target.checked)}
                          />
                          <span>Consentimento verificado do encarregado de educação.</span>
                        </label>
                      )}
                    </div>

                    <button
                      type="submit"
                      className="rounded-lg bg-[#4C1D95] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#3B0764]"
                    >
                      Guardar Alterações
                    </button>
                  </form>
                )}

                {/* MEU CARTÃO DIGITAL */}
                {tab === 'card' && (
                  <div className="rounded-xl border border-stone-200 bg-white p-4 sm:p-6">
                    <MemberDigitalCard
                      user={session.user}
                      membership={session.membership}
                      card={session.card}
                      settings={settings}
                      verifyUrl={verifyUrl}
                      onVerifyCardToken={onVerifyCardToken}
                      onRequestMembership={onOpenAuth}
                    />
                  </div>
                )}

                {/* ACTIVIDADES */}
                {tab === 'activities' && (
                  <div className="rounded-xl border border-stone-200 bg-white p-6">
                    <h2 className="text-xl font-semibold text-stone-950">
                      Actividades Associativas
                    </h2>
                    <div className="mt-4 divide-y divide-stone-200">
                      {(data?.activities ?? []).map((act) => (
                        <div key={act.id} className="py-4">
                          <p className="text-xs text-stone-500 tabular-nums">
                            {act.activityDate} · {act.location} · {act.status}
                          </p>
                          <h3 className="mt-1 text-base font-semibold text-stone-900">
                            {act.title}
                          </h3>
                          <p className="mt-1 text-sm text-stone-600">{act.description}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* EVENTOS */}
                {tab === 'events' && (
                  <div className="rounded-xl border border-stone-200 bg-white p-6">
                    <h2 className="text-xl font-semibold text-stone-950">Eventos Disponíveis</h2>
                    <div className="mt-4 divide-y divide-stone-200">
                      {(data?.events ?? []).map((ev) => (
                        <div key={ev.id} className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                          <div>
                            <p className="text-xs text-stone-500 tabular-nums">
                              {ev.eventDate} {ev.eventTime} · {ev.location}
                            </p>
                            <h3 className="text-base font-semibold text-stone-900">{ev.title}</h3>
                            <p className="text-xs text-stone-600">{ev.description}</p>
                          </div>
                          <span className="text-xs font-semibold text-[#4C1D95]">{ev.status}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* DOCUMENTOS */}
                {tab === 'documents' && (
                  <div className="rounded-xl border border-stone-200 bg-white p-6">
                    <h2 className="text-xl font-semibold text-stone-950">Biblioteca Documental</h2>
                    <div className="mt-4 divide-y divide-stone-200">
                      {(data?.documents ?? []).map((doc) => (
                        <div key={doc.id} className="py-4">
                          <p className="text-xs text-stone-500">
                            {doc.category} · Visibilidade: {doc.visibility}
                          </p>
                          <h3 className="mt-1 text-base font-semibold text-stone-900">
                            {doc.title}
                          </h3>
                          <p className="mt-1 text-sm text-stone-600">{doc.description}</p>
                          {doc.contentSummary && (
                            <p className="mt-2 rounded-lg bg-stone-50 p-3 text-xs text-stone-700">
                              {doc.contentSummary}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* NOTIFICAÇÕES */}
                {tab === 'notifications' && (
                  <div className="rounded-xl border border-stone-200 bg-white p-6">
                    <h2 className="text-xl font-semibold text-stone-950">Notificações</h2>
                    {(data?.notifications.length ?? 0) === 0 ? (
                      <p className="mt-4 text-sm text-stone-500">Sem notificações de momento.</p>
                    ) : (
                      <div className="mt-4 divide-y divide-stone-200">
                        {data?.notifications.map((n) => (
                          <div
                            key={n.id}
                            className={`py-3.5 px-3 rounded-lg flex items-start justify-between gap-4 ${
                              n.isRead ? '' : 'bg-purple-50/60'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                if (onOpenNotificationTarget) {
                                  void onOpenNotificationTarget(n);
                                } else {
                                  void handleReadNotification(n.id);
                                }
                              }}
                              className="text-left flex-1 hover:opacity-85"
                            >
                              <p className="text-sm font-semibold text-[#2E1065]">{n.title}</p>
                              <p className="text-sm text-stone-600">{n.message}</p>
                              {n.targetType && (
                                <span className="mt-1 inline-block text-[11px] font-bold text-[#5B21B6]">
                                  Tocar para abrir directamente →
                                </span>
                              )}
                            </button>
                            {!n.isRead && (
                              <button
                                type="button"
                                onClick={() => handleReadNotification(n.id)}
                                className="text-xs font-semibold text-[#4C1D95] whitespace-nowrap"
                              >
                                Marcar como lida
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* MENSAGENS */}
                {tab === 'messages' && (
                  <div className="space-y-6">
                    <form
                      onSubmit={handleSendMessage}
                      className="rounded-xl border border-stone-200 bg-white p-6 space-y-4"
                    >
                      <h2 className="text-xl font-semibold text-stone-950">
                        Enviar Mensagem Interna à Coordenação
                      </h2>
                      <input
                        type="text"
                        required
                        value={msgSubject}
                        onChange={(e) => setMsgSubject(e.target.value)}
                        placeholder="Assunto *"
                        className="w-full rounded-lg border border-stone-300 px-3.5 py-2 text-sm"
                      />
                      <textarea
                        required
                        rows={3}
                        value={msgBody}
                        onChange={(e) => setMsgBody(e.target.value)}
                        placeholder="Escreva a sua mensagem..."
                        className="w-full rounded-lg border border-stone-300 px-3.5 py-2 text-sm"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-[#4C1D95] px-4 py-2 text-xs font-semibold text-white"
                      >
                        Enviar Mensagem
                      </button>
                    </form>

                    <div className="rounded-xl border border-stone-200 bg-white p-6">
                      <h3 className="text-base font-semibold text-stone-950">
                        Mensagens Enviadas
                      </h3>
                      <div className="mt-3 divide-y divide-stone-100">
                        {(data?.messages ?? []).map((m) => (
                          <div key={m.id} className="py-3">
                            <p className="text-sm font-semibold text-stone-900">{m.subject}</p>
                            <p className="text-sm text-stone-600">{m.body}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* SUGESTÕES */}
                {tab === 'suggestions' && (
                  <div className="space-y-6">
                    <form
                      onSubmit={handleSendSuggestion}
                      className="rounded-xl border border-stone-200 bg-white p-6 space-y-4"
                    >
                      <h2 className="text-xl font-semibold text-stone-950">Caixa de Sugestões</h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <select
                          value={sugCategory}
                          onChange={(e) => setSugCategory(e.target.value)}
                          className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                        >
                          <option value="Melhoria">Melhoria na Plataforma</option>
                          <option value="Actividade">Nova Actividade Comunitária</option>
                          <option value="Apoio Comunitário">Iniciativa de Apoio Comunitário</option>
                        </select>
                        <input
                          type="text"
                          required
                          value={sugTitle}
                          onChange={(e) => setSugTitle(e.target.value)}
                          placeholder="Título da sugestão *"
                          className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <textarea
                        required
                        rows={3}
                        value={sugDesc}
                        onChange={(e) => setSugDesc(e.target.value)}
                        placeholder="Descreva a sua proposta..."
                        className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-[#4C1D95] px-4 py-2 text-xs font-semibold text-white"
                      >
                        Submeter Sugestão
                      </button>
                    </form>
                  </div>
                )}

                {/* PEDIDOS DE APOIO */}
                {tab === 'support' && (
                  <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <h2 className="text-xl font-semibold text-stone-950">
                          Pedidos de Apoio e Socorro
                        </h2>
                        <p className="text-xs text-stone-500">
                          Canal confidencial para apoio psicossocial, jurídico ou situações de risco.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={onOpenSOS}
                        className="rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800"
                      >
                        Novo Pedido de Socorro
                      </button>
                    </div>
                    <div className="divide-y divide-stone-200">
                      {(data?.supportRequests ?? []).length === 0 ? (
                        <p className="py-4 text-sm text-stone-500">
                          Nenhum pedido registado com esta conta.
                        </p>
                      ) : (
                        data?.supportRequests.map((sr) => (
                          <div key={sr.id} className="py-3 flex items-center justify-between">
                            <div>
                              <p className="font-mono text-sm font-semibold text-stone-900">
                                {sr.referenceCode}
                              </p>
                              <p className="text-xs text-stone-600">
                                {sr.violenceType} · Urgência: {sr.urgency}
                              </p>
                            </div>
                            <span className="text-xs font-semibold text-[#4C1D95]">{sr.status}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* CONFIGURAÇÕES */}
                {tab === 'settings' && (
                  <form
                    onSubmit={handleSaveProfile}
                    className="rounded-xl border border-stone-200 bg-white p-6 space-y-4"
                  >
                    <h2 className="text-xl font-semibold text-stone-950">
                      Preferências de Notificação e Conta
                    </h2>
                    <div className="space-y-3 text-sm text-stone-700">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={prefs.emailAlerts}
                          onChange={(e) =>
                            setPrefs((p) => ({ ...p, emailAlerts: e.target.checked }))
                          }
                        />
                        <span>Receber alertas gerais e comunicados da associação</span>
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={prefs.eventAlerts}
                          onChange={(e) =>
                            setPrefs((p) => ({ ...p, eventAlerts: e.target.checked }))
                          }
                        />
                        <span>Alertas de novos eventos e encontros</span>
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={prefs.activityAlerts}
                          onChange={(e) =>
                            setPrefs((p) => ({ ...p, activityAlerts: e.target.checked }))
                          }
                        />
                        <span>Alertas de actividades e comunicados comunitários</span>
                      </label>
                    </div>
                    <button
                      type="submit"
                      className="rounded-lg bg-[#4C1D95] px-5 py-2.5 text-sm font-semibold text-white"
                    >
                      Guardar Preferências
                    </button>
                  </form>
                )}
              </>
            )}
          </main>
        </div>
        )}
      </div>

      <UserProfileModal
        userId={selectedUserId}
        session={session}
        onClose={() => {
          setSelectedUserId(null);
          void loadDirectoryAndFollowStats();
        }}
        onRequireAuth={onOpenAuth}
      />
    </div>
  );
};
