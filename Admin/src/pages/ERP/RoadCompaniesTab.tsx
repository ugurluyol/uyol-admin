import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Copy,
  FileText,
  PauseCircle,
  PlayCircle,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import {
  INVITE_TEXTS,
  ROAD_CURRENCIES,
  ROAD_DRIVER_STATUSES,
  ROAD_LEDGER_TYPES,
  ROAD_MODULES,
  addD,
  addL,
  addRoadAudit,
  avail,
  bal,
  billable,
  calcMonth,
  canTrip,
  companyStatus,
  dmy,
  driverExpiringDocs,
  driverPendingChecks,
  driverTypeLabel,
  fixClosed,
  freeOf,
  holdOf,
  inviteLangForCompany,
  isRes,
  lgOf,
  mAdd,
  mName,
  mkAvans,
  money,
  outVat,
  payOut,
  r2,
  restOf,
  tAt,
  usedInMonth,
  vatFor,
  type RoadCompany,
  type RoadCurrency,
  type RoadDocLang,
  type RoadState,
} from '../../utils/roadBillingStore';
import type { RoadDocSpec } from './RoadDocumentModal';

interface RoadCompaniesTabProps {
  state: RoadState;
  mutate: (fn: (draft: RoadState) => void, toastMsg?: string) => void;
  selectedCompanyId: string | null;
  onSelectCompany: (id: string | null) => void;
  onOpenDoc: (doc: RoadDocSpec, lang?: RoadDocLang) => void;
}

type CompanySubTab = 'bal' | 'prof' | 'tarif' | 'reys' | 'drv' | 'fak' | 'mod' | 'aud';

export const RoadCompaniesTab: React.FC<RoadCompaniesTabProps> = ({
  state,
  mutate,
  selectedCompanyId,
  onSelectCompany,
  onOpenDoc,
}) => {
  const { toast } = useToast();
  const [showNew, setShowNew] = useState(false);

  // New company form
  const [nName, setNName] = useState('');
  const [nVoen, setNVoen] = useState('');
  const [nCountry, setNCountry] = useState('Azərbaycan');
  const [nContact, setNContact] = useState('');
  const [nEmail, setNEmail] = useState('');
  const [nPhone, setNPhone] = useState('');
  const [nCur, setNCur] = useState<RoadCurrency>('AZN');
  const [nAct, setNAct] = useState(String(state.std.AZN.act));
  const [nTrip, setNTrip] = useState(String(state.std.AZN.trip));
  const [nMin, setNMin] = useState(String(state.std.AZN.min));
  const [nDue, setNDue] = useState(String(state.std.AZN.due));
  const [nLim, setNLim] = useState('0');

  const selectedCo = selectedCompanyId
    ? state.cos.find((c) => c.id === selectedCompanyId) || null
    : null;

  if (selectedCo) {
    return (
      <CompanyDetailCard
        state={state}
        co={selectedCo}
        mutate={mutate}
        onBack={() => onSelectCompany(null)}
        onOpenDoc={onOpenDoc}
        toast={toast}
      />
    );
  }

  const curM = state.today.slice(0, 7);

  const handleCreateCompany = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nName.trim()) {
      toast('error', 'Şirkətin adını daxil edin');
      return;
    }
    let createdId = '';
    mutate((S) => {
      const t = {
        act: Number(nAct) || 0,
        trip: Number(nTrip) || 0,
        min: Number(nMin) || 0,
        due: Math.min(60, Math.max(1, Number(nDue) || 5)),
      };
      const c: RoadCompany = {
        id: `co${++S.seq.co}`,
        name: nName.trim(),
        voen: nVoen.trim(),
        country: nCountry.trim() || 'Azərbaycan',
        contact: nContact.trim(),
        email: nEmail.trim(),
        phone: nPhone.trim(),
        cur: nCur,
        created: S.today,
        activated: null,
        stop: false,
        stops: [],
        limit: Math.max(0, Number(nLim) || 0),
        ledger: [],
        closed: [],
        mods: Object.fromEntries(Object.keys(ROAD_MODULES).map((k) => [k, true])),
        tariffs: [{ from: S.today, cur: nCur, ...t }],
        trips: [],
      };
      S.cos.push(c);
      createdId = c.id;
      const inv = mkAvans(S, c, t.act + t.min, S.today);
      addRoadAudit(
        S,
        `Yeni SaaS şirkət: ${c.name} (${c.cur}); avans fakturası ${inv.no} — ${money(inv.total, c.cur)}`,
      );
    }, 'Şirkət yaradıldı və ilkin avans hesab-fakturası çıxarıldı');
    setShowNew(false);
    setNName('');
    setNVoen('');
    setNContact('');
    setNEmail('');
    setNPhone('');
    if (createdId) onSelectCompany(createdId);
  };

  return (
    <div className="space-y-6">
      <Card className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2]">
              SaaS Şirkətlər, Avans Balansı & Tariflər ({state.cos.length})
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
              Hər şirkətin avans balansı, kredit limiti, reys qiyməti, aylıq minimumu, modulları və sənədləri
            </p>
          </div>
          <Button size="sm" variant="primary" onClick={() => setShowNew((v) => !v)}>
            <Plus className="h-4 w-4 mr-1" />
            {showNew ? 'Formu Bağla' : 'Yeni SaaS Şirkət'}
          </Button>
        </div>

        {showNew && (
          <form
            onSubmit={handleCreateCompany}
            className="pt-4 border-t border-[#E6E6E6] dark:border-[#333333] grid grid-cols-1 md:grid-cols-3 gap-3"
          >
            <Input label="Şirkətin adı *" value={nName} onChange={(e) => setNName(e.target.value)} required />
            <Input label="VÖEN / qeydiyyat kodu" value={nVoen} onChange={(e) => setNVoen(e.target.value)} />
            <Input label="Ölkə" value={nCountry} onChange={(e) => setNCountry(e.target.value)} />
            <Input label="Əlaqə şəxsi" value={nContact} onChange={(e) => setNContact(e.target.value)} />
            <Input label="E-poçt" type="email" value={nEmail} onChange={(e) => setNEmail(e.target.value)} />
            <Input label="Telefon" value={nPhone} onChange={(e) => setNPhone(e.target.value)} />
            <div>
              <label className="block text-xs font-medium mb-1.5">Valyuta</label>
              <select
                value={nCur}
                onChange={(e) => {
                  const nc = e.target.value as RoadCurrency;
                  setNCur(nc);
                  const std = state.std[nc];
                  setNAct(String(std.act));
                  setNTrip(String(std.trip));
                  setNMin(String(std.min));
                  setNDue(String(std.due));
                }}
                className="w-full h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
              >
                {ROAD_CURRENCIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <Input label="Aktivləşdirmə haqqı" type="number" step="0.01" value={nAct} onChange={(e) => setNAct(e.target.value)} />
            <Input label="Reys haqqı" type="number" step="0.01" value={nTrip} onChange={(e) => setNTrip(e.target.value)} />
            <Input label="Aylıq minimum" type="number" step="0.01" value={nMin} onChange={(e) => setNMin(e.target.value)} />
            <Input label="Ödəmə müddəti (gün)" type="number" value={nDue} onChange={(e) => setNDue(e.target.value)} />
            <Input label="Kredit limiti (0 = saf avans)" type="number" value={nLim} onChange={(e) => setNLim(e.target.value)} />
            <div className="md:col-span-3 flex justify-end gap-2 pt-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => setShowNew(false)}>
                Ləğv et
              </Button>
              <Button type="submit" size="sm" variant="primary">
                Yarat və Avans Fakturası Çıxar
              </Button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-xs uppercase text-[#737373]">
                <th className="py-2.5 pr-4">Şirkət</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 pr-4 text-right">Balans</th>
                <th className="py-2.5 pr-4 text-right">Kredit limiti</th>
                <th className="py-2.5 pr-4 text-right">Bu ay reys</th>
                <th className="py-2.5 text-right">Bu ay tutulub</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {state.cos.map((c) => {
                const [stLabel, stKey] = companyStatus(state, c);
                const C = calcMonth(c, curM);
                const u = usedInMonth(c, curM);
                const b = bal(c);
                return (
                  <tr
                    key={c.id}
                    onClick={() => onSelectCompany(c.id)}
                    className="cursor-pointer hover:bg-[#F2F2F7]/70 dark:hover:bg-[#1E1E1E]/60"
                  >
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-[#333333] dark:text-[#F2F2F2]">{c.name}</p>
                      <p className="text-xs text-[#737373]">
                        {c.country} · {c.cur}
                      </p>
                    </td>
                    <td className="py-3 pr-4">
                      <Badge
                        variant={
                          stKey === 'ok'
                            ? 'success'
                            : stKey === 'bad'
                              ? 'danger'
                              : stKey === 'low'
                                ? 'brand'
                                : stKey === 'wait'
                                  ? 'warning'
                                  : 'slate'
                        }
                      >
                        {stLabel}
                      </Badge>
                    </td>
                    <td className={`py-3 pr-4 text-right font-mono text-xs font-semibold ${b < 0 ? 'text-red-600' : ''}`}>
                      {money(b, c.cur)}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono text-xs">
                      {c.limit ? money(c.limit, c.cur) : '—'}
                    </td>
                    <td className="py-3 pr-4 text-right text-xs font-semibold">{C ? C.n : '—'}</td>
                    <td className="py-3 text-right font-mono text-xs">
                      {money(u.trip + u.act + u.min, u.cur)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};

interface CompanyDetailProps {
  state: RoadState;
  co: RoadCompany;
  mutate: (fn: (draft: RoadState) => void, toastMsg?: string) => void;
  onBack: () => void;
  onOpenDoc: (doc: RoadDocSpec, lang?: RoadDocLang) => void;
  toast: (type: 'success' | 'error' | 'info', msg: string) => void;
}

const CompanyDetailCard: React.FC<CompanyDetailProps> = ({
  state,
  co,
  mutate,
  onBack,
  onOpenDoc,
  toast,
}) => {
  const [subTab, setSubTab] = useState<CompanySubTab>('bal');
  const [limInput, setLimInput] = useState(String(co.limit || 0));

  // Topup / Payout / Change Tariff panels
  const [showTopup, setShowTopup] = useState(false);
  const [topupAmt, setTopupAmt] = useState('');
  const [showPayout, setShowPayout] = useState(false);
  const [payoutAmt, setPayoutAmt] = useState('');
  const [payoutWhy, setPayoutWhy] = useState('');
  const [showTarifForm, setShowTarifForm] = useState(false);

  const curT = tAt(co, state.today);
  const nextMonthStart = `${mAdd(state.today.slice(0, 7), 1)}-01`;
  const [tfFrom, setTfFrom] = useState(nextMonthStart);
  const [tfCur, setTfCur] = useState<RoadCurrency>(curT.cur);
  const [tfAct, setTfAct] = useState(String(curT.act));
  const [tfTrip, setTfTrip] = useState(String(curT.trip));
  const [tfMin, setTfMin] = useState(String(curT.min));
  const [tfDue, setTfDue] = useState(String(curT.due));

  // Profile fields
  const [pName, setPName] = useState(co.name);
  const [pVoen, setPVoen] = useState(co.voen);
  const [pCountry, setPCountry] = useState(co.country);
  const [pContact, setPContact] = useState(co.contact);
  const [pEmail, setPEmail] = useState(co.email);
  const [pPhone, setPPhone] = useState(co.phone);

  // Driver invite
  const [invPhone, setInvPhone] = useState('');

  const [stLabel, stKey] = companyStatus(state, co);
  const curM = state.today.slice(0, 7);
  const C = calcMonth(co, curM);
  const b = bal(co);
  const av = avail(co);
  const free = freeOf(state, co);
  const hold = holdOf(state, co);
  const ap = state.apps.find((a) => a.coId === co.id);
  const docLang = lgOf(ap?.lang, co.country);

  const tabs: [CompanySubTab, string][] = [
    ['bal', 'Balans'],
    ['prof', 'Profil'],
    ['tarif', 'Tarif'],
    ['reys', 'Reyslər'],
    ['drv', 'Sürücülər'],
    ['fak', 'Sənədlər'],
    ['mod', 'Modullar'],
    ['aud', 'Audit'],
  ];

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
            SaaS Şirkətlər siyahısına qayıt
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xl font-bold text-[#333333] dark:text-[#F2F2F2]">{co.name}</h3>
            <Badge
              variant={
                stKey === 'ok' ? 'success' : stKey === 'bad' ? 'danger' : stKey === 'low' ? 'brand' : 'warning'
              }
            >
              {stLabel}
            </Badge>
          </div>
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
            {co.country} · {co.cur} · VÖEN: {co.voen || '—'}
          </p>
        </div>

        <Button
          size="sm"
          variant={co.stop ? 'primary' : 'danger'}
          onClick={() =>
            mutate((S) => {
              const target = S.cos.find((x) => x.id === co.id);
              if (!target) return;
              target.stop = !target.stop;
              target.stops = target.stops || [];
              if (target.stop) target.stops.push({ from: S.today });
              else {
                const last = target.stops[target.stops.length - 1];
                if (last && !last.to) last.to = S.today;
              }
              addRoadAudit(S, `${target.stop ? 'Dayandırıldı' : 'Bərpa edildi'}: ${target.name}`);
            }, co.stop ? 'Şirkət bərpa edildi' : 'Şirkət dayandırıldı')
          }
        >
          {co.stop ? (
            <>
              <PlayCircle className="h-3.5 w-3.5 mr-1" />
              Bərpa et
            </>
          ) : (
            <>
              <PauseCircle className="h-3.5 w-3.5 mr-1" />
              Dayandır
            </>
          )}
        </Button>
      </div>

      {/* Status alert banner */}
      {stKey !== 'ok' && (
        <div
          className={`p-3.5 rounded-[10px] text-xs flex items-start gap-2.5 ${
            stKey === 'bad'
              ? 'bg-red-600 text-white'
              : 'bg-[#F2F2F7] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333]'
          }`}
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            {stKey === 'bad' && (
              <>
                <strong>Balans bitib — yeni reys açmaq bağlıdır.</strong> Balans {money(b, co.cur)}; bir reys {money(curT.trip, co.cur)}.
              </>
            )}
            {stKey === 'low' && (
              <>
                <strong>Balans azdır:</strong> təxminən {Math.floor(av / Math.max(1, curT.trip))} reysə çatır.
              </>
            )}
            {stKey === 'wait' && (
              <>
                <strong>Ödəniş gözlənilir:</strong> ilk ödəniş balansa düşəndə {money(curT.act, co.cur)} aktivləşdirmə haqqı çıxılır və hesab açılır.
              </>
            )}
            {stKey === 'off' && <>Şirkət dayandırılıb: dayandırılan günlərə aylıq minimum hesablanmır.</>}
          </div>
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#E6E6E6] dark:border-[#333333] pb-2">
        {tabs.map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setSubTab(k)}
            className={`px-3 py-1.5 rounded-[8px] text-xs font-semibold transition-colors ${
              subTab === k
                ? 'bg-[#DDF32C] text-[#1E1E1E]'
                : 'text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#F2F2F7] dark:hover:bg-[#333333]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB: BALANS */}
      {subTab === 'bal' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card className="p-5 space-y-4">
              <div>
                <p className="text-xs text-[#737373]">Cari Balans</p>
                <p className={`text-3xl font-bold mt-1 font-mono ${b < 0 ? 'text-red-600' : ''}`}>
                  {money(b, co.cur)}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-y-1.5 text-xs">
                <span className="text-[#737373]">Kredit limiti</span>
                <strong className="text-right font-mono">{money(co.limit || 0, co.cur)}</strong>
                <span className="text-[#737373]">İstifadəyə yararlı</span>
                <strong className="text-right font-mono">{money(av, co.cur)}</strong>
                <span className="text-[#737373]">Təxminən çatır</span>
                <strong className="text-right">
                  {Math.max(0, Math.floor(av / Math.max(1, curT.trip)))} reys
                </strong>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    const sug = co.activated ? Math.max(curT.min, curT.trip * 20) : curT.act + curT.min;
                    setTopupAmt(String(sug));
                    setShowTopup((v) => !v);
                    setShowPayout(false);
                  }}
                >
                  Balansı artır (Avans fakturası)
                </Button>
                {free > 0 && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setPayoutAmt(String(free));
                      setPayoutWhy('');
                      setShowPayout((v) => !v);
                      setShowTopup(false);
                    }}
                  >
                    Balansı qaytar
                  </Button>
                )}
              </div>
            </Card>

            <Card className="p-5 space-y-4">
              <h4 className="text-sm font-semibold">Ödəniş Modeli və Kredit Limiti</h4>
              <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
                Limit 0 — saf avans: balans bitəndə yeni reys bağlanır. Limit &gt; 0 — balans bu məbləğə qədər mənfiyə düşə bilər.
              </p>
              <div className="flex gap-2 items-end">
                <div className="flex-1">
                  <Input
                    label={`Kredit limiti (${co.cur})`}
                    type="number"
                    min={0}
                    value={limInput}
                    onChange={(e) => setLimInput(e.target.value)}
                  />
                </div>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() =>
                    mutate((S) => {
                      const target = S.cos.find((x) => x.id === co.id);
                      if (!target) return;
                      target.limit = Math.max(0, Number(limInput) || 0);
                      addRoadAudit(S, `Kredit limiti: ${target.name} — ${money(target.limit, target.cur)}`);
                    }, 'Kredit limiti saxlanıldı')
                  }
                >
                  Saxla
                </Button>
              </div>
              {C && (
                <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
                  {mName(curM)}: <strong>{C.n} reys</strong> ({money(C.tripAmt, C.cur)}).{' '}
                  {C.top > 0
                    ? `Ay bağlananda minimuma ${money(C.top, C.cur)} tutulacaq.`
                    : 'Aylıq minimum keçilib.'}
                </p>
              )}
            </Card>
          </div>

          {/* Topup Inline Card */}
          {showTopup && (
            <Card className="p-5 border-2 border-[#DDF32C] space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold">Avans Hesab-Fakturası Çıxar — {co.name}</h4>
                <button type="button" onClick={() => setShowTopup(false)}><X className="h-4 w-4" /></button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[curT.min, curT.trip * 50, curT.trip * 100].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setTopupAmt(String(v))}
                    className="px-2.5 py-1 rounded-[8px] text-xs bg-[#F2F2F7] dark:bg-[#1E1E1E] font-mono"
                  >
                    {money(v, co.cur)}
                  </button>
                ))}
              </div>
              <div className="flex flex-col sm:flex-row gap-2 items-end">
                <div className="flex-1">
                  <Input
                    label={`Məbləğ (${co.cur}${vatFor(state, co) ? ' — ƏDV-siz, balansa düşən' : ''})`}
                    type="number"
                    step="0.01"
                    value={topupAmt}
                    onChange={(e) => setTopupAmt(e.target.value)}
                  />
                </div>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    const v = Number(topupAmt) || 0;
                    if (v <= 0) {
                      toast('error', 'Məbləği daxil edin');
                      return;
                    }
                    mutate((S) => {
                      const target = S.cos.find((x) => x.id === co.id);
                      if (!target) return;
                      const inv = mkAvans(S, target, v, S.today);
                      addRoadAudit(S, `Avans hesab-fakturası: ${target.name}, ${inv.no} — ${money(v, target.cur)}`);
                    }, 'Avans hesab-fakturası çıxarıldı');
                    setShowTopup(false);
                  }}
                >
                  Hesab-faktura çıxar
                </Button>
              </div>
            </Card>
          )}

          {/* Payout Inline Card */}
          {showPayout && (
            <Card className="p-5 border-2 border-[#DDF32C] space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold">Balansı Qaytar — {co.name}</h4>
                <button type="button" onClick={() => setShowPayout(false)}><X className="h-4 w-4" /></button>
              </div>
              <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
                Qaytarıla bilən: <strong>{money(free, co.cur)}</strong>
                {hold > 0 ? ` (bağlanmamış ayların minimumu üçün ${money(hold, co.cur)} saxlanır)` : ''}
                {outVat(state, co) > 0 ? ` · ${outVat(state, co)} % ƏDV ilə birlikdə köçürülür` : ''}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                <Input label={`Məbləğ (${co.cur})`} type="number" step="0.01" value={payoutAmt} onChange={(e) => setPayoutAmt(e.target.value)} />
                <Input label="Səbəb *" value={payoutWhy} onChange={(e) => setPayoutWhy(e.target.value)} />
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    const n = r2(Number(payoutAmt) || 0);
                    if (n <= 0 || n > free || !payoutWhy.trim()) {
                      toast('error', `0–${free} arası məbləğ və səbəb daxil edin`);
                      return;
                    }
                    mutate((S) => {
                      const target = S.cos.find((x) => x.id === co.id);
                      if (!target) return;
                      const o = payOut(S, target, n, payoutWhy.trim());
                      addRoadAudit(S, `Balans qaytarıldı: ${target.name}, ${o.no} — ${money(o.total, o.cur)}`);
                    }, 'Balans qaytarması qeyd olundu');
                    setShowPayout(false);
                  }}
                >
                  Qaytarmanı qeyd et
                </Button>
              </div>
            </Card>
          )}

          {/* Ledger Table */}
          <Card className="p-5 space-y-3">
            <h4 className="text-sm font-semibold">Balans Hərəkətləri (Son 80)</h4>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E6E6E6] dark:border-[#333333] uppercase text-[#737373]">
                    <th className="py-2 pr-4">Tarix</th>
                    <th className="py-2 pr-4">Növ</th>
                    <th className="py-2 pr-4">Qeyd</th>
                    <th className="py-2 text-right">Məbləğ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
                  {[...co.ledger]
                    .reverse()
                    .slice(0, 80)
                    .map((x) => (
                      <tr key={x.id}>
                        <td className="py-2 pr-4">{dmy(x.date)}</td>
                        <td className="py-2 pr-4">{ROAD_LEDGER_TYPES[x.type] || x.type}</td>
                        <td className="py-2 pr-4">{x.note}</td>
                        <td
                          className={`py-2 text-right font-mono font-semibold ${
                            x.amt > 0 ? 'text-emerald-600 dark:text-emerald-400' : ''
                          }`}
                        >
                          {x.amt > 0 ? '+' : ''}
                          {money(x.amt, x.cur || co.cur)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* TAB: PROFIL */}
      {subTab === 'prof' && (
        <div className="space-y-5">
          <Card className="p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <Input label="Ad" value={pName} onChange={(e) => setPName(e.target.value)} />
              <Input label="VÖEN / qeydiyyat kodu" value={pVoen} onChange={(e) => setPVoen(e.target.value)} />
              <Input label="Ölkə" value={pCountry} onChange={(e) => setPCountry(e.target.value)} />
              <Input label="Əlaqə şəxsi" value={pContact} onChange={(e) => setPContact(e.target.value)} />
              <Input label="E-poçt" value={pEmail} onChange={(e) => setPEmail(e.target.value)} />
              <Input label="Telefon" value={pPhone} onChange={(e) => setPPhone(e.target.value)} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[#737373]">
                Yaradılıb: {dmy(co.created)} · Aktivləşib: {dmy(co.activated)}
              </span>
              <Button
                size="sm"
                variant="primary"
                onClick={() =>
                  mutate((S) => {
                    const target = S.cos.find((x) => x.id === co.id);
                    if (!target) return;
                    target.name = pName.trim() || target.name;
                    target.voen = pVoen.trim();
                    target.country = pCountry.trim();
                    target.contact = pContact.trim();
                    target.email = pEmail.trim();
                    target.phone = pPhone.trim();
                    addRoadAudit(S, `Profil yeniləndi: ${target.name}`);
                  }, 'Şirkət profili yadda saxlanıldı')
                }
              >
                Yadda saxla
              </Button>
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <h4 className="text-sm font-semibold">Giriş Linki (72 saatlıq dəvət mətni)</h4>
            <div className="p-3 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E] text-xs leading-relaxed">
              {INVITE_TEXTS[inviteLangForCompany(state, co)](co)}
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="primary"
                onClick={() =>
                  mutate((S) => {
                    const target = S.cos.find((x) => x.id === co.id);
                    if (!target) return;
                    target.invite = { date: S.today, to: target.email, n: (target.invite?.n || 0) + 1 };
                    addRoadAudit(S, `Giriş linki: ${target.name} — ${target.email}`);
                  }, 'Giriş linki qeyd olundu')
                }
              >
                <Send className="h-3.5 w-3.5 mr-1" />
                Giriş linki göndər
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={async () => {
                  await navigator.clipboard.writeText(INVITE_TEXTS[inviteLangForCompany(state, co)](co));
                  toast('success', 'Mətn kopyalandı');
                }}
              >
                <Copy className="h-3.5 w-3.5 mr-1" />
                Mətni kopyala
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* TAB: TARIF */}
      {subTab === 'tarif' && (
        <div className="space-y-5">
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold">Cari Tarif</h4>
              <Button size="sm" variant="primary" onClick={() => setShowTarifForm((v) => !v)}>
                {showTarifForm ? 'Bağla' : 'Tarifi dəyiş'}
              </Button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E]">
                <span className="text-[#737373] block">Valyuta</span>
                <strong className="text-sm">{curT.cur}</strong>
              </div>
              <div className="p-3 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E]">
                <span className="text-[#737373] block">Aktivləşdirmə haqqı</span>
                <strong className="text-sm font-mono">{money(curT.act, curT.cur)}</strong>
              </div>
              <div className="p-3 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E]">
                <span className="text-[#737373] block">Reys haqqı</span>
                <strong className="text-sm font-mono">{money(curT.trip, curT.cur)}</strong>
              </div>
              <div className="p-3 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E]">
                <span className="text-[#737373] block">Aylıq minimum</span>
                <strong className="text-sm font-mono">{money(curT.min, curT.cur)}</strong>
              </div>
              <div className="p-3 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E]">
                <span className="text-[#737373] block">Ödəmə müddəti</span>
                <strong className="text-sm">{curT.due} gün</strong>
              </div>
              <div className="p-3 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E]">
                <span className="text-[#737373] block">Qüvvədədir</span>
                <strong className="text-sm">{dmy(curT.from)}-dən</strong>
              </div>
            </div>

            {showTarifForm && (
              <div className="pt-4 border-t border-[#E6E6E6] dark:border-[#333333] grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Input label="Qüvvəyə minir *" type="date" min={addD(state.today, 1)} value={tfFrom} onChange={(e) => setTfFrom(e.target.value)} />
                <div>
                  <label className="block text-xs font-medium mb-1.5">Valyuta</label>
                  <select
                    value={tfCur}
                    onChange={(e) => setTfCur(e.target.value as RoadCurrency)}
                    className="w-full h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
                  >
                    {ROAD_CURRENCIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <Input label="Aktivləşdirmə" type="number" step="0.01" value={tfAct} onChange={(e) => setTfAct(e.target.value)} />
                <Input label="Reys haqqı" type="number" step="0.01" value={tfTrip} onChange={(e) => setTfTrip(e.target.value)} />
                <Input label="Aylıq minimum" type="number" step="0.01" value={tfMin} onChange={(e) => setTfMin(e.target.value)} />
                <Input label="Ödəmə müddəti (gün)" type="number" value={tfDue} onChange={(e) => setTfDue(e.target.value)} />
                <div className="sm:col-span-3 flex justify-end gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setShowTarifForm(false)}>Ləğv et</Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      const old = tAt(co, tfFrom);
                      if (!tfFrom || tfFrom <= state.today) {
                        toast('error', 'Tarix bu gündən sonra olmalıdır');
                        return;
                      }
                      if (tfCur !== old.cur && tfFrom.slice(8) !== '01') {
                        toast('error', 'Valyuta yalnız ayın 1-dən dəyişə bilər');
                        return;
                      }
                      mutate((S) => {
                        const target = S.cos.find((x) => x.id === co.id);
                        if (!target) return;
                        target.tariffs = target.tariffs.filter((x) => x.from !== tfFrom);
                        target.tariffs.push({
                          from: tfFrom,
                          cur: tfCur,
                          act: Number(tfAct) || 0,
                          trip: Number(tfTrip) || 0,
                          min: Number(tfMin) || 0,
                          due: Math.min(60, Math.max(1, Number(tfDue) || 5)),
                        });
                        target.tariffs.sort((a, b2) => a.from.localeCompare(b2.from));
                        addRoadAudit(S, `Tarif dəyişdi: ${target.name} — ${dmy(tfFrom)}-dən ${tfCur}, reys ${tfTrip}`);
                      }, 'Yeni tarif saxlanıldı');
                      setShowTarifForm(false);
                    }}
                  >
                    Yadda saxla
                  </Button>
                </div>
              </div>
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <h4 className="text-sm font-semibold">Tarif Tarixçəsi</h4>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E6E6E6] dark:border-[#333333] uppercase text-[#737373]">
                  <th className="py-2 pr-4">Qüvvəyə minir</th>
                  <th className="py-2 pr-4">Valyuta</th>
                  <th className="py-2 pr-4 text-right">Aktivləşdirmə</th>
                  <th className="py-2 pr-4 text-right">Reys</th>
                  <th className="py-2 text-right">Minimum</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
                {[...co.tariffs].reverse().map((x, idx) => (
                  <tr key={idx}>
                    <td className="py-2 pr-4">
                      {dmy(x.from)} {x.from > state.today && <Badge variant="brand">gələcək</Badge>}
                    </td>
                    <td className="py-2 pr-4 font-semibold">{x.cur}</td>
                    <td className="py-2 pr-4 text-right font-mono">{money(x.act, x.cur)}</td>
                    <td className="py-2 pr-4 text-right font-mono">{money(x.trip, x.cur)}</td>
                    <td className="py-2 text-right font-mono">{money(x.min, x.cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {/* TAB: REYSLER */}
      {subTab === 'reys' && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-semibold">Reyslər (Avans Tutulması Simulyasiyası)</h4>
              <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
                Hər maşın 1 reysdir: {money(curT.trip, co.cur)} balansdan çıxılır. 24 saatda silinən reys qaytarılır.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="primary"
                disabled={!canTrip(state, co)}
                onClick={() =>
                  mutate((S) => {
                    const target = S.cos.find((x) => x.id === co.id);
                    if (!target || !canTrip(S, target)) return;
                    const t = tAt(target, S.today);
                    const tr = {
                      id: `R${++S.seq.trip}`,
                      at: `${S.today}T${new Date().toTimeString().slice(0, 5)}`,
                      price: t.trip,
                      cur: t.cur,
                      del: null,
                      charged: true,
                    };
                    target.trips.push(tr);
                    addL(S, target, S.today, 'trip', -t.trip, `Reys ${tr.id}`, tr.id);
                  }, `1 reys açıldı (−${money(curT.trip, co.cur)})`)
                }
              >
                + 1 reys
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={!canTrip(state, co)}
                onClick={() =>
                  mutate((S) => {
                    const target = S.cos.find((x) => x.id === co.id);
                    if (!target) return;
                    const t = tAt(target, S.today);
                    for (let i = 0; i < 5 && canTrip(S, target); i++) {
                      const tr = {
                        id: `R${++S.seq.trip}`,
                        at: `${S.today}T${new Date().toTimeString().slice(0, 5)}`,
                        price: t.trip,
                        cur: t.cur,
                        del: null,
                        charged: true,
                      };
                      target.trips.push(tr);
                      addL(S, target, S.today, 'trip', -t.trip, `Reys ${tr.id}`, tr.id);
                    }
                  }, '5 reys əlavə edildi')
                }
              >
                + 5 reys
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={!co.activated || co.stop || av < curT.trip * 2}
                onClick={() =>
                  mutate((S) => {
                    const target = S.cos.find((x) => x.id === co.id);
                    if (!target) return;
                    const t = tAt(target, S.today);
                    const seq = ++S.seq.trip;
                    for (const k of [1, 2]) {
                      const tr = {
                        id: `R${seq}-${k}`,
                        at: `${S.today}T${new Date().toTimeString().slice(0, 5)}`,
                        price: t.trip,
                        cur: t.cur,
                        del: null,
                        charged: true,
                      };
                      target.trips.push(tr);
                      addL(S, target, S.today, 'trip', -t.trip, `Reys ${tr.id}`, tr.id, t.cur);
                    }
                  }, `2 maşınlı sifariş (2 reys · −${money(curT.trip * 2, co.cur)})`)
                }
              >
                + 2 maşınlı sifariş (2 reys)
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E6E6E6] dark:border-[#333333] uppercase text-[#737373]">
                  <th className="py-2 pr-4">Reys</th>
                  <th className="py-2 pr-4">Yaradılıb</th>
                  <th className="py-2 pr-4 text-right">Qiymət</th>
                  <th className="py-2 pr-4">Vəziyyət</th>
                  <th className="py-2 text-right">Əməliyyat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
                {[...co.trips]
                  .filter((t) => t.charged)
                  .sort((a, b2) => b2.at.localeCompare(a.at))
                  .slice(0, 60)
                  .map((tr) => (
                    <tr key={tr.id}>
                      <td className="py-2 pr-4 font-mono font-semibold">{tr.id}</td>
                      <td className="py-2 pr-4">{dmy(tr.at)} {tr.at.slice(11, 16)}</td>
                      <td className="py-2 pr-4 text-right font-mono">{money(tr.price, tr.cur)}</td>
                      <td className="py-2 pr-4">
                        {tr.del ? (
                          billable(tr) ? (
                            <Badge variant="warning">silinib, ödənişli</Badge>
                          ) : (
                            <Badge variant="slate">24s silinib, qaytarılıb</Badge>
                          )
                        ) : (
                          <Badge variant="success">Aktiv</Badge>
                        )}
                      </td>
                      <td className="py-2 text-right">
                        {!tr.del && (
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() =>
                              mutate((S) => {
                                const target = S.cos.find((x) => x.id === co.id);
                                const trip = target?.trips.find((x) => x.id === tr.id);
                                if (!target || !trip) return;
                                trip.del = `${S.today}T${new Date().toTimeString().slice(0, 5)}`;
                                if (!billable(trip)) {
                                  addL(S, target, S.today, 'refund', trip.price, `Reys ${trip.id} 24 saat ərzində silindi`, trip.id, trip.cur);
                                  const k = fixClosed(S, target, trip);
                                  if (k) addRoadAudit(S, `Düzəliş aktı: ${target.name}, ${k.no}`);
                                }
                                addRoadAudit(S, `Reys silindi: ${target.name} ${trip.id}`);
                              }, 'Reys silindi')
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB: SURUCULER */}
      {subTab === 'drv' && (
        <Card className="p-5 space-y-4">
          <h4 className="text-sm font-semibold">
            Bağlı Sürücülər ({state.drivers.filter((d) => d.cos.includes(co.id)).length})
          </h4>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] uppercase text-[#737373]">
                <th className="py-2 pr-4">Sürücü</th>
                <th className="py-2 pr-4">Növ</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2">Sənədlər</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {state.drivers
                .filter((d) => d.cos.includes(co.id))
                .map((d) => {
                  const [sl, sk] = d.blocked ? (['Bloklanıb', 'bad'] as const) : ROAD_DRIVER_STATUSES[d.st];
                  return (
                    <tr key={d.id}>
                      <td className="py-2.5 pr-4 font-semibold">{d.name}</td>
                      <td className="py-2.5 pr-4">{driverTypeLabel(d)}</td>
                      <td className="py-2.5 pr-4">
                        <Badge variant={sk === 'bad' ? 'danger' : sk === 'ok' ? 'success' : 'slate'}>{sl}</Badge>
                      </td>
                      <td className="py-2.5">
                        {driverPendingChecks(d) ? `${driverPendingChecks(d)} yoxlanılır` : '—'}
                        {driverExpiringDocs(state, d).length > 0 && ` · ${driverExpiringDocs(state, d).length} bitir`}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
          <div className="flex flex-col sm:flex-row gap-2 items-end pt-2 border-t border-[#E6E6E6] dark:border-[#333333]">
            <div className="flex-1">
              <Input
                label="Sürücünü SMS ilə dəvət et"
                placeholder="+994 50 000 00 00"
                value={invPhone}
                onChange={(e) => setInvPhone(e.target.value)}
              />
            </div>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                if (!invPhone.trim()) {
                  toast('error', 'Telefon nömrəsini daxil edin');
                  return;
                }
                mutate((S) => {
                  S.drivers.push({
                    id: `d${S.drivers.length + 1}${Date.now() % 1000}`,
                    name: `Dəvət: ${invPhone.trim()}`,
                    phone: invPhone.trim(),
                    type: 'isci',
                    cos: [co.id],
                    st: 'off',
                    loc: '—',
                    seen: 'hələ qoşulmayıb',
                    docs: [],
                    car: null,
                    esim: null,
                    blocked: false,
                    app: '—',
                    joined: S.today,
                  });
                  addRoadAudit(S, `Sürücü dəvət edildi: ${co.name} — ${invPhone.trim()}`);
                }, 'Sürücü dəvət edildi');
                setInvPhone('');
              }}
            >
              Dəvət göndər
            </Button>
          </div>
        </Card>
      )}

      {/* TAB: SENEDLER */}
      {subTab === 'fak' && (
        <div className="space-y-5">
          <Card className="p-5 space-y-3">
            <h4 className="text-sm font-semibold">Avans Hesab-Fakturaları</h4>
            <div className="space-y-2">
              {state.invs
                .filter((i) => i.co === co.id)
                .map((inv) => (
                  <div
                    key={inv.id}
                    className="p-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenDoc({ kind: 'inv', inv }, docLang)}
                      className="inline-flex items-center gap-1 font-mono font-semibold underline"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      {inv.no}
                    </button>
                    <span>
                      {dmy(inv.issued)} · {money(inv.total, inv.cur)} · Qalıq:{' '}
                      <strong>{money(restOf(state, inv), inv.cur)}</strong>
                    </span>
                  </div>
                ))}
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <h4 className="text-sm font-semibold">Aylıq & Aktivləşdirmə Aktları</h4>
            <div className="space-y-2">
              {state.akts
                .filter((k) => k.co === co.id)
                .map((akt) => (
                  <div
                    key={akt.id}
                    className="p-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenDoc({ kind: 'akt', akt }, docLang)}
                      className="inline-flex items-center gap-1 font-mono font-semibold underline"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      {akt.no}
                    </button>
                    <span>
                      {mName(akt.period)} · <strong>{money(akt.total, akt.cur)}</strong> · e-qaimə:{' '}
                      {akt.eq || (isRes(co.country) ? 'yazılmayıb' : 'tələb olunmur')}
                    </span>
                  </div>
                ))}
            </div>
          </Card>
        </div>
      )}

      {/* TAB: MODULLAR */}
      {subTab === 'mod' && (
        <Card className="p-5 space-y-4">
          <div>
            <h4 className="text-sm font-semibold">Road Platforma Modulları</h4>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
              Bağlı modul şirkətin menyusunda 🔒 ilə görünür. Reyslər, sənədlər, xərclər və müştərilər həmişə daxildir.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {Object.entries(ROAD_MODULES).map(([k, label]) => {
              const on = Boolean(co.mods[k]);
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() =>
                    mutate((S) => {
                      const target = S.cos.find((x) => x.id === co.id);
                      if (!target) return;
                      target.mods[k] = !target.mods[k];
                      addRoadAudit(S, `Modul ${target.mods[k] ? 'açıldı' : 'bağlandı'}: ${target.name} — ${label}`);
                    }, `${label} ${on ? 'bağlandı' : 'açıldı'}`)
                  }
                  className={`p-3 rounded-[10px] border text-left text-xs font-semibold flex items-center justify-between transition-colors ${
                    on
                      ? 'bg-[#DDF32C] border-[#1E1E1E] text-[#1E1E1E]'
                      : 'bg-[#FCFCFC] dark:bg-[#1E1E1E] border-[#E6E6E6] dark:border-[#333333] text-[#666666] dark:text-[#B5B5B5]'
                  }`}
                >
                  <span>{label}</span>
                  <span>{on ? 'Aktiv' : 'Bağlı'}</span>
                </button>
              );
            })}
          </div>
        </Card>
      )}

      {/* TAB: AUDIT */}
      {subTab === 'aud' && (
        <Card className="p-5 space-y-3">
          <h4 className="text-sm font-semibold">Şirkət Audit Tarixçəsi</h4>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] uppercase text-[#737373]">
                <th className="py-2 pr-4">Vaxt</th>
                <th className="py-2 pr-4">Kim</th>
                <th className="py-2">Əməliyyat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {state.audit
                .filter((a) => a.txt.includes(co.name))
                .map((a, idx) => (
                  <tr key={idx}>
                    <td className="py-2 pr-4 whitespace-nowrap text-[#737373]">{a.ts}</td>
                    <td className="py-2 pr-4">{a.who}</td>
                    <td className="py-2">{a.txt}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
};

export default RoadCompaniesTab;
