import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  XCircle,
  Sparkles,
  Save,
  Send,
  CalendarClock,
  Wand2,
  Eye,
  Edit3,
  Globe,
  Share2,
  Code2,
  Image as ImageIcon,
  Loader2,
  Copy,
  Check,
  Camera,
  LayoutTemplate,
  Images,
  Plus,
  Download,
  X,
} from 'lucide-react';
import type {
  ArticleDoc,
  ArticleTemplateId,
  BlogReaderLayoutId,
  ChannelDoc,
  ContentPhotoItem,
} from '../types/studio';
import {
  analyzeArticleSeo,
  computeWordCount,
  generateCompleteBlogHtml,
  markdownToHtml,
  slugify,
} from '../lib/seoAnalyzer';
import {
  buildPinterestBusinessCsv,
  downloadPinterestCsv,
  resolvePinterestMediaUrl,
} from '../lib/pinterestCsv';
import { PinDesignerModal, PRESET_ASSETS } from './PinDesignerModal';

const ARTICLE_STRUCTURE_TEMPLATES: Array<{ id: ArticleTemplateId; label: string }> = [
  { id: 'editorial', label: 'Editorial Majalah' },
  { id: 'howto', label: 'Panduan Langkah' },
  { id: 'listicle', label: 'Listicle Visual' },
  { id: 'comparison', label: 'Studi Kasus & Tabel' },
];

const BLOG_READER_LAYOUTS: Array<{ id: BlogReaderLayoutId; label: string }> = [
  { id: 'classic', label: 'Editorial Klasik' },
  { id: 'magazine', label: 'Majalah Visual' },
  { id: 'digest', label: 'Kartu & Ringkasan' },
  { id: 'minimal', label: 'Jurnal Minimalis' },
];

function extractH2Headings(markdown: string): string[] {
  const matches = markdown.match(/^##\s+(.+)$/gm) || [];
  return matches
    .map((m) => m.replace(/^##\s+/, '').trim())
    .filter((h) => !/faq|pertanyaan yang sering/i.test(h));
}

function injectPhotosIntoMarkdown(
  markdown: string,
  photos: ContentPhotoItem[],
  focusKeyword: string,
  coverUrl?: string
): { markdown: string; insertedCount: number } {
  if (!markdown.trim() || photos.length === 0) {
    return { markdown, insertedCount: 0 };
  }

  const unused = photos.filter(
    (p) => p.url !== coverUrl && !markdown.includes(p.url)
  );
  const candidates = unused.length > 0 ? unused : photos.filter((p) => !markdown.includes(p.url));
  if (candidates.length === 0) {
    return { markdown, insertedCount: 0 };
  }

  const lines = markdown.split('\n');
  const targetHeadings: Array<{ lineIdx: number; heading: string }> = [];
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('## ') && !/faq|pertanyaan yang sering/i.test(trimmed)) {
      targetHeadings.push({ lineIdx: i, heading: trimmed.slice(3).trim() });
    }
  }

  const toInsertCount = Math.min(3, candidates.length);
  if (targetHeadings.length === 0) {
    const extraBlocks = candidates
      .slice(0, toInsertCount)
      .map((p, idx) => `\n![${(p.title || focusKeyword || `Ilustrasi ${idx + 1}`).replace(/[\[\]]/g, '')}](${p.url})\n`);
    return {
      markdown: `${markdown.trim()}\n${extraBlocks.join('\n')}`,
      insertedCount: toInsertCount,
    };
  }

  const step = Math.max(1, Math.floor(targetHeadings.length / toInsertCount));
  const chosenSections: Array<{ lineIdx: number; heading: string; photo: ContentPhotoItem }> = [];
  let photoIdx = 0;
  for (let s = 0; s < targetHeadings.length && chosenSections.length < toInsertCount; s += step) {
    chosenSections.push({
      ...targetHeadings[s],
      photo: candidates[photoIdx++],
    });
  }

  // Insert from bottom to top so line indices remain valid
  const nextLines = [...lines];
  for (let k = chosenSections.length - 1; k >= 0; k--) {
    const { lineIdx, heading, photo } = chosenSections[k];
    // Find first non-empty paragraph line after heading
    let insertAt = lineIdx + 1;
    while (insertAt < nextLines.length && !nextLines[insertAt].trim()) {
      insertAt++;
    }
    if (insertAt < nextLines.length && !nextLines[insertAt].trim().startsWith('#')) {
      insertAt++;
    }
    const cleanAlt = (photo.title && photo.title.length > 6
      ? `${heading} — ${photo.title}`
      : `${heading}${focusKeyword ? ` (${focusKeyword})` : ''}`
    )
      .replace(/[\[\]]/g, '')
      .slice(0, 110);
    nextLines.splice(insertAt, 0, '', `![${cleanAlt}](${photo.url})`, '');
  }

  return {
    markdown: nextLines.join('\n'),
    insertedCount: chosenSections.length,
  };
}

interface ArticleStudioViewProps {
  article: ArticleDoc;
  channels: ChannelDoc[];
  isSaving: boolean;
  onChangeArticle: (updated: ArticleDoc) => void;
  onSaveArticle: (articleToSave?: ArticleDoc) => Promise<string | null>;
  onScheduleShortcut: (articleId: string) => void;
  onInstantWordPressPublish: (article: ArticleDoc, channel: ChannelDoc) => Promise<void>;
  onGoToResearch: () => void;
}

type StudioTab = 'editor' | 'seo-serp' | 'social-pinterest' | 'schema';

export const ArticleStudioView: React.FC<ArticleStudioViewProps> = ({
  article,
  channels,
  isSaving,
  onChangeArticle,
  onSaveArticle,
  onScheduleShortcut,
  onInstantWordPressPublish,
  onGoToResearch,
}) => {
  const [activeTab, setActiveTab] = useState<StudioTab>('editor');
  const [editorMode, setEditorMode] = useState<'write' | 'preview'>('write');
  const [serpDevice, setSerpDevice] = useState<'desktop' | 'mobile'>('desktop');

  const [topicPrompt, setTopicPrompt] = useState(article.title || '');
  const [briefNotes, setBriefNotes] = useState('');
  const [targetWordCount, setTargetWordCount] = useState<number>(1000);
  const [articleTemplate, setArticleTemplate] = useState<ArticleTemplateId>('editorial');
  const [blogReaderLayout, setBlogReaderLayout] = useState<BlogReaderLayoutId>(() => {
    const saved = localStorage.getItem('lokapress_blog_layout');
    return saved === 'classic' || saved === 'magazine' || saved === 'digest' || saved === 'minimal'
      ? saved
      : 'magazine';
  });
  const [autoFetchPhotos, setAutoFetchPhotos] = useState<boolean>(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isFindingPhotos, setIsFindingPhotos] = useState(false);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [isPublishingWp, setIsPublishingWp] = useState(false);
  const [matchedPhotos, setMatchedPhotos] = useState<ContentPhotoItem[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string>('');

  const [designerModal, setDesignerModal] = useState<{ open: boolean; mode: 'pinterest' | 'cover' }>({
    open: false,
    mode: 'cover',
  });
  const [htmlModalOpen, setHtmlModalOpen] = useState(false);
  const [htmlOpts, setHtmlOpts] = useState({
    fullDocument: true,
    includeTitle: true,
    includeFeaturedImage: true,
    includeExcerpt: true,
    includeStyleTag: true,
    includeJsonLd: true,
  });

  useEffect(() => {
    localStorage.setItem('lokapress_blog_layout', blogReaderLayout);
  }, [blogReaderLayout]);

  useEffect(() => {
    setTopicPrompt(article.title || '');
    setFeedback(null);
  }, [article.id]);

  const seoAudit = useMemo(() => analyzeArticleSeo(article), [article]);
  const h2Headings = useMemo(() => extractH2Headings(article.contentMarkdown), [article.contentMarkdown]);
  const previewBodyHtml = useMemo(
    () =>
      (article.contentMarkdown || '').trim()
        ? markdownToHtml(article.contentMarkdown)
        : article.contentHtml || '',
    [article.contentMarkdown, article.contentHtml]
  );
  const hasEphemeralMediaLinks = useMemo(
    () =>
      article.contentMarkdown.includes('/api/media/') ||
      article.featuredImageUrl.includes('/api/media/'),
    [article.contentMarkdown, article.featuredImageUrl]
  );
  const generatedFullHtml = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return generateCompleteBlogHtml(article, {
      layout: blogReaderLayout,
      ...htmlOpts,
      originUrl: origin,
    });
  }, [article, blogReaderLayout, htmlOpts]);
  const wpChannels = useMemo(
    () => channels.filter((c) => c.platform === 'wordpress'),
    [channels]
  );
  const pinterestMediaStatus = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return resolvePinterestMediaUrl(article, origin);
  }, [article]);

  const handleDownloadPinterestCsv = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const csv = buildPinterestBusinessCsv([article], { originUrl: origin });
    const fileSlug = article.slug || slugify(article.title) || 'pinterest-pin';
    downloadPinterestCsv(`pinterest-bisnis-${fileSlug}.csv`, csv);
    setFeedback({
      type: 'success',
      text:
        pinterestMediaStatus.issue === 'data_uri'
          ? 'File CSV Pinterest diunduh. Catatan: gambar Pin berformat base64 lokal belum diisi ke kolom Media URL — tempel URL gambar publik (https://...) sebelum mengunggah.'
          : 'File CSV Pinterest Bisnis berhasil diunduh dan siap diunggah melalui Pinterest Bulk Create Pins.',
    });
  };

  const updateFields = (patch: Partial<ArticleDoc>) => {
    const next: ArticleDoc = {
      ...article,
      ...patch,
    };
    if (patch.contentMarkdown !== undefined) {
      next.contentHtml = markdownToHtml(patch.contentMarkdown);
      next.wordCount = computeWordCount(patch.contentMarkdown);
    }
    const audit = analyzeArticleSeo(next);
    next.seoScore = audit.score;
    onChangeArticle(next);
  };

  const fetchContentPhotos = async (
    subject: string,
    focusKw: string,
    lang: 'id' | 'en',
    sections: string[] = []
  ) => {
    setIsFindingPhotos(true);
    try {
      const res = await fetch('/api/ai/content-photos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: subject,
          focusKeyword: focusKw,
          language: lang,
          sections,
          count: 6,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mencari foto.');
      const photos = (data.photos || []) as ContentPhotoItem[];
      setMatchedPhotos(photos);
      return {
        photos,
        imageAlt: (data.imageAlt as string) || '',
        pinHeadline: (data.pinHeadline as string) || '',
        provider: (data.provider as string) || 'wikimedia',
      };
    } finally {
      setIsFindingPhotos(false);
    }
  };

  const handleInsertSinglePhoto = (photo: ContentPhotoItem) => {
    if (article.contentMarkdown.includes(photo.url)) {
      setFeedback({ type: 'success', text: 'Foto ini sudah ada di dalam naskah artikel.' });
      return;
    }
    const res = injectPhotosIntoMarkdown(
      article.contentMarkdown,
      [photo],
      article.focusKeyword || article.title,
      ''
    );
    updateFields({ contentMarkdown: res.markdown });
    setFeedback({
      type: 'success',
      text: `Foto "${photo.title || 'ilustrasi'}" disisipkan ke dalam isi artikel.`,
    });
  };

  const handleInsertMultiPhotosIntoArticle = async () => {
    const subject = article.title.trim() || topicPrompt.trim() || article.focusKeyword.trim();
    if (!subject) {
      setFeedback({ type: 'error', text: 'Isi topik atau judul artikel terlebih dahulu agar foto sesuai konten.' });
      return;
    }
    setFeedback(null);
    try {
      const sections = extractH2Headings(article.contentMarkdown).slice(0, 4);
      const res = await fetchContentPhotos(
        subject,
        article.focusKeyword || subject,
        article.language,
        sections
      );
      if (res.photos.length === 0) {
        setFeedback({
          type: 'error',
          text: 'Foto spesifik belum ditemukan. Coba ubah kata kunci atau pilih dari Desainer Visual.',
        });
        return;
      }

      const landscape = res.photos.find((p) => p.orientation === 'landscape') || res.photos[0];
      const portrait = res.photos.find((p) => p.orientation === 'portrait') || res.photos[0];
      const coverToUse =
        article.featuredImageUrl &&
        article.featuredImageUrl !== PRESET_ASSETS[0].url &&
        !article.featuredImageUrl.includes('/api/media/photo_')
          ? article.featuredImageUrl
          : landscape.url;

      const cleanedMarkdown = article.contentMarkdown.replace(
        /\n?!\[[^\]]*\]\(\/api\/media\/photo_[^)]+\)\n?/g,
        '\n'
      );

      const injected = injectPhotosIntoMarkdown(
        cleanedMarkdown,
        res.photos,
        article.focusKeyword || subject,
        coverToUse
      );

      updateFields({
        featuredImageUrl: coverToUse,
        featuredImageAlt: res.imageAlt || article.featuredImageAlt || subject,
        contentMarkdown: injected.markdown,
        pinterestPin: {
          ...article.pinterestPin,
          imageUrl: portrait.url,
          overlayHeadline: res.pinHeadline || article.pinterestPin.overlayHeadline || subject,
        },
      });
      setFeedback({
        type: 'success',
        text: `${res.photos.length} foto bebas royalti ditemukan & ${injected.insertedCount} foto disisipkan langsung ke dalam isi artikel.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyisipkan foto ke artikel.',
      });
    }
  };

  const handleManualFindPhotos = async () => {
    const subject = article.title.trim() || topicPrompt.trim() || article.focusKeyword.trim();
    if (!subject) {
      setFeedback({ type: 'error', text: 'Isi topik atau judul artikel terlebih dahulu agar foto sesuai konten.' });
      return;
    }
    setFeedback(null);
    try {
      const sections = extractH2Headings(article.contentMarkdown).slice(0, 4);
      const res = await fetchContentPhotos(subject, article.focusKeyword || subject, article.language, sections);
      if (res.photos.length === 0) {
        setFeedback({
          type: 'error',
          text: 'Foto spesifik tidak ditemukan. Gunakan Desainer Visual atau unggah foto.',
        });
        return;
      }
      const landscape = res.photos.find((p) => p.orientation === 'landscape') || res.photos[0];
      const portrait = res.photos.find((p) => p.orientation === 'portrait') || res.photos[0];
      updateFields({
        featuredImageUrl: landscape.url,
        featuredImageAlt: res.imageAlt || article.featuredImageAlt || subject,
        pinterestPin: {
          ...article.pinterestPin,
          imageUrl: portrait.url,
          overlayHeadline: res.pinHeadline || article.pinterestPin.overlayHeadline || subject,
        },
      });
      setFeedback({
        type: 'success',
        text: `${res.photos.length} foto relevan ditemukan. Klik "+ Sisipkan" pada foto mana saja untuk dimasukkan ke dalam artikel.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mencarikan foto sesuai konten.',
      });
    }
  };

  const handleGenerateAiArticle = async () => {
    const promptTopic = topicPrompt.trim() || article.title.trim() || article.focusKeyword.trim();
    if (!promptTopic) {
      setFeedback({ type: 'error', text: 'Masukkan topik atau judul artikel terlebih dahulu.' });
      return;
    }

    const combinedTopic = briefNotes.trim()
      ? `${promptTopic} — Catatan khusus: ${briefNotes.trim()}`
      : promptTopic;

    setIsGenerating(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/ai/generate-article', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: combinedTopic,
          focusKeyword: article.focusKeyword || promptTopic,
          secondaryKeywords: article.secondaryKeywords,
          language: article.language,
          tone: article.tone,
          targetWordCount,
          articleTemplate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal membuat artikel AI.');
      }

      let coverUrl = article.featuredImageUrl || PRESET_ASSETS[0].url;
      let pinUrl = article.pinterestPin.imageUrl || PRESET_ASSETS[1].url;
      let generatedMarkdown = String(data.contentMarkdown || '');
      let foundPhotoCount = 0;
      let inlinePhotoCount = 0;

      if (autoFetchPhotos) {
        try {
          const h2Sections = extractH2Headings(generatedMarkdown).slice(0, 4);
          const photoRes = await fetchContentPhotos(
            data.title || promptTopic,
            data.focusKeyword || article.focusKeyword || promptTopic,
            article.language,
            h2Sections
          );
          if (photoRes.photos.length > 0) {
            foundPhotoCount = photoRes.photos.length;
            const landscape =
              photoRes.photos.find((p) => p.orientation === 'landscape') || photoRes.photos[0];
            const portrait =
              photoRes.photos.find((p) => p.orientation === 'portrait') || photoRes.photos[0];
            coverUrl = landscape.url;
            pinUrl = portrait.url;

            const injected = injectPhotosIntoMarkdown(
              generatedMarkdown,
              photoRes.photos,
              data.focusKeyword || promptTopic,
              coverUrl
            );
            generatedMarkdown = injected.markdown;
            inlinePhotoCount = injected.insertedCount;
          }
        } catch {
          // Keep default cover if photo search has transient issue
        }
      }

      const nextHtml = markdownToHtml(generatedMarkdown);
      const nextArticle: ArticleDoc = {
        ...article,
        title: data.title || promptTopic,
        slug: data.slug || slugify(data.title || promptTopic),
        focusKeyword: data.focusKeyword || article.focusKeyword || promptTopic,
        secondaryKeywords: Array.isArray(data.secondaryKeywords) ? data.secondaryKeywords.slice(0, 15) : [],
        metaTitle: data.metaTitle || data.title || '',
        metaDescription: data.metaDescription || data.excerpt || '',
        excerpt: data.excerpt || '',
        contentMarkdown: generatedMarkdown,
        contentHtml: nextHtml,
        faqJsonLd: data.faqJsonLd || '',
        featuredImageUrl: coverUrl,
        featuredImageAlt: data.featuredImageAlt || data.focusKeyword || promptTopic,
        wordpressCategory: data.wordpressCategory || 'Artikel',
        wordpressTags: Array.isArray(data.wordpressTags) ? data.wordpressTags.slice(0, 15) : [],
        socialCaptions: {
          instagram: data.socialCaptions?.instagram || '',
          twitter: data.socialCaptions?.twitter || '',
          linkedin: data.socialCaptions?.linkedin || '',
          facebook: data.socialCaptions?.facebook || '',
        },
        pinterestPin: {
          title: data.pinterestPin?.title || data.title || '',
          description: data.pinterestPin?.description || data.metaDescription || '',
          boardName: data.pinterestPin?.boardName || 'Inspirasi & Panduan',
          overlayHeadline: data.pinterestPin?.overlayHeadline || data.title || '',
          imageUrl: pinUrl,
        },
        wordCount: computeWordCount(generatedMarkdown),
        workflowStage: 'ready',
      };
      const audit = analyzeArticleSeo(nextArticle);
      nextArticle.seoScore = audit.score;
      onChangeArticle(nextArticle);
      setTopicPrompt(nextArticle.title);
      setFeedback({
        type: 'success',
        text: `Artikel selesai dibuat (${nextArticle.wordCount} kata · Skor SEO ${audit.score}/100${
          foundPhotoCount > 0 ? ` · ${inlinePhotoCount} foto disisipkan di artikel` : ''
        }).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Terjadi kesalahan saat memanggil AI.',
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleAutoOptimizeSeo = async () => {
    if (seoAudit.failingDescriptions.length === 0) {
      setFeedback({ type: 'success', text: 'Seluruh parameter SEO pada artikel ini sudah optimal.' });
      return;
    }
    setIsOptimizing(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/ai/optimize-seo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: article.title,
          slug: article.slug,
          focusKeyword: article.focusKeyword,
          metaTitle: article.metaTitle,
          metaDescription: article.metaDescription,
          contentMarkdown: article.contentMarkdown,
          featuredImageAlt: article.featuredImageAlt,
          failingChecks: seoAudit.failingDescriptions,
          language: article.language,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mengoptimasi SEO.');

      updateFields({
        metaTitle: data.metaTitle || article.metaTitle,
        metaDescription: data.metaDescription || article.metaDescription,
        slug: data.slug || article.slug,
        featuredImageAlt: data.featuredImageAlt || article.featuredImageAlt,
        contentMarkdown: data.contentMarkdown || article.contentMarkdown,
        workflowStage: 'ready',
      });
      setFeedback({ type: 'success', text: 'Optimasi SEO AI berhasil diterapkan ke metadata dan naskah.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menjalankan optimasi SEO otomatis.',
      });
    } finally {
      setIsOptimizing(false);
    }
  };

  const handleSave = async () => {
    setFeedback(null);
    const savedId = await onSaveArticle();
    if (savedId) {
      setFeedback({ type: 'success', text: 'Artikel tersimpan ke Pustaka Konten.' });
    }
  };

  const handleQuickSchedule = async () => {
    const savedId = await onSaveArticle();
    if (savedId) {
      onScheduleShortcut(savedId);
    }
  };

  const handlePublishToFirstWp = async () => {
    if (wpChannels.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Belum ada koneksi WordPress. Tambahkan situs WordPress Anda di menu Koneksi Kanal.',
      });
      return;
    }
    setIsPublishingWp(true);
    setFeedback(null);
    try {
      await onSaveArticle();
      await onInstantWordPressPublish(article, wpChannels[0]);
      setFeedback({
        type: 'success',
        text: `Artikel berhasil dikirim ke WordPress (${wpChannels[0].label}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menerbitkan ke WordPress.',
      });
    } finally {
      setIsPublishingWp(false);
    }
  };

  const copyText = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  return (
    <div className="space-y-6">
      {/* AI Brief & Generator Bar */}
      <section className="theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-7 min-w-0">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Topik atau Judul Artikel Otomatis
            </label>
            <input
              type="text"
              value={topicPrompt}
              onChange={(e) => setTopicPrompt(e.target.value)}
              placeholder="Contoh: Strategi SEO Lokal untuk Bisnis Kuliner di 2026"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
          </div>

          <div className="md:col-span-5 min-w-0">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Kata Kunci Fokus
            </label>
            <input
              type="text"
              value={article.focusKeyword}
              onChange={(e) => updateFields({ focusKeyword: e.target.value })}
              placeholder="contoh: strategi seo lokal"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Catatan / Sudut Pandang Artikel (Opsional)
          </label>
          <input
            type="text"
            value={briefNotes}
            onChange={(e) => setBriefNotes(e.target.value)}
            placeholder="Contoh: Fokus untuk pemula di Indonesia, sertakan studi kasus biaya, dan akhiri dengan ajakan konsultasi"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-3 min-w-0">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Template Artikel
            </label>
            <select
              value={articleTemplate}
              onChange={(e) => setArticleTemplate(e.target.value as ArticleTemplateId)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-2.5 text-sm text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-700"
            >
              {ARTICLE_STRUCTURE_TEMPLATES.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.label}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2 min-w-0">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Bahasa</label>
            <select
              value={article.language}
              onChange={(e) => updateFields({ language: e.target.value as 'id' | 'en' })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-2.5 text-sm text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-700"
            >
              <option value="id">Indonesia</option>
              <option value="en">English</option>
            </select>
          </div>

          <div className="lg:col-span-2 min-w-0">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Gaya</label>
            <select
              value={article.tone}
              onChange={(e) => updateFields({ tone: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-2.5 text-sm text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-700"
            >
              <option value="Editorial Informatif">Editorial</option>
              <option value="Persuasif Konversi">Persuasif</option>
              <option value="Tutorial Praktis">Tutorial</option>
              <option value="Analitis Bisnis">Profesional</option>
            </select>
          </div>

          <div className="lg:col-span-2 min-w-0">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Target Kata</label>
            <select
              value={targetWordCount}
              onChange={(e) => setTargetWordCount(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-2.5 text-sm text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-700"
            >
              <option value={600}>600</option>
              <option value={1000}>1.000</option>
              <option value={1500}>1.500</option>
            </select>
          </div>

          <div className="col-span-2 sm:col-span-4 lg:col-span-3 flex flex-wrap items-center lg:justify-end gap-2">
            <button
              type="button"
              onClick={onGoToResearch}
              className="px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              Riset Kata Kunci
            </button>
            <button
              type="button"
              onClick={handleGenerateAiArticle}
              disabled={isGenerating}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {isGenerating ? 'Menyusun Artikel...' : 'Buat Artikel AI'}
            </button>
          </div>
        </div>

        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoFetchPhotos}
              onChange={(e) => setAutoFetchPhotos(e.target.checked)}
              className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
            />
            <span>Otomatis cari & sisipkan beberapa foto sesuai konten (Gratis, tanpa kunci API)</span>
          </label>

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={handleManualFindPhotos}
              disabled={isFindingPhotos}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400"
            >
              {isFindingPhotos ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
              {isFindingPhotos ? 'Mencari Foto...' : 'Cari Foto Sampul'}
            </button>
            <button
              type="button"
              onClick={handleInsertMultiPhotosIntoArticle}
              disabled={isFindingPhotos}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300"
            >
              {isFindingPhotos ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Images className="w-3.5 h-3.5" />}
              Sisipkan 3 Foto ke Isi Artikel
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`mt-4 flex items-center gap-2 px-3.5 py-2.5 rounded-lg text-xs border ${
              feedback.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}
      </section>

      {/* Main 12-Col Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Cols: Editor & Channel Copy */}
        <div className="lg:col-span-7 theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40">
            <div className="flex items-center gap-1 bg-slate-200/70 dark:bg-slate-800 p-1 rounded-lg">
              {(
                [
                  { id: 'editor', label: 'Naskah Artikel', icon: Edit3 },
                  { id: 'seo-serp', label: 'Meta & SERP', icon: Globe },
                  { id: 'social-pinterest', label: 'Sosial & Pinterest', icon: Share2 },
                  { id: 'schema', label: 'Schema JSON-LD', icon: Code2 },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Simpan
              </button>
              <button
                type="button"
                onClick={handleQuickSchedule}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-teal-700 hover:bg-slate-800 dark:hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                Jadwalkan
              </button>
            </div>
          </div>

          {activeTab === 'editor' && (
            <div className="p-5 space-y-4">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Judul Artikel Utama (H1)
                  </label>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setEditorMode('write')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          editorMode === 'write'
                            ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Markdown
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditorMode('preview')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          editorMode === 'preview'
                            ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Pratinjau
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setHtmlModalOpen(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-lg transition-colors whitespace-nowrap"
                      title="Generate kode HTML lengkap seperti index.html atau untuk Blogspot/WordPress"
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      Kode HTML
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  value={article.title}
                  onChange={(e) => {
                    const nextTitle = e.target.value;
                    updateFields({
                      title: nextTitle,
                      slug: article.slug ? article.slug : slugify(nextTitle),
                    });
                  }}
                  placeholder="Tulis judul artikel utama (H1)..."
                  className="w-full min-w-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-base sm:text-lg font-bold font-display text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700"
                />

                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <label className="font-medium text-slate-700 dark:text-slate-300">
                      Ringkasan / Paragraf Pembuka (Excerpt)
                    </label>
                    <span className="font-mono tabular-nums text-slate-400">
                      {article.excerpt.length} karakter
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    value={article.excerpt}
                    onChange={(e) => updateFields({ excerpt: e.target.value })}
                    placeholder="Ringkasan singkat artikel yang tampil di bawah judul blog dan pratinjau..."
                    className="w-full min-w-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs leading-relaxed text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>
              </div>

              {/* Featured Cover Banner Bar + Matched Photos Picker */}
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/50 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start gap-4">
                  <div className="w-full sm:w-36 h-24 rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0 flex items-center justify-center">
                    {article.featuredImageUrl ? (
                      <img
                        src={article.featuredImageUrl}
                        alt={article.featuredImageAlt || article.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-5 h-5 text-slate-400" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                        Gambar Unggulan &amp; Teks Alt SEO
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={handleManualFindPhotos}
                          disabled={isFindingPhotos}
                          className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400 whitespace-nowrap"
                        >
                          {isFindingPhotos ? 'Mencari...' : 'Ganti Foto Konten'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDesignerModal({ open: true, mode: 'cover' })}
                          className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:text-teal-800 whitespace-nowrap shrink-0"
                        >
                          Desainer Sampul
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={article.featuredImageUrl}
                      onChange={(e) => updateFields({ featuredImageUrl: e.target.value })}
                      placeholder="URL gambar sampul (https://... atau hasil pencarian foto)..."
                      className="w-full min-w-0 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-700"
                    />
                    <input
                      type="text"
                      value={article.featuredImageAlt}
                      onChange={(e) => updateFields({ featuredImageAlt: e.target.value })}
                      placeholder="Teks Alt SEO (sertakan kata kunci fokus)..."
                      className="w-full min-w-0 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
                    />
                  </div>
                </div>

                {matchedPhotos.length > 0 && (
                  <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-700 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        Galeri Foto Konten ({matchedPhotos.length} hasil — klik foto untuk sampul atau sisipkan ke artikel)
                      </span>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {matchedPhotos.map((photo, idx) => (
                        <div
                          key={`${photo.url}-${idx}`}
                          className={`group relative rounded-md overflow-hidden border h-16 transition-all ${
                            article.featuredImageUrl === photo.url
                              ? 'border-teal-600 ring-2 ring-teal-600/30'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                          title={`${photo.title} — ${photo.credit}`}
                        >
                          <button
                            type="button"
                            onClick={() => updateFields({ featuredImageUrl: photo.url })}
                            className="w-full h-full block"
                          >
                            <img
                              src={photo.url}
                              alt={photo.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleInsertSinglePhoto(photo)}
                            className="absolute bottom-1 right-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-900/80 text-white text-[10px] font-medium hover:bg-teal-700 transition-colors"
                            title="Sisipkan foto ini ke dalam isi artikel"
                          >
                            <Plus className="w-2.5 h-2.5" />
                            Isi
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {editorMode === 'write' ? (
                <textarea
                  rows={18}
                  value={article.contentMarkdown}
                  onChange={(e) => updateFields({ contentMarkdown: e.target.value })}
                  placeholder="Tulis artikel dalam format Markdown atau klik 'Buat Artikel AI' di atas..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-4 text-sm font-mono leading-relaxed text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              ) : (
                <div className="space-y-4">
                  {/* Blog Reader Template Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                        <LayoutTemplate className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                        Template Blog:
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        {BLOG_READER_LAYOUTS.map((layout) => (
                          <button
                            key={layout.id}
                            type="button"
                            onClick={() => setBlogReaderLayout(layout.id)}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                              blogReaderLayout === layout.id
                                ? 'bg-teal-700 text-white'
                                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {layout.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            'html-blog',
                            generateCompleteBlogHtml(article, {
                              layout: blogReaderLayout,
                              fullDocument: true,
                              includeTitle: true,
                              includeFeaturedImage: true,
                              includeExcerpt: true,
                              includeStyleTag: true,
                              includeJsonLd: true,
                              originUrl: typeof window !== 'undefined' ? window.location.origin : '',
                            })
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
                        title="Salin halaman HTML lengkap seperti index.html"
                      >
                        {copiedKey === 'html-blog' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedKey === 'html-blog' ? 'HTML Disalin' : 'Salin HTML'}
                      </button>

                      <button
                        type="button"
                        onClick={() => setHtmlModalOpen(true)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap"
                      >
                        <Code2 className="w-3.5 h-3.5" />
                        Generate Kode HTML
                      </button>
                    </div>
                  </div>

                  {/* Interactive Blog Reader Canvas */}
                  <article className="rounded-xl border border-slate-200 dark:border-slate-700 p-6 sm:p-8 min-h-[420px] bg-white dark:bg-slate-950 space-y-6">
                    <header
                      className={`space-y-3 border-b border-slate-100 dark:border-slate-800 pb-5 ${
                        blogReaderLayout === 'minimal' ? 'text-center max-w-[62ch] mx-auto' : ''
                      }`}
                    >
                      <div
                        className={`text-xs font-medium text-teal-700 dark:text-teal-400 flex flex-wrap items-center gap-2 ${
                          blogReaderLayout === 'minimal' ? 'justify-center' : ''
                        }`}
                      >
                        <span>{article.wordpressCategory || 'Artikel'}</span>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                          {seoAudit.readingMinutes} menit baca
                        </span>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                          {seoAudit.wordCount} kata
                        </span>
                      </div>

                      <h1 className="text-2xl sm:text-3xl font-bold font-display text-slate-900 dark:text-slate-100 leading-tight">
                        {article.title || 'Judul Artikel Blog'}
                      </h1>

                      {article.excerpt && (
                        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                          {article.excerpt}
                        </p>
                      )}
                    </header>

                    {article.featuredImageUrl && (
                      <figure className="space-y-1.5">
                        <img
                          src={article.featuredImageUrl}
                          alt={article.featuredImageAlt || article.title}
                          referrerPolicy="no-referrer"
                          className={`w-full object-cover border border-slate-200 dark:border-slate-800 ${
                            blogReaderLayout === 'minimal'
                              ? 'max-h-72 rounded-md max-w-[62ch] mx-auto'
                              : 'max-h-80 rounded-xl'
                          }`}
                        />
                        {article.featuredImageAlt && (
                          <figcaption
                            className={`text-xs text-slate-500 dark:text-slate-400 ${
                              blogReaderLayout === 'minimal' ? 'text-center' : ''
                            }`}
                          >
                            {article.featuredImageAlt}
                          </figcaption>
                        )}
                      </figure>
                    )}

                    {blogReaderLayout === 'digest' && h2Headings.length >= 2 && (
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-4 space-y-2">
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          Poin Bahasan dalam Artikel Ini
                        </div>
                        <ol className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-600 dark:text-slate-300 list-decimal list-inside">
                          {h2Headings.slice(0, 6).map((heading, idx) => (
                            <li key={`${heading}-${idx}`} className="truncate">
                              {heading}
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}

                    <div
                      className={`article-prose blog-layout-${blogReaderLayout}`}
                      dangerouslySetInnerHTML={{
                        __html:
                          previewBodyHtml ||
                          '<p class="text-slate-400">Belum ada isi artikel untuk dipratinjau.</p>',
                      }}
                    />
                  </article>
                </div>
              )}

              {/* WordPress Taxonomy Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kategori WordPress
                  </label>
                  <input
                    type="text"
                    value={article.wordpressCategory}
                    onChange={(e) => updateFields({ wordpressCategory: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tag WordPress (pisahkan koma)
                  </label>
                  <input
                    type="text"
                    value={article.wordpressTags.join(', ')}
                    onChange={(e) =>
                      updateFields({
                        wordpressTags: e.target.value
                          .split(',')
                          .map((t) => t.trim())
                          .filter(Boolean)
                          .slice(0, 15),
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'seo-serp' && (
            <div className="p-5 space-y-5">
              <div className="border border-slate-200 dark:border-slate-700 rounded-xl p-4 bg-slate-50/70 dark:bg-slate-800/40 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Pratinjau Hasil Pencarian Google (SERP)
                  </span>
                  <div className="flex items-center gap-1 bg-slate-200/70 dark:bg-slate-800 p-0.5 rounded-md">
                    <button
                      type="button"
                      onClick={() => setSerpDevice('desktop')}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                        serpDevice === 'desktop'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Desktop
                    </button>
                    <button
                      type="button"
                      onClick={() => setSerpDevice('mobile')}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                        serpDevice === 'mobile'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Mobile
                    </button>
                  </div>
                </div>

                <div
                  className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-4 ${
                    serpDevice === 'mobile' ? 'max-w-sm' : 'w-full'
                  }`}
                >
                  <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                    https://situsanda.com/{article.slug || 'artikel-baru'}
                  </div>
                  <div className="text-base font-medium text-blue-700 dark:text-blue-400 hover:underline mt-0.5 leading-snug">
                    {article.metaTitle || article.title || 'Judul SEO Artikel Anda'}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    {article.metaDescription ||
                      article.excerpt ||
                      'Deskripsi meta yang menarik akan meningkatkan rasio klik (CTR) dari halaman pencarian Google.'}
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <label className="font-medium text-slate-700 dark:text-slate-300">Meta Title</label>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {article.metaTitle.length}/60 karakter
                    </span>
                  </div>
                  <input
                    type="text"
                    value={article.metaTitle}
                    onChange={(e) => updateFields({ metaTitle: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <label className="font-medium text-slate-700 dark:text-slate-300">Slug URL</label>
                    <button
                      type="button"
                      onClick={() => updateFields({ slug: slugify(article.title) })}
                      className="text-teal-700 dark:text-teal-400 hover:text-teal-800 font-medium"
                    >
                      Sinkronkan dari Judul
                    </button>
                  </div>
                  <input
                    type="text"
                    value={article.slug}
                    onChange={(e) => updateFields({ slug: slugify(e.target.value) })}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <label className="font-medium text-slate-700 dark:text-slate-300">Meta Description</label>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {article.metaDescription.length}/160 karakter
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    value={article.metaDescription}
                    onChange={(e) => updateFields({ metaDescription: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kata Kunci Sekunder / LSI (pisahkan koma)
                  </label>
                  <input
                    type="text"
                    value={article.secondaryKeywords.join(', ')}
                    onChange={(e) =>
                      updateFields({
                        secondaryKeywords: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean)
                          .slice(0, 15),
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'social-pinterest' && (
            <div className="p-5 space-y-6">
              <div className="border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Materi Pin Pinterest (2:3)
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Siap dijadwalkan via Pinterest API v5 atau diunduh sebagai CSV untuk unggah massal di Pinterest Bisnis
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleDownloadPinterestCsv}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                      title="Unduh file CSV sesuai format Pinterest Business Bulk Create Pins"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Unduh CSV Pinterest
                    </button>
                    <button
                      type="button"
                      onClick={() => setDesignerModal({ open: true, mode: 'pinterest' })}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      Desain Gambar Pin
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
                  <div className="sm:col-span-4 aspect-[2/3] rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                    {article.pinterestPin.imageUrl ? (
                      <img
                        src={article.pinterestPin.imageUrl}
                        alt={article.pinterestPin.title || 'Preview Pin Pinterest'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-xs text-slate-400 px-4 text-center">Belum ada gambar Pin</span>
                    )}
                  </div>

                  <div className="sm:col-span-8 space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Judul Pin
                      </label>
                      <input
                        type="text"
                        value={article.pinterestPin.title}
                        onChange={(e) =>
                          updateFields({
                            pinterestPin: { ...article.pinterestPin, title: e.target.value },
                          })
                        }
                        maxLength={100}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Nama Papan (Board)
                        </label>
                        <input
                          type="text"
                          value={article.pinterestPin.boardName}
                          onChange={(e) =>
                            updateFields({
                              pinterestPin: { ...article.pinterestPin, boardName: e.target.value },
                            })
                          }
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Tanggal Publikasi CSV (Opsional)
                        </label>
                        <input
                          type="datetime-local"
                          value={article.pinterestPin.publishDate || ''}
                          onChange={(e) =>
                            updateFields({
                              pinterestPin: { ...article.pinterestPin, publishDate: e.target.value },
                            })
                          }
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Link Tujuan Artikel (Kolom Link CSV)
                      </label>
                      <input
                        type="url"
                        value={article.pinterestPin.destinationUrl || ''}
                        onChange={(e) =>
                          updateFields({
                            pinterestPin: { ...article.pinterestPin, destinationUrl: e.target.value },
                          })
                        }
                        placeholder={`https://bloganda.com/${article.slug || 'judul-artikel'}`}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        URL Gambar Pin Publik (Kolom Media URL CSV)
                      </label>
                      <input
                        type="text"
                        value={article.pinterestPin.imageUrl}
                        onChange={(e) =>
                          updateFields({
                            pinterestPin: { ...article.pinterestPin, imageUrl: e.target.value },
                          })
                        }
                        placeholder="https://... (tautan publik langsung ke gambar JPG/PNG)"
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Deskripsi SEO Pin + Hashtag
                      </label>
                      <textarea
                        rows={4}
                        value={article.pinterestPin.description}
                        onChange={(e) =>
                          updateFields({
                            pinterestPin: { ...article.pinterestPin, description: e.target.value },
                          })
                        }
                        maxLength={500}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>
                </div>

                {(pinterestMediaStatus.issue === 'data_uri' ||
                  pinterestMediaStatus.issue === 'ephemeral' ||
                  pinterestMediaStatus.issue === 'missing') && (
                  <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-[11px] text-amber-800 dark:text-amber-200 leading-relaxed">
                    <strong>Perhatian Media URL:</strong> Pinterest Bisnis mewajibkan kolom <code>Media URL</code> berupa tautan publik langsung (<code>https://...</code>). Saat ini gambar Pin masih{' '}
                    {pinterestMediaStatus.issue === 'data_uri'
                      ? 'berupa hasil desain lokal (base64).'
                      : pinterestMediaStatus.issue === 'ephemeral'
                        ? 'memakai tautan sementara server (/api/media/).'
                        : 'belum diisi.'}{' '}
                    Klik <strong>&ldquo;Cari Foto Konten&rdquo;</strong> atau tempel URL gambar publik di kolom di atas sebelum mengunggah CSV.
                  </div>
                )}

                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  <strong>Format resmi Pinterest Bisnis:</strong> <code>Title</code>, <code>Media URL</code>, <code>Pinterest board</code>, <code>Thumbnail</code>, <code>Description</code>, <code>Link</code>, <code>Publish date</code>, <code>Keywords</code>. Unggah di Pinterest Business → <strong>Create → Bulk create Pins</strong>.
                </p>
              </div>

              <div className="space-y-4">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Caption Media Sosial Otomatis
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {(
                    [
                      { key: 'instagram', label: 'Instagram' },
                      { key: 'twitter', label: 'X / Twitter' },
                      { key: 'linkedin', label: 'LinkedIn' },
                      { key: 'facebook', label: 'Facebook' },
                    ] as const
                  ).map((item) => (
                    <div
                      key={item.key}
                      className="border border-slate-200 dark:border-slate-700 rounded-lg p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          {item.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyText(item.key, article.socialCaptions[item.key])}
                          className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                        >
                          {copiedKey === item.key ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          Salin
                        </button>
                      </div>
                      <textarea
                        rows={4}
                        value={article.socialCaptions[item.key]}
                        onChange={(e) =>
                          updateFields({
                            socialCaptions: {
                              ...article.socialCaptions,
                              [item.key]: e.target.value,
                            },
                          })
                        }
                        className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'schema' && (
            <div className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Structured Data JSON-LD (Article + FAQPage)
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Disisipkan otomatis saat publikasi ke WordPress untuk mendukung Rich Snippet Google
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => copyText('jsonld', article.faqJsonLd)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {copiedKey === 'jsonld' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  Salin JSON-LD
                </button>
              </div>
              <textarea
                rows={16}
                value={article.faqJsonLd}
                onChange={(e) => updateFields({ faqJsonLd: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 p-4 font-mono text-xs text-slate-800 dark:text-slate-100 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>
          )}
        </div>

        {/* Right 5 Cols: Real-Time SEO Inspector & Quick Publish */}
        <div className="lg:col-span-5 space-y-5">
          <div className="theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Audit SEO On-Page Real-Time
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Dihitung langsung dari naskah, struktur heading, dan metadata aktif
                </p>
              </div>
              <div className="text-right shrink-0">
                <div
                  className={`text-2xl font-bold font-mono tabular-nums ${
                    seoAudit.score >= 80
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : seoAudit.score >= 55
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {seoAudit.score}/100
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {seoAudit.score >= 80 ? 'Optimal' : seoAudit.score >= 55 ? 'Cukup Baik' : 'Perlu Optimasi'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 divide-x divide-slate-200 dark:divide-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50/60 dark:bg-slate-800/50">
              <div className="p-3">
                <div className="text-xs text-slate-500 dark:text-slate-400">Jumlah Kata</div>
                <div className="text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {seoAudit.wordCount}
                </div>
              </div>
              <div className="p-3">
                <div className="text-xs text-slate-500 dark:text-slate-400">Kepadatan KW</div>
                <div className="text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {seoAudit.keywordDensity}%
                </div>
              </div>
              <div className="p-3">
                <div className="text-xs text-slate-500 dark:text-slate-400">Heading H2/H3</div>
                <div className="text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {seoAudit.h2Count} / {seoAudit.h3Count}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleAutoOptimizeSeo}
              disabled={isOptimizing || seoAudit.failingDescriptions.length === 0}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 hover:bg-teal-100 dark:hover:bg-teal-900/60 disabled:opacity-50 rounded-lg transition-colors"
            >
              {isOptimizing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
              {isOptimizing
                ? 'Mengoptimalkan SEO...'
                : seoAudit.failingDescriptions.length === 0
                  ? 'Semua 12 Parameter SEO Lolos'
                  : `Optimalkan ${seoAudit.failingDescriptions.length} Parameter SEO dengan AI`}
            </button>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[380px] overflow-y-auto pr-1">
              {seoAudit.checks.map((check) => (
                <div key={check.id} className="py-2.5 flex items-start gap-2.5">
                  {check.status === 'pass' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  ) : check.status === 'warn' ? (
                    <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-900 dark:text-slate-100">
                        {check.label}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                        {check.points}/{check.maxPoints}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{check.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Distribusi & Publikasi Cepat
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Terbitkan langsung ke WordPress terhubung atau jadwalkan serentak ke WordPress, media sosial, dan Pinterest.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={handlePublishToFirstWp}
                disabled={isPublishingWp}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                {isPublishingWp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Terbitkan WordPress
              </button>
              <button
                type="button"
                onClick={handleQuickSchedule}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                Jadwalkan Multi-Kanal
              </button>
            </div>
          </div>
        </div>
      </div>

      <PinDesignerModal
        isOpen={designerModal.open}
        mode={designerModal.mode}
        articleTopic={article.title || topicPrompt}
        focusKeyword={article.focusKeyword}
        language={article.language}
        initialHeadline={
          designerModal.mode === 'pinterest'
            ? article.pinterestPin.overlayHeadline || article.title
            : article.title
        }
        initialKicker={article.wordpressCategory || 'LokaPress Editorial'}
        initialImageUrl={
          designerModal.mode === 'pinterest'
            ? article.pinterestPin.imageUrl
            : article.featuredImageUrl
        }
        matchedPhotos={matchedPhotos}
        onPhotosFound={setMatchedPhotos}
        onClose={() => setDesignerModal((prev) => ({ ...prev, open: false }))}
        onApplyImage={(dataUrl) => {
          if (designerModal.mode === 'pinterest') {
            updateFields({
              pinterestPin: { ...article.pinterestPin, imageUrl: dataUrl },
            });
          } else {
            updateFields({ featuredImageUrl: dataUrl });
          }
        }}
      />

      {htmlModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-4xl theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden my-auto">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold font-display text-slate-900 dark:text-slate-100">
                  Generator Kode HTML (Format index.html, Blogspot &amp; WordPress)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Menghasilkan dokumen HTML lengkap (&lt;!doctype html&gt;, meta SEO, OpenGraph, font, gaya editorial, judul, sampul, dan foto isi artikel).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHtmlModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label="Tutup generator HTML"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setHtmlOpts({
                        fullDocument: true,
                        includeTitle: true,
                        includeFeaturedImage: true,
                        includeExcerpt: true,
                        includeStyleTag: true,
                        includeJsonLd: true,
                      })
                    }
                    className={`px-3 py-1.5 text-xs font-semibold border rounded-lg transition-colors whitespace-nowrap ${
                      htmlOpts.fullDocument
                        ? 'text-white bg-teal-700 border-teal-700'
                        : 'text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 border-teal-200 dark:border-teal-800 hover:bg-teal-100 dark:hover:bg-teal-900/60'
                    }`}
                  >
                    Halaman Penuh (index.html)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setHtmlOpts({
                        fullDocument: false,
                        includeTitle: true,
                        includeFeaturedImage: true,
                        includeExcerpt: true,
                        includeStyleTag: true,
                        includeJsonLd: true,
                      })
                    }
                    className={`px-3 py-1.5 text-xs font-semibold border rounded-lg transition-colors whitespace-nowrap ${
                      !htmlOpts.fullDocument && htmlOpts.includeTitle
                        ? 'text-white bg-teal-700 border-teal-700'
                        : 'text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    Blogspot (Postingan)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setHtmlOpts({
                        fullDocument: false,
                        includeTitle: false,
                        includeFeaturedImage: true,
                        includeExcerpt: true,
                        includeStyleTag: true,
                        includeJsonLd: false,
                      })
                    }
                    className={`px-3 py-1.5 text-xs font-semibold border rounded-lg transition-colors whitespace-nowrap ${
                      !htmlOpts.fullDocument && !htmlOpts.includeTitle
                        ? 'text-white bg-teal-700 border-teal-700'
                        : 'text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    WordPress (Tanpa H1)
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Gaya:</span>
                  <select
                    value={blogReaderLayout}
                    onChange={(e) => setBlogReaderLayout(e.target.value as BlogReaderLayoutId)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs text-slate-800 dark:text-slate-100"
                  >
                    {BLOG_READER_LAYOUTS.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-4 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-xs text-slate-700 dark:text-slate-300">
                <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                  <input
                    type="checkbox"
                    checked={htmlOpts.fullDocument}
                    onChange={(e) =>
                      setHtmlOpts((prev) => ({ ...prev, fullDocument: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                  />
                  <span>Dokumen Penuh (index.html)</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={htmlOpts.includeTitle}
                    onChange={(e) =>
                      setHtmlOpts((prev) => ({ ...prev, includeTitle: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                  />
                  <span>Judul H1</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={htmlOpts.includeFeaturedImage}
                    onChange={(e) =>
                      setHtmlOpts((prev) => ({ ...prev, includeFeaturedImage: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                  />
                  <span>Gambar Sampul</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={htmlOpts.includeExcerpt}
                    onChange={(e) =>
                      setHtmlOpts((prev) => ({ ...prev, includeExcerpt: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                  />
                  <span>Ringkasan</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={htmlOpts.includeStyleTag}
                    onChange={(e) =>
                      setHtmlOpts((prev) => ({ ...prev, includeStyleTag: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                  />
                  <span>CSS Gaya Template</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={htmlOpts.includeJsonLd}
                    onChange={(e) =>
                      setHtmlOpts((prev) => ({ ...prev, includeJsonLd: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                  />
                  <span>FAQ JSON-LD</span>
                </label>
              </div>

              <textarea
                readOnly
                rows={13}
                value={generatedFullHtml}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-950 text-emerald-300 p-4 font-mono text-xs leading-relaxed focus:outline-none"
              />

              {hasEphemeralMediaLinks && (
                <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-[11px] text-amber-800 dark:text-amber-200 leading-relaxed">
                  <strong>Catatan Foto Lama:</strong> Artikel ini masih memakai tautan foto sementara (<code>/api/media/</code>) yang bisa gagal dibuka di blog eksternal atau setelah server restart. Klik <strong>&ldquo;Sisipkan 3 Foto ke Isi Artikel&rdquo;</strong> di toolbar editor agar foto diganti tautan publik permanen.
                </div>
              )}

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                <strong>Halaman Penuh (index.html):</strong> siap disimpan sebagai file <code>index.html</code> atau dibuka langsung di browser lengkap dengan tag SEO &amp; OpenGraph. Untuk postingan{' '}
                <strong>Blogspot / WordPress</strong>, pilih preset Blogspot atau WordPress lalu tempel di editor HTML.
              </p>
            </div>

            <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-950/40">
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {generatedFullHtml.length.toLocaleString('id-ID')} karakter HTML
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([generatedFullHtml], { type: 'text/html;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = htmlOpts.fullDocument
                      ? 'index.html'
                      : `${article.slug || slugify(article.title) || 'artikel-blog'}.html`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  {htmlOpts.fullDocument ? 'Unduh index.html' : 'Unduh .html'}
                </button>
                <button
                  type="button"
                  onClick={() => copyText('generated-html-modal', generatedFullHtml)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors"
                >
                  {copiedKey === 'generated-html-modal' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedKey === 'generated-html-modal' ? 'Kode HTML Disalin' : 'Salin Kode HTML'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
