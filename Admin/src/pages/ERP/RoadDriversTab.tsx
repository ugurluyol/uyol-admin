import React, { useState } from 'react';
import { ArrowLeft, Ban, Check, Link2, ShieldCheck, Truck, Wifi, X } from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import {
  ROAD_DOC_STATUSES,
  ROAD_DRIVER_STATUSES,
  addD,
  addRoadAudit,
  dmy,
  driverExpiringDocs,
  driverPendingChecks,
  driverTypeLabel,
  type RoadDriver,
  type RoadState,
} from '../../utils/roadBillingStore';

interface RoadDriversTabProps {
  state: RoadState;
  mutate: (fn: (draft: RoadState) => void, toastMsg?: string) => void;
  onOpenCompany: (companyId: string) => void;
}

type DriverFilter = 'all' | 'bos' | 'reys' | 'musteqil' | 'chk' | 'exp';

export const RoadDriversTab: React.FC<RoadDriversTabProps> = ({
  state,
  mutate,
  onOpenCompany,
}) => {
  const [filter, setFilter] = useState<DriverFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [linkCoId, setLinkCoId] = useState('');

  const coName = (id: string) => state.cos.find((c) => c.id === id)?.name || '—';
  const selected = selectedId ? state.drivers.find((d) => d.id === selectedId) || null : null;

  if (selected) {
    const [statusLabel, statusKey] = selected.blocked
      ? (['Bloklanıb', 'bad'] as const)
      : ROAD_DRIVER_STATUSES[selected.st];
    const unlinkedCompanies = state.cos.filter((c) => !selected.cos.includes(c.id));

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#666666] hover:text-[#1E1E1E] dark:text-[#B5B5B5] dark:hover:text-[#DDF32C] mb-1"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              ERP Sürücülərinə qayıt
            </button>
            <h3 className="text-xl font-bold text-[#333333] dark:text-[#F2F2F2]">{selected.name}</h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
              {driverTypeLabel(selected)} · {selected.phone} · Tətbiq v{selected.app}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge
              variant={
                statusKey === 'bad'
                  ? 'danger'
                  : statusKey === 'ok'
                    ? 'success'
                    : statusKey === 'wait'
                      ? 'brand'
                      : 'slate'
              }
            >
              {statusLabel}
            </Badge>
            <Button
              size="sm"
              variant={selected.blocked ? 'primary' : 'danger'}
              onClick={() =>
                mutate((S) => {
                  const d = S.drivers.find((x) => x.id === selected.id);
                  if (!d) return;
                  d.blocked = !d.blocked;
                  addRoadAudit(S, `Sürücü ${d.blocked ? 'bloklandı' : 'bloku açıldı'}: ${d.name}`);
                }, selected.blocked ? 'Sürücünün bloku açıldı' : 'Sürücü bloklandı')
              }
            >
              <Ban className="h-3.5 w-3.5 mr-1" />
              {selected.blocked ? 'Bloku aç' : 'Blokla'}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="p-5 space-y-3">
            <h4 className="text-sm font-semibold">Yer və GPS Status</h4>
            <div className="grid grid-cols-2 gap-y-2 text-xs">
              <span className="text-[#737373]">Status</span>
              <strong className="text-right">{statusLabel}</strong>
              <span className="text-[#737373]">Son yer (GPS)</span>
              <strong className="text-right">{selected.loc}</strong>
              <span className="text-[#737373]">Son siqnal</span>
              <strong className="text-right">{selected.seen}</strong>
              <span className="text-[#737373]">Qoşulub</span>
              <strong className="text-right">{dmy(selected.joined)}</strong>
            </div>
            <p className="text-[11px] text-[#737373]">
              Yer yalnız «Boşdur» statusunda bütün şirkətlərə, «Reysdə» yalnız reysin şirkətinə görünür.
            </p>
          </Card>

          <Card className="p-5 space-y-3">
            <h4 className="text-sm font-semibold">Bağlı Şirkətlər ({selected.cos.length})</h4>
            {selected.cos.length > 0 ? (
              <div className="space-y-1.5">
                {selected.cos.map((cid) => (
                  <div key={cid} className="flex items-center justify-between text-xs p-2 rounded-[8px] bg-[#F2F2F7] dark:bg-[#1E1E1E]">
                    <button type="button" onClick={() => onOpenCompany(cid)} className="font-semibold underline">
                      {coName(cid)}
                    </button>
                    <span className="text-[#737373]">
                      {selected.type === 'isci' || selected.type === 'both' ? 'işçi' : 'müstəqil'}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#737373]">Heç bir şirkətə bağlı deyil — yalnız müstəqil təkliflər.</p>
            )}

            {unlinkedCompanies.length > 0 && (
              <div className="flex gap-2 pt-2">
                <select
                  value={linkCoId || unlinkedCompanies[0].id}
                  onChange={(e) => setLinkCoId(e.target.value)}
                  className="flex-1 h-9 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
                >
                  {unlinkedCompanies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    const targetCid = linkCoId || unlinkedCompanies[0].id;
                    mutate((S) => {
                      const d = S.drivers.find((x) => x.id === selected.id);
                      if (!d || d.cos.includes(targetCid)) return;
                      d.cos.push(targetCid);
                      addRoadAudit(S, `Sürücü şirkətə bağlandı: ${d.name} → ${coName(targetCid)}`);
                    }, 'Sürücü şirkətə bağlandı');
                  }}
                >
                  <Link2 className="h-3.5 w-3.5 mr-1" />
                  Bağla
                </Button>
              </div>
            )}
          </Card>
        </div>

        {/* Documents Verification */}
        <Card className="p-5 space-y-3">
          <h4 className="text-sm font-semibold flex items-center gap-2">
            <ShieldCheck className="h-4 w-4" />
            Sənədlərin Yoxlanması ({selected.docs.length})
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E6E6E6] dark:border-[#333333] uppercase text-[#737373]">
                  <th className="py-2 pr-4">Sənəd</th>
                  <th className="py-2 pr-4">Bitmə tarixi</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 text-right">Əməliyyat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
                {selected.docs.map((doc, idx) => {
                  const soon = Boolean(doc.until && doc.until < addD(state.today, 30));
                  return (
                    <tr key={`${doc.n}-${idx}`}>
                      <td className="py-2.5 pr-4 font-semibold">{doc.n}</td>
                      <td className="py-2.5 pr-4">
                        {doc.until ? dmy(doc.until) : '—'}{' '}
                        {soon && <Badge variant="danger">bitir</Badge>}
                      </td>
                      <td className="py-2.5 pr-4">
                        <Badge
                          variant={
                            doc.st === 'ok'
                              ? 'success'
                              : doc.st === 'chk'
                                ? 'warning'
                                : doc.st === 'rej'
                                  ? 'danger'
                                  : 'slate'
                          }
                        >
                          {ROAD_DOC_STATUSES[doc.st]}
                        </Badge>
                      </td>
                      <td className="py-2.5 text-right">
                        {doc.st === 'chk' && (
                          <div className="inline-flex gap-1.5">
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() =>
                                mutate((S) => {
                                  const d = S.drivers.find((x) => x.id === selected.id);
                                  if (!d) return;
                                  d.docs[idx].st = 'ok';
                                  addRoadAudit(S, `Sənəd təsdiqləndi: ${d.name} — ${d.docs[idx].n}`);
                                }, 'Sənəd təsdiqləndi')
                              }
                            >
                              <Check className="h-3.5 w-3.5 mr-1" />
                              Təsdiqlə
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() =>
                                mutate((S) => {
                                  const d = S.drivers.find((x) => x.id === selected.id);
                                  if (!d) return;
                                  d.docs[idx].st = 'rej';
                                  addRoadAudit(S, `Sənəd rədd edildi: ${d.name} — ${d.docs[idx].n}`);
                                }, 'Sənəd rədd edildi')
                              }
                            >
                              <X className="h-3.5 w-3.5 mr-1" />
                              Rədd et
                            </Button>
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

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="p-5 space-y-3">
            <h4 className="text-sm font-semibold flex items-center gap-2">
              <Truck className="h-4 w-4" />
              Şəxsi Maşın
            </h4>
            {selected.car ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-y-1.5 text-xs">
                  <span className="text-[#737373]">Nömrə</span>
                  <strong className="text-right font-mono">{selected.car.plate}</strong>
                  <span className="text-[#737373]">Model</span>
                  <strong className="text-right">{selected.car.model}</strong>
                  <span className="text-[#737373]">Status</span>
                  <strong className="text-right">{ROAD_DOC_STATUSES[selected.car.st]}</strong>
                </div>
                {selected.car.st === 'chk' && (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() =>
                        mutate((S) => {
                          const d = S.drivers.find((x) => x.id === selected.id);
                          if (!d?.car) return;
                          d.car.st = 'ok';
                          addRoadAudit(S, `Maşın təsdiqləndi: ${d.name} — ${d.car.plate}`);
                        }, 'Maşın təsdiqləndi')
                      }
                    >
                      Maşını təsdiqlə
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() =>
                        mutate((S) => {
                          const d = S.drivers.find((x) => x.id === selected.id);
                          if (!d?.car) return;
                          d.car.st = 'rej';
                          addRoadAudit(S, `Maşın rədd edildi: ${d.name} — ${d.car.plate}`);
                        }, 'Maşın rədd edildi')
                      }
                    >
                      Rədd et
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#737373]">Şəxsi maşın yoxdur — şirkətin maşınını sürür.</p>
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <h4 className="text-sm font-semibold flex items-center gap-2">
              <Wifi className="h-4 w-4" />
              Aktiv e-SIM Paketi
            </h4>
            {selected.esim ? (
              <div className="grid grid-cols-2 gap-y-1.5 text-xs">
                <span className="text-[#737373]">Paket</span>
                <strong className="text-right">{selected.esim.plan}</strong>
                <span className="text-[#737373]">Qalıb</span>
                <strong className="text-right">{selected.esim.left}</strong>
                <span className="text-[#737373]">Etibarlıdır</span>
                <strong className="text-right">{dmy(selected.esim.until)}-dək</strong>
              </div>
            ) : (
              <p className="text-xs text-[#737373]">Aktiv e-SIM yoxdur.</p>
            )}
          </Card>
        </div>
      </div>
    );
  }

  const L = state.drivers;
  const countBySt = (k: RoadDriver['st']) => L.filter((d) => d.st === k && !d.blocked).length;
  const pendingDrivers = L.filter((d) => driverPendingChecks(d) > 0);
  const expiringDrivers = L.filter((d) => driverExpiringDocs(state, d).length > 0);

  const filters: [DriverFilter, string, number][] = [
    ['all', 'Hamısı', L.length],
    ['bos', 'Boşdur', countBySt('bos')],
    ['reys', 'Reysdə', countBySt('reys')],
    ['musteqil', 'Müstəqil', L.filter((d) => d.type !== 'isci').length],
    ['chk', 'Yoxlama gözləyir', pendingDrivers.length],
    ['exp', 'Sənədi bitir', expiringDrivers.length],
  ];

  const rows = L.filter(
    (d) =>
      filter === 'all' ||
      (filter === 'musteqil'
        ? d.type !== 'isci'
        : filter === 'chk'
          ? driverPendingChecks(d) > 0
          : filter === 'exp'
            ? driverExpiringDocs(state, d).length > 0
            : d.st === filter),
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-[12px] bg-[#1E1E1E] text-white border border-[#333333]">
          <p className="text-xs text-[#CCCCCC]">Hazırda boşdur (GPS aktiv)</p>
          <p className="text-2xl font-bold text-[#DDF32C] mt-1">{countBySt('bos')}</p>
        </div>
        <Card className="p-4">
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">Reysdə</p>
          <p className="text-2xl font-bold mt-1">{countBySt('reys')}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">Sənəd yoxlaması gözləyir</p>
          <p className="text-2xl font-bold mt-1">
            {pendingDrivers.reduce((a, d) => a + driverPendingChecks(d), 0)}
          </p>
          <p className="text-[11px] text-[#737373]">{pendingDrivers.length} sürücüdə</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">30 gündə bitən sənəd</p>
          <p className="text-2xl font-bold text-red-600 dark:text-red-400 mt-1">
            {expiringDrivers.reduce((a, d) => a + driverExpiringDocs(state, d).length, 0)}
          </p>
        </Card>
      </div>

      <div className="flex flex-wrap gap-2">
        {filters.map(([k, label, cnt]) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(k)}
            className={`px-3.5 py-1.5 rounded-[10px] text-xs font-semibold transition-colors ${
              filter === k
                ? 'bg-[#DDF32C] text-[#1E1E1E]'
                : 'bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC]'
            }`}
          >
            {label} · {cnt}
          </button>
        ))}
      </div>

      <Card className="p-6 space-y-4">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-xs uppercase text-[#737373]">
                <th className="py-2 pr-4">Sürücü</th>
                <th className="py-2 pr-4">Növ</th>
                <th className="py-2 pr-4">Şirkətlər</th>
                <th className="py-2 pr-4">Status və yer</th>
                <th className="py-2 pr-4">Sənədlər</th>
                <th className="py-2 pr-4">Maşın</th>
                <th className="py-2">e-SIM</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {rows.map((d) => {
                const [sl, sk] = d.blocked ? (['Bloklanıb', 'bad'] as const) : ROAD_DRIVER_STATUSES[d.st];
                const chk = driverPendingChecks(d);
                const exp = driverExpiringDocs(state, d).length;
                return (
                  <tr
                    key={d.id}
                    onClick={() => setSelectedId(d.id)}
                    className="cursor-pointer hover:bg-[#F2F2F7]/70 dark:hover:bg-[#1E1E1E]/60"
                  >
                    <td className="py-3 pr-4">
                      <p className="font-semibold">{d.name}</p>
                      <p className="text-xs text-[#737373]">{d.phone}</p>
                    </td>
                    <td className="py-3 pr-4 text-xs">{driverTypeLabel(d)}</td>
                    <td className="py-3 pr-4 text-xs">
                      {d.cos.length ? d.cos.map((cid) => coName(cid)).join(', ') : '—'}
                    </td>
                    <td className="py-3 pr-4">
                      <Badge
                        variant={
                          sk === 'bad' ? 'danger' : sk === 'ok' ? 'success' : sk === 'wait' ? 'brand' : 'slate'
                        }
                      >
                        {sl}
                      </Badge>
                      <p className="text-[11px] text-[#737373] mt-0.5">
                        {d.loc} · {d.seen}
                      </p>
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex flex-wrap gap-1">
                        {chk > 0 && <Badge variant="warning">{chk} yoxlanılır</Badge>}
                        {exp > 0 && <Badge variant="danger">{exp} bitir</Badge>}
                        {chk === 0 && exp === 0 && <Badge variant="success">Qaydasındadır</Badge>}
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-xs font-mono">
                      {d.car ? d.car.plate : <span className="text-[#737373] font-sans">şirkətin</span>}
                    </td>
                    <td className="py-3 text-xs">{d.esim ? `${d.esim.left} qalıb` : '—'}</td>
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

export default RoadDriversTab;
