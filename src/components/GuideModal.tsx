import React, { useState } from 'react';
import {
  X,
  Search,
  Sparkles,
  Images,
  Gauge,
  CalendarClock,
  Globe,
  Bookmark,
  Share2,
  CheckCircle2,
} from 'lucide-react';

interface GuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateView?: (view: 'studio' | 'research' | 'scheduler' | 'channels' | 'library') => void;
}

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Riset Kata Kunci Google Search',
    view: 'research' as const,
    icon: Search,
    summary:
      'Masukkan topik utama lalu jalankan riset berbasis Google Search untuk memperoleh kata kunci fokus, turunan LSI, niat pencarian, dan pertanyaan People Also Ask.',
    tips: [
      'Pilih Bahasa Indonesia atau Inggris sesuai target pembaca blog.',
      'Klik "Gunakan untuk Artikel" agar kata kunci langsung masuk ke Studio Artikel.',
    ],
  },
  {
    step: '02',
    title: 'Pilih Template & Buat Artikel AI',
    view: 'studio' as const,
    icon: Sparkles,
    summary:
      'Di Studio Artikel, pilih struktur template (Editorial Majalah, Panduan Langkah, Listicle Visual, atau Studi Kasus & Tabel), atur nada tulisan, lalu klik Buat Artikel AI.',
    tips: [
      'AI menyusun judul SEO, meta description, slug, bagian H2/H3, FAQ JSON-LD, hingga caption media sosial.',
      'Ubah tampilan pembaca di tab Pratinjau Blog antara Editorial Klasik, Majalah Visual, Kartu & Ringkasan, atau Jurnal Minimalis.',
    ],
  },
  {
    step: '03',
    title: 'Sisipkan Foto Konten & Desain Pin',
    view: 'studio' as const,
    icon: Images,
    summary:
      'Klik Cari Foto Konten untuk mengambil foto berlisensi CC0/Wikimedia yang sesuai topik secara gratis tanpa API key tambahan.',
    tips: [
      'Klik "Sisipkan 3 Foto ke Isi Artikel" atau tombol "+ Isi" pada foto tertentu agar gambar langsung masuk ke paragraf artikel.',
      'Buka Desainer Sampul 16:9 atau Desainer Pin 2:3 untuk menambahkan judul grafis di atas foto.',
    ],
  },
  {
    step: '04',
    title: 'Audit SEO 12 Poin & Optimasi Otomatis',
    view: 'studio' as const,
    icon: Gauge,
    summary:
      'Panel Audit SEO Real-Time menilai kepadatan kata kunci, panjang meta title/description, kelengkapan alt text gambar, tautan internal, dan skema FAQ JSON-LD.',
    tips: [
      'Jika ada indikator merah atau kuning, klik "Optimalkan Otomatis" agar AI memperbaiki bagian yang kurang.',
      'Pastikan skor minimal 80/100 sebelum masuk tahap Siap Terbit.',
    ],
  },
  {
    step: '05',
    title: 'Hubungkan Kanal & Jadwalkan Otomatis',
    view: 'channels' as const,
    icon: CalendarClock,
    summary:
      'Simpan kredensial WordPress, Pinterest, atau Webhook sosial di Koneksi Kanal, lalu uji koneksi hingga status Terhubung.',
    tips: [
      'Dari Studio atau Jadwal & Kalender, tentukan tanggal dan jam publikasi ke beberapa kanal sekaligus.',
      'Saat memublikasikan ke WordPress, gambar sampul dan gambar dalam artikel otomatis diunggah ke Media Library WP.',
    ],
  },
];

const CHANNEL_GUIDES = [
  {
    id: 'wordpress',
    title: 'WordPress (REST API)',
    icon: Globe,
    requirements: [
      'URL Situs: Alamat lengkap domain WordPress, misalnya https://bloganda.com',
      'Username / Email: Akun administrator atau editor WordPress Anda',
      'Application Password: Buat di Dasbor WP → Pengguna → Profil → Kata Sandi Aplikasi',
    ],
    note: 'Saat Anda klik "Uji Koneksi", server mengecek akses /wp-json/wp/v2/users/me untuk memastikan kredensial valid.',
  },
  {
    id: 'pinterest',
    title: 'Pinterest (API v5 / Webhook)',
    icon: Bookmark,
    requirements: [
      'Token API v5 (OAuth2 Access Token) dari Pinterest Developer Portal, atau URL Webhook relay',
      'Klik "Uji Koneksi" setelah menyimpan agar daftar Board Pinterest terdeteksi otomatis',
      'Pilih Board tujuan dan desain gambar vertikal 2:3 di Studio Artikel',
    ],
    note: 'Mendukung publikasi langsung Pin berisi gambar, judul SEO, deskripsi, dan tautan artikel.',
  },
  {
    id: 'social',
    title: 'Media Sosial & Webhook Otomasi',
    icon: Share2,
    requirements: [
      'Gunakan Webhook dari Make.com, n8n, atau Zapier untuk Instagram, Facebook Page, X, dan LinkedIn',
      'Tempel URL Webhook tujuan pada kolom Endpoint URL di tab Koneksi Kanal',
      'Opsional: isi Bearer Token jika webhook Anda memakai autentikasi header',
    ],
    note: 'LokaPress Studio mengirimkan payload JSON berisi judul, ringkasan, URL gambar, dan caption siap pakai per platform.',
  },
];

export const GuideModal: React.FC<GuideModalProps> = ({
  isOpen,
  onClose,
  onNavigateView,
}) => {
  const [tab, setTab] = useState<'workflow' | 'channels'>('workflow');

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-4xl theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden my-auto">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold font-display text-slate-900 dark:text-slate-100">
              Panduan Penggunaan & Integrasi Kanal
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Alur lengkap dari riset kata kunci hingga publikasi otomatis multi-kanal.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Tutup panduan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 bg-slate-50/70 dark:bg-slate-950/40">
          <button
            type="button"
            onClick={() => setTab('workflow')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap ${
              tab === 'workflow'
                ? 'border-teal-700 text-teal-800 dark:text-teal-300 bg-white dark:bg-slate-900'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            5 Langkah Pakai Studio
          </button>
          <button
            type="button"
            onClick={() => setTab('channels')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap ${
              tab === 'channels'
                ? 'border-teal-700 text-teal-800 dark:text-teal-300 bg-white dark:bg-slate-900'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Cara Integrasi Kanal
          </button>
        </div>

        <div className="p-6 max-h-[70vh] overflow-y-auto space-y-4">
          {tab === 'workflow' ? (
            <div className="space-y-3">
              {WORKFLOW_STEPS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.step}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono text-xs font-bold text-teal-700 dark:text-teal-400">
                          {item.step}.
                        </span>
                        <Icon className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {item.title}
                        </h3>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {item.summary}
                      </p>
                      <ul className="space-y-1">
                        {item.tips.map((tip) => (
                          <li
                            key={tip}
                            className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-400"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                            <span>{tip}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    {onNavigateView && (
                      <button
                        type="button"
                        onClick={() => {
                          onNavigateView(item.view);
                          onClose();
                        }}
                        className="px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/60 transition-colors whitespace-nowrap shrink-0 self-start"
                      >
                        Buka Menu
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {CHANNEL_GUIDES.map((guide) => {
                const Icon = guide.icon;
                return (
                  <div
                    key={guide.id}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 flex flex-col justify-between space-y-3"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <Icon className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {guide.title}
                        </h3>
                      </div>
                      <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                        {guide.requirements.map((req) => (
                          <li key={req} className="flex items-start gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                            <span>{req}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800 leading-relaxed">
                      {guide.note}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 bg-slate-50/70 dark:bg-slate-950/40">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Butuh menguji kredensial? Buka menu Koneksi Kanal lalu klik &quot;Uji Koneksi&quot;.
          </span>
          <div className="flex items-center gap-2">
            {onNavigateView && (
              <button
                type="button"
                onClick={() => {
                  onNavigateView('channels');
                  onClose();
                }}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
              >
                Buka Koneksi Kanal
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
