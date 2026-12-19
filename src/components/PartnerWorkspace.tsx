import React, { useEffect, useState } from 'react';
import { ArrowLeft, Building2, FileText, FolderKanban, LogOut, Megaphone } from 'lucide-react';
import { logOut } from '../lib/authClient';
import {
  loadPartnerDashboardSupabase,
  type PartnerDashboardData,
} from '../lib/supabaseService';
import type { SessionData } from '../types/orera';
import type { WorkspaceArea } from './Header';

interface PartnerWorkspaceProps {
  session: SessionData;
  onSelectArea: (area: WorkspaceArea) => void;
  onOpenAuth: () => void;
}

export const PartnerWorkspace: React.FC<PartnerWorkspaceProps> = ({
  session,
  onSelectArea,
  onOpenAuth,
}) => {
  const [data, setData] = useState<PartnerDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await loadPartnerDashboardSupabase();
        if (res.ok && res.data) {
          setData(res.data);
        } else {
          setErrorMsg(res.error || 'Não foi possível carregar a área de parceiros.');
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Erro ao consultar Supabase.');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  const isStaff = ['administrador', 'superadministrador', 'coordenador', 'editor'].includes(
    session.user.role,
  );

  return (
    <div className="pt-[84px] min-h-screen bg-[#F8F7FB]">
      <div className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onSelectArea('public')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-purple-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#4C1D95] hover:bg-purple-50 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Voltar</span>
            </button>
            <div>
              <p className="text-xs text-stone-500">Área Privada de Parceiros Institucionais</p>
              <h1 className="text-lg font-bold text-stone-950">
                {data?.partner?.organizationName || session.user.displayName}
              </h1>
            </div>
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
            {isStaff && (
              <button
                type="button"
                onClick={() => onSelectArea('admin')}
                className="rounded-lg bg-[#4C1D95] px-3 py-1.5 text-xs font-semibold text-white"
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
              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-600"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sair
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {loading ? (
          <div className="rounded-xl border border-stone-200 bg-white p-8 text-sm text-stone-500">
            A carregar área de parceiros...
          </div>
        ) : errorMsg ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
            {errorMsg}
          </div>
        ) : !data?.partner ? (
          <div className="rounded-xl border border-stone-200 bg-white p-8">
            <h2 className="text-xl font-semibold text-stone-950">
              Registo de Organização Parceira
            </h2>
            <p className="mt-2 text-sm text-stone-600">
              Ainda não associou uma organização parceira a esta conta. Submeta a proposta de
              parceria para aprovação institucional.
            </p>
            <button
              type="button"
              onClick={onOpenAuth}
              className="mt-4 rounded-lg bg-[#4C1D95] px-4 py-2 text-xs font-semibold text-white"
            >
              Registar Organização Parceira
            </button>
          </div>
        ) : (
          <>
            <div className="rounded-xl border border-stone-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex items-start gap-3">
                <Building2 className="h-6 w-6 text-[#4C1D95] shrink-0" />
                <div>
                  <p className="text-xs text-stone-500">
                    {data.partner.sector} · Estado: {data.partner.status}
                  </p>
                  <h2 className="text-lg font-bold text-stone-950">
                    {data.partner.organizationName}
                  </h2>
                  <p className="mt-1 text-sm text-stone-600">{data.partner.description}</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-xl border border-stone-200 bg-white p-6">
                <h3 className="flex items-center gap-2 text-base font-semibold text-stone-950">
                  <FolderKanban className="h-4 w-4 text-[#4C1D95]" />
                  Projectos em Colaboração e Portfólio ORERA
                </h3>
                <div className="mt-4 divide-y divide-stone-100">
                  {(data.collaborativeProjects.length > 0
                    ? data.collaborativeProjects
                    : data.institutionalProjects
                  ).map((p) => (
                    <div key={p.id} className="py-3">
                      <p className="text-xs text-stone-500">
                        {p.category} · {p.status} · {p.location}
                      </p>
                      <p className="text-sm font-semibold text-stone-900">{p.title}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-6">
                <div className="rounded-xl border border-stone-200 bg-white p-6">
                  <h3 className="flex items-center gap-2 text-base font-semibold text-stone-950">
                    <Megaphone className="h-4 w-4 text-[#4C1D95]" />
                    Comunicados para Parceiros
                  </h3>
                  <div className="mt-3 divide-y divide-stone-100">
                    {data.announcements.map((a) => (
                      <div key={a.id} className="py-3">
                        <p className="text-sm font-semibold text-stone-900">{a.title}</p>
                        <p className="text-xs text-stone-600 mt-0.5">{a.content}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-stone-200 bg-white p-6">
                  <h3 className="flex items-center gap-2 text-base font-semibold text-stone-950">
                    <FileText className="h-4 w-4 text-[#4C1D95]" />
                    Documentos Partilhados
                  </h3>
                  <div className="mt-3 divide-y divide-stone-100">
                    {data.documents.map((d) => (
                      <div key={d.id} className="py-3">
                        <p className="text-sm font-semibold text-stone-900">{d.title}</p>
                        <p className="text-xs text-stone-600">{d.description}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
