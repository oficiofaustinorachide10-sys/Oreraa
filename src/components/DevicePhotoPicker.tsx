import React, { useRef, useState } from 'react';
import { ImagePlus, RefreshCw, Trash2, UploadCloud } from 'lucide-react';

export interface SelectedPhotoPayload {
  file: File;
  blob: Blob;
  previewUrl: string;
  mimeType: string;
  name: string;
}

interface DevicePhotoPickerProps {
  value: string;
  onChange: (dataUrl: string) => void;
  onFileSelect?: (payload: SelectedPhotoPayload | null) => void;
  label?: string;
  helperText?: string;
  disabled?: boolean;
}

async function dataUrlToBlob(dataUrl: string, fallbackMime: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  if (blob.type) return blob;
  return new Blob([blob], { type: fallbackMime || 'image/jpeg' });
}

async function processDevicePhotoFile(file: File): Promise<SelectedPhotoPayload> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Seleccione um ficheiro de imagem válido da galeria do dispositivo.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('A fotografia seleccionada é demasiado grande (máximo 15 MB).');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Não foi possível ler a fotografia seleccionada.'));
      }
    };
    reader.onerror = () => reject(new Error('Erro ao ler a fotografia do dispositivo.'));
    reader.readAsDataURL(file);
  });

  // Optimize oversized smartphone photos cleanly on canvas while preserving visual quality
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Formato de imagem não suportado pelo navegador.'));
      el.src = rawDataUrl;
    });

    const maxDim = 1600;
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;

    if (width <= maxDim && height <= maxDim && file.size < 1_800_000) {
      return {
        file,
        blob: file,
        previewUrl: rawDataUrl,
        mimeType: file.type || 'image/jpeg',
        name: file.name,
      };
    }

    if (width > height && width > maxDim) {
      height = Math.round((height * maxDim) / width);
      width = maxDim;
    } else if (height > maxDim) {
      width = Math.round((width * maxDim) / height);
      height = maxDim;
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        file,
        blob: file,
        previewUrl: rawDataUrl,
        mimeType: file.type || 'image/jpeg',
        name: file.name,
      };
    }
    ctx.drawImage(img, 0, 0, width, height);

    const outputType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const compressed = canvas.toDataURL(outputType, 0.84);
    if (compressed.length < rawDataUrl.length) {
      const blob = await dataUrlToBlob(compressed, outputType);
      return {
        file,
        blob,
        previewUrl: compressed,
        mimeType: outputType,
        name: file.name,
      };
    }
    return {
      file,
      blob: file,
      previewUrl: rawDataUrl,
      mimeType: file.type || 'image/jpeg',
      name: file.name,
    };
  } catch {
    return {
      file,
      blob: file,
      previewUrl: rawDataUrl,
      mimeType: file.type || 'image/jpeg',
      name: file.name,
    };
  }
}

export const DevicePhotoPicker: React.FC<DevicePhotoPickerProps> = ({
  value,
  onChange,
  onFileSelect,
  label = 'Fotografia da Galeria do Dispositivo',
  helperText = 'Seleccione, pré-visualize ou substitua uma imagem directamente da galeria.',
  disabled = false,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [processing, setProcessing] = useState(false);
  const [fileName, setFileName] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const openGallery = () => {
    if (disabled || processing) return;
    setError(null);
    inputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setProcessing(true);
    setError(null);
    try {
      const payload = await processDevicePhotoFile(file);
      setFileName(payload.name);
      onChange(payload.previewUrl);
      onFileSelect?.(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível carregar a fotografia.');
    } finally {
      setProcessing(false);
    }
  };

  const handleCancelSelection = () => {
    setFileName('');
    setError(null);
    onChange('');
    onFileSelect?.(null);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#2E1065]">{label}</span>
        {fileName && value && (
          <span className="truncate max-w-[200px] text-[11px] font-medium text-stone-500">
            {fileName}
          </span>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
        aria-label={label}
      />

      {!value ? (
        <button
          type="button"
          onClick={openGallery}
          disabled={disabled || processing}
          className="flex min-h-[112px] w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-purple-300 bg-[#FAF7FF] px-4 py-5 text-center transition-colors hover:border-[#5B21B6] hover:bg-purple-50/70 disabled:opacity-60 cursor-pointer"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-purple-100 text-[#5B21B6]">
            {processing ? (
              <RefreshCw className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : (
              <ImagePlus className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <span className="text-sm font-bold text-[#2E1065]">
            {processing ? 'A preparar fotografia...' : 'Adicionar Fotografia da Galeria'}
          </span>
          <span className="max-w-sm text-xs text-stone-500">{helperText}</span>
        </button>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-purple-200 bg-white shadow-xs">
          <div className="relative aspect-[16/9] max-h-64 w-full bg-purple-50">
            <img
              src={value}
              alt="Pré-visualização da fotografia seleccionada"
              className="h-full w-full object-contain"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-purple-100 bg-[#FAF7FF] p-3">
            <button
              type="button"
              onClick={openGallery}
              disabled={disabled || processing}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-purple-200 bg-white px-4 py-2 text-xs font-bold text-[#4C1D95] hover:bg-purple-50 transition-colors cursor-pointer"
            >
              <UploadCloud className="h-4 w-4" aria-hidden="true" />
              Substituir Fotografia
            </button>
            <button
              type="button"
              onClick={handleCancelSelection}
              disabled={disabled || processing}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-rose-200 bg-white px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Remover
            </button>
          </div>
        </div>
      )}

      {error && <p className="text-xs font-semibold text-rose-700">{error}</p>}
    </div>
  );
};
