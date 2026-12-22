export type ChannelPlatform =
  | 'wordpress'
  | 'pinterest'
  | 'instagram'
  | 'facebook'
  | 'twitter'
  | 'linkedin'
  | 'webhook';

export type WorkflowStage = 'draft' | 'ready' | 'archived';
export type ScheduleStatus = 'pending' | 'processing' | 'published' | 'failed' | 'cancelled';

export interface SocialCaptions {
  instagram: string;
  twitter: string;
  linkedin: string;
  facebook: string;
}

export interface PinterestPinData {
  title: string;
  description: string;
  boardName: string;
  overlayHeadline: string;
  imageUrl: string;
  destinationUrl?: string;
  publishDate?: string;
}

export interface ArticleDoc {
  id: string;
  ownerId: string;
  title: string;
  slug: string;
  focusKeyword: string;
  secondaryKeywords: string[];
  metaTitle: string;
  metaDescription: string;
  excerpt: string;
  contentMarkdown: string;
  contentHtml: string;
  faqJsonLd: string;
  featuredImageUrl: string;
  featuredImageAlt: string;
  language: 'id' | 'en';
  tone: string;
  wordCount: number;
  seoScore: number;
  workflowStage: WorkflowStage;
  wordpressCategory: string;
  wordpressTags: string[];
  socialCaptions: SocialCaptions;
  pinterestPin: PinterestPinData;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedAtLabel?: string;
}

export interface ChannelDoc {
  id: string;
  ownerId: string;
  platform: ChannelPlatform;
  label: string;
  endpointUrl: string;
  username: string;
  credentialToken: string;
  defaultBoardId: string;
  defaultBoardName: string;
  autoPublishStatus: 'publish' | 'draft' | 'future';
  isConnected: boolean;
  lastTestedAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ScheduledPostDoc {
  id: string;
  ownerId: string;
  articleId: string;
  articleTitle: string;
  channelId: string;
  platform: ChannelPlatform;
  channelLabel: string;
  scheduledFor: string;
  status: ScheduleStatus;
  payloadSummary: string;
  remotePostId: string;
  publishedUrl: string;
  errorMessage: string;
  executedAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserSettingsDoc {
  ownerId: string;
  displayName: string;
  defaultLanguage: 'id' | 'en';
  defaultTone: string;
  brandVoice?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SeoCheckItem {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
  points: number;
  maxPoints: number;
}

export interface SeoAuditResult {
  score: number;
  wordCount: number;
  readingMinutes: number;
  keywordDensity: number;
  h2Count: number;
  h3Count: number;
  checks: SeoCheckItem[];
  failingDescriptions: string[];
}

export interface ResearchResult {
  primaryKeyword: string;
  searchIntent: string;
  secondaryKeywords: string[];
  recommendedAngles: string[];
  peopleAlsoAsk: string[];
  summary: string;
  sources: Array<{ url: string; title?: string }>;
}

export type AppThemeMode = 'light' | 'warm' | 'dark';
export type FontStyleId = 'modern' | 'editorial' | 'geometric' | 'literary';
export type ArticleTemplateId = 'editorial' | 'howto' | 'listicle' | 'comparison';
export type BlogReaderLayoutId = 'classic' | 'magazine' | 'digest' | 'minimal';

export interface ContentPhotoItem {
  url: string;
  proxyUrl?: string;
  title: string;
  width: number;
  height: number;
  orientation: 'landscape' | 'portrait';
  credit: string;
  source?: 'wp-photos' | 'wikimedia' | 'wikipedia' | 'pexels';
}


