import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  Download,
  FileText,
  FolderKanban,
  Image as ImageIcon,
  LogOut,
  MessageSquare,
  Newspaper,
  Printer,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { authFetch, logOut } from '../lib/authClient';
import { resolveAssetUrl } from '../lib/assets';
import type {
  HeroSlideItem,
  OrganizationSettings,
  PartnerItem,
  PublicBootstrapData,
  SessionData,
} from '../types/orera';
import type { WorkspaceArea } from './Header';

type AdminTab =
  | 'dashboard'
  | 'candidates'
  | 'carousel'
  | 'sos'
  | 'members'
  | 'partners'
  | 'projects'
  | 'content'
  | 'events'
  | 'communications'
  | 'reports'
  | 'rbac'
  | 'settings';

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

async function compressHeroSlideFile(file: File): Promise<string> {
  const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (!allowed.includes(file.type.toLowerCase())) {
    throw new Error('Formato inválido. Carregue uma fotografia JPEG, PNG ou WebP.');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('A imagem excede 8MB. Seleccione um ficheiro mais pequeno.');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxWidth = 1600;
        const maxHeight = 900;
        let { width, height } = img;
        const ratio = Math.min(maxWidth / width, maxHeight / height, 1);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Não foi possível processar a fotografia.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => reject(new Error('Erro ao abrir a fotografia.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Erro ao ler o ficheiro.'));
    reader.readAsDataURL(file);
  });
}

interface AdminUserRow {
  id: number;
  displayName: string;
  email: string;
  role: string;
  province: string | null;
  createdAt: string;
}

interface AdminWorkspaceProps {
  session: SessionData;
  publicData: PublicBootstrapData;
  onSelectArea: (area: WorkspaceArea) => void;
  onRefreshPublic: () => Promise<void>;
}

const ALL_RBAC_ROLES = [
  'visitante',
  'membro',
  'voluntario',
  'coordenador',
  'parceiro',
  'editor',
  'administrador',
  'superadministrador',
];

export const AdminWorkspace: React.FC<AdminWorkspaceProps> = ({
  session,
  publicData,
  onSelectArea,
  onRefreshPublic,
}) => {
  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [sosList, setSosList] = useState<SosRecord[]>([]);
  const [membersList, setMembersList] = useState<MemberAdminRow[]>([]);
  const [selectedCandidate, setSelectedCandidate] = useState<MemberAdminRow | null>(null);
  const [candidateSaving, setCandidateSaving] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [heroSlides, setHeroSlides] = useState<HeroSlideItem[]>(publicData.heroSlides ?? []);
  const [slideAlt, setSlideAlt] = useState('');
  const [slideUrl, setSlideUrl] = useState('');
  const [slideFileData, setSlideFileData] = useState('');
  const [slideUploading, setSlideUploading] = useState(false);
  const [partnersList, setPartnersList] = useState<PartnerItem[]>([]);
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [comms, setComms] = useState<{
    contacts: Array<{ id: number; name: string; email: string; subject: string; message: string; status: string }>;
    suggestions: Array<{ id: number; category: string; title: string; description: string; status: string }>;
    internalMessages: Array<{ id: number; subject: string; body: string; senderName: string; senderEmail: string }>;
    auditLogs: Array<{ id: number; actorEmail: string; actorRole: string; action: string; entityType: string; details: string | null; createdAt: string }>;
  } | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Selected SOS triage drawer
  const [editingSos, setEditingSos] = useState<SosRecord | null>(null);
  const [sosStatus, setSosStatus] = useState('Em Contacto');
  const [sosAssigned, setSosAssigned] = useState('');
  const [sosNotes, setSosNotes] = useState('');

  // New project form
  const [projTitle, setProjTitle] = useState('');
  const [projCat, setProjCat] = useState('Proteção e Acolhimento');
  const [projLocation, setProjLocation] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projObj, setProjObj] = useState('');
  const [projStatus, setProjStatus] = useState('Planeado');

  // New news / announcement / document forms
  const [newsTitle, setNewsTitle] = useState('');
  const [newsCat, setNewsCat] = useState('Institucional');
  const [newsExcerpt, setNewsExcerpt] = useState('');
  const [newsContent, setNewsContent] = useState('');
  const [annTitle, setAnnTitle] = useState('');
  const [annContent, setAnnContent] = useState('');
  const [annAudience, setAnnAudience] = useState('todos');
  const [docTitle, setDocTitle] = useState('');
  const [docCat, setDocCat] = useState('Relatório');
  const [docVis, setDocVis] = useState('publico');
  const [docDesc, setDocDesc] = useState('');

  // New event form
  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState('');
  const [evTime, setEvTime] = useState('10:00');
  const [evLoc, setEvLoc] = useState('');
  const [evMax, setEvMax] = useState('');
  const [evDesc, setEvDesc] = useState('');
  const [eventRegs, setEventRegs] = useState<{
    eventId: number;
    rows: Array<{ id: number; participantName: string; participantEmail: string; participantPhone: string | null }>;
  } | null>(null);

  // Institutional settings form
  const [settingsForm, setSettingsForm] = useState<OrganizationSettings | null>(publicData.settings);

  useEffect(() => {
    setSettingsForm(publicData.settings);
  }, [publicData.settings]);

  const showSuccess = (msg: string) => {
    setErrorMsg(null);
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const loadAllAdmin = async () => {
    try {
      const [ovRes, sosRes, memRes, partRes, usrRes, commRes, slidesRes] = await Promise.all([
        authFetch('/api/admin/overview'),
        authFetch('/api/admin/support-requests'),
        authFetch(`/api/admin/members${memberSearch ? `?q=${encodeURIComponent(memberSearch)}` : ''}`),
        authFetch('/api/admin/partners'),
        authFetch('/api/admin/users'),
        authFetch('/api/admin/communications'),
        authFetch('/api/admin/hero-slides'),
      ]);
      if (ovRes.ok) setOverview(await ovRes.json());
      if (sosRes.ok) setSosList((await sosRes.json()).requests ?? []);
      if (memRes.ok) setMembersList((await memRes.json()).members ?? []);
      if (partRes.ok) setPartnersList((await partRes.json()).partners ?? []);
      if (usrRes.ok) setUsersList((await usrRes.json()).users ?? []);
      if (commRes.ok) setComms(await commRes.json());
      if (slidesRes.ok) setHeroSlides((await slidesRes.json()).slides ?? []);
    } catch (err) {
      console.error('Admin load error:', err);
    }
  };

  useEffect(() => {
    loadAllAdmin();
  }, [tab]);

  const pendingCandidates = useMemo(() => {
    return membersList
      .filter((m) => m.status === 'pendente')
      .slice()
      .sort(
        (a, b) =>
          new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime(),
      );
  }, [membersList]);

  const handleSaveSos = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSos) return;
    const res = await authFetch(`/api/admin/support-requests/${editingSos.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: sosStatus,
        assignedTo: sosAssigned,
        confidentialNotes: sosNotes,
      }),
    });
    if (res.ok) {
      setEditingSos(null);
      await loadAllAdmin();
      showSuccess('Registo SOS atualizado com segurança.');
    }
  };

  const handleMemberStatus = async (membershipId: number, status: string) => {
    setCandidateSaving(true);
    try {
      const res = await authFetch(`/api/admin/members/${membershipId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        if (selectedCandidate?.membershipId === membershipId) {
          setSelectedCandidate(null);
        }
        await loadAllAdmin();
        showSuccess(
          status === 'aprovado'
            ? 'Membro aceite! Notificação enviada ("O seu pedido foi aceite, aguarde o cartão de membro.").'
            : `Estado do membro atualizado para "${status}".`,
        );
      } else {
        const j = await res.json();
        setErrorMsg(j.error || 'Sem permissão ou erro na operação.');
      }
    } finally {
      setCandidateSaving(false);
    }
  };

  const handleHeroSlideFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    try {
      const dataUrl = await compressHeroSlideFile(file);
      setSlideFileData(dataUrl);
      setSlideUrl('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao preparar fotografia.');
    }
  };

  const handleAddHeroSlide = async (e: React.FormEvent) => {
    e.preventDefault();
    const imageSource = slideFileData || slideUrl.trim();
    if (!imageSource) {
      setErrorMsg('Carregue uma fotografia do seu dispositivo ou indique um URL HTTPS.');
      return;
    }
    setSlideUploading(true);
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/admin/hero-slides', {
        method: 'POST',
        body: JSON.stringify({
          image: imageSource,
          alt: slideAlt.trim() || 'Fotografia institucional ORERA',
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || 'Erro ao adicionar fotografia ao carrossel.');
        return;
      }
      setSlideAlt('');
      setSlideUrl('');
      setSlideFileData('');
      await Promise.all([loadAllAdmin(), onRefreshPublic()]);
      showSuccess(json.message || 'Fotografia adicionada ao carrossel.');
    } finally {
      setSlideUploading(false);
    }
  };

  const handleDeleteHeroSlide = async (id: number) => {
    const res = await authFetch(`/api/admin/hero-slides/${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (!res.ok) {
      setErrorMsg(json.error || 'Não foi possível remover a fotografia.');
      return;
    }
    await Promise.all([loadAllAdmin(), onRefreshPublic()]);
    showSuccess(json.message || 'Fotografia removida do carrossel.');
  };

  const handleCardStatusToggle = async (membershipId: number, currentCardStatus: string | null) => {
    const nextStatus = currentCardStatus === 'ativo' ? 'inativo' : 'ativo';
    const res = await authFetch(`/api/admin/members/${membershipId}/card-status`, {
      method: 'PATCH',
      body: JSON.stringify({ cardStatus: nextStatus }),
    });
    if (res.ok) {
      await loadAllAdmin();
      showSuccess(
        `Cartão do membro definido como ${nextStatus === 'ativo' ? 'Activo' : 'Inactivo'}.`,
      );
    } else {
      const j = await res.json();
      setErrorMsg(j.error || 'Erro ao alterar estado do cartão.');
    }
  };

  const handlePartnerStatus = async (partnerId: number, status: string) => {
    const res = await authFetch(`/api/admin/partners/${partnerId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      await loadAllAdmin();
      await onRefreshPublic();
      showSuccess(`Parceiro atualizado para "${status}".`);
    } else {
      const j = await res.json();
      setErrorMsg(j.error || 'Sem permissão.');
    }
  };

  const handleRoleChange = async (userId: number, role: string) => {
    const res = await authFetch(`/api/admin/users/${userId}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
    const j = await res.json();
    if (res.ok) {
      await loadAllAdmin();
      showSuccess(`Função RBAC atualizada para ${role}.`);
    } else {
      setErrorMsg(j.error || 'Não foi possível alterar a função.');
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/admin/projects', {
      method: 'POST',
      body: JSON.stringify({
        title: projTitle,
        category: projCat,
        location: projLocation,
        description: projDesc,
        objectives: projObj,
        status: projStatus,
      }),
    });
    if (res.ok) {
      setProjTitle('');
      setProjLocation('');
      setProjDesc('');
      setProjObj('');
      await onRefreshPublic();
      await loadAllAdmin();
      showSuccess('Projecto criado e publicado.');
    }
  };

  const handleDeleteProject = async (id: number) => {
    const res = await authFetch(`/api/admin/projects/${id}`, { method: 'DELETE' });
    if (res.ok) {
      await onRefreshPublic();
      await loadAllAdmin();
      showSuccess('Projecto eliminado.');
    }
  };

  const handleCreateNews = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/admin/news', {
      method: 'POST',
      body: JSON.stringify({
        title: newsTitle,
        category: newsCat,
        excerpt: newsExcerpt,
        content: newsContent,
      }),
    });
    if (res.ok) {
      setNewsTitle('');
      setNewsExcerpt('');
      setNewsContent('');
      await onRefreshPublic();
      await loadAllAdmin();
      showSuccess('Notícia publicada no portal.');
    }
  };

  const handleDeleteNews = async (id: number) => {
    const res = await authFetch(`/api/admin/news/${id}`, { method: 'DELETE' });
    if (res.ok) {
      await onRefreshPublic();
      await loadAllAdmin();
      showSuccess('Notícia removida.');
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/admin/announcements', {
      method: 'POST',
      body: JSON.stringify({ title: annTitle, content: annContent, audience: annAudience }),
    });
    if (res.ok) {
      setAnnTitle('');
      setAnnContent('');
      await onRefreshPublic();
      showSuccess('Comunicado publicado.');
    }
  };

  const handleCreateDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/admin/documents', {
      method: 'POST',
      body: JSON.stringify({
        title: docTitle,
        category: docCat,
        visibility: docVis,
        description: docDesc,
      }),
    });
    if (res.ok) {
      setDocTitle('');
      setDocDesc('');
      await onRefreshPublic();
      showSuccess('Documento adicionado à biblioteca.');
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/admin/events', {
      method: 'POST',
      body: JSON.stringify({
        title: evTitle,
        eventDate: evDate,
        eventTime: evTime,
        location: evLoc,
        maxParticipants: evMax ? Number(evMax) : null,
        description: evDesc,
      }),
    });
    if (res.ok) {
      setEvTitle('');
      setEvDate('');
      setEvLoc('');
      setEvMax('');
      setEvDesc('');
      await onRefreshPublic();
      await loadAllAdmin();
      showSuccess('Evento criado com inscrição online.');
    }
  };

  const handleViewRegistrations = async (eventId: number) => {
    const res = await authFetch(`/api/admin/events/${eventId}/registrations`);
    if (res.ok) {
      const json = await res.json();
      setEventRegs({ eventId, rows: json.registrations ?? [] });
    }
  };

  const handleUpdateEventStatus = async (eventId: number, status: string) => {
    const res = await authFetch(`/api/admin/events/${eventId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      await onRefreshPublic();
      await loadAllAdmin();
      showSuccess(`Evento actualizado (${status}) e notificações enviadas às contas da plataforma.`);
    }
  };

  const handleDownloadCsv = async (type: string) => {
    const res = await authFetch(`/api/admin/reports/export?type=${encodeURIComponent(type)}`);
    if (!res.ok) return;
    const blob = await res.blob();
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
    const res = await authFetch('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(settingsForm),
    });
    const j = await res.json();
    if (res.ok) {
      await onRefreshPublic();
      showSuccess(j.message || 'Configurações guardadas.');
    } else {
      setErrorMsg(j.error || 'Erro ao guardar configurações.');
    }
  };

  const sidebarItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: 'Dashboard', icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'candidates', label: 'Candidatos a Membro', icon: <UserCheck className="h-4 w-4" /> },
    { id: 'carousel', label: 'Carrossel Hero', icon: <ImageIcon className="h-4 w-4" /> },
    { id: 'sos', label: 'Pedidos SOS', icon: <ShieldAlert className="h-4 w-4" /> },
    { id: 'members', label: 'Membros', icon: <Users className="h-4 w-4" /> },
    { id: 'partners', label: 'Parceiros', icon: <Building2 className="h-4 w-4" /> },
    { id: 'projects', label: 'Projectos', icon: <FolderKanban className="h-4 w-4" /> },
    { id: 'content', label: 'Conteúdos', icon: <Newspaper className="h-4 w-4" /> },
    { id: 'events', label: 'Eventos', icon: <Calendar className="h-4 w-4" /> },
    { id: 'communications', label: 'Comunicações', icon: <MessageSquare className="h-4 w-4" /> },
    { id: 'reports', label: 'Relatórios', icon: <FileText className="h-4 w-4" /> },
    { id: 'rbac', label: 'Permissões RBAC', icon: <ShieldCheck className="h-4 w-4" /> },
    { id: 'settings', label: 'Institucional', icon: <Settings className="h-4 w-4" /> },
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

  return (
    <div className="pt-[84px] min-h-screen bg-[#F5F4F8]">
      {/* Admin Top Header */}
      <div className="border-b border-stone-200 bg-white no-print">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div>
            <p className="text-xs text-stone-500">
              Painel Administrativo ORERA · Função: {session.user.role}
            </p>
            <h1 className="text-lg font-bold text-stone-950">Gestão Institucional</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectArea('public')}
              className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700"
            >
              Portal Público
            </button>
            <button
              type="button"
              onClick={() => onSelectArea('member')}
              className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700"
            >
              Área de Membros
            </button>
            <button
              type="button"
              onClick={async () => {
                await logOut();
                onSelectArea('public');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-600"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sair
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {notice && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            <span>{notice}</span>
          </div>
        )}
        {errorMsg && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Sidebar */}
          <aside className="lg:col-span-3 no-print">
            <div className="rounded-xl border border-stone-200 bg-white p-2 flex lg:flex-col gap-1 overflow-x-auto">
              {sidebarItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    tab === item.id
                      ? 'bg-[#4C1D95] text-white'
                      : 'text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.id === 'candidates' && pendingCandidates.length > 0 && (
                    <span className="ml-auto font-mono text-xs font-bold text-amber-500 tabular-nums">
                      ({pendingCandidates.length})
                    </span>
                  )}
                  {item.id === 'sos' && (overview?.kpis.openSosCount ?? 0) > 0 && (
                    <span className="ml-auto font-mono text-xs font-bold text-red-500 tabular-nums">
                      ({overview?.kpis.openSosCount})
                    </span>
                  )}
                </button>
              ))}
            </div>
          </aside>

          {/* Main Admin Viewport */}
          <main className="lg:col-span-9 space-y-6">
            {/* DASHBOARD */}
            {tab === 'dashboard' && overview && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                  {[
                    { label: 'Pedidos SOS Abertos', val: overview.kpis.openSosCount, urgent: true },
                    { label: 'Membros Aprovados', val: overview.kpis.totalMembers },
                    { label: 'Membros Pendentes', val: overview.kpis.pendingMembers },
                    { label: 'Parceiros Aprovados', val: overview.kpis.totalPartners },
                    { label: 'Projectos Activos', val: overview.kpis.activeProjects },
                    { label: 'Projectos Concluídos', val: overview.kpis.completedProjects },
                    { label: 'Eventos & Inscrições', val: `${overview.kpis.totalEvents} / ${overview.kpis.totalRegistrations}` },
                    { label: 'Notícias Publicadas', val: overview.kpis.totalNews },
                  ].map((kpi) => (
                    <div
                      key={kpi.label}
                      className={`rounded-xl border p-4 bg-white ${
                        kpi.urgent && Number(kpi.val) > 0
                          ? 'border-red-300 bg-red-50/40'
                          : 'border-stone-200'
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
                  {renderBarChart(
                    'Projectos por Estado',
                    overview.charts.projectsByStatus,
                    'bg-[#4C1D95]',
                  )}
                  {renderBarChart(
                    'Pedidos de Socorro (SOS) por Estado',
                    overview.charts.sosByStatus,
                    'bg-red-700',
                  )}
                </div>
              </div>
            )}

            {/* CANDIDATOS A MEMBRO (MINIMALISTA, CRONOLÓGICO) */}
            {tab === 'candidates' && (
              <div className="rounded-xl border border-stone-200 bg-white p-6">
                {selectedCandidate ? (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between border-b border-stone-100 pb-4">
                      <button
                        type="button"
                        onClick={() => setSelectedCandidate(null)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4C1D95] hover:underline"
                      >
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                        Voltar à lista de candidatos
                      </button>
                      {selectedCandidate.createdAt && (
                        <span className="text-xs text-stone-400 tabular-nums">
                          Enviado em{' '}
                          {new Date(selectedCandidate.createdAt).toLocaleString('pt-PT')}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="h-14 w-14 overflow-hidden rounded-full border border-purple-200 bg-purple-50 flex items-center justify-center shrink-0">
                        {selectedCandidate.avatarUrl ? (
                          <img
                            src={selectedCandidate.avatarUrl}
                            alt={selectedCandidate.displayName}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Users className="h-6 w-6 text-[#5B21B6]" aria-hidden="true" />
                        )}
                      </div>
                      <div>
                        <h2 className="text-xl font-bold text-stone-950">
                          {selectedCandidate.displayName}
                        </h2>
                        <p className="text-xs text-stone-500">
                          {selectedCandidate.email}
                        </p>
                      </div>
                    </div>

                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-stone-100 bg-[#FAF9FC] p-4 text-sm">
                      <div>
                        <dt className="text-xs font-semibold text-stone-500">Modalidade Pretendida</dt>
                        <dd className="mt-0.5 font-medium text-stone-900 capitalize">
                          {selectedCandidate.memberType || 'membro'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold text-stone-500">Nº de Celular</dt>
                        <dd className="mt-0.5 font-mono text-stone-900">
                          {selectedCandidate.phone || 'Não informado'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold text-stone-500">Província / Distrito</dt>
                        <dd className="mt-0.5 text-stone-900">
                          {[selectedCandidate.province, selectedCandidate.district]
                            .filter(Boolean)
                            .join(' · ') || 'Não informado'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold text-stone-500">Consentimento Fotográfico / Menor</dt>
                        <dd className="mt-0.5 text-stone-900">
                          {selectedCandidate.photoConsent ? 'Imagem autorizada' : 'Sem autorização de imagem'}
                          {selectedCandidate.isMinor
                            ? selectedCandidate.guardianConsent
                              ? ' · Menor (encarregado verificado)'
                              : ' · Menor de 18 anos'
                            : ''}
                        </dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="text-xs font-semibold text-stone-500">Motivação para Aderir</dt>
                        <dd className="mt-1 whitespace-pre-line text-stone-800 leading-relaxed">
                          {selectedCandidate.motivation || 'Sem motivação registada.'}
                        </dd>
                      </div>
                      {selectedCandidate.skills && (
                        <div className="sm:col-span-2">
                          <dt className="text-xs font-semibold text-stone-500">Competências &amp; Disponibilidade</dt>
                          <dd className="mt-1 text-stone-800">{selectedCandidate.skills}</dd>
                        </div>
                      )}
                      {selectedCandidate.bio && (
                        <div className="sm:col-span-2">
                          <dt className="text-xs font-semibold text-stone-500">Apresentação</dt>
                          <dd className="mt-1 text-stone-800">{selectedCandidate.bio}</dd>
                        </div>
                      )}
                    </dl>

                    <div className="flex flex-wrap items-center justify-end gap-3 border-t border-stone-100 pt-4">
                      <button
                        type="button"
                        disabled={candidateSaving}
                        onClick={() => handleMemberStatus(selectedCandidate.membershipId, 'rejeitado')}
                        className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-5 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                      >
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                        Rejeitar
                      </button>
                      <button
                        type="button"
                        disabled={candidateSaving}
                        onClick={() => handleMemberStatus(selectedCandidate.membershipId, 'aprovado')}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#4C1D95] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#3B0764] disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        Aceitar Membro
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div>
                      <h2 className="text-lg font-semibold text-stone-950">Candidatos a Membro</h2>
                      <p className="mt-0.5 text-xs text-stone-500">
                        Candidaturas pendentes por ordem cronológica de envio. Clique num nome para analisar e decidir.
                      </p>
                    </div>

                    {pendingCandidates.length === 0 ? (
                      <p className="py-10 text-center text-sm text-stone-500">
                        Não existem candidatos pendentes neste momento.
                      </p>
                    ) : (
                      <ol className="divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white">
                        {pendingCandidates.map((candidate) => (
                          <li key={candidate.membershipId}>
                            <button
                              type="button"
                              onClick={() => setSelectedCandidate(candidate)}
                              className="w-full px-4 py-3.5 text-left text-sm font-medium text-stone-900 hover:bg-purple-50/70 transition-colors"
                            >
                              {candidate.displayName}
                            </button>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* CARROSSEL HERO (UPLOAD & GESTÃO DE FOTOS) */}
            {tab === 'carousel' && (
              <div className="space-y-6">
                <form
                  onSubmit={handleAddHeroSlide}
                  className="rounded-xl border border-stone-200 bg-white p-6 space-y-4"
                >
                  <div>
                    <h2 className="text-lg font-semibold text-stone-950">
                      Carrossel da Página Inicial (Transição Automática a cada 10s)
                    </h2>
                    <p className="text-xs text-stone-500 mt-0.5">
                      Carregue fotografias ou remova imagens exibidas no fundo do banner principal da ORERA.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                        Carregar Fotografia do Dispositivo
                      </label>
                      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-purple-300 bg-[#FAF7FF] px-4 py-3 text-xs font-semibold text-[#4C1D95] hover:bg-purple-50 transition-colors">
                        <Upload className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {slideFileData ? 'Fotografia pronta a publicar' : 'Seleccionar imagem (JPEG, PNG, WebP)'}
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handleHeroSlideFileSelect}
                          className="sr-only"
                        />
                      </label>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                        Ou colar URL externo (HTTPS)
                      </label>
                      <input
                        type="url"
                        value={slideUrl}
                        onChange={(e) => {
                          setSlideUrl(e.target.value);
                          if (e.target.value) setSlideFileData('');
                        }}
                        placeholder="https://..."
                        className="w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Descrição da Fotografia (Acessibilidade)
                    </label>
                    <input
                      type="text"
                      value={slideAlt}
                      onChange={(e) => setSlideAlt(e.target.value)}
                      placeholder="Ex.: Encontro comunitário de liderança feminina ORERA"
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>

                  {slideFileData && (
                    <div className="relative h-36 w-full max-w-sm overflow-hidden rounded-xl border border-purple-200">
                      <img
                        src={slideFileData}
                        alt="Pré-visualização do banner"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={slideUploading || (!slideFileData && !slideUrl.trim())}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#4C1D95] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#3B0764] disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    {slideUploading ? 'A guardar...' : 'Adicionar Fotografia ao Carrossel'}
                  </button>
                </form>

                <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                  <h3 className="text-base font-semibold text-stone-950">
                    Fotografias Activas no Carrossel ({heroSlides.length})
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {heroSlides.map((slide, index) => (
                      <div
                        key={slide.id}
                        className="overflow-hidden rounded-xl border border-stone-200 bg-[#FAF9FC]"
                      >
                        <div className="aspect-[16/9] w-full overflow-hidden bg-purple-100">
                          <img
                            src={resolveAssetUrl(slide.image)}
                            alt={slide.alt}
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-3 p-3">
                          <div className="min-w-0">
                            <p className="text-[11px] font-bold uppercase text-[#5B21B6]">
                              Slide #{index + 1}
                            </p>
                            <p className="truncate text-xs text-stone-700">{slide.alt}</p>
                          </div>
                          <button
                            type="button"
                            disabled={heroSlides.length <= 1}
                            onClick={() => handleDeleteHeroSlide(slide.id)}
                            title={
                              heroSlides.length <= 1
                                ? 'Mantenha pelo menos 1 foto no carrossel'
                                : 'Remover fotografia do carrossel'
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-40 shrink-0"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Remover
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* PEDIDOS SOS CONFIDENCIAIS */}
            {tab === 'sos' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900">
                  <strong>Área Confidencial:</strong> Pedidos de socorro enviados através do botão
                  público de violência. Contacte o número de telemóvel listado com máxima urgência
                  e discrição.
                </div>

                {sosList.length === 0 ? (
                  <div className="rounded-xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-500">
                    Nenhum pedido de socorro registado até ao momento.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {sosList.map((sr) => (
                      <div
                        key={sr.id}
                        className="rounded-xl border border-stone-200 bg-white p-5 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-sm font-bold text-red-700">
                              {sr.referenceCode}
                            </span>
                            <span className="text-xs font-semibold text-stone-700">
                              {sr.violenceType} · Urgência: {sr.urgency}
                            </span>
                          </div>
                          <span className="text-xs font-semibold text-[#4C1D95]">
                            Estado: {sr.status}
                          </span>
                        </div>

                        <p className="text-sm font-semibold text-stone-900">
                          Telemóvel para contacto: <span className="font-mono">{sr.phone}</span>
                          {sr.reporterName ? ` · Nome/Iniciais: ${sr.reporterName}` : ''}
                          {sr.location ? ` · Local: ${sr.location}` : ''}
                        </p>
                        <p className="text-sm text-stone-700 bg-stone-50 rounded-lg p-3">
                          {sr.description}
                        </p>
                        {sr.confidentialNotes && (
                          <p className="text-xs text-stone-600">
                            <strong>Notas internas:</strong> {sr.confidentialNotes}
                          </p>
                        )}
                        <div className="flex items-center justify-between pt-2 text-xs text-stone-500">
                          <span>Recebido em {new Date(sr.createdAt).toLocaleString('pt-PT')}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSos(sr);
                              setSosStatus(sr.status);
                              setSosAssigned(sr.assignedTo ?? session.user.displayName);
                              setSosNotes(sr.confidentialNotes ?? '');
                            }}
                            className="rounded-lg bg-[#4C1D95] px-3 py-1.5 font-semibold text-white"
                          >
                            Atualizar Atendimento
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {editingSos && (
                  <form
                    onSubmit={handleSaveSos}
                    className="rounded-xl border border-purple-200 bg-white p-5 space-y-3 shadow-sm"
                  >
                    <h3 className="text-sm font-bold text-stone-950">
                      Atualizar Caso {editingSos.referenceCode}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <select
                        value={sosStatus}
                        onChange={(e) => setSosStatus(e.target.value)}
                        className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                      >
                        {['Novo', 'Em Contacto', 'Em Acompanhamento', 'Encaminhado', 'Resolvido'].map(
                          (s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ),
                        )}
                      </select>
                      <input
                        type="text"
                        value={sosAssigned}
                        onChange={(e) => setSosAssigned(e.target.value)}
                        placeholder="Responsável pelo acompanhamento"
                        className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <textarea
                      rows={3}
                      value={sosNotes}
                      onChange={(e) => setSosNotes(e.target.value)}
                      placeholder="Notas confidenciais de acompanhamento..."
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        className="rounded-lg bg-[#4C1D95] px-4 py-2 text-xs font-semibold text-white"
                      >
                        Guardar
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingSos(null)}
                        className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700"
                      >
                        Cancelar
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* GESTÃO DE MEMBROS */}
            {tab === 'members' && (
              <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-semibold text-stone-950">Gestão de Membros</h2>
                  <div className="flex gap-2">
                    <input
                      type="search"
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                      placeholder="Pesquisar membro..."
                      className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={loadAllAdmin}
                      className="rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Filtrar
                    </button>
                  </div>
                </div>

                {membersList.length === 0 ? (
                  <p className="text-sm text-stone-500">Nenhuma candidatura de membro registada.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-stone-200 text-stone-500">
                        <tr>
                          <th className="py-2.5 pr-3">Membro</th>
                          <th className="py-2.5 pr-3">Tipo</th>
                          <th className="py-2.5 pr-3">Candidatura</th>
                          <th className="py-2.5 pr-3">Cartão / Validade</th>
                          <th className="py-2.5 pr-3">Estado Cartão</th>
                          <th className="py-2.5 text-right">Acções</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {membersList.map((m) => {
                          const isCardActive = m.cardStatus === 'ativo';
                          const statusBadge =
                            m.status === 'aprovado'
                              ? 'Candidato Aceite'
                              : m.status === 'pendente'
                                ? 'Candidato Pendente'
                                : m.status;
                          return (
                            <tr key={m.membershipId}>
                              <td className="py-3 pr-3">
                                <p className="font-semibold text-stone-900">{m.displayName}</p>
                                <p className="text-stone-500">{m.email}</p>
                                {m.phone && (
                                  <p className="text-[11px] text-stone-500 font-mono">{m.phone}</p>
                                )}
                              </td>
                              <td className="py-3 pr-3 capitalize">{m.memberType}</td>
                              <td className="py-3 pr-3">
                                <span
                                  className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                    m.status === 'aprovado'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : m.status === 'pendente'
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-red-100 text-red-800'
                                  }`}
                                >
                                  {statusBadge}
                                </span>
                              </td>
                              <td className="py-3 pr-3 font-mono">
                                <p className="font-semibold text-stone-900">
                                  {m.cardNumber ?? '—'}
                                </p>
                                {m.cardExpiresAt && (
                                  <p className="text-[11px] text-stone-500 tabular-nums">
                                    Val: {new Date(m.cardExpiresAt).toLocaleDateString('pt-PT')}
                                  </p>
                                )}
                              </td>
                              <td className="py-3 pr-3">
                                {m.cardNumber ? (
                                  <span
                                    className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                      isCardActive
                                        ? 'bg-[#4C1D95] text-white'
                                        : 'bg-stone-200 text-stone-700'
                                    }`}
                                  >
                                    {isCardActive ? 'Activo' : 'Inactivo'}
                                  </span>
                                ) : (
                                  <span className="text-stone-400">Não emitido</span>
                                )}
                              </td>
                              <td className="py-3 text-right space-x-1 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => handleMemberStatus(m.membershipId, 'aprovado')}
                                  className="rounded bg-emerald-700 px-2.5 py-1 text-white font-semibold hover:bg-emerald-800"
                                >
                                  {m.cardNumber ? 'Aprovar' : 'Aprovar e Emitir'}
                                </button>
                                {m.cardNumber && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCardStatusToggle(m.membershipId, m.cardStatus)
                                    }
                                    className={`rounded px-2.5 py-1 font-semibold text-white ${
                                      isCardActive
                                        ? 'bg-stone-700 hover:bg-stone-800'
                                        : 'bg-[#4C1D95] hover:bg-[#3B0764]'
                                    }`}
                                  >
                                    {isCardActive ? 'Desactivar Cartão' : 'Activar Cartão'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleMemberStatus(m.membershipId, 'suspenso')}
                                  className="rounded bg-amber-600 px-2.5 py-1 text-white font-semibold"
                                >
                                  Suspender
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleMemberStatus(m.membershipId, 'rejeitado')}
                                  className="rounded bg-red-700 px-2.5 py-1 text-white font-semibold"
                                >
                                  Rejeitar
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* GESTÃO DE PARCEIROS */}
            {tab === 'partners' && (
              <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                <h2 className="text-lg font-semibold text-stone-950">Gestão de Parceiros</h2>
                <div className="divide-y divide-stone-200">
                  {partnersList.map((p) => (
                    <div
                      key={p.id}
                      className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div>
                        <p className="text-xs text-stone-500">
                          {p.sector} · Estado: <strong>{p.status}</strong>
                        </p>
                        <p className="text-sm font-semibold text-stone-900">
                          {p.organizationName}
                        </p>
                        <p className="text-xs text-stone-600">{p.description}</p>
                      </div>
                      <div className="flex gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handlePartnerStatus(p.id, 'aprovado')}
                          className="rounded bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white"
                        >
                          Aprovar
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePartnerStatus(p.id, 'suspenso')}
                          className="rounded bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white"
                        >
                          Suspender
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePartnerStatus(p.id, 'rejeitado')}
                          className="rounded bg-red-700 px-2.5 py-1 text-xs font-semibold text-white"
                        >
                          Rejeitar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* PROJECTOS */}
            {tab === 'projects' && (
              <div className="space-y-6">
                <form
                  onSubmit={handleCreateProject}
                  className="rounded-xl border border-stone-200 bg-white p-6 space-y-3"
                >
                  <h2 className="text-lg font-semibold text-stone-950">Novo Projecto</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      required
                      value={projTitle}
                      onChange={(e) => setProjTitle(e.target.value)}
                      placeholder="Título do projecto *"
                      className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      required
                      value={projCat}
                      onChange={(e) => setProjCat(e.target.value)}
                      placeholder="Categoria *"
                      className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      required
                      value={projLocation}
                      onChange={(e) => setProjLocation(e.target.value)}
                      placeholder="Localização *"
                      className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <textarea
                      required
                      rows={2}
                      value={projDesc}
                      onChange={(e) => setProjDesc(e.target.value)}
                      placeholder="Descrição *"
                      className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                    <textarea
                      required
                      rows={2}
                      value={projObj}
                      onChange={(e) => setProjObj(e.target.value)}
                      placeholder="Objectivos *"
                      className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <select
                      value={projStatus}
                      onChange={(e) => setProjStatus(e.target.value)}
                      className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    >
                      {['Planeado', 'Em execução', 'Suspenso', 'Concluído'].map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="rounded-lg bg-[#4C1D95] px-4 py-2 text-xs font-semibold text-white"
                    >
                      Criar Projecto
                    </button>
                  </div>
                </form>

                <div className="rounded-xl border border-stone-200 bg-white p-6 divide-y divide-stone-200">
                  {publicData.projects.map((p) => (
                    <div key={p.id} className="py-3 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-stone-900">{p.title}</p>
                        <p className="text-xs text-stone-500">
                          {p.category} · {p.status} · {p.location}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteProject(p.id)}
                        className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Eliminar
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* CONTEÚDOS (NOTÍCIAS, COMUNICADOS, DOCUMENTOS) */}
            {tab === 'content' && (
              <div className="space-y-6">
                <form
                  onSubmit={handleCreateNews}
                  className="rounded-xl border border-stone-200 bg-white p-6 space-y-3"
                >
                  <h2 className="text-lg font-semibold text-stone-950">Publicar Notícia</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={newsTitle}
                      onChange={(e) => setNewsTitle(e.target.value)}
                      placeholder="Título da notícia *"
                      className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      required
                      value={newsCat}
                      onChange={(e) => setNewsCat(e.target.value)}
                      placeholder="Categoria"
                      className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    value={newsExcerpt}
                    onChange={(e) => setNewsExcerpt(e.target.value)}
                    placeholder="Resumo breve *"
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                  <textarea
                    required
                    rows={3}
                    value={newsContent}
                    onChange={(e) => setNewsContent(e.target.value)}
                    placeholder="Corpo completo da notícia *"
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-[#4C1D95] px-4 py-2 text-xs font-semibold text-white"
                  >
                    Publicar Notícia
                  </button>
                </form>

                <div className="rounded-xl border border-stone-200 bg-white p-6 divide-y divide-stone-100">
                  <h3 className="pb-2 text-sm font-semibold text-stone-900">
                    Notícias Publicadas
                  </h3>
                  {publicData.news.map((n) => (
                    <div key={n.id} className="py-3 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium text-stone-900">{n.title}</p>
                        <p className="text-xs text-stone-500">
                          {n.category} · {n.publishedAt}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteNews(n.id)}
                        className="text-xs text-red-700 hover:underline"
                      >
                        Eliminar
                      </button>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <form
                    onSubmit={handleCreateAnnouncement}
                    className="rounded-xl border border-stone-200 bg-white p-5 space-y-3"
                  >
                    <h3 className="text-base font-semibold text-stone-950">Publicar Comunicado</h3>
                    <input
                      type="text"
                      required
                      value={annTitle}
                      onChange={(e) => setAnnTitle(e.target.value)}
                      placeholder="Título *"
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                    <select
                      value={annAudience}
                      onChange={(e) => setAnnAudience(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    >
                      <option value="todos">Todos (Público e Membros)</option>
                      <option value="membros">Apenas Membros</option>
                      <option value="parceiros">Apenas Parceiros</option>
                    </select>
                    <textarea
                      required
                      rows={2}
                      value={annContent}
                      onChange={(e) => setAnnContent(e.target.value)}
                      placeholder="Texto do comunicado *"
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-[#4C1D95] px-4 py-2 text-xs font-semibold text-white"
                    >
                      Publicar Comunicado
                    </button>
                  </form>

                  <form
                    onSubmit={handleCreateDocument}
                    className="rounded-xl border border-stone-200 bg-white p-5 space-y-3"
                  >
                    <h3 className="text-base font-semibold text-stone-950">Adicionar Documento</h3>
                    <input
                      type="text"
                      required
                      value={docTitle}
                      onChange={(e) => setDocTitle(e.target.value)}
                      placeholder="Título do documento *"
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={docCat}
                        onChange={(e) => setDocCat(e.target.value)}
                        className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                      >
                        <option value="Relatório">Relatório</option>
                        <option value="Estatutos">Estatutos</option>
                        <option value="Manual">Manual</option>
                        <option value="Política">Política</option>
                      </select>
                      <select
                        value={docVis}
                        onChange={(e) => setDocVis(e.target.value)}
                        className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                      >
                        <option value="publico">Público</option>
                        <option value="membros">Membros</option>
                        <option value="parceiros">Parceiros</option>
                      </select>
                    </div>
                    <textarea
                      required
                      rows={2}
                      value={docDesc}
                      onChange={(e) => setDocDesc(e.target.value)}
                      placeholder="Descrição *"
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-[#4C1D95] px-4 py-2 text-xs font-semibold text-white"
                    >
                      Guardar Documento
                    </button>
                  </form>
                </div>
              </div>
            )}

                {/* EVENTOS */}
            {tab === 'events' && (
              <div className="space-y-6">
                <form
                  onSubmit={handleCreateEvent}
                  className="rounded-xl border border-stone-200 bg-white p-6 space-y-3"
                >
                  <h2 className="text-lg font-semibold text-stone-950">Criar Evento</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      required
                      value={evTitle}
                      onChange={(e) => setEvTitle(e.target.value)}
                      placeholder="Título do evento *"
                      className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="date"
                      required
                      value={evDate}
                      onChange={(e) => setEvDate(e.target.value)}
                      className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      required
                      value={evLoc}
                      onChange={(e) => setEvLoc(e.target.value)}
                      placeholder="Local *"
                      className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="time"
                      value={evTime}
                      onChange={(e) => setEvTime(e.target.value)}
                      className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="number"
                      value={evMax}
                      onChange={(e) => setEvMax(e.target.value)}
                      placeholder="Limite de participantes (opcional)"
                      className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <textarea
                    required
                    rows={2}
                    value={evDesc}
                    onChange={(e) => setEvDesc(e.target.value)}
                    placeholder="Descrição do evento *"
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-[#4C1D95] px-4 py-2 text-xs font-semibold text-white"
                  >
                    Publicar Evento
                  </button>
                </form>

                <div className="rounded-xl border border-stone-200 bg-white p-6 divide-y divide-stone-100">
                  <p className="pb-3 text-xs text-stone-500">
                    Criar ou actualizar o estado de um evento notifica automaticamente todas as contas Google registadas na plataforma.
                  </p>
                  {publicData.events.map((ev) => (
                    <div key={ev.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-stone-900">{ev.title}</p>
                        <p className="text-xs text-stone-500 tabular-nums">
                          {ev.eventDate} · {ev.location} · Estado: {ev.status} · Inscritas:{' '}
                          {ev.registeredCount ?? 0}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          aria-label={`Estado do evento ${ev.title}`}
                          value={ev.status}
                          onChange={(e) => handleUpdateEventStatus(ev.id, e.target.value)}
                          className="rounded border border-stone-300 px-2 py-1 text-xs font-medium text-stone-800"
                        >
                          <option value="Publicado">Publicado</option>
                          <option value="Concluído">Concluído</option>
                          <option value="Cancelado">Cancelado</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleViewRegistrations(ev.id)}
                          className="rounded border border-stone-300 px-3 py-1 text-xs font-semibold text-stone-700"
                        >
                          Ver Inscritas
                        </button>
                      </div>
                    </div>
                  ))}
                  {eventRegs && (
                    <div className="pt-4 mt-2">
                      <p className="text-xs font-semibold text-[#4C1D95]">
                        Inscritas no Evento #{eventRegs.eventId} ({eventRegs.rows.length})
                      </p>
                      <ul className="mt-2 space-y-1 text-xs text-stone-700">
                        {eventRegs.rows.map((r) => (
                          <li key={r.id}>
                            · {r.participantName} ({r.participantEmail})
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* COMUNICAÇÕES E AUDITORIA */}
            {tab === 'communications' && comms && (
              <div className="space-y-6">
                <div className="rounded-xl border border-stone-200 bg-white p-6">
                  <h2 className="text-lg font-semibold text-stone-950">
                    Mensagens de Contacto Público ({comms.contacts.length})
                  </h2>
                  <div className="mt-3 divide-y divide-stone-100 text-xs">
                    {comms.contacts.map((c) => (
                      <div key={c.id} className="py-3">
                        <p className="font-semibold text-stone-900">
                          {c.subject} — {c.name} ({c.email})
                        </p>
                        <p className="mt-1 text-stone-600">{c.message}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-stone-200 bg-white p-6">
                  <h2 className="text-lg font-semibold text-stone-950">
                    Registos de Auditoria (Audit Logs)
                  </h2>
                  <div className="mt-3 divide-y divide-stone-100 text-xs">
                    {comms.auditLogs.map((log) => (
                      <div key={log.id} className="py-2 flex items-center justify-between gap-3">
                        <div>
                          <span className="font-mono font-semibold text-[#4C1D95]">
                            {log.action}
                          </span>{' '}
                          · {log.actorEmail} ({log.actorRole})
                          {log.details ? ` — ${log.details}` : ''}
                        </div>
                        <span className="text-stone-400 tabular-nums whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString('pt-PT')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* RELATÓRIOS */}
            {tab === 'reports' && (
              <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-semibold text-stone-950">
                      Relatórios e Exportação
                    </h2>
                    <p className="text-xs text-stone-500">
                      Exporte dados em formato Excel (CSV) ou imprima em PDF respeitando permissões.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-4 py-2 text-xs font-semibold text-white no-print"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Imprimir / Guardar PDF
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {[
                    { id: 'members', label: 'Relatório de Membros e Adesões' },
                    { id: 'projects', label: 'Relatório de Projectos e Execução' },
                    { id: 'events', label: 'Relatório de Eventos' },
                    { id: 'partners', label: 'Relatório de Parcerias' },
                  ].map((rep) => (
                    <div
                      key={rep.id}
                      className="flex items-center justify-between rounded-xl border border-stone-200 bg-[#FBF9F5] p-4"
                    >
                      <span className="text-sm font-medium text-stone-900">{rep.label}</span>
                      <button
                        type="button"
                        onClick={() => handleDownloadCsv(rep.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Excel / CSV
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* GESTÃO ADMINISTRATIVA (RBAC) */}
            {tab === 'rbac' && (
              <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                <h2 className="text-lg font-semibold text-stone-950">
                  Controlo de Acessos e Funções (RBAC)
                </h2>
                <p className="text-xs text-stone-500">
                  Atribua funções específicas respeitando a hierarquia institucional.
                </p>
                <div className="divide-y divide-stone-100">
                  {usersList.map((u) => (
                    <div
                      key={u.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-stone-900">{u.displayName}</p>
                        <p className="text-xs text-stone-500">{u.email}</p>
                      </div>
                      <select
                        value={u.role}
                        onChange={(e) => handleRoleChange(u.id, e.target.value)}
                        className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-800"
                      >
                        {ALL_RBAC_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* CONFIGURAÇÕES INSTITUCIONAIS */}
            {tab === 'settings' && settingsForm && (
              <form
                onSubmit={handleSaveSettings}
                className="rounded-xl border border-stone-200 bg-white p-6 space-y-4"
              >
                <h2 className="text-lg font-semibold text-stone-950">
                  Configurações Institucionais Editáveis
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Nome da Associação
                    </label>
                    <input
                      type="text"
                      value={settingsForm.name}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, name: e.target.value })
                      }
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Correio Electrónico Oficial
                    </label>
                    <input
                      type="email"
                      value={settingsForm.email}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, email: e.target.value })
                      }
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Telefone Institucional
                    </label>
                    <input
                      type="text"
                      value={settingsForm.phone}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, phone: e.target.value })
                      }
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Endereço
                    </label>
                    <input
                      type="text"
                      value={settingsForm.address}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, address: e.target.value })
                      }
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Lema</label>
                  <input
                    type="text"
                    value={settingsForm.tagline}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, tagline: e.target.value })
                    }
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      História
                    </label>
                    <textarea
                      rows={3}
                      value={settingsForm.history}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, history: e.target.value })
                      }
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Quem Somos
                    </label>
                    <textarea
                      rows={3}
                      value={settingsForm.whoWeAre}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, whoWeAre: e.target.value })
                      }
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Missão
                    </label>
                    <textarea
                      rows={3}
                      value={settingsForm.mission}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, mission: e.target.value })
                      }
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Visão
                    </label>
                    <textarea
                      rows={3}
                      value={settingsForm.vision}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, vision: e.target.value })
                      }
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Valores</label>
                  <input
                    type="text"
                    value={settingsForm.valuesText}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, valuesText: e.target.value })
                    }
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Rodapé Institucional
                  </label>
                  <input
                    type="text"
                    value={settingsForm.footerNote}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, footerNote: e.target.value })
                    }
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-[#4C1D95] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#3B0764]"
                >
                  Guardar Configurações Institucionais
                </button>
              </form>
            )}
          </main>
        </div>
      </div>
    </div>
  );
};
