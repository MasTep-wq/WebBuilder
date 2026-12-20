-- LokaPress Studio — Skema PostgreSQL & Row Level Security (RLS) untuk Supabase
-- Salin seluruh isi file ini ke Supabase Dashboard -> SQL Editor -> New Query -> Run

CREATE TABLE IF NOT EXISTS public.articles (
  id TEXT PRIMARY KEY,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  slug TEXT NOT NULL,
  focus_keyword TEXT NOT NULL DEFAULT '',
  secondary_keywords JSONB NOT NULL DEFAULT '[]'::jsonb,
  meta_title TEXT NOT NULL DEFAULT '',
  meta_description TEXT NOT NULL DEFAULT '',
  excerpt TEXT NOT NULL DEFAULT '',
  content_markdown TEXT NOT NULL DEFAULT '',
  content_html TEXT NOT NULL DEFAULT '',
  faq_json_ld TEXT NOT NULL DEFAULT '',
  featured_image_url TEXT NOT NULL DEFAULT '',
  featured_image_alt TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT 'id' CHECK (language IN ('id', 'en')),
  tone TEXT NOT NULL DEFAULT 'Editorial Informatif',
  word_count INTEGER NOT NULL DEFAULT 0,
  seo_score INTEGER NOT NULL DEFAULT 0,
  workflow_stage TEXT NOT NULL DEFAULT 'draft' CHECK (workflow_stage IN ('draft', 'ready', 'archived')),
  wordpress_category TEXT NOT NULL DEFAULT 'Artikel',
  wordpress_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  social_captions JSONB NOT NULL DEFAULT '{}'::jsonb,
  pinterest_pin JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.channels (
  id TEXT PRIMARY KEY,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('wordpress', 'pinterest', 'instagram', 'facebook', 'twitter', 'linkedin', 'webhook')),
  label TEXT NOT NULL,
  endpoint_url TEXT NOT NULL DEFAULT '',
  username TEXT NOT NULL DEFAULT '',
  credential_token TEXT NOT NULL DEFAULT '',
  default_board_id TEXT NOT NULL DEFAULT '',
  default_board_name TEXT NOT NULL DEFAULT '',
  auto_publish_status TEXT NOT NULL DEFAULT 'publish' CHECK (auto_publish_status IN ('publish', 'draft', 'future')),
  is_connected BOOLEAN NOT NULL DEFAULT FALSE,
  last_tested_at TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.scheduled_posts (
  id TEXT PRIMARY KEY,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  article_id TEXT NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  article_title TEXT NOT NULL,
  channel_id TEXT NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('wordpress', 'pinterest', 'instagram', 'facebook', 'twitter', 'linkedin', 'webhook')),
  channel_label TEXT NOT NULL,
  scheduled_for TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'published', 'failed', 'cancelled')),
  payload_summary TEXT NOT NULL DEFAULT '',
  remote_post_id TEXT NOT NULL DEFAULT '',
  published_url TEXT NOT NULL DEFAULT '',
  error_message TEXT NOT NULL DEFAULT '',
  executed_at TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_articles_owner_updated ON public.articles (owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_channels_owner ON public.channels (owner_id);
CREATE INDEX IF NOT EXISTS idx_scheduled_posts_owner ON public.scheduled_posts (owner_id, scheduled_for);

ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_posts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "articles_owner_all" ON public.articles;
CREATE POLICY "articles_owner_all"
  ON public.articles
  FOR ALL
  TO authenticated
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "channels_owner_all" ON public.channels;
CREATE POLICY "channels_owner_all"
  ON public.channels
  FOR ALL
  TO authenticated
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "scheduled_posts_owner_all" ON public.scheduled_posts;
CREATE POLICY "scheduled_posts_owner_all"
  ON public.scheduled_posts
  FOR ALL
  TO authenticated
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);
