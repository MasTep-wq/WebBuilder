import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  PlugZap,
  Globe,
  Share2,
  Bookmark,
} from 'lucide-react';
import type { ChannelDoc, ChannelPlatform } from '../types/studio';

interface ChannelsViewProps {
  channels: ChannelDoc[];
  onSaveChannel: (channel: Omit<ChannelDoc, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<void>;
  onDeleteChannel: (channelId: string) => Promise<void>;
  onUpdateChannelTestState: (
    channelId: string,
    patch: { isConnected: boolean; lastTestedAt: string; defaultBoardId?: string; defaultBoardName?: string }
  ) => Promise<void>;
}

const PLATFORM_OPTIONS: Array<{ value: ChannelPlatform; label: string; hint: string }> = [
  { value: 'wordpress', label: 'WordPress (REST API)', hint: 'Situs WordPress + Application Password' },
  { value: 'pinterest', label: 'Pinterest (API v5 / Webhook)', hint: 'Board Pin otomatis 2:3' },
  { value: 'instagram', label: 'Instagram (Webhook / Relay)', hint: 'Publikasi via Make/Zapier/n8n/Graph' },
  { value: 'facebook', label: 'Facebook Page (Webhook / Graph)', hint: 'Posting otomatis ke halaman Facebook' },
  { value: 'twitter', label: 'X / Twitter (Webhook / API)', hint: 'Thread & ringkasan artikel' },
  { value: 'linkedin', label: 'LinkedIn (Webhook / API)', hint: 'Artikel & insight profesional' },
  { value: 'webhook', label: 'Webhook Otomasi Kustom', hint: 'Make.com, n8n, Zapier, Pabbly' },
];

export const ChannelsView: React.FC<ChannelsViewProps> = ({
  channels,
  onSaveChannel,
  onDeleteChannel,
  onUpdateChannelTestState,
}) => {
  const [platform, setPlatform] = useState<ChannelPlatform>('wordpress');
  const [label, setLabel] = useState('');
  const [endpointUrl, setEndpointUrl] = useState('');
  const [username, setUsername] = useState('');
  const [credentialToken, setCredentialToken] = useState('');
  const [defaultBoardId, setDefaultBoardId] = useState('');
  const [defaultBoardName, setDefaultBoardName] = useState('');
  const [autoPublishStatus, setAutoPublishStatus] = useState<'publish' | 'draft' | 'future'>('publish');

  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [discoveredBoards, setDiscoveredBoards] = useState<Record<string, Array<{ id: string; name: string }>>>({});

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) {
      setFeedback({ type: 'error', text: 'Nama label kanal wajib diisi.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      await onSaveChannel({
        platform,
        label: label.trim(),
        endpointUrl: endpointUrl.trim(),
        username: username.trim(),
        credentialToken: credentialToken.trim(),
        defaultBoardId: defaultBoardId.trim(),
        defaultBoardName: defaultBoardName.trim(),
        autoPublishStatus,
        isConnected: false,
        lastTestedAt: '',
      });
      setLabel('');
      setEndpointUrl('');
      setUsername('');
      setCredentialToken('');
      setDefaultBoardId('');
      setDefaultBoardName('');
      setFeedback({
        type: 'success',
        text: 'Kanal berhasil disimpan. Klik "Uji Koneksi" untuk memverifikasi kredensial.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi kanal.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestChannel = async (channel: ChannelDoc) => {
    setTestingId(channel.id);
    setFeedback(null);
    try {
      const res = await fetch('/api/channels/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: channel.platform,
          endpointUrl: channel.endpointUrl,
          username: channel.username,
          credentialToken: channel.credentialToken,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Uji koneksi gagal.');
      }

      const boards = Array.isArray(data.boards) ? data.boards : [];
      if (boards.length > 0) {
        setDiscoveredBoards((prev) => ({ ...prev, [channel.id]: boards }));
      }

      const nowIso = new Date().toISOString();
      await onUpdateChannelTestState(channel.id, {
        isConnected: true,
        lastTestedAt: nowIso,
        ...(boards.length > 0 && !channel.defaultBoardId
          ? { defaultBoardId: boards[0].id, defaultBoardName: boards[0].name }
          : {}),
      });

      setFeedback({
        type: 'success',
        text: `Terhubung ke ${channel.label} (${data.accountName || channel.platform}).`,
      });
    } catch (err) {
      await onUpdateChannelTestState(channel.id, {
        isConnected: false,
        lastTestedAt: new Date().toISOString(),
      });
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Koneksi gagal diverifikasi.',
      });
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-5 theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Tambah Koneksi Kanal
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Hubungkan WordPress REST API, Pinterest API v5, atau Webhook Media Sosial (Make/n8n/Zapier).
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Platform Tujuan
            </label>
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value as ChannelPlatform)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-700"
            >
              {PLATFORM_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Label Kanal
            </label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={
                platform === 'wordpress'
                  ? 'Blog Utama Perusahaan'
                  : platform === 'pinterest'
                    ? 'Pinterest Brand Studio'
                    : 'Akun Instagram Resmi'
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {platform === 'wordpress'
                ? 'URL Situs WordPress'
                : platform === 'pinterest'
                  ? 'URL Webhook Relay (Opsional jika pakai Access Token v5)'
                  : 'URL Webhook / Endpoint Publikasi'}
            </label>
            <input
              type="url"
              value={endpointUrl}
              onChange={(e) => setEndpointUrl(e.target.value)}
              placeholder={
                platform === 'wordpress'
                  ? 'https://bloganda.com'
                  : 'https://hook.eu2.make.com/...'
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
          </div>

          {platform === 'wordpress' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Username WP
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin_editor"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Status Default
                </label>
                <select
                  value={autoPublishStatus}
                  onChange={(e) =>
                    setAutoPublishStatus(e.target.value as 'publish' | 'draft' | 'future')
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-700"
                >
                  <option value="publish">Langsung Terbit (Publish)</option>
                  <option value="future">Jadwal Native WP (Future)</option>
                  <option value="draft">Simpan sebagai Draf</option>
                </select>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {platform === 'wordpress'
                ? 'WordPress Application Password'
                : platform === 'pinterest'
                  ? 'Pinterest OAuth2 Access Token (atau Secret Header)'
                  : 'Bearer Token / Secret Header (Opsional)'}
            </label>
            <input
              type="password"
              value={credentialToken}
              onChange={(e) => setCredentialToken(e.target.value)}
              placeholder="••••••••••••••••••••"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
          </div>

          {platform === 'pinterest' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Board ID Default
                </label>
                <input
                  type="text"
                  value={defaultBoardId}
                  onChange={(e) => setDefaultBoardId(e.target.value)}
                  placeholder="Otomatis saat Uji Koneksi"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nama Board
                </label>
                <input
                  type="text"
                  value={defaultBoardName}
                  onChange={(e) => setDefaultBoardName(e.target.value)}
                  placeholder="Inspirasi SEO"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            Simpan Kanal Publikasi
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

      <section className="lg:col-span-7 theme-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Daftar Kanal Terkonfigurasi
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Seluruh kredensial disimpan terisolasi per akun pemilik di Firestore.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {channels.length} kanal
          </span>
        </div>

        {channels.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Belum ada kanal publikasi terhubung
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Tambahkan situs WordPress, akun Pinterest, atau Webhook media sosial di panel kiri untuk mulai menjadwalkan publikasi otomatis.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {channels.map((ch) => {
              const Icon =
                ch.platform === 'wordpress'
                  ? Globe
                  : ch.platform === 'pinterest'
                    ? Bookmark
                    : Share2;
              const boards = discoveredBoards[ch.id] || [];
              return (
                <div key={ch.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {ch.label}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        <span className="capitalize">{ch.platform}</span>
                        <span aria-hidden="true">·</span>
                        <span className={ch.isConnected ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-amber-700 dark:text-amber-400'}>
                          {ch.isConnected ? 'Terverifikasi' : 'Belum Diuji'}
                        </span>
                        {ch.defaultBoardName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Board: {ch.defaultBoardName}</span>
                          </>
                        )}
                      </div>
                      {ch.endpointUrl && (
                        <div className="text-xs font-mono text-slate-400 truncate mt-1 max-w-md">
                          {ch.endpointUrl}
                        </div>
                      )}

                      {boards.length > 0 && (
                        <div className="mt-2">
                          <select
                            value={ch.defaultBoardId}
                            onChange={(e) => {
                              const selected = boards.find((b) => b.id === e.target.value);
                              if (selected) {
                                void onUpdateChannelTestState(ch.id, {
                                  isConnected: ch.isConnected,
                                  lastTestedAt: ch.lastTestedAt,
                                  defaultBoardId: selected.id,
                                  defaultBoardName: selected.name,
                                });
                              }
                            }}
                            className="rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800"
                          >
                            {boards.map((b) => (
                              <option key={b.id} value={b.id}>
                                Board: {b.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleTestChannel(ch)}
                      disabled={testingId === ch.id}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {testingId === ch.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <PlugZap className="w-3.5 h-3.5" />
                      )}
                      Uji Koneksi
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteChannel(ch.id)}
                      className="p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                      aria-label={`Hapus kanal ${ch.label}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
