import type { ArticleDoc, SeoAuditResult, SeoCheckItem } from '../types/studio';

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
