import type { ArticleDoc, BlogReaderLayoutId, SeoAuditResult, SeoCheckItem } from '../types/studio';

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 120);
}

export function computeWordCount(markdown: string): number {
  const clean = markdown
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#*_`>\-[\]()|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return 0;
  return clean.split(' ').length;
}

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isSafeMediaUrl(url: string): boolean {
  return (
    url.startsWith('/api/media/') ||
    url.startsWith('/src/assets/') ||
    /^https?:\/\/[^\s]+$/i.test(url)
  );
}

export function markdownToHtml(md: string): string {
  const lines = md.split('\n');
  const htmlLines: string[] = [];
  let inUl = false;
  let inOl = false;
  let tableRows: string[][] = [];

  const closeLists = () => {
    if (inUl) {
      htmlLines.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      htmlLines.push('</ol>');
      inOl = false;
    }
  };

  const inlineFormat = (text: string): string => {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/`(.+?)`/g, '<code>$1</code>')
      .replace(
        /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
        '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
      );
  };

  const flushTable = () => {
    if (tableRows.length === 0) return;
    const rows = tableRows.filter(
      (cells) => !cells.every((c) => /^:?-{2,}:?$/.test(c.trim()))
    );
    if (rows.length > 0) {
      const [head, ...body] = rows;
      htmlLines.push('<table>');
      htmlLines.push(
        `<thead><tr>${head.map((c) => `<th>${inlineFormat(c.trim())}</th>`).join('')}</tr></thead>`
      );
      if (body.length > 0) {
        htmlLines.push('<tbody>');
        for (const row of body) {
          htmlLines.push(
            `<tr>${row.map((c) => `<td>${inlineFormat(c.trim())}</td>`).join('')}</tr>`
          );
        }
        htmlLines.push('</tbody>');
      }
      htmlLines.push('</table>');
    }
    tableRows = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeLists();
      flushTable();
      continue;
    }

    if (line.startsWith('|') && line.endsWith('|') && line.includes('|')) {
      closeLists();
      const cells = line.slice(1, -1).split('|');
      tableRows.push(cells);
      continue;
    }
    flushTable();

    const imgMatch = line.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
    if (imgMatch && isSafeMediaUrl(imgMatch[2])) {
      closeLists();
      const altText = imgMatch[1].trim() || 'Ilustrasi artikel';
      const srcUrl = imgMatch[2].trim();
      htmlLines.push(
        `<figure class="article-figure"><img src="${escapeHtmlAttr(srcUrl)}" alt="${escapeHtmlAttr(altText)}" referrerpolicy="no-referrer" loading="lazy" /><figcaption>${inlineFormat(altText)}</figcaption></figure>`
      );
      continue;
    }

    if (/^(-{3,}|\*{3,})$/.test(line)) {
      closeLists();
      htmlLines.push('<hr />');
      continue;
    }

    if (line.startsWith('### ')) {
      closeLists();
      htmlLines.push(`<h3>${inlineFormat(line.slice(4))}</h3>`);
    } else if (line.startsWith('## ')) {
      closeLists();
      htmlLines.push(`<h2>${inlineFormat(line.slice(3))}</h2>`);
    } else if (line.startsWith('# ')) {
      closeLists();
      htmlLines.push(`<h1>${inlineFormat(line.slice(2))}</h1>`);
    } else if (line.startsWith('> ')) {
      closeLists();
      htmlLines.push(`<blockquote><p>${inlineFormat(line.slice(2))}</p></blockquote>`);
    } else if (/^[-*]\s+/.test(line)) {
      if (inOl) {
        htmlLines.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        htmlLines.push('<ul>');
        inUl = true;
      }
      htmlLines.push(`<li>${inlineFormat(line.replace(/^[-*]\s+/, ''))}</li>`);
    } else if (/^\d+\.\s+/.test(line)) {
      if (inUl) {
        htmlLines.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        htmlLines.push('<ol>');
        inOl = true;
      }
      htmlLines.push(`<li>${inlineFormat(line.replace(/^\d+\.\s+/, ''))}</li>`);
    } else {
      closeLists();
      htmlLines.push(`<p>${inlineFormat(line)}</p>`);
    }
  }
  closeLists();
  flushTable();
  return htmlLines.join('\n');
}

export function analyzeArticleSeo(article: Pick<
  ArticleDoc,
  | 'title'
  | 'slug'
  | 'focusKeyword'
  | 'secondaryKeywords'
  | 'metaTitle'
  | 'metaDescription'
  | 'contentMarkdown'
  | 'featuredImageUrl'
  | 'featuredImageAlt'
  | 'faqJsonLd'
>): SeoAuditResult {
  const kw = article.focusKeyword.trim().toLowerCase();
  const md = article.contentMarkdown || '';
  const wordCount = computeWordCount(md);
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 200));

  const plainLower = md
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, ' $1 ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, ' $1 ')
    .replace(/[#*_`>\-[\]()|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  let kwOccurrences = 0;
  if (kw.length > 1 && plainLower.length > 0) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matches = plainLower.match(new RegExp(`\\b${escaped}\\b`, 'gi'));
    kwOccurrences = matches ? matches.length : 0;
  }
  const kwWords = kw ? kw.split(/\s+/).length : 1;
  const keywordDensity =
    wordCount > 0 && kw ? Number((((kwOccurrences * kwWords) / wordCount) * 100).toFixed(2)) : 0;

  const h2Matches = md.match(/^##\s+.+$/gm) || [];
  const h3Matches = md.match(/^###\s+.+$/gm) || [];
  const first120Words = plainLower.split(' ').slice(0, 120).join(' ');

  const checks: SeoCheckItem[] = [];

  // 1. Focus keyword defined
  checks.push({
    id: 'focus-kw',
    label: 'Kata Kunci Fokus',
    status: kw.length >= 2 ? 'pass' : 'fail',
    detail: kw.length >= 2 ? `Target aktif: "${article.focusKeyword}"` : 'Tentukan kata kunci fokus utama.',
    points: kw.length >= 2 ? 8 : 0,
    maxPoints: 8,
  });

  // 2. Meta Title length (45-65 ideal)
  const mtLen = article.metaTitle.trim().length;
  const mtOk = mtLen >= 45 && mtLen <= 65;
  checks.push({
    id: 'meta-title-len',
    label: 'Panjang Meta Title (45–65 karakter)',
    status: mtOk ? 'pass' : mtLen >= 30 && mtLen <= 75 ? 'warn' : 'fail',
    detail: `${mtLen} karakter (ideal 50–60 karakter agar tidak terpotong di SERP).`,
    points: mtOk ? 10 : mtLen >= 30 ? 5 : 0,
    maxPoints: 10,
  });

  // 3. Keyword in Meta Title
  const kwInMetaTitle = kw.length >= 2 && article.metaTitle.toLowerCase().includes(kw);
  checks.push({
    id: 'kw-meta-title',
    label: 'Kata Kunci di Meta Title',
    status: kwInMetaTitle ? 'pass' : 'fail',
    detail: kwInMetaTitle
      ? 'Kata kunci utama muncul di Meta Title.'
      : 'Sertakan kata kunci fokus di dalam Meta Title.',
    points: kwInMetaTitle ? 10 : 0,
    maxPoints: 10,
  });

  // 4. Meta Description length (120-160)
  const mdLen = article.metaDescription.trim().length;
  const mdOk = mdLen >= 120 && mdLen <= 160;
  checks.push({
    id: 'meta-desc-len',
    label: 'Panjang Meta Deskripsi (120–160 karakter)',
    status: mdOk ? 'pass' : mdLen >= 80 && mdLen <= 175 ? 'warn' : 'fail',
    detail: `${mdLen} karakter (ideal 135–155 karakter).`,
    points: mdOk ? 9 : mdLen >= 80 ? 4 : 0,
    maxPoints: 9,
  });

  // 5. Keyword in Meta Description & Slug
  const kwInMetaDesc = kw.length >= 2 && article.metaDescription.toLowerCase().includes(kw);
  const kwSlugMatch =
    kw.length >= 2 && article.slug.toLowerCase().includes(slugify(kw).split('-')[0] || kw);
  checks.push({
    id: 'kw-slug-desc',
    label: 'Kata Kunci di Slug URL & Meta Deskripsi',
    status: kwInMetaDesc && kwSlugMatch ? 'pass' : kwInMetaDesc || kwSlugMatch ? 'warn' : 'fail',
    detail:
      kwInMetaDesc && kwSlugMatch
        ? 'Slug URL dan Meta Deskripsi selaras dengan kata kunci.'
        : 'Pastikan slug URL dan Meta Deskripsi memuat kata kunci utama.',
    points: kwInMetaDesc && kwSlugMatch ? 8 : kwInMetaDesc || kwSlugMatch ? 4 : 0,
    maxPoints: 8,
  });

  // 6. Content Word Count
  const wcPass = wordCount >= 800;
  const wcWarn = wordCount >= 450 && wordCount < 800;
  checks.push({
    id: 'word-count',
    label: 'Kedalaman Artikel (Min. 800 kata)',
    status: wcPass ? 'pass' : wcWarn ? 'warn' : 'fail',
    detail: `${wordCount} kata terdeteksi (${readingMinutes} menit baca).`,
    points: wcPass ? 12 : wcWarn ? 6 : 0,
    maxPoints: 12,
  });

  // 7. Heading Structure (H2 >= 3)
  const h2Pass = h2Matches.length >= 3;
  const h2Warn = h2Matches.length >= 1 && h2Matches.length < 3;
  checks.push({
    id: 'heading-structure',
    label: 'Struktur Heading H2 & H3',
    status: h2Pass ? 'pass' : h2Warn ? 'warn' : 'fail',
    detail: `${h2Matches.length} bagian H2 dan ${h3Matches.length} subbagian H3.`,
    points: h2Pass ? 10 : h2Warn ? 5 : 0,
    maxPoints: 10,
  });

  // 8. Keyword in Intro
  const kwInIntro = kw.length >= 2 && first120Words.includes(kw);
  checks.push({
    id: 'kw-intro',
    label: 'Kata Kunci di Paragraf Pembuka',
    status: kwInIntro ? 'pass' : 'fail',
    detail: kwInIntro
      ? 'Kata kunci utama hadir pada 120 kata pertama.'
      : 'Tambahkan kata kunci fokus pada paragraf pembuka.',
    points: kwInIntro ? 8 : 0,
    maxPoints: 8,
  });

  // 9. Keyword Density (0.5% - 2.5%)
  const densityOk = keywordDensity >= 0.5 && keywordDensity <= 2.5;
  const densityWarn = keywordDensity > 0 && keywordDensity < 0.5;
  checks.push({
    id: 'kw-density',
    label: 'Kepadatan Kata Kunci (0.5% – 2.5%)',
    status: densityOk ? 'pass' : densityWarn ? 'warn' : 'fail',
    detail: `${keywordDensity}% (${kwOccurrences} kemunculan kata kunci).`,
    points: densityOk ? 8 : densityWarn ? 4 : 0,
    maxPoints: 8,
  });

  // 10. Secondary LSI Keywords usage
  const lsiUsed = article.secondaryKeywords.filter((k) =>
    plainLower.includes(k.trim().toLowerCase())
  ).length;
  const lsiTotal = article.secondaryKeywords.length;
  const lsiPass = lsiTotal >= 3 && lsiUsed >= Math.min(3, lsiTotal);
  checks.push({
    id: 'lsi-keywords',
    label: 'Kata Kunci Sekunder (LSI)',
    status: lsiPass ? 'pass' : lsiUsed >= 1 ? 'warn' : 'fail',
    detail: `${lsiUsed} dari ${lsiTotal} kata kunci LSI terpakai di naskah.`,
    points: lsiPass ? 6 : lsiUsed >= 1 ? 3 : 0,
    maxPoints: 6,
  });

  // 11. Featured Image & Alt Text
  const hasImage = Boolean(article.featuredImageUrl.trim());
  const hasAlt = kw.length >= 2
    ? article.featuredImageAlt.toLowerCase().includes(kw)
    : article.featuredImageAlt.trim().length > 5;
  checks.push({
    id: 'image-alt',
    label: 'Gambar Unggulan & Teks Alt SEO',
    status: hasImage && hasAlt ? 'pass' : hasImage || hasAlt ? 'warn' : 'fail',
    detail:
      hasImage && hasAlt
        ? 'Gambar unggulan & teks alt mengandung kata kunci siap terbit.'
        : 'Lengkapi gambar unggulan dan teks alt deskriptif.',
    points: hasImage && hasAlt ? 6 : hasImage || hasAlt ? 3 : 0,
    maxPoints: 6,
  });

  // 12. Structured Data JSON-LD
  const hasSchema = article.faqJsonLd.trim().includes('schema.org');
  checks.push({
    id: 'schema-jsonld',
    label: 'Schema Markup JSON-LD (Article & FAQ)',
    status: hasSchema ? 'pass' : 'fail',
    detail: hasSchema ? 'Schema Article & FAQPage valid siap disisipkan.' : 'Schema JSON-LD belum dibuat.',
    points: hasSchema ? 5 : 0,
    maxPoints: 5,
  });

  const totalEarned = checks.reduce((acc, c) => acc + c.points, 0);
  const totalMax = checks.reduce((acc, c) => acc + c.maxPoints, 0);
  const score = totalMax > 0 ? Math.round((totalEarned / totalMax) * 100) : 0;

  const failingDescriptions = checks
    .filter((c) => c.status !== 'pass')
    .map((c) => `${c.label}: ${c.detail}`);

  return {
    score,
    wordCount,
    readingMinutes,
    keywordDensity,
    h2Count: h2Matches.length,
    h3Count: h3Matches.length,
    checks,
    failingDescriptions,
  };
}

export interface GenerateBlogHtmlOptions {
  layout: BlogReaderLayoutId;
  includeTitle: boolean;
  includeFeaturedImage: boolean;
  includeExcerpt: boolean;
  includeStyleTag: boolean;
  includeJsonLd: boolean;
  originUrl?: string;
}

function resolveExternalMediaUrl(url: string, originUrl?: string): string {
  const clean = (url || '').trim();
  if (!clean) return '';
  if (/^javascript:/i.test(clean)) return '';
  if (clean.startsWith('http://') || clean.startsWith('https://') || clean.startsWith('data:image/')) {
    return clean;
  }
  if (clean.startsWith('/') && originUrl) {
    return `${originUrl.replace(/\/+$/, '')}${clean}`;
  }
  return clean;
}

function absolutizeRelativeMediaUrlsInHtml(html: string, originUrl?: string): string {
  if (!originUrl) return html;
  const base = originUrl.replace(/\/+$/, '');
  return html.replace(/src="(\/(?:api\/media|src\/assets)\/[^"]+)"/g, (_m, rel) => {
    return `src="${escapeHtmlAttr(`${base}${rel}`)}"`;
  });
}

function extractBodyH2Headings(markdown: string): string[] {
  const matches = markdown.match(/^##\s+(.+)$/gm) || [];
  return matches
    .map((m) => m.replace(/^##\s+/, '').trim())
    .filter((h) => !/faq|pertanyaan yang sering/i.test(h));
}

export function generateCompleteBlogHtml(
  article: ArticleDoc,
  options: GenerateBlogHtmlOptions
): string {
  const origin = options.originUrl || '';
  const bodyRaw = article.contentHtml || markdownToHtml(article.contentMarkdown || '');
  const bodyHtml = absolutizeRelativeMediaUrlsInHtml(bodyRaw, origin);
  const coverUrl = resolveExternalMediaUrl(article.featuredImageUrl, origin);
  const coverAlt = escapeHtmlAttr(article.featuredImageAlt || article.title || 'Gambar sampul artikel');
  const safeTitle = escapeHtmlAttr(article.title || 'Judul Artikel');
  const safeExcerpt = escapeHtmlAttr(article.excerpt || '');
  const safeCategory = escapeHtmlAttr(article.wordpressCategory || 'Artikel');
  const headings = extractBodyH2Headings(article.contentMarkdown || '').slice(0, 6);

  const scopedStyles = options.includeStyleTag
    ? `<style>
  .lp-article{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1e293b;line-height:1.78;max-width:${
    options.layout === 'minimal' ? '64ch' : '780px'
  };margin:0 auto;font-size:16px}
  .lp-article .lp-header{margin-bottom:24px;padding-bottom:18px;border-bottom:1px solid #e2e8f0;${
    options.layout === 'minimal' ? 'text-align:center;' : ''
  }}
  .lp-article .lp-cat{font-size:12px;font-weight:700;color:#0f766e;text-transform:uppercase;letter-spacing:.04em;margin-bottom:8px}
  .lp-article h1.lp-title{font-size:2em;line-height:1.22;font-weight:800;color:#0f172a;margin:0 0 10px}
  .lp-article .lp-excerpt{font-size:1.05em;color:#475569;margin:0;line-height:1.6}
  .lp-article figure.lp-cover,.lp-article figure.article-figure{margin:24px 0;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;background:#f8fafc}
  .lp-article figure.lp-cover img,.lp-article figure.article-figure img{width:100%;height:auto;max-height:460px;object-fit:cover;display:block}
  .lp-article figcaption{padding:10px 14px;font-size:13px;color:#475569;border-top:1px solid #e2e8f0}
  .lp-article h2{font-size:1.45em;font-weight:700;color:#0f172a;margin:28px 0 12px;line-height:1.3}
  .lp-article h3{font-size:1.18em;font-weight:600;color:#1e293b;margin:20px 0 8px}
  .lp-article p{margin:0 0 16px}
  .lp-article ul,.lp-article ol{margin:0 0 16px;padding-left:24px}
  .lp-article li{margin-bottom:6px}
  .lp-article blockquote{margin:20px 0;padding:14px 18px;border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc;color:#334155}
  .lp-article table{width:100%;border-collapse:collapse;margin:20px 0;font-size:14px}
  .lp-article th,.lp-article td{border:1px solid #e2e8f0;padding:10px 12px;text-align:left}
  .lp-article th{background:#f1f5f9;font-weight:700;color:#0f172a}
  .lp-article .lp-toc{margin:20px 0;padding:16px 20px;border:1px solid #e2e8f0;border-radius:12px;background:#f8fafc}
  .lp-article .lp-toc-title{font-weight:700;font-size:14px;margin-bottom:8px;color:#0f172a}
  .lp-article.lp-layout-magazine .lp-body>p:first-of-type::first-letter{float:left;font-size:2.9em;line-height:.88;font-weight:700;margin-right:10px;color:#0f766e}
  .lp-article.lp-layout-magazine blockquote{text-align:center;font-style:italic;background:#f0fdfa;border-color:#99f6e4}
  .lp-article.lp-layout-digest h2{padding:10px 14px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0}
  .lp-article.lp-layout-minimal figure.lp-cover,.lp-article.lp-layout-minimal figure.article-figure{border:none;background:transparent}
  .lp-article.lp-layout-minimal figcaption{border-top:none;text-align:center}
</style>`
    : '';

  const parts: string[] = [];
  if (scopedStyles) parts.push(scopedStyles);

  parts.push(`<article class="lp-article lp-layout-${options.layout}">`);

  if (options.includeTitle || (options.includeExcerpt && safeExcerpt)) {
    parts.push('  <header class="lp-header">');
    if (safeCategory) {
      parts.push(`    <div class="lp-cat">${safeCategory}</div>`);
    }
    if (options.includeTitle && article.title.trim()) {
      parts.push(`    <h1 class="lp-title">${safeTitle}</h1>`);
    }
    if (options.includeExcerpt && safeExcerpt) {
      parts.push(`    <p class="lp-excerpt">${safeExcerpt}</p>`);
    }
    parts.push('  </header>');
  }

  if (options.includeFeaturedImage && coverUrl) {
    parts.push('  <figure class="lp-cover">');
    parts.push(
      `    <img src="${escapeHtmlAttr(coverUrl)}" alt="${coverAlt}" loading="eager" referrerpolicy="no-referrer" />`
    );
    if (article.featuredImageAlt.trim()) {
      parts.push(`    <figcaption>${coverAlt}</figcaption>`);
    }
    parts.push('  </figure>');
  }

  if (options.layout === 'digest' && headings.length >= 2) {
    parts.push('  <div class="lp-toc">');
    parts.push('    <div class="lp-toc-title">Poin Bahasan Artikel</div>');
    parts.push('    <ol>');
    for (const h of headings) {
      parts.push(`      <li>${escapeHtmlAttr(h)}</li>`);
    }
    parts.push('    </ol>');
    parts.push('  </div>');
  }

  parts.push(`  <div class="lp-body">\n${bodyHtml}\n  </div>`);
  parts.push('</article>');

  if (options.includeJsonLd && article.faqJsonLd.trim()) {
    const safeJsonLd = article.faqJsonLd.trim().replace(/<\/script/gi, '<\\/script');
    parts.push(`<script type="application/ld+json">\n${safeJsonLd}\n</script>`);
  }

  return parts.join('\n');
}
