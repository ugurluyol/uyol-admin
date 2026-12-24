import React, { useState } from 'react';
import {
  Building2,
  Coins,
  Globe,
  Plus,
  Save,
  ShieldCheck,
  Smartphone,
  Wifi,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import {
  ROAD_CURRENCIES,
  addRoadAudit,
  dmy,
  money,
  type RoadState,
  type RoadVpnMode,
} from '../../utils/roadBillingStore';
import type { ErpCurrencyItem } from '../../types/erp';

interface RoadSettingsProps {
  state: RoadState;
  mutate: (fn: (draft: RoadState) => void, toastMsg?: string) => void;
}

/* 1. STANDART TARIFLER */
export const RoadTariffsTab: React.FC<RoadSettingsProps> = ({ state, mutate }) => {
  const [stdDraft, setStdDraft] = useState(() => JSON.parse(JSON.stringify(state.std)) as RoadState['std']);

  return (
    <Card className="p-6 space-y-5">
      <div>
        <h3 className="text-base font-semibold">Standart Tariflər (6 Valyuta)</h3>
        <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
          Yeni şirkət açılanda valyutasına uyğun standart tarif avtomatik təklif olunur (hər maşın bir reysdir, manat tarifi 20 AZN).
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-xs uppercase text-[#737373]">
              <th className="py-2 pr-4">Valyuta</th>
              <th className="py-2 pr-4">Aktivləşdirmə</th>
              <th className="py-2 pr-4">Reys haqqı</th>
              <th className="py-2 pr-4">Aylıq minimum</th>
              <th className="py-2">Ödəmə müddəti (gün)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
            {ROAD_CURRENCIES.map((cur) => (
              <tr key={cur}>
                <td className="py-2.5 pr-4 font-bold">{cur}</td>
                {(['act', 'trip', 'min', 'due'] as const).map((field) => (
                  <td key={field} className="py-2.5 pr-4">
                    <input
                      type="number"
                      min={0}
                      step={field === 'due' ? 1 : 0.01}
                      value={stdDraft[cur][field]}
                      onChange={(e) =>
                        setStdDraft((prev) => ({
                          ...prev,
                          [cur]: { ...prev[cur], [field]: Number(e.target.value) || 0 },
                        }))
                      }
                      className="w-28 h-9 px-2.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs font-mono"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex justify-end">
        <Button
          size="sm"
          variant="primary"
          onClick={() =>
            mutate((S) => {
              S.std = JSON.parse(JSON.stringify(stdDraft));
              addRoadAudit(S, 'Standart tariflər yeniləndi');
            }, 'Standart tariflər yadda saxlanıldı')
          }
        >
          <Save className="h-3.5 w-3.5 mr-1.5" />
          Yadda saxla
        </Button>
      </div>
    </Card>
  );
};

/* 2. VALYUTALAR VE MEZENNE (Merged: Road Rates + Live logistics.uyol.app Currencies) */
export const RoadCurrenciesTab: React.FC<RoadSettingsProps & { liveCurrencies: ErpCurrencyItem[] }> = ({
  state,
  mutate,
  liveCurrencies,
}) => {
  const [ratesDraft, setRatesDraft] = useState(() => ({ ...state.rates }));

  return (
    <div className="space-y-6">
      <Card className="p-6 space-y-5">
        <div>
          <h3 className="text-base font-semibold flex items-center gap-2">
            <Coins className="h-4 w-4" />
            Platforma Billing Məzənnələri (1 vahid = AZN)
          </h3>
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
            Gəlir hesabatı hər fakturanın öz tarixindəki məzənnə ilə AZN-ə çevrilir. Son yenilənmə: {dmy(state.rateDate)}.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-xs uppercase text-[#737373]">
                <th className="py-2 pr-4">Valyuta</th>
                <th className="py-2 pr-4">1 vahid = AZN</th>
                <th className="py-2 text-right">Şirkət sayı</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {ROAD_CURRENCIES.map((cur) => (
                <tr key={cur}>
                  <td className="py-2.5 pr-4 font-bold">{cur}</td>
                  <td className="py-2.5 pr-4">
                    {cur === 'AZN' ? (
                      <span className="font-mono text-xs font-semibold">1.0000</span>
                    ) : (
                      <input
                        type="number"
                        step="0.0001"
                        min={0}
                        value={ratesDraft[cur]}
                        onChange={(e) =>
                          setRatesDraft((prev) => ({
                            ...prev,
                            [cur]: Number(e.target.value) || prev[cur],
                          }))
                        }
                        className="w-36 h-9 px-2.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs font-mono"
                      />
                    )}
                  </td>
                  <td className="py-2.5 text-right font-semibold">
                    {state.cos.filter((c) => c.cur === cur).length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex justify-end">
          <Button
            size="sm"
            variant="primary"
            onClick={() =>
              mutate((S) => {
                S.rates = { ...ratesDraft, AZN: 1 };
                S.rateDate = S.today;
                addRoadAudit(S, 'Valyuta məzənnələri yeniləndi');
              }, 'Məzənnələr yadda saxlanıldı')
            }
          >
            <Save className="h-3.5 w-3.5 mr-1.5" />
            Məzənnələri Yadda Saxla
          </Button>
        </div>
      </Card>

      {liveCurrencies.length > 0 && (
        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold">Canlı `logistics.uyol.app` Hesabat Valyutaları</h4>
            <Badge variant="brand">{liveCurrencies.length} valyuta</Badge>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {liveCurrencies.map((cur) => (
              <div
                key={cur.id}
                className={`p-3 rounded-[10px] border ${
                  cur.is_base
                    ? 'border-[#DDF32C] bg-[#DDF32C]/15'
                    : 'border-[#E6E6E6] dark:border-[#333333] bg-[#F2F2F7]/50 dark:bg-[#1E1E1E]/50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold">{cur.code}</span>
                  <span className="text-xs text-[#737373]">{cur.symbol}</span>
                </div>
                <p className="text-[11px] text-[#737373] truncate">{cur.name}</p>
                <p className="text-[11px] font-mono mt-1">
                  {cur.is_base ? 'Əsas valyuta' : Number(cur.rate_to_base).toFixed(4)}
                </p>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
};

/* 3. e-SIM PAKETLERI */
export const RoadEsimTab: React.FC<RoadSettingsProps> = ({ state, mutate }) => {
  const [plans, setPlans] = useState(() => JSON.parse(JSON.stringify(state.esim)) as RoadState['esim']);

  return (
    <Card className="p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold flex items-center gap-2">
            <Wifi className="h-4 w-4" />
            e-SIM Paketləri ({plans.length})
          </h3>
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
            Sürücü tətbiqində marşruta görə təklif olunan paketlər. Maya dəyəri tərəfdaş xidmətdən gəlir, satış qiymətini siz təyin edirsiniz (USD).
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() =>
            setPlans((prev) => [
              ...prev,
              { id: `e${Date.now()}`, n: 'Yeni paket', gb: 5, days: 30, cost: 6, price: 9, on: false },
            ])
          }
        >
          <Plus className="h-3.5 w-3.5 mr-1" />
          Paket əlavə et
        </Button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-xs uppercase text-[#737373]">
              <th className="py-2 pr-3">Paket</th>
              <th className="py-2 pr-3">Həcm (GB)</th>
              <th className="py-2 pr-3">Gün</th>
              <th className="py-2 pr-3">Maya (USD)</th>
              <th className="py-2 pr-3">Satış (USD)</th>
              <th className="py-2 pr-3 text-right">Marja</th>
              <th className="py-2 text-center">Aktiv</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
            {plans.map((p, idx) => (
              <tr key={p.id}>
                <td className="py-2.5 pr-3">
                  <input
                    value={p.n}
                    onChange={(e) =>
                      setPlans((prev) => prev.map((x, i) => (i === idx ? { ...x, n: e.target.value } : x)))
                    }
                    className="w-48 h-9 px-2.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
                  />
                </td>
                {(['gb', 'days', 'cost', 'price'] as const).map((k) => (
                  <td key={k} className="py-2.5 pr-3">
                    <input
                      type="number"
                      min={0}
                      step={k === 'gb' || k === 'days' ? 1 : 0.01}
                      value={p[k]}
                      onChange={(e) =>
                        setPlans((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, [k]: Number(e.target.value) || 0 } : x)),
                        )
                      }
                      className="w-24 h-9 px-2.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs font-mono"
                    />
                  </td>
                ))}
                <td className="py-2.5 pr-3 text-right font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  {money(p.price - p.cost, 'USD')}
                </td>
                <td className="py-2.5 text-center">
                  <input
                    type="checkbox"
                    checked={p.on}
                    onChange={(e) =>
                      setPlans((prev) => prev.map((x, i) => (i === idx ? { ...x, on: e.target.checked } : x)))
                    }
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex justify-end">
        <Button
          size="sm"
          variant="primary"
          onClick={() =>
            mutate((S) => {
              S.esim = JSON.parse(JSON.stringify(plans));
              addRoadAudit(S, 'e-SIM paketləri yeniləndi');
            }, 'e-SIM paketləri yadda saxlanıldı')
          }
        >
          <Save className="h-3.5 w-3.5 mr-1.5" />
          Yadda saxla
        </Button>
      </div>
    </Card>
  );
};

/* 4. VPN OLKELERI */
export const RoadVpnTab: React.FC<RoadSettingsProps> = ({ state, mutate }) => {
  const [newCountry, setNewCountry] = useState('');

  const modes: [RoadVpnMode, string][] = [
    ['vpn', 'VPN icazəlidir'],
    ['roam', 'Rouminq e-SIM (VPN-siz)'],
    ['local', 'Lokal provayder (müqavilə ilə)'],
    ['off', 'Bağlıdır'],
  ];

  return (
    <div className="space-y-5">
      <div className="p-4 rounded-[12px] bg-[#1E1E1E] text-white border border-[#DDF32C]/40 text-xs leading-relaxed">
        <strong className="text-[#DDF32C]">Hüquqi qeyd:</strong> {state.vpnNote}
      </div>

      <Card className="p-6 space-y-4">
        <h3 className="text-base font-semibold flex items-center gap-2">
          <Globe className="h-4 w-4" />
          VPN və Bağlantı Rejimləri ({state.vpn.length} ölkə)
        </h3>
        <div className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
          {state.vpn.map((item, idx) => (
            <div key={`${item.n}-${idx}`} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold">{item.n}</span>
              <select
                value={item.m}
                onChange={(e) => {
                  const val = e.target.value as RoadVpnMode;
                  const label = modes.find((m) => m[0] === val)?.[1] || val;
                  mutate((S) => {
                    S.vpn[idx].m = val;
                    S.vpn[idx].a = val !== 'off';
                    addRoadAudit(S, `VPN rejimi: ${S.vpn[idx].n} — ${label}`);
                  }, `${item.n}: ${label}`);
                }}
                className="h-9 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
              >
                {modes.map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
              </select>
            </div>
          ))}
        </div>

        <div className="flex gap-2 pt-3 border-t border-[#E6E6E6] dark:border-[#333333]">
          <Input
            placeholder="Yeni ölkə adı..."
            value={newCountry}
            onChange={(e) => setNewCountry(e.target.value)}
          />
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              if (!newCountry.trim()) return;
              const name = newCountry.trim();
              mutate((S) => {
                S.vpn.push({ n: name, a: false, m: 'off', note: '' });
                addRoadAudit(S, `VPN siyahısına ölkə əlavə edildi: ${name}`);
              }, `${name} əlavə edildi`);
              setNewCountry('');
            }}
          >
            <Plus className="h-3.5 w-3.5 mr-1" />
            Əlavə et
          </Button>
        </div>
      </Card>
    </div>
  );
};

/* 5. TETBIQIN PAYLANMASI */
export const RoadAppDistTab: React.FC<RoadSettingsProps> = ({ state, mutate }) => {
  const [android, setAndroid] = useState(state.dist.android);
  const [ios, setIos] = useState(state.dist.ios);
  const [ver, setVer] = useState(state.dist.ver);
  const [sms, setSms] = useState(state.dist.sms);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-5 space-y-3">
          <h4 className="text-sm font-semibold flex items-center gap-2">
            <Smartphone className="h-4 w-4" />
            Android (APK Birbaşa Yükləmə)
          </h4>
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
            APK faylı linkdən birbaşa yüklənir. Sürücü bir dəfə "naməlum mənbələrdən quraşdırma"ya icazə verir.
          </p>
          <Input label="APK linki" value={android} onChange={(e) => setAndroid(e.target.value)} />
        </Card>

        <Card className="p-5 space-y-3">
          <h4 className="text-sm font-semibold flex items-center gap-2">
            <Smartphone className="h-4 w-4" />
            iPhone (TestFlight)
          </h4>
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
            TestFlight ictimai linki: 10 000 sürücüyə qədər, hər versiya 90 gün işləyir.
          </p>
          <Input label="TestFlight linki" value={ios} onChange={(e) => setIos(e.target.value)} />
        </Card>
      </div>

      <Card className="p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Input label="Cari versiya" value={ver} onChange={(e) => setVer(e.target.value)} />
          <Input label="Dəvət mesajı ({şirkət}, {link})" value={sms} onChange={(e) => setSms(e.target.value)} />
        </div>
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="primary"
            onClick={() =>
              mutate((S) => {
                S.dist = { android: android.trim(), ios: ios.trim(), ver: ver.trim(), sms: sms.trim() };
                addRoadAudit(S, 'Tətbiq paylanması yeniləndi');
              }, 'Tətbiq paylanma parametrləri saxlanıldı')
            }
          >
            <Save className="h-3.5 w-3.5 mr-1.5" />
            Yadda saxla
          </Button>
        </div>
      </Card>
    </div>
  );
};

/* 6. BIZIM REKVIZITLER & CIBPAY */
export const RoadRequisitesTab: React.FC<RoadSettingsProps> = ({ state, mutate }) => {
  const [op, setOp] = useState(() => ({ ...state.op }));
  const cardCurs = op.cardCur || ['AZN'];

  const fields: [keyof typeof op, string][] = [
    ['name', 'Hüquqi ad'],
    ['voen', 'VÖEN'],
    ['addr', 'Ünvan'],
    ['dir', 'Direktor'],
    ['bank', 'Bank'],
    ['code', 'Bank kodu'],
    ['swift', 'SWIFT'],
    ['iban', 'Hesab (IBAN)'],
    ['email', 'Faktura e-poçtu'],
    ['nameEn', 'Hüquqi ad (EN)'],
    ['addrEn', 'Ünvan (EN)'],
    ['bankEn', 'Bank (EN)'],
  ];

  return (
    <Card className="p-6 space-y-5">
      <div>
        <h3 className="text-base font-semibold flex items-center gap-2">
          <Building2 className="h-4 w-4" />
          Bizim Hüquqi Rekvizitlər & CIBPAY Ayarları
        </h3>
        <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
          Müqavilə, avans hesab-faktura və təhvil-təslim aktlarında İcraçı kimi yazılır.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {fields.map(([k, label]) => (
          <Input
            key={String(k)}
            label={label}
            value={String(op[k] || '')}
            onChange={(e) => setOp((prev) => ({ ...prev, [k]: e.target.value }))}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-[#E6E6E6] dark:border-[#333333]">
        <div className="space-y-3">
          <h4 className="text-sm font-semibold flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4" />
            ƏDV Qaydaları
          </h4>
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(op.vat)}
              onChange={(e) => setOp((prev) => ({ ...prev, vat: e.target.checked }))}
            />
            ƏDV ödəyicisiyik (Azərbaycan rezidentlərinə əlavə olunur)
          </label>
          <Input
            label="ƏDV dərəcəsi (%)"
            type="number"
            step="0.01"
            value={String(op.vatR || 18)}
            onChange={(e) => setOp((prev) => ({ ...prev, vatR: Number(e.target.value) || 0 }))}
          />
        </div>

        <div className="space-y-3">
          <h4 className="text-sm font-semibold">Kartla Ödəniş — CIBPAY</h4>
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={op.card !== false}
              onChange={(e) => setOp((prev) => ({ ...prev, card: e.target.checked }))}
            />
            Şirkətlər balansı kartla (CIBPAY) artıra bilsin
          </label>
          <div className="flex flex-wrap gap-2">
            {ROAD_CURRENCIES.map((cur) => {
              const checked = cardCurs.includes(cur);
              return (
                <button
                  key={cur}
                  type="button"
                  onClick={() =>
                    setOp((prev) => ({
                      ...prev,
                      cardCur: checked
                        ? cardCurs.filter((x) => x !== cur)
                        : [...cardCurs, cur],
                    }))
                  }
                  className={`px-3 py-1 rounded-[8px] text-xs font-semibold border ${
                    checked
                      ? 'bg-[#DDF32C] border-[#1E1E1E] text-[#1E1E1E]'
                      : 'bg-[#FCFCFC] dark:bg-[#1E1E1E] border-[#E6E6E6] dark:border-[#333333]'
                  }`}
                >
                  {cur}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-[#737373]">
            CIBPAY gizli açar və sertifikatları yalnız server mühitində saxlanılır.
          </p>
        </div>
      </div>

      <div className="flex justify-end">
        <Button
          size="sm"
          variant="primary"
          onClick={() =>
            mutate((S) => {
              S.op = { ...op };
              addRoadAudit(S, 'Bizim rekvizitlər və CIBPAY ayarları yeniləndi');
            }, 'Rekvizitlər yadda saxlanıldı')
          }
        >
          <Save className="h-3.5 w-3.5 mr-1.5" />
          Yadda saxla
        </Button>
      </div>
    </Card>
  );
};
