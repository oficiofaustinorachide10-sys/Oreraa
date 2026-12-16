import React, { useEffect } from 'react';
import { X, ZoomIn } from 'lucide-react';
import { SafeImage } from './SafeImage';
import { resolveAssetUrl } from '../lib/assets';

export interface LightboxImageItem {
  src: string;
  alt: string;
  caption?: string;
}

interface ImageLightboxProps {
  image: LightboxImageItem | null;
  onClose: () => void;
}

export const ImageLightbox: React.FC<ImageLightboxProps> = ({ image, onClose }) => {
  useEffect(() => {
    if (!image) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [image, onClose]);

  if (!image) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#120826]/90 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Visualização ampliada: ${image.alt}`}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-5xl rounded-2xl bg-[#1E103C] p-3 sm:p-4 shadow-2xl border border-white/15"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors border border-white/20"
          aria-label="Fechar ampliação da imagem"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex max-h-[78vh] items-center justify-center overflow-hidden rounded-xl bg-black/40">
          <img
            src={resolveAssetUrl(image.src)}
            alt={image.alt}
            className="max-h-[78vh] w-auto max-w-full object-contain select-none"
          />
        </div>

        {(image.alt || image.caption) && (
          <div className="mt-3 px-2 text-center">
            <p className="text-sm font-semibold text-white">{image.alt}</p>
            {image.caption && <p className="mt-1 text-xs text-purple-200">{image.caption}</p>}
          </div>
        )}
      </div>
    </div>
  );
};

interface InteractivePhotoProps {
  src: string;
  alt: string;
  caption?: string;
  fallbackTitle?: string;
  className?: string;
  containerClassName?: string;
  onOpenLightbox: (item: LightboxImageItem) => void;
}

export const InteractivePhoto: React.FC<InteractivePhotoProps> = ({
  src,
  alt,
  caption,
  fallbackTitle,
  className = 'h-full w-full object-cover',
  containerClassName = 'h-full w-full',
  onOpenLightbox,
}) => {
  return (
    <button
      type="button"
      onClick={() => onOpenLightbox({ src, alt, caption })}
      className={`group relative block overflow-hidden text-left cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B21B6] ${containerClassName}`}
      aria-label={`Ampliar fotografia: ${alt}`}
      title="Clique para ampliar a imagem"
    >
      <SafeImage
        src={src}
        alt={alt}
        fallbackTitle={fallbackTitle}
        className={`${className} transition-transform duration-300 group-hover:scale-105`}
      />
      <span
        className="pointer-events-none absolute inset-0 bg-[#1E103C]/0 group-hover:bg-[#1E103C]/20 transition-colors duration-200"
        aria-hidden="true"
      />
      <span
        className="pointer-events-none absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-[#1E103C]/75 px-2.5 py-1 text-[10px] font-semibold text-white opacity-90 sm:opacity-0 group-hover:opacity-100 transition-opacity shadow-sm backdrop-blur-xs"
        aria-hidden="true"
      >
        <ZoomIn className="h-3 w-3" />
        <span>Ampliar</span>
      </span>
    </button>
  );
};
