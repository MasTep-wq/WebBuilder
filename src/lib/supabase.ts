import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type {
  ArticleDoc,
  ChannelDoc,
  ChannelPlatform,
  PinterestPinData,
  ScheduleStatus,
  ScheduledPostDoc,
  SocialCaptions,
  WorkflowStage,
} from '../types/studio';

export interface SupabaseInitResult {
  client: SupabaseClient | null;
  configured: boolean;
  issue?: '' | 'postgres_uri' | 'invalid_url';
}

let cachedClient: SupabaseClient | null = null;
let initPromise: Promise<SupabaseInitResult> | null = null;

function cleanEnvValue(value: string): string {
  return value.trim().replace(/^['"]+|['"]+$/g, '').trim();
}

function normalizeHttpUrl(value: string): { url: string; issue: '' | 'postgres_uri' | 'invalid_url' } {
  const cleaned = cleanEnvValue(value).replace(/\/+$/, '');
  if (!cleaned) return { url: '', issue: '' };
  if (/^postgres(ql)?:\/\//i.test(cleaned)) {
    return { url: '', issue: 'postgres_uri' };
  }
  const withScheme = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { url: '', issue: 'invalid_url' };
    }
    return { url: parsed.origin, issue: '' };
  } catch {
    return { url: '', issue: 'invalid_url' };
  }
}

export async function initSupabase(): Promise<SupabaseInitResult> {
  if (cachedClient) {
    return { client: cachedClient, configured: true, issue: '' };
  }
  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    const localUrlNorm = normalizeHttpUrl(import.meta.env.VITE_SUPABASE_URL || '');
    let url = localUrlNorm.url;
    let issue = localUrlNorm.issue;
    let anonKey = cleanEnvValue(
      import.meta.env.VITE_SUPABASE_ANON_KEY ||
        import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
        import.meta.env.VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY ||
        ''
    );

    if (!url || !anonKey) {
      try {
        const res = await fetch('/api/supabase-public-config');
        if (res.ok) {
          const data = (await res.json()) as {
            url?: string;
            anonKey?: string;
            issue?: '' | 'postgres_uri' | 'invalid_url';
          };
          if (!url && data.url) {
            const serverNorm = normalizeHttpUrl(data.url);
            url = serverNorm.url;
            issue = serverNorm.issue || data.issue || '';
          } else if (!url && data.issue) {
            issue = data.issue;
          }
          if (!anonKey && data.anonKey) anonKey = cleanEnvValue(data.anonKey);
        }
      } catch {
        // Ignore network error during config probe
      }
    }

    if (!url || !anonKey) {
      initPromise = null;
      return { client: null, configured: false, issue };
    }

    cachedClient = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
    return { client: cachedClient, configured: true, issue: '' };
  })();

  return initPromise;
}

export function getSupabaseSync(): SupabaseClient | null {
  return cachedClient;
}

export function getUserDisplayName(user: User): string {
  const meta = user.user_metadata as Record<string, unknown> | undefined;
  const fullName = typeof meta?.full_name === 'string' ? meta.full_name.trim() : '';
  const name = typeof meta?.name === 'string' ? meta.name.trim() : '';
  return fullName || name || user.email?.split('@')[0] || 'Editor';
}

export function isSupabaseEmailConfirmed(user: User | null): boolean {
  if (!user) return false;
  if (user.email_confirmed_at || user.confirmed_at) return true;
  const provider = user.app_metadata?.provider;
  return Boolean(provider && provider !== 'email');
}

export function mapSupabaseAuthError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const msg = raw.toLowerCase();
  if (msg.includes('invalid login credentials')) {
    return 'Email atau kata sandi tidak sesuai. Periksa kembali atau gunakan Lupa Kata Sandi.';
  }
  if (msg.includes('email not confirmed')) {
    return 'Email Anda belum diverifikasi. Periksa inbox untuk tautan konfirmasi dari Supabase.';
  }
  if (msg.includes('already registered') || msg.includes('already exists')) {
    return 'Alamat email ini sudah terdaftar. Silakan masuk atau atur ulang kata sandi.';
  }
  if (msg.includes('password should be at least')) {
    return 'Kata sandi minimal 6 karakter.';
  }
  if (msg.includes('rate limit') || msg.includes('too many requests')) {
    return 'Terlalu banyak percobaan. Tunggu sebentar sebelum mencoba kembali.';
  }
  if (msg.includes('provider is not enabled') || msg.includes('unsupported provider')) {
    return 'Provider Google OAuth belum diaktifkan di Supabase Dashboard (Authentication → Providers → Google). Anda bisa langsung Daftar atau Masuk menggunakan Email di bawah.';
  }
  if (msg.includes('unable to validate email address')) {
    return 'Format alamat email tidak valid.';
  }
  return raw || 'Terjadi kendala saat autentikasi Supabase.';
}

type DbRow = Record<string, unknown>;

export function rowToArticle(row: DbRow): ArticleDoc {
  const rawCaptions = (row.social_captions as Partial<SocialCaptions>) || {};
  const rawPin = (row.pinterest_pin as Partial<PinterestPinData>) || {};
  return {
    id: String(row.id || ''),
    ownerId: String(row.owner_id || ''),
    title: String(row.title || ''),
    slug: String(row.slug || ''),
    focusKeyword: String(row.focus_keyword || ''),
    secondaryKeywords: Array.isArray(row.secondary_keywords)
      ? row.secondary_keywords.map(String)
      : [],
    metaTitle: String(row.meta_title || ''),
    metaDescription: String(row.meta_description || ''),
    excerpt: String(row.excerpt || ''),
    contentMarkdown: String(row.content_markdown || ''),
    contentHtml: String(row.content_html || ''),
    faqJsonLd: String(row.faq_json_ld || ''),
    featuredImageUrl: String(row.featured_image_url || ''),
    featuredImageAlt: String(row.featured_image_alt || ''),
    language: row.language === 'en' ? 'en' : 'id',
    tone: String(row.tone || 'Editorial Informatif'),
    wordCount: Number(row.word_count || 0),
    seoScore: Number(row.seo_score || 0),
    workflowStage:
      row.workflow_stage === 'ready' || row.workflow_stage === 'archived'
        ? (row.workflow_stage as WorkflowStage)
        : 'draft',
    wordpressCategory: String(row.wordpress_category || 'Artikel'),
    wordpressTags: Array.isArray(row.wordpress_tags) ? row.wordpress_tags.map(String) : [],
    socialCaptions: {
      instagram: String(rawCaptions.instagram || ''),
      twitter: String(rawCaptions.twitter || ''),
      linkedin: String(rawCaptions.linkedin || ''),
      facebook: String(rawCaptions.facebook || ''),
    },
    pinterestPin: {
      title: String(rawPin.title || ''),
      description: String(rawPin.description || ''),
      boardName: String(rawPin.boardName || 'Inspirasi'),
      overlayHeadline: String(rawPin.overlayHeadline || ''),
      imageUrl: String(rawPin.imageUrl || ''),
      destinationUrl: String(rawPin.destinationUrl || ''),
      publishDate: String(rawPin.publishDate || ''),
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function articleToRow(article: ArticleDoc): DbRow {
  return {
    id: article.id,
    owner_id: article.ownerId,
    title: article.title.slice(0, 220),
    slug: article.slug.slice(0, 220),
    focus_keyword: article.focusKeyword.slice(0, 120),
    secondary_keywords: article.secondaryKeywords.slice(0, 15),
    meta_title: article.metaTitle.slice(0, 160),
    meta_description: article.metaDescription.slice(0, 360),
    excerpt: article.excerpt.slice(0, 600),
    content_markdown: article.contentMarkdown.slice(0, 120000),
    content_html: article.contentHtml.slice(0, 180000),
    faq_json_ld: article.faqJsonLd.slice(0, 25000),
    featured_image_url: article.featuredImageUrl.slice(0, 2500),
    featured_image_alt: article.featuredImageAlt.slice(0, 300),
    language: article.language,
    tone: article.tone.slice(0, 60),
    word_count: article.wordCount,
    seo_score: article.seoScore,
    workflow_stage: article.workflowStage,
    wordpress_category: article.wordpressCategory.slice(0, 120),
    wordpress_tags: article.wordpressTags.slice(0, 15),
    social_captions: article.socialCaptions,
    pinterest_pin: article.pinterestPin,
    updated_at: new Date().toISOString(),
  };
}

export function rowToChannel(row: DbRow): ChannelDoc {
  return {
    id: String(row.id || ''),
    ownerId: String(row.owner_id || ''),
    platform: (row.platform as ChannelPlatform) || 'wordpress',
    label: String(row.label || ''),
    endpointUrl: String(row.endpoint_url || ''),
    username: String(row.username || ''),
    credentialToken: String(row.credential_token || ''),
    defaultBoardId: String(row.default_board_id || ''),
    defaultBoardName: String(row.default_board_name || ''),
    autoPublishStatus:
      row.auto_publish_status === 'draft' || row.auto_publish_status === 'future'
        ? row.auto_publish_status
        : 'publish',
    isConnected: Boolean(row.is_connected),
    lastTestedAt: String(row.last_tested_at || ''),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function channelToRow(channel: ChannelDoc): DbRow {
  return {
    id: channel.id,
    owner_id: channel.ownerId,
    platform: channel.platform,
    label: channel.label.slice(0, 100),
    endpoint_url: channel.endpointUrl.slice(0, 500),
    username: channel.username.slice(0, 200),
    credential_token: channel.credentialToken.slice(0, 2000),
    default_board_id: channel.defaultBoardId.slice(0, 120),
    default_board_name: channel.defaultBoardName.slice(0, 150),
    auto_publish_status: channel.autoPublishStatus,
    is_connected: channel.isConnected,
    last_tested_at: channel.lastTestedAt.slice(0, 60),
    updated_at: new Date().toISOString(),
  };
}

export function rowToSchedule(row: DbRow): ScheduledPostDoc {
  return {
    id: String(row.id || ''),
    ownerId: String(row.owner_id || ''),
    articleId: String(row.article_id || ''),
    articleTitle: String(row.article_title || ''),
    channelId: String(row.channel_id || ''),
    platform: (row.platform as ChannelPlatform) || 'wordpress',
    channelLabel: String(row.channel_label || ''),
    scheduledFor: String(row.scheduled_for || ''),
    status: (row.status as ScheduleStatus) || 'pending',
    payloadSummary: String(row.payload_summary || ''),
    remotePostId: String(row.remote_post_id || ''),
    publishedUrl: String(row.published_url || ''),
    errorMessage: String(row.error_message || ''),
    executedAt: String(row.executed_at || ''),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function scheduleToRow(item: ScheduledPostDoc): DbRow {
  return {
    id: item.id,
    owner_id: item.ownerId,
    article_id: item.articleId,
    article_title: item.articleTitle.slice(0, 220),
    channel_id: item.channelId,
    platform: item.platform,
    channel_label: item.channelLabel.slice(0, 100),
    scheduled_for: item.scheduledFor.slice(0, 60),
    status: item.status,
    payload_summary: item.payloadSummary.slice(0, 1000),
    remote_post_id: item.remotePostId.slice(0, 200),
    published_url: item.publishedUrl.slice(0, 1000),
    error_message: item.errorMessage.slice(0, 1000),
    executed_at: item.executedAt.slice(0, 60),
    updated_at: new Date().toISOString(),
  };
}
