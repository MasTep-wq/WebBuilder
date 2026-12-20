import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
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
} from 'lucide-react';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from './lib/firebase';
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
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');
  const [verificationNotice, setVerificationNotice] = useState('');
  const [checkingVerification, setCheckingVerification] = useState(false);
  const [, setAuthTick] = useState(0);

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
    void testFirestoreConnection();
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (currentUser) {
        setDraftArticle((prev) =>
          prev.ownerId === currentUser.uid ? prev : createEmptyArticle(currentUser.uid)
        );
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady || !user?.uid) {
      setArticles([]);
      setChannels([]);
      setScheduledPosts([]);
      return;
    }

    const uid = user.uid;

    const articlesQuery = query(
      collection(db, 'articles'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const unsubArticles = onSnapshot(
      articlesQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          ...(d.data() as Omit<ArticleDoc, 'id'>),
          id: d.id,
        }));
        setArticles(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'articles')
    );

    const channelsQuery = query(
      collection(db, 'channels'),
      where('ownerId', '==', uid),
      limit(30)
    );
    const unsubChannels = onSnapshot(
      channelsQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          ...(d.data() as Omit<ChannelDoc, 'id'>),
          id: d.id,
        }));
        setChannels(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'channels')
    );

    const scheduleQuery = query(
      collection(db, 'scheduledPosts'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const unsubSchedules = onSnapshot(
      scheduleQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          ...(d.data() as Omit<ScheduledPostDoc, 'id'>),
          id: d.id,
        }));
        setScheduledPosts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'scheduledPosts')
    );

    return () => {
      unsubArticles();
      unsubChannels();
      unsubSchedules();
    };
  }, [authReady, user?.uid]);

  useEffect(() => {
    if (!user?.uid) return;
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
        for (const serverJob of data.jobs || []) {
          if (serverJob.status !== 'published' && serverJob.status !== 'failed') continue;
          const localJob = scheduledPosts.find((p) => p.id === serverJob.id);
          if (!localJob || localJob.status === serverJob.status) continue;

          try {
            await updateDoc(doc(db, 'scheduledPosts', localJob.id), {
              status: serverJob.status,
              remotePostId: (serverJob.remotePostId || '').slice(0, 200),
              publishedUrl: (serverJob.publishedUrl || '').slice(0, 1000),
              errorMessage: (serverJob.errorMessage || '').slice(0, 1000),
              executedAt: (serverJob.executedAt || new Date().toISOString()).slice(0, 60),
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.UPDATE, `scheduledPosts/${localJob.id}`);
          }
        }
      } catch {
        // Ignore transient poll error
      }
    }, 15000);

    return () => clearInterval(timer);
  }, [user?.uid, scheduledPosts, articles, channels]);

  const mapAuthError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password') || msg.includes('auth/user-not-found')) {
      return 'Email atau kata sandi tidak sesuai. Periksa kembali atau gunakan Lupa Kata Sandi.';
    }
    if (msg.includes('auth/email-already-in-use')) {
      return 'Alamat email ini sudah terdaftar. Silakan masuk atau atur ulang kata sandi.';
    }
    if (msg.includes('auth/weak-password')) {
      return 'Kata sandi terlalu lemah. Gunakan minimal 6 karakter.';
    }
    if (msg.includes('auth/invalid-email')) {
      return 'Format alamat email tidak valid.';
    }
    if (msg.includes('auth/too-many-requests')) {
      return 'Terlalu banyak percobaan masuk. Tunggu beberapa menit sebelum mencoba lagi.';
    }
    if (msg.includes('auth/popup-closed-by-user')) {
      return 'Jendela masuk Google ditutup sebelum proses selesai.';
    }
    if (msg.includes('auth/operation-not-allowed')) {
      return 'Login Email & Sandi belum diaktifkan di Firebase Console. Silakan klik "Lanjutkan dengan Akun Google" di atas untuk langsung masuk.';
    }
    return msg || 'Terjadi kendala saat autentikasi. Coba lagi.';
  };

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(mapAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailSignIn = async (email: string, password: string) => {
    setSigningIn(true);
    setAuthError('');
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      setAuthError(mapAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailRegister = async (name: string, email: string, password: string) => {
    setSigningIn(true);
    setAuthError('');
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      if (name.trim()) {
        await updateProfile(cred.user, { displayName: name.trim() });
      }
      await sendEmailVerification(cred.user);
      setVerificationNotice(`Email verifikasi telah dikirim ke ${email}.`);
    } catch (err) {
      setAuthError(mapAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handlePasswordReset = async (email: string) => {
    setSigningIn(true);
    setAuthError('');
    try {
      await sendPasswordResetEmail(auth, email);
    } catch (err) {
      setAuthError(mapAuthError(err));
      throw err;
    } finally {
      setSigningIn(false);
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    setCheckingVerification(true);
    setVerificationNotice('');
    try {
      await sendEmailVerification(auth.currentUser);
      setVerificationNotice(`Tautan verifikasi baru dikirim ke ${auth.currentUser.email}.`);
    } catch (err) {
      setVerificationNotice(mapAuthError(err));
    } finally {
      setCheckingVerification(false);
    }
  };

  const handleRefreshVerification = async () => {
    if (!auth.currentUser) return;
    setCheckingVerification(true);
    setVerificationNotice('');
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      const refreshed = auth.currentUser;
      setUser(refreshed);
      setAuthTick((c) => c + 1);
      setVerificationNotice(
        refreshed?.emailVerified
          ? ''
          : 'Status masih belum terverifikasi. Klik tautan pada email Anda terlebih dahulu.'
      );
      setCheckingVerification(false);
      return;
    } catch (err) {
      setVerificationNotice(mapAuthError(err));
    } finally {
      setCheckingVerification(false);
    }
  };

  const handleSaveArticle = async (overrideArticle?: ArticleDoc): Promise<string | null> => {
    if (!user?.uid) return null;
    const target = overrideArticle || draftArticle;
    const cleanTitle = (target.title || target.focusKeyword || 'Artikel Tanpa Judul').trim().slice(0, 220);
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
        ownerId: user.uid,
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

      const exists = articles.some((a) => a.id === normalized.id);
      const docRef = doc(db, 'articles', normalized.id);

      const mutableFields = {
        title: normalized.title,
        slug: normalized.slug,
        focusKeyword: normalized.focusKeyword,
        secondaryKeywords: normalized.secondaryKeywords,
        metaTitle: normalized.metaTitle,
        metaDescription: normalized.metaDescription,
        excerpt: normalized.excerpt,
        contentMarkdown: normalized.contentMarkdown,
        contentHtml: normalized.contentHtml,
        faqJsonLd: normalized.faqJsonLd,
        featuredImageUrl: normalized.featuredImageUrl,
        featuredImageAlt: normalized.featuredImageAlt,
        language: normalized.language,
        tone: normalized.tone,
        wordCount: normalized.wordCount,
        seoScore: normalized.seoScore,
        workflowStage: normalized.workflowStage,
        wordpressCategory: normalized.wordpressCategory,
        wordpressTags: normalized.wordpressTags,
        socialCaptions: normalized.socialCaptions,
        pinterestPin: normalized.pinterestPin,
        updatedAt: serverTimestamp(),
      };

      if (exists) {
        await updateDoc(docRef, mutableFields);
      } else {
        await setDoc(docRef, {
          ownerId: user.uid,
          ...mutableFields,
          createdAt: serverTimestamp(),
        });
      }

      setDraftArticle(normalized);
      return normalized.id;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `articles/${target.id}`);
      return null;
    } finally {
      setIsSavingArticle(false);
    }
  };

  const handleSaveChannel = async (
    channelInput: Omit<ChannelDoc, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => {
    if (!user?.uid) return;
    const channelId =
      channelInput.id || `ch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    try {
      await setDoc(doc(db, 'channels', channelId), {
        ownerId: user.uid,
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
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast(`Kanal "${channelInput.label}" disimpan.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `channels/${channelId}`);
    }
  };

  const handleUpdateChannelTestState = async (
    channelId: string,
    patch: { isConnected: boolean; lastTestedAt: string; defaultBoardId?: string; defaultBoardName?: string }
  ) => {
    try {
      await updateDoc(doc(db, 'channels', channelId), {
        isConnected: patch.isConnected,
        lastTestedAt: patch.lastTestedAt.slice(0, 60),
        ...(patch.defaultBoardId !== undefined ? { defaultBoardId: patch.defaultBoardId.slice(0, 120) } : {}),
        ...(patch.defaultBoardName !== undefined ? { defaultBoardName: patch.defaultBoardName.slice(0, 150) } : {}),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `channels/${channelId}`);
    }
  };

  const handleDeleteChannel = async (channelId: string) => {
    try {
      await deleteDoc(doc(db, 'channels', channelId));
      showToast('Kanal dihapus.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `channels/${channelId}`);
    }
  };

  const handleCreateSchedules = async (
    items: Array<{ article: ArticleDoc; channel: ChannelDoc; scheduledFor: string }>
  ) => {
    if (!user?.uid) return;
    for (const item of items) {
      const scheduleId = `sch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      try {
        await setDoc(doc(db, 'scheduledPosts', scheduleId), {
          ownerId: user.uid,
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
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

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
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `scheduledPosts/${scheduleId}`);
      }
    }
  };

  const handleExecuteScheduleNow = async (job: ScheduledPostDoc) => {
    const article = articles.find((a) => a.id === job.articleId);
    const channel = channels.find((c) => c.id === job.channelId);
    if (!article || !channel) {
      throw new Error('Artikel atau kanal untuk jadwal ini tidak ditemukan.');
    }

    await updateDoc(doc(db, 'scheduledPosts', job.id), {
      status: 'processing',
      remotePostId: job.remotePostId || '',
      publishedUrl: job.publishedUrl || '',
      errorMessage: '',
      executedAt: job.executedAt || '',
      updatedAt: serverTimestamp(),
    });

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

      await updateDoc(doc(db, 'scheduledPosts', job.id), {
        status: 'published',
        remotePostId: String(data.remotePostId || '').slice(0, 200),
        publishedUrl: String(data.publishedUrl || '').slice(0, 1000),
        errorMessage: '',
        executedAt: String(data.executedAt || new Date().toISOString()).slice(0, 60),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Eksekusi publikasi gagal.';
      await updateDoc(doc(db, 'scheduledPosts', job.id), {
        status: 'failed',
        remotePostId: '',
        publishedUrl: '',
        errorMessage: msg.slice(0, 1000),
        executedAt: new Date().toISOString().slice(0, 60),
        updatedAt: serverTimestamp(),
      });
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

    if (user?.uid) {
      const logId = `sch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await setDoc(doc(db, 'scheduledPosts', logId), {
        ownerId: user.uid,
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
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  };

  const handleCancelSchedule = async (jobId: string) => {
    try {
      await updateDoc(doc(db, 'scheduledPosts', jobId), {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });
      await fetch(`/api/scheduler/jobs/${jobId}`, { method: 'DELETE' });
      showToast('Jadwal publikasi dibatalkan.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `scheduledPosts/${jobId}`);
    }
  };

  const handleRetrySchedule = async (job: ScheduledPostDoc, newTime: string) => {
    try {
      await updateDoc(doc(db, 'scheduledPosts', job.id), {
        scheduledFor: newTime.slice(0, 60),
        status: 'pending',
        payloadSummary: job.payloadSummary,
        errorMessage: '',
        updatedAt: serverTimestamp(),
      });
      registeredJobIdsRef.current.delete(job.id);
      showToast('Jadwal dimasukkan kembali ke antrean.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `scheduledPosts/${job.id}`);
    }
  };

  const handleArchiveArticle = async (article: ArticleDoc) => {
    try {
      await updateDoc(doc(db, 'articles', article.id), {
        workflowStage: 'archived' as WorkflowStage,
        updatedAt: serverTimestamp(),
      });
      showToast('Artikel diarsipkan.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `articles/${article.id}`);
    }
  };

  const handleDeleteArticle = async (articleId: string) => {
    try {
      await deleteDoc(doc(db, 'articles', articleId));
      if (draftArticle.id === articleId && user?.uid) {
        setDraftArticle(createEmptyArticle(user.uid));
      }
      showToast('Artikel dihapus dari pustaka.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `articles/${articleId}`);
    }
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

  if (!user) {
    return (
      <LandingPage
        themeMode={themeMode}
        onChangeTheme={setThemeMode}
        fontStyle={fontStyle}
        onChangeFontStyle={setFontStyle}
        signingIn={signingIn}
        authError={authError}
        onClearAuthError={() => setAuthError('')}
        onGoogleAuth={handleSignIn}
        onEmailSignIn={handleEmailSignIn}
        onEmailRegister={handleEmailRegister}
        onPasswordReset={handlePasswordReset}
      />
    );
  }

  if (!user.emailVerified) {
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
            onClick={() => signOut(auth)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-lg theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-7 space-y-5 shadow-sm">
            <div className="w-11 h-11 rounded-xl bg-teal-50 dark:bg-teal-950/70 text-teal-700 dark:text-teal-300 inline-flex items-center justify-center">
              <MailCheck className="w-5 h-5" />
            </div>

            <div className="space-y-2">
              <h1 className="text-xl font-bold font-display text-slate-900 dark:text-slate-100">
                Verifikasi alamat email Anda untuk mengaktifkan Cloud Workspace
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Kami telah mengirim tautan konfirmasi ke <strong>{user.email}</strong>. Aturan keamanan database membutuhkan email terverifikasi agar artikel, kredensial WordPress, dan jadwal posting Anda tersimpan aman.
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
                <span>Saya Sudah Klik Tautan Verifikasi (Muat Ulang)</span>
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
                  onClick={handleSignIn}
                  disabled={signingIn}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
                >
                  Masuk Instan via Google
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>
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
              {user.displayName || 'Editor'}
            </div>
            <div className="text-slate-500 dark:text-slate-400 truncate">{user.email}</div>
          </div>
          <button
            type="button"
            onClick={() => signOut(auth)}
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
                onClick={() => signOut(auth)}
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
                setDraftArticle(createEmptyArticle(user.uid));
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
                const fresh = createEmptyArticle(user.uid);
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
                setDraftArticle(createEmptyArticle(user.uid));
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
