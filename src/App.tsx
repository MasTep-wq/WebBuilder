import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import {
  FileText,
  Search,
  CalendarClock,
  Plug,
  FolderOpen,
  Plus,
  LogOut,
  Menu,
  X,
  Loader2,
  CheckCircle2,
  Sun,
  Moon,
  BookOpen,
  HelpCircle,
  MailCheck,
  RefreshCw,
  KeyRound,
} from 'lucide-react';
import {
  articleToRow,
  channelToRow,
  getUserDisplayName,
  initSupabase,
  isSupabaseEmailConfirmed,
  mapSupabaseAuthError,
  rowToArticle,
  rowToChannel,
  rowToSchedule,
  scheduleToRow,
} from './lib/supabase';
import { analyzeArticleSeo, computeWordCount, markdownToHtml, slugify } from './lib/seoAnalyzer';
import type {
  AppThemeMode,
  ArticleDoc,
  ChannelDoc,
  FontStyleId,
  ScheduledPostDoc,
  WorkflowStage,
} from './types/studio';
import { ArticleStudioView } from './components/ArticleStudioView';
import { KeywordResearchView } from './components/KeywordResearchView';
import { SchedulerView } from './components/SchedulerView';
import { ChannelsView } from './components/ChannelsView';
import { LibraryView } from './components/LibraryView';
import { PRESET_ASSETS } from './components/PinDesignerModal';
import { LandingPage } from './components/LandingPage';
import { GuideModal } from './components/GuideModal';

type WorkspaceView = 'studio' | 'research' | 'scheduler' | 'channels' | 'library';

const VIEW_TITLES: Record<WorkspaceView, string> = {
  studio: 'Studio Artikel & SEO',
  research: 'Riset Kata Kunci',
  scheduler: 'Jadwal & Kalender',
  channels: 'Koneksi Kanal',
  library: 'Pustaka Konten',
};

const FONT_STYLE_PRESETS: Record<
  FontStyleId,
  { label: string; display: string; body: string }
> = {
  modern: {
    label: 'Modern Editorial',
    display: "'Plus Jakarta Sans', system-ui, sans-serif",
    body: "'DM Sans', system-ui, sans-serif",
  },
  editorial: {
    label: 'Majalah Klasik',
    display: "'Fraunces', Georgia, serif",
    body: "'Source Serif 4', Georgia, serif",
  },
  geometric: {
    label: 'Studio Geometris',
    display: "'Outfit', system-ui, sans-serif",
    body: "'DM Sans', system-ui, sans-serif",
  },
  literary: {
    label: 'Jurnal Sastra',
    display: "'Playfair Display', Georgia, serif",
    body: "'Lora', Georgia, serif",
  },
};

function createEmptyArticle(ownerId: string): ArticleDoc {
  return {
    id: `art_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    ownerId,
    title: '',
    slug: '',
    focusKeyword: '',
    secondaryKeywords: [],
    metaTitle: '',
    metaDescription: '',
    excerpt: '',
    contentMarkdown: '',
    contentHtml: '',
    faqJsonLd: '',
    featuredImageUrl: PRESET_ASSETS[0].url,
    featuredImageAlt: '',
    language: 'id',
    tone: 'Editorial Informatif',
    wordCount: 0,
    seoScore: 0,
    workflowStage: 'draft',
    wordpressCategory: 'Artikel',
    wordpressTags: [],
    socialCaptions: {
      instagram: '',
      twitter: '',
      linkedin: '',
      facebook: '',
    },
    pinterestPin: {
      title: '',
      description: '',
      boardName: 'Inspirasi & Panduan',
      overlayHeadline: '',
      imageUrl: PRESET_ASSETS[1].url,
    },
  };
}

async function normalizeImageUrlForStorage(url: string): Promise<string> {
  if (!url || !url.startsWith('data:image/')) {
    return url.slice(0, 2400);
  }
  try {
    const res = await fetch('/api/media/store', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl: url }),
    });
    if (res.ok) {
      const data = (await res.json()) as { url?: string };
      if (data.url) return data.url;
    }
  } catch {
    // Fallback to preset if upload fails
  }
  return PRESET_ASSETS[0].url;
}

export default function App() {
  const [supabaseClient, setSupabaseClient] = useState<SupabaseClient | null>(null);
  const [supabaseConfigured, setSupabaseConfigured] = useState(true);
  const [supabaseConfigIssue, setSupabaseConfigIssue] = useState<'' | 'postgres_uri' | 'invalid_url'>('');
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [pendingConfirmationEmail, setPendingConfirmationEmail] = useState('');
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState(false);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');
  const [verificationNotice, setVerificationNotice] = useState('');
  const [checkingVerification, setCheckingVerification] = useState(false);

  const [themeMode, setThemeMode] = useState<AppThemeMode>(() => {
    const saved = localStorage.getItem('lokapress_theme');
    return saved === 'dark' || saved === 'warm' || saved === 'light' ? saved : 'light';
  });
  const [fontStyle, setFontStyle] = useState<FontStyleId>(() => {
    const saved = localStorage.getItem('lokapress_font');
    return saved === 'modern' || saved === 'editorial' || saved === 'geometric' || saved === 'literary'
      ? saved
      : 'modern';
  });

  const [activeView, setActiveView] = useState<WorkspaceView>('studio');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const [articles, setArticles] = useState<ArticleDoc[]>([]);
  const [channels, setChannels] = useState<ChannelDoc[]>([]);
  const [scheduledPosts, setScheduledPosts] = useState<ScheduledPostDoc[]>([]);

  const [draftArticle, setDraftArticle] = useState<ArticleDoc>(() => createEmptyArticle(''));
  const [isSavingArticle, setIsSavingArticle] = useState(false);
  const [preselectedScheduleArticleId, setPreselectedScheduleArticleId] = useState<string>('');
  const [toastMessage, setToastMessage] = useState<string>('');

  const registeredJobIdsRef = useRef<Set<string>>(new Set());

  // Apply workspace theme & font style to document root
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', themeMode === 'dark');
    if (themeMode === 'warm') {
      root.setAttribute('data-theme', 'warm');
    } else {
      root.removeAttribute('data-theme');
    }
    localStorage.setItem('lokapress_theme', themeMode);
  }, [themeMode]);

  useEffect(() => {
    const root = document.documentElement;
    const preset = FONT_STYLE_PRESETS[fontStyle];
    root.style.setProperty('--font-article-display', preset.display);
    root.style.setProperty('--font-article-body', preset.body);
    root.style.setProperty('--font-display', preset.display);
    localStorage.setItem('lokapress_font', fontStyle);
  }, [fontStyle]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? '' : prev));
    }, 3500);
  }, []);

  useEffect(() => {
    let active = true;
    let unsubAuth: (() => void) | null = null;

    void initSupabase().then(async ({ client, configured, issue }) => {
      if (!active) return;
      setSupabaseConfigured(configured);
      setSupabaseConfigIssue(issue || '');
      setSupabaseClient(client);

      if (!client) {
        setAuthReady(true);
        return;
      }

      const { data } = await client.auth.getSession();
      if (!active) return;
      const initialUser = data.session?.user ?? null;
      setUser(initialUser);
      if (initialUser) {
        setDraftArticle((prev) =>
          prev.ownerId === initialUser.id ? prev : createEmptyArticle(initialUser.id)
        );
      }
      setAuthReady(true);

      const { data: listener } = client.auth.onAuthStateChange((event, session) => {
        if (event === 'PASSWORD_RECOVERY') {
          setPasswordRecoveryMode(true);
        }
        const nextUser = session?.user ?? null;
        setUser(nextUser);
        if (nextUser) {
          setPendingConfirmationEmail('');
          setDraftArticle((prev) =>
            prev.ownerId === nextUser.id ? prev : createEmptyArticle(nextUser.id)
          );
        }
      });

      unsubAuth = () => listener.subscription.unsubscribe();
    });

    return () => {
      active = false;
      unsubAuth?.();
    };
  }, []);

  const refreshWorkspaceData = useCallback(
    async (client: SupabaseClient, uid: string) => {
      const [artRes, chRes, schRes] = await Promise.all([
        client
          .from('articles')
          .select('*')
          .eq('owner_id', uid)
          .order('updated_at', { ascending: false })
          .limit(50),
        client.from('channels').select('*').eq('owner_id', uid).limit(30),
        client
          .from('scheduled_posts')
          .select('*')
          .eq('owner_id', uid)
          .order('scheduled_for', { ascending: true })
          .limit(50),
      ]);

      if (artRes.error) {
        console.error('Supabase articles read error:', artRes.error.message);
      } else if (artRes.data) {
        setArticles(artRes.data.map((r) => rowToArticle(r as Record<string, unknown>)));
      }

      if (chRes.error) {
        console.error('Supabase channels read error:', chRes.error.message);
      } else if (chRes.data) {
        setChannels(chRes.data.map((r) => rowToChannel(r as Record<string, unknown>)));
      }

      if (schRes.error) {
        console.error('Supabase scheduled_posts read error:', schRes.error.message);
      } else if (schRes.data) {
        setScheduledPosts(schRes.data.map((r) => rowToSchedule(r as Record<string, unknown>)));
      }
    },
    []
  );

  useEffect(() => {
    if (!authReady || !supabaseClient || !user?.id || !isSupabaseEmailConfirmed(user)) {
      setArticles([]);
      setChannels([]);
      setScheduledPosts([]);
      return;
    }

    const uid = user.id;
    void refreshWorkspaceData(supabaseClient, uid);

    const realtimeChannel = supabaseClient
      .channel(`lokapress-${uid}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'articles', filter: `owner_id=eq.${uid}` },
        () => {
          void refreshWorkspaceData(supabaseClient, uid);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'channels', filter: `owner_id=eq.${uid}` },
        () => {
          void refreshWorkspaceData(supabaseClient, uid);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'scheduled_posts', filter: `owner_id=eq.${uid}` },
        () => {
          void refreshWorkspaceData(supabaseClient, uid);
        }
      )
      .subscribe();

    return () => {
      void supabaseClient.removeChannel(realtimeChannel);
    };
  }, [authReady, supabaseClient, user, refreshWorkspaceData]);

  useEffect(() => {
    if (!supabaseClient || !user?.id) return;
    const pendingJobs = scheduledPosts.filter((j) => j.status === 'pending');

    for (const job of pendingJobs) {
      if (registeredJobIdsRef.current.has(job.id)) continue;
      const article = articles.find((a) => a.id === job.articleId);
      const channel = channels.find((c) => c.id === job.channelId);
      if (!article || !channel) continue;

      registeredJobIdsRef.current.add(job.id);
      void fetch('/api/scheduler/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: job.id,
          scheduledFor: job.scheduledFor,
          channel,
          article,
        }),
      });
    }

    if (pendingJobs.length === 0) return;

    const timer = setInterval(async () => {
      try {
        const res = await fetch('/api/scheduler/jobs');
        if (!res.ok) return;
        const data = (await res.json()) as {
          jobs?: Array<{
            id: string;
            status: 'pending' | 'processing' | 'published' | 'failed';
            remotePostId: string;
            publishedUrl: string;
            errorMessage: string;
            executedAt: string;
          }>;
        };
        let changed = false;
        for (const serverJob of data.jobs || []) {
          if (serverJob.status !== 'published' && serverJob.status !== 'failed') continue;
          const localJob = scheduledPosts.find((p) => p.id === serverJob.id);
          if (!localJob || localJob.status === serverJob.status) continue;

          const { error } = await supabaseClient
            .from('scheduled_posts')
            .update({
              status: serverJob.status,
              remote_post_id: (serverJob.remotePostId || '').slice(0, 200),
              published_url: (serverJob.publishedUrl || '').slice(0, 1000),
              error_message: (serverJob.errorMessage || '').slice(0, 1000),
              executed_at: (serverJob.executedAt || new Date().toISOString()).slice(0, 60),
              updated_at: new Date().toISOString(),
            })
            .eq('id', localJob.id)
            .eq('owner_id', user.id);

          if (!error) changed = true;
        }
        if (changed) {
          await refreshWorkspaceData(supabaseClient, user.id);
        }
      } catch {
        // Ignore transient poll error
      }
    }, 15000);

    return () => clearInterval(timer);
  }, [supabaseClient, user?.id, scheduledPosts, articles, channels, refreshWorkspaceData]);

  const requireConfiguredClient = (): SupabaseClient => {
    if (!supabaseClient) {
      throw new Error(
        'Konfigurasi Supabase (VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY) belum diatur pada environment.'
      );
    }
    return supabaseClient;
  };

  const handleSignInGoogle = async () => {
    setSigningIn(true);
    setAuthError('');
    try {
      const client = requireConfiguredClient();
      const { error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      });
      if (error) throw error;
    } catch (err) {
      setAuthError(mapSupabaseAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailSignIn = async (email: string, password: string) => {
    setSigningIn(true);
    setAuthError('');
    try {
      const client = requireConfiguredClient();
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
    } catch (err) {
      setAuthError(mapSupabaseAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailRegister = async (name: string, email: string, password: string) => {
    setSigningIn(true);
    setAuthError('');
    try {
      const client = requireConfiguredClient();
      const { data, error } = await client.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: window.location.origin,
          data: { full_name: name.trim() },
        },
      });
      if (error) throw error;
      if (data.user && !data.session) {
        setPendingConfirmationEmail(email);
        setVerificationNotice(`Tautan konfirmasi telah dikirim ke ${email}.`);
      }
    } catch (err) {
      setAuthError(mapSupabaseAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handlePasswordReset = async (email: string) => {
    setSigningIn(true);
    setAuthError('');
    try {
      const client = requireConfiguredClient();
      const { error } = await client.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin,
      });
      if (error) throw error;
    } catch (err) {
      setAuthError(mapSupabaseAuthError(err));
      throw err;
    } finally {
      setSigningIn(false);
    }
  };

  const handleUpdateRecoveredPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabaseClient) return;
    if (newPasswordInput.length < 6) {
      setVerificationNotice('Kata sandi baru minimal 6 karakter.');
      return;
    }
    setCheckingVerification(true);
    setVerificationNotice('');
    try {
      const { error } = await supabaseClient.auth.updateUser({ password: newPasswordInput });
      if (error) throw error;
      setPasswordRecoveryMode(false);
      setNewPasswordInput('');
      showToast('Kata sandi berhasil diperbarui.');
    } catch (err) {
      setVerificationNotice(mapSupabaseAuthError(err));
    } finally {
      setCheckingVerification(false);
    }
  };

  const handleResendVerification = async () => {
    if (!supabaseClient) return;
    const targetEmail = user?.email || pendingConfirmationEmail;
    if (!targetEmail) return;

    setCheckingVerification(true);
    setVerificationNotice('');
    try {
      const { error } = await supabaseClient.auth.resend({
        type: 'signup',
        email: targetEmail,
      });
      if (error) throw error;
      setVerificationNotice(`Tautan verifikasi baru telah dikirim ke ${targetEmail}.`);
    } catch (err) {
      setVerificationNotice(mapSupabaseAuthError(err));
    } finally {
      setCheckingVerification(false);
    }
  };

  const handleRefreshVerification = async () => {
    if (!supabaseClient) return;
    setCheckingVerification(true);
    setVerificationNotice('');
    try {
      const { data, error } = await supabaseClient.auth.getUser();
      if (error) throw error;
      if (data.user) {
        setUser(data.user);
        if (!isSupabaseEmailConfirmed(data.user)) {
          setVerificationNotice('Status masih belum terverifikasi. Klik tautan konfirmasi di email Anda.');
        } else {
          setPendingConfirmationEmail('');
        }
      } else {
        setVerificationNotice('Silakan klik tautan verifikasi di email Anda lalu masuk dengan email & kata sandi.');
      }
    } catch (err) {
      setVerificationNotice(mapSupabaseAuthError(err));
    } finally {
      setCheckingVerification(false);
    }
  };

  const handleSignOut = async () => {
    setPendingConfirmationEmail('');
    setPasswordRecoveryMode(false);
    if (supabaseClient) {
      await supabaseClient.auth.signOut();
    }
  };

  const handleSaveArticle = async (overrideArticle?: ArticleDoc): Promise<string | null> => {
    if (!supabaseClient || !user?.id) return null;
    const target = overrideArticle || draftArticle;
    const cleanTitle = (target.title || target.focusKeyword || 'Artikel Tanpa Judul')
      .trim()
      .slice(0, 220);
    const cleanSlug = (slugify(target.slug || cleanTitle) || `artikel-${Date.now()}`).slice(0, 220);

    setIsSavingArticle(true);
    try {
      const storedFeaturedImg = await normalizeImageUrlForStorage(target.featuredImageUrl);
      const storedPinImg = await normalizeImageUrlForStorage(target.pinterestPin.imageUrl);

      const contentMd = (target.contentMarkdown || '').slice(0, 120000);
      const contentHtml = (target.contentHtml || markdownToHtml(contentMd)).slice(0, 180000);
      const wordCount = computeWordCount(contentMd);

      const normalized: ArticleDoc = {
        ...target,
        ownerId: user.id,
        title: cleanTitle,
        slug: cleanSlug,
        focusKeyword: (target.focusKeyword || '').slice(0, 120),
        secondaryKeywords: target.secondaryKeywords.slice(0, 15).map((s) => s.slice(0, 120)),
        metaTitle: (target.metaTitle || cleanTitle).slice(0, 160),
        metaDescription: (target.metaDescription || '').slice(0, 360),
        excerpt: (target.excerpt || '').slice(0, 600),
        contentMarkdown: contentMd,
        contentHtml,
        faqJsonLd: (target.faqJsonLd || '').slice(0, 25000),
        featuredImageUrl: storedFeaturedImg,
        featuredImageAlt: (target.featuredImageAlt || cleanTitle).slice(0, 300),
        tone: (target.tone || 'Editorial Informatif').slice(0, 60),
        wordCount,
        wordpressCategory: (target.wordpressCategory || 'Artikel').slice(0, 120),
        wordpressTags: target.wordpressTags.slice(0, 15).map((t) => t.slice(0, 120)),
        socialCaptions: {
          instagram: (target.socialCaptions.instagram || '').slice(0, 3000),
          twitter: (target.socialCaptions.twitter || '').slice(0, 1500),
          linkedin: (target.socialCaptions.linkedin || '').slice(0, 3500),
          facebook: (target.socialCaptions.facebook || '').slice(0, 3000),
        },
        pinterestPin: {
          title: (target.pinterestPin.title || cleanTitle).slice(0, 140),
          description: (target.pinterestPin.description || '').slice(0, 800),
          boardName: (target.pinterestPin.boardName || 'Inspirasi').slice(0, 140),
          overlayHeadline: (target.pinterestPin.overlayHeadline || cleanTitle).slice(0, 120),
          imageUrl: storedPinImg,
        },
      };
      normalized.seoScore = analyzeArticleSeo(normalized).score;

      const { error } = await supabaseClient
        .from('articles')
        .upsert(articleToRow(normalized), { onConflict: 'id' });

      if (error) {
        showToast(`Gagal menyimpan ke Supabase: ${error.message}`);
        return null;
      }

      setDraftArticle(normalized);
      await refreshWorkspaceData(supabaseClient, user.id);
      return normalized.id;
    } finally {
      setIsSavingArticle(false);
    }
  };

  const handleSaveChannel = async (
    channelInput: Omit<ChannelDoc, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => {
    if (!supabaseClient || !user?.id) return;
    const channelId =
      channelInput.id || `ch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const docItem: ChannelDoc = {
      id: channelId,
      ownerId: user.id,
      platform: channelInput.platform,
      label: channelInput.label.slice(0, 100),
      endpointUrl: channelInput.endpointUrl.slice(0, 500),
      username: channelInput.username.slice(0, 200),
      credentialToken: channelInput.credentialToken.slice(0, 2000),
      defaultBoardId: channelInput.defaultBoardId.slice(0, 120),
      defaultBoardName: channelInput.defaultBoardName.slice(0, 150),
      autoPublishStatus: channelInput.autoPublishStatus,
      isConnected: channelInput.isConnected,
      lastTestedAt: channelInput.lastTestedAt.slice(0, 60),
    };

    const { error } = await supabaseClient
      .from('channels')
      .upsert(channelToRow(docItem), { onConflict: 'id' });

    if (error) {
      throw new Error(error.message);
    }
    await refreshWorkspaceData(supabaseClient, user.id);
    showToast(`Kanal "${channelInput.label}" disimpan.`);
  };

  const handleUpdateChannelTestState = async (
    channelId: string,
    patch: { isConnected: boolean; lastTestedAt: string; defaultBoardId?: string; defaultBoardName?: string }
  ) => {
    if (!supabaseClient || !user?.id) return;
    const { error } = await supabaseClient
      .from('channels')
      .update({
        is_connected: patch.isConnected,
        last_tested_at: patch.lastTestedAt.slice(0, 60),
        ...(patch.defaultBoardId !== undefined ? { default_board_id: patch.defaultBoardId.slice(0, 120) } : {}),
        ...(patch.defaultBoardName !== undefined ? { default_board_name: patch.defaultBoardName.slice(0, 150) } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('id', channelId)
      .eq('owner_id', user.id);

    if (error) {
      throw new Error(error.message);
    }
    await refreshWorkspaceData(supabaseClient, user.id);
  };

  const handleDeleteChannel = async (channelId: string) => {
    if (!supabaseClient || !user?.id) return;
    const { error } = await supabaseClient
      .from('channels')
      .delete()
      .eq('id', channelId)
      .eq('owner_id', user.id);
    if (error) {
      throw new Error(error.message);
    }
    await refreshWorkspaceData(supabaseClient, user.id);
    showToast('Kanal dihapus.');
  };

  const handleCreateSchedules = async (
    items: Array<{ article: ArticleDoc; channel: ChannelDoc; scheduledFor: string }>
  ) => {
    if (!supabaseClient || !user?.id) return;
    for (const item of items) {
      const scheduleId = `sch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const scheduleDoc: ScheduledPostDoc = {
        id: scheduleId,
        ownerId: user.id,
        articleId: item.article.id,
        articleTitle: item.article.title.slice(0, 220),
        channelId: item.channel.id,
        platform: item.channel.platform,
        channelLabel: item.channel.label.slice(0, 100),
        scheduledFor: item.scheduledFor.slice(0, 60),
        status: 'pending',
        payloadSummary: `${item.channel.platform} · ${item.article.slug}`.slice(0, 1000),
        remotePostId: '',
        publishedUrl: '',
        errorMessage: '',
        executedAt: '',
      };

      const { error } = await supabaseClient.from('scheduled_posts').insert(scheduleToRow(scheduleDoc));
      if (error) {
        throw new Error(error.message);
      }

      await fetch('/api/scheduler/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: scheduleId,
          scheduledFor: item.scheduledFor,
          channel: item.channel,
          article: item.article,
        }),
      });
      registeredJobIdsRef.current.add(scheduleId);
    }
    await refreshWorkspaceData(supabaseClient, user.id);
  };

  const handleExecuteScheduleNow = async (job: ScheduledPostDoc) => {
    if (!supabaseClient || !user?.id) return;
    const article = articles.find((a) => a.id === job.articleId);
    const channel = channels.find((c) => c.id === job.channelId);
    if (!article || !channel) {
      throw new Error('Artikel atau kanal untuk jadwal ini tidak ditemukan.');
    }

    await supabaseClient
      .from('scheduled_posts')
      .update({
        status: 'processing',
        error_message: '',
        updated_at: new Date().toISOString(),
      })
      .eq('id', job.id)
      .eq('owner_id', user.id);

    try {
      const res = await fetch('/api/publish/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel, article, scheduledFor: job.scheduledFor }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Publikasi gagal.');
      }

      await supabaseClient
        .from('scheduled_posts')
        .update({
          status: 'published',
          remote_post_id: String(data.remotePostId || '').slice(0, 200),
          published_url: String(data.publishedUrl || '').slice(0, 1000),
          error_message: '',
          executed_at: String(data.executedAt || new Date().toISOString()).slice(0, 60),
          updated_at: new Date().toISOString(),
        })
        .eq('id', job.id)
        .eq('owner_id', user.id);
      await refreshWorkspaceData(supabaseClient, user.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Eksekusi publikasi gagal.';
      await supabaseClient
        .from('scheduled_posts')
        .update({
          status: 'failed',
          remote_post_id: '',
          published_url: '',
          error_message: msg.slice(0, 1000),
          executed_at: new Date().toISOString().slice(0, 60),
          updated_at: new Date().toISOString(),
        })
        .eq('id', job.id)
        .eq('owner_id', user.id);
      await refreshWorkspaceData(supabaseClient, user.id);
      throw err;
    }
  };

  const handleInstantWordPressPublish = async (article: ArticleDoc, channel: ChannelDoc) => {
    const res = await fetch('/api/publish/execute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel, article }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Gagal menerbitkan ke WordPress.');
    }

    if (supabaseClient && user?.id) {
      const logId = `sch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const scheduleDoc: ScheduledPostDoc = {
        id: logId,
        ownerId: user.id,
        articleId: article.id,
        articleTitle: article.title.slice(0, 220),
        channelId: channel.id,
        platform: channel.platform,
        channelLabel: channel.label.slice(0, 100),
        scheduledFor: new Date().toISOString().slice(0, 60),
        status: 'published',
        payloadSummary: `Publikasi langsung · ${article.slug}`.slice(0, 1000),
        remotePostId: String(data.remotePostId || '').slice(0, 200),
        publishedUrl: String(data.publishedUrl || '').slice(0, 1000),
        errorMessage: '',
        executedAt: String(data.executedAt || new Date().toISOString()).slice(0, 60),
      };
      await supabaseClient.from('scheduled_posts').insert(scheduleToRow(scheduleDoc));
      await refreshWorkspaceData(supabaseClient, user.id);
    }
  };

  const handleCancelSchedule = async (jobId: string) => {
    if (!supabaseClient || !user?.id) return;
    await supabaseClient
      .from('scheduled_posts')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('id', jobId)
      .eq('owner_id', user.id);
    await fetch(`/api/scheduler/jobs/${jobId}`, { method: 'DELETE' });
    await refreshWorkspaceData(supabaseClient, user.id);
    showToast('Jadwal publikasi dibatalkan.');
  };

  const handleRetrySchedule = async (job: ScheduledPostDoc, newTime: string) => {
    if (!supabaseClient || !user?.id) return;
    await supabaseClient
      .from('scheduled_posts')
      .update({
        scheduled_for: newTime.slice(0, 60),
        status: 'pending',
        error_message: '',
        updated_at: new Date().toISOString(),
      })
      .eq('id', job.id)
      .eq('owner_id', user.id);
    registeredJobIdsRef.current.delete(job.id);
    await refreshWorkspaceData(supabaseClient, user.id);
    showToast('Jadwal dimasukkan kembali ke antrean.');
  };

  const handleArchiveArticle = async (article: ArticleDoc) => {
    if (!supabaseClient || !user?.id) return;
    await supabaseClient
      .from('articles')
      .update({
        workflow_stage: 'archived' as WorkflowStage,
        updated_at: new Date().toISOString(),
      })
      .eq('id', article.id)
      .eq('owner_id', user.id);
    await refreshWorkspaceData(supabaseClient, user.id);
    showToast('Artikel diarsipkan.');
  };

  const handleDeleteArticle = async (articleId: string) => {
    if (!supabaseClient || !user?.id) return;
    await supabaseClient
      .from('articles')
      .delete()
      .eq('id', articleId)
      .eq('owner_id', user.id);
    if (draftArticle.id === articleId) {
      setDraftArticle(createEmptyArticle(user.id));
    }
    await refreshWorkspaceData(supabaseClient, user.id);
    showToast('Artikel dihapus dari pustaka.');
  };

  const navItems = useMemo(
    () => [
      { id: 'studio' as const, label: 'Studio Artikel', icon: FileText },
      { id: 'research' as const, label: 'Riset Kata Kunci', icon: Search },
      { id: 'scheduler' as const, label: 'Jadwal & Kalender', icon: CalendarClock },
      { id: 'channels' as const, label: 'Koneksi Kanal', icon: Plug },
      { id: 'library' as const, label: 'Pustaka Konten', icon: FolderOpen },
    ],
    []
  );

  const renderAppearanceControls = () => (
    <div className="p-3.5 border-t border-slate-200 dark:border-slate-800 space-y-3">
      <div>
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
          Tema Workspace
        </div>
        <div className="grid grid-cols-3 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
          <button
            type="button"
            onClick={() => setThemeMode('light')}
            className={`inline-flex items-center justify-center gap-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
              themeMode === 'light'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
            title="Editorial Terang"
          >
            <Sun className="w-3.5 h-3.5" />
            Terang
          </button>
          <button
            type="button"
            onClick={() => setThemeMode('warm')}
            className={`inline-flex items-center justify-center gap-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
              themeMode === 'warm'
                ? 'bg-amber-50 text-amber-950 shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
            title="Kertas Hangat"
          >
            <BookOpen className="w-3.5 h-3.5" />
            Kertas
          </button>
          <button
            type="button"
            onClick={() => setThemeMode('dark')}
            className={`inline-flex items-center justify-center gap-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
              themeMode === 'dark'
                ? 'bg-slate-700 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
            title="Slate Malam"
          >
            <Moon className="w-3.5 h-3.5" />
            Malam
          </button>
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
          Gaya Font Editorial
        </label>
        <select
          value={fontStyle}
          onChange={(e) => setFontStyle(e.target.value as FontStyleId)}
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
        >
          {Object.entries(FONT_STYLE_PRESETS).map(([id, preset]) => (
            <option key={id} value={id}>
              {preset.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );

  if (!authReady) {
    return (
      <div className="min-h-screen theme-canvas bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-teal-700" />
      </div>
    );
  }

  if (passwordRecoveryMode && user) {
    return (
      <div className="min-h-screen theme-canvas bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <form
          onSubmit={handleUpdateRecoveredPassword}
          className="w-full max-w-md theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-7 space-y-4 shadow-sm"
        >
          <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/70 text-teal-700 dark:text-teal-300 inline-flex items-center justify-center">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold font-display text-slate-900 dark:text-slate-100">
              Buat Kata Sandi Baru
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Masukkan kata sandi baru untuk akun <strong>{user.email}</strong>.
            </p>
          </div>
          <input
            type="password"
            value={newPasswordInput}
            onChange={(e) => setNewPasswordInput(e.target.value)}
            placeholder="Minimal 6 karakter"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
          />
          {verificationNotice && (
            <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3.5 py-2">
              {verificationNotice}
            </div>
          )}
          <button
            type="submit"
            disabled={checkingVerification}
            className="w-full py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors"
          >
            {checkingVerification ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}
          </button>
        </form>
      </div>
    );
  }

  if (pendingConfirmationEmail || (user && !isSupabaseEmailConfirmed(user))) {
    const targetEmail = user?.email || pendingConfirmationEmail;
    return (
      <div className="min-h-screen theme-canvas bg-slate-50 dark:bg-slate-950 flex flex-col">
        <header className="h-16 px-6 lg:px-10 theme-surface bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-lg font-bold font-display text-slate-900 dark:text-slate-100">
            <span className="w-7 h-7 rounded-lg bg-teal-700 text-white inline-flex items-center justify-center text-xs font-bold font-mono">
              LP
            </span>
            <span>LokaPress Studio</span>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Kembali
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-lg theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-7 space-y-5 shadow-sm">
            <div className="w-11 h-11 rounded-xl bg-teal-50 dark:bg-teal-950/70 text-teal-700 dark:text-teal-300 inline-flex items-center justify-center">
              <MailCheck className="w-5 h-5" />
            </div>

            <div className="space-y-2">
              <h1 className="text-xl font-bold font-display text-slate-900 dark:text-slate-100">
                Konfirmasi email Anda untuk masuk ke Supabase Workspace
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Tautan konfirmasi telah dikirim ke <strong>{targetEmail}</strong>. Klik tautan di email Anda agar akun aktif dan siap menyimpan artikel ke database Supabase.
              </p>
            </div>

            {verificationNotice && (
              <div className="text-xs text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded-lg px-3.5 py-2.5">
                {verificationNotice}
              </div>
            )}

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={handleRefreshVerification}
                disabled={checkingVerification}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors"
              >
                {checkingVerification ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                <span>Saya Sudah Klik Tautan Konfirmasi (Muat Ulang)</span>
              </button>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={checkingVerification}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
                >
                  Kirim Ulang Email
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
                >
                  Masuk ke Halaman Login
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (!user) {
    return (
      <LandingPage
        supabaseConfigured={supabaseConfigured}
        supabaseConfigIssue={supabaseConfigIssue}
        themeMode={themeMode}
        onChangeTheme={setThemeMode}
        fontStyle={fontStyle}
        onChangeFontStyle={setFontStyle}
        signingIn={signingIn}
        authError={authError}
        onClearAuthError={() => setAuthError('')}
        onGoogleAuth={handleSignInGoogle}
        onEmailSignIn={handleEmailSignIn}
        onEmailRegister={handleEmailRegister}
        onPasswordReset={handlePasswordReset}
      />
    );
  }

  const connectedChannelsCount = channels.filter((c) => c.isConnected).length;
  const pendingSchedulesCount = scheduledPosts.filter((p) => p.status === 'pending').length;

  return (
    <div className="min-h-screen theme-canvas bg-slate-50 dark:bg-slate-950 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 theme-surface bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shrink-0">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200 dark:border-slate-800">
          <span className="w-7 h-7 rounded-lg bg-teal-700 text-white inline-flex items-center justify-center text-xs font-bold font-mono shrink-0">
            LP
          </span>
          <span className="text-base font-bold font-display tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
            LokaPress Studio
          </span>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-50 dark:bg-teal-950/70 text-teal-900 dark:text-teal-200'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`w-4 h-4 ${
                      active ? 'text-teal-700 dark:text-teal-400' : 'text-slate-400'
                    }`}
                  />
                  {item.label}
                </span>
                {item.id === 'scheduler' && (
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {pendingSchedulesCount}
                  </span>
                )}
                {item.id === 'channels' && (
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {connectedChannelsCount}/{channels.length}
                  </span>
                )}
                {item.id === 'library' && (
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {articles.length}
                  </span>
                )}
              </button>
            );
          })}

          <div className="pt-3 mt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white rounded-lg transition-colors whitespace-nowrap"
            >
              <HelpCircle className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              Panduan &amp; Integrasi Kanal
            </button>
          </div>
        </nav>

        {renderAppearanceControls()}

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="text-xs">
            <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
              {getUserDisplayName(user)}
            </div>
            <div className="text-slate-500 dark:text-slate-400 truncate">{user.email}</div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] theme-surface bg-white dark:bg-slate-900 h-full flex flex-col border-r border-slate-200 dark:border-slate-800 z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <span className="text-base font-bold font-display text-slate-900 dark:text-slate-100">
                LokaPress Studio
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg ${
                      active
                        ? 'bg-teal-50 dark:bg-teal-950/70 text-teal-900 dark:text-teal-200'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setGuideOpen(true);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 rounded-lg"
              >
                <HelpCircle className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                Panduan Pakai
              </button>
            </nav>

            {renderAppearanceControls()}

            <div className="p-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 theme-surface bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">LokaPress</span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {VIEW_TITLES[activeView]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <HelpCircle className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              Cara Pakai
            </button>

            <button
              type="button"
              onClick={() => {
                setDraftArticle(createEmptyArticle(user.id));
                setActiveView('studio');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Artikel Baru
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {toastMessage && (
            <div className="mb-4 flex items-center gap-2 px-4 py-2.5 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200 rounded-lg text-xs">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{toastMessage}</span>
            </div>
          )}

          {activeView === 'studio' && (
            <ArticleStudioView
              article={draftArticle}
              channels={channels}
              isSaving={isSavingArticle}
              onChangeArticle={setDraftArticle}
              onSaveArticle={handleSaveArticle}
              onScheduleShortcut={(articleId) => {
                setPreselectedScheduleArticleId(articleId);
                setActiveView('scheduler');
              }}
              onInstantWordPressPublish={handleInstantWordPressPublish}
              onGoToResearch={() => setActiveView('research')}
            />
          )}

          {activeView === 'research' && (
            <KeywordResearchView
              onSelectForArticle={(payload) => {
                const fresh = createEmptyArticle(user.id);
                setDraftArticle({
                  ...fresh,
                  title: payload.topic,
                  slug: slugify(payload.topic),
                  focusKeyword: payload.focusKeyword,
                  secondaryKeywords: payload.secondaryKeywords.slice(0, 15),
                  language: payload.language,
                });
                setActiveView('studio');
              }}
            />
          )}

          {activeView === 'scheduler' && (
            <SchedulerView
              articles={articles}
              channels={channels}
              scheduledPosts={scheduledPosts}
              preselectedArticleId={preselectedScheduleArticleId}
              onCreateSchedules={handleCreateSchedules}
              onExecuteNow={handleExecuteScheduleNow}
              onCancelSchedule={handleCancelSchedule}
              onRetrySchedule={handleRetrySchedule}
              onGoToChannels={() => setActiveView('channels')}
            />
          )}

          {activeView === 'channels' && (
            <ChannelsView
              channels={channels}
              onSaveChannel={handleSaveChannel}
              onDeleteChannel={handleDeleteChannel}
              onUpdateChannelTestState={handleUpdateChannelTestState}
            />
          )}

          {activeView === 'library' && (
            <LibraryView
              articles={articles}
              onOpenArticle={(item) => {
                setDraftArticle(item);
                setActiveView('studio');
              }}
              onScheduleArticle={(articleId) => {
                setPreselectedScheduleArticleId(articleId);
                setActiveView('scheduler');
              }}
              onArchiveArticle={handleArchiveArticle}
              onDeleteArticle={handleDeleteArticle}
              onNewArticle={() => {
                setDraftArticle(createEmptyArticle(user.id));
                setActiveView('studio');
              }}
            />
          )}
        </main>
      </div>

      <GuideModal
        isOpen={guideOpen}
        onClose={() => setGuideOpen(false)}
        onNavigateView={(view) => setActiveView(view)}
      />
    </div>
  );
}
