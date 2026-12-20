import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bookmark,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  FileText,
  Gauge,
  Globe,
  Images,
  LayoutTemplate,
  Loader2,
  Mail,
  Moon,
  Search,
  Share2,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import type { AppThemeMode, FontStyleId } from '../types/studio';
import { PRESET_ASSETS } from './PinDesignerModal';

type AuthTabMode = 'login' | 'register' | 'reset';

interface LandingPageProps {
  supabaseConfigured?: boolean;
  supabaseConfigIssue?: '' | 'postgres_uri' | 'invalid_url';
  themeMode: AppThemeMode;
  onChangeTheme: (mode: AppThemeMode) => void;
  fontStyle: FontStyleId;
  onChangeFontStyle: (style: FontStyleId) => void;
  signingIn: boolean;
  authError: string;
  onClearAuthError: () => void;
  onGoogleAuth: () => Promise<void>;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onEmailRegister: (name: string, email: string, password: string) => Promise<void>;
  onPasswordReset: (email: string) => Promise<void>;
}

const FONT_STYLE_OPTIONS: Array<{ id: FontStyleId; label: string; sample: string }> = [
  { id: 'modern', label: 'Modern Editorial', sample: 'Plus Jakarta Sans + DM Sans' },
  { id: 'editorial', label: 'Majalah Klasik', sample: 'Fraunces + Source Serif 4' },
  { id: 'geometric', label: 'Studio Geometris', sample: 'Outfit + DM Sans' },
  { id: 'literary', label: 'Jurnal Sastra', sample: 'Playfair Display + Lora' },
];

const HOW_IT_WORKS_STEPS = [
  {
    number: '01',
    title: 'Riset Kata Kunci Google Search',
    menuName: 'Riset Kata Kunci',
    icon: Search,
    description:
      'Masukkan topik utama di menu Riset Kata Kunci. Sistem menganalisis Google Search secara langsung untuk menemukan kata kunci fokus, turunan LSI, niat pencarian pembaca, serta daftar pertanyaan People Also Ask.',
    checklist: [
      'Pilih Bahasa Indonesia atau Inggris sesuai target audiens blog.',
      'Tinjau sudut pandang artikel yang direkomendasikan dari hasil pencarian nyata.',
      'Klik "Gunakan untuk Artikel" untuk memindahkan riset langsung ke Studio Artikel.',
    ],
  },
  {
    number: '02',
    title: 'Pilih Template & Buat Artikel AI',
    menuName: 'Studio Artikel',
    icon: LayoutTemplate,
    description:
      'Tentukan salah satu dari 4 struktur artikel (Editorial Majalah, Panduan Langkah, Listicle Visual, atau Studi Kasus & Tabel) dan nada tulisan, lalu klik Buat Artikel AI.',
    checklist: [
      'AI menghasilkan judul SEO, slug bersih, meta title/description, dan isi H2/H3 terstruktur.',
      'Dilengkapi skema FAQ JSON-LD otomatis agar artikel siap tampil di cuplikan kaya Google.',
      'Tersedia caption khusus untuk Instagram, X/Twitter, LinkedIn, Facebook, dan deskripsi Pin.',
    ],
  },
  {
    number: '03',
    title: 'Cari Foto Konten Gratis & Desain Pin',
    menuName: 'Galeri & Desainer Visual',
    icon: Images,
    description:
      'Klik "Cari Foto Konten" untuk menarik foto berlisensi CC0 & Wikimedia yang relevan dengan subjudul artikel tanpa perlu meminta atau membayar API key foto eksternal.',
    checklist: [
      'Gunakan tombol "Sisipkan 3 Foto ke Isi Artikel" agar gambar otomatis ditempatkan di bawah H2.',
      'Atur sampul blog 16:9 atau Pin Pinterest vertikal 2:3 dengan editor kanvas tipografi bawaan.',
      'Foto lokal otomatis disimpan ke penyimpanan aman sebelum diterbitkan ke WordPress.',
    ],
  },
  {
    number: '04',
    title: 'Audit Skor SEO 12 Poin & Tata Letak Blog',
    menuName: 'Panel Audit SEO',
    icon: Gauge,
    description:
      'Setiap perubahan pada judul, kata kunci, paragraf pembuka, maupun alt text gambar langsung dihitung dalam Audit SEO 12 Poin lengkap dengan pratinjau SERP Google.',
    checklist: [
      'Klik "Optimalkan Otomatis" bila ada poin SEO yang masih berwarna kuning atau merah.',
      'Pilih 4 variasi tata letak pembaca (Klasik, Majalah Visual, Kartu Ringkasan, Jurnal Minimalis).',
      'Salin HTML blog atau skema JSON-LD dalam satu klik bila ingin menempel manual.',
    ],
  },
  {
    number: '05',
    title: 'Hubungkan Kanal & Jadwalkan Publikasi',
    menuName: 'Koneksi Kanal & Jadwal',
    icon: CalendarClock,
    description:
      'Simpan kredensial WordPress REST API, Pinterest API v5, atau Webhook media sosial di menu Koneksi Kanal, uji koneksi sekali, lalu jadwalkan waktu tayang otomatis.',
    checklist: [
      'Status artikel bisa diatur langsung sebagai Terbit, Draf, atau Terjadwal di WordPress.',
      'Gambar sampul dan foto di dalam artikel otomatis diunggah ke Media Library WordPress.',
      'Pantau antrean berhasil, gagal, atau uji ulang jadwal dari halaman Jadwal & Kalender.',
    ],
  },
];

const CHANNEL_GUIDES = [
  {
    id: 'wordpress',
    title: 'WordPress (REST API)',
    subtitle: 'Publikasi artikel, unggah gambar Media Library, kategori & tag',
    icon: Globe,
    endpointHint: 'https://domainanda.com',
    steps: [
      'Buka Dasbor Admin WordPress Anda → menu Pengguna → Profil.',
      'Gulir ke bagian Kata Sandi Aplikasi (Application Passwords), buat nama baru lalu salin sandinya.',
      'Di LokaPress → Koneksi Kanal, isi URL situs, Username WP, dan Application Password tersebut, lalu klik Uji Koneksi.',
    ],
  },
  {
    id: 'pinterest',
    title: 'Pinterest (API v5 / Webhook)',
    subtitle: 'Posting Pin vertikal 2:3 dengan judul, deskripsi & tautan artikel',
    icon: Bookmark,
    endpointHint: 'https://api.pinterest.com/v5/pins (atau URL Webhook)',
    steps: [
      'Siapkan OAuth2 Access Token dari Pinterest Developer Portal (izin boards:read dan pins:write).',
      'Masukkan token di Koneksi Kanal lalu klik "Uji Koneksi" untuk menarik daftar Board otomatis.',
      'Atau arahkan ke URL Webhook Make/n8n jika Anda memakai skenario relay tanpa API developer.',
    ],
  },
  {
    id: 'social',
    title: 'Media Sosial & Webhook',
    subtitle: 'Distribusi caption ke Instagram, Facebook Page, X, dan LinkedIn',
    icon: Share2,
    endpointHint: 'https://hook.eu2.make.com/... atau URL n8n/Zapier',
    steps: [
      'Buat skenario Webhook di Make.com, n8n, atau Zapier lalu salin URL Webhook-nya.',
      'Pilih platform tujuan di Koneksi Kanal (Instagram, Facebook, X, LinkedIn, atau Webhook Kustom).',
      'Saat jadwal berjalan, LokaPress mengirim JSON lengkap berisi judul, tautan gambar, dan caption masing-masing platform.',
    ],
  },
];

const FAQ_ITEMS = [
  {
    q: 'Apakah saya perlu mendaftar atau membayar API key foto eksternal seperti Pexels?',
    a: 'Tidak perlu. Fitur Cari Foto Konten di LokaPress Studio mengambil foto berlisensi bebas royalti (CC0 dan Wikimedia Commons) secara otomatis tanpa perlu kunci API tambahan.',
  },
  {
    q: 'Bagaimana cara kerja penjadwalan otomatis ke WordPress?',
    a: 'Anda cukup menghubungkan situs WordPress menggunakan Username dan Application Password bawaan WordPress (tanpa menginstal plugin tambahan). Saat waktu jadwal tiba, server mengunggah foto sampul serta foto dalam isi artikel ke Media Library WordPress lalu menerbitkan artikel sesuai status pilihan Anda.',
  },
  {
    q: 'Apa perbedaan masuk dengan Google dan daftar menggunakan Email?',
    a: 'Masuk dengan Google langsung memverifikasi akun Anda secara otomatis sehingga Anda bisa langsung menulis dan menyimpan artikel ke cloud. Jika Anda mendaftar dengan Email dan Kata Sandi, klik tautan verifikasi yang dikirim ke inbox email Anda untuk mengaktifkan penyimpanan cloud.',
  },
  {
    q: 'Apakah tampilan blog dan jenis hurufnya bisa disesuaikan?',
    a: 'Ya. Anda dapat memilih 3 tema ruang kerja (Terang, Kertas Hangat, Slate Malam), 4 pasangan font editorial, 4 template struktur penulisan AI, dan 4 gaya tata letak pembaca di panel pratinjau blog.',
  },
];

function AuthFormCard({
  supabaseConfigured = true,
  supabaseConfigIssue = '',
  mode,
  onChangeMode,
  signingIn,
  authError,
  onClearAuthError,
  onGoogleAuth,
  onEmailSignIn,
  onEmailRegister,
  onPasswordReset,
  onCloseModal,
}: {
  supabaseConfigured?: boolean;
  supabaseConfigIssue?: '' | 'postgres_uri' | 'invalid_url';
  mode: AuthTabMode;
  onChangeMode: (next: AuthTabMode) => void;
  signingIn: boolean;
  authError: string;
  onClearAuthError: () => void;
  onGoogleAuth: () => Promise<void>;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onEmailRegister: (name: string, email: string, password: string) => Promise<void>;
  onPasswordReset: (email: string) => Promise<void>;
  onCloseModal?: () => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState('');
  const [resetSent, setResetSent] = useState(false);

  const activeError = localError || authError;

  const switchMode = (next: AuthTabMode) => {
    setLocalError('');
    setResetSent(false);
    onClearAuthError();
    onChangeMode(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    onClearAuthError();

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setLocalError('Masukkan alamat email yang valid.');
      return;
    }

    if (mode === 'reset') {
      try {
        await onPasswordReset(cleanEmail);
        setResetSent(true);
      } catch {
        // Error surfaced via authError
      }
      return;
    }

    if (password.length < 6) {
      setLocalError('Kata sandi minimal 6 karakter.');
      return;
    }

    if (mode === 'register') {
      if (!name.trim()) {
        setLocalError('Masukkan nama lengkap atau nama studio Anda.');
        return;
      }
      await onEmailRegister(name.trim(), cleanEmail, password);
    } else {
      await onEmailSignIn(cleanEmail, password);
    }
  };

  return (
    <div className="theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7 shadow-sm">
      <div className="flex items-start justify-between gap-4 mb-5">
        <div>
          <h3 className="text-lg font-bold font-display text-slate-900 dark:text-slate-100">
            {mode === 'login'
              ? 'Masuk ke LokaPress Studio'
              : mode === 'register'
                ? 'Daftar Akun Workspace'
                : 'Atur Ulang Kata Sandi'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {mode === 'login'
              ? 'Lanjutkan draf artikel, audit SEO, dan jadwal publikasi Anda.'
              : mode === 'register'
                ? 'Simpan artikel, koneksi kanal WordPress, dan jadwal posting di cloud.'
                : 'Masukkan email akun Anda untuk menerima tautan pemulihan sandi.'}
          </p>
        </div>
        {onCloseModal && (
          <button
            type="button"
            onClick={onCloseModal}
            className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Tutup formulir autentikasi"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {!supabaseConfigured && (
        <div className="mb-4 text-xs text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg px-3.5 py-3 space-y-1.5 leading-relaxed">
          <div className="font-semibold">
            {supabaseConfigIssue === 'postgres_uri'
              ? 'Format URL Supabase Keliru (Jangan Pakai postgresql://)'
              : supabaseConfigIssue === 'invalid_url'
                ? 'Format URL Supabase Tidak Valid'
                : 'Konfigurasi Supabase Diperlukan'}
          </div>
          {supabaseConfigIssue === 'postgres_uri' ? (
            <p>
              Anda memasukkan Connection String database (<span className="font-mono">postgresql://...</span>). Untuk{' '}
              <span className="font-mono">VITE_SUPABASE_URL</span>, gunakan <strong>Project URL</strong> berbentuk{' '}
              <span className="font-mono">https://kodeproyek.supabase.co</span> dari menu{' '}
              <strong>Supabase → Project Settings → Data API / API</strong>.
            </p>
          ) : (
            <p>
              Isi <span className="font-mono">VITE_SUPABASE_URL</span> (berbentuk{' '}
              <span className="font-mono">https://kodeproyek.supabase.co</span>) dan{' '}
              <span className="font-mono">VITE_SUPABASE_ANON_KEY</span> di panel Variables/Secrets hosting, lalu jalankan{' '}
              <span className="font-mono">supabase-schema.sql</span> di SQL Editor Supabase.
            </p>
          )}
        </div>
      )}

      {mode !== 'reset' && (
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 mb-5">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`py-2 text-xs font-semibold rounded-md transition-colors ${
              mode === 'login'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Masuk
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`py-2 text-xs font-semibold rounded-md transition-colors ${
              mode === 'register'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Daftar Baru
          </button>
        </div>
      )}

      {mode !== 'reset' && (
        <>
          <button
            type="button"
            onClick={() => {
              setLocalError('');
              onClearAuthError();
              void onGoogleAuth();
            }}
            disabled={signingIn}
            className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/80 rounded-lg transition-colors"
          >
            {signingIn ? (
              <Loader2 className="w-4 h-4 animate-spin text-teal-700" />
            ) : (
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
            )}
            <span>Lanjutkan dengan Akun Google</span>
          </button>

          <div className="relative my-5 flex items-center">
            <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
            <span className="px-3 text-[11px] font-medium text-slate-400">atau gunakan email</span>
            <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
          </div>
        </>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        {mode === 'register' && (
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Nama Lengkap / Nama Redaksi
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Tim Editorial Loka"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
              autoComplete="name"
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Alamat Email
          </label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nama@domainanda.com"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
            autoComplete="email"
          />
        </div>

        {mode !== 'reset' && (
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Kata Sandi
              </label>
              {mode === 'login' && (
                <button
                  type="button"
                  onClick={() => switchMode('reset')}
                  className="text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline"
                >
                  Lupa kata sandi?
                </button>
              )}
            </div>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 pl-3 pr-10 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label={showPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        )}

        {activeError && (
          <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3.5 py-2.5 leading-relaxed">
            {activeError}
          </div>
        )}

        {resetSent && mode === 'reset' && (
          <div className="text-xs text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 rounded-lg px-3.5 py-2.5 leading-relaxed">
            Tautan pengaturan ulang kata sandi telah dikirim ke <strong>{email}</strong>. Periksa inbox atau folder spam Anda.
          </div>
        )}

        <button
          type="submit"
          disabled={signingIn}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors"
        >
          {signingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
          <span>
            {mode === 'login'
              ? 'Masuk dengan Email'
              : mode === 'register'
                ? 'Daftar & Kirim Verifikasi'
                : 'Kirim Tautan Pemulihan'}
          </span>
        </button>

        {mode === 'reset' && (
          <button
            type="button"
            onClick={() => switchMode('login')}
            className="w-full py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          >
            Kembali ke halaman Masuk
          </button>
        )}
      </form>
    </div>
  );
}

export const LandingPage: React.FC<LandingPageProps> = ({
  supabaseConfigured = true,
  supabaseConfigIssue = '',
  themeMode,
  onChangeTheme,
  fontStyle,
  onChangeFontStyle,
  signingIn,
  authError,
  onClearAuthError,
  onGoogleAuth,
  onEmailSignIn,
  onEmailRegister,
  onPasswordReset,
}) => {
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authTabMode, setAuthTabMode] = useState<AuthTabMode>('register');
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [previewLayout, setPreviewLayout] = useState<'classic' | 'magazine' | 'digest'>('magazine');

  const openAuthModal = (mode: AuthTabMode) => {
    onClearAuthError();
    setAuthTabMode(mode);
    setAuthModalOpen(true);
  };

  const activeStep = HOW_IT_WORKS_STEPS[activeStepIdx];
  const ActiveStepIcon = activeStep.icon;

  return (
    <div className="min-h-screen theme-canvas bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800/80 theme-surface bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-6">
          <a
            href="#"
            className="flex items-center gap-2.5 text-lg font-bold font-display tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            <span className="w-7 h-7 rounded-lg bg-teal-700 text-white inline-flex items-center justify-center text-xs font-bold font-mono">
              LP
            </span>
            <span>LokaPress Studio</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a
              href="#fitur"
              className="hover:text-teal-700 dark:hover:text-teal-400 transition-colors whitespace-nowrap shrink-0"
            >
              Detail Fitur
            </a>
            <a
              href="#cara-pakai"
              className="hover:text-teal-700 dark:hover:text-teal-400 transition-colors whitespace-nowrap shrink-0"
            >
              Cara Penggunaan
            </a>
            <a
              href="#kanal"
              className="hover:text-teal-700 dark:hover:text-teal-400 transition-colors whitespace-nowrap shrink-0"
            >
              Integrasi Kanal
            </a>
            <a
              href="#faq"
              className="hover:text-teal-700 dark:hover:text-teal-400 transition-colors whitespace-nowrap shrink-0"
            >
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden sm:flex items-center gap-0.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 mr-1">
              <button
                type="button"
                onClick={() => onChangeTheme('light')}
                className={`p-1.5 rounded-md transition-colors ${
                  themeMode === 'light'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
                title="Tema Terang"
                aria-label="Tema Terang"
              >
                <Sun className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onChangeTheme('warm')}
                className={`p-1.5 rounded-md transition-colors ${
                  themeMode === 'warm'
                    ? 'bg-amber-50 text-amber-950 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
                title="Tema Kertas Hangat"
                aria-label="Tema Kertas Hangat"
              >
                <BookOpen className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onChangeTheme('dark')}
                className={`p-1.5 rounded-md transition-colors ${
                  themeMode === 'dark'
                    ? 'bg-slate-700 text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
                title="Tema Malam"
                aria-label="Tema Malam"
              >
                <Moon className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => openAuthModal('login')}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Masuk
            </button>
            <button
              type="button"
              onClick={() => openAuthModal('register')}
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Daftar Gratis
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="max-w-6xl mx-auto px-5 sm:px-8 pt-10 pb-14 lg:pt-14 lg:pb-20 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <div className="space-y-4">
              <p className="text-xs font-semibold text-teal-700 dark:text-teal-400 tracking-wide">
                Meja Kerja Editorial AI & Otomasi Publikasi SEO
              </p>
              <h1
                className="font-bold font-display text-slate-900 dark:text-slate-100 tracking-tight leading-[1.12]"
                style={{ fontSize: 'clamp(2.1rem, 3.8vw, 3.35rem)', textWrap: 'balance' }}
              >
                Tulis artikel SEO siap terbit, sisipkan foto relevan, dan jadwalkan otomatis.
              </h1>
              <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                Satu workspace berbahasa Indonesia untuk riset kata kunci Google Search, penulisan artikel berbasis 4 template blog, pencari foto konten gratis tanpa API key tambahan, audit SEO 12 poin, hingga penjadwalan ke WordPress, Pinterest, dan media sosial.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => openAuthModal('register')}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <span>Daftar &amp; Mulai Studio</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <a
                href="#cara-pakai"
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200 theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <span>Lihat Cara Penggunaan</span>
              </a>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-600 dark:text-slate-400">
              <span className="font-semibold text-slate-900 dark:text-slate-200">12 Poin Audit SEO</span>
              <span aria-hidden="true">·</span>
              <span>Foto CC0 Tanpa API Key</span>
              <span aria-hidden="true">·</span>
              <span>WordPress REST &amp; Pinterest API v5</span>
              <span aria-hidden="true">·</span>
              <span>Tersimpan Aman di Cloud</span>
            </div>
          </div>

          <div className="lg:col-span-6 theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col">
            <div className="relative flex-1 min-h-[260px] lg:min-h-[300px] overflow-hidden">
              <img
                src={PRESET_ASSETS[0].url}
                alt="Ruang editorial LokaPress Studio dengan pratinjau artikel SEO"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-5 border-t border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-4 text-xs">
              <div>
                <div className="text-slate-500 dark:text-slate-400">Template Artikel</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  4 Struktur + 4 Gaya Baca
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Pemeriksaan SEO</div>
                <div className="font-semibold text-teal-700 dark:text-teal-400 mt-0.5 font-mono tabular-nums">
                  Meta · H2/H3 · JSON-LD
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Kanal Otomatis</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  WP · Pinterest · Sosial
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Detail Fitur & Kemampuan Utama */}
        <section
          id="fitur"
          className="border-t border-slate-200 dark:border-slate-800 theme-surface bg-white dark:bg-slate-900 py-16 lg:py-20"
        >
          <div className="max-w-6xl mx-auto px-5 sm:px-8 space-y-10">
            <div className="max-w-2xl space-y-2.5">
              <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                Detail Fitur Workspace
              </p>
              <h2
                className="text-2xl sm:text-3xl font-bold font-display text-slate-900 dark:text-slate-100"
                style={{ textWrap: 'balance' }}
              >
                Dirancang untuk penulis, blogger, dan tim konten agar produksi artikel lebih terstruktur.
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Setiap modul di LokaPress Studio saling terhubung: kata kunci dari hasil riset langsung membentuk kerangka artikel, foto relevan disisipkan otomatis, lalu jadwal tayang dikirim ke kanal pilihan Anda.
              </p>
            </div>

            {/* Asymmetric Bento Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <article className="lg:col-span-7 theme-canvas bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-mono font-bold text-teal-700 dark:text-teal-400">
                    <span>01.</span>
                    <FileText className="w-4 h-4" />
                    <span>Studio Artikel AI &amp; 4 Template Pembaca</span>
                  </div>
                  <h3 className="text-xl font-bold font-display text-slate-900 dark:text-slate-100">
                    Dari kata kunci menjadi artikel lengkap lengkap dengan FAQ Schema
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    Pilih struktur <strong>Editorial Majalah</strong>, <strong>Panduan Langkah</strong>, <strong>Listicle Visual</strong>, atau <strong>Studi Kasus &amp; Tabel</strong>. Artikel dapat ditinjau langsung dalam 4 gaya tata letak blog agar pembaca tidak bosan.
                  </p>
                </div>

                {/* Live Interactive Reader Style Preview Switcher */}
                <div className="theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Pratinjau Gaya Tata Letak Blog
                    </span>
                    <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
                      {(
                        [
                          { id: 'classic', label: 'Klasik' },
                          { id: 'magazine', label: 'Majalah' },
                          { id: 'digest', label: 'Kartu' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setPreviewLayout(opt.id)}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                            previewLayout === opt.id
                              ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div
                    className={`article-prose text-xs ${
                      previewLayout === 'magazine'
                        ? 'blog-layout-magazine'
                        : previewLayout === 'digest'
                          ? 'blog-layout-digest'
                          : ''
                    }`}
                  >
                    <h2 className="!mt-0 !mb-2 !text-base">
                      Strategi Konten Organik untuk Trafik Jangka Panjang
                    </h2>
                    <p className="!mb-0 !text-xs">
                      Menyusun artikel yang konsisten dimulai dari niat pencarian pembaca. Dengan struktur subjudul H2/H3 yang jelas, tabel perbandingan, dan ilustrasi foto yang tepat, pembaca bertahan lebih lama di halaman Anda.
                    </p>
                  </div>
                </div>
              </article>

              <article className="lg:col-span-5 theme-canvas bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col">
                <div className="h-44 overflow-hidden border-b border-slate-200 dark:border-slate-800">
                  <img
                    src={PRESET_ASSETS[2].url}
                    alt="Audit SEO 12 poin dan palet visual editorial"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-6 space-y-3 flex-1 flex flex-col justify-between">
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-mono font-bold text-teal-700 dark:text-teal-400">
                      <span>02.</span>
                      <Gauge className="w-4 h-4" />
                      <span>Audit SEO 12 Poin &amp; SERP Google</span>
                    </div>
                    <h3 className="text-lg font-bold font-display text-slate-900 dark:text-slate-100">
                      Inspektor SEO Real-Time sebelum terbit
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Mengecek panjang meta title, meta description, kepadatan kata kunci, distribusi H2/H3, kata kunci di paragraf pembuka, alt text gambar, tautan internal, hingga JSON-LD FAQ Schema.
                    </p>
                  </div>
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-2 text-xs">
                    <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                      <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                      <span>Simulasi Google SERP</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                      <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                      <span>1-Klik Optimasi AI</span>
                    </div>
                  </div>
                </div>
              </article>

              <article className="lg:col-span-5 theme-canvas bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col">
                <div className="h-44 overflow-hidden border-b border-slate-200 dark:border-slate-800">
                  <img
                    src={PRESET_ASSETS[1].url}
                    alt="Desain Pin Pinterest vertikal dan foto konten otomatis"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-6 space-y-2.5 flex-1">
                  <div className="flex items-center gap-2 text-xs font-mono font-bold text-teal-700 dark:text-teal-400">
                    <span>03.</span>
                    <Images className="w-4 h-4" />
                    <span>Pencari Foto CC0 &amp; Desainer Pin 2:3</span>
                  </div>
                  <h3 className="text-lg font-bold font-display text-slate-900 dark:text-slate-100">
                    Foto relevan otomatis tanpa API key berbayar
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Menarik foto bebas royalti dari WordPress Photo Directory &amp; Wikimedia Commons sesuai subjudul artikel, menyisipkannya ke isi blog, dan menyediakan kanvas desain Pin Pinterest 2:3 &amp; Sampul 16:9.
                  </p>
                </div>
              </article>

              <article className="lg:col-span-7 theme-canvas bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-mono font-bold text-teal-700 dark:text-teal-400">
                    <span>04.</span>
                    <CalendarClock className="w-4 h-4" />
                    <span>Auto-Scheduler WordPress, Pinterest &amp; Sosial</span>
                  </div>
                  <h3 className="text-xl font-bold font-display text-slate-900 dark:text-slate-100">
                    Publikasi langsung atau terjadwal otomatis ke seluruh kanal
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    Terhubung ke WordPress REST API (beserta unggah gambar otomatis ke Media Library), Pinterest API v5 untuk Pin &amp; Board, serta Webhook Make/n8n/Zapier untuk distribusi ke Instagram, Facebook, X, dan LinkedIn.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">WordPress REST</div>
                    <div className="text-slate-500 dark:text-slate-400 mt-1">
                      Draf, Terbit, atau Terjadwal + Media Library
                    </div>
                  </div>
                  <div className="theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">Pinterest v5</div>
                    <div className="text-slate-500 dark:text-slate-400 mt-1">
                      Deteksi Board otomatis &amp; Pin vertikal 2:3
                    </div>
                  </div>
                  <div className="theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">Webhook Sosial</div>
                    <div className="text-slate-500 dark:text-slate-400 mt-1">
                      Payload JSON ke Make, n8n, atau Zapier
                    </div>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Cara Penggunaan Step-by-Step */}
        <section id="cara-pakai" className="py-16 lg:py-20 max-w-6xl mx-auto px-5 sm:px-8 space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                Panduan Cara Penggunaan
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold font-display text-slate-900 dark:text-slate-100">
                5 langkah dari ide topik hingga artikel tayang terjadwal
              </h2>
            </div>
            <button
              type="button"
              onClick={() => openAuthModal('register')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/60 transition-colors self-start whitespace-nowrap"
            >
              <span>Coba Langsung di Workspace</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 space-y-2">
              {HOW_IT_WORKS_STEPS.map((step, idx) => {
                const Icon = step.icon;
                const isActive = idx === activeStepIdx;
                return (
                  <button
                    key={step.number}
                    type="button"
                    onClick={() => setActiveStepIdx(idx)}
                    className={`w-full text-left p-4 rounded-xl border transition-colors flex items-start gap-3.5 ${
                      isActive
                        ? 'theme-surface bg-white dark:bg-slate-900 border-teal-600 dark:border-teal-500 shadow-xs'
                        : 'border-slate-200/80 dark:border-slate-800/80 hover:bg-white/70 dark:hover:bg-slate-900/50'
                    }`}
                  >
                    <span
                      className={`font-mono text-xs font-bold pt-0.5 ${
                        isActive ? 'text-teal-700 dark:text-teal-400' : 'text-slate-400'
                      }`}
                    >
                      {step.number}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? 'text-teal-700 dark:text-teal-400' : 'text-slate-400'
                          }`}
                        />
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {step.title}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Menu: {step.menuName}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-7 theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/70 text-teal-700 dark:text-teal-300 inline-flex items-center justify-center">
                    <ActiveStepIcon className="w-5 h-5" />
                  </span>
                  <div>
                    <div className="text-xs font-mono font-bold text-teal-700 dark:text-teal-400">
                      Langkah {activeStep.number} · {activeStep.menuName}
                    </div>
                    <h3 className="text-lg font-bold font-display text-slate-900 dark:text-slate-100">
                      {activeStep.title}
                    </h3>
                  </div>
                </div>
              </div>

              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {activeStep.description}
              </p>

              <div className="space-y-3">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Yang perlu Anda lakukan:
                </div>
                <ul className="space-y-2.5">
                  {activeStep.checklist.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300"
                    >
                      <CheckCircle2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Langkah {activeStepIdx + 1} dari {HOW_IT_WORKS_STEPS.length}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={activeStepIdx === 0}
                    onClick={() => setActiveStepIdx((i) => Math.max(0, i - 1))}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    Sebelumnya
                  </button>
                  <button
                    type="button"
                    disabled={activeStepIdx === HOW_IT_WORKS_STEPS.length - 1}
                    onClick={() =>
                      setActiveStepIdx((i) => Math.min(HOW_IT_WORKS_STEPS.length - 1, i + 1))
                    }
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-40 rounded-lg transition-colors"
                  >
                    Berikutnya
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Panduan Integrasi Kanal */}
        <section
          id="kanal"
          className="border-t border-slate-200 dark:border-slate-800 theme-surface bg-white dark:bg-slate-900 py-16 lg:py-20"
        >
          <div className="max-w-6xl mx-auto px-5 sm:px-8 space-y-10">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                Panduan Integrasi Kanal
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold font-display text-slate-900 dark:text-slate-100">
                Cara menghubungkan WordPress, Pinterest, dan Media Sosial
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Semua koneksi kanal dikonfigurasi dari menu <strong>Koneksi Kanal</strong> setelah masuk ke workspace dan dilengkapi tombol <strong>Uji Koneksi</strong> langsung ke endpoint tujuan.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {CHANNEL_GUIDES.map((ch) => {
                const Icon = ch.icon;
                return (
                  <div
                    key={ch.id}
                    className="theme-canvas bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-5"
                  >
                    <div className="space-y-4">
                      <div className="flex items-start gap-3">
                        <span className="w-9 h-9 rounded-lg bg-teal-50 dark:bg-teal-950/70 text-teal-700 dark:text-teal-300 inline-flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4" />
                        </span>
                        <div>
                          <h3 className="text-base font-bold font-display text-slate-900 dark:text-slate-100">
                            {ch.title}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {ch.subtitle}
                          </p>
                        </div>
                      </div>

                      <ol className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
                        {ch.steps.map((s, idx) => (
                          <li key={s} className="flex items-start gap-2.5">
                            <span className="font-mono font-bold text-teal-700 dark:text-teal-400 shrink-0">
                              {idx + 1}.
                            </span>
                            <span className="leading-relaxed">{s}</span>
                          </li>
                        ))}
                      </ol>
                    </div>

                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Contoh Endpoint:</div>
                      <div className="font-mono text-[11px] text-slate-800 dark:text-slate-200 mt-0.5 truncate">
                        {ch.endpointHint}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Gaya Huruf & Autentikasi Terintegrasi */}
        <section
          id="autentikasi"
          className="border-t border-slate-200 dark:border-slate-800 py-16 lg:py-20 max-w-6xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start"
        >
          <div className="lg:col-span-6 space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                Mulai Sekarang
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold font-display text-slate-900 dark:text-slate-100">
                Atur suasana meja kerja Anda lalu masuk ke Studio Artikel
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Pilih preferensi tema dan pasangan huruf editorial yang nyaman di mata Anda, lalu masuk menggunakan Google atau daftar dengan alamat email kerja Anda.
              </p>
            </div>

            <div className="theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
              <div>
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  1. Tema Warna Aplikasi
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'light', label: 'Editorial Terang', icon: Sun },
                      { id: 'warm', label: 'Kertas Hangat', icon: BookOpen },
                      { id: 'dark', label: 'Slate Malam', icon: Moon },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = themeMode === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onChangeTheme(item.id)}
                        className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                          active
                            ? 'border-teal-700 bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-200'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  2. Pasangan Gaya Huruf Editorial
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {FONT_STYLE_OPTIONS.map((opt) => {
                    const active = fontStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeFontStyle(opt.id)}
                        className={`text-left px-3 py-2.5 rounded-lg border transition-colors ${
                          active
                            ? 'border-teal-700 bg-teal-50 dark:bg-teal-950/60'
                            : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {opt.label}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {opt.sample}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <AuthFormCard
              supabaseConfigured={supabaseConfigured}
              supabaseConfigIssue={supabaseConfigIssue}
              mode={authTabMode}
              onChangeMode={setAuthTabMode}
              signingIn={signingIn}
              authError={authError}
              onClearAuthError={onClearAuthError}
              onGoogleAuth={onGoogleAuth}
              onEmailSignIn={onEmailSignIn}
              onEmailRegister={onEmailRegister}
              onPasswordReset={onPasswordReset}
            />
          </div>
        </section>

        {/* FAQ */}
        <section
          id="faq"
          className="border-t border-slate-200 dark:border-slate-800 theme-surface bg-white dark:bg-slate-900 py-14 lg:py-16"
        >
          <div className="max-w-4xl mx-auto px-5 sm:px-8 space-y-6">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                Pertanyaan Umum
              </p>
              <h2 className="text-2xl font-bold font-display text-slate-900 dark:text-slate-100">
                Hal yang sering ditanyakan
              </h2>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden theme-canvas bg-slate-50/70 dark:bg-slate-950/60">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-white/60 dark:hover:bg-slate-900/60 transition-colors"
                    >
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 py-8 px-5 sm:px-8">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              LokaPress Studio
            </span>
            <span aria-hidden="true">·</span>
            <span>Riset SEO, Penulis Artikel AI, Foto CC0 &amp; Auto-Publisher</span>
          </div>
          <div className="flex items-center gap-4">
            <a href="#fitur" className="hover:text-slate-900 dark:hover:text-white">
              Fitur
            </a>
            <a href="#cara-pakai" className="hover:text-slate-900 dark:hover:text-white">
              Cara Pakai
            </a>
            <a href="#kanal" className="hover:text-slate-900 dark:hover:text-white">
              Kanal
            </a>
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              className="font-semibold text-teal-700 dark:text-teal-400 hover:underline"
            >
              Masuk Workspace
            </button>
          </div>
        </div>
      </footer>

      {/* Auth Modal */}
      {authModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-md my-auto">
            <AuthFormCard
              supabaseConfigured={supabaseConfigured}
              supabaseConfigIssue={supabaseConfigIssue}
              mode={authTabMode}
              onChangeMode={setAuthTabMode}
              signingIn={signingIn}
              authError={authError}
              onClearAuthError={onClearAuthError}
              onGoogleAuth={onGoogleAuth}
              onEmailSignIn={onEmailSignIn}
              onEmailRegister={onEmailRegister}
              onPasswordReset={onPasswordReset}
              onCloseModal={() => setAuthModalOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
};
