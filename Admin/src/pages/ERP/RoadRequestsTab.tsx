import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Copy,
  FileText,
  Globe,
  Inbox,
  Mail,
  RefreshCw,
  Send,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import {
  statsApi,
  type LandingSummaryResponse,
  type LogisticsApplicationItem,
} from '../../api/stats.api';
import {
  INVITE_TEXTS,
  LCUR,
  ROAD_APP_STAGES,
  ROAD_CURRENCIES,
  ROAD_MODULES,
  actAktOf,
  addRoadAudit,
  apName,
  apStageLabel,
  bal,
  cardOk,
  dmy,
  inviteLangForCompany,
  isRes,
  lgOf,
  mkAvans,
  money,
  r2,
  restOf,
  tAt,
  vatFor,
  type RoadApplication,
  type RoadCurrency,
  type RoadDocLang,
  type RoadState,
} from '../../utils/roadBillingStore';
import type { RoadDocSpec } from './RoadDocumentModal';

interface RoadRequestsTabProps {
  state: RoadState;
  mutate: (fn: (draft: RoadState) => void, toastMsg?: string) => void;
  onOpenDoc: (doc: RoadDocSpec, lang?: RoadDocLang) => void;
  onOpenCompany: (companyId: string) => void;
}

export const RoadRequestsTab: React.FC<RoadRequestsTabProps> = ({
  state,
  mutate,
  onOpenDoc,
  onOpenCompany,
}) => {
  const { toast } = useToast();
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [liveApps, setLiveApps] = useState<LogisticsApplicationItem[]>([]);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveStats, setLiveStats] = useState<LandingSummaryResponse | null>(null);
  const [updatingLiveId, setUpdatingLiveId] = useState<number | null>(null);

  const loadLiveLogisticsData = useCallback(async () => {
    setLiveLoading(true);
    try {
      const [appsRes, statsRes] = await Promise.allSettled([
        statsApi.getLogisticsApplications(),
        statsApi.getLandingSummary({ site: 'logistics.uyol.app' }),
      ]);
      if (appsRes.status === 'fulfilled') setLiveApps(appsRes.value.items || []);
      if (statsRes.status === 'fulfilled') setLiveStats(statsRes.value);
    } finally {
      setLiveLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLiveLogisticsData();
  }, [loadLiveLogisticsData]);

  const handleLiveStageChange = async (app: LogisticsApplicationItem, nextStatus: string) => {
    setUpdatingLiveId(app.dbId);
    try {
      await statsApi.updateLogisticsApplication(app.dbId, { status: nextStatus });
      setLiveApps((prev) =>
        prev.map((item) =>
          item.dbId === app.dbId
            ? {
                ...item,
                st: nextStatus as LogisticsApplicationItem['st'],
                status: nextStatus as LogisticsApplicationItem['status'],
              }
            : item
        )
      );
      toast('success', `${app.company} müraciət mərhələsi yeniləndi`);
    } catch {
      toast('error', 'Müraciət mərhələsini yeniləmək mümkün olmadı');
    } finally {
      setUpdatingLiveId(null);
    }
  };

  const handleImportToRoadPipeline = (app: LogisticsApplicationItem) => {
    const existing = state.apps.find(
      (a) => a.id === app.id || (a.email.toLowerCase() === app.email.toLowerCase() && a.at === app.at)
    );
    if (existing) {
      setSelectedAppId(existing.id);
      return;
    }
    mutate((S) => {
      S.apps.unshift({
        id: app.id,
        at: app.at || S.today,
        due: app.due || S.today,
        company: app.company,
        email: app.email,
        phone: app.phone,
        trips: app.trips,
        lang: app.lang || 'AZ',
        st: app.st,
        note: app.note || `logistics.uyol.app canlı müraciət (${app.appCode})`,
      });
      addRoadAudit(S, `Canlı landing müraciəti əlavə olundu: ${app.company} (${app.appCode})`);
    }, `${app.company} kommersiya təklifi pipeline-ına köçürüldü`);
    setSelectedAppId(app.id);
  };

  // Offer draft state keyed by selected app
  const selectedApp = selectedAppId ? state.apps.find((a) => a.id === selectedAppId) || null : null;

  if (selectedApp) {
    return (
      <RequestDetailView
        state={state}
        app={selectedApp}
        mutate={mutate}
        onBack={() => setSelectedAppId(null)}
        onOpenDoc={onOpenDoc}
        onOpenCompany={onOpenCompany}
        toast={toast}
      />
    );
  }

  const list = [...state.apps].sort((a, b) => b.at.localeCompare(a.at));
  const late = list.filter((a) => a.st === 'new' && state.today > a.due);

  return (
    <div className="space-y-6">
      {/* Live logistics.uyol.app Landing Stats Summary */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
              <Globe className="h-4 w-4 text-[#333333] dark:text-[#DDF32C]" />
              logistics.uyol.app — Canlı Landing Statistikası (Son 30 gün)
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
              Landing səhifədən gələn baxışlar, «Daxil olun» klikləri və real PostgreSQL müraciətləri
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              isLoading={liveLoading}
              onClick={() => void loadLiveLogisticsData()}
            >
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              Yenilə
            </Button>
            <Link
              to="/admin/landing-analytics?site=logistics.uyol.app"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-semibold bg-[#1E1E1E] text-[#DDF32C] hover:bg-[#2E2E2E] transition-colors"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Ətraflı Analitika
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="p-3.5 rounded-[10px] bg-[#1E1E1E] text-white">
            <p className="text-[11px] text-[#CCCCCC]">Canlı Müraciətlər</p>
            <p className="text-2xl font-bold text-[#DDF32C] mt-0.5">{liveApps.length}</p>
            <p className="text-[11px] text-[#B5B5B5] mt-0.5">
              {liveApps.filter((x) => x.st === 'new').length} yeni gözləyir
            </p>
          </div>
          <div className="p-3.5 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626]">
            <p className="text-[11px] text-[#666666] dark:text-[#B5B5B5]">Ümumi Baxış</p>
            <p className="text-2xl font-bold text-[#333333] dark:text-[#F2F2F2] mt-0.5">
              {liveStats?.cards.pageviews.value ?? 0}
            </p>
            <p className="text-[11px] text-[#737373] mt-0.5">
              {liveStats?.cards.humanViews.value ?? 0} insan · {liveStats?.cards.botViews.value ?? 0} bot
            </p>
          </div>
          <div className="p-3.5 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626]">
            <p className="text-[11px] text-[#666666] dark:text-[#B5B5B5]">Unikal Ziyarətçi</p>
            <p className="text-2xl font-bold text-[#333333] dark:text-[#F2F2F2] mt-0.5">
              {liveStats?.cards.uniqueVisitors.value ?? 0}
            </p>
            <p className="text-[11px] text-[#737373] mt-0.5">Cookie-siz gündəlik hash</p>
          </div>
          <div className="p-3.5 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626]">
            <p className="text-[11px] text-[#666666] dark:text-[#B5B5B5]">«Daxil olun» Klikləri</p>
            <p className="text-2xl font-bold text-[#333333] dark:text-[#F2F2F2] mt-0.5">
              {liveStats?.cards.storeClicks.loginClicks ?? 0}
            </p>
            <p className="text-[11px] text-[#737373] mt-0.5">Login səhifəsinə keçid</p>
          </div>
          <div className="p-3.5 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626]">
            <p className="text-[11px] text-[#666666] dark:text-[#B5B5B5]">Konversiya</p>
            <p className="text-2xl font-bold text-[#15803D] dark:text-emerald-400 mt-0.5">
              {(liveStats?.conversionRatePct ?? 0).toFixed(1)}%
            </p>
            <p className="text-[11px] text-[#737373] mt-0.5">İnsan baxışı → CTA/Form</p>
          </div>
        </div>
      </Card>

      {/* Live Incoming Applications Table (PostgreSQL: logistics_landing_applications) */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
              <Inbox className="h-4 w-4 text-[#333333] dark:text-[#DDF32C]" />
              Canlı Landing Müraciətləri — logistics.uyol.app ({liveApps.length})
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
              Landing formundan birbaşa bazaya düşən şirkət müraciətləri. Mərhələni buradan dəyişin və ya təklif/müqavilə üçün pipeline-a köçürün.
            </p>
          </div>
          <Badge variant="brand">Canlı DB</Badge>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-xs uppercase text-[#737373]">
                <th className="py-2.5 pr-4">Kod / Şirkət</th>
                <th className="py-2.5 pr-4">Əlaqə</th>
                <th className="py-2.5 pr-4 text-right">Reys/ay</th>
                <th className="py-2.5 pr-4">Mənbə / Ölkə</th>
                <th className="py-2.5 pr-4">Cavab müddəti</th>
                <th className="py-2.5 pr-4">Mərhələ</th>
                <th className="py-2.5 text-right">Əməliyyat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {liveApps.map((a) => {
                const isLate = a.st === 'new' && state.today > a.due;
                return (
                  <tr key={a.id} className="hover:bg-[#F2F2F7]/60 dark:hover:bg-[#1E1E1E]/60">
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-[#333333] dark:text-[#F2F2F2]">{a.company}</p>
                      <p className="text-xs text-[#737373]">
                        <span className="font-mono">{a.appCode}</span> · {a.lang} · {dmy(a.at)}
                      </p>
                    </td>
                    <td className="py-3 pr-4 text-xs">
                      <p className="font-medium text-[#333333] dark:text-[#F2F2F2]">{a.phone}</p>
                      <p className="text-[#737373]">{a.email}</p>
                    </td>
                    <td className="py-3 pr-4 text-right font-semibold">{a.trips}</td>
                    <td className="py-3 pr-4 text-xs text-[#666666] dark:text-[#B5B5B5]">
                      <p>{a.utmSource || a.referrerDomain || 'Birbaşa'}</p>
                      <p className="text-[#737373]">{a.city} ({a.countryCode})</p>
                    </td>
                    <td className="py-3 pr-4 text-xs">
                      <span className={isLate ? 'text-red-600 dark:text-red-400 font-bold' : ''}>
                        {dmy(a.due)}
                        {isLate ? ' — gecikib' : ''}
                      </span>
                    </td>
                    <td className="py-3 pr-4">
                      <select
                        aria-label={`${a.company} mərhələsi`}
                        disabled={updatingLiveId === a.dbId}
                        value={a.st}
                        onChange={(e) => void handleLiveStageChange(a, e.target.value)}
                        className="h-8 px-2 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs font-semibold"
                      >
                        {ROAD_APP_STAGES.map(([k, lbl]) => (
                          <option key={k} value={k}>
                            {lbl}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 text-right">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => handleImportToRoadPipeline(a)}
                      >
                        Təklif / Pipeline
                      </Button>
                    </td>
                  </tr>
                );
              })}
              {liveApps.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-xs text-[#737373]">
                    {liveLoading
                      ? 'Canlı müraciətlər yüklənir...'
                      : 'Hələ logistics.uyol.app landing səhifəsindən canlı müraciət daxil olmayıb.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Stage KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {ROAD_APP_STAGES.slice(0, 6).map(([k, label]) => {
          const count = list.filter((a) => a.st === k).length;
          const isDark = k === 'new';
          return (
            <div
              key={k}
              className={`p-4 rounded-[12px] border ${
                isDark
                  ? 'bg-[#1E1E1E] text-white border-[#333333]'
                  : 'bg-[#FCFCFC] dark:bg-[#262626] border-[#E6E6E6] dark:border-[#333333]'
              }`}
            >
              <p className={`text-xs ${isDark ? 'text-[#CCCCCC]' : 'text-[#666666] dark:text-[#B5B5B5]'}`}>
                {label}
              </p>
              <p className={`text-2xl font-bold mt-1 ${isDark ? 'text-[#DDF32C]' : 'text-[#333333] dark:text-[#F2F2F2]'}`}>
                {count}
              </p>
            </div>
          );
        })}
      </div>

      {late.length > 0 && (
        <div className="p-4 rounded-[12px] bg-red-600 text-white flex items-center gap-3 text-sm">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <div>
            <strong>2 iş günü cavab müddəti keçib:</strong>{' '}
            {late.map((a) => apName(a)).join(', ')}
          </div>
        </div>
      )}

      <Card className="p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2]">
            Landing Müraciətləri ({list.length})
          </h3>
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
            Cavab müddəti: 2 iş günü. Yol: əlaqə → kommersiya təklifi → müqavilə → giriş linki → balans ödənişi → bölmələrin açılması.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-xs uppercase text-[#737373]">
                <th className="py-2.5 pr-4">Müraciət</th>
                <th className="py-2.5 pr-4">Telefon</th>
                <th className="py-2.5 pr-4 text-right">Reys/ay</th>
                <th className="py-2.5 pr-4">Daxil olub</th>
                <th className="py-2.5 pr-4">Cavab müddəti</th>
                <th className="py-2.5">Mərhələ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {list.map((a) => {
                const isLate = a.st === 'new' && state.today > a.due;
                return (
                  <tr
                    key={a.id}
                    onClick={() => setSelectedAppId(a.id)}
                    className="cursor-pointer hover:bg-[#F2F2F7]/70 dark:hover:bg-[#1E1E1E]/60 transition-colors"
                  >
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-[#333333] dark:text-[#F2F2F2]">{apName(a)}</p>
                      <p className="text-xs text-[#737373]">
                        {a.email} · {a.lang}
                      </p>
                    </td>
                    <td className="py-3 pr-4 text-xs">{a.phone}</td>
                    <td className="py-3 pr-4 text-right font-semibold">{a.trips}</td>
                    <td className="py-3 pr-4 text-xs text-[#666666] dark:text-[#B5B5B5]">{dmy(a.at)}</td>
                    <td className="py-3 pr-4 text-xs">
                      {a.st === 'new' ? (
                        <span className={isLate ? 'text-red-600 dark:text-red-400 font-bold' : ''}>
                          {dmy(a.due)}
                          {isLate ? ' — gecikib' : ''}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3">
                      <Badge
                        variant={
                          a.st === 'active'
                            ? 'success'
                            : a.st === 'lost'
                              ? 'slate'
                              : a.st === 'new'
                                ? 'brand'
                                : 'info'
                        }
                      >
                        {apStageLabel(a.st)}
                      </Badge>
                    </td>
                  </tr>
                );
              })}
              {list.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-[#737373]">
                    Müraciət yoxdur.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};

interface RequestDetailProps {
  state: RoadState;
  app: RoadApplication;
  mutate: (fn: (draft: RoadState) => void, toastMsg?: string) => void;
  onBack: () => void;
  onOpenDoc: (doc: RoadDocSpec, lang?: RoadDocLang) => void;
  onOpenCompany: (companyId: string) => void;
  toast: (type: 'success' | 'error' | 'info', msg: string) => void;
}

const RequestDetailView: React.FC<RequestDetailProps> = ({
  state,
  app,
  mutate,
  onBack,
  onOpenDoc,
  onOpenCompany,
  toast,
}) => {
  const defaultCur: RoadCurrency = LCUR[app.lang] || 'USD';
  const initOffer = app.offer || { cur: defaultCur, ...state.std[defaultCur] };
  const initLegal = app.legal || {
    name: app.company || '',
    voen: '',
    addr: '',
    dir: '',
    country: app.lang === 'AZ' ? 'Azərbaycan' : '',
  };

  const [oCur, setOCur] = useState<RoadCurrency>(initOffer.cur);
  const [oAct, setOAct] = useState(String(initOffer.act));
  const [oTrip, setOTrip] = useState(String(initOffer.trip));
  const [oMin, setOMin] = useState(String(initOffer.min));
  const [oDue, setODue] = useState(String(initOffer.due));

  const [lName, setLName] = useState(initLegal.name);
  const [lVoen, setLVoen] = useState(initLegal.voen);
  const [lAddr, setLAddr] = useState(initLegal.addr);
  const [lDir, setLDir] = useState(initLegal.dir);
  const [lCountry, setLCountry] = useState(initLegal.country);

  const [selMods, setSelMods] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(Object.keys(ROAD_MODULES).map((k) => [k, true])),
  );

  const co = app.coId ? state.cos.find((c) => c.id === app.coId) : undefined;
  const akt = actAktOf(state, co);
  const [eqInput, setEqInput] = useState(akt?.eq || app.eq || '');

  const isResident = isRes(app.legal?.country);
  const docLang = lgOf(app.lang, app.legal?.country);

  const stepCard = (num: number, title: string, done: boolean, children: React.ReactNode) => (
    <Card className={`p-5 space-y-4 ${done ? '' : 'border-2 border-[#1E1E1E] dark:border-[#DDF32C]'}`}>
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2]">
          {num}. {title}
        </h4>
        {done && (
          <Badge variant="success">
            <CheckCircle2 className="h-3 w-3 mr-1 inline" />
            Tamamlanıb
          </Badge>
        )}
      </div>
      {children}
    </Card>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#666666] hover:text-[#1E1E1E] dark:text-[#B5B5B5] dark:hover:text-[#DDF32C] mb-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Müraciətlərə qayıt
          </button>
          <h3 className="text-xl font-bold text-[#333333] dark:text-[#F2F2F2]">{apName(app)}</h3>
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
            {app.email} · {app.phone} · ayda {app.trips} reys · {dmy(app.at)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={app.st === 'active' ? 'success' : app.st === 'lost' ? 'slate' : 'brand'}>
            {apStageLabel(app.st)}
          </Badge>
          {app.st !== 'active' && app.st !== 'lost' ? (
            <Button
              size="sm"
              variant="danger"
              onClick={() =>
                mutate((S) => {
                  const target = S.apps.find((x) => x.id === app.id);
                  if (target) {
                    target.st = 'lost';
                    addRoadAudit(S, `Müraciət imtina ilə bağlandı: ${target.email}`);
                  }
                }, 'Müraciət imtina kimi qeyd olundu')
              }
            >
              İmtina
            </Button>
          ) : app.st === 'lost' ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                mutate((S) => {
                  const target = S.apps.find((x) => x.id === app.id);
                  if (target) {
                    target.st = target.coId
                      ? 'inv'
                      : target.contract
                        ? 'sign'
                        : target.offer
                          ? 'offer'
                          : 'call';
                    addRoadAudit(S, `Müraciət yenidən açıldı: ${apName(target)}`);
                  }
                }, 'Müraciət yenidən açıldı')
              }
            >
              Yenidən aç
            </Button>
          ) : null}
        </div>
      </div>

      {/* Step 1: Contact */}
      {stepCard(
        1,
        'Əlaqə',
        app.st !== 'new',
        app.st === 'new' ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
              Cavab müddəti: <strong>{dmy(app.due)}</strong>{' '}
              {state.today > app.due && <Badge variant="danger">gecikib</Badge>}
            </p>
            <Button
              size="sm"
              variant="primary"
              onClick={() =>
                mutate((S) => {
                  const target = S.apps.find((x) => x.id === app.id);
                  if (target) {
                    target.st = 'call';
                    target.callDate = S.today;
                    addRoadAudit(S, `Müraciətlə əlaqə saxlanıldı: ${target.email}`);
                  }
                }, 'Əlaqə qeyd olundu')
              }
            >
              Əlaqə saxlanıldı
            </Button>
          </div>
        ) : (
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
            Əlaqə saxlanılıb{app.callDate ? `: ${dmy(app.callDate)}` : ''}.
          </p>
        ),
      )}

      {/* Step 2: Commercial Offer */}
      {stepCard(
        2,
        'Kommersiya təklifi',
        Boolean(app.offer),
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5">Valyuta</label>
              <select
                value={oCur}
                disabled={Boolean(app.contract)}
                onChange={(e) => {
                  const nc = e.target.value as RoadCurrency;
                  setOCur(nc);
                  const std = state.std[nc];
                  setOAct(String(std.act));
                  setOTrip(String(std.trip));
                  setOMin(String(std.min));
                  setODue(String(std.due));
                }}
                className="w-full h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
              >
                {ROAD_CURRENCIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <Input label="Aktivləşdirmə haqqı" type="number" value={oAct} onChange={(e) => setOAct(e.target.value)} disabled={Boolean(app.contract)} />
            <Input label="Reys haqqı" type="number" step="0.01" value={oTrip} onChange={(e) => setOTrip(e.target.value)} disabled={Boolean(app.contract)} />
            <Input label="Aylıq minimum" type="number" value={oMin} onChange={(e) => setOMin(e.target.value)} disabled={Boolean(app.contract)} />
            <Input label="Ödəmə müddəti (gün)" type="number" value={oDue} onChange={(e) => setODue(e.target.value)} disabled={Boolean(app.contract)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="primary"
              disabled={Boolean(app.contract)}
              onClick={() =>
                mutate((S) => {
                  const target = S.apps.find((x) => x.id === app.id);
                  if (!target) return;
                  target.offer = {
                    cur: oCur,
                    act: Number(oAct) || 0,
                    trip: Number(oTrip) || 0,
                    min: Number(oMin) || 0,
                    due: Math.min(60, Math.max(1, Number(oDue) || 5)),
                  };
                  target.offerDate = S.today;
                  if (target.st === 'new' || target.st === 'call') target.st = 'offer';
                  addRoadAudit(S, `Təklif hazırlandı: ${target.email} — ${oCur}, reys ${oTrip}, min ${oMin}`);
                }, 'Kommersiya təklifi saxlanıldı')
              }
            >
              Təklifi yadda saxla
            </Button>
            {app.offer && (
              <Button size="sm" variant="secondary" onClick={() => onOpenDoc({ kind: 'offer', app }, docLang)}>
                <FileText className="h-3.5 w-3.5 mr-1" />
                Təklifə bax (AZ / EN / RU)
              </Button>
            )}
          </div>
        </>,
      )}

      {/* Step 3: Contract */}
      {app.offer &&
        stepCard(
          3,
          'Müqavilə və Rekvizitlər',
          Boolean(app.contract),
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <Input label="Hüquqi ad *" value={lName} onChange={(e) => setLName(e.target.value)} disabled={Boolean(app.contract)} />
              <Input label="VÖEN / qeydiyyat kodu" value={lVoen} onChange={(e) => setLVoen(e.target.value)} disabled={Boolean(app.contract)} />
              <Input label="Hüquqi ünvan" value={lAddr} onChange={(e) => setLAddr(e.target.value)} disabled={Boolean(app.contract)} />
              <Input label="Direktor" value={lDir} onChange={(e) => setLDir(e.target.value)} disabled={Boolean(app.contract)} />
              <Input label="Ölkə" value={lCountry} onChange={(e) => setLCountry(e.target.value)} disabled={Boolean(app.contract)} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={Boolean(app.contract)}
                onClick={() => {
                  if (!lName.trim()) {
                    toast('error', 'Hüquqi adı daxil edin');
                    return;
                  }
                  mutate((S) => {
                    const target = S.apps.find((x) => x.id === app.id);
                    if (target) {
                      target.legal = {
                        name: lName.trim(),
                        voen: lVoen.trim(),
                        addr: lAddr.trim(),
                        dir: lDir.trim(),
                        country: lCountry.trim(),
                      };
                    }
                  }, 'Rekvizitlər saxlanıldı');
                }}
              >
                Rekvizitləri saxla
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={!app.legal}
                onClick={() => onOpenDoc({ kind: 'contract', app }, docLang)}
              >
                <FileText className="h-3.5 w-3.5 mr-1" />
                Müqaviləyə bax (AZ / EN / RU)
              </Button>
              {app.contract ? (
                <span className="text-xs text-[#666666] dark:text-[#B5B5B5]">
                  İmzalanıb: <strong>{app.contract.no}</strong>, {dmy(app.contract.date)}
                </span>
              ) : (
                <Button
                  size="sm"
                  variant="primary"
                  disabled={!app.legal}
                  onClick={() =>
                    mutate((S) => {
                      const target = S.apps.find((x) => x.id === app.id);
                      if (!target || !target.legal) return;
                      S.seq.ctr = (S.seq.ctr || 4) + 1;
                      target.contract = {
                        no: `UL-M-${S.today.slice(0, 4)}-${String(S.seq.ctr).padStart(3, '0')}`,
                        date: S.today,
                      };
                      target.st = 'sign';
                      addRoadAudit(S, `Müqavilə imzalandı: ${target.legal.name} — ${target.contract.no}`);
                    }, 'Müqavilə imzalandı kimi qeyd olundu')
                  }
                >
                  İmzalandı
                </Button>
              )}
            </div>
          </>,
        )}

      {/* Step 4: Company Account & Sign-in Link */}
      {app.contract &&
        stepCard(
          4,
          'Şirkət hesabı və giriş linki',
          Boolean(co?.invite),
          co ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span>
                  Şirkət:{' '}
                  <button
                    type="button"
                    onClick={() => onOpenCompany(co.id)}
                    className="font-bold underline hover:text-[#1E1E1E] dark:hover:text-[#DDF32C]"
                  >
                    {co.name}
                  </button>
                </span>
                <Badge variant={co.activated ? 'success' : 'warning'}>
                  {co.activated ? 'Aktiv' : 'Ödəniş gözləyir'}
                </Badge>
              </div>
              <div className="p-3 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E] text-xs leading-relaxed">
                {INVITE_TEXTS[inviteLangForCompany(state, co)](co)}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant={co.invite ? 'secondary' : 'primary'}
                  onClick={() =>
                    mutate((S) => {
                      const target = S.cos.find((c) => c.id === co.id);
                      if (!target) return;
                      target.invite = { date: S.today, to: target.email, n: (target.invite?.n || 0) + 1 };
                      addRoadAudit(S, `Giriş linki göndərildi: ${target.name} — ${target.email}`);
                    }, 'Giriş linki göndərildi kimi qeyd olundu')
                  }
                >
                  <Send className="h-3.5 w-3.5 mr-1" />
                  {co.invite ? `Yenidən göndər (${co.invite.n} dəfə)` : 'Giriş linki göndər'}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    await navigator.clipboard.writeText(INVITE_TEXTS[inviteLangForCompany(state, co)](co));
                    toast('success', 'Dəvət mətni kopyalandı');
                  }}
                >
                  <Copy className="h-3.5 w-3.5 mr-1" />
                  Mətni kopyala
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
                Hesab kilidli yaranır: müştəri daxil ola bilir, amma ödənişə qədər yalnız «Balans» açıqdır. Razılaşdırılan modulları seçin:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {Object.entries(ROAD_MODULES).map(([k, label]) => (
                  <label
                    key={k}
                    className="flex items-center gap-2 p-2.5 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(selMods[k])}
                      onChange={(e) => setSelMods((prev) => ({ ...prev, [k]: e.target.checked }))}
                    />
                    {label}
                  </label>
                ))}
              </div>
              <Button
                size="sm"
                variant="primary"
                onClick={() =>
                  mutate((S) => {
                    const target = S.apps.find((x) => x.id === app.id);
                    if (!target || !target.offer || !target.legal || target.coId) return;
                    const o = target.offer;
                    const newCo = {
                      id: `co${++S.seq.co}`,
                      name: target.legal.name,
                      voen: target.legal.voen,
                      country: target.legal.country,
                      contact: target.legal.dir,
                      email: target.email,
                      phone: target.phone,
                      cur: o.cur,
                      created: S.today,
                      activated: null,
                      stop: false,
                      stops: [],
                      limit: 0,
                      ledger: [],
                      closed: [],
                      mods: { ...selMods },
                      tariffs: [{ from: S.today, cur: o.cur, act: o.act, trip: o.trip, min: o.min, due: o.due }],
                      trips: [],
                      app: target.id,
                    };
                    S.cos.push(newCo);
                    target.coId = newCo.id;
                    target.st = 'inv';
                    addRoadAudit(S, `Müraciətdən şirkət hesabı yaradıldı: ${newCo.name}`);
                  }, 'Şirkət hesabı yaradıldı — indi giriş linkini göndərin')
                }
              >
                Şirkət hesabını yarat
              </Button>
            </div>
          ),
        )}

      {/* Step 5: Payment & Activation */}
      {co &&
        stepCard(
          5,
          'Ödəniş və bölmələrin açılması',
          Boolean(co.activated),
          co.activated ? (
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
              Balans: <strong>{money(bal(co), co.cur)}</strong>. Aktivləşdirmə haqqı çıxılıb, bölmələr{' '}
              <strong>{dmy(co.activated)}</strong> tarixində açılıb.
            </p>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
                Aktivləşdirmə üçün{' '}
                <strong>{money(Math.max(0, r2(tAt(co, state.today).act - bal(co))), co.cur)}</strong> lazımdır
                {vatFor(state, co) ? ' (ƏDV-siz)' : ''}.{' '}
                {cardOk(state, co)
                  ? 'Kartla (CIBPAY) ödəsə avtomatik açılır; bank köçürməsini siz təsdiqləyirsiniz.'
                  : 'Bank köçürməsini siz təsdiqləyirsiniz.'}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() =>
                    mutate((S) => {
                      const target = S.cos.find((c) => c.id === co.id);
                      if (!target) return;
                      const t = tAt(target, S.today);
                      const inv = mkAvans(S, target, t.act + t.min, S.today);
                      addRoadAudit(S, `Avans hesab-fakturası çıxarıldı: ${target.name}, ${inv.no}`);
                    }, 'Avans hesab-fakturası yaradıldı')
                  }
                >
                  <Mail className="h-3.5 w-3.5 mr-1" />
                  Müştəri üçün avans hesab-fakturası çıxar
                </Button>
                <Button size="sm" variant="secondary" onClick={() => onOpenCompany(co.id)}>
                  Şirkət kartında ödənişi qeyd et
                </Button>
              </div>
              {state.invs.filter((i) => i.co === co.id).length > 0 && (
                <div className="space-y-1.5 pt-2">
                  {state.invs
                    .filter((i) => i.co === co.id)
                    .map((inv) => (
                      <div
                        key={inv.id}
                        className="p-2.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] flex items-center justify-between text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenDoc({ kind: 'inv', inv }, docLang)}
                          className="font-mono font-semibold underline"
                        >
                          {inv.no}
                        </button>
                        <span>
                          {money(inv.total, inv.cur)} (qalıq: {money(restOf(state, inv), inv.cur)})
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          ),
        )}

      {/* Step 6: Activation Act & e-qaimə */}
      {co &&
        co.activated &&
        stepCard(
          6,
          'Aktivləşdirmə aktı və e-qaimə',
          Boolean(akt?.eq) || !isResident,
          <div className="space-y-3">
            {isResident ? (
              <div className="flex flex-col sm:flex-row gap-2 items-end">
                <div className="flex-1">
                  <Input
                    label="e-qaimə-faktura nömrəsi (e-taxes.gov.az)"
                    value={eqInput}
                    onChange={(e) => setEqInput(e.target.value)}
                    placeholder="EQF-2026-..."
                  />
                </div>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() =>
                    mutate((S) => {
                      const targetApp = S.apps.find((x) => x.id === app.id);
                      const targetCo = S.cos.find((c) => c.id === co.id);
                      const targetAkt = actAktOf(S, targetCo);
                      if (targetApp) targetApp.eq = eqInput.trim();
                      if (targetAkt) targetAkt.eq = eqInput.trim();
                      addRoadAudit(S, `e-qaimə qeyd olundu: ${co.name} — ${eqInput.trim()}`);
                    }, 'e-qaimə nömrəsi saxlanıldı')
                  }
                >
                  Saxla
                </Button>
              </div>
            ) : (
              <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
                Qeyri-rezident: hesab-faktura və akt kifayətdir (mühasiblə dəqiqləşdirin).
              </p>
            )}
            <Button size="sm" variant="secondary" onClick={() => onOpenDoc({ kind: 'appAkt', app }, docLang)}>
              <FileText className="h-3.5 w-3.5 mr-1" />
              Təhvil-təslim aktına bax (AZ / EN / RU)
            </Button>
          </div>,
        )}
    </div>
  );
};

export default RoadRequestsTab;
