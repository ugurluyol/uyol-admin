import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Mail,
  MessageSquareText,
  Phone,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Input from '../../components/ui/Input';
import Skeleton from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../context/AuthContext';
import { accountsApi, extractAccountsError } from '../../api/accounts.api';
import { headlessMailApi } from '../../api/headlessMail.api';
import {
  extractLogisticsLandingError,
  logisticsLandingApi,
  LOGISTICS_ADMIN_API_URL,
  type LogisticsApiErrorInfo,
} from '../../api/logisticsLanding.api';
import type {
  LogisticsLead,
  LogisticsLeadCountsByStatus,
  LogisticsLeadStatus,
} from '../../types/logisticsLanding';
import {
  LOGISTICS_LANG_OPTIONS,
  LOGISTICS_LEAD_STATUS_META,
  LOGISTICS_LEAD_STATUS_ORDER,
} from '../../types/logisticsLanding';
import type { BusinessServiceLicenseMap, ErpPlatformService } from '../../types/erp';
import {
  buildBusinessServiceMetadata,
  buildOneMonthLicense,
} from '../../utils/businessServices';
import type { CentralDeliveryResult } from '../../types/accounts';

interface LogisticsLeadsTabProps {
  serviceCatalog: ErpPlatformService[];
  onAccountCreated: () => Promise<void> | void;
  onOpenConnectAccounts?: () => void;
}

const PAGE_SIZE = 50;

function formatBakuDateTime(iso: string): string {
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
    return d.toLocaleString('az-AZ');
  }
}

function slugifyTenant(name: string): string {
  const map: Record<string, string> = {
    ə: 'e', Ə: 'e', ğ: 'g', Ğ: 'g', ı: 'i', İ: 'i',
    ö: 'o', Ö: 'o', ş: 's', Ş: 's', ü: 'u', Ü: 'u', ç: 'c', Ç: 'c',
  };
  return name
    .split('')
    .map((ch) => map[ch] || ch)
    .join('')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function generateStrongPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghjkmnpqrstuvwxyz';
  const digits = '23456789';
  const syms = '@#$%&*!';
  const all = upper + lower + digits + syms;
  const pick = (pool: string) => pool[Math.floor(Math.random() * pool.length)];
  const chars = [pick(upper), pick(lower), pick(digits), pick(syms)];
  while (chars.length < 12) chars.push(pick(all));
  return chars.sort(() => Math.random() - 0.5).join('');
}

function formatReferrerHost(raw: string): string {
  const s = (raw || '').trim();
  if (!s) return 'Birbaşa';
  try {
    const u = new URL(s.startsWith('http') ? s : `https://${s}`);
    return u.hostname.replace(/^www\./, '');
  } catch {
    return s.slice(0, 40);
  }
}

export const LogisticsLeadsTab: React.FC<LogisticsLeadsTabProps> = ({
  serviceCatalog,
  onAccountCreated,
  onOpenConnectAccounts,
}) => {
  const { user } = useAuth();
  const { toast } = useToast();

  // Query state
  const [statusFilter, setStatusFilter] = useState<'all' | LogisticsLeadStatus>('all');
  const [langFilter, setLangFilter] = useState<string>('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [offset, setOffset] = useState(0);

  // Data state
  const [leads, setLeads] = useState<LogisticsLead[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<LogisticsLeadCountsByStatus>({
    new: 0,
    contacted: 0,
    qualified: 0,
    converted: 0,
    rejected: 0,
  });
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<LogisticsApiErrorInfo | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [updatingLeadId, setUpdatingLeadId] = useState<string | null>(null);

  // Drawer / modal state
  const [noteLead, setNoteLead] = useState<LogisticsLead | null>(null);
  const [convertLead, setConvertLead] = useState<LogisticsLead | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LogisticsLead | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setOffset(0);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchLeads = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await logisticsLandingApi.getLeads({
        status: statusFilter,
        lang: langFilter,
        search: debouncedSearch,
        limit: PAGE_SIZE,
        offset,
      });
      setLeads(res.leads || []);
      setTotal(res.total ?? 0);
      setCounts(
        res.counts_by_status || {
          new: 0,
          contacted: 0,
          qualified: 0,
          converted: 0,
          rejected: 0,
        },
      );
    } catch (err) {
      setApiError(extractLogisticsLandingError(err));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, langFilter, debouncedSearch, offset]);

  useEffect(() => {
    void fetchLeads();
  }, [fetchLeads]);

  const totalAllStatuses = useMemo(
    () =>
      (counts.new || 0) +
      (counts.contacted || 0) +
      (counts.qualified || 0) +
      (counts.converted || 0) +
      (counts.rejected || 0),
    [counts],
  );

  const handleInlineStatusChange = async (lead: LogisticsLead, nextStatus: LogisticsLeadStatus) => {
    if (lead.status === nextStatus) return;
    setUpdatingLeadId(lead.id);
    try {
      const updated = await logisticsLandingApi.updateLead(lead.id, { status: nextStatus });
      const prevStatus = lead.status;
      setLeads((prev) =>
        prev.map((item) => (item.id === lead.id ? { ...item, ...updated, status: nextStatus } : item)),
      );
      setCounts((prev) => ({
        ...prev,
        [prevStatus]: Math.max(0, (prev[prevStatus] || 0) - 1),
        [nextStatus]: (prev[nextStatus] || 0) + 1,
      }));
      toast(
        'success',
        `${lead.company_name} statusu «${LOGISTICS_LEAD_STATUS_META[nextStatus].label}» edildi`,
      );
    } catch (err) {
      toast('error', extractLogisticsLandingError(err).message);
    } finally {
      setUpdatingLeadId(null);
    }
  };

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      await logisticsLandingApi.exportLeadsCsv(statusFilter);
      toast('success', 'CSV faylı yükləndi');
    } catch (err) {
      toast('error', extractLogisticsLandingError(err, 'CSV ixracı uğursuz oldu').message);
    } finally {
      setExportingCsv(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await logisticsLandingApi.deleteLead(deleteTarget.id);
      toast('success', `«${deleteTarget.company_name}» müraciəti silindi`);
      setDeleteTarget(null);
      await fetchLeads();
    } catch (err) {
      toast('error', extractLogisticsLandingError(err, 'Müraciəti silmək mümkün olmadı').message);
    } finally {
      setDeleting(false);
    }
  };

  const handleConvertedFromModal = async (lead: LogisticsLead, createdEmail: string) => {
    try {
      const stamp = new Date().toLocaleDateString('az-AZ');
      const autoNote = [
        lead.admin_notes?.trim(),
        `[${stamp}] ERP_BUSINESS_ADMIN hesabı yaradıldı: ${createdEmail}`,
      ]
        .filter(Boolean)
        .join('\n');
      await logisticsLandingApi.updateLead(lead.id, {
        status: 'converted',
        admin_notes: autoNote,
        assigned_to: lead.assigned_to || user?.email || '',
      });
      await fetchLeads();
    } catch {
      // Account was already created; still refresh leads
      await fetchLeads();
    }
    await onAccountCreated();
  };

  const currentPage = Math.floor(offset / PAGE_SIZE) + 1;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-5">
      {/* Error Banner (Non-crashing) */}
      {apiError && (
        <div className="p-4 rounded-[12px] bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-red-800 dark:text-red-200">
                logistics.uyol.app Müraciətlər API-sinə qoşulmaq mümkün olmadı
              </p>
              <p className="text-xs text-red-700 dark:text-red-300 mt-0.5">{apiError.message}</p>
              <p className="text-[11px] text-red-600/80 dark:text-red-400/80 font-mono mt-1">
                {LOGISTICS_ADMIN_API_URL}/api/v1/admin/landing/leads
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {apiError.isAuthError && onOpenConnectAccounts && (
              <Button size="sm" variant="primary" onClick={onOpenConnectAccounts}>
                accounts.uyol.app-a Qoşul
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => void fetchLeads()}>
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              Yenidən yoxla
            </Button>
          </div>
        </div>
      )}

      {/* Status KPI Filter Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <button
          type="button"
          onClick={() => {
            setStatusFilter('all');
            setOffset(0);
          }}
          className={`text-left p-4 rounded-[12px] border transition-colors ${
            statusFilter === 'all'
              ? 'bg-[#1E1E1E] text-white border-[#1E1E1E]'
              : 'bg-[#FCFCFC] dark:bg-[#262626] border-[#E6E6E6] dark:border-[#333333] hover:border-[#1E1E1E]'
          }`}
        >
          <p
            className={`text-xs ${
              statusFilter === 'all' ? 'text-[#CCCCCC]' : 'text-[#666666] dark:text-[#B5B5B5]'
            }`}
          >
            Bütün Müraciətlər
          </p>
          <p
            className={`text-2xl font-bold mt-1 ${
              statusFilter === 'all' ? 'text-[#DDF32C]' : 'text-[#333333] dark:text-[#F2F2F2]'
            }`}
          >
            {totalAllStatuses}
          </p>
        </button>

        {LOGISTICS_LEAD_STATUS_ORDER.map((st) => {
          const meta = LOGISTICS_LEAD_STATUS_META[st];
          const val = counts[st] ?? 0;
          const active = statusFilter === st;
          const highlightNew = st === 'new' && val > 0 && !active;
          return (
            <button
              key={st}
              type="button"
              onClick={() => {
                setStatusFilter(st);
                setOffset(0);
              }}
              className={`text-left p-4 rounded-[12px] border transition-colors ${
                active
                  ? 'bg-[#1E1E1E] text-white border-[#1E1E1E]'
                  : highlightNew
                    ? 'bg-[#DDF32C]/20 dark:bg-[#DDF32C]/10 border-[#DDF32C] text-[#1E1E1E] dark:text-[#F2F2F2]'
                    : 'bg-[#FCFCFC] dark:bg-[#262626] border-[#E6E6E6] dark:border-[#333333] hover:border-[#1E1E1E]'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <p
                  className={`text-xs truncate ${
                    active ? 'text-[#CCCCCC]' : 'text-[#666666] dark:text-[#B5B5B5]'
                  }`}
                >
                  {meta.label}
                </p>
                {st === 'new' && val > 0 && (
                  <span className="inline-flex h-2 w-2 rounded-full bg-[#1E1E1E] dark:bg-[#DDF32C]" />
                )}
              </div>
              <p
                className={`text-2xl font-bold mt-1 ${
                  active ? 'text-[#DDF32C]' : 'text-[#333333] dark:text-[#F2F2F2]'
                }`}
              >
                {val}
              </p>
            </button>
          );
        })}
      </div>

      {/* Filter Toolbar + Table */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
              <Building2 className="h-4 w-4 text-[#333333] dark:text-[#DDF32C]" />
              logistics.uyol.app Müraciətləri ({total})
              {counts.new > 0 && <Badge variant="brand">{counts.new} yeni</Badge>}
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
              Landing səhifəsindən birbaşa gələn biznes müraciətləri. Status dəyişdikdə dərhal yadda saxlanır.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1 sm:flex-initial">
              <Search className="h-4 w-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Şirkət, e-poçt, telefon axtar..."
                className="w-full h-9 pl-9 pr-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs text-[#333333] dark:text-[#F2F2F2] focus:outline-none focus:ring-2 focus:ring-[#1E1E1E] dark:focus:ring-[#DDF32C]"
              />
            </div>

            <select
              aria-label="Dil filtri"
              value={langFilter}
              onChange={(e) => {
                setLangFilter(e.target.value);
                setOffset(0);
              }}
              className="h-9 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs font-medium text-[#333333] dark:text-[#F2F2F2]"
            >
              {LOGISTICS_LANG_OPTIONS.map((l) => (
                <option key={l} value={l}>
                  {l === 'all' ? 'Bütün dillər' : `Dil: ${l}`}
                </option>
              ))}
            </select>

            <Button
              size="sm"
              variant="secondary"
              isLoading={loading}
              onClick={() => void fetchLeads()}
            >
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              Yenilə
            </Button>

            <Button
              size="sm"
              variant="secondary"
              isLoading={exportingCsv}
              onClick={() => void handleExportCsv()}
            >
              <Download className="h-3.5 w-3.5 mr-1.5" />
              CSV Yüklə
            </Button>
          </div>
        </div>

        {/* Leads Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-[11px] uppercase tracking-wider text-[#737373]">
                <th className="py-2.5 pr-3">Tarix</th>
                <th className="py-2.5 pr-3">Şirkət adı</th>
                <th className="py-2.5 pr-3">E-poçt & Mobil</th>
                <th className="py-2.5 pr-3 text-right">Reys/ay</th>
                <th className="py-2.5 pr-3">Dil</th>
                <th className="py-2.5 pr-3">Mənbə / UTM</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5 pr-3">Məsul şəxs</th>
                <th className="py-2.5 text-right">Əməliyyatlar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {loading && leads.length === 0 ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={9} className="py-3">
                      <Skeleton className="h-9 w-full" />
                    </td>
                  </tr>
                ))
              ) : leads.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-sm text-[#737373]">
                    {apiError
                      ? 'Məlumat yüklənmədi — yuxarıdakı «Yenidən yoxla» düyməsini sıxın.'
                      : 'Seçilmiş filtrlərə uyğun müraciət tapılmadı.'}
                  </td>
                </tr>
              ) : (
                leads.map((lead) => {
                  const utmSummary = [lead.utm_source, lead.utm_medium, lead.utm_campaign]
                    .filter(Boolean)
                    .join(' / ');
                  const refHost = formatReferrerHost(lead.referrer);
                  return (
                    <tr
                      key={lead.id}
                      className="hover:bg-[#F2F2F7]/70 dark:hover:bg-[#1E1E1E]/60 transition-colors align-top"
                    >
                      <td className="py-3 pr-3 text-xs text-[#666666] dark:text-[#B5B5B5] whitespace-nowrap">
                        {formatBakuDateTime(lead.created_at)}
                      </td>

                      <td className="py-3 pr-3">
                        <p className="font-semibold text-[#333333] dark:text-[#F2F2F2]">
                          {lead.company_name}
                        </p>
                        {lead.admin_notes && (
                          <p
                            className="text-[11px] text-[#737373] mt-0.5 line-clamp-1 max-w-[200px]"
                            title={lead.admin_notes}
                          >
                            Qeyd: {lead.admin_notes}
                          </p>
                        )}
                      </td>

                      <td className="py-3 pr-3 text-xs space-y-1">
                        <a
                          href={`mailto:${lead.email}`}
                          className="flex items-center gap-1.5 text-[#333333] dark:text-[#F2F2F2] hover:underline"
                        >
                          <Mail className="h-3.5 w-3.5 text-[#737373] shrink-0" />
                          <span className="truncate max-w-[180px]">{lead.email}</span>
                        </a>
                        <a
                          href={`tel:${lead.phone.replace(/\s+/g, '')}`}
                          className="flex items-center gap-1.5 text-[#666666] dark:text-[#B5B5B5] hover:text-[#1E1E1E] dark:hover:text-[#DDF32C]"
                        >
                          <Phone className="h-3.5 w-3.5 text-[#737373] shrink-0" />
                          <span className="whitespace-nowrap">{lead.phone}</span>
                        </a>
                      </td>

                      <td className="py-3 pr-3 text-right font-semibold text-[#333333] dark:text-[#F2F2F2] whitespace-nowrap">
                        {lead.monthly_trips}
                      </td>

                      <td className="py-3 pr-3">
                        <Badge variant="slate">{(lead.lang || 'AZ').toUpperCase()}</Badge>
                      </td>

                      <td className="py-3 pr-3 text-xs">
                        {utmSummary ? (
                          <div>
                            <p className="font-medium text-[#333333] dark:text-[#F2F2F2]">
                              {utmSummary}
                            </p>
                            {lead.referrer && (
                              <p className="text-[11px] text-[#737373]">{refHost}</p>
                            )}
                          </div>
                        ) : (
                          <span className="text-[#666666] dark:text-[#B5B5B5]">{refHost}</span>
                        )}
                      </td>

                      <td className="py-3 pr-3">
                        <select
                          aria-label={`${lead.company_name} statusu`}
                          disabled={updatingLeadId === lead.id}
                          value={lead.status}
                          onChange={(e) =>
                            void handleInlineStatusChange(
                              lead,
                              e.target.value as LogisticsLeadStatus,
                            )
                          }
                          className="h-8 px-2 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs font-semibold text-[#333333] dark:text-[#F2F2F2]"
                        >
                          {LOGISTICS_LEAD_STATUS_ORDER.map((st) => (
                            <option key={st} value={st}>
                              {LOGISTICS_LEAD_STATUS_META[st].label}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-3 pr-3 text-xs text-[#666666] dark:text-[#B5B5B5]">
                        {lead.assigned_to ? (
                          <span className="font-medium text-[#333333] dark:text-[#F2F2F2]">
                            {lead.assigned_to}
                          </span>
                        ) : (
                          <span className="text-[#999999]">Təyin edilməyib</span>
                        )}
                      </td>

                      <td className="py-3 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => setConvertLead(lead)}
                            title="Bu müraciət üçün ERP_BUSINESS_ADMIN hesabı yarat"
                          >
                            <UserPlus className="h-3.5 w-3.5 mr-1" />
                            Biznes Hesabı Yarat
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setNoteLead(lead)}
                            title="Admin qeydi və məsul şəxs"
                          >
                            <MessageSquareText className="h-3.5 w-3.5 mr-1" />
                            Qeyd
                          </Button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(lead)}
                            title="Spam / Test müraciətini sil"
                            className="h-8 w-8 inline-flex items-center justify-center rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] text-[#737373] hover:text-red-600 hover:border-red-300 transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {total > PAGE_SIZE && (
          <div className="flex items-center justify-between pt-2 border-t border-[#E6E6E6] dark:border-[#333333] text-xs text-[#666666] dark:text-[#B5B5B5]">
            <span>
              Göstərilir: {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} / {total}
            </span>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
              >
                <ChevronLeft className="h-3.5 w-3.5 mr-1" />
                Əvvəlki
              </Button>
              <span className="font-semibold text-[#333333] dark:text-[#F2F2F2]">
                {currentPage} / {totalPages}
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={offset + PAGE_SIZE >= total}
                onClick={() => setOffset(offset + PAGE_SIZE)}
              >
                Növbəti
                <ChevronRight className="h-3.5 w-3.5 ml-1" />
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Admin Note / Lead Details Drawer */}
      {noteLead && (
        <LeadNotesDrawer
          lead={noteLead}
          defaultAssignee={user?.email || ''}
          onClose={() => setNoteLead(null)}
          onSaved={async () => {
            setNoteLead(null);
            await fetchLeads();
          }}
          onConvert={(l) => {
            setNoteLead(null);
            setConvertLead(l);
          }}
        />
      )}

      {/* Prefilled ERP_BUSINESS_ADMIN Creation Modal */}
      {convertLead && (
        <ConvertLeadToBusinessModal
          lead={convertLead}
          serviceCatalog={serviceCatalog}
          actorEmail={user?.email}
          onClose={() => setConvertLead(null)}
          onCreated={async (email) => {
            await handleConvertedFromModal(convertLead, email);
          }}
        />
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-[16px] bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2]">
                  Müraciəti silmək istəyirsiniz?
                </h4>
                <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-1">
                  <strong>{deleteTarget.company_name}</strong> ({deleteTarget.email}) spam/test
                  müraciəti bazadan birdəfəlik silinəcək.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="p-1 text-[#737373] hover:text-[#333333]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
              >
                Ləğv et
              </Button>
              <Button
                size="sm"
                variant="danger"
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

/* ============================================================================
   Admin Notes & Lead Detail Drawer
   ============================================================================ */
interface LeadNotesDrawerProps {
  lead: LogisticsLead;
  defaultAssignee: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onConvert: (lead: LogisticsLead) => void;
}

const LeadNotesDrawer: React.FC<LeadNotesDrawerProps> = ({
  lead,
  defaultAssignee,
  onClose,
  onSaved,
  onConvert,
}) => {
  const { toast } = useToast();
  const [status, setStatus] = useState<LogisticsLeadStatus>(lead.status);
  const [assignedTo, setAssignedTo] = useState(lead.assigned_to || '');
  const [notes, setNotes] = useState(lead.admin_notes || '');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await logisticsLandingApi.updateLead(lead.id, {
        status,
        assigned_to: assignedTo.trim(),
        admin_notes: notes,
      });
      toast('success', 'Müraciət məlumatları yeniləndi');
      await onSaved();
    } catch (err) {
      toast('error', extractLogisticsLandingError(err, 'Yeniləmə uğursuz oldu').message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex justify-end"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg h-full bg-[#FCFCFC] dark:bg-[#1E1E1E] border-l border-[#E6E6E6] dark:border-[#333333] p-6 overflow-y-auto flex flex-col justify-between gap-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Badge variant={LOGISTICS_LEAD_STATUS_META[lead.status].badgeVariant}>
                {LOGISTICS_LEAD_STATUS_META[lead.status].label}
              </Badge>
              <h3 className="text-lg font-semibold text-[#333333] dark:text-[#F2F2F2] mt-2">
                {lead.company_name}
              </h3>
              <p className="text-xs text-[#737373] mt-0.5">
                Daxil olub: {formatBakuDateTime(lead.created_at)} · Dil: {lead.lang}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-[8px] hover:bg-[#F2F2F7] dark:hover:bg-[#2C2C2C] text-[#737373]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Contact & Attribution Summary */}
          <div className="p-4 rounded-[12px] bg-[#F2F2F7] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] grid grid-cols-2 gap-3 text-xs">
            <div>
              <p className="text-[#737373]">E-poçt</p>
              <a
                href={`mailto:${lead.email}`}
                className="font-semibold text-[#333333] dark:text-[#F2F2F2] hover:underline break-all"
              >
                {lead.email}
              </a>
            </div>
            <div>
              <p className="text-[#737373]">Mobil nömrə</p>
              <a
                href={`tel:${lead.phone.replace(/\s+/g, '')}`}
                className="font-semibold text-[#333333] dark:text-[#F2F2F2] hover:underline"
              >
                {lead.phone}
              </a>
            </div>
            <div>
              <p className="text-[#737373]">Aylıq reys həcmi</p>
              <p className="font-semibold text-[#333333] dark:text-[#F2F2F2]">
                {lead.monthly_trips} reys / ay
              </p>
            </div>
            <div>
              <p className="text-[#737373]">Mənbə / Referrer</p>
              <p className="font-semibold text-[#333333] dark:text-[#F2F2F2] truncate">
                {lead.utm_source || formatReferrerHost(lead.referrer)}
              </p>
            </div>
            {(lead.utm_source || lead.utm_medium || lead.utm_campaign) && (
              <div className="col-span-2 pt-2 border-t border-[#E6E6E6] dark:border-[#333333]">
                <p className="text-[#737373]">UTM Parametrləri</p>
                <p className="font-mono text-[11px] text-[#333333] dark:text-[#F2F2F2] mt-0.5">
                  source={lead.utm_source || '-'} · medium={lead.utm_medium || '-'} · campaign=
                  {lead.utm_campaign || '-'}
                </p>
              </div>
            )}
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#333333] dark:text-[#F2F2F2] mb-1.5">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as LogisticsLeadStatus)}
                className="w-full h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-white dark:bg-[#262626] text-sm text-[#333333] dark:text-[#F2F2F2]"
              >
                {LOGISTICS_LEAD_STATUS_ORDER.map((st) => (
                  <option key={st} value={st}>
                    {LOGISTICS_LEAD_STATUS_META[st].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-[#333333] dark:text-[#F2F2F2]">
                  Məsul şəxs
                </label>
                {defaultAssignee && assignedTo !== defaultAssignee && (
                  <button
                    type="button"
                    onClick={() => setAssignedTo(defaultAssignee)}
                    className="text-[11px] font-semibold text-[#333333] dark:text-[#DDF32C] hover:underline"
                  >
                    Özümə təyin et
                  </button>
                )}
              </div>
              <Input
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                placeholder="Məs: admin@uyol.app"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#333333] dark:text-[#F2F2F2] mb-1.5">
                Admin qeydləri
              </label>
              <textarea
                rows={5}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Zəng nəticəsi, razılaşdırılan tarif, müqavilə tarixi..."
                className="w-full p-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-white dark:bg-[#262626] text-sm text-[#333333] dark:text-[#F2F2F2] focus:outline-none focus:ring-2 focus:ring-[#1E1E1E] dark:focus:ring-[#DDF32C]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => onConvert(lead)}
              >
                <UserPlus className="h-3.5 w-3.5 mr-1.5" />
                Biznes Hesabı Yarat
              </Button>
              <div className="flex items-center gap-2">
                <Button type="button" variant="secondary" onClick={onClose}>
                  Bağla
                </Button>
                <Button type="submit" variant="primary" isLoading={saving}>
                  Yadda saxla
                </Button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
   Prefilled ERP_BUSINESS_ADMIN Creation Modal (auto-converts lead on success)
   ============================================================================ */
interface ConvertLeadModalProps {
  lead: LogisticsLead;
  serviceCatalog: ErpPlatformService[];
  actorEmail?: string;
  onClose: () => void;
  onCreated: (createdEmail: string) => Promise<void>;
}

const ConvertLeadToBusinessModal: React.FC<ConvertLeadModalProps> = ({
  lead,
  serviceCatalog,
  actorEmail,
  onClose,
  onCreated,
}) => {
  const { toast } = useToast();

  const [companyName, setCompanyName] = useState(lead.company_name || '');
  const [tenantId, setTenantId] = useState(() => slugifyTenant(lead.company_name || ''));
  const [tenantEdited, setTenantEdited] = useState(false);
  const [email, setEmail] = useState(lead.email || '');
  const [primaryEmail, setPrimaryEmail] = useState(lead.email || '');
  const [phoneNumber, setPhoneNumber] = useState(lead.phone || '');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState(() => generateStrongPassword());
  const [createMailbox, setCreateMailbox] = useState(
    (lead.email || '').toLowerCase().endsWith('@uyol.app'),
  );
  const [selectedServices, setSelectedServices] = useState<string[]>(() =>
    serviceCatalog.map((s) => s.id),
  );
  const [submitting, setSubmitting] = useState(false);

  // Post-creation state (OTP verification if required)
  const [created, setCreated] = useState<{
    uid: string;
    email: string;
    primaryEmail: string;
    password: string;
    tenantId: string;
    verificationRequired: boolean;
    otpCode: string;
    otpVerified: boolean;
    delivery?: CentralDeliveryResult;
  } | null>(null);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [resendingOtp, setResendingOtp] = useState(false);

  const toggleService = (id: string) => {
    setSelectedServices((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedTenant = (tenantId.trim() || slugifyTenant(companyName)).trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPrimary = (primaryEmail.trim() || cleanEmail).toLowerCase();

    if (!companyName.trim() || !resolvedTenant || !cleanEmail) {
      toast('error', 'Şirkət adı, Tenant ID və E-poçt mütləqdir');
      return;
    }
    if (password.length < 8) {
      toast('error', 'Şifrə minimum 8 simvol olmalıdır');
      return;
    }

    setSubmitting(true);
    try {
      const now = new Date();
      const initialLicenses: BusinessServiceLicenseMap = {};
      for (const svcId of selectedServices) {
        const svcDef = serviceCatalog.find((s) => s.id === svcId);
        initialLicenses[svcId] = buildOneMonthLicense(
          svcId,
          actorEmail,
          now,
          svcDef?.defaultDurationMonths || 1,
        );
      }

      const metadata = buildBusinessServiceMetadata(
        {
          companyName: companyName.trim(),
          tenantId: resolvedTenant,
          tier: 'business',
          sourceLeadId: lead.id,
          estimatedMonthlyTrips: lead.monthly_trips,
        },
        initialLicenses,
        actorEmail,
        now,
        serviceCatalog,
      );

      const acc = await accountsApi.createAccount({
        email: cleanEmail,
        primaryEmail: cleanPrimary,
        phoneNumber: phoneNumber.trim() || undefined,
        password,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        isActive: true,
        isVerified: true,
        metadata,
        roles: [
          {
            systemCode: 'ERP',
            role: 'ERP_BUSINESS_ADMIN',
            tenantId: resolvedTenant,
          },
        ],
      });

      if (createMailbox && cleanEmail.endsWith('@uyol.app')) {
        try {
          await headlessMailApi.createAdminMailbox({
            address: cleanEmail,
            mailbox_type: 'personal',
            external_account_id: acc.uid,
            display_name: `${firstName.trim()} ${lastName.trim()}`.trim() || companyName.trim(),
            quota_mb: 5120,
          });
        } catch {
          // Best-effort mailbox creation
        }
      }

      // Automatically mark landing lead as converted
      await onCreated(cleanEmail);

      setCreated({
        uid: acc.uid,
        email: cleanEmail,
        primaryEmail: acc.targetEmail || cleanPrimary,
        password,
        tenantId: resolvedTenant,
        verificationRequired: Boolean(acc.verificationRequired),
        otpCode: acc.devOtp || '',
        otpVerified: !acc.verificationRequired,
        delivery: acc.delivery,
      });

      toast(
        'success',
        `Biznes Admin hesabı yaradıldı və müraciət «Müştəri oldu» statusuna keçirildi`,
      );
    } catch (err) {
      toast('error', extractAccountsError(err, 'Biznes Admin hesabı yaradıla bilmədi'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!created || created.otpCode.trim().length < 6) {
      toast('error', '6 rəqəmli OTP kodunu daxil edin');
      return;
    }
    setVerifyingOtp(true);
    try {
      await accountsApi.verifyRegistrationOtp(created.primaryEmail, created.otpCode.trim());
      setCreated((prev) => (prev ? { ...prev, otpVerified: true } : null));
      toast('success', 'Hesab OTP ilə aktivləşdirildi');
    } catch (err) {
      toast('error', extractAccountsError(err, 'OTP təsdiqlənmədi'));
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleResendOtp = async () => {
    if (!created) return;
    setResendingOtp(true);
    try {
      const res = await accountsApi.adminResendAccountOtp(created.uid);
      toast(
        res.delivery && !res.delivery.sent ? 'error' : 'info',
        res.delivery?.error || `Yeni OTP kodu ${created.primaryEmail} ünvanına göndərildi`,
      );
    } catch (err) {
      toast('error', extractAccountsError(err, 'OTP yenidən göndərilmədi'));
    } finally {
      setResendingOtp(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl my-6 rounded-[16px] bg-[#FCFCFC] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333] p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[11px] font-semibold">
              <Sparkles className="h-3 w-3" />
              ERP_BUSINESS_ADMIN · Avtomatik Konversiya
            </div>
            <h3 className="text-lg font-semibold text-[#333333] dark:text-[#F2F2F2] mt-2">
              Biznes Hesabı Yarat — {lead.company_name}
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
              Hesab yaradıldıqda müraciət avtomatik <strong>Müştəri oldu (Converted)</strong>{' '}
              statusuna keçəcək və seçilmiş servislərə 1 aylıq lisenziya veriləcək.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-[8px] hover:bg-[#F2F2F7] dark:hover:bg-[#2C2C2C] text-[#737373]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {created ? (
          <div className="space-y-4">
            <div className="p-4 rounded-[12px] bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 space-y-2">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-200 font-semibold text-sm">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                Biznes Admin yaradıldı & Müraciət «Converted» edildi
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1">
                <div>
                  <span className="text-[#666666] dark:text-[#B5B5B5]">Giriş E-poçtu: </span>
                  <strong className="font-mono">{created.email}</strong>
                </div>
                <div>
                  <span className="text-[#666666] dark:text-[#B5B5B5]">Tenant ID: </span>
                  <strong className="font-mono">{created.tenantId}</strong>
                </div>
                <div className="sm:col-span-2 flex items-center gap-2">
                  <span className="text-[#666666] dark:text-[#B5B5B5]">Müvəqqəti Şifrə: </span>
                  <code className="px-2 py-0.5 rounded bg-white dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] font-mono">
                    {created.password}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(
                        `U YOL Logistics Giriş:\nURL: https://logistics.uyol.app/login\nE-poçt: ${created.email}\nŞifrə: ${created.password}`,
                      );
                      toast('success', 'Giriş məlumatları kopyalandı');
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E1E1E] dark:text-[#DDF32C] hover:underline"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Kopyala
                  </button>
                </div>
              </div>
            </div>

            {created.verificationRequired && !created.otpVerified && (
              <div className="p-4 rounded-[12px] bg-[#F2F2F7] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] space-y-3">
                <p className="text-xs font-semibold text-[#333333] dark:text-[#F2F2F2]">
                  OTP Təsdiqi ({created.primaryEmail})
                </p>
                {created.delivery && !created.delivery.sent && (
                  <p className="text-xs text-red-600 dark:text-red-400">
                    OTP göndərişi xətası: {created.delivery.error || 'E-poçt çatdırılmadı'}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    value={created.otpCode}
                    onChange={(e) =>
                      setCreated((prev) => (prev ? { ...prev, otpCode: e.target.value } : null))
                    }
                    placeholder="6 rəqəmli OTP kodu"
                    className="w-44 font-mono"
                  />
                  <Button
                    size="sm"
                    variant="primary"
                    isLoading={verifyingOtp}
                    onClick={() => void handleVerifyOtp()}
                  >
                    <ShieldCheck className="h-3.5 w-3.5 mr-1.5" />
                    OTP Təsdiqlə
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    isLoading={resendingOtp}
                    onClick={() => void handleResendOtp()}
                  >
                    <Send className="h-3.5 w-3.5 mr-1.5" />
                    Yenidən göndər
                  </Button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <a
                href="https://logistics.uyol.app/login"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#333333] dark:text-[#DDF32C] hover:underline"
              >
                logistics.uyol.app/login aç
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <Button variant="primary" onClick={onClose}>
                Tamamla
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Şirkət adı *</label>
                <Input
                  required
                  value={companyName}
                  onChange={(e) => {
                    setCompanyName(e.target.value);
                    if (!tenantEdited) setTenantId(slugifyTenant(e.target.value));
                  }}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Tenant ID *</label>
                <Input
                  required
                  value={tenantId}
                  onChange={(e) => {
                    setTenantEdited(true);
                    setTenantId(e.target.value);
                  }}
                  className="font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Giriş E-poçtu *</label>
                <Input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">OTP / Əsas E-poçt</label>
                <Input
                  type="email"
                  value={primaryEmail}
                  onChange={(e) => setPrimaryEmail(e.target.value)}
                  placeholder="Boşdursa giriş e-poçtu istifadə olunur"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Mobil nömrə</label>
                <Input
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold">Şifrə *</label>
                  <button
                    type="button"
                    onClick={() => setPassword(generateStrongPassword())}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#333333] dark:text-[#DDF32C] hover:underline"
                  >
                    <KeyRound className="h-3 w-3" />
                    Yeni şifrə
                  </button>
                </div>
                <Input
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Ad (opsional)</label>
                <Input
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Direktor / Menecer adı"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Soyad (opsional)</label>
                <Input
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Soyad"
                />
              </div>
            </div>

            {email.toLowerCase().endsWith('@uyol.app') && (
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={createMailbox}
                  onChange={(e) => setCreateMailbox(e.target.checked)}
                />
                <code>@uyol.app</code> ünvanı üçün poçt qutusunu da avtomatik aç
              </label>
            )}

            {/* Dynamic 1-Month ERP Services Selection */}
            <div className="space-y-2 pt-2 border-t border-[#E6E6E6] dark:border-[#333333]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#333333] dark:text-[#F2F2F2]">
                  1 Aylıq ERP Servis İcazələri ({selectedServices.length} / {serviceCatalog.length})
                </p>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setSelectedServices(serviceCatalog.map((s) => s.id))}
                    className="font-semibold text-[#333333] dark:text-[#DDF32C] hover:underline"
                  >
                    Hamısını seç
                  </button>
                  <span className="text-[#999999]">·</span>
                  <button
                    type="button"
                    onClick={() => setSelectedServices([])}
                    className="font-semibold text-[#737373] hover:underline"
                  >
                    Təmizlə
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-44 overflow-y-auto pr-1">
                {serviceCatalog.map((svc) => {
                  const checked = selectedServices.includes(svc.id);
                  return (
                    <label
                      key={svc.id}
                      className={`flex items-start gap-2 p-2.5 rounded-[10px] border text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'border-[#1E1E1E] dark:border-[#DDF32C] bg-[#DDF32C]/15'
                          : 'border-[#E6E6E6] dark:border-[#333333] bg-white dark:bg-[#262626]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleService(svc.id)}
                        className="mt-0.5"
                      />
                      <span className="min-w-0">
                        <span className="block font-semibold text-[#333333] dark:text-[#F2F2F2] truncate">
                          {svc.shortName || svc.name}
                        </span>
                        <span className="block text-[10px] text-[#737373] font-mono">
                          {svc.code}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#E6E6E6] dark:border-[#333333]">
              <Button type="button" variant="secondary" onClick={onClose}>
                Ləğv et
              </Button>
              <Button type="submit" variant="primary" isLoading={submitting}>
                <UserPlus className="h-4 w-4 mr-1.5" />
                Biznes Hesabı Yarat & Converted Et
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
