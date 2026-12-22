import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MEDIA_DIR = '/tmp/lokapress-media';
fs.mkdirSync(MEDIA_DIR, { recursive: true });

const app = express();
const PORT = Number(process.env.PORT ?? 3000);

app.use(express.json({ limit: '15mb' }));

function cleanEnvString(val?: string): string {
  return (val || '').trim().replace(/^['"]+|['"]+$/g, '').trim();
}

app.get('/api/supabase-public-config', (_req, res) => {
  const rawUrl = cleanEnvString(
    process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  ).replace(/\/+$/, '');
  const anonKey = cleanEnvString(
    process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      process.env.VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY ||
      process.env.SUPABASE_ANON_KEY
  );
  let url = '';
  let issue: '' | 'postgres_uri' | 'invalid_url' = '';
  if (rawUrl) {
    if (/^postgres(ql)?:\/\//i.test(rawUrl)) {
      issue = 'postgres_uri';
    } else {
      try {
        const parsed = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          url = parsed.origin;
        } else {
          issue = 'invalid_url';
        }
      } catch {
        issue = 'invalid_url';
      }
    }
  }
  res.json({ url, anonKey, issue });
});

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi pada environment server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const FREE_TEXT_MODEL_POOL = ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen'] as const;
const modelCooldownUntil = new Map<string, number>();

function isRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { status?: number; name?: string; message?: string };
  if (anyErr.status === 429 || anyErr.name === 'RateLimitError') return true;
  const msg = String(anyErr.message || '');
  return msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('Rate limit exceeded');
}

function formatAiError(err: unknown, fallbackMessage: string): { status: number; message: string } {
  if (isRateLimitError(err)) {
    return {
      status: 429,
      message:
        'Batas kuota permintaan AI gratis untuk hari ini tercapai. Pencarian foto tetap aktif tanpa AI, atau silakan tunggu reset kuota.',
    };
  }
  const anyErr = err as { status?: number; message?: string } | undefined;
  const rawMsg = anyErr?.message || fallbackMessage;
  const singleLine = rawMsg.replace(/\s+/g, ' ').trim();
  const status = typeof anyErr?.status === 'number' && anyErr.status >= 400 ? anyErr.status : 500;
  return {
    status,
    message: singleLine.startsWith('{') ? fallbackMessage : singleLine.slice(0, 260),
  };
}

async function createInteractionWithFallback(
  ai: GoogleGenAI,
  params: Omit<Parameters<GoogleGenAI['interactions']['create']>[0], 'model' | 'stream'>
) {
  const now = Date.now();
  const ordered = [
    ...FREE_TEXT_MODEL_POOL.filter((m) => (modelCooldownUntil.get(m) || 0) <= now),
    ...FREE_TEXT_MODEL_POOL.filter((m) => (modelCooldownUntil.get(m) || 0) > now),
  ];

  let lastError: unknown;
  for (const model of ordered) {
    try {
      return await ai.interactions.create({
        ...params,
        model,
        stream: false,
      });
    } catch (err) {
      lastError = err;
      if (isRateLimitError(err)) {
        modelCooldownUntil.set(model, Date.now() + 10 * 60 * 1000);
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isSafeMediaUrl(url: string): boolean {
  const clean = url.trim();
  return (
    clean.startsWith('/api/media/') ||
    clean.startsWith('/src/assets/') ||
    clean.startsWith('/assets/') ||
    /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(clean) ||
    /^https?:\/\/[^\s<>"]+$/i.test(clean)
  );
}

function parseMarkdownImageLine(line: string): { alt: string; url: string } | null {
  if (!line.startsWith('![')) return null;
  const closeBracket = line.indexOf('](');
  if (closeBracket === -1 || !line.endsWith(')')) return null;
  const alt = line.slice(2, closeBracket);
  let inner = line.slice(closeBracket + 2, -1).trim();
  const quotedTitle = inner.match(/^(.+?)\s+"[^"]*"\s*$/);
  if (quotedTitle) {
    inner = quotedTitle[1].trim();
  }
  if (inner.startsWith('<') && inner.endsWith('>')) {
    inner = inner.slice(1, -1).trim();
  }
  if (!inner || /\s/.test(inner)) return null;
  return { alt, url: inner };
}

function markdownToHtml(md: string): string {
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
        /!\[([^\]]*)\]\((https?:\/\/[^\s)]+|\/(?:api\/media|src\/assets|assets)\/[^\s)]+)\)/g,
        (_m, alt, url) =>
          isSafeMediaUrl(url)
            ? `<img src="${escapeHtmlAttr(url)}" alt="${escapeHtmlAttr(alt || 'Ilustrasi artikel')}" referrerpolicy="no-referrer" loading="lazy" />`
            : _m
      )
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

    const parsedImg = parseMarkdownImageLine(line);
    if (parsedImg && isSafeMediaUrl(parsedImg.url)) {
      closeLists();
      const altText = parsedImg.alt.trim() || 'Ilustrasi artikel';
      const srcUrl = parsedImg.url.trim();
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

function buildFaqAndArticleJsonLd(params: {
  title: string;
  description: string;
  imageUrl?: string;
  faqItems?: Array<{ question: string; answer: string }>;
}): string {
  const schemas: unknown[] = [
    {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: params.title,
      description: params.description,
      ...(params.imageUrl && params.imageUrl.startsWith('http') ? { image: [params.imageUrl] } : {}),
    },
  ];
  if (params.faqItems && params.faqItems.length > 0) {
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: params.faqItems.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    });
  }
  return JSON.stringify(schemas, null, 2);
}

// 1. AI Keyword & SERP Research using Google Search Grounding
app.post('/api/ai/research', async (req, res) => {
  try {
    const { topic, language = 'id', niche = '' } = req.body as {
      topic?: string;
      language?: 'id' | 'en';
      niche?: string;
    };
    if (!topic || !topic.trim()) {
      return res.status(400).json({ error: 'Topik riset wajib diisi.' });
    }

    const ai = getGeminiClient();
    const langLabel = language === 'en' ? 'English' : 'Bahasa Indonesia';

    const groundedInteraction = await createInteractionWithFallback(ai, {
      input: `Lakukan riset SEO mendalam untuk topik: "${topic.trim()}" ${niche ? `(niche: ${niche})` : ''} dalam bahasa ${langLabel}.
Cari tren pencarian terbaru, search intent utama, pertanyaan yang sering dicari pengguna, serta sudut pandang artikel yang berpeluang tinggi masuk halaman 1 Google.
Berikan ringkasan analitis yang padat dan faktual.`,
      tools: [{ type: 'google_search' }],
      store: false,
    });

    const sources: Array<{ url: string; title?: string }> = [];
    const seenUrls = new Set<string>();
    for (const step of groundedInteraction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && !seenUrls.has(ann.url)) {
                seenUrls.add(ann.url);
                sources.push({ url: ann.url, title: ann.title });
              }
            }
          }
        }
      }
    }

    const researchNotes = groundedInteraction.output_text ?? '';

    const structuredInteraction = await createInteractionWithFallback(ai, {
      input: `Berdasarkan hasil riset berikut untuk topik "${topic.trim()}":\n\n${researchNotes}\n\nEkstrak strategi kata kunci SEO terstruktur dalam bahasa ${langLabel}.`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            primaryKeyword: { type: 'string', description: 'Kata kunci fokus paling potensial (2-5 kata).' },
            searchIntent: { type: 'string', description: 'Intent pencarian: Informasional, Komersial, Transaksional, atau Navigasional.' },
            secondaryKeywords: {
              type: 'array',
              items: { type: 'string' },
              description: '8 kata kunci LSI dan long-tail relevan.',
            },
            recommendedAngles: {
              type: 'array',
              items: { type: 'string' },
              description: '4 ide judul / sudut pandang artikel ber-CTR tinggi.',
            },
            peopleAlsoAsk: {
              type: 'array',
              items: { type: 'string' },
              description: '4 pertanyaan FAQ yang paling relevan.',
            },
            summary: { type: 'string', description: 'Ringkasan strategi konten singkat 2-3 kalimat.' },
          },
          required: [
            'primaryKeyword',
            'searchIntent',
            'secondaryKeywords',
            'recommendedAngles',
            'peopleAlsoAsk',
            'summary',
          ],
        },
      },
    });

    const parsed = JSON.parse(structuredInteraction.output_text || '{}');
    return res.json({
      ...parsed,
      sources,
    });
  } catch (error) {
    const formatted = formatAiError(error, 'Gagal melakukan riset kata kunci AI.');
    console.error('Research AI error:', formatted.message);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

// 2. AI Full SEO Article + Multi-Channel Social & Pinterest Derivative Generator
app.post('/api/ai/generate-article', async (req, res) => {
  try {
    const {
      topic,
      focusKeyword,
      secondaryKeywords = [],
      language = 'id',
      tone = 'Editorial Informatif',
      targetWordCount = 1000,
      articleTemplate = 'editorial',
      brandVoice = '',
      researchSummary = '',
    } = req.body as {
      topic?: string;
      focusKeyword?: string;
      secondaryKeywords?: string[];
      language?: 'id' | 'en';
      tone?: string;
      targetWordCount?: number;
      articleTemplate?: 'editorial' | 'howto' | 'listicle' | 'comparison';
      brandVoice?: string;
      researchSummary?: string;
    };

    if (!topic || !topic.trim()) {
      return res.status(400).json({ error: 'Topik atau judul artikel wajib diisi.' });
    }

    const ai = getGeminiClient();
    const langName = language === 'en' ? 'English' : 'Bahasa Indonesia';
    const kw = (focusKeyword || topic).trim();

    const templateGuides: Record<string, string> = {
      editorial:
        'Template Editorial Majalah: Gunakan narasi pembuka yang kuat dan memikat, sertakan 4-5 bagian H2 dengan ritme paragraf pendek (2-4 kalimat), tambahkan minimal 2 kutipan sorotan (> **Sorotan Penting:** ...) agar pembaca tidak bosan, daftar poin praktis, dan FAQ penutup.',
      howto:
        'Template Panduan Langkah Praktis: Mulai dengan bagian ringkasan persiapan/kebutuhan, susun bagian utama sebagai langkah bernomor yang jelas (## Langkah 1: ..., ## Langkah 2: ..., dst), sisipkan blok > **Tips Praktis:** ... di sela langkah, daftar cek ringkas, dan FAQ.',
      listicle:
        'Template Listicle Visual: Gunakan 5-6 subjudul H2 bernomor yang menarik perhatian (## 1. ..., ## 2. ..., dst). Di setiap poin berikan penjelasan singkat yang tajam, poin kelebihan/cara penerapan, serta satu kutipan ringkas (> **Intisari:** ...) sebelum penutup dan FAQ.',
      comparison:
        'Template Studi Kasus & Tabel Perbandingan: Buka dengan konteks masalah nyata, sajikan analisis opsi/strategi dalam beberapa H2, wajib sertakan minimal 1 tabel Markdown perbandingan yang rapi (| Aspek | Opsi Utama | Alternatif | ...), rekomendasi praktis, dan FAQ.',
    };
    const templateInstruction = templateGuides[articleTemplate] || templateGuides.editorial;

    const prompt = `Buat artikel blog SEO lengkap yang menarik dibaca (tidak membosankan, ritme visual nyaman dipindai) dan siap terbit di WordPress sekaligus materi distribusi media sosial dan Pinterest.

Topik: ${topic.trim()}
Kata Kunci Utama (Focus Keyword): ${kw}
Kata Kunci Sekunder (LSI): ${secondaryKeywords.length ? secondaryKeywords.join(', ') : 'Pilih 6-8 kata kunci LSI alami yang relevan'}
Bahasa: ${langName}
Gaya Penulisan / Tone: ${tone}
Target Panjang Artikel: sekitar ${targetWordCount} kata
${templateInstruction}
${brandVoice ? `Karakter Brand: ${brandVoice}` : ''}
${researchSummary ? `Konteks Riset: ${researchSummary}` : ''}

Instruksi Wajib SEO:
1. metaTitle: 50-60 karakter dan wajib memuat kata kunci utama di awal/tengah.
2. metaDescription: 135-155 karakter, persuasif, mengandung kata kunci utama.
3. slug: format kebab-case bersih mengandung kata kunci utama.
4. contentMarkdown:
   - Mulai dengan paragraf pembuka kuat yang memuat kata kunci utama pada 100 kata pertama.
   - Gunakan struktur H2 (##) minimal 4 bagian dan beberapa H3 (###) untuk kedalaman topik.
   - Jaga paragraf tetap ringkas (maksimal 3-4 kalimat per paragraf), selingi dengan blockquote (>), bullet list, atau tabel Markdown sesuai template agar pembaca tidak cepat lelah.
   - Akhiri dengan bagian "## Pertanyaan yang Sering Diajukan (FAQ)" berisi 3-4 pertanyaan & jawaban ringkas.
   - Jaga kepadatan kata kunci utama secara natural sekitar 1%-1.8% (jangan keyword stuffing).
   - Jangan menyisipkan tag/URL gambar palsu di contentMarkdown (foto akan disematkan terpisah oleh sistem).
5. faqItems: 3-4 item pertanyaan & jawaban yang selaras dengan FAQ artikel untuk Schema JSON-LD.
6. pinterestPin: Judul pin menarik (maks 95 karakter), deskripsi SEO Pinterest dengan 3-5 hashtag, nama papan (boardName) yang cocok, serta overlayHeadline pendek (4-7 kata) untuk desain gambar Pin vertikal.
7. socialCaptions: Caption native untuk Instagram (dengan hashtag), X/Twitter (ringkas & hook tajam maks 260 karakter + placeholder link), LinkedIn (analitis profesional), dan Facebook (komunikatif).`;

    const interaction = await createInteractionWithFallback(ai, {
      input: prompt,
      system_instruction:
        'Anda adalah Senior SEO Content Strategist dan Editor Senior. Hasilkan tulisan yang natural, terstruktur rapi, bebas pengulangan klise AI, dan sepenuhnya patuh pada skema JSON.',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            slug: { type: 'string' },
            focusKeyword: { type: 'string' },
            secondaryKeywords: { type: 'array', items: { type: 'string' } },
            metaTitle: { type: 'string' },
            metaDescription: { type: 'string' },
            excerpt: { type: 'string' },
            contentMarkdown: { type: 'string' },
            featuredImageAlt: { type: 'string' },
            wordpressCategory: { type: 'string' },
            wordpressTags: { type: 'array', items: { type: 'string' } },
            faqItems: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  question: { type: 'string' },
                  answer: { type: 'string' },
                },
                required: ['question', 'answer'],
              },
            },
            socialCaptions: {
              type: 'object',
              properties: {
                instagram: { type: 'string' },
                twitter: { type: 'string' },
                linkedin: { type: 'string' },
                facebook: { type: 'string' },
              },
              required: ['instagram', 'twitter', 'linkedin', 'facebook'],
            },
            pinterestPin: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                description: { type: 'string' },
                boardName: { type: 'string' },
                overlayHeadline: { type: 'string' },
              },
              required: ['title', 'description', 'boardName', 'overlayHeadline'],
            },
          },
          required: [
            'title',
            'slug',
            'focusKeyword',
            'secondaryKeywords',
            'metaTitle',
            'metaDescription',
            'excerpt',
            'contentMarkdown',
            'featuredImageAlt',
            'wordpressCategory',
            'wordpressTags',
            'faqItems',
            'socialCaptions',
            'pinterestPin',
          ],
        },
      },
    });

    const data = JSON.parse(interaction.output_text || '{}');
    const contentHtml = markdownToHtml(data.contentMarkdown || '');
    const faqJsonLd = buildFaqAndArticleJsonLd({
      title: data.metaTitle || data.title || topic,
      description: data.metaDescription || data.excerpt || '',
      faqItems: data.faqItems || [],
    });

    return res.json({
      ...data,
      contentHtml,
      faqJsonLd,
    });
  } catch (error) {
    const formatted = formatAiError(error, 'Gagal membuat artikel dengan AI.');
    console.error('Generate article error:', formatted.message);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

// 3. AI SEO Auto-Optimizer
app.post('/api/ai/optimize-seo', async (req, res) => {
  try {
    const {
      title,
      slug,
      focusKeyword,
      metaTitle,
      metaDescription,
      contentMarkdown,
      featuredImageAlt,
      failingChecks = [],
      language = 'id',
    } = req.body;

    if (!contentMarkdown && !title) {
      return res.status(400).json({ error: 'Konten artikel dibutuhkan untuk optimasi SEO.' });
    }

    const ai = getGeminiClient();
    const langName = language === 'en' ? 'English' : 'Bahasa Indonesia';

    const interaction = await createInteractionWithFallback(ai, {
      input: `Perbaiki dan optimalkan metadata serta bagian artikel berikut dalam bahasa ${langName} agar lolos seluruh audit SEO berikut yang masih gagal:
Daftar perbaikan wajib:
${(failingChecks as string[]).map((c, idx) => `${idx + 1}. ${c}`).join('\n')}

Data saat ini:
- Judul: ${title}
- Slug: ${slug}
- Focus Keyword: ${focusKeyword}
- Meta Title: ${metaTitle}
- Meta Description: ${metaDescription}
- Image Alt: ${featuredImageAlt}
- Konten Markdown:
${contentMarkdown}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            metaTitle: { type: 'string', description: '50-60 karakter mengandung focus keyword.' },
            metaDescription: { type: 'string', description: '135-155 karakter mengandung focus keyword.' },
            slug: { type: 'string', description: 'kebab-case singkat mengandung focus keyword.' },
            featuredImageAlt: { type: 'string', description: 'Alt text deskriptif mengandung focus keyword.' },
            contentMarkdown: { type: 'string', description: 'Artikel Markdown lengkap yang sudah dioptimasi struktur H2/H3, paragraf awal, dan kepadatan kata kunci.' },
          },
          required: ['metaTitle', 'metaDescription', 'slug', 'featuredImageAlt', 'contentMarkdown'],
        },
      },
    });

    const optimized = JSON.parse(interaction.output_text || '{}');
    return res.json({
      ...optimized,
      contentHtml: markdownToHtml(optimized.contentMarkdown || contentMarkdown),
    });
  } catch (error) {
    const formatted = formatAiError(error, 'Gagal mengoptimasi SEO artikel.');
    console.error('Optimize SEO error:', formatted.message);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

interface ContentPhotoCandidate {
  url: string;
  proxyUrl?: string;
  title: string;
  width: number;
  height: number;
  orientation: 'landscape' | 'portrait';
  credit: string;
  source: 'wp-photos' | 'wikimedia' | 'wikipedia' | 'pexels';
}

interface RawPhotoCandidate {
  sourceUrl: string;
  title: string;
  width: number;
  height: number;
  credit: string;
  source: 'wp-photos' | 'wikimedia' | 'wikipedia' | 'pexels';
}

async function fetchWordPressPhotoDirectoryCandidates(
  searchQuery: string,
  perPage = 6
): Promise<RawPhotoCandidate[]> {
  const url = new URL('https://wordpress.org/photos/wp-json/wp/v2/photos');
  url.searchParams.set('search', searchQuery);
  url.searchParams.set('per_page', String(perPage));
  url.searchParams.set('_embed', '1');

  const resp = await fetch(url.toString(), {
    headers: { 'User-Agent': 'LokaPressStudio/1.0 (https://lokapress.local)' },
    signal: AbortSignal.timeout(5500),
  });
  if (!resp.ok) return [];
  const data = (await resp.json()) as Array<{
    title?: { rendered?: string };
    content?: { rendered?: string };
    _embedded?: {
      'wp:featuredmedia'?: Array<{
        alt_text?: string;
        source_url?: string;
        media_details?: {
          width?: number;
          height?: number;
          sizes?: {
            large?: { source_url?: string; width?: number; height?: number };
            medium_large?: { source_url?: string; width?: number; height?: number };
            full?: { source_url?: string; width?: number; height?: number };
          };
        };
      }>;
    };
  }>;

  const results: RawPhotoCandidate[] = [];
  for (const item of data || []) {
    const media = item._embedded?.['wp:featuredmedia']?.[0];
    if (!media) continue;
    const picked =
      media.media_details?.sizes?.large ||
      media.media_details?.sizes?.medium_large ||
      media.media_details?.sizes?.full;
    const srcUrl = picked?.source_url || media.source_url;
    if (!srcUrl) continue;

    const rawDesc = (media.alt_text || item.content?.rendered || item.title?.rendered || searchQuery)
      .replace(/<[^>]+>/g, ' ')
      .replace(/&[a-z#0-9]+;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 90);

    results.push({
      sourceUrl: srcUrl,
      title: rawDesc || searchQuery,
      width: picked?.width || media.media_details?.width || 1024,
      height: picked?.height || media.media_details?.height || 768,
      credit: 'WordPress Photo Directory (CC0)',
      source: 'wp-photos',
    });
  }
  return results;
}

async function fetchPexelsCandidates(searchQuery: string, perPage = 6): Promise<RawPhotoCandidate[]> {
  const apiKey = process.env.PEXELS_API_KEY;
  if (!apiKey || apiKey === 'MY_PEXELS_API_KEY') {
    return [];
  }
  const url = new URL('https://api.pexels.com/v1/search');
  url.searchParams.set('query', searchQuery);
  url.searchParams.set('per_page', String(perPage));
  const resp = await fetch(url.toString(), {
    headers: {
      Authorization: apiKey,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(5000),
  });
  if (!resp.ok) return [];
  const data = (await resp.json()) as {
    photos?: Array<{
      width?: number;
      height?: number;
      photographer?: string;
      alt?: string;
      src?: {
        large2x?: string;
        large?: string;
        medium?: string;
      };
    }>;
  };
  const results: RawPhotoCandidate[] = [];
  for (const photo of data.photos || []) {
    const srcUrl = photo.src?.large2x || photo.src?.large || photo.src?.medium;
    if (!srcUrl) continue;
    results.push({
      sourceUrl: srcUrl,
      title: (photo.alt || searchQuery).trim(),
      width: photo.width || 1200,
      height: photo.height || 800,
      credit: `Pexels · ${photo.photographer || 'Kontributor'}`,
      source: 'pexels',
    });
  }
  return results;
}

async function fetchWikipediaPageImageCandidates(searchQuery: string): Promise<RawPhotoCandidate[]> {
  const apiUrl = new URL('https://en.wikipedia.org/w/api.php');
  apiUrl.searchParams.set('action', 'query');
  apiUrl.searchParams.set('generator', 'search');
  apiUrl.searchParams.set('gsrsearch', searchQuery);
  apiUrl.searchParams.set('gsrlimit', '5');
  apiUrl.searchParams.set('prop', 'pageimages');
  apiUrl.searchParams.set('piprop', 'thumbnail');
  apiUrl.searchParams.set('pithumbsize', '1200');
  apiUrl.searchParams.set('format', 'json');

  const resp = await fetch(apiUrl.toString(), {
    headers: { 'User-Agent': 'LokaPressStudio/1.0 (https://lokapress.local)' },
    signal: AbortSignal.timeout(5000),
  });
  if (!resp.ok) return [];
  const data = (await resp.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          title?: string;
          thumbnail?: { source?: string; width?: number; height?: number };
        }
      >;
    };
  };

  const results: RawPhotoCandidate[] = [];
  for (const page of Object.values(data.query?.pages || {})) {
    const thumb = page.thumbnail;
    if (!thumb?.source) continue;
    if ((thumb.width || 0) < 480 || (thumb.height || 0) < 340) continue;
    const cleanThumbUrl = thumb.source.split('?')[0];
    results.push({
      sourceUrl: cleanThumbUrl,
      title: page.title || searchQuery,
      width: thumb.width || 1200,
      height: thumb.height || 800,
      credit: 'Wikipedia Commons',
      source: 'wikipedia',
    });
  }
  return results;
}

async function fetchWikimediaCandidates(searchQuery: string): Promise<RawPhotoCandidate[]> {
  const apiUrl = new URL('https://commons.wikimedia.org/w/api.php');
  apiUrl.searchParams.set('action', 'query');
  apiUrl.searchParams.set('generator', 'search');
  apiUrl.searchParams.set('gsrnamespace', '6');
  apiUrl.searchParams.set('gsrsearch', searchQuery);
  apiUrl.searchParams.set('gsrlimit', '6');
  apiUrl.searchParams.set('prop', 'imageinfo');
  apiUrl.searchParams.set('iiprop', 'url|mime|size|extmetadata');
  apiUrl.searchParams.set('format', 'json');

  const resp = await fetch(apiUrl.toString(), {
    headers: { 'User-Agent': 'LokaPressStudio/1.0 (https://lokapress.local)' },
    signal: AbortSignal.timeout(5000),
  });
  if (!resp.ok) return [];
  const data = (await resp.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          title?: string;
          imageinfo?: Array<{
            url?: string;
            mime?: string;
            size?: number;
            width?: number;
            height?: number;
            extmetadata?: { Artist?: { value?: string } };
          }>;
        }
      >;
    };
  };

  const results: RawPhotoCandidate[] = [];

  for (const page of Object.values(data.query?.pages || {})) {
    const info = page.imageinfo?.[0];
    if (!info?.url) continue;
    const mime = info.mime || '';
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) continue;
    if ((info.size || 0) > 4_000_000) continue;
    if ((info.width || 0) < 480 || (info.height || 0) < 340) continue;
    const lowerTitle = (page.title || '').toLowerCase();
    if (
      lowerTitle.includes('logo') ||
      lowerTitle.includes('icon') ||
      lowerTitle.includes('diagram') ||
      lowerTitle.includes('chart') ||
      lowerTitle.includes('map')
    ) {
      continue;
    }
    const rawArtist = info.extmetadata?.Artist?.value || 'Wikimedia Commons';
    const cleanArtist = rawArtist.replace(/<[^>]+>/g, '').trim().slice(0, 60) || 'Wikimedia Commons';
    results.push({
      sourceUrl: info.url,
      title: (page.title || '').replace(/^File:/, '').replace(/\.[^.]+$/, '').replace(/_/g, ' '),
      width: info.width || 1200,
      height: info.height || 800,
      credit: cleanArtist,
      source: 'wikimedia',
    });
  }
  return results;
}

const ID_TO_EN_VISUAL_TERMS: Record<string, string> = {
  kopi: 'coffee',
  kafe: 'cafe',
  kedai: 'cafe',
  barista: 'barista',
  espresso: 'espresso',
  latte: 'latte',
  kuliner: 'food',
  makanan: 'food',
  masakan: 'cooking',
  resep: 'kitchen',
  restoran: 'restaurant',
  roti: 'bakery',
  kue: 'pastry',
  teh: 'tea',
  interior: 'interior',
  eksterior: 'architecture',
  desain: 'design',
  dekorasi: 'decor',
  furnitur: 'furniture',
  kayu: 'wood',
  meja: 'table',
  kursi: 'chair',
  pencahayaan: 'lighting',
  lampu: 'lamp',
  rumah: 'home',
  kamar: 'bedroom',
  dapur: 'kitchen',
  taman: 'garden',
  tanaman: 'plants',
  bunga: 'flowers',
  alam: 'nature',
  hutan: 'forest',
  gunung: 'mountain',
  pantai: 'beach',
  laut: 'ocean',
  wisata: 'travel',
  liburan: 'vacation',
  hotel: 'hotel',
  kota: 'city',
  jalan: 'street',
  bisnis: 'business',
  usaha: 'startup',
  kantor: 'office',
  kerja: 'workspace',
  produktivitas: 'desk',
  strategi: 'planning',
  pemasaran: 'marketing',
  penjualan: 'retail',
  toko: 'shop',
  produk: 'product',
  keuangan: 'finance',
  investasi: 'finance',
  uang: 'finance',
  teknologi: 'technology',
  komputer: 'computer',
  laptop: 'laptop',
  ponsel: 'smartphone',
  aplikasi: 'smartphone',
  internet: 'laptop',
  fotografi: 'photography',
  kamera: 'camera',
  foto: 'photography',
  buku: 'books',
  baca: 'reading',
  belajar: 'study',
  sekolah: 'education',
  kampus: 'university',
  kesehatan: 'wellness',
  sehat: 'healthy',
  olahraga: 'fitness',
  lari: 'running',
  tidur: 'sleep',
  kecantikan: 'skincare',
  wajah: 'beauty',
  mode: 'fashion',
  baju: 'clothing',
  pakaian: 'fashion',
  keluarga: 'family',
  anak: 'children',
  kucing: 'cat',
  anjing: 'dog',
  mobil: 'car',
  motor: 'motorcycle',
  sepeda: 'bicycle',
  seni: 'art',
  lukisan: 'painting',
  musik: 'music',
};

const STOPWORDS_ID_EN = new Set([
  'dan', 'atau', 'yang', 'untuk', 'dengan', 'dalam', 'pada', 'dari', 'ke', 'di', 'ini', 'itu',
  'adalah', 'cara', 'tips', 'trik', 'panduan', 'lengkap', 'terbaik', 'modern', 'nyaman',
  'menarik', 'mudah', 'praktis', 'strategi', 'merancang', 'membuat', 'membangun', 'meningkatkan',
  'the', 'and', 'for', 'with', 'how', 'to', 'best', 'guide', 'tips', 'step', 'langkah',
  'bagian', 'pilihan', 'area', 'contoh', 'studi', 'kasus', 'tentang', 'agar', 'lebih', 'di',
  '2025', '2026', '2027',
]);

function buildVisualPhotoPlan(params: {
  subject: string;
  focusKeyword: string;
  sections: string[];
  language: 'id' | 'en';
}): {
  searchQueries: string[];
  imageAlt: string;
  pinHeadline: string;
  suggestedPalette: 'teal' | 'slate' | 'linen' | 'terracotta' | 'forest';
} {
  const translatePhraseToVisualTerms = (phrase: string): string[] => {
    const cleaned = phrase
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !STOPWORDS_ID_EN.has(w));
    const mapped: string[] = [];
    for (const word of cleaned) {
      const en = ID_TO_EN_VISUAL_TERMS[word];
      if (en) {
        mapped.push(en);
      } else if (!ID_TO_EN_VISUAL_TERMS[word] && /^[a-z]+$/.test(word) && word.length >= 4) {
        mapped.push(word);
      }
    }
    return Array.from(new Set(mapped));
  };

  const querySet = new Set<string>();
  const primaryTerms = translatePhraseToVisualTerms(`${params.focusKeyword} ${params.subject}`);
  if (primaryTerms.length >= 2) {
    querySet.add(`${primaryTerms[0]} ${primaryTerms[1]}`);
  }
  if (primaryTerms.length >= 1) {
    querySet.add(primaryTerms[0]);
  }
  for (const sec of params.sections) {
    const secTerms = translatePhraseToVisualTerms(sec);
    if (secTerms.length >= 2) {
      querySet.add(`${secTerms[0]} ${secTerms[1]}`);
    } else if (secTerms.length === 1) {
      querySet.add(secTerms[0]);
    }
  }
  for (const term of primaryTerms) {
    if (querySet.size >= 4) break;
    querySet.add(term);
  }
  if (querySet.size === 0) {
    querySet.add(params.focusKeyword || params.subject);
    querySet.add('workspace');
  }

  const queries = Array.from(querySet).slice(0, 4);
  const kwClean = (params.focusKeyword || params.subject).trim();
  const imageAlt =
    params.language === 'en'
      ? `Editorial visual guide for ${kwClean}`
      : `Ilustrasi foto ${kwClean}`;
  const pinHeadline = params.subject.split(/\s+/).slice(0, 6).join(' ');

  const joined = primaryTerms.join(' ');
  const suggestedPalette: 'teal' | 'slate' | 'linen' | 'terracotta' | 'forest' =
    /coffee|cafe|food|wood|bakery|cooking/.test(joined)
      ? 'linen'
      : /nature|forest|plants|garden/.test(joined)
        ? 'forest'
        : /fashion|skincare|beauty|terracotta/.test(joined)
          ? 'terracotta'
          : /office|tech|business|laptop|finance/.test(joined)
            ? 'slate'
            : 'teal';

  return { searchQueries: queries, imageAlt, pinHeadline, suggestedPalette };
}

// 3b. Free Keyless Content-Matched Multi-Photo Finder (CC0 Photo Directory + Wikimedia/Wikipedia + local cache)
app.post('/api/ai/content-photos', async (req, res) => {
  try {
    const {
      title = '',
      focusKeyword = '',
      topic = '',
      language = 'id',
      sections = [],
      count = 6,
    } = req.body as {
      title?: string;
      focusKeyword?: string;
      topic?: string;
      language?: 'id' | 'en';
      sections?: string[];
      count?: number;
    };

    const subject = (title || focusKeyword || topic).trim();
    if (!subject) {
      return res.status(400).json({ error: 'Judul atau topik artikel dibutuhkan untuk mencarikan foto.' });
    }

    const sectionList = Array.isArray(sections)
      ? sections.map((s) => String(s).trim()).filter(Boolean).slice(0, 4)
      : [];
    const targetCount = Math.min(Math.max(Number(count) || 6, 3), 8);
    const hasPexelsKey = Boolean(
      process.env.PEXELS_API_KEY && process.env.PEXELS_API_KEY !== 'MY_PEXELS_API_KEY'
    );

    // Deterministic query planning — uses ZERO Gemini quota so photo search never triggers 429
    const plan = buildVisualPhotoPlan({
      subject,
      focusKeyword: focusKeyword || subject,
      sections: sectionList,
      language,
    });
    const queries = plan.searchQueries;

    const rawCandidates: RawPhotoCandidate[] = [];
    const seenUrls = new Set<string>();
    const addCandidates = (items: RawPhotoCandidate[]) => {
      for (const item of items) {
        if (!seenUrls.has(item.sourceUrl)) {
          seenUrls.add(item.sourceUrl);
          rawCandidates.push(item);
        }
      }
    };

    // Fetch keyless CC0 WordPress Photo Directory + optional Pexels first across queries
    const primaryBatches = await Promise.all(
      queries.map(async (q) => {
        const [wpPhotos, pexels] = await Promise.all([
          fetchWordPressPhotoDirectoryCandidates(q, 4).catch(() => []),
          hasPexelsKey ? fetchPexelsCandidates(q, 3).catch(() => []) : Promise.resolve([]),
        ]);
        return [...pexels, ...wpPhotos];
      })
    );
    for (const batch of primaryBatches) {
      addCandidates(batch);
    }

    // Supplement with Wikimedia Commons & Wikipedia if more variety is needed
    if (rawCandidates.length < targetCount + 2) {
      for (const q of queries.slice(0, 2)) {
        const [wikiPages, wikiMedia] = await Promise.all([
          fetchWikipediaPageImageCandidates(q).catch(() => []),
          fetchWikimediaCandidates(q).catch(() => []),
        ]);
        addCandidates(wikiPages);
        addCandidates(wikiMedia);
        if (rawCandidates.length >= targetCount * 2) break;
      }
    }

    // Download and cache selected candidates concurrently with timeout
    const candidateSlice = rawCandidates.slice(0, targetCount + 4);
    const settled = await Promise.all(
      candidateSlice.map(async (cand): Promise<ContentPhotoCandidate | null> => {
        try {
          const imgResp = await fetch(cand.sourceUrl, {
            headers: { 'User-Agent': 'LokaPressStudio/1.0 (https://lokapress.local)' },
            signal: AbortSignal.timeout(5000),
          });
          if (!imgResp.ok) return null;
          const cType = imgResp.headers.get('content-type') || '';
          if (!cType.startsWith('image/')) return null;
          const arrayBuf = await imgResp.arrayBuffer();
          if (arrayBuf.byteLength < 6000 || arrayBuf.byteLength > 4_800_000) return null;

          const ext = cType.includes('png') ? 'png' : cType.includes('webp') ? 'webp' : 'jpg';
          const filename = `photo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
          fs.writeFileSync(path.join(MEDIA_DIR, filename), Buffer.from(arrayBuf));

          const resolvedPublicUrl =
            imgResp.url && /^https?:\/\//i.test(imgResp.url) ? imgResp.url : cand.sourceUrl;

          return {
            url: resolvedPublicUrl,
            proxyUrl: `/api/media/${filename}`,
            title: cand.title,
            width: cand.width,
            height: cand.height,
            orientation: cand.height > cand.width ? 'portrait' : 'landscape',
            credit: cand.credit,
            source: cand.source,
          };
        } catch {
          return null;
        }
      })
    );

    const photos = settled.filter((p): p is ContentPhotoCandidate => p !== null).slice(0, targetCount);

    return res.json({
      photos,
      imageAlt: plan.imageAlt || subject,
      pinHeadline: plan.pinHeadline || subject,
      suggestedPalette: plan.suggestedPalette || 'slate',
      queries,
      provider: 'open-photo',
    });
  } catch (error) {
    console.error('Content photos error:', error);
    const message = error instanceof Error ? error.message : 'Gagal mencarikan foto sesuai konten.';
    return res.status(500).json({ error: message });
  }
});

// 4. Real Channel Connection Tester (WordPress, Pinterest, Webhook, Social)
app.post('/api/channels/test', async (req, res) => {
  try {
    const { platform, endpointUrl = '', username = '', credentialToken = '' } = req.body as {
      platform: string;
      endpointUrl?: string;
      username?: string;
      credentialToken?: string;
    };

    if (platform === 'wordpress') {
      const base = endpointUrl.replace(/\/+$/, '');
      if (!base.startsWith('http')) {
        return res.status(400).json({ ok: false, error: 'URL WordPress harus diawali http:// atau https://' });
      }
      const basicAuth = Buffer.from(`${username}:${credentialToken}`).toString('base64');
      const userRes = await fetch(`${base}/wp-json/wp/v2/users/me`, {
        headers: {
          Authorization: `Basic ${basicAuth}`,
          Accept: 'application/json',
        },
      });
      if (!userRes.ok) {
        const errBody = await userRes.text();
        return res.status(400).json({
          ok: false,
          error: `WordPress API menolak koneksi (${userRes.status}): ${errBody.slice(0, 180)}`,
        });
      }
      const wpUser = (await userRes.json()) as { name?: string; slug?: string };
      let categories: Array<{ id: number; name: string }> = [];
      try {
        const catRes = await fetch(`${base}/wp-json/wp/v2/categories?per_page=20`, {
          headers: { Authorization: `Basic ${basicAuth}` },
        });
        if (catRes.ok) {
          categories = (await catRes.json()) as Array<{ id: number; name: string }>;
        }
      } catch {
        // Ignore category fetch error if user connected
      }
      return res.json({
        ok: true,
        accountName: wpUser.name || wpUser.slug || username,
        categories: categories.map((c) => ({ id: c.id, name: c.name })),
      });
    }

    if (platform === 'pinterest') {
      if (endpointUrl && endpointUrl.startsWith('http') && !endpointUrl.includes('api.pinterest.com')) {
        // Webhook mode for Pinterest automation
        const pingRes = await fetch(endpointUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(credentialToken ? { Authorization: `Bearer ${credentialToken}` } : {}),
          },
          body: JSON.stringify({ event: 'lokapress.pinterest.test', timestamp: new Date().toISOString() }),
        });
        if (!pingRes.ok) {
          return res.status(400).json({ ok: false, error: `Webhook Pinterest gagal (${pingRes.status})` });
        }
        return res.json({ ok: true, accountName: 'Pinterest Webhook Relay', boards: [] });
      }

      if (!credentialToken) {
        return res.status(400).json({ ok: false, error: 'Access Token Pinterest API v5 atau URL Webhook wajib diisi.' });
      }
      const boardsRes = await fetch('https://api.pinterest.com/v5/boards?page_size=25', {
        headers: {
          Authorization: `Bearer ${credentialToken}`,
          Accept: 'application/json',
        },
      });
      if (!boardsRes.ok) {
        const errBody = await boardsRes.text();
        return res.status(400).json({
          ok: false,
          error: `Pinterest API v5 menolak token (${boardsRes.status}): ${errBody.slice(0, 180)}`,
        });
      }
      const boardsData = (await boardsRes.json()) as { items?: Array<{ id: string; name: string }> };
      return res.json({
        ok: true,
        accountName: 'Pinterest API v5',
        boards: (boardsData.items || []).map((b) => ({ id: b.id, name: b.name })),
      });
    }

    // Webhook or Social Media (Facebook / Instagram / LinkedIn / Twitter / Webhook)
    if (endpointUrl && endpointUrl.startsWith('http')) {
      const testRes = await fetch(endpointUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(credentialToken ? { Authorization: `Bearer ${credentialToken}` } : {}),
        },
        body: JSON.stringify({
          event: 'lokapress.channel.test',
          platform,
          timestamp: new Date().toISOString(),
        }),
      });
      if (!testRes.ok) {
        return res.status(400).json({
          ok: false,
          error: `Endpoint ${platform} merespons HTTP ${testRes.status}. Pastikan URL webhook aktif.`,
        });
      }
      return res.json({ ok: true, accountName: `${platform} Webhook Aktif` });
    }

    return res.status(400).json({
      ok: false,
      error: 'Masukkan URL Webhook/Endpoint valid untuk menguji koneksi kanal.',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal terhubung ke endpoint kanal.';
    return res.status(500).json({ ok: false, error: message });
  }
});

interface PublishChannelPayload {
  platform: string;
  label: string;
  endpointUrl: string;
  username: string;
  credentialToken: string;
  defaultBoardId: string;
  defaultBoardName: string;
  autoPublishStatus: 'publish' | 'draft' | 'future';
}

interface PublishArticlePayload {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  metaTitle: string;
  metaDescription: string;
  contentHtml: string;
  contentMarkdown: string;
  faqJsonLd: string;
  featuredImageUrl: string;
  featuredImageAlt: string;
  wordpressCategory: string;
  wordpressTags: string[];
  socialCaptions: {
    instagram: string;
    twitter: string;
    linkedin: string;
    facebook: string;
  };
  pinterestPin: {
    title: string;
    description: string;
    boardName: string;
    overlayHeadline: string;
    imageUrl: string;
  };
}

async function executeChannelPublish(
  channel: PublishChannelPayload,
  article: PublishArticlePayload,
  scheduledFor?: string
): Promise<{ remotePostId: string; publishedUrl: string }> {
  if (channel.platform === 'wordpress') {
    const base = channel.endpointUrl.replace(/\/+$/, '');
    if (!base.startsWith('http')) {
      throw new Error('URL WordPress tidak valid.');
    }
    const basicAuth = Buffer.from(`${channel.username}:${channel.credentialToken}`).toString('base64');

    const uploadLocalMediaToWordPress = async (
      src: string,
      filenamePrefix: string
    ): Promise<{ id?: number; sourceUrl?: string }> => {
      let resolvedDataUrl = src;
      if (src.startsWith('/api/media/')) {
        const safeName = path.basename(src);
        const localPath = path.join(MEDIA_DIR, safeName);
        if (fs.existsSync(localPath)) {
          const ext = path.extname(safeName).replace('.', '').toLowerCase() || 'jpg';
          const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
          resolvedDataUrl = `data:${mime};base64,${fs.readFileSync(localPath).toString('base64')}`;
        }
      } else if (src.startsWith('/src/assets/')) {
        const assetPath = path.resolve(__dirname, `.${src}`);
        if (fs.existsSync(assetPath)) {
          resolvedDataUrl = `data:image/jpeg;base64,${fs.readFileSync(assetPath).toString('base64')}`;
        }
      } else if (/^https?:\/\//i.test(src)) {
        try {
          const remoteResp = await fetch(src, {
            headers: { 'User-Agent': 'LokaPressStudio/1.0' },
            signal: AbortSignal.timeout(7000),
          });
          if (remoteResp.ok) {
            const cType = remoteResp.headers.get('content-type') || 'image/jpeg';
            if (cType.startsWith('image/')) {
              const buf = Buffer.from(await remoteResp.arrayBuffer());
              if (buf.byteLength > 0 && buf.byteLength <= 6_000_000) {
                resolvedDataUrl = `data:${cType.split(';')[0]};base64,${buf.toString('base64')}`;
              }
            }
          }
        } catch {
          // Skip remote download failure gracefully
        }
      }
      const match = resolvedDataUrl.match(/^data:(image\/\w+);base64,(.+)$/);
      if (!match) return {};
      const mimeType = match[1];
      const buffer = Buffer.from(match[2], 'base64');
      const ext = mimeType.split('/')[1] || 'jpg';
      const mediaRes = await fetch(`${base}/wp-json/wp/v2/media`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          'Content-Type': mimeType,
          'Content-Disposition': `attachment; filename="${filenamePrefix}.${ext}"`,
        },
        body: buffer,
      });
      if (!mediaRes.ok) return {};
      const mediaJson = (await mediaRes.json()) as { id?: number; source_url?: string };
      return { id: mediaJson.id, sourceUrl: mediaJson.source_url };
    };

    let featuredMediaId: number | undefined;
    if (article.featuredImageUrl) {
      const uploadedCover = await uploadLocalMediaToWordPress(
        article.featuredImageUrl,
        `${article.slug || 'cover'}-cover`
      );
      featuredMediaId = uploadedCover.id;
    }

    let htmlWithWpImages = (article.contentMarkdown || '').trim()
      ? markdownToHtml(article.contentMarkdown)
      : article.contentHtml || '';
    const inlineMatches = Array.from(
      htmlWithWpImages.matchAll(/src="(\/(?:api\/media|src\/assets)\/[^"]+)"/g)
    );
    const replacedUrls = new Map<string, string>();
    let imgIdx = 1;
    for (const m of inlineMatches) {
      const localUrl = m[1];
      if (replacedUrls.has(localUrl)) continue;
      const uploaded = await uploadLocalMediaToWordPress(
        localUrl,
        `${article.slug || 'artikel'}-foto-${imgIdx++}`
      );
      if (uploaded.sourceUrl) {
        replacedUrls.set(localUrl, uploaded.sourceUrl);
      }
    }
    for (const [localUrl, remoteUrl] of replacedUrls.entries()) {
      htmlWithWpImages = htmlWithWpImages.split(`src="${localUrl}"`).join(`src="${remoteUrl}"`);
    }

    const wpContent = article.faqJsonLd
      ? `${htmlWithWpImages}\n<script type="application/ld+json">${article.faqJsonLd}</script>`
      : htmlWithWpImages;

    const wpStatus =
      channel.autoPublishStatus === 'future' && scheduledFor && new Date(scheduledFor).getTime() > Date.now()
        ? 'future'
        : channel.autoPublishStatus === 'draft'
          ? 'draft'
          : 'publish';

    const wpBody: Record<string, unknown> = {
      title: article.title,
      content: wpContent,
      excerpt: article.excerpt || article.metaDescription,
      slug: article.slug,
      status: wpStatus,
      ...(wpStatus === 'future' && scheduledFor ? { date_gmt: new Date(scheduledFor).toISOString() } : {}),
      ...(featuredMediaId ? { featured_media: featuredMediaId } : {}),
    };

    const wpRes = await fetch(`${base}/wp-json/wp/v2/posts`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(wpBody),
    });

    if (!wpRes.ok) {
      const errText = await wpRes.text();
      throw new Error(`WordPress Publish gagal (${wpRes.status}): ${errText.slice(0, 220)}`);
    }

    const wpPost = (await wpRes.json()) as { id: number; link?: string };
    return {
      remotePostId: String(wpPost.id),
      publishedUrl: wpPost.link || `${base}/?p=${wpPost.id}`,
    };
  }

  if (channel.platform === 'pinterest') {
    let pinImage = article.pinterestPin?.imageUrl || article.featuredImageUrl;
    if (pinImage && pinImage.startsWith('/api/media/')) {
      const safeName = path.basename(pinImage);
      const localPath = path.join(MEDIA_DIR, safeName);
      if (fs.existsSync(localPath)) {
        pinImage = `data:image/jpeg;base64,${fs.readFileSync(localPath).toString('base64')}`;
      }
    } else if (pinImage && pinImage.startsWith('/src/assets/')) {
      const assetPath = path.resolve(__dirname, `.${pinImage}`);
      if (fs.existsSync(assetPath)) {
        pinImage = `data:image/jpeg;base64,${fs.readFileSync(assetPath).toString('base64')}`;
      }
    }

    if (channel.endpointUrl && channel.endpointUrl.startsWith('http') && !channel.endpointUrl.includes('api.pinterest.com')) {
      const relayRes = await fetch(channel.endpointUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(channel.credentialToken ? { Authorization: `Bearer ${channel.credentialToken}` } : {}),
        },
        body: JSON.stringify({
          platform: 'pinterest',
          boardId: channel.defaultBoardId,
          boardName: article.pinterestPin?.boardName || channel.defaultBoardName,
          title: article.pinterestPin?.title || article.title,
          description: article.pinterestPin?.description || article.metaDescription,
          link: article.slug,
          imageUrl: pinImage,
          scheduledFor: scheduledFor || new Date().toISOString(),
        }),
      });
      if (!relayRes.ok) {
        const errText = await relayRes.text();
        throw new Error(`Pinterest Webhook gagal (${relayRes.status}): ${errText.slice(0, 200)}`);
      }
      return {
        remotePostId: `pin_wh_${Date.now()}`,
        publishedUrl: channel.endpointUrl,
      };
    }

    if (!channel.credentialToken || !channel.defaultBoardId) {
      throw new Error('Pinterest membutuhkan Access Token v5 dan Board ID default (atau URL Webhook Relay).');
    }

    let mediaSource: Record<string, unknown>;
    if (pinImage && pinImage.startsWith('data:image/')) {
      const match = pinImage.match(/^data:(image\/\w+);base64,(.+)$/);
      if (!match) {
        throw new Error('Format gambar base64 Pinterest tidak valid.');
      }
      mediaSource = {
        source_type: 'image_base64',
        content_type: match[1],
        data: match[2],
      };
    } else if (pinImage && pinImage.startsWith('http')) {
      mediaSource = {
        source_type: 'image_url',
        url: pinImage,
      };
    } else {
      throw new Error('Pinterest membutuhkan URL gambar publik atau gambar yang diekspor dari Desainer Pin.');
    }

    const pinRes = await fetch('https://api.pinterest.com/v5/pins', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${channel.credentialToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        board_id: channel.defaultBoardId,
        title: (article.pinterestPin?.title || article.title).slice(0, 100),
        description: (article.pinterestPin?.description || article.metaDescription).slice(0, 500),
        alt_text: (article.featuredImageAlt || article.title).slice(0, 500),
        media_source: mediaSource,
      }),
    });

    if (!pinRes.ok) {
      const errText = await pinRes.text();
      throw new Error(`Pinterest API v5 gagal (${pinRes.status}): ${errText.slice(0, 220)}`);
    }

    const pinData = (await pinRes.json()) as { id: string };
    return {
      remotePostId: pinData.id,
      publishedUrl: `https://www.pinterest.com/pin/${pinData.id}/`,
    };
  }

  // Social Media (Instagram / Facebook / LinkedIn / Twitter / Webhook)
  const captionMap: Record<string, string> = {
    instagram: article.socialCaptions?.instagram || article.excerpt,
    twitter: article.socialCaptions?.twitter || article.title,
    linkedin: article.socialCaptions?.linkedin || article.excerpt,
    facebook: article.socialCaptions?.facebook || article.excerpt,
    webhook: article.socialCaptions?.linkedin || article.excerpt,
  };

  if (channel.endpointUrl && channel.endpointUrl.startsWith('http')) {
    const socialRes = await fetch(channel.endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(channel.credentialToken ? { Authorization: `Bearer ${channel.credentialToken}` } : {}),
      },
      body: JSON.stringify({
        event: 'lokapress.social.publish',
        platform: channel.platform,
        channelLabel: channel.label,
        articleTitle: article.title,
        slug: article.slug,
        caption: captionMap[channel.platform] || article.excerpt,
        imageUrl: article.featuredImageUrl,
        tags: article.wordpressTags,
        scheduledFor: scheduledFor || new Date().toISOString(),
      }),
    });

    if (!socialRes.ok) {
      const errText = await socialRes.text();
      throw new Error(`Publikasi ${channel.platform} gagal (${socialRes.status}): ${errText.slice(0, 200)}`);
    }

    let remoteId = `soc_${Date.now()}`;
    let remoteUrl = channel.endpointUrl;
    try {
      const json = (await socialRes.json()) as { id?: string; url?: string };
      if (json.id) remoteId = String(json.id);
      if (json.url) remoteUrl = String(json.url);
    } catch {
      // Plain 200 OK text response from webhook
    }
    return { remotePostId: remoteId, publishedUrl: remoteUrl };
  }

  throw new Error(`Kanal ${channel.platform} belum memiliki Endpoint URL / Webhook aktif.`);
}

// 4b. Store Designer Image as short local URL for Firestore + publishing
app.post('/api/media/store', (req, res) => {
  try {
    const { dataUrl } = req.body as { dataUrl?: string };
    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      return res.status(400).json({ error: 'Format gambar tidak valid.' });
    }
    const match = dataUrl.match(/^data:image\/(\w+);base64,(.+)$/);
    if (!match) {
      return res.status(400).json({ error: 'Payload base64 gambar tidak valid.' });
    }
    const ext = match[1] === 'png' ? 'png' : 'jpg';
    const filename = `design_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    fs.writeFileSync(path.join(MEDIA_DIR, filename), Buffer.from(match[2], 'base64'));
    return res.json({ url: `/api/media/${filename}` });
  } catch {
    return res.status(500).json({ error: 'Gagal menyimpan aset visual.' });
  }
});

app.get('/api/media/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const fullPath = path.join(MEDIA_DIR, safeName);
  if (!fs.existsSync(fullPath)) {
    return res.status(404).send('Not found');
  }
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'public, max-age=604800');
  return res.sendFile(fullPath);
});

// 5. Execute Immediate Publish
app.post('/api/publish/execute', async (req, res) => {
  try {
    const { channel, article, scheduledFor } = req.body as {
      channel: PublishChannelPayload;
      article: PublishArticlePayload;
      scheduledFor?: string;
    };
    if (!channel || !article) {
      return res.status(400).json({ error: 'Data kanal dan artikel wajib disertakan.' });
    }
    const result = await executeChannelPublish(channel, article, scheduledFor);
    return res.json({ ok: true, ...result, executedAt: new Date().toISOString() });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal menerbitkan konten ke kanal tujuan.';
    return res.status(500).json({ ok: false, error: message });
  }
});

// 6. Server-Side Automated Scheduler Queue
interface ServerJob {
  id: string;
  scheduledFor: string;
  channel: PublishChannelPayload;
  article: PublishArticlePayload;
  status: 'pending' | 'processing' | 'published' | 'failed';
  remotePostId?: string;
  publishedUrl?: string;
  errorMessage?: string;
  executedAt?: string;
}

const serverJobs = new Map<string, ServerJob>();

app.post('/api/scheduler/register', (req, res) => {
  const { id, scheduledFor, channel, article } = req.body as {
    id?: string;
    scheduledFor?: string;
    channel?: PublishChannelPayload;
    article?: PublishArticlePayload;
  };
  if (!id || !scheduledFor || !channel || !article) {
    return res.status(400).json({ error: 'Parameter jadwal tidak lengkap.' });
  }
  serverJobs.set(id, {
    id,
    scheduledFor,
    channel,
    article,
    status: 'pending',
  });
  return res.json({ ok: true, jobId: id });
});

app.delete('/api/scheduler/jobs/:id', (req, res) => {
  serverJobs.delete(req.params.id);
  return res.json({ ok: true });
});

app.get('/api/scheduler/jobs', (_req, res) => {
  const results = Array.from(serverJobs.values()).map((j) => ({
    id: j.id,
    status: j.status,
    remotePostId: j.remotePostId || '',
    publishedUrl: j.publishedUrl || '',
    errorMessage: j.errorMessage || '',
    executedAt: j.executedAt || '',
  }));
  return res.json({ jobs: results });
});

async function processDueJobs(): Promise<void> {
  const now = Date.now();
  for (const job of serverJobs.values()) {
    if (job.status !== 'pending') continue;
    const dueTime = new Date(job.scheduledFor).getTime();
    if (Number.isNaN(dueTime) || dueTime > now) continue;

    job.status = 'processing';
    try {
      const result = await executeChannelPublish(job.channel, job.article, job.scheduledFor);
      job.status = 'published';
      job.remotePostId = result.remotePostId;
      job.publishedUrl = result.publishedUrl;
      job.executedAt = new Date().toISOString();
    } catch (err) {
      job.status = 'failed';
      job.errorMessage = err instanceof Error ? err.message : 'Eksekusi otomatis gagal.';
      job.executedAt = new Date().toISOString();
    }
  }
}

setInterval(() => {
  void processDueJobs();
}, 15000);

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LokaPress Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
