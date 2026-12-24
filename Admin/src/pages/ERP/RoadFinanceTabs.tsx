import React, { useState } from 'react';
import { CheckCircle2, CreditCard, FileText, RotateCcw, X } from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import {
  ROAD_CURRENCIES,
  addL,
  addRoadAudit,
  closeMonth,
  companyStatus,
  dmy,
  isRes,
  lgOf,
  mName,
  money,
  openM,
  paidOf,
  payIn,
  r2,
  restOf,
  type RoadAkt,
  type RoadCurrency,
  type RoadDocLang,
  type RoadInvoice,
  type RoadPayout,
  type RoadPayment,
  type RoadState,
} from '../../utils/roadBillingStore';
import type { RoadDocSpec } from './RoadDocumentModal';

interface RoadFinanceProps {
  state: RoadState;
  mutate: (fn: (draft: RoadState) => void, toastMsg?: string) => void;
  onOpenDoc: (doc: RoadDocSpec, lang?: RoadDocLang) => void;
  onOpenCompany: (companyId: string) => void;
}

export const RoadInvoicesTab: React.FC<RoadFinanceProps> = ({
  state,
  mutate,
  onOpenDoc,
  onOpenCompany,
}) => {
  const { toast } = useToast();
  const [payTarget, setPayTarget] = useState<RoadInvoice | null>(null);
  const [voidInvTarget, setVoidInvTarget] = useState<RoadInvoice | null>(null);
  const [eqTarget, setEqTarget] = useState<RoadAkt | null>(null);
  const [eqVal, setEqVal] = useState('');
  const [voidWhy, setVoidWhy] = useState('');

  // Pay modal fields
  const [pDate, setPDate] = useState(state.today);
  const [pAmt, setPAmt] = useState('');
  const [pCur, setPCur] = useState<RoadCurrency>('AZN');
  const [pRate, setPRate] = useState('1');
  const [pVia, setPVia] = useState<'bank' | 'cibpay'>('bank');
  const [pRef, setPRef] = useState('');
  const [pNote, setPNote] = useState('');

  const openPayModal = (inv: RoadInvoice) => {
    setPayTarget(inv);
    setPDate(state.today);
    setPAmt(String(restOf(state, inv)));
    setPCur(inv.cur);
    setPRate('1');
    setPVia('bank');
    setPRef('');
    setPNote('');
  };

  const handleClosePastMonths = () => {
    const curM = state.today.slice(0, 7);
    let aktCount = 0;
    let minCount = 0;
    const months = new Set<string>();
    mutate((S) => {
      for (const c of S.cos) {
        for (const m of openM(c, curM)) {
          const k = closeMonth(S, c, m);
          if (!k) continue;
          months.add(m);
          if ('empty' in k) {
            addRoadAudit(S, `Ay bağlandı: ${c.name}, ${mName(m)} — xidmət yoxdur`);
            continue;
          }
          aktCount++;
          const hasMin = k.lines.find((l) => l[0].startsWith('Aylıq'));
          if (hasMin) minCount++;
          addRoadAudit(
            S,
            `Ay bağlandı: ${c.name}, ${mName(m)} — akt ${k.no}, ${money(k.total, k.cur)}`,
          );
        }
      }
    });
    if (months.size > 0) {
      toast(
        'success',
        `${Array.from(months).sort().map(mName).join(', ')}: ${aktCount} akt, ${minCount} minimuma tamamlama`,
      );
    } else {
      toast('info', 'Bağlanmamış keçmiş ay yoxdur');
    }
  };

  const handleSubmitPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const amt = Number(pAmt) || 0;
    const rate = pCur === payTarget.cur ? 1 : Number(pRate) || 0;
    if (amt <= 0) {
      toast('error', 'Məbləği daxil edin');
      return;
    }
    if (pCur !== payTarget.cur && rate <= 0) {
      toast('error', 'Məzənnəni daxil edin');
      return;
    }
    if (pVia === 'cibpay' && !pRef.trim()) {
      toast('error', 'CIBPAY əməliyyat nömrəsini yazın');
      return;
    }
    if (pDate > state.today) {
      toast('error', 'Gələcək tarix yazmaq olmaz');
      return;
    }
    if (
      pRef.trim() &&
      state.pays.some((p) => !p.void && p.ref === pRef.trim() && (p.via || 'bank') === pVia)
    ) {
      toast('error', 'Bu əməliyyat nömrəsi artıq yazılıb');
      return;
    }
    const invId = payTarget.id;
    mutate((S) => {
      const inv = S.invs.find((x) => x.id === invId);
      const co = inv && S.cos.find((c) => c.id === inv.co);
      if (!inv || !co) return;
      const before = companyStatus(S, co)[0];
      const net = payIn(S, inv, amt, pCur, rate, pDate || S.today, pNote.trim(), pVia, pRef.trim());
      addRoadAudit(S, `Ödəniş: ${co.name}, ${inv.no} — ${money(amt, pCur)}; balansa ${money(net, inv.cur)}`);
      const after = companyStatus(S, co)[0];
      if (before !== after) {
        addRoadAudit(S, `Status dəyişdi: ${co.name} — ${before} → ${after}`);
      }
    }, 'Ödəniş qeyd olundu və balansa yazıldı');
    setPayTarget(null);
  };

  const sortedInvs = [...state.invs].sort(
    (a, b) => b.issued.localeCompare(a.issued) || b.no.localeCompare(a.no),
  );
  const sortedAkts = [...state.akts].sort((a, b) => b.period.localeCompare(a.period));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
          Avans hesab-fakturası balansı artırmaq üçündür. Aylıq akt isə balansdan faktiki tutulan xidmətdir — e-qaimə ona görə yazılır.
        </p>
        <Button size="sm" variant="primary" onClick={handleClosePastMonths}>
          <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
          Keçmiş ayları bağla — minimum və aktlar
        </Button>
      </div>

      {/* Pay Modal */}
      {payTarget && (
        <Card className="p-5 border-2 border-[#DDF32C] space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-semibold">
                Ödəniş Qeyd Et — {payTarget.no}
              </h4>
              <p className="text-xs text-[#737373]">
                {state.cos.find((c) => c.id === payTarget.co)?.name} · Qalıq:{' '}
                <strong>{money(restOf(state, payTarget), payTarget.cur)}</strong>
              </p>
            </div>
            <button type="button" onClick={() => setPayTarget(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
          <form onSubmit={handleSubmitPayment} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Input label="Tarix" type="date" value={pDate} onChange={(e) => setPDate(e.target.value)} required />
            <Input label="Daxil olan məbləğ" type="number" step="0.01" value={pAmt} onChange={(e) => setPAmt(e.target.value)} required />
            <div>
              <label className="block text-xs font-medium mb-1.5">Valyuta</label>
              <select
                value={pCur}
                onChange={(e) => {
                  const nc = e.target.value as RoadCurrency;
                  setPCur(nc);
                  if (nc === payTarget.cur) setPRate('1');
                  else setPRate(String(r2(((state.rates[nc] || 1) / (state.rates[payTarget.cur] || 1)) * 10000) / 10000));
                }}
                className="w-full h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
              >
                {ROAD_CURRENCIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <Input
              label={`Məzənnə (1 ${pCur} = ? ${payTarget.cur})`}
              type="number"
              step="0.0001"
              disabled={pCur === payTarget.cur}
              value={pRate}
              onChange={(e) => setPRate(e.target.value)}
            />
            <div>
              <label className="block text-xs font-medium mb-1.5">Ödəniş üsulu</label>
              <select
                value={pVia}
                onChange={(e) => setPVia(e.target.value as 'bank' | 'cibpay')}
                className="w-full h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
              >
                <option value="bank">Bank köçürməsi</option>
                <option value="cibpay">Kart — CIBPAY</option>
              </select>
            </div>
            <Input label="Əməliyyat №" value={pRef} onChange={(e) => setPRef(e.target.value)} />
            <Input label="Qeyd" value={pNote} onChange={(e) => setPNote(e.target.value)} />
            <div className="flex items-end justify-end gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => setPayTarget(null)}>
                Ləğv et
              </Button>
              <Button type="submit" size="sm" variant="primary">
                <CreditCard className="h-3.5 w-3.5 mr-1" />
                Qeyd et
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Void Invoice Inline Card */}
      {voidInvTarget && (
        <Card className="p-5 border-2 border-red-500 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-red-600">
              Hesab-fakturanı ləğv et — {voidInvTarget.no}
            </h4>
            <button type="button" onClick={() => setVoidInvTarget(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 items-end">
            <div className="flex-1">
              <Input label="Ləğv səbəbi *" value={voidWhy} onChange={(e) => setVoidWhy(e.target.value)} />
            </div>
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                if (!voidWhy.trim()) {
                  toast('error', 'Səbəbi daxil edin');
                  return;
                }
                const targetId = voidInvTarget.id;
                mutate((S) => {
                  const i = S.invs.find((x) => x.id === targetId);
                  const c = i && S.cos.find((x) => x.id === i.co);
                  if (!i || !c || i.void || paidOf(S, i)) return;
                  i.void = { date: S.today, why: voidWhy.trim() };
                  addRoadAudit(S, `Hesab-faktura ləğv edildi: ${c.name}, ${i.no}; səbəb: ${voidWhy.trim()}`);
                }, 'Hesab-faktura ləğv edildi');
                setVoidInvTarget(null);
                setVoidWhy('');
              }}
            >
              Ləğv et
            </Button>
          </div>
        </Card>
      )}

      {/* e-qaimə Edit Inline Card */}
      {eqTarget && (
        <Card className="p-5 border-2 border-[#DDF32C] space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold">e-qaimə Nömrəsi — {eqTarget.no}</h4>
            <button type="button" onClick={() => setEqTarget(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 items-end">
            <div className="flex-1">
              <Input label="e-qaimə nömrəsi" value={eqVal} onChange={(e) => setEqVal(e.target.value)} placeholder="EQF-2026-..." />
            </div>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                const targetId = eqTarget.id;
                mutate((S) => {
                  const k = S.akts.find((x) => x.id === targetId);
                  if (k) {
                    k.eq = eqVal.trim();
                    addRoadAudit(S, `e-qaimə qeyd olundu: ${k.no} — ${k.eq}`);
                  }
                }, 'e-qaimə saxlanıldı');
                setEqTarget(null);
              }}
            >
              Saxla
            </Button>
          </div>
        </Card>
      )}

      {/* Advance Invoices Table */}
      <Card className="p-6 space-y-4">
        <h3 className="text-base font-semibold">Avans Hesab-Fakturaları ({sortedInvs.length})</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-xs uppercase text-[#737373]">
                <th className="py-2 pr-4">Hesab-faktura</th>
                <th className="py-2 pr-4">Şirkət</th>
                <th className="py-2 pr-4">Tarix</th>
                <th className="py-2 pr-4">Ödəmə müddəti</th>
                <th className="py-2 pr-4 text-right">Məbləğ</th>
                <th className="py-2 pr-4 text-right">Qalıq</th>
                <th className="py-2 text-right">Əməliyyat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {sortedInvs.map((inv) => {
                const co = state.cos.find((c) => c.id === inv.co);
                const ap = state.apps.find((a) => a.coId === inv.co);
                const rest = restOf(state, inv);
                return (
                  <tr key={inv.id} className={inv.void ? 'opacity-60' : ''}>
                    <td className="py-3 pr-4">
                      <button
                        type="button"
                        onClick={() => onOpenDoc({ kind: 'inv', inv }, lgOf(ap?.lang, co?.country))}
                        className="inline-flex items-center gap-1 font-mono text-xs font-semibold px-2.5 py-1 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-[#DDF32C] hover:text-[#1E1E1E]"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        {inv.no}
                      </button>
                    </td>
                    <td className="py-3 pr-4">
                      {co && (
                        <button
                          type="button"
                          onClick={() => onOpenCompany(co.id)}
                          className="font-medium hover:underline"
                        >
                          {co.name}
                        </button>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-xs">{dmy(inv.issued)}</td>
                    <td className="py-3 pr-4 text-xs">{dmy(inv.due)}</td>
                    <td className="py-3 pr-4 text-right font-mono text-xs">{money(inv.total, inv.cur)}</td>
                    <td className="py-3 pr-4 text-right">
                      {rest > 0 ? (
                        <strong className="font-mono text-xs">{money(rest, inv.cur)}</strong>
                      ) : inv.void ? (
                        <Badge variant="slate">Ləğv edilib</Badge>
                      ) : (
                        <Badge variant="success">Ödənilib</Badge>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      {rest > 0 && (
                        <div className="inline-flex gap-1.5">
                          <Button size="sm" variant="primary" onClick={() => openPayModal(inv)}>
                            Ödəniş
                          </Button>
                          {paidOf(state, inv) === 0 && (
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => {
                                setVoidInvTarget(inv);
                                setVoidWhy('');
                              }}
                            >
                              Ləğv et
                            </Button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Monthly & Activation Acts Table */}
      <Card className="p-6 space-y-4">
        <h3 className="text-base font-semibold">Aylıq və Aktivləşdirmə Aktları ({sortedAkts.length})</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-xs uppercase text-[#737373]">
                <th className="py-2 pr-4">Akt</th>
                <th className="py-2 pr-4">Şirkət</th>
                <th className="py-2 pr-4">Dövr</th>
                <th className="py-2 pr-4 text-right">Yekun (ƏDV daxil)</th>
                <th className="py-2">e-qaimə</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {sortedAkts.map((k) => {
                const co = state.cos.find((c) => c.id === k.co);
                const ap = state.apps.find((a) => a.coId === k.co);
                return (
                  <tr key={k.id}>
                    <td className="py-3 pr-4">
                      <button
                        type="button"
                        onClick={() => onOpenDoc({ kind: 'akt', akt: k }, lgOf(ap?.lang, co?.country))}
                        className="inline-flex items-center gap-1 font-mono text-xs font-semibold px-2.5 py-1 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-[#DDF32C] hover:text-[#1E1E1E]"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        {k.no}
                      </button>
                      {k.kind && (
                        <span className="block text-[10px] text-[#737373] mt-0.5">
                          {k.kind === 'act' ? 'aktivləşdirmə' : 'düzəliş'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      {co && (
                        <button type="button" onClick={() => onOpenCompany(co.id)} className="font-medium hover:underline">
                          {co.name}
                        </button>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-xs">{mName(k.period)}</td>
                    <td className="py-3 pr-4 text-right font-mono text-xs font-semibold">
                      {money(k.total, k.cur)}
                    </td>
                    <td className="py-3 text-xs">
                      {k.eq ? (
                        <button
                          type="button"
                          onClick={() => {
                            setEqTarget(k);
                            setEqVal(k.eq);
                          }}
                          className="font-mono underline"
                        >
                          {k.eq}
                        </button>
                      ) : co && isRes(co.country) ? (
                        <button
                          type="button"
                          onClick={() => {
                            setEqTarget(k);
                            setEqVal('');
                          }}
                        >
                          <Badge variant="warning">yazılmayıb · əlavə et</Badge>
                        </button>
                      ) : (
                        <span className="text-[#737373]">tələb olunmur</span>
                      )}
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

export const RoadPaymentsTab: React.FC<RoadFinanceProps> = ({
  state,
  mutate,
  onOpenDoc,
  onOpenCompany,
}) => {
  const { toast } = useToast();
  const [voidTarget, setVoidTarget] = useState<
    { kind: 'pay'; item: RoadPayment } | { kind: 'out'; item: RoadPayout } | null
  >(null);
  const [voidWhy, setVoidWhy] = useState('');

  const sortedPays = [...state.pays].sort((a, b) => b.date.localeCompare(a.date));
  const sortedOuts = [...(state.outs || [])].reverse();

  return (
    <div className="space-y-6">
      {voidTarget && (
        <Card className="p-5 border-2 border-red-500 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-red-600">
              {voidTarget.kind === 'pay' ? 'Ödənişi Ləğv Et (Storno)' : 'Balans Qaytarmanı Ləğv Et'}
            </h4>
            <button type="button" onClick={() => setVoidTarget(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 items-end">
            <div className="flex-1">
              <Input label="Səbəb *" value={voidWhy} onChange={(e) => setVoidWhy(e.target.value)} />
            </div>
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                if (!voidWhy.trim()) {
                  toast('error', 'Səbəbi yazın');
                  return;
                }
                const vt = voidTarget;
                mutate((S) => {
                  if (vt.kind === 'pay') {
                    const p = S.pays.find((x) => x.id === vt.item.id);
                    const i = p && S.invs.find((x) => x.id === p.inv);
                    const c = p && S.cos.find((x) => x.id === p.co);
                    if (!p || !i || !c || p.void) return;
                    p.void = { date: S.today, why: voidWhy.trim() };
                    addL(S, c, S.today, 'storno', -p.net, `Ödəniş ləğvi: ${i.no} — ${voidWhy.trim()}`, i.id, i.cur);
                    addRoadAudit(S, `Ödəniş ləğv edildi: ${c.name}, ${i.no} — ${money(p.amt, p.cur)}`);
                  } else {
                    const o = (S.outs || []).find((x) => x.id === vt.item.id);
                    const c = o && S.cos.find((x) => x.id === o.co);
                    if (!o || !c || o.void) return;
                    o.void = { date: S.today, why: voidWhy.trim() };
                    addL(S, c, S.today, 'storno', o.net, `Qaytarma ləğvi: ${o.no} — ${voidWhy.trim()}`, o.id, o.cur);
                    addRoadAudit(S, `Qaytarma ləğv edildi: ${c.name}, ${o.no}`);
                  }
                }, 'Ləğv (storno) qeyd olundu');
                setVoidTarget(null);
                setVoidWhy('');
              }}
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1" />
              Təsdiqlə
            </Button>
          </div>
        </Card>
      )}

      <Card className="p-6 space-y-4">
        <h3 className="text-base font-semibold">Daxil Olan Ödənişlər ({sortedPays.length})</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-xs uppercase text-[#737373]">
                <th className="py-2 pr-4">Tarix</th>
                <th className="py-2 pr-4">Şirkət</th>
                <th className="py-2 pr-4">Hesab-faktura</th>
                <th className="py-2 pr-4 text-right">Daxil olan</th>
                <th className="py-2 pr-4 text-right">Balansa yazılan</th>
                <th className="py-2 pr-4">Üsul və qeyd</th>
                <th className="py-2 text-right">Əməliyyat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {sortedPays.map((p) => {
                const co = state.cos.find((c) => c.id === p.co);
                const inv = state.invs.find((i) => i.id === p.inv);
                return (
                  <tr key={p.id} className={p.void ? 'opacity-60' : ''}>
                    <td className="py-3 pr-4 text-xs">{dmy(p.date)}</td>
                    <td className="py-3 pr-4">
                      {co && (
                        <button type="button" onClick={() => onOpenCompany(co.id)} className="font-medium hover:underline">
                          {co.name}
                        </button>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs">{inv?.no || '—'}</td>
                    <td className="py-3 pr-4 text-right font-mono text-xs">{money(p.amt, p.cur)}</td>
                    <td className="py-3 pr-4 text-right font-mono text-xs font-semibold">
                      {inv ? money(p.net, inv.cur) : '—'}
                      {inv && inv.vat > 0 && (
                        <span className="block text-[10px] font-normal text-[#737373]">
                          ƏDV {money(r2(p.inInv - p.net), inv.cur)}
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-xs">
                      {p.via === 'cibpay' ? 'Kart — CIBPAY' : 'Bank köçürməsi'}
                      {p.ref ? ` · № ${p.ref}` : ''}
                      {p.note && <span className="block text-[#737373]">{p.note}</span>}
                      {p.void && (
                        <span className="block text-red-600 font-semibold">
                          Ləğv edilib ({dmy(p.void.date)}): {p.void.why}
                        </span>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      {!p.void && (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => {
                            setVoidTarget({ kind: 'pay', item: p });
                            setVoidWhy('');
                          }}
                        >
                          Ləğv et
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {sortedOuts.length > 0 && (
        <Card className="p-6 space-y-4">
          <h3 className="text-base font-semibold">Şirkətlərə Qaytarılan Balans ({sortedOuts.length})</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-xs uppercase text-[#737373]">
                  <th className="py-2 pr-4">Sənəd</th>
                  <th className="py-2 pr-4">Şirkət</th>
                  <th className="py-2 pr-4">Tarix</th>
                  <th className="py-2 pr-4 text-right">Balansdan</th>
                  <th className="py-2 pr-4 text-right">Köçürülən</th>
                  <th className="py-2 pr-4">Səbəb</th>
                  <th className="py-2 text-right">Əməliyyat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
                {sortedOuts.map((o) => {
                  const co = state.cos.find((c) => c.id === o.co);
                  return (
                    <tr key={o.id} className={o.void ? 'opacity-60' : ''}>
                      <td className="py-3 pr-4">
                        <button
                          type="button"
                          onClick={() => onOpenDoc({ kind: 'out', out: o }, 'az')}
                          className="font-mono text-xs font-semibold underline"
                        >
                          {o.no}
                        </button>
                      </td>
                      <td className="py-3 pr-4">{co?.name || '—'}</td>
                      <td className="py-3 pr-4 text-xs">{dmy(o.date)}</td>
                      <td className="py-3 pr-4 text-right font-mono text-xs">{money(o.net, o.cur)}</td>
                      <td className="py-3 pr-4 text-right font-mono text-xs font-semibold">{money(o.total, o.cur)}</td>
                      <td className="py-3 pr-4 text-xs">
                        {o.why}
                        {o.void && (
                          <span className="block text-red-600 font-semibold">
                            Ləğv edilib ({dmy(o.void.date)}): {o.void.why}
                          </span>
                        )}
                      </td>
                      <td className="py-3 text-right">
                        {!o.void && (
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => {
                              setVoidTarget({ kind: 'out', item: o });
                              setVoidWhy('');
                            }}
                          >
                            Ləğv et
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
};
