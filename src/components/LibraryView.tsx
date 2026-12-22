import React, { useMemo, useState } from 'react';
import { Search, Edit3, CalendarClock, Trash2, Archive, Plus, Download } from 'lucide-react';
import type { ArticleDoc, WorkflowStage } from '../types/studio';
import { buildPinterestBusinessCsv, downloadPinterestCsv } from '../lib/pinterestCsv';

interface LibraryViewProps {
  articles: ArticleDoc[];
  onOpenArticle: (article: ArticleDoc) => void;
  onScheduleArticle: (articleId: string) => void;
  onArchiveArticle: (article: ArticleDoc) => Promise<void>;
  onDeleteArticle: (articleId: string) => Promise<void>;
  onNewArticle: () => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  articles,
  onOpenArticle,
  onScheduleArticle,
  onArchiveArticle,
  onDeleteArticle,
  onNewArticle,
}) => {
  const [queryText, setQueryText] = useState('');
  const [stageFilter, setStageFilter] = useState<'all' | WorkflowStage>('all');

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return articles.filter((a) => {
      if (stageFilter !== 'all' && a.workflowStage !== stageFilter) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.focusKeyword.toLowerCase().includes(q) ||
        a.wordpressCategory.toLowerCase().includes(q)
      );
    });
  }, [articles, queryText, stageFilter]);

  return (
    <section className="theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Cari judul, kata kunci, atau kategori..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'ready', label: 'Siap Terbit' },
                { id: 'draft', label: 'Draf' },
                { id: 'archived', label: 'Arsip' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStageFilter(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  stageFilter === tab.id
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => {
              const origin = typeof window !== 'undefined' ? window.location.origin : '';
              const csv = buildPinterestBusinessCsv(filtered, { originUrl: origin });
              const dateTag = new Date().toISOString().slice(0, 10);
              downloadPinterestCsv(`pinterest-bisnis-bulk-${dateTag}.csv`, csv);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            title="Ekspor seluruh artikel yang tampil ke CSV unggah massal Pinterest Bisnis"
          >
            <Download className="w-3.5 h-3.5" />
            CSV Pinterest ({filtered.length})
          </button>

          <button
            type="button"
            onClick={onNewArticle}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Artikel Baru
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-12 text-center space-y-3">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            {articles.length === 0
              ? 'Pustaka artikel Anda masih kosong'
              : 'Tidak ada artikel yang cocok dengan pencarian'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Buat artikel SEO pertama Anda dengan AI, optimasi metadata, lalu simpan atau jadwalkan ke WordPress, media sosial, dan Pinterest.
          </p>
          <button
            type="button"
            onClick={onNewArticle}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-700 hover:bg-slate-800 dark:hover:bg-teal-800 rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Buat Artikel Pertama
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-5">Judul & Kata Kunci</th>
                <th className="py-3 px-4">Kata</th>
                <th className="py-3 px-4">Skor SEO</th>
                <th className="py-3 px-4">Tahap</th>
                <th className="py-3 px-5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-3.5 px-5 max-w-md">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {item.title}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
                      <span>{item.focusKeyword || 'Tanpa kata kunci'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.wordpressCategory || 'Umum'}</span>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {item.wordCount}
                  </td>
                  <td className="py-3.5 px-4 font-mono tabular-nums whitespace-nowrap">
                    <span
                      className={`font-semibold ${
                        item.seoScore >= 80
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : item.seoScore >= 55
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {item.seoScore}/100
                    </span>
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap text-slate-600 dark:text-slate-300 capitalize">
                    {item.workflowStage === 'ready'
                      ? 'Siap Terbit'
                      : item.workflowStage === 'archived'
                        ? 'Diarsipkan'
                        : 'Draf'}
                  </td>
                  <td className="py-3.5 px-5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenArticle(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-md font-medium"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Buka
                      </button>
                      {item.workflowStage !== 'archived' && (
                        <button
                          type="button"
                          onClick={() => onScheduleArticle(item.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-900 dark:bg-teal-700 hover:bg-slate-800 dark:hover:bg-teal-800 text-white rounded-md font-medium"
                        >
                          <CalendarClock className="w-3.5 h-3.5" />
                          Jadwalkan
                        </button>
                      )}
                      {item.workflowStage !== 'archived' && (
                        <button
                          type="button"
                          onClick={() => onArchiveArticle(item)}
                          className="p-1.5 text-slate-400 hover:text-amber-700 rounded-md hover:bg-amber-50 dark:hover:bg-amber-950/40"
                          title="Arsipkan artikel"
                        >
                          <Archive className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteArticle(item.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 dark:hover:bg-red-950/40"
                        title="Hapus artikel"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
