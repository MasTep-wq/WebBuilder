import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  AlertCircle,
  Play,
  XCircle,
  RefreshCw,
  ExternalLink,
  Loader2,
  Clock,
} from 'lucide-react';
import type { ArticleDoc, ChannelDoc, ScheduledPostDoc, ScheduleStatus } from '../types/studio';

interface SchedulerViewProps {
  articles: ArticleDoc[];
  channels: ChannelDoc[];
  scheduledPosts: ScheduledPostDoc[];
  preselectedArticleId?: string;
  onCreateSchedules: (items: Array<{ article: ArticleDoc; channel: ChannelDoc; scheduledFor: string }>) => Promise<void>;
  onExecuteNow: (job: ScheduledPostDoc) => Promise<void>;
  onCancelSchedule: (jobId: string) => Promise<void>;
  onRetrySchedule: (job: ScheduledPostDoc, newTime: string) => Promise<void>;
  onGoToChannels: () => void;
}

function defaultDatetimeLocal(): string {
  const d = new Date(Date.now() + 30 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const SchedulerView: React.FC<SchedulerViewProps> = ({
  articles,
  channels,
  scheduledPosts,
  preselectedArticleId,
  onCreateSchedules,
  onExecuteNow,
  onCancelSchedule,
  onRetrySchedule,
  onGoToChannels,
}) => {
  const [selectedArticleId, setSelectedArticleId] = useState<string>(
    preselectedArticleId || articles[0]?.id || ''
  );
  const [selectedChannelIds, setSelectedChannelIds] = useState<string[]>(
    channels.length > 0 ? [channels[0].id] : []
  );
  const [scheduledForLocal, setScheduledForLocal] = useState<string>(defaultDatetimeLocal());
  const [staggerMinutes, setStaggerMinutes] = useState<number>(15);
  const [statusFilter, setStatusFilter] = useState<'all' | ScheduleStatus>('all');
  const [submitting, setSubmitting] = useState(false);
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const effectiveArticleId =
    articles.find((a) => a.id === selectedArticleId)?.id || articles[0]?.id || '';

  const filteredPosts = useMemo(() => {
    const list =
      statusFilter === 'all'
        ? scheduledPosts
        : scheduledPosts.filter((p) => p.status === statusFilter);
    return [...list].sort(
      (a, b) => new Date(a.scheduledFor).getTime() - new Date(b.scheduledFor).getTime()
    );
  }, [scheduledPosts, statusFilter]);

  const counts = useMemo(() => {
    return {
      pending: scheduledPosts.filter((p) => p.status === 'pending' || p.status === 'processing').length,
      published: scheduledPosts.filter((p) => p.status === 'published').length,
      failed: scheduledPosts.filter((p) => p.status === 'failed').length,
    };
  }, [scheduledPosts]);

  const toggleChannel = (id: string) => {
    setSelectedChannelIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleScheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const article = articles.find((a) => a.id === effectiveArticleId);
    if (!article) {
      setFeedback({ type: 'error', text: 'Simpan minimal satu artikel di Studio sebelum menjadwalkan.' });
      return;
    }
    const targetChannels = channels.filter((c) => selectedChannelIds.includes(c.id));
    if (targetChannels.length === 0) {
      setFeedback({ type: 'error', text: 'Pilih minimal satu kanal publikasi tujuan.' });
      return;
    }
    const baseTime = new Date(scheduledForLocal).getTime();
    if (Number.isNaN(baseTime)) {
      setFeedback({ type: 'error', text: 'Waktu penjadwalan tidak valid.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const items = targetChannels.map((ch, idx) => ({
        article,
        channel: ch,
        scheduledFor: new Date(baseTime + idx * staggerMinutes * 60 * 1000).toISOString(),
      }));
      await onCreateSchedules(items);
      setFeedback({
        type: 'success',
        text: `${items.length} jadwal publikasi otomatis berhasil ditambahkan ke antrean.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal membuat jadwal publikasi.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRunNow = async (job: ScheduledPostDoc) => {
    setExecutingId(job.id);
    setFeedback(null);
    try {
      await onExecuteNow(job);
      setFeedback({
        type: 'success',
        text: `Konten berhasil diterbitkan ke ${job.channelLabel}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menerbitkan jadwal.',
      });
    } finally {
      setExecutingId(null);
    }
  };

  const formatDateTime = (iso: string) => {
    try {
      return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Antrean Terjadwal</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
            {counts.pending}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Berhasil Terbit</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {counts.published}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Perlu Tinjauan / Gagal</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400 mt-1">
            {counts.failed}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-4 theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Jadwalkan Publikasi Otomatis
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Atur waktu terbit berurutan ke WordPress, Pinterest, dan akun media sosial Anda.
            </p>
          </div>

          <form onSubmit={handleScheduleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Pilih Artikel
              </label>
              <select
                value={effectiveArticleId}
                onChange={(e) => setSelectedArticleId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-700"
              >
                {articles.length === 0 ? (
                  <option value="">Belum ada artikel tersimpan</option>
                ) : (
                  articles
                    .filter((a) => a.workflowStage !== 'archived')
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title} (SEO {a.seoScore})
                      </option>
                    ))
                )}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Kanal Tujuan</label>
                <button
                  type="button"
                  onClick={onGoToChannels}
                  className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:text-teal-800"
                >
                  Kelola Kanal
                </button>
              </div>
              {channels.length === 0 ? (
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-300">
                  Belum ada kanal terhubung. Tambahkan WordPress, Pinterest, atau Media Sosial terlebih dahulu.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg max-h-48 overflow-y-auto">
                  {channels.map((ch) => {
                    const checked = selectedChannelIds.includes(ch.id);
                    return (
                      <label
                        key={ch.id}
                        className="flex items-center justify-between px-3 py-2.5 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleChannel(ch.id)}
                            className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                          />
                          <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                            {ch.label}
                          </span>
                        </div>
                        <span className="text-slate-400 capitalize shrink-0">{ch.platform}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Mulai Terbit
                </label>
                <input
                  type="datetime-local"
                  value={scheduledForLocal}
                  onChange={(e) => setScheduledForLocal(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Jeda Antar Kanal
                </label>
                <select
                  value={staggerMinutes}
                  onChange={(e) => setStaggerMinutes(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-700"
                >
                  <option value={0}>Serentak (0 menit)</option>
                  <option value={15}>+15 menit bertahap</option>
                  <option value={60}>+1 jam bertahap</option>
                  <option value={180}>+3 jam bertahap</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || channels.length === 0 || articles.length === 0}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CalendarClock className="w-4 h-4" />
              )}
              Tambahkan ke Jadwal Otomatis
            </button>
          </form>

          {feedback && (
            <div
              className={`flex items-start gap-2 text-xs rounded-lg p-3 border ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                  : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}
        </section>

        <section className="lg:col-span-8 theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Antrean & Log Publikasi
            </h3>
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'pending', label: 'Menunggu' },
                  { id: 'published', label: 'Terbit' },
                  { id: 'failed', label: 'Gagal' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    statusFilter === tab.id
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredPosts.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Belum ada jadwal publikasi pada filter ini
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Jadwalkan artikel ke WordPress, media sosial, atau Pinterest melalui formulir di samping.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Artikel & Kanal</th>
                    <th className="py-3 px-4">Jadwal</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {filteredPosts.map((job) => (
                    <tr key={job.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 max-w-xs">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {job.articleTitle}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
                          <span className="capitalize">{job.platform}</span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{job.channelLabel}</span>
                        </div>
                        {job.errorMessage && (
                          <div className="text-red-600 dark:text-red-400 mt-1 line-clamp-2">
                            {job.errorMessage}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatDateTime(job.scheduledFor)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {job.status === 'published' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Terbit
                          </span>
                        ) : job.status === 'failed' ? (
                          <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-medium">
                            <AlertCircle className="w-3.5 h-3.5" />
                            Gagal
                          </span>
                        ) : job.status === 'cancelled' ? (
                          <span className="inline-flex items-center gap-1 text-slate-400">
                            <XCircle className="w-3.5 h-3.5" />
                            Dibatalkan
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                            <Clock className="w-3.5 h-3.5" />
                            {job.status === 'processing' ? 'Memproses' : 'Menunggu'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {job.publishedUrl && (
                            <a
                              href={job.publishedUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-teal-700 dark:text-teal-400 hover:text-teal-800 font-medium"
                            >
                              Lihat
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          {(job.status === 'pending' || job.status === 'failed') && (
                            <button
                              type="button"
                              onClick={() => handleRunNow(job)}
                              disabled={executingId === job.id}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 dark:bg-teal-700 hover:bg-slate-800 dark:hover:bg-teal-800 text-white rounded-md font-medium transition-colors"
                            >
                              {executingId === job.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Play className="w-3 h-3" />
                              )}
                              Terbitkan
                            </button>
                          )}
                          {job.status === 'failed' && (
                            <button
                              type="button"
                              onClick={() =>
                                onRetrySchedule(
                                  job,
                                  new Date(Date.now() + 5 * 60 * 1000).toISOString()
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-md font-medium"
                            >
                              <RefreshCw className="w-3 h-3" />
                              Ulangi
                            </button>
                          )}
                          {job.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => onCancelSchedule(job.id)}
                              className="px-2 py-1 text-slate-500 dark:text-slate-400 hover:text-red-600 font-medium"
                            >
                              Batalkan
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
