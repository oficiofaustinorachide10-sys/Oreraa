import React, { useEffect, useRef, useState } from 'react';
import { Bell, Calendar, CheckCheck, Menu, Search, ShieldAlert, ShieldCheck, User, Users, X } from 'lucide-react';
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
  | 'support'
  | 'companies'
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
  onOpenSOS: () => void;
  onOpenAuth: () => void;
  onOpenSearch: () => void;
  onMarkNotificationRead: (id: number) => Promise<void>;
  onMarkAllNotificationsRead: () => Promise<void>;
}

const NAV_ITEMS: Array<{ id: PublicPage; label: string }> = [
  { id: 'home', label: 'Página Inicial' },
  { id: 'about', label: 'Sobre Nós' },
  { id: 'projects', label: 'Projectos' },
  { id: 'news', label: 'Notícias' },
  { id: 'events', label: 'Eventos' },
  { id: 'gallery', label: 'Galeria' },
  { id: 'support', label: 'Apoiar a ORERA' },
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
  onOpenSOS,
  onOpenAuth,
  onOpenSearch,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [browserPerm, setBrowserPerm] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported',
  );
  const notifRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    if (notifOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [notifOpen]);

  const handlePublicClick = (page: PublicPage) => {
    onSelectArea('public');
    onNavigatePublic(page);
    setMobileMenuOpen(false);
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

  const handleRequestBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const result = await Notification.requestPermission();
      setBrowserPerm(result);
    } catch {
      // Ignore permission rejection
    }
  };

  return (
    <header className="fixed top-0 inset-x-0 z-40 bg-white shadow-[0_4px_24px_-10px_rgba(76,29,149,0.22)] no-print">
      <div className="mx-auto flex h-[84px] max-w-[1400px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* Left: Prominent Official ORERA Logo filling the top white band cleanly */}
        <button
          type="button"
          onClick={() => handlePublicClick('home')}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B21B6] rounded-xl shrink-0 py-1"
          aria-label="Página inicial da ORERA"
        >
          <OreraLogo variant="header" />
          <div className="flex flex-col justify-center leading-none border-l border-purple-200 pl-2.5">
            <span className="text-[10px] sm:text-[10.5px] font-bold tracking-wider uppercase text-[#4C1D95]">
              Associação Rede de
            </span>
            <span className="mt-0.5 text-[17px] sm:text-[19px] font-extrabold tracking-tight text-[#3B0764]">
              RAPARIGAS
            </span>
            <span className="mt-0.5 text-[10px] sm:text-[10.5px] font-semibold tracking-[0.24em] uppercase text-[#4C1D95]">
              EM ACÇÃO
            </span>
          </div>
        </button>

        {/* Center: Exact Reference Horizontal Navigation */}
        <nav
          className="hidden xl:flex items-center gap-4 2xl:gap-5"
          aria-label="Navegação principal"
        >
          {NAV_ITEMS.map((item) => {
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
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-purple-200 bg-white text-[#4C1D95] hover:bg-purple-50 transition-colors shrink-0"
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
                aria-label="Notificações de eventos e plataforma"
                aria-expanded={notifOpen}
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#DC2626] px-1 text-[10px] font-bold text-white tabular-nums">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-purple-100 bg-white shadow-2xl overflow-hidden z-50">
                  <div className="flex items-center justify-between border-b border-purple-100 bg-[#FAF7FF] px-4 py-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-[#4C1D95]">
                        Notificações de Eventos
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
                        Receber avisos de novos eventos no navegador?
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
                        Ainda sem notificações de novos eventos ou avisos.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`px-4 py-3 transition-colors ${
                            n.isRead ? 'bg-white' : 'bg-purple-50/60'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2">
                              <Calendar
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#5B21B6]"
                                aria-hidden="true"
                              />
                              <div>
                                <p className="text-xs font-bold text-[#2E1065]">{n.title}</p>
                                <p className="mt-0.5 text-[11px] leading-relaxed text-stone-600">
                                  {n.message}
                                </p>
                              </div>
                            </div>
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
                      onClick={() => handlePublicClick('events')}
                      className="text-xs font-bold text-[#5B21B6] hover:underline"
                    >
                      Ver Calendário de Eventos →
                    </button>
                    <button
                      type="button"
                      onClick={handleReservedClick}
                      className="text-xs font-semibold text-stone-600 hover:text-[#2E1065]"
                    >
                      Minha Área
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onOpenSOS}
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#DC2626] to-[#B91C1C] px-3.5 sm:px-4 py-2 text-xs font-semibold text-white shadow-sm hover:from-[#B91C1C] hover:to-[#991B1B] transition-all whitespace-nowrap shrink-0"
          >
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Pedir Socorro</span>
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
              title="Centro de Controlo Exclusivo do Superadministrador"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Painel Admin</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleReservedClick}
            className="hidden sm:inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#5B21B6] to-[#4C1D95] pl-2.5 pr-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:from-[#4C1D95] hover:to-[#3B0764] transition-all whitespace-nowrap shrink-0"
            title={session ? `${session.user.displayName} (${session.user.email})` : 'Entrar com Google'}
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
                <span>Entrar / Membros</span>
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

      {/* Tablet / Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="xl:hidden border-t border-purple-100 bg-white px-4 py-4 shadow-xl">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {NAV_ITEMS.map((item) => (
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
                  <span>Painel Admin</span>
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
                  {session ? `Minha Área (${session.user.displayName})` : 'Entrar com Google'}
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
