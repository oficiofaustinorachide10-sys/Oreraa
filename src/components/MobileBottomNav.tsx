import React from 'react';
import {
  Calendar,
  Home,
  MessageCircle,
  Newspaper,
  ShieldCheck,
  User,
} from 'lucide-react';
import { isOwnerAdminEmail } from '../lib/supabaseData';
import type { SessionData } from '../types/orera';
import type { PublicPage, WorkspaceArea } from './Header';
import type { MemberTab } from './MemberWorkspace';

interface MobileBottomNavProps {
  activeArea: WorkspaceArea;
  activePublicPage: PublicPage;
  memberTab: MemberTab;
  session: SessionData | null;
  unreadCount: number;
  onNavigatePublic: (page: PublicPage) => void;
  onSelectArea: (area: WorkspaceArea) => void;
  onOpenMemberTab: (tab: MemberTab) => void;
  onOpenAuth: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeArea,
  activePublicPage,
  memberTab,
  session,
  unreadCount,
  onNavigatePublic,
  onSelectArea,
  onOpenMemberTab,
  onOpenAuth,
}) => {
  const isVerifiedAdmin = Boolean(
    session &&
      session.user.role === 'superadministrador' &&
      isOwnerAdminEmail(session.user.email),
  );

  const goPublic = (page: PublicPage) => {
    onSelectArea('public');
    onNavigatePublic(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goMember = (tab: MemberTab) => {
    if (!session) {
      onOpenAuth();
      return;
    }
    onOpenMemberTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isHome = activeArea === 'public' && activePublicPage === 'home';
  const isNews =
    activeArea === 'public' &&
    (activePublicPage === 'news' || activePublicPage === 'projects');
  const isEvents = activeArea === 'public' && activePublicPage === 'events';
  const isCommunity = activeArea === 'member' && memberTab === 'community';
  const isProfile = activeArea === 'member' && memberTab !== 'community';
  const isAdmin = activeArea === 'admin';

  return (
    <nav
      aria-label="Navegação principal móvel"
      className="fixed bottom-0 inset-x-0 z-40 border-t border-purple-100 bg-white/95 backdrop-blur-md shadow-[0_-6px_24px_-12px_rgba(46,16,101,0.18)] lg:hidden no-print pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid max-w-lg grid-cols-5 items-stretch">
        <button
          type="button"
          onClick={() => goPublic('home')}
          className={`flex min-h-[58px] flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-bold transition-colors ${
            isHome ? 'text-[#4C1D95]' : 'text-stone-500 hover:text-[#4C1D95]'
          }`}
        >
          <span
            className={`flex h-7 w-10 items-center justify-center rounded-full transition-colors ${
              isHome ? 'bg-purple-100 text-[#4C1D95]' : ''
            }`}
          >
            <Home className="h-[19px] w-[19px]" aria-hidden="true" />
          </span>
          <span>Início</span>
        </button>

        <button
          type="button"
          onClick={() => goPublic('news')}
          className={`flex min-h-[58px] flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-bold transition-colors ${
            isNews ? 'text-[#4C1D95]' : 'text-stone-500 hover:text-[#4C1D95]'
          }`}
        >
          <span
            className={`flex h-7 w-10 items-center justify-center rounded-full transition-colors ${
              isNews ? 'bg-purple-100 text-[#4C1D95]' : ''
            }`}
          >
            <Newspaper className="h-[19px] w-[19px]" aria-hidden="true" />
          </span>
          <span>Mural</span>
        </button>

        <button
          type="button"
          onClick={() => goPublic('events')}
          className={`flex min-h-[58px] flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-bold transition-colors ${
            isEvents ? 'text-[#4C1D95]' : 'text-stone-500 hover:text-[#4C1D95]'
          }`}
        >
          <span
            className={`flex h-7 w-10 items-center justify-center rounded-full transition-colors ${
              isEvents ? 'bg-purple-100 text-[#4C1D95]' : ''
            }`}
          >
            <Calendar className="h-[19px] w-[19px]" aria-hidden="true" />
          </span>
          <span>Eventos</span>
        </button>

        <button
          type="button"
          onClick={() => goMember('community')}
          className={`relative flex min-h-[58px] flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-bold transition-colors ${
            isCommunity ? 'text-[#4C1D95]' : 'text-stone-500 hover:text-[#4C1D95]'
          }`}
        >
          <span
            className={`relative flex h-7 w-10 items-center justify-center rounded-full transition-colors ${
              isCommunity ? 'bg-purple-100 text-[#4C1D95]' : ''
            }`}
          >
            <MessageCircle className="h-[19px] w-[19px]" aria-hidden="true" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#DC2626] px-1 text-[9px] font-extrabold text-white tabular-nums ring-1 ring-white">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </span>
          <span>Comunidade</span>
        </button>

        {isVerifiedAdmin ? (
          <button
            type="button"
            onClick={() => {
              onSelectArea('admin');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex min-h-[58px] flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-bold transition-colors ${
              isAdmin ? 'text-[#4C1D95]' : 'text-stone-500 hover:text-[#4C1D95]'
            }`}
          >
            <span
              className={`flex h-7 w-10 items-center justify-center rounded-full transition-colors ${
                isAdmin ? 'bg-[#2E1065] text-amber-300' : ''
              }`}
            >
              <ShieldCheck className="h-[19px] w-[19px]" aria-hidden="true" />
            </span>
            <span>Admin</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => goMember('profile')}
            className={`flex min-h-[58px] flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-bold transition-colors ${
              isProfile ? 'text-[#4C1D95]' : 'text-stone-500 hover:text-[#4C1D95]'
            }`}
          >
            <span
              className={`flex h-7 w-10 items-center justify-center rounded-full transition-colors ${
                isProfile ? 'bg-purple-100 text-[#4C1D95]' : ''
              }`}
            >
              {session?.user.avatarUrl ? (
                <img
                  src={session.user.avatarUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-5 w-5 rounded-full object-cover ring-1 ring-purple-300"
                />
              ) : (
                <User className="h-[19px] w-[19px]" aria-hidden="true" />
              )}
            </span>
            <span>{session ? 'Perfil' : 'Entrar'}</span>
          </button>
        )}
      </div>
    </nav>
  );
};
