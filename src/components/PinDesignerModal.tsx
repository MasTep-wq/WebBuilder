import React, { useEffect, useRef, useState } from 'react';
import { Download, Upload, X, Check, Sparkles, Loader2 } from 'lucide-react';
import type { ContentPhotoItem } from '../types/studio';

export const PRESET_ASSETS = [
  {
    id: 'cover-editorial',
    label: 'Editorial Desk (16:9)',
    url: '/src/assets/images/editorial_blog_cover_1797798174631.jpg',
  },
  {
    id: 'pin-lifestyle',
    label: 'Studio Lifestyle (3:4)',
    url: '/src/assets/images/pinterest_vertical_lifestyle_1797798176121.jpg',
  },
  {
    id: 'seo-flatlay',
    label: 'Design Swatch (4:3)',
    url: '/src/assets/images/seo_strategy_flatlay_1797798175990.jpg',
  },
];

interface PinDesignerModalProps {
  isOpen: boolean;
  mode: 'pinterest' | 'cover';
  articleTopic: string;
  focusKeyword: string;
  language: 'id' | 'en';
  initialHeadline: string;
  initialKicker: string;
  initialImageUrl: string;
  matchedPhotos: ContentPhotoItem[];
  onPhotosFound: (photos: ContentPhotoItem[]) => void;
  onClose: () => void;
  onApplyImage: (dataUrl: string) => void;
}

const PALETTES = [
  { id: 'slate', label: 'Slate Tegas', bg: '#0F172A', text: '#FFFFFF', accent: '#5EEAD4' },
  { id: 'teal', label: 'Teal Editorial', bg: '#0F766E', text: '#FFFFFF', accent: '#CCFBF1' },
  { id: 'linen', label: 'Kertas Hangat', bg: '#FAF7F0', text: '#1C1917', accent: '#0F766E' },
  { id: 'terracotta', label: 'Terracotta', bg: '#9A3412', text: '#FFF7ED', accent: '#FED7AA' },
  { id: 'forest', label: 'Hutan Gelap', bg: '#14532D', text: '#FFFFFF', accent: '#BBF7D0' },
] as const;

const CANVAS_FONTS = [
  { id: 'plus-jakarta', label: 'Modern Sans', family: '"Plus Jakarta Sans", sans-serif' },
  { id: 'fraunces', label: 'Editorial Serif', family: '"Fraunces", serif' },
  { id: 'playfair', label: 'Klasik Majalah', family: '"Playfair Display", serif' },
  { id: 'outfit', label: 'Geometris', family: '"Outfit", sans-serif' },
] as const;

const VISUAL_LAYOUTS = [
  { id: 'card', label: 'Kartu Bawah' },
  { id: 'magazine', label: 'Majalah Penuh' },
  { id: 'split', label: 'Split Terang' },
] as const;

export const PinDesignerModal: React.FC<PinDesignerModalProps> = ({
  isOpen,
  mode,
  articleTopic,
  focusKeyword,
  language,
  initialHeadline,
  initialKicker,
  initialImageUrl,
  matchedPhotos,
  onPhotosFound,
  onClose,
  onApplyImage,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [headline, setHeadline] = useState(initialHeadline || 'Panduan Praktis Optimasi Konten');
  const [kicker, setKicker] = useState(initialKicker || 'LokaPress Editorial');
  const [bgImageUrl, setBgImageUrl] = useState(
    initialImageUrl ||
      (mode === 'pinterest' ? PRESET_ASSETS[1].url : PRESET_ASSETS[0].url)
  );
  const [paletteId, setPaletteId] = useState<(typeof PALETTES)[number]['id']>('slate');
  const [fontId, setFontId] = useState<(typeof CANVAS_FONTS)[number]['id']>('fraunces');
  const [layoutId, setLayoutId] = useState<(typeof VISUAL_LAYOUTS)[number]['id']>('card');
  const [findingPhotos, setFindingPhotos] = useState(false);
  const [renderError, setRenderError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setHeadline(initialHeadline || 'Panduan Praktis Optimasi Konten');
    setKicker(initialKicker || 'LokaPress Editorial');
    setBgImageUrl(
      initialImageUrl ||
        (mode === 'pinterest' ? PRESET_ASSETS[1].url : PRESET_ASSETS[0].url)
    );
  }, [isOpen, initialHeadline, initialKicker, initialImageUrl, mode]);

  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = mode === 'pinterest' ? 1000 : 1200;
    const height = mode === 'pinterest' ? 1500 : 630;
    canvas.width = width;
    canvas.height = height;

    const palette = PALETTES.find((p) => p.id === paletteId) || PALETTES[0];
    const fontMeta = CANVAS_FONTS.find((f) => f.id === fontId) || CANVAS_FONTS[0];

    const wrapLines = (text: string, maxTextW: number, fontStr: string): string[] => {
      ctx.font = fontStr;
      const words = text.split(' ');
      const lines: string[] = [];
      let current = '';
      for (const word of words) {
        const test = current ? `${current} ${word}` : word;
        if (ctx.measureText(test).width > maxTextW && current) {
          lines.push(current);
          current = word;
        } else {
          current = test;
        }
      }
      if (current) lines.push(current);
      return lines;
    };

    const drawCoverImage = (
      img: HTMLImageElement | undefined,
      dx: number,
      dy: number,
      dw: number,
      dh: number
    ) => {
      if (!img) {
        ctx.fillStyle = '#CBD5E1';
        ctx.fillRect(dx, dy, dw, dh);
        return;
      }
      const imgRatio = img.width / img.height;
      const targetRatio = dw / dh;
      let sx = 0;
      let sy = 0;
      let sw = img.width;
      let sh = img.height;
      if (imgRatio > targetRatio) {
        sw = img.height * targetRatio;
        sx = (img.width - sw) / 2;
      } else {
        sh = img.width / targetRatio;
        sy = (img.height - sh) / 2;
      }
      ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
    };

    const drawLayout = (img?: HTMLImageElement) => {
      setRenderError('');
      ctx.clearRect(0, 0, width, height);

      if (layoutId === 'split') {
        const splitY = Math.round(height * (mode === 'pinterest' ? 0.62 : 0.56));
        drawCoverImage(img, 0, 0, width, splitY);

        ctx.fillStyle = palette.bg;
        ctx.fillRect(0, splitY, width, height - splitY);

        ctx.fillStyle = palette.accent;
        ctx.font = `600 ${mode === 'pinterest' ? 26 : 20}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(kicker.toUpperCase().slice(0, 40), 64, splitY + (mode === 'pinterest' ? 76 : 56));

        const fontSize = mode === 'pinterest' ? 54 : 38;
        const headFont = `700 ${fontSize}px ${fontMeta.family}`;
        const lines = wrapLines(headline, width - 128, headFont);
        ctx.fillStyle = palette.text;
        ctx.font = headFont;
        const lineHeight = fontSize * 1.24;
        const startY = splitY + (mode === 'pinterest' ? 148 : 110);
        lines.slice(0, 4).forEach((line, idx) => {
          ctx.fillText(line, 64, startY + idx * lineHeight);
        });
        return;
      }

      if (layoutId === 'magazine') {
        drawCoverImage(img, 0, 0, width, height);
        const grad = ctx.createLinearGradient(0, height * 0.15, 0, height);
        grad.addColorStop(0, 'rgba(15, 23, 42, 0.25)');
        grad.addColorStop(1, 'rgba(15, 23, 42, 0.86)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);

        const inset = mode === 'pinterest' ? 44 : 32;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 2;
        ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);

        const centerX = width / 2;
        ctx.textAlign = 'center';
        ctx.fillStyle = palette.accent;
        ctx.font = `600 ${mode === 'pinterest' ? 28 : 22}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(
          kicker.toUpperCase().slice(0, 36),
          centerX,
          height - (mode === 'pinterest' ? 410 : 210)
        );

        const fontSize = mode === 'pinterest' ? 60 : 44;
        const headFont = `700 ${fontSize}px ${fontMeta.family}`;
        const lines = wrapLines(headline, width - inset * 4, headFont);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = headFont;
        const lineHeight = fontSize * 1.22;
        const startY = height - (mode === 'pinterest' ? 330 : 145);
        lines.slice(0, 4).forEach((line, idx) => {
          ctx.fillText(line, centerX, startY + idx * lineHeight);
        });
        ctx.textAlign = 'left';
        return;
      }

      // Default: 'card'
      drawCoverImage(img, 0, 0, width, height);
      const grad = ctx.createLinearGradient(0, height * 0.35, 0, height);
      grad.addColorStop(0, 'rgba(15, 23, 42, 0.05)');
      grad.addColorStop(1, 'rgba(15, 23, 42, 0.78)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      const pad = mode === 'pinterest' ? 64 : 48;
      const cardHeight = mode === 'pinterest' ? 430 : 245;
      const cardY = height - cardHeight - pad;
      const cardW = width - pad * 2;

      ctx.fillStyle = palette.bg;
      ctx.beginPath();
      ctx.roundRect(pad, cardY, cardW, cardHeight, 20);
      ctx.fill();

      ctx.fillStyle = palette.accent;
      ctx.font = `600 ${mode === 'pinterest' ? 26 : 20}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(
        kicker.toUpperCase().slice(0, 36),
        pad + 44,
        cardY + (mode === 'pinterest' ? 76 : 56)
      );

      const fontSize = mode === 'pinterest' ? 52 : 38;
      const headFont = `700 ${fontSize}px ${fontMeta.family}`;
      const lines = wrapLines(headline, cardW - 88, headFont);
      ctx.fillStyle = palette.text;
      ctx.font = headFont;
      const lineHeight = fontSize * 1.24;
      const startY = cardY + (mode === 'pinterest' ? 148 : 112);
      lines.slice(0, 4).forEach((line, idx) => {
        ctx.fillText(line, pad + 44, startY + idx * lineHeight);
      });
    };

    if (!bgImageUrl) {
      drawLayout();
      return;
    }

    const matchedProxy = matchedPhotos.find((p) => p.url === bgImageUrl)?.proxyUrl;
    const initialSrc = matchedProxy || bgImageUrl;
    let triedFallback = false;

    const image = new Image();
    if (!initialSrc.startsWith('data:') && !initialSrc.startsWith('/')) {
      image.crossOrigin = 'anonymous';
    }
    image.onload = () => drawLayout(image);
    image.onerror = () => {
      if (!triedFallback && matchedProxy && image.src !== matchedProxy) {
        triedFallback = true;
        image.removeAttribute('crossorigin');
        image.src = matchedProxy;
        return;
      }
      setRenderError('Gambar eksternal memblokir akses canvas. Pilih foto lokal atau hasil pencarian AI.');
      drawLayout();
    };
    image.src = initialSrc;
  }, [isOpen, mode, headline, kicker, bgImageUrl, paletteId, fontId, layoutId, matchedPhotos]);

  if (!isOpen) return null;

  const handleFindMatchingPhotos = async () => {
    const querySubject = articleTopic.trim() || headline.trim() || focusKeyword.trim();
    if (!querySubject) return;
    setFindingPhotos(true);
    setRenderError('');
    try {
      const res = await fetch('/api/ai/content-photos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: querySubject,
          focusKeyword,
          language,
          count: 6,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mencari foto.');
      const found = (data.photos || []) as ContentPhotoItem[];
      onPhotosFound(found);
      if (found.length > 0) {
        const preferred =
          found.find((p) =>
            mode === 'pinterest' ? p.orientation === 'portrait' : p.orientation === 'landscape'
          ) || found[0];
        setBgImageUrl(preferred.proxyUrl || preferred.url);
      } else {
        setRenderError('Tidak ditemukan foto yang sesuai, coba ubah judul visual atau unggah foto.');
      }
      if (data.pinHeadline) {
        setHeadline(data.pinHeadline);
      }
      if (data.suggestedPalette && PALETTES.some((p) => p.id === data.suggestedPalette)) {
        setPaletteId(data.suggestedPalette);
      }
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'Gagal mencari foto sesuai konten.');
    } finally {
      setFindingPhotos(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setBgImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleApply = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      onApplyImage(dataUrl);
      onClose();
    } catch {
      setRenderError('Gagal mengekspor canvas karena kebijakan CORS gambar eksternal.');
    }
  };

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = mode === 'pinterest' ? 'pinterest-pin.png' : 'blog-cover.png';
      link.href = dataUrl;
      link.click();
    } catch {
      setRenderError('Gagal mengunduh gambar karena pembatasan CORS.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-5xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {mode === 'pinterest'
                ? 'Studio Desain Pin Pinterest (2:3)'
                : 'Studio Desain Sampul Artikel (1200×630)'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Ambil foto otomatis sesuai konten, atur gaya font & tema kartu, lalu terapkan ke artikel
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Tutup desainer visual"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 p-6">
          <div className="md:col-span-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Foto Sesuai Konten (Bebas Royalti)
              </span>
              <button
                type="button"
                onClick={handleFindMatchingPhotos}
                disabled={findingPhotos}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                {findingPhotos ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {findingPhotos ? 'Mencari Foto...' : 'Cari Foto Konten'}
              </button>
            </div>

            {matchedPhotos.length > 0 && (
              <div className="grid grid-cols-4 gap-2">
                {matchedPhotos.map((photo, idx) => (
                  <button
                    key={`${photo.url}-${idx}`}
                    type="button"
                    onClick={() => setBgImageUrl(photo.proxyUrl || photo.url)}
                    className={`relative rounded-lg overflow-hidden border h-16 transition-all ${
                      bgImageUrl === photo.url || bgImageUrl === photo.proxyUrl
                        ? 'border-teal-600 ring-2 ring-teal-600/30'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                    title={photo.title}
                  >
                    <img
                      src={photo.url}
                      alt={photo.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Teks Judul Visual
              </label>
              <textarea
                rows={2}
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Label Kategori / Kicker
              </label>
              <input
                type="text"
                value={kicker}
                onChange={(e) => setKicker(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Gaya Font Visual
                </label>
                <select
                  value={fontId}
                  onChange={(e) => setFontId(e.target.value as (typeof CANVAS_FONTS)[number]['id'])}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  {CANVAS_FONTS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Tata Letak Tema
                </label>
                <select
                  value={layoutId}
                  onChange={(e) => setLayoutId(e.target.value as (typeof VISUAL_LAYOUTS)[number]['id'])}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  {VISUAL_LAYOUTS.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Palet Warna Kartu
              </label>
              <div className="grid grid-cols-3 gap-2">
                {PALETTES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPaletteId(p.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border text-left transition-colors whitespace-nowrap shrink-0 ${
                      paletteId === p.id
                        ? 'border-teal-700 bg-teal-50 dark:bg-teal-950 text-teal-900 dark:text-teal-200'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Foto Editorial Bawaan / Unggah
              </label>
              <div className="grid grid-cols-3 gap-2 mb-2.5">
                {PRESET_ASSETS.map((asset) => (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => setBgImageUrl(asset.url)}
                    className={`relative rounded-lg overflow-hidden border h-14 transition-all ${
                      bgImageUrl === asset.url
                        ? 'border-teal-700 ring-2 ring-teal-600/30'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <img
                      src={asset.url}
                      alt={asset.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
              <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5" />
                Unggah Foto Sendiri
                <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
              </label>
            </div>

            {renderError && (
              <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg p-2.5">
                {renderError}
              </p>
            )}
          </div>

          <div className="md:col-span-7 flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <canvas
              ref={canvasRef}
              className={`rounded-lg border border-slate-200 dark:border-slate-700 bg-white ${
                mode === 'pinterest' ? 'max-h-[460px] w-auto' : 'w-full max-w-lg h-auto'
              }`}
            />
            <div className="flex items-center gap-3 mt-4 w-full justify-end">
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh PNG
              </button>
              <button
                type="button"
                onClick={handleApply}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                Gunakan di Artikel
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
