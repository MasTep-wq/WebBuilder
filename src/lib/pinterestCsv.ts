import type { ArticleDoc } from '../types/studio';

export const PINTEREST_CSV_HEADERS = [
  'Title',
  'Media URL',
  'Pinterest board',
  'Thumbnail',
  'Description',
  'Link',
  'Publish date',
  'Keywords',
] as const;

function sanitizeCsvText(raw: string): string {
  const cleaned = raw.replace(/\r\n/g, ' ').replace(/[\r\n]/g, ' ').trim();
  if (/^[=+@]/.test(cleaned)) {
    return `'${cleaned}`;
  }
  return cleaned;
}

function escapeCsvCell(value: string): string {
  const normalized = sanitizeCsvText(value);
  if (/[",\n\r]/.test(normalized)) {
    return `"${normalized.replace(/"/g, '""')}"`;
  }
  return normalized;
}

export function resolvePinterestMediaUrl(
  article: ArticleDoc,
  originUrl?: string
): { url: string; issue: '' | 'missing' | 'data_uri' | 'ephemeral' } {
  const candidates = [
    (article.pinterestPin?.imageUrl || '').trim(),
    (article.featuredImageUrl || '').trim(),
  ].filter(Boolean);

  if (candidates.length === 0) {
    return { url: '', issue: 'missing' };
  }

  const publicHttp = candidates.find((u) => /^https?:\/\//i.test(u));
  if (publicHttp) {
    return { url: publicHttp, issue: '' };
  }

  const first = candidates[0];
  if (first.startsWith('data:image/')) {
    return { url: '', issue: 'data_uri' };
  }

  if (first.startsWith('/api/media/')) {
    const abs = originUrl ? `${originUrl.replace(/\/+$/, '')}${first}` : first;
    return { url: abs, issue: 'ephemeral' };
  }

  if (first.startsWith('/')) {
    const abs = originUrl ? `${originUrl.replace(/\/+$/, '')}${first}` : first;
    return { url: abs, issue: '' };
  }

  return { url: '', issue: 'missing' };
}

function formatPinterestPublishDate(rawDate?: string): string {
  const val = (rawDate || '').trim();
  if (!val) return '';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(val)) {
    return `${val}:00`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(val)) {
    return val.slice(0, 19);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
    return `${val}T09:00:00`;
  }
  const parsed = new Date(val);
  if (Number.isNaN(parsed.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}T${pad(
    parsed.getHours()
  )}:${pad(parsed.getMinutes())}:${pad(parsed.getSeconds())}`;
}

export function buildPinterestCsvRow(
  article: ArticleDoc,
  options?: { originUrl?: string; baseSiteUrl?: string }
): string[] {
  const pin = article.pinterestPin || {
    title: '',
    description: '',
    boardName: '',
    overlayHeadline: '',
    imageUrl: '',
  };

  const title = (pin.title || article.title || 'Inspirasi Artikel').slice(0, 100);
  const { url: mediaUrl } = resolvePinterestMediaUrl(article, options?.originUrl);
  const board = (pin.boardName || article.wordpressCategory || 'Inspirasi & Panduan').slice(0, 180);
  const thumbnail = '';
  const description = (
    pin.description ||
    article.metaDescription ||
    article.excerpt ||
    article.title ||
    ''
  ).slice(0, 500);

  let link = (pin.destinationUrl || '').trim();
  if (!link && options?.baseSiteUrl && article.slug) {
    link = `${options.baseSiteUrl.replace(/\/+$/, '')}/${article.slug.replace(/^\/+/, '')}`;
  }
  if (link && !/^https?:\/\//i.test(link)) {
    link = `https://${link}`;
  }

  const publishDate = formatPinterestPublishDate(pin.publishDate);

  const kwSet = new Set<string>();
  const addKw = (k: string) => {
    const clean = k.trim();
    if (clean) kwSet.add(clean);
  };
  if (article.focusKeyword) addKw(article.focusKeyword);
  for (const k of article.secondaryKeywords || []) addKw(k);
  for (const t of article.wordpressTags || []) addKw(t);
  const keywords = Array.from(kwSet).slice(0, 10).join(', ');

  return [title, mediaUrl, board, thumbnail, description, link, publishDate, keywords];
}

export function buildPinterestBusinessCsv(
  articles: ArticleDoc[],
  options?: { originUrl?: string; baseSiteUrl?: string }
): string {
  const headerLine = PINTEREST_CSV_HEADERS.map(escapeCsvCell).join(',');
  const dataLines = articles.map((article) =>
    buildPinterestCsvRow(article, options).map(escapeCsvCell).join(',')
  );
  return `\uFEFF${[headerLine, ...dataLines].join('\r\n')}\r\n`;
}

export function downloadPinterestCsv(filename: string, csvContent: string): void {
  const safeName = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
