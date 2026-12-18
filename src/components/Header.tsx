import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  CheckCheck,
  ChevronDown,
  Menu,
  MessageCircle,
  Search,
  ShieldAlert,
  ShieldCheck,
  User,
  Users,
  X,
} from 'lucide-react';
import { isOwnerAdminEmail } from '../lib/supabaseData';
import { OreraLogo } from './OreraLogo';
import type { NotificationItem, SessionData } from '../types/orera';

export type PublicPage =
  | 'home'
  | 'about'
  | 'projects'
  | 'news'
  | 'events'
  | 'gallery'
  | 'companies'
  | 'entities'
  | 'support'
  | 'contact';

export type WorkspaceArea = 'public' | 'member' | 'admin';

interface HeaderProps {
  activeArea: WorkspaceArea;
  activePublicPage: PublicPage;
  session: SessionData | null;
  activeMembersCount: number;
  notifications: NotificationItem[];
  unreadCount: number;
  onNavigatePublic: (page: PublicPage) => void;
  onSelectArea: (area: WorkspaceArea) => void;
  onOpenMemberTab: (tab: 'community' | 'notifications' | 'profile') => void;
  onSelectNotification: (notif: NotificationItem) => Promise<void> | void;
  onOpenSOS: () => void;
  onOpenAuth: () => void;
  onOpenSearch: () => void;
  onMarkNotificationRead: (id: number) => Promise<void>;
  onMarkAllNotificationsRead: () => Promise<void>;
}

const PRIMARY_NAV_ITEMS: Array<{ id: PublicPage; label: string }> = [
  { id: 'home', label: 'Página Inicial' },
  { id: 'about', label: 'Sobre Nós' },
  { id: 'projects', label: 'Projectos' },
  { id: 'news', label: 'Notícias' },
  { id: 'events', label: 'Eventos' },
  { id: 'gallery', label: 'Galeria' },
  { id: 'support', label: 'Apoiar a ORERA' },
];

const SECONDARY_NAV_ITEMS: Array<{ id: PublicPage; label: string }> = [
  { id: 'companies', label: 'Empresas Apoiantes' },
  { id: 'entities', label: 'Entidades Responsáveis' },
  { id: 'contact', label: 'Contactos' },
];

export const Header: React.FC<HeaderProps> = ({
  activeArea,
  activePublicPage,
  session,
  activeMembersCount,
  notifications,
  unreadCount,
  onNavigatePublic,
  onSelectArea,
  onOpenMemberTab,
  onSelectNotification,
  onOpenSOS,
  onOpenAuth,
  onOpenSearch,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [browserPerm, setBrowserPerm] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported',
  );
  const notifRef = useRef<HTMLDivElement | null>(null);
  const moreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    if (notifOpen || moreMenuOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [notifOpen, moreMenuOpen]);

  const handlePublicClick = (page: PublicPage) => {
    onSelectArea('public');
    onNavigatePublic(page);
    setMobileMenuOpen(false);
    setMoreMenuOpen(false);
    setNotifOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isVerifiedOwnerAdmin = Boolean(
    session &&
      session.user.role === 'superadministrador' &&
      isOwnerAdminEmail(session.user.email),
  );

  const handleReservedClick = () => {
    setMobileMenuOpen(false);
    setMoreMenuOpen(false);
    setNotifOpen(false);
    if (!session) {
      onOpenAuth();
      return;
    }
    if (isVerifiedOwnerAdmin) {
      onSelectArea('admin');
    } else {
      onSelectArea('member');
    }
  };

  const handleMemberQuickTab = (tab: 'community' | 'notifications' | 'profile') => {
    setMobileMenuOpen(false);
    setMoreMenuOpen(false);
    setNotifOpen(false);
    if (!session) {
      onOpenAuth();
      return;
    }
    onOpenMemberTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRequestBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const result = await Notification.requestPermission();
      setBrowserPerm(result);
    } catch {
      // Ignore permission rejection
    }
  };

  const allNavItems: Array<{ id: PublicPage; label: string }> = [
    ...PRIMARY_NAV_ITEMS,
    ...SECONDARY_NAV_ITEMS,
  ];

  return (
    <header className="fixed top-0 inset-x-0 z-40 bg-white pt-[env(safe-area-inset-top)] shadow-[0_4px_24px_-10px_rgba(76,29,149,0.22)] no-print">
      <div className="mx-auto flex h-[64px] lg:h-[84px] max-w-[1400px] items-center justify-between gap-2 sm:gap-3 px-3 sm:px-6 lg:px-8">
        {/* Left: Official ORERA Logo */}
        <button
          type="button"
          onClick={() => handlePublicClick('home')}
          className="flex items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B21B6] rounded-xl shrink-0 py-1"
          aria-label="Página inicial da ORERA"
        >
          <OreraLogo variant="header" />
          <div className="flex flex-col justify-center leading-none border-l border-purple-200 pl-2 sm:pl-2.5">
            <span className="hidden sm:block text-[10px] sm:text-[10.5px] font-bold tracking-wider uppercase text-[#4C1D95]">
              Associação Rede de
            </span>
            <span className="text-[15px] sm:mt-0.5 sm:text-[19px] font-extrabold tracking-tight text-[#3B0764]">
              RAPARIGAS
            </span>
            <span className="mt-0.5 text-[9px] sm:text-[10.5px] font-semibold tracking-[0.2em] uppercase text-[#4C1D95]">
              EM ACÇÃO
            </span>
          </div>
        </button>

        {/* Center: Organized App Navigation */}
        <nav
          className="hidden xl:flex items-center gap-4"
          aria-label="Navegação principal"
        >
          {PRIMARY_NAV_ITEMS.map((item) => {
            const isActive = activeArea === 'public' && activePublicPage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handlePublicClick(item.id)}
                className={`relative py-1.5 text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'text-[#4C1D95]'
                    : 'text-[#3B1976]/85 hover:text-[#4C1D95]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    className="absolute inset-x-0 -bottom-0.5 h-[2.5px] rounded-full bg-[#5B21B6]"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}

          {/* Organized Secondary Categories + Community Dropdown */}
          <div className="relative" ref={moreRef}>
            <button
              type="button"
              onClick={() => setMoreMenuOpen((prev) => !prev)}
              aria-expanded={moreMenuOpen}
              className={`inline-flex items-center gap-1 py-1.5 text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                SECONDARY_NAV_ITEMS.some((s) => activeArea === 'public' && activePublicPage === s.id)
                  ? 'text-[#4C1D95]'
                  : 'text-[#3B1976]/85 hover:text-[#4C1D95]'
              }`}
            >
              <span>Mais</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${moreMenuOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>

            {moreMenuOpen && (
              <div className="absolute left-0 mt-2 w-60 rounded-2xl border border-purple-100 bg-white p-2 shadow-xl z-50">
                {SECONDARY_NAV_ITEMS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handlePublicClick(item.id)}
                    className={`block w-full rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                      activeArea === 'public' && activePublicPage === item.id
                        ? 'bg-purple-50 text-[#4C1D95]'
                        : 'text-[#2E1065] hover:bg-purple-50/70'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
                <div className="my-1.5 border-t border-purple-100" />
                <button
                  type="button"
                  onClick={() => handleMemberQuickTab('community')}
                  className="flex w-full items-center gap-2 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold text-[#2E1065] hover:bg-purple-50/70"
                >
                  <MessageCircle className="h-3.5 w-3.5 text-[#5B21B6]" aria-hidden="true" />
                  <span>Comunidade</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleMemberQuickTab('notifications')}
                  className="flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold text-[#2E1065] hover:bg-purple-50/70"
                >
                  <span className="inline-flex items-center gap-2">
                    <Bell className="h-3.5 w-3.5 text-[#5B21B6]" aria-hidden="true" />
                    <span>Notificações</span>
                  </span>
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                      {unreadCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleMemberQuickTab('profile')}
                  className="flex w-full items-center gap-2 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold text-[#2E1065] hover:bg-purple-50/70"
                >
                  <User className="h-3.5 w-3.5 text-[#5B21B6]" aria-hidden="true" />
                  <span>Perfil</span>
                </button>
              </div>
            )}
          </div>
        </nav>

        {/* Right: Active Members Live Counter + Search + Notifications + SOS + Profile/Area */}
        <div className="flex items-center gap-2 shrink-0">
          <div
            className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-[#FAF7FF] px-3 py-1.5 text-xs font-bold text-[#3B0764] shrink-0"
            title="Contas activas e seguidores da plataforma ORERA em tempo real"
          >
            <Users className="h-3.5 w-3.5 text-[#5B21B6]" aria-hidden="true" />
            <span className="tabular-nums">{activeMembersCount}</span>
            <span className="hidden 2xl:inline font-semibold text-[#5B21B6]">
              {activeMembersCount === 1 ? 'membro activo' : 'membros activos'}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenSearch}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-purple-200 bg-white text-[#4C1D95] hover:bg-purple-50 transition-colors shrink-0"
            aria-label="Pesquisar na plataforma"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </button>

          {session && (
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-purple-200 bg-white text-[#4C1D95] hover:bg-purple-50 transition-colors shrink-0"
                aria-label={`Notificações (${unreadCount} por ler)`}
                aria-expanded={notifOpen}
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span
                    className="absolute -top-1.5 -right-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#DC2626] px-1 text-[10px] font-extrabold text-white shadow-xs ring-2 ring-white tabular-nums"
                    title={`${unreadCount} notificações não lidas`}
                  >
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-purple-100 bg-white shadow-2xl overflow-hidden z-50">
                  <div className="flex items-center justify-between border-b border-purple-100 bg-[#FAF7FF] px-4 py-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-[#4C1D95]">
                        Notificações ORERA
                      </p>
                      <p className="text-[11px] text-stone-500">
                        {unreadCount > 0
                          ? `${unreadCount} por ler na sua conta`
                          : 'Todas as notificações lidas'}
                      </p>
                    </div>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={onMarkAllNotificationsRead}
                        className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-[#5B21B6] border border-purple-200 hover:bg-purple-50"
                      >
                        <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Marcar lidas
                      </button>
                    )}
                  </div>

                  {browserPerm === 'default' && (
                    <div className="border-b border-purple-100 bg-purple-50/70 px-4 py-2.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#3B0764]">
                        Receber notificações no dispositivo?
                      </span>
                      <button
                        type="button"
                        onClick={handleRequestBrowserNotifications}
                        className="rounded-full bg-[#5B21B6] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#4C1D95] shrink-0"
                      >
                        Activar
                      </button>
                    </div>
                  )}

                  <div className="max-h-80 overflow-y-auto divide-y divide-purple-50">
                    {notifications.length === 0 ? (
                      <p className="p-5 text-center text-xs text-stone-500">
                        Ainda sem notificações recentes.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`px-4 py-3 transition-colors ${
                            n.isRead ? 'bg-white' : 'bg-purple-50/75'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setNotifOpen(false);
                                void onSelectNotification(n);
                              }}
                              className="flex flex-1 items-start gap-2.5 text-left hover:opacity-85"
                            >
                              {n.type === 'comunidade' ? (
                                <MessageCircle
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#5B21B6]"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Calendar
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#5B21B6]"
                                  aria-hidden="true"
                                />
                              )}
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-[#2E1065]">{n.title}</p>
                                <p className="mt-0.5 text-[11px] leading-relaxed text-stone-600">
                                  {n.message}
                                </p>
                              </div>
                            </button>
                            {!n.isRead && (
                              <button
                                type="button"
                                onClick={() => onMarkNotificationRead(n.id)}
                                className="shrink-0 text-[10px] font-bold text-[#5B21B6] hover:underline"
                              >
                                Lida
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="border-t border-purple-100 bg-white px-4 py-2.5 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => handleMemberQuickTab('notifications')}
                      className="text-xs font-bold text-[#5B21B6] hover:underline"
                    >
                      Todas as Notificações →
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMemberQuickTab('community')}
                      className="text-xs font-semibold text-stone-600 hover:text-[#2E1065]"
                    >
                      Comunidade
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onOpenSOS}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-gradient-to-r from-[#DC2626] to-[#B91C1C] px-3 sm:px-4 py-2 text-xs font-semibold text-white shadow-sm hover:from-[#B91C1C] hover:to-[#991B1B] transition-all whitespace-nowrap shrink-0"
            aria-label="Pedir Socorro"
          >
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Pedir Socorro</span>
            <span className="sm:hidden">SOS</span>
          </button>

          {isVerifiedOwnerAdmin && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onSelectArea('admin');
              }}
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold shadow-sm transition-all whitespace-nowrap shrink-0 ${
                activeArea === 'admin'
                  ? 'bg-[#2E1065] text-amber-300 ring-2 ring-amber-300/60'
                  : 'border border-purple-300 bg-purple-50 text-[#4C1D95] hover:bg-purple-100'
              }`}
              title="Área de Administração Exclusiva do Superadministrador"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Área de Administração</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleReservedClick}
            className="hidden sm:inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] pl-2.5 pr-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:from-[#4C1D95] hover:to-[#3B0764] transition-all whitespace-nowrap shrink-0"
            title={session ? `${session.user.displayName} (${session.user.email})` : 'Entrar ou Criar Conta'}
          >
            {session ? (
              <>
                <span className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-full bg-white/20 ring-1 ring-white/40 shrink-0">
                  {session.user.avatarUrl ? (
                    <img
                      src={session.user.avatarUrl}
                      alt={session.user.displayName}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <User className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </span>
                <span className="max-w-[115px] truncate">{session.user.displayName}</span>
              </>
            ) : (
              <>
                <User className="h-3.5 w-3.5 shrink-0 ml-1" aria-hidden="true" />
                <span>Entrar / Criar Conta</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex xl:hidden items-center justify-center rounded-full border border-purple-200 p-2 text-[#4C1D95] hover:bg-purple-50 min-h-[38px] min-w-[38px]"
            aria-label={mobileMenuOpen ? 'Fechar menu' : 'Abrir menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Subtle Curved Decorative Header Edge */}
      <div
        className="pointer-events-none absolute -bottom-3 left-0 right-0 h-3 overflow-hidden"
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 1440 24"
          preserveAspectRatio="none"
          className="h-full w-full"
        >
          <path
            d="M0,0 L1440,0 L1440,4 C1100,20 750,8 420,16 C220,21 90,23 0,8 Z"
            fill="#FFFFFF"
          />
        </svg>
      </div>

      {/* Tablet / Mobile App Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="xl:hidden border-t border-purple-100 bg-white px-4 py-4 shadow-xl max-h-[80vh] overflow-y-auto">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {allNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handlePublicClick(item.id)}
                className={`rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                  activeArea === 'public' && activePublicPage === item.id
                    ? 'bg-purple-50 text-[#4C1D95] border border-purple-200'
                    : 'text-[#2E1065] hover:bg-purple-50/60'
                }`}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleMemberQuickTab('community')}
              className="rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-[#2E1065] hover:bg-purple-50/60"
            >
              Comunidade
            </button>
            <button
              type="button"
              onClick={() => handleMemberQuickTab('notifications')}
              className="flex items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-[#2E1065] hover:bg-purple-50/60"
            >
              <span>Notificações</span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => handleMemberQuickTab('profile')}
              className="rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-[#2E1065] hover:bg-purple-50/60"
            >
              Perfil
            </button>
          </div>

          <div className="mt-4 border-t border-purple-100 pt-3 space-y-2.5">
            <div className="flex items-center justify-between rounded-xl bg-[#FAF7FF] px-3 py-2 text-xs font-semibold text-[#3B0764]">
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-[#5B21B6]" aria-hidden="true" />
                Comunidade activa na ORERA
              </span>
              <span className="font-bold tabular-nums text-[#5B21B6]">
                {activeMembersCount} {activeMembersCount === 1 ? 'membro' : 'membros'}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              {isVerifiedOwnerAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onSelectArea('admin');
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-purple-300 bg-purple-50 px-4 py-2.5 text-sm font-bold text-[#4C1D95]"
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Área de Administração</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleReservedClick}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] px-4 py-2.5 text-sm font-semibold text-white"
              >
                {session?.user.avatarUrl ? (
                  <img
                    src={session.user.avatarUrl}
                    alt={session.user.displayName}
                    referrerPolicy="no-referrer"
                    className="h-5 w-5 rounded-full object-cover ring-1 ring-white/50"
                  />
                ) : (
                  <User className="h-4 w-4" aria-hidden="true" />
                )}
                <span className="truncate">
                  {session ? `Perfil (${session.user.displayName})` : 'Entrar com Google'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenSearch();
                }}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-purple-200 px-4 py-2.5 text-sm font-semibold text-[#4C1D95]"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                Pesquisar
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
