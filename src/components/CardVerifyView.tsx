import React, { useEffect, useState } from 'react';
import { CheckCircle2, ShieldX, X } from 'lucide-react';
import { verifySupabaseCardByToken } from '../lib/supabaseData';
import { OreraLogo } from './OreraLogo';

interface CardVerifyViewProps {
  token: string;
  onClose: () => void;
}

interface VerifyResult {
  valid: boolean;
  cardNumber?: string;
  memberName?: string;
  memberRole?: string;
  memberType?: string;
  status?: string;
  expiresAt?: string;
  error?: string;
}

export const CardVerifyView: React.FC<CardVerifyViewProps> = ({ token, onClose }) => {
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<VerifyResult | null>(null);

  useEffect(() => {
    const verify = async () => {
      setLoading(true);
      try {
        const res = await fetch(`./api/cards/verify/${encodeURIComponent(token)}`);
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          setResult((await res.json()) as VerifyResult);
          return;
        }
        throw new Error('Static verify fallback');
      } catch {
        const sbRes = await verifySupabaseCardByToken(token);
        if (sbRes) {
          setResult(sbRes);
        } else {
          setResult({ valid: false, error: 'Erro ao verificar autenticidade do cartão.' });
        }
      } finally {
        setLoading(false);
      }
    };
    void verify();
  }, [token]);

  const statusText =
    result?.status === 'ativo'
      ? 'Activo'
      : result?.status === 'expirado'
        ? 'Expirado'
        : 'Inactivo';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-stone-200 pb-4">
          <OreraLogo variant="header" />
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100"
            aria-label="Fechar verificação"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {loading ? (
          <p className="py-8 text-center text-sm text-stone-500">
            A verificar autenticidade do cartão...
          </p>
        ) : result?.valid ? (
          <div className="mt-5 space-y-4 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-700" />
            <h2 className="text-lg font-bold text-stone-950">Cartão Autêntico e Activo</h2>
            <div className="rounded-xl border border-purple-200 bg-purple-50/40 p-4 text-left text-sm space-y-1.5">
              <p>
                <strong>Titular:</strong> {result.memberName}
              </p>
              <p>
                <strong>Nº de Identificação:</strong>{' '}
                <span className="font-mono font-bold text-[#4C1D95]">{result.cardNumber}</span>
              </p>
              <p>
                <strong>Categoria:</strong>{' '}
                <span className="capitalize">{result.memberType || result.memberRole}</span>
              </p>
              <p>
                <strong>Estado:</strong>{' '}
                <span className="inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">
                  {statusText}
                </span>
              </p>
              <p>
                <strong>Validade:</strong>{' '}
                {result.expiresAt ? new Date(result.expiresAt).toLocaleDateString('pt-PT') : '—'}
              </p>
            </div>
            <p className="text-xs text-stone-500">
              Verificação pública protegida: nenhum dado pessoal sensível (e-mail ou telefone) é
              exposto.
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-3 text-center">
            <ShieldX className="mx-auto h-10 w-10 text-red-700" />
            <h2 className="text-lg font-bold text-stone-950">Cartão Não Válido ({statusText})</h2>
            <p className="text-sm text-stone-600">
              {result?.error ||
                'Este cartão encontra-se inactivo, expirado ou não foi reconhecido.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
