import React, { useState } from 'react';
import { Check, Copy, Facebook, MessageCircle, Share2 } from 'lucide-react';
import type { PublicationEntityType } from '../types/orera';

interface ShareMenuProps {
  entityType: PublicationEntityType;
  entityId: number;
  title: string;
  summary?: string;
  compact?: boolean;
}

export function buildPublicationShareUrl(
  entityType: PublicationEntityType,
  entityId: number,
): string {
  if (typeof window === 'undefined') {
    return `?pub=${entityType}-${entityId}`;
  }
  const url = new URL(window.location.href);
  url.search = `?pub=${entityType}-${entityId}`;
  url.hash = `#conteudo/${entityType}/${entityId}`;
  return url.toString();
}

export const ShareMenu: React.FC<ShareMenuProps> = ({
  entityType,
  entityId,
  title,
  summary,
  compact = false,
}) => {
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false);

  const shareUrl = buildPublicationShareUrl(entityType, entityId);
  const shareText = summary ? `${title} — ${summary.slice(0, 120)}` : title;

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(`${shareText}\n${shareUrl}`)}`;
  const facebookHref = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`;

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard fallback unavailable
    }
  };

  const handleNativeShare = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled or native share unsupported; toggle fallback menu
      }
    }
    setOpen((prev) => !prev);
  };

  if (compact) {
    return (
      <div className="relative inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={handleNativeShare}
          className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#4C1D95] hover:bg-purple-50 transition-colors"
          title="Partilhar publicação"
        >
          <Share2 className="h-3 w-3" aria-hidden="true" />
          <span>Partilhar</span>
        </button>

        {open && (
          <div className="absolute right-0 bottom-full mb-1.5 z-30 flex items-center gap-1 rounded-xl border border-purple-200 bg-white p-1.5 shadow-xl">
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 whitespace-nowrap"
              title="Partilhar no WhatsApp"
            >
              WhatsApp
            </a>
            <a
              href={facebookHref}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 whitespace-nowrap"
              title="Partilhar no Facebook"
            >
              Facebook
            </a>
            <button
              type="button"
              onClick={handleCopy}
              className="rounded-lg px-2 py-1 text-[11px] font-semibold text-[#4C1D95] hover:bg-purple-50 whitespace-nowrap"
            >
              {copied ? 'Copiado!' : 'Copiar link'}
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className="flex flex-wrap items-center gap-2 rounded-xl border border-purple-100 bg-[#FAF7FF] px-3.5 py-2.5"
      onClick={(e) => e.stopPropagation()}
    >
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#3B0764] mr-1">
        <Share2 className="h-3.5 w-3.5 text-[#5B21B6]" aria-hidden="true" />
        Partilhar:
      </span>

      <a
        href={whatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white px-3 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 transition-colors"
      >
        <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
        WhatsApp
      </a>

      <a
        href={facebookHref}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-white px-3 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-50 transition-colors"
      >
        <Facebook className="h-3.5 w-3.5" aria-hidden="true" />
        Facebook
      </a>

      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-white px-3 py-1 text-xs font-semibold text-[#4C1D95] hover:bg-purple-50 transition-colors"
      >
        {copied ? (
          <>
            <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            <span className="text-emerald-700">Link copiado!</span>
          </>
        ) : (
          <>
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Copiar link</span>
          </>
        )}
      </button>

      {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
        <button
          type="button"
          onClick={handleNativeShare}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#4C1D95] px-3 py-1 text-xs font-semibold text-white hover:bg-[#3B0764] transition-colors"
        >
          <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
          Mais opções
        </button>
      )}
    </div>
  );
};
