import React, { useState } from 'react';
import { Search, ArrowRight, ExternalLink, Loader2, AlertCircle } from 'lucide-react';
import type { ResearchResult } from '../types/studio';

interface KeywordResearchViewProps {
  onSelectForArticle: (payload: {
    topic: string;
    focusKeyword: string;
    secondaryKeywords: string[];
    language: 'id' | 'en';
  }) => void;
}

export const KeywordResearchView: React.FC<KeywordResearchViewProps> = ({
  onSelectForArticle,
}) => {
  const [topic, setTopic] = useState('');
  const [niche, setNiche] = useState('');
  const [language, setLanguage] = useState<'id' | 'en'>('id');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ResearchResult | null>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim()) {
      setError('Masukkan topik atau kata kunci awal.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/ai/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic, niche, language }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal melakukan riset kata kunci.');
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal terhubung ke layanan riset AI.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Riset Kata Kunci & Analisis Tren Pencarian (Google Search Grounding)
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Temukan kata kunci fokus, LSI, search intent, dan pertanyaan FAQ terbaru langsung dari penelusuran web real-time.
        </p>

        <form onSubmit={handleSearch} className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Topik Utama
            </label>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Contoh: Desain interior kamar tidur minimalis"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Niche / Industri (Opsional)
            </label>
            <input
              type="text"
              value={niche}
              onChange={(e) => setNiche(e.target.value)}
              placeholder="Properti & Gaya Hidup"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Bahasa
            </label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as 'id' | 'en')}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-700"
            >
              <option value="id">Indonesia</option>
              <option value="en">English</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              {loading ? 'Menganalisis...' : 'Riset SEO'}
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-4 flex items-center gap-2 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3.5 py-2.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {result && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            <div className="theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Kata Kunci Fokus Rekomendasi</div>
                  <div className="text-lg font-bold font-display text-slate-900 dark:text-slate-100 mt-0.5">
                    {result.primaryKeyword}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    Search Intent:{' '}
                    <span className="font-medium text-slate-900 dark:text-white">{result.searchIntent}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onSelectForArticle({
                      topic: result.recommendedAngles?.[0] || topic,
                      focusKeyword: result.primaryKeyword,
                      secondaryKeywords: result.secondaryKeywords || [],
                      language,
                    })
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-700 hover:bg-slate-800 dark:hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Kirim ke Studio Artikel
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{result.summary}</p>
            </div>

            <div className="theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Ide Judul CTR Tinggi</h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {(result.recommendedAngles || []).map((angle, i) => (
                  <div key={i} className="py-3 flex items-center justify-between gap-4">
                    <span className="text-sm text-slate-800 dark:text-slate-200">{angle}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onSelectForArticle({
                          topic: angle,
                          focusKeyword: result.primaryKeyword,
                          secondaryKeywords: result.secondaryKeywords || [],
                          language,
                        })
                      }
                      className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:text-teal-800 whitespace-nowrap shrink-0"
                    >
                      Gunakan Judul
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Pertanyaan Populer (People Also Ask)
              </h3>
              <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300 list-disc pl-5">
                {(result.peopleAlsoAsk || []).map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <div className="theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Kata Kunci Sekunder & LSI ({result.secondaryKeywords?.length || 0})
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {(result.secondaryKeywords || []).map((kw, idx) => (
                  <div key={idx} className="py-2 text-xs text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span>{kw}</span>
                    <span className="font-mono text-slate-400 tabular-nums">0{idx + 1}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Sumber Referensi Web Terindeks
              </h3>
              {result.sources && result.sources.length > 0 ? (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {result.sources.slice(0, 8).map((src, i) => (
                    <a
                      key={i}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-2.5 flex items-start justify-between gap-3 group"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-800 dark:text-slate-200 group-hover:text-teal-700 dark:group-hover:text-teal-400 truncate">
                          {src.title || src.url}
                        </div>
                        <div className="text-xs text-slate-400 truncate">{src.url}</div>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-teal-700 shrink-0 mt-0.5" />
                    </a>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tidak ada tautan sitasi eksternal tambahan yang dikembalikan pada kueri ini.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
