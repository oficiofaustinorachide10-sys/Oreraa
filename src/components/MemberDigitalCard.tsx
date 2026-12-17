import React, { useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  CheckCircle2,
  Clock,
  Download,
  Info,
  Lock,
  Mail,
  Phone,
  Printer,
  ShieldCheck,
  Smartphone,
  User,
  Users,
} from 'lucide-react';
import { resolveAssetUrl } from '../lib/assets';
import type { MemberCardInfo, MembershipInfo, OrganizationSettings, UserProfile } from '../types/orera';

interface MemberDigitalCardProps {
  user: UserProfile;
  membership: MembershipInfo | null;
  card: MemberCardInfo | null;
  settings?: OrganizationSettings | null;
  verifyUrl: string;
  onVerifyCardToken?: (token: string) => void;
  onRequestMembership?: () => void;
}

function formatMemberCategory(
  memberType?: string | null,
  role?: string | null,
): 'Administrador' | 'Líder' | 'Efectivo' {
  if (role === 'superadministrador' || role === 'administrador') return 'Administrador';
  if (role === 'coordenador' || role === 'editor' || memberType === 'lider') return 'Líder';
  return 'Efectivo';
}

function resolveCardStatusLabel(card: MemberCardInfo | null): {
  label: 'Activo' | 'Inactivo' | 'Expirado' | 'Pendente';
  isActive: boolean;
} {
  if (!card) {
    return { label: 'Pendente', isActive: false };
  }
  const expired = new Date(card.expiresAt).getTime() < Date.now();
  if (expired) {
    return { label: 'Expirado', isActive: false };
  }
  if (card.status === 'ativo') {
    return { label: 'Activo', isActive: true };
  }
  return { label: 'Inactivo', isActive: false };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadImage(src: string, useCors = false): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (useCors) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export const MemberDigitalCard: React.FC<MemberDigitalCardProps> = ({
  user,
  membership,
  card,
  settings,
  verifyUrl,
  onVerifyCardToken,
  onRequestMembership,
}) => {
  const qrWrapperRef = useRef<HTMLDivElement | null>(null);
  const [downloading, setDownloading] = useState(false);

  const isApproved = Boolean(
    card &&
      membership?.status !== 'pendente' &&
      membership?.status !== 'rejeitado',
  );

  const cardStatus = resolveCardStatusLabel(isApproved ? card : null);
  const canDownload = isApproved && cardStatus.isActive;

  const emblemUrl = resolveAssetUrl('assets/aistudio/orera-emblem.png');
  const officialEmail =
    settings?.email && !settings.email.includes('confirmar')
      ? settings.email
      : 'associacaoorera.org@gmail.com';
  const officialPhone =
    settings?.phone && !settings.phone.includes('confirmar')
      ? settings.phone
      : '+258 84 753 2100';

  const memberCategory = formatMemberCategory(membership?.memberType, user.role);
  const formattedValidity = card?.expiresAt
    ? new Date(card.expiresAt).toLocaleDateString('pt-PT')
    : '—';
  const formattedPhone = user.phone?.trim() || 'Não informado';

  const handleDownloadPng = async () => {
    if (!canDownload || !card) return;
    setDownloading(true);
    try {
      const width = 1200;
      const singleHeight = 771;
      const gap = 36;
      const totalHeight = singleHeight * 2 + gap;

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = totalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Page background
      ctx.fillStyle = '#F5F3FF';
      ctx.fillRect(0, 0, width, totalHeight);

      // Load images in parallel
      const emblemImg = await loadImage(emblemUrl, true);
      const avatarImg = user.avatarUrl ? await loadImage(user.avatarUrl, true) : null;

      let qrImg: HTMLImageElement | null = null;
      const svgEl = qrWrapperRef.current?.querySelector('svg');
      if (svgEl) {
        const serialized = new XMLSerializer().serializeToString(svgEl);
        const svgBlob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
        const svgUrl = URL.createObjectURL(svgBlob);
        qrImg = await loadImage(svgUrl, false);
        URL.revokeObjectURL(svgUrl);
      }

      // ================== FRONT CARD ==================
      ctx.save();
      drawRoundedRect(ctx, 20, 20, width - 40, singleHeight - 40, 36);
      ctx.clip();

      const frontGrad = ctx.createLinearGradient(20, 20, width - 20, singleHeight - 20);
      frontGrad.addColorStop(0, '#FFFFFF');
      frontGrad.addColorStop(0.65, '#FAF6FF');
      frontGrad.addColorStop(1, '#EDE4FF');
      ctx.fillStyle = frontGrad;
      ctx.fillRect(20, 20, width - 40, singleHeight - 40);

      // Right decorative purple arc
      ctx.fillStyle = '#5B21B6';
      ctx.beginPath();
      ctx.moveTo(width - 230, 20);
      ctx.quadraticCurveTo(width - 40, 220, width - 110, singleHeight - 40);
      ctx.lineTo(width - 20, singleHeight - 40);
      ctx.lineTo(width - 20, 20);
      ctx.closePath();
      ctx.fill();

      // Bottom sweeping wave
      const waveGrad = ctx.createLinearGradient(20, singleHeight - 130, width - 20, singleHeight - 20);
      waveGrad.addColorStop(0, '#4C1D95');
      waveGrad.addColorStop(0.55, '#6D28D9');
      waveGrad.addColorStop(1, '#3B0764');
      ctx.fillStyle = waveGrad;
      ctx.beginPath();
      ctx.moveTo(20, singleHeight - 125);
      ctx.bezierCurveTo(340, singleHeight - 65, 760, singleHeight - 145, width - 20, singleHeight - 95);
      ctx.lineTo(width - 20, singleHeight - 20);
      ctx.lineTo(20, singleHeight - 20);
      ctx.closePath();
      ctx.fill();

      // Emblem left
      if (emblemImg) {
        ctx.drawImage(emblemImg, 68, 72, 220, 220);
      }

      // Left motto
      ctx.fillStyle = '#4C1D95';
      ctx.font = 'italic 600 23px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('Juntas por uma sociedade', 178, 365);
      ctx.fillText('mais justa e igualitária', 178, 397);

      // Vertical divider
      ctx.strokeStyle = 'rgba(91, 33, 182, 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(335, 70);
      ctx.lineTo(335, singleHeight - 145);
      ctx.stroke();

      // Header right
      ctx.fillStyle = '#1E103C';
      ctx.font = '700 22px system-ui, sans-serif';
      ctx.fillText('ASSOCIAÇÃO REDE DE', 660, 82);
      ctx.fillStyle = '#3B0764';
      ctx.font = '900 46px system-ui, sans-serif';
      ctx.fillText('RAPARIGAS', 660, 128);
      ctx.fillStyle = '#1E103C';
      ctx.font = '600 21px system-ui, sans-serif';
      ctx.fillText('E M   A C Ç Ã O', 660, 158);

      // ORERA pill
      drawRoundedRect(ctx, 595, 170, 130, 34, 17);
      ctx.fillStyle = '#4C1D95';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 18px system-ui, sans-serif';
      ctx.fillText('ORERA', 660, 193);

      // CARTÃO DE MEMBRO pill
      drawRoundedRect(ctx, 485, 214, 350, 44, 22);
      ctx.fillStyle = '#4C1D95';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 20px system-ui, sans-serif';
      ctx.fillText('CARTÃO DE MEMBRO', 660, 243);

      // Photo frame
      ctx.save();
      drawRoundedRect(ctx, 368, 282, 165, 210, 18);
      ctx.clip();
      ctx.fillStyle = '#EDE9FE';
      ctx.fillRect(368, 282, 165, 210);
      if (avatarImg) {
        ctx.drawImage(avatarImg, 368, 282, 165, 210);
      } else {
        ctx.fillStyle = '#6D28D9';
        ctx.font = '800 48px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(user.displayName.slice(0, 2).toUpperCase(), 450, 402);
      }
      ctx.restore();
      ctx.strokeStyle = '#6D28D9';
      ctx.lineWidth = 3;
      drawRoundedRect(ctx, 368, 282, 165, 210, 18);
      ctx.stroke();

      // Fields
      const fields = [
        { label: 'Nome:', value: user.displayName },
        { label: 'Membro:', value: memberCategory },
        { label: 'Nº de Identificação:', value: card.cardNumber },
        { label: 'Nº de Celular:', value: formattedPhone },
      ];
      ctx.textAlign = 'left';
      fields.forEach((f, idx) => {
        const fy = 282 + idx * 58;
        drawRoundedRect(ctx, 550, fy, 365, 50, 12);
        ctx.fillStyle = 'rgba(233, 224, 252, 0.9)';
        ctx.fill();
        ctx.fillStyle = '#4C1D95';
        ctx.font = '700 13px system-ui, sans-serif';
        ctx.fillText(f.label, 564, fy + 18);
        ctx.fillStyle = '#1C1917';
        ctx.font = '800 18px system-ui, sans-serif';
        ctx.fillText(f.value.slice(0, 30), 564, fy + 40);
      });

      // Validity & status
      ctx.fillStyle = '#3B0764';
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.fillText(`Validade: ${formattedValidity}   ·   Estado: ${cardStatus.label}`, 368, 526);

      // QR Code box
      drawRoundedRect(ctx, 945, 276, 175, 175, 18);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = '#4C1D95';
      ctx.lineWidth = 4;
      ctx.stroke();
      if (qrImg) {
        ctx.drawImage(qrImg, 959, 290, 147, 147);
      }

      drawRoundedRect(ctx, 938, 464, 190, 62, 16);
      ctx.fillStyle = '#3B0764';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.fillText('Digitalize o QR para', 1033, 490);
      ctx.fillText('confirmar o seu membro', 1033, 511);

      // Bottom motto
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'italic 700 28px Georgia, serif';
      ctx.fillText('Raparigas Unidas, Mulheres Fortes', width / 2, singleHeight - 48);

      ctx.restore();
      ctx.strokeStyle = '#DDD6FE';
      ctx.lineWidth = 2;
      drawRoundedRect(ctx, 20, 20, width - 40, singleHeight - 40, 36);
      ctx.stroke();

      // ================== BACK CARD ==================
      const backY = singleHeight + gap;
      ctx.save();
      drawRoundedRect(ctx, 20, backY + 20, width - 40, singleHeight - 40, 36);
      ctx.clip();

      const backGrad = ctx.createLinearGradient(20, backY + 20, width - 20, backY + singleHeight - 20);
      backGrad.addColorStop(0, '#FFFFFF');
      backGrad.addColorStop(1, '#F3E8FF');
      ctx.fillStyle = backGrad;
      ctx.fillRect(20, backY + 20, width - 40, singleHeight - 40);

      if (emblemImg) {
        ctx.drawImage(emblemImg, 64, backY + 125, 210, 210);
      }

      // Header pill INSTRUÇÕES DE USO
      drawRoundedRect(ctx, 320, backY + 72, 500, 64, 32);
      ctx.fillStyle = '#4C1D95';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.font = '800 26px system-ui, sans-serif';
      ctx.fillText('ⓘ  INSTRUÇÕES DE USO', 570, backY + 114);

      const instructions = [
        'Este cartão é pessoal e intransmissível.',
        'Apresente-o sempre que participar nas actividades, formações e eventos da ORERA.',
        'O QR Code permite confirmar a sua identidade e aceder a serviços exclusivos da associação.',
        'Em caso de perda, comunique-se através do nosso contacto oficial.',
      ];

      ctx.textAlign = 'left';
      instructions.forEach((line, idx) => {
        const iy = backY + 182 + idx * 78;
        ctx.beginPath();
        ctx.arc(335, iy + 8, 18, 0, Math.PI * 2);
        ctx.fillStyle = '#4C1D95';
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.font = '800 17px system-ui, sans-serif';
        ctx.fillText(String(idx + 1), 335, iy + 14);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#1C1917';
        ctx.font = '500 18px system-ui, sans-serif';
        const words = line.split(' ');
        let curr = '';
        let lineOffset = 0;
        for (const w of words) {
          const test = curr ? `${curr} ${w}` : w;
          if (ctx.measureText(test).width > 475) {
            ctx.fillText(curr, 368, iy + 6 + lineOffset);
            curr = w;
            lineOffset += 24;
          } else {
            curr = test;
          }
        }
        if (curr) ctx.fillText(curr, 368, iy + 6 + lineOffset);
      });

      // Right divider & motto
      ctx.strokeStyle = 'rgba(91, 33, 182, 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(875, backY + 95);
      ctx.lineTo(875, backY + singleHeight - 140);
      ctx.stroke();

      ctx.fillStyle = '#4C1D95';
      ctx.textAlign = 'center';
      ctx.font = 'italic 700 28px Georgia, serif';
      ctx.fillText('Juntas por', 1020, backY + 250);
      ctx.fillText('uma sociedade', 1020, backY + 286);
      ctx.fillText('mais justa e', 1020, backY + 322);
      ctx.fillText('igualitária.', 1020, backY + 358);

      // Bottom contact bar
      ctx.fillStyle = '#4C1D95';
      ctx.fillRect(20, backY + singleHeight - 108, width - 40, 88);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 20px system-ui, sans-serif';
      ctx.fillText(
        `✉ ${officialEmail}    |    ☎ ${officialPhone}    |    ORERA (Facebook / YouTube)`,
        width / 2,
        backY + singleHeight - 56,
      );

      ctx.restore();
      ctx.strokeStyle = '#DDD6FE';
      ctx.lineWidth = 2;
      drawRoundedRect(ctx, 20, backY + 20, width - 40, singleHeight - 40, 36);
      ctx.stroke();

      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `cartao-orera-${card.cardNumber}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Status & Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-bold text-stone-950">Cartão Digital de Membro</h2>
            {isApproved ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-0.5 text-xs font-bold text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Candidato Aceite
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-0.5 text-xs font-bold text-amber-800">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Candidato Pendente
              </span>
            )}

            {isApproved && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  cardStatus.isActive
                    ? 'bg-[#4C1D95] text-white'
                    : 'bg-stone-200 text-stone-700'
                }`}
              >
                Estado: {cardStatus.label}
              </span>
            )}
          </div>
          <p className="text-xs text-stone-500">
            {isApproved
              ? 'Cartão oficial ORERA (formato ISO ID-1 · 85,60 × 53,98 mm) com número único, validade e verificação pública via QR Code.'
              : 'Pré-visualização oficial do cartão ORERA (85,60 × 53,98 mm). Os dados pessoais serão preenchidos automaticamente após a aprovação da candidatura.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isApproved && !membership && onRequestMembership && (
            <button
              type="button"
              onClick={onRequestMembership}
              className="rounded-lg bg-[#4C1D95] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#3B0764]"
            >
              Candidatar-me a Membro
            </button>
          )}

          {isApproved && card && onVerifyCardToken && (
            <button
              type="button"
              onClick={() => onVerifyCardToken(card.verificationToken)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-50"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[#4C1D95]" aria-hidden="true" />
              Verificar QR
            </button>
          )}

          <button
            type="button"
            disabled={!canDownload || downloading}
            onClick={handleDownloadPng}
            title={
              canDownload
                ? 'Descarregar frente e verso em PNG'
                : 'Disponível após aprovação e activação do cartão'
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#4C1D95] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#3B0764] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {downloading ? 'A gerar PNG...' : 'Descarregar Cartão'}
          </button>

          <button
            type="button"
            disabled={!canDownload}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-purple-200 bg-purple-50 px-3 py-2 text-xs font-semibold text-[#4C1D95] hover:bg-purple-100 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Imprimir
          </button>
        </div>
      </div>

      {/* Pending notice */}
      {!isApproved && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs sm:text-sm text-amber-950 flex items-start gap-2.5 no-print">
          <Clock className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" aria-hidden="true" />
          <div>
            <strong>Candidato Pendente:</strong> Abaixo está o modelo oficial de como será o seu
            cartão ORERA (frente e verso). Assim que a administração aprovar o pedido, o seu nome,
            fotografia, número de identificação único e QR Code ficarão preenchidos e disponíveis para
            emissão e download.
          </div>
        </div>
      )}

      {/* Inactive notice */}
      {isApproved && !cardStatus.isActive && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm text-red-900 no-print">
          <strong>Cartão {cardStatus.label}:</strong> Este cartão encontra-se temporariamente
          inactivo ou expirado. Contacte a administração para reactivação.
        </div>
      )}

      {/* CARD STACK: FRENTE + VERSO (ISO CR80/ID-1 · 85,60 × 53,98 mm) */}
      <div className="mx-auto max-w-[680px] space-y-6">
        {/* ==================== FRENTE DO CARTÃO ==================== */}
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1 no-print">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#4C1D95]">
              Frente do Cartão (85,60 × 53,98 mm)
            </span>
            <span
              className={`text-[11px] font-bold ${
                isApproved ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {isApproved ? `Candidato Aceite · Estado: ${cardStatus.label}` : 'Candidato Pendente'}
            </span>
          </div>

          <div
            aria-label="Frente do Cartão Digital de Membro ORERA"
            className="orera-id-card relative overflow-hidden rounded-[22px] border border-purple-200/90 bg-gradient-to-br from-white via-[#FAF6FF] to-[#EFE5FF] shadow-xl select-none sm:aspect-[85.6/53.98] flex flex-col justify-between"
          >
            {/* Right decorative purple curved ribbons */}
            <svg
              viewBox="0 0 220 420"
              aria-hidden="true"
              className="pointer-events-none absolute right-0 top-0 h-full w-24 sm:w-32"
              preserveAspectRatio="none"
            >
              <path
                d="M115,0 C190,110 185,290 120,420 L220,420 L220,0 Z"
                fill="url(#frontSideGrad)"
              />
              <path
                d="M140,0 C205,120 198,295 142,420"
                fill="none"
                stroke="#A78BFA"
                strokeWidth="3"
                opacity="0.55"
              />
              <defs>
                <linearGradient id="frontSideGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#6D28D9" />
                  <stop offset="55%" stopColor="#4C1D95" />
                  <stop offset="100%" stopColor="#3B0764" />
                </linearGradient>
              </defs>
            </svg>

            <div className="relative z-10 flex-1 px-4 pt-3.5 pb-11 sm:px-5 sm:pt-4 sm:pb-12 flex flex-col justify-center">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-stretch">
                {/* Left Column: Emblem + Motto */}
                <div className="sm:col-span-4 flex flex-col items-center justify-between sm:border-r border-[#5B21B6]/35 sm:pr-4 py-1">
                  <img
                    src={emblemUrl}
                    alt="Emblema Oficial ORERA"
                    referrerPolicy="no-referrer"
                    className="h-24 w-24 sm:h-32 sm:w-32 object-contain"
                  />

                  <div className="mt-3 text-center">
                    <p className="font-serif italic text-xs sm:text-[13px] font-semibold leading-snug text-[#4C1D95]">
                      Juntas por uma sociedade mais justa e igualitária
                    </p>
                    <svg
                      viewBox="0 0 140 12"
                      aria-hidden="true"
                      className="mx-auto mt-1 h-2 w-24 text-[#5B21B6]"
                    >
                      <path
                        d="M5,8 Q70,2 135,7"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </div>

                  {/* Status Stamp inside card */}
                  <div className="mt-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                        isApproved
                          ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                          : 'bg-amber-100 text-amber-900 border border-amber-300'
                      }`}
                    >
                      {isApproved ? 'Candidato Aceite' : 'Candidato Pendente'}
                    </span>
                  </div>
                </div>

                {/* Right/Center Area */}
                <div className="sm:col-span-8 flex flex-col justify-between gap-3 sm:pr-8">
                  {/* Institutional Header */}
                  <div className="text-center">
                    <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.22em] text-[#1E103C]">
                      Associação Rede de
                    </p>
                    <p className="text-xl sm:text-2xl font-black uppercase tracking-tight leading-none text-[#3B0764]">
                      Raparigas
                    </p>
                    <p className="mt-0.5 text-[10px] sm:text-xs font-semibold uppercase tracking-[0.38em] text-[#1E103C]">
                      Em Acção
                    </p>

                    <div className="mt-1.5 flex items-center justify-center gap-2.5">
                      <span className="h-[1px] flex-1 max-w-[70px] bg-[#5B21B6]/50" />
                      <span className="rounded-full bg-[#4C1D95] px-3.5 py-0.5 text-[11px] font-extrabold tracking-widest text-white">
                        ORERA
                      </span>
                      <span className="h-[1px] flex-1 max-w-[70px] bg-[#5B21B6]/50" />
                    </div>

                    <div className="mt-2 inline-flex items-center gap-2 rounded-full bg-[#4C1D95] px-4 py-1 text-white shadow-sm">
                      <Users className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="text-[11px] sm:text-xs font-extrabold uppercase tracking-wide">
                        Cartão de Membro
                      </span>
                    </div>
                  </div>

                  {/* Body: Photo + Member Fields + QR */}
                  <div className="grid grid-cols-12 gap-2.5 sm:gap-3 items-start">
                    {/* Portrait Photo */}
                    <div className="col-span-4 sm:col-span-3">
                      <div className="aspect-[3/4] w-full overflow-hidden rounded-xl border-2 border-[#6D28D9]/55 bg-[#EDE9FE] flex flex-col items-center justify-center shadow-inner">
                        {isApproved && user.avatarUrl ? (
                          <img
                            src={user.avatarUrl}
                            alt={user.displayName}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center p-2 text-center text-[#5B21B6]/60">
                            <User className="h-8 w-8 sm:h-10 sm:w-10" aria-hidden="true" />
                            <span className="mt-1 text-[9px] font-semibold uppercase">
                              {isApproved ? 'Sem Foto' : 'Pendente'}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="mt-1.5 text-center">
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${
                            !isApproved
                              ? 'bg-amber-100 text-amber-800'
                              : cardStatus.isActive
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-red-100 text-red-800'
                          }`}
                        >
                          {cardStatus.label}
                        </span>
                      </div>
                    </div>

                    {/* Member Details Pills */}
                    <div className="col-span-8 sm:col-span-6 space-y-1.5">
                      <div className="rounded-lg bg-[#EAE2F8]/90 px-2.5 py-1">
                        <p className="text-[9px] font-bold text-[#4C1D95]">Nome:</p>
                        <p className="text-xs font-extrabold text-stone-950 truncate">
                          {isApproved ? user.displayName : '________________________'}
                        </p>
                      </div>
                      <div className="rounded-lg bg-[#EAE2F8]/90 px-2.5 py-1">
                        <p className="text-[9px] font-bold text-[#4C1D95]">Membro:</p>
                        <p className="text-xs font-bold text-stone-900 truncate">
                          {isApproved ? memberCategory : '________________'}
                        </p>
                      </div>
                      <div className="rounded-lg bg-[#EAE2F8]/90 px-2.5 py-1">
                        <p className="text-[9px] font-bold text-[#4C1D95]">Nº de Identificação:</p>
                        <p className="font-mono text-xs font-extrabold text-stone-950 tabular-nums truncate">
                          {isApproved && card ? card.cardNumber : 'ORERA-________'}
                        </p>
                      </div>
                      <div className="rounded-lg bg-[#EAE2F8]/90 px-2.5 py-1">
                        <p className="text-[9px] font-bold text-[#4C1D95]">Nº de Celular:</p>
                        <p className="font-mono text-xs font-bold text-stone-900 tabular-nums truncate">
                          {isApproved ? formattedPhone : '+258 __ ___ ____'}
                        </p>
                      </div>
                      <div className="flex items-center justify-between px-1 pt-0.5 text-[10px] font-semibold text-[#3B0764] tabular-nums">
                        <span>Validade: {isApproved ? formattedValidity : '--/--/----'}</span>
                        <span>Estado: {cardStatus.label}</span>
                      </div>
                    </div>

                    {/* QR Code Column */}
                    <div className="col-span-12 sm:col-span-3 flex sm:flex-col items-center justify-center gap-2 pt-1 sm:pt-0">
                      <div
                        ref={qrWrapperRef}
                        className="relative rounded-xl border-2 border-[#4C1D95] bg-white p-1.5 shadow-sm"
                      >
                        <div className={!isApproved ? 'opacity-25 blur-[1px]' : ''}>
                          <QRCodeSVG
                            value={isApproved && verifyUrl ? verifyUrl : 'https://orera.org/candidato-pendente'}
                            size={82}
                            level="M"
                            fgColor="#1E103C"
                          />
                        </div>
                        {!isApproved && (
                          <div className="absolute inset-0 flex flex-col items-center justify-center text-[#4C1D95]">
                            <Lock className="h-5 w-5" aria-hidden="true" />
                            <span className="text-[8px] font-extrabold uppercase mt-0.5">
                              Pendente
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 rounded-xl bg-[#3B0764] px-2.5 py-1.5 text-white max-w-[140px]">
                        <Smartphone className="h-4 w-4 shrink-0 text-purple-200" aria-hidden="true" />
                        <span className="text-[9px] leading-tight font-semibold">
                          Digitalize o QR para confirmar o seu membro
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Sweeping Purple Wave */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-11 sm:h-12">
              <svg
                viewBox="0 0 800 70"
                className="h-full w-full"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path
                  d="M0,18 C220,50 520,-5 800,26 L800,70 L0,70 Z"
                  fill="url(#frontBottomWave)"
                />
                <path
                  d="M0,12 C230,44 530,-10 800,18"
                  fill="none"
                  stroke="#A78BFA"
                  strokeWidth="3"
                  opacity="0.6"
                />
                <defs>
                  <linearGradient id="frontBottomWave" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#4C1D95" />
                    <stop offset="50%" stopColor="#6D28D9" />
                    <stop offset="100%" stopColor="#3B0764" />
                  </linearGradient>
                </defs>
              </svg>
              <div className="absolute inset-0 flex items-center justify-center pt-2">
                <p className="font-serif italic text-xs sm:text-sm font-bold tracking-wide text-white drop-shadow-sm">
                  Raparigas Unidas, Mulheres Fortes
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* ==================== VERSO DO CARTÃO ==================== */}
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1 no-print">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#4C1D95]">
              Verso do Cartão (85,60 × 53,98 mm)
            </span>
            <span className="text-[11px] text-stone-500">Instruções de Uso &amp; Contactos Oficiais</span>
          </div>

          <div
            aria-label="Verso do Cartão Digital de Membro ORERA"
            className="orera-id-card relative overflow-hidden rounded-[22px] border border-purple-200/90 bg-gradient-to-br from-white via-[#FAF6FF] to-[#EFE5FF] shadow-xl select-none sm:aspect-[85.6/53.98] flex flex-col justify-between"
          >
            {/* Subtle corner wave accents */}
            <svg
              viewBox="0 0 180 180"
              aria-hidden="true"
              className="pointer-events-none absolute left-0 bottom-9 h-32 w-32 opacity-90"
              preserveAspectRatio="none"
            >
              <path d="M0,30 C40,120 100,155 180,180 L0,180 Z" fill="#6D28D9" opacity="0.25" />
              <path d="M0,75 C35,135 80,165 140,180 L0,180 Z" fill="#4C1D95" opacity="0.85" />
            </svg>

            <svg
              viewBox="0 0 160 220"
              aria-hidden="true"
              className="pointer-events-none absolute right-0 top-0 h-44 w-24 opacity-85"
              preserveAspectRatio="none"
            >
              <path d="M70,0 C140,65 145,150 105,220 L160,220 L160,0 Z" fill="#5B21B6" opacity="0.7" />
            </svg>

            <div className="relative z-10 px-4 pt-5 pb-4 sm:px-6 sm:pt-6">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                {/* Left Emblem */}
                <div className="sm:col-span-3 flex justify-center">
                  <img
                    src={emblemUrl}
                    alt="Emblema ORERA"
                    referrerPolicy="no-referrer"
                    className="h-24 w-24 sm:h-28 sm:w-28 object-contain"
                  />
                </div>

                {/* Center Instructions */}
                <div className="sm:col-span-6 space-y-3">
                  <div className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#4C1D95] px-4 py-1.5 text-white shadow-sm">
                    <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wider">
                      Instruções de Uso
                    </span>
                  </div>

                  <ol className="space-y-2 text-[11px] sm:text-xs text-stone-800">
                    <li className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#4C1D95] text-[10px] font-bold text-white">
                        1
                      </span>
                      <span>Este cartão é pessoal e intransmissível.</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#4C1D95] text-[10px] font-bold text-white">
                        2
                      </span>
                      <span>
                        Apresente-o sempre que participar nas actividades, formações e eventos da
                        ORERA.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#4C1D95] text-[10px] font-bold text-white">
                        3
                      </span>
                      <span>
                        O QR Code permite confirmar a sua identidade e aceder a serviços exclusivos
                        da associação.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#4C1D95] text-[10px] font-bold text-white">
                        4
                      </span>
                      <span>
                        Em caso de perda, comunique-se através do nosso contacto oficial.
                      </span>
                    </li>
                  </ol>
                </div>

                {/* Right Motto */}
                <div className="sm:col-span-3 flex flex-col items-center justify-center sm:border-l border-[#5B21B6]/45 sm:pl-4 py-2 text-center">
                  <p className="font-serif italic text-sm sm:text-base font-bold leading-snug text-[#4C1D95]">
                    Juntas por uma sociedade mais justa e igualitária.
                  </p>
                  <svg
                    viewBox="0 0 120 12"
                    aria-hidden="true"
                    className="mt-2 h-2 w-24 text-[#5B21B6]"
                  >
                    <path
                      d="M5,8 Q60,2 115,8"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>
              </div>
            </div>

            {/* Bottom Official Contact Bar */}
            <div className="relative z-10 bg-[#4C1D95] px-4 py-2.5 text-white">
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] sm:text-xs font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-purple-200" aria-hidden="true" />
                  <span>{officialEmail}</span>
                </span>
                <span className="hidden sm:inline text-purple-300/70">|</span>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Phone className="h-3.5 w-3.5 text-purple-200" aria-hidden="true" />
                  <span>{officialPhone}</span>
                </span>
                <span className="hidden sm:inline text-purple-300/70">|</span>
                <span className="inline-flex items-center gap-1.5">
                  {/* Facebook badge */}
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden="true">
                    <path d="M12 2.04c-5.5 0-10 4.49-10 10.02 0 5 3.66 9.15 8.44 9.9v-7H7.9v-2.9h2.54V9.85c0-2.51 1.49-3.89 3.78-3.89 1.09 0 2.23.19 2.23.19v2.47h-1.26c-1.24 0-1.63.77-1.63 1.56v1.88h2.78l-.45 2.9h-2.33v7a10 10 0 0 0 8.44-9.9c0-5.53-4.5-10.02-10-10.02Z" />
                  </svg>
                  {/* YouTube badge */}
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                    <path d="M21.58 7.19a2.75 2.75 0 0 0-1.94-1.95C17.93 4.78 12 4.78 12 4.78s-5.93 0-7.64.46A2.75 2.75 0 0 0 2.42 7.19 28.6 28.6 0 0 0 1.96 12a28.6 28.6 0 0 0 .46 4.81 2.75 2.75 0 0 0 1.94 1.95c1.71.46 7.64.46 7.64.46s5.93 0 7.64-.46a2.75 2.75 0 0 0 1.94-1.95A28.6 28.6 0 0 0 22.04 12a28.6 28.6 0 0 0-.46-4.81ZM9.95 15.02V8.98L15.22 12l-5.27 3.02Z" />
                  </svg>
                  <span className="font-bold tracking-wide">ORERA</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
