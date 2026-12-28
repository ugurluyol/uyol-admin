import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Megaphone,
  Pin,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Skeleton from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import { ERP_ADMIN_API_URL } from '../../api/erpGlobalRoles.api';
import {
  erpPlatformApi,
  extractErpPlatformError,
  type ErpPlatformErrorInfo,
} from '../../api/erpPlatform.api';
import {
  ERP_RELEASE_CATEGORY_META,
  type ErpReleaseCategory,
  type ErpReleaseItem,
} from '../../types/erpPlatform';

interface ErpReleasesTabProps {
  onOpenConnectAccounts?: () => void;
}

const RELEASE_CATEGORIES: ErpReleaseCategory[] = [
  'feature',
  'improvement',
  'fix',
  'announcement',
];

function formatBakuDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('az-AZ', {
      timeZone: 'Asia/Baku',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return iso;
  }
}

export const ErpReleasesTab: React.FC<ErpReleasesTabProps> = ({
  onOpenConnectAccounts,
}) => {
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [errorInfo, setErrorInfo] = useState<ErpPlatformErrorInfo | null>(null);
  const [releases, setReleases] = useState<ErpReleaseItem[]>([]);
  const [currentVersion, setCurrentVersion] = useState<string>('');

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ErpReleaseCategory>('all');
  const [onlyPinned, setOnlyPinned] = useState(false);

  // Create Release Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [version, setVersion] = useState('');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [category, setCategory] = useState<ErpReleaseCategory>('feature');
  const [isPinned, setIsPinned] = useState(false);
  const [highlights, setHighlights] = useState<string[]>(['']);
  const [createError, setCreateError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<ErpReleaseItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadReleases = useCallback(async () => {
    setLoading(true);
    setErrorInfo(null);
    try {
      const res = await erpPlatformApi.listReleases();
      setReleases(res.releases || []);
      setCurrentVersion(res.current_version || res.releases?.[0]?.version || '');
    } catch (err) {
      setErrorInfo(
        extractErpPlatformError(err, 'Platforma yenilikləri və elanlar yüklənə bilmədi.'),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReleases();
  }, [loadReleases]);

  const kpis = useMemo(() => {
    const total = releases.length;
    const pinnedCount = releases.filter((r) => r.is_pinned).length;
    const latestVersion = currentVersion || releases[0]?.version || '—';
    return { total, pinnedCount, latestVersion };
  }, [releases, currentVersion]);

  const filteredReleases = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = releases.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (onlyPinned && !item.is_pinned) return false;
      if (!q) return true;
      const hay = [
        item.version,
        item.title,
        item.summary,
        ...(item.highlights || []),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
    // Show pinned items first while keeping order
    return [...list].sort((a, b) => Number(Boolean(b.is_pinned)) - Number(Boolean(a.is_pinned)));
  }, [releases, search, categoryFilter, onlyPinned]);

  const openCreateModal = () => {
    setCreateError(null);
    setVersion('');
    setTitle('');
    setSummary('');
    setCategory('feature');
    setIsPinned(false);
    setHighlights(['']);
    setCreateOpen(true);
  };

  const updateHighlightAt = (idx: number, val: string) => {
    setHighlights((prev) => prev.map((item, i) => (i === idx ? val : item)));
  };

  const addHighlightRow = () => {
    setHighlights((prev) => [...prev, '']);
  };

  const removeHighlightRow = (idx: number) => {
    setHighlights((prev) => (prev.length <= 1 ? [''] : prev.filter((_, i) => i !== idx)));
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    const cleanVersion = version.trim();
    const cleanTitle = title.trim();
    const cleanSummary = summary.trim();
    const cleanHighlights = highlights.map((h) => h.trim()).filter(Boolean);

    if (!cleanVersion) {
      setCreateError('Versiya kodu daxil edilməlidir (məs: v2.7.0).');
      return;
    }
    if (cleanTitle.length < 3) {
      setCreateError('Başlıq ən azı 3 simvoldan ibarət olmalıdır.');
      return;
    }
    if (cleanSummary.length < 5) {
      setCreateError('Qısa izah (summary) ən azı 5 simvoldan ibarət olmalıdır.');
      return;
    }

    setSubmitting(true);
    try {
      await erpPlatformApi.createRelease({
        version: cleanVersion,
        title: cleanTitle,
        summary: cleanSummary,
        category,
        highlights: cleanHighlights,
        is_pinned: isPinned,
      });
      setCreateOpen(false);
      toast(
        'success',
        `«${cleanVersion} — ${cleanTitle}» yayımlandı və bütün ERP istifadəçilərinin Ana Səhifəsində aktiv edildi.`,
      );
      await loadReleases();
    } catch (err) {
      const parsed = extractErpPlatformError(err, 'Yenilik / elan paylaşıla bilmədi.');
      setCreateError(parsed.message);
      toast('error', parsed.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await erpPlatformApi.deleteRelease(deleteTarget.id);
      const removedLabel = `${deleteTarget.version} — ${deleteTarget.title}`;
      setDeleteTarget(null);
      toast('success', `«${removedLabel}» silindi.`);
      await loadReleases();
    } catch (err) {
      const parsed = extractErpPlatformError(err, 'Elan silinərkən xəta baş verdi.');
      toast('error', parsed.message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Info Banner */}
      <Card className="p-4 border-l-4 border-l-[#DDF32C] bg-[#FCFCFC] dark:bg-[#222222]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-[10px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center shrink-0 mt-0.5">
              <Megaphone className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-[#1E1E1E] dark:text-[#F2F2F2]">
                  Platforma Yenilikləri & Elanlar (ERP Ana Səhifə Çıxışı)
                </h3>
                <Badge variant="brand">Canlı Yayım</Badge>
              </div>
              <p className="text-xs sm:text-sm text-[#3A3A3A] dark:text-[#CCCCCC] leading-relaxed">
                Buradan paylaşılan versiya notları və platforma elanları dərhal bütün UYOL ERP
                istifadəçilərinin vahid <strong>«Ana Səhifə»</strong> bölməsində görünür.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadReleases()}
              isLoading={loading}
            >
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              Yenilə
            </Button>
            <Button variant="primary" size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4 mr-1.5" />
              Yeni Yenilik / Elan
            </Button>
          </div>
        </div>
      </Card>

      {/* Non-crashing Error Banner */}
      {errorInfo && (
        <Card className="p-4 border border-red-300 dark:border-red-500/40 bg-red-50/70 dark:bg-red-950/25">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="h-5 w-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-red-800 dark:text-red-300">
                  Platforma Yenilikləri API bağlantısı uğursuz oldu
                  {errorInfo.status ? ` (HTTP ${errorInfo.status})` : ''}
                </p>
                <p className="text-xs text-red-700 dark:text-red-300/90">{errorInfo.message}</p>
                <p className="text-[11px] font-mono text-red-600/80 dark:text-red-400/80">
                  Endpoint: {ERP_ADMIN_API_URL}/api/v1/admin/releases
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {errorInfo.isAuthError && onOpenConnectAccounts && (
                <Button size="sm" variant="primary" onClick={onOpenConnectAccounts}>
                  accounts.uyol.app-a Qoşul
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => void loadReleases()}>
                <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                Yenidən yoxla
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* 3 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#666666] dark:text-[#A3A3A3]">
              Cari / Son ERP Versiyası
            </p>
            {loading ? (
              <Skeleton className="h-8 w-24 mt-1.5" />
            ) : (
              <p className="text-2xl font-bold font-mono text-[#1E1E1E] dark:text-[#F2F2F2] mt-1">
                {kpis.latestVersion}
              </p>
            )}
            <p className="text-[11px] text-[#8C8C8C] mt-0.5">ERP Ana Səhifəsində görünən versiya</p>
          </div>
          <div className="h-11 w-11 rounded-[12px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center shrink-0">
            <Tag className="h-5 w-5" />
          </div>
        </Card>

        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#666666] dark:text-[#A3A3A3]">
              Ümumi Yenilik & Elanlar
            </p>
            {loading ? (
              <Skeleton className="h-8 w-16 mt-1.5" />
            ) : (
              <p className="text-2xl font-bold text-[#1E1E1E] dark:text-[#F2F2F2] mt-1">
                {kpis.total.toLocaleString('az-AZ')}
              </p>
            )}
            <p className="text-[11px] text-[#8C8C8C] mt-0.5">Bütün yayımlanmış buraxılışlar</p>
          </div>
          <div className="h-11 w-11 rounded-[12px] bg-[#DDF32C] text-[#1E1E1E] flex items-center justify-center shrink-0">
            <Sparkles className="h-5 w-5" />
          </div>
        </Card>

        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#666666] dark:text-[#A3A3A3]">
              Bərkidilmiş (Pinned) Elanlar
            </p>
            {loading ? (
              <Skeleton className="h-8 w-16 mt-1.5" />
            ) : (
              <p className="text-2xl font-bold text-[#1E1E1E] dark:text-[#F2F2F2] mt-1">
                {kpis.pinnedCount.toLocaleString('az-AZ')}
              </p>
            )}
            <p className="text-[11px] text-[#8C8C8C] mt-0.5">
              Ana səhifədə yuxarıda sabit saxlanılanlar
            </p>
          </div>
          <div className="h-11 w-11 rounded-[12px] bg-[#F2F2F7] dark:bg-[#2E2E2E] text-[#1E1E1E] dark:text-[#DDF32C] flex items-center justify-center shrink-0">
            <Pin className="h-5 w-5" />
          </div>
        </Card>
      </div>

      {/* Filters Toolbar */}
      <Card className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-[#8C8C8C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Versiya, başlıq və ya yenilik mətnində axtar..."
            className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm rounded-[10px] bg-[#F7F7FA] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#3A3A3A] text-[#1E1E1E] dark:text-[#F2F2F2] focus:outline-none focus:ring-2 focus:ring-[#DDF32C]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8C8C8C] hover:text-[#1E1E1E] dark:hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`px-3 py-1.5 rounded-[10px] text-xs font-semibold transition-colors ${
              categoryFilter === 'all'
                ? 'bg-[#1E1E1E] text-[#DDF32C]'
                : 'bg-[#F2F2F7] dark:bg-[#262626] text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#E6E6E6] dark:hover:bg-[#333333]'
            }`}
          >
            Hamısı
          </button>
          {RELEASE_CATEGORIES.map((cat) => {
            const meta = ERP_RELEASE_CATEGORY_META[cat];
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-[10px] text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#DDF32C] text-[#1E1E1E]'
                    : 'bg-[#F2F2F7] dark:bg-[#262626] text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#E6E6E6] dark:hover:bg-[#333333]'
                }`}
              >
                {meta.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setOnlyPinned((v) => !v)}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-[10px] text-xs font-semibold border transition-colors ${
              onlyPinned
                ? 'bg-[#1E1E1E] text-[#DDF32C] border-[#1E1E1E]'
                : 'bg-[#FCFCFC] dark:bg-[#262626] text-[#3A3A3A] dark:text-[#CCCCCC] border-[#E6E6E6] dark:border-[#3A3A3A]'
            }`}
          >
            <Pin className="h-3 w-3" />
            Bərkidilmişlər
          </button>
        </div>
      </Card>

      {/* Releases Feed */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-36 w-full rounded-[14px]" />
          ))}
        </div>
      ) : filteredReleases.length === 0 ? (
        <Card className="p-12 text-center space-y-3">
          <Megaphone className="h-10 w-10 text-[#8C8C8C] mx-auto" />
          <p className="text-sm font-semibold text-[#1E1E1E] dark:text-[#F2F2F2]">
            {releases.length === 0
              ? 'Hələ yayımlanmış versiya və ya elan yoxdur'
              : 'Seçilmiş filtrə uyğun yenilik tapılmadı'}
          </p>
          <p className="text-xs text-[#666666] dark:text-[#A3A3A3]">
            İlk platforma yeniliyini paylaşaraq bütün ERP istifadəçilərinin Ana Səhifəsində
            göstərə bilərsiniz.
          </p>
          <Button variant="primary" size="sm" onClick={openCreateModal}>
            <Plus className="h-4 w-4 mr-1.5" />
            Yeni Yenilik / Elan Paylaş
          </Button>
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredReleases.map((item) => {
            const catMeta = ERP_RELEASE_CATEGORY_META[item.category as ErpReleaseCategory] || {
              label: item.category || 'Elan',
              variant: 'slate' as const,
            };
            const dateStr = formatBakuDateTime(item.published_at || item.created_at);

            return (
              <Card
                key={item.id}
                className={`p-5 space-y-3 ${
                  item.is_pinned ? 'border-2 border-[#DDF32C]' : ''
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-[8px] bg-[#1E1E1E] text-[#DDF32C] text-xs font-mono font-bold">
                        {item.version}
                      </span>
                      <Badge variant={catMeta.variant}>{catMeta.label}</Badge>
                      {item.is_pinned && (
                        <Badge variant="brand" className="gap-1">
                          <Pin className="h-3 w-3" />
                          Bərkidilib
                        </Badge>
                      )}
                      <span className="text-xs text-[#737373]">{dateStr}</span>
                      {(item.published_by || item.created_by) && (
                        <span className="text-xs text-[#737373]">
                          · {item.published_by || item.created_by}
                        </span>
                      )}
                    </div>
                    <h4 className="text-base font-bold text-[#1E1E1E] dark:text-[#F2F2F2]">
                      {item.title}
                    </h4>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setDeleteTarget(item)}
                    className="text-red-600 dark:text-red-400 hover:border-red-400 shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                    Sil
                  </Button>
                </div>

                {item.summary && (
                  <p className="text-xs sm:text-sm text-[#3A3A3A] dark:text-[#CCCCCC] leading-relaxed whitespace-pre-line">
                    {item.summary}
                  </p>
                )}

                {Array.isArray(item.highlights) && item.highlights.length > 0 && (
                  <div className="pt-2 border-t border-[#E6E6E6] dark:border-[#333333] space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#737373]">
                      Əsas Yeniliklər ({item.highlights.length})
                    </p>
                    <ul className="space-y-1">
                      {item.highlights.map((hl, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2 text-xs sm:text-sm text-[#1E1E1E] dark:text-[#E6E6E6]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-[#DDF32C] shrink-0 mt-0.5" />
                          <span>{hl}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* CREATE RELEASE MODAL */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1E1E1E]/65 backdrop-blur-xs"
          onClick={() => {
            if (!submitting) setCreateOpen(false);
          }}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-[16px] bg-[#FCFCFC] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 bg-[#1E1E1E] text-white border-b border-[#333333]">
              <div>
                <div className="flex items-center gap-2">
                  <Megaphone className="h-5 w-5 text-[#DDF32C]" />
                  <h3 className="text-base font-semibold">Yeni Platforma Yeniliyi / Elan Paylaş</h3>
                </div>
                <p className="text-xs text-[#CCCCCC] mt-0.5">
                  Dərhal bütün UYOL ERP istifadəçilərinin «Ana Səhifə» bölməsində görünəcək.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!submitting) setCreateOpen(false);
                }}
                className="p-1.5 rounded-[8px] text-[#CCCCCC] hover:text-white hover:bg-white/10"
                aria-label="Bağla"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleCreateSubmit}
              className="flex-1 overflow-y-auto p-5 space-y-4 support-scroller"
            >
              {createError && (
                <div className="p-3 rounded-[10px] bg-red-500/10 border border-red-400/50 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{createError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#333333] dark:text-[#E6E6E6] mb-1">
                    Versiya <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    placeholder="v2.7.0"
                    className="w-full px-3.5 py-2 text-sm font-mono rounded-[10px] bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#3A3A3A] text-[#1E1E1E] dark:text-[#F2F2F2] focus:outline-none focus:ring-2 focus:ring-[#DDF32C]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#333333] dark:text-[#E6E6E6] mb-1">
                    Kateqoriya <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ErpReleaseCategory)}
                    className="w-full px-3.5 py-2 text-sm rounded-[10px] bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#3A3A3A] text-[#1E1E1E] dark:text-[#F2F2F2] focus:outline-none focus:ring-2 focus:ring-[#DDF32C]"
                  >
                    {RELEASE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {ERP_RELEASE_CATEGORY_META[cat].label} ({cat})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#333333] dark:text-[#E6E6E6] mb-1">
                  Başlıq <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Məs: Multi-Şirkət (Holdinq MMC) və Modul Studiyası yeniliyi"
                  className="w-full px-3.5 py-2 text-sm rounded-[10px] bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#3A3A3A] text-[#1E1E1E] dark:text-[#F2F2F2] focus:outline-none focus:ring-2 focus:ring-[#DDF32C]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#333333] dark:text-[#E6E6E6] mb-1">
                  Qısa izah (Summary) <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={3}
                  required
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Bu versiyada nələr dəyişdi və istifadəçilərə hansı üstünlükləri verir..."
                  className="w-full px-3.5 py-2 text-sm rounded-[10px] bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#3A3A3A] text-[#1E1E1E] dark:text-[#F2F2F2] focus:outline-none focus:ring-2 focus:ring-[#DDF32C]"
                />
              </div>

              {/* Dynamic Highlights List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#333333] dark:text-[#E6E6E6]">
                    Əsas maddələr (Highlights)
                  </label>
                  <button
                    type="button"
                    onClick={addHighlightRow}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[8px] text-xs font-semibold bg-[#DDF32C] text-[#1E1E1E] hover:opacity-90"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Maddə əlavə et
                  </button>
                </div>

                <div className="space-y-2">
                  {highlights.map((val, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="text-xs font-mono text-[#737373] w-5 text-right shrink-0">
                        {idx + 1}.
                      </span>
                      <input
                        type="text"
                        value={val}
                        onChange={(e) => updateHighlightAt(idx, e.target.value)}
                        placeholder="Məs: Bir hesab altında birdən çox hüquqi şəxs (MMC) idarəetməsi"
                        className="flex-1 px-3 py-1.5 text-xs sm:text-sm rounded-[10px] bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#3A3A3A] text-[#1E1E1E] dark:text-[#F2F2F2] focus:outline-none focus:ring-2 focus:ring-[#DDF32C]"
                      />
                      <button
                        type="button"
                        onClick={() => removeHighlightRow(idx)}
                        aria-label="Maddəni sil"
                        className="p-1.5 rounded-[8px] text-[#737373] hover:text-red-600 hover:bg-red-500/10"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2.5 p-3 rounded-[10px] bg-[#F7F7FA] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] cursor-pointer text-xs sm:text-sm text-[#1E1E1E] dark:text-[#F2F2F2]">
                <input
                  type="checkbox"
                  checked={isPinned}
                  onChange={(e) => setIsPinned(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#1E1E1E] dark:accent-[#DDF32C]"
                />
                <span>
                  <strong>Yuxarıda bərkit</strong> (<code className="font-mono">is_pinned</code>) —
                  ERP Ana Səhifəsində vacib elan kimi önə çıxar
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E6E6E6] dark:border-[#333333]">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCreateOpen(false)}
                  disabled={submitting}
                >
                  Ləğv et
                </Button>
                <Button type="submit" variant="primary" isLoading={submitting}>
                  <Megaphone className="h-4 w-4 mr-1.5" />
                  Yayımla
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1E1E1E]/65 backdrop-blur-xs"
          onClick={() => {
            if (!deleting) setDeleteTarget(null);
          }}
        >
          <div
            className="w-full max-w-md rounded-[16px] bg-[#FCFCFC] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333] shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-[12px] bg-red-500/12 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-[#1E1E1E] dark:text-[#F2F2F2]">
                  Yenilik / Elanı Silmək İstəyirsiniz?
                </h3>
                <p className="text-xs sm:text-sm text-[#3A3A3A] dark:text-[#CCCCCC] leading-relaxed">
                  <strong>
                    {deleteTarget.version} — «{deleteTarget.title}»
                  </strong>{' '}
                  bütün ERP istifadəçilərinin Ana Səhifəsindən silinəcək.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E6E6E6] dark:border-[#333333]">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
              >
                Ləğv et
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                isLoading={deleting}
                onClick={() => void handleConfirmDelete()}
              >
                <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                Sil
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ErpReleasesTab;
