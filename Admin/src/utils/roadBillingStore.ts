/**
 * UYOL Logistics (Road) SaaS Advance-Balance Billing, Onboarding, Drivers & Platform Settings Engine.
 * Faithful TypeScript port of road/reys-platformasi-main/uyol/admin.html,
 * persisted in localStorage ('uyol-erp-road-v2') so SuperAdmin can run the complete
 * B2B Logistics SaaS admin workflow inside the UYOL Admin Panel ERP section.
 */

export const ROAD_STORAGE_KEY = 'uyol-erp-road-v2';

export const ROAD_CURRENCIES = ['AZN', 'USD', 'EUR', 'RUB', 'TRY', 'CNY'] as const;
export type RoadCurrency = (typeof ROAD_CURRENCIES)[number];

export const ROAD_MODULES: Record<string, string> = {
  drv: 'Sürücü tətbiqi',
  tir: 'TIR və icazələr',
  gomruk: 'Gömrük bəyannamələri',
  avto: 'Avtopark',
  maas: 'Maaş',
  bank: 'Bank çıxarışı',
  mail: 'Müştəriyə avtomatik məktub',
};

export const ROAD_LEDGER_TYPES: Record<string, string> = {
  topup: 'Balans artırıldı',
  act: 'Aktivləşdirmə haqqı',
  trip: 'Reys haqqı',
  refund: 'Reys silindi — qaytarıldı',
  min: 'Minimuma tamamlama',
  adj: 'Düzəliş',
  storno: 'Ödəniş ləğv edildi',
  payout: 'Balans şirkətə qaytarıldı',
  conv: 'Valyuta dəyişdi',
};

export const ROAD_DRIVER_STATUSES: Record<string, [string, 'ok' | 'wait' | 'off' | 'bad']> = {
  bos: ['Boşdur', 'ok'],
  reys: ['Reysdə', 'wait'],
  ist: ['İstirahət', 'off'],
  off: ['Oflayn', 'off'],
};

export const ROAD_DOC_STATUSES: Record<string, string> = {
  ok: 'Təsdiqlənib',
  chk: 'Yoxlanılır',
  no: 'Yoxdur',
  rej: 'Rədd edilib',
};

export const ROAD_APP_STAGES: [RoadAppStatus, string][] = [
  ['new', 'Yeni'],
  ['call', 'Əlaqə saxlanıldı'],
  ['offer', 'Təklif göndərildi'],
  ['sign', 'Müqavilə imzalandı'],
  ['inv', 'Ödəniş gözləyir'],
  ['active', 'Aktiv'],
  ['lost', 'İmtina'],
];

export type RoadAppStatus = 'new' | 'call' | 'offer' | 'sign' | 'inv' | 'active' | 'lost';
export type RoadVpnMode = 'vpn' | 'roam' | 'local' | 'off';
export type RoadDocLang = 'az' | 'en' | 'ru' | 'az+en' | 'az+ru';

export const ROAD_DOC_LANGS: [RoadDocLang, string][] = [
  ['az', 'AZ'],
  ['en', 'EN'],
  ['ru', 'RU'],
  ['az+en', 'AZ + EN'],
  ['az+ru', 'AZ + RU'],
];

export interface RoadTariff {
  from: string;
  cur: RoadCurrency;
  act: number;
  trip: number;
  min: number;
  due: number;
}

export interface RoadLedgerEntry {
  id: string;
  date: string;
  type: keyof typeof ROAD_LEDGER_TYPES | string;
  amt: number;
  cur: RoadCurrency;
  note: string;
  ref: string;
}

export interface RoadTrip {
  id: string;
  at: string;
  price: number;
  cur: RoadCurrency;
  del: string | null;
  charged?: boolean;
}

export interface RoadStopPeriod {
  from: string;
  to?: string;
}

export interface RoadCompany {
  id: string;
  name: string;
  voen: string;
  country: string;
  contact: string;
  email: string;
  phone: string;
  cur: RoadCurrency;
  curFrom?: string;
  created: string;
  activated: string | null;
  stop: boolean;
  stops: RoadStopPeriod[];
  limit: number;
  ledger: RoadLedgerEntry[];
  closed: string[];
  mods: Record<string, boolean>;
  tariffs: RoadTariff[];
  trips: RoadTrip[];
  app?: string;
  invite?: { date: string; to: string; n: number };
}

export interface RoadInvoice {
  id: string;
  no: string;
  co: string;
  kind: 'avans';
  period: string;
  issued: string;
  due: string;
  cur: RoadCurrency;
  lines: [string, number][];
  net: number;
  vat: number;
  total: number;
  azn: number;
  void?: { date: string; why: string };
}

export interface RoadPayment {
  id: string;
  co: string;
  inv: string;
  date: string;
  amt: number;
  cur: RoadCurrency;
  rate: number;
  inInv: number;
  net: number;
  note: string;
  via: 'bank' | 'cibpay';
  ref: string;
  void?: { date: string; why: string };
}

export interface RoadAkt {
  id: string;
  no: string;
  co: string;
  kind?: 'act' | 'corr';
  period: string;
  date: string;
  cur: RoadCurrency;
  lines: [string, number][];
  net: number;
  vat: number;
  total: number;
  azn: number;
  eq: string;
}

export interface RoadPayout {
  id: string;
  no: string;
  co: string;
  date: string;
  cur: RoadCurrency;
  net: number;
  vat: number;
  total: number;
  why: string;
  void?: { date: string; why: string };
}

export interface RoadDriverDoc {
  n: string;
  until: string;
  st: 'ok' | 'chk' | 'no' | 'rej';
}

export interface RoadDriver {
  id: string;
  name: string;
  phone: string;
  type: 'isci' | 'musteqil' | 'both';
  cos: string[];
  st: 'bos' | 'reys' | 'ist' | 'off';
  loc: string;
  seen: string;
  docs: RoadDriverDoc[];
  car: { plate: string; model: string; st: 'ok' | 'chk' | 'rej' } | null;
  esim: { plan: string; left: string; until: string } | null;
  blocked: boolean;
  app: string;
  joined: string;
}

export interface RoadEsimPlan {
  id: string;
  n: string;
  gb: number;
  days: number;
  cost: number;
  price: number;
  on: boolean;
}

export interface RoadVpnCountry {
  n: string;
  a: boolean;
  m: RoadVpnMode;
  note: string;
}

export interface RoadApplication {
  id: string;
  company?: string;
  email: string;
  phone: string;
  trips: number;
  lang: string;
  at: string;
  st: RoadAppStatus;
  due: string;
  note: string;
  callDate?: string;
  offerDate?: string;
  offer?: { cur: RoadCurrency; act: number; trip: number; min: number; due: number };
  legal?: { name: string; voen: string; addr: string; dir: string; country: string };
  contract?: { no: string; date: string };
  coId?: string;
  invId?: string;
  eq?: string;
}

export interface RoadOperatorRequisites {
  name: string;
  voen: string;
  addr: string;
  dir: string;
  bank: string;
  code: string;
  swift: string;
  iban: string;
  email: string;
  nameEn?: string;
  addrEn?: string;
  bankEn?: string;
  vat: boolean;
  vatR: number;
  card?: boolean;
  cardCur?: RoadCurrency[];
}

export interface RoadAppDist {
  android: string;
  ios: string;
  ver: string;
  sms: string;
}

export interface RoadAuditEntry {
  ts: string;
  who: string;
  txt: string;
}

export interface RoadState {
  today: string;
  seq: { inv: number; trip: number; co: number; pay: number; led: number; akt: number; out?: number; ctr?: number; app?: number };
  rates: Record<RoadCurrency, number>;
  rateDate: string;
  std: Record<RoadCurrency, { act: number; trip: number; min: number; due: number }>;
  cos: RoadCompany[];
  invs: RoadInvoice[];
  pays: RoadPayment[];
  akts: RoadAkt[];
  outs: RoadPayout[];
  audit: RoadAuditEntry[];
  op: RoadOperatorRequisites;
  drivers: RoadDriver[];
  esim: RoadEsimPlan[];
  vpn: RoadVpnCountry[];
  vpnNote: string;
  apps: RoadApplication[];
  dist: RoadAppDist;
}

/* ---------- Date & Number Helpers ---------- */
export const r2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;
const pad = (n: number) => String(n).padStart(2, '0');

export const ds = (d: Date): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const pd = (s: string): Date => {
  const [a, b, c] = String(s).slice(0, 10).split('-').map(Number);
  return new Date(a, (b || 1) - 1, c || 1);
};

export const addD = (s: string, n: number): string => {
  const d = pd(s);
  d.setDate(d.getDate() + n);
  return ds(d);
};

export const dim = (m: string): number => {
  const [y, mo] = m.split('-').map(Number);
  return new Date(y, mo, 0).getDate();
};

export const mAdd = (m: string, n: number): string => {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(y, mo - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};

export const addBiz = (d: string, n: number): string => {
  const x = pd(d);
  let left = n;
  while (left > 0) {
    x.setDate(x.getDate() + 1);
    const w = x.getDay();
    if (w && w < 6) left--;
  }
  return ds(x);
};

const MN_AZ = [
  'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
  'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr',
];
const MN_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MN_RU = [
  'январь', 'февраль', 'март', 'апрель', 'май', 'июнь',
  'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь',
];

export const mName = (m: string): string => {
  const [y, mo] = m.split('-').map(Number);
  return `${MN_AZ[(mo || 1) - 1]} ${y}`;
};

export const mNameL = (m: string, l: 'az' | 'en' | 'ru'): string => {
  if (l === 'az') return mName(m);
  const [y, mo] = m.split('-').map(Number);
  const arr = l === 'en' ? MN_EN : MN_RU;
  return `${arr[(mo || 1) - 1]} ${y}`;
};

export const dmy = (s?: string | null): string =>
  s ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}` : '—';

export const nfmt = (n: number): string => {
  const v = r2(n);
  const [i, f] = Math.abs(v).toFixed(2).split('.');
  return `${v < 0 ? '−' : ''}${i.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')},${f}`;
};

export const money = (n: number, c: string): string => `${nfmt(n)}\u00a0${c}`;

export const isRes = (c?: string): boolean => /^\s*(az[əe]rbay|az$)/i.test(c || '');

export const apStageLabel = (k: RoadAppStatus): string =>
  ROAD_APP_STAGES.find((x) => x[0] === k)?.[1] || k;

export const apName = (a: RoadApplication): string =>
  a.legal?.name || a.company || a.email;

export const driverTypeLabel = (d: RoadDriver): string =>
  ({ isci: 'Şirkət işçisi', musteqil: 'Müstəqil', both: 'İşçi + müstəqil' }[d.type]);

export const LCUR: Record<string, RoadCurrency> = { AZ: 'AZN', RU: 'RUB', TR: 'TRY', ZH: 'CNY' };

export const lgOf = (lang?: string, country?: string): RoadDocLang => {
  if (lang === 'AZ' || (!lang && isRes(country))) return 'az';
  if (lang === 'RU' || (!lang && /rusiya|qazax|belarus|özb|qırğ|russia|росси|казах/i.test(country || ''))) {
    return 'az+ru';
  }
  return 'az+en';
};

/* ---------- Core Billing Math ---------- */
export const tAt = (co: RoadCompany, date: string): RoadTariff => {
  let t = co.tariffs[0];
  for (const x of co.tariffs) {
    if (x.from <= date) t = x;
  }
  return t;
};

export const billable = (tr: RoadTrip): boolean =>
  !tr.del || new Date(tr.del).getTime() - new Date(tr.at).getTime() >= 864e5;

export const tripsIn = (co: RoadCompany, m: string): RoadTrip[] =>
  co.trips.filter((t) => t.at.slice(0, 7) === m && t.charged);

export const cvt = (S: RoadState, a: number, f: RoadCurrency, t: RoadCurrency): number =>
  f === t ? r2(a) : r2((a * (S.rates[f] || 1)) / (S.rates[t] || 1));

export const addL = (
  S: RoadState,
  co: RoadCompany,
  date: string,
  type: string,
  amt: number,
  note: string,
  ref = '',
  cur?: RoadCurrency,
): void => {
  const f = cur || co.cur;
  co.ledger.push({
    id: `L${++S.seq.led}`,
    date,
    type,
    amt: cvt(S, amt, f, co.cur),
    cur: co.cur,
    note: note + (f !== co.cur ? ` (${money(amt, f)}, məzənnə ilə)` : ''),
    ref,
  });
};

export const bal = (co: RoadCompany): number =>
  r2(co.ledger.reduce((a, x) => a + ((x.cur || co.cur) === co.cur ? x.amt : 0), 0));

export const avail = (co: RoadCompany): number => r2(bal(co) + (co.limit || 0));

export const usedInMonth = (co: RoadCompany, m: string) => {
  const cu = tAt(co, `${m}-01`).cur;
  const A = co.ledger.filter((x) => (x.cur || co.cur) === cu);
  const L = A.filter((x) => x.date.slice(0, 7) === m);
  const sum = (t: string) => -r2(L.filter((x) => x.type === t).reduce((a, x) => a + x.amt, 0));
  return {
    cur: cu,
    trip: r2(sum('trip') + sum('refund')),
    act: sum('act'),
    min: -r2(A.filter((x) => x.type === 'min' && x.ref === m).reduce((a, x) => a + x.amt, 0)),
  };
};

export const stopDays = (co: RoadCompany, m: string, d0: number): number => {
  let n = 0;
  for (let d = d0; d <= dim(m); d++) {
    const x = `${m}-${pad(d)}`;
    if ((co.stops || []).some((p) => x > p.from && (!p.to || x < p.to))) n++;
  }
  return n;
};

export const calcMonth = (co: RoadCompany, m: string) => {
  if (!co.activated || co.activated.slice(0, 7) > m) return null;
  const L = tripsIn(co, m).filter(billable);
  const n = L.length;
  const tripAmt = r2(L.reduce((a, t) => a + t.price, 0));
  const first = co.activated.slice(0, 7) === m;
  const t = tAt(co, first ? co.activated : `${m}-01`);
  const D = dim(m);
  const d0 = first ? pd(co.activated).getDate() : 1;
  const sd = stopDays(co, m, d0);
  const days = Math.max(0, D - d0 + 1 - sd);
  const minP = r2((t.min * days) / D);
  const tot = Math.max(tripAmt, minP);
  const dels = tripsIn(co, m).filter((tr) => tr.del && !billable(tr)).length;
  return {
    n,
    tripAmt,
    min: t.min,
    minP,
    first,
    sd,
    days,
    D,
    tot: r2(tot),
    top: r2(tot - tripAmt),
    cur: t.cur,
    dels,
    rate: t.trip,
  };
};

export const cardOk = (S: RoadState, co: RoadCompany): boolean =>
  S.op.card !== false && (S.op.cardCur || ['AZN']).includes(co.cur);

export const vatFor = (S: RoadState, co: RoadCompany): number =>
  S.op?.vat && isRes(co.country) ? Number(S.op.vatR) || 18 : 0;

export const gross = (n: number, v: number): number => r2(n * (1 + (v || 0) / 100));
export const netOf = (g: number, v: number): number => r2(g / (1 + (v || 0) / 100));

export const paidOf = (S: RoadState, inv: RoadInvoice): number =>
  r2(S.pays.filter((p) => p.inv === inv.id && !p.void).reduce((a, p) => a + p.inInv, 0));

export const restOf = (S: RoadState, inv: RoadInvoice): number =>
  inv.void ? 0 : r2(Math.max(0, inv.total - paidOf(S, inv)));

export const companyStatus = (
  S: RoadState,
  co: RoadCompany,
): [string, 'off' | 'wait' | 'bad' | 'low' | 'ok'] => {
  if (co.stop) return ['Dayandırılıb', 'off'];
  if (!co.activated) return ['Gözləmədə', 'wait'];
  const t = tAt(co, S.today);
  const av = avail(co);
  if (av < t.trip) return ['Balans bitib', 'bad'];
  if (av < t.trip * 10) return ['Balans azdır', 'low'];
  return ['Aktiv', 'ok'];
};

export const canTrip = (S: RoadState, co: RoadCompany): boolean =>
  Boolean(co.activated) && !co.stop && avail(co) >= tAt(co, S.today).trip;

export const toAZN = (S: RoadState, n: number, c: RoadCurrency): number =>
  r2(n * (S.rates[c] || 1));

export const addRoadAudit = (S: RoadState, txt: string, who = 'Super Admin'): void => {
  const hhmm = new Date().toTimeString().slice(0, 5);
  S.audit.unshift({ ts: `${S.today} ${hhmm}`, who, txt });
};

export const mkAvans = (S: RoadState, co: RoadCompany, amt: number, date: string): RoadInvoice => {
  const t = tAt(co, date);
  const vat = vatFor(S, co);
  const inv: RoadInvoice = {
    id: `i${++S.seq.inv}`,
    no: `UL-A-${date.slice(0, 4)}-${String(S.seq.inv).padStart(4, '0')}`,
    co: co.id,
    kind: 'avans',
    period: '',
    issued: date,
    due: addD(date, t.due || 5),
    cur: co.cur,
    lines: [['Balansın artırılması (avans ödənişi)', r2(amt)]],
    net: r2(amt),
    vat,
    total: gross(amt, vat),
    azn: S.rates[co.cur],
  };
  S.invs.push(inv);
  return inv;
};

export const mkAkt = (
  S: RoadState,
  co: RoadCompany,
  o: { kind?: 'act' | 'corr'; period: string; date: string; cur: RoadCurrency; lines: [string, number][]; eq?: string },
): RoadAkt => {
  const vat = vatFor(S, co);
  const net = r2(o.lines.reduce((a, l) => a + l[1], 0));
  const n = String(++S.seq.akt).padStart(3, '0');
  const prefix = o.kind === 'act' ? 'UL-AKT-A-' : o.kind === 'corr' ? 'UL-AKT-D-' : 'UL-AKT-';
  const ak: RoadAkt = {
    id: `k${S.seq.akt}`,
    no: `${prefix}${o.period.replace('-', '')}-${n}`,
    co: co.id,
    azn: S.rates[o.cur],
    eq: o.eq || '',
    vat,
    net,
    total: gross(net, vat),
    kind: o.kind,
    period: o.period,
    date: o.date,
    cur: o.cur,
    lines: o.lines,
  };
  S.akts.push(ak);
  return ak;
};

export const tryActivate = (S: RoadState, co: RoadCompany, date: string): boolean => {
  if (co.activated) return false;
  const t = tAt(co, date);
  if (bal(co) >= t.act) {
    addL(S, co, date, 'act', -t.act, 'Birdəfəlik aktivləşdirmə haqqı');
    co.activated = date;
    if (t.act > 0) {
      mkAkt(S, co, {
        kind: 'act',
        period: date.slice(0, 7),
        date,
        cur: co.cur,
        lines: [['Birdəfəlik aktivləşdirmə haqqı', t.act]],
      });
    }
    return true;
  }
  return false;
};

export const payIn = (
  S: RoadState,
  inv: RoadInvoice,
  amt: number,
  cur: RoadCurrency,
  rate: number,
  date: string,
  note: string,
  via: 'bank' | 'cibpay' = 'bank',
  ref = '',
): number => {
  const co = S.cos.find((c) => c.id === inv.co)!;
  const inInv = r2(cur === inv.cur ? amt : amt * rate);
  const net = netOf(inInv, inv.vat);
  S.pays.push({
    id: `p${++S.seq.pay}`,
    co: co.id,
    inv: inv.id,
    date,
    amt: r2(amt),
    cur,
    rate: cur === inv.cur ? 1 : rate,
    inInv,
    net,
    note,
    via,
    ref,
  });
  addL(S, co, date, 'topup', net, `Ödəniş: ${inv.no}`, inv.id, inv.cur);
  tryActivate(S, co, date);
  return net;
};

export const openM = (co: RoadCompany, to: string): string[] => {
  const L: string[] = [];
  if (co.activated) {
    for (let m = co.activated.slice(0, 7); m < to; m = mAdd(m, 1)) {
      if (!co.closed.includes(m)) L.push(m);
    }
  }
  return L;
};

export const closeMonth = (S: RoadState, co: RoadCompany, m: string): RoadAkt | { empty: 1 } | null => {
  if (co.closed.includes(m) || !co.activated || co.activated.slice(0, 7) > m) return null;
  const C = calcMonth(co, m);
  if (!C) return null;
  if (C.top > 0) {
    addL(S, co, `${mAdd(m, 1)}-01`, 'min', -C.top, `Minimuma tamamlama — ${mName(m)}`, m, C.cur);
  }
  co.closed.push(m);
  co.closed.sort();
  const lines: [string, number][] = [];
  if (C.n) lines.push([`Reys haqqı: ${C.n} reys`, C.tripAmt]);
  if (C.top > 0) {
    lines.push([`Aylıq minimuma tamamlama${C.days < C.D ? ` (${C.days}/${C.D} gün)` : ''}`, C.top]);
  }
  return lines.length
    ? mkAkt(S, co, { period: m, date: `${mAdd(m, 1)}-01`, cur: C.cur, lines })
    : { empty: 1 };
};

export const fixClosed = (S: RoadState, co: RoadCompany, t: RoadTrip): RoadAkt | null => {
  const m = t.at.slice(0, 7);
  if (!co.closed.includes(m)) return null;
  const C = calcMonth(co, m);
  if (!C) return null;
  const diff = r2(C.top - usedInMonth(co, m).min);
  if (diff > 0) {
    addL(S, co, S.today, 'min', -diff, `Minimuma tamamlama (düzəliş) — ${mName(m)}`, m, C.cur);
  }
  const lines: [string, number][] = [[`Reys ${t.id} 24 saat ərzində silindi`, -t.price]];
  if (diff > 0) lines.push(['Minimuma tamamlama (düzəliş)', diff]);
  return r2(diff - t.price)
    ? mkAkt(S, co, { kind: 'corr', period: m, date: S.today, cur: C.cur, lines })
    : null;
};

export const holdOf = (S: RoadState, co: RoadCompany): number => {
  if (!co.activated) return 0;
  const months = [...openM(co, S.today.slice(0, 7)), S.today.slice(0, 7)];
  return r2(
    months.reduce((a, m) => {
      const C = calcMonth(co, m);
      return a + (C && !co.closed.includes(m) ? cvt(S, C.top, C.cur, co.cur) : 0);
    }, 0),
  );
};

export const freeOf = (S: RoadState, co: RoadCompany): number =>
  r2(Math.max(0, bal(co) - holdOf(S, co)));

export const outVat = (S: RoadState, co: RoadCompany): number => {
  const p = [...S.pays].reverse().find((x) => x.co === co.id && !x.void);
  const inv = p && S.invs.find((x) => x.id === p.inv);
  return inv ? inv.vat || 0 : 0;
};

export const payOut = (S: RoadState, co: RoadCompany, net: number, why: string): RoadPayout => {
  S.outs = S.outs || [];
  const vat = outVat(S, co);
  const n = (S.seq.out = (S.seq.out || 0) + 1);
  const o: RoadPayout = {
    id: `o${n}`,
    no: `UL-Q-${S.today.slice(0, 4)}-${String(n).padStart(3, '0')}`,
    co: co.id,
    date: S.today,
    cur: co.cur,
    net: r2(net),
    vat,
    total: gross(net, vat),
    why,
  };
  S.outs.push(o);
  addL(S, co, S.today, 'payout', -o.net, `Qaytarma ${o.no} — ${why}`, o.id);
  return o;
};

export const tickCurrencies = (S: RoadState): void => {
  for (const co of S.cos) {
    for (const t of co.tariffs) {
      if (t.from > S.today || t.from <= (co.curFrom || '')) continue;
      co.curFrom = t.from;
      if (t.cur === co.cur) continue;
      for (const m of openM(co, t.from.slice(0, 7))) closeMonth(S, co, m);
      const oldCur = co.cur;
      const b = bal(co);
      if (b) {
        co.ledger.push({
          id: `L${++S.seq.led}`,
          date: t.from,
          type: 'conv',
          amt: -b,
          cur: oldCur,
          note: `${oldCur} → ${t.cur}`,
          ref: '',
        });
      }
      co.cur = t.cur;
      if (b) addL(S, co, t.from, 'conv', b, `${oldCur} → ${t.cur}`, '', oldCur);
      co.limit = cvt(S, co.limit || 0, oldCur, t.cur);
      addRoadAudit(S, `Valyuta dəyişdi: ${co.name} — balans ${money(b, oldCur)} → ${money(bal(co), co.cur)}`);
    }
  }
};

export const driverExpiringDocs = (S: RoadState, d: RoadDriver): RoadDriverDoc[] =>
  d.docs.filter((x) => x.until && x.until < addD(S.today, 30) && x.st !== 'rej');

export const driverPendingChecks = (d: RoadDriver): number =>
  d.docs.filter((x) => x.st === 'chk').length + (d.car && d.car.st === 'chk' ? 1 : 0);

export const actAktOf = (S: RoadState, co?: RoadCompany): RoadAkt | undefined =>
  co ? S.akts.find((k) => k.co === co.id && k.kind === 'act') : undefined;

export const INVITE_TEXTS: Record<'az' | 'en' | 'ru', (c: RoadCompany) => string> = {
  az: (c) =>
    `Salam! ${c.name} üçün UYOL Logistics hesabı hazırdır. Linki açıb parolunuzu təyin edin: [giriş linki]. Daxil olandan sonra «Balans» bölməsində balansı artırın — razılaşdırılan bölmələr dərhal açılacaq. Link 72 saat işləyir.`,
  en: (c) =>
    `Hello! The UYOL Logistics account for ${c.name} is ready. Open the link and set your password: [sign-in link]. After signing in, top up your balance in the “Balance” section and the agreed sections will open right away. The link works for 72 hours.`,
  ru: (c) =>
    `Здравствуйте! Аккаунт UYOL Logistics для компании ${c.name} готов. Откройте ссылку и задайте пароль: [ссылка для входа]. После входа пополните баланс в разделе «Баланс» — согласованные разделы сразу откроются. Ссылка действует 72 часа.`,
};

export const inviteLangForCompany = (S: RoadState, c: RoadCompany): 'az' | 'en' | 'ru' => {
  const a = S.apps.find((x) => x.coId === c.id);
  const last = lgOf(a?.lang, c.country).split('+').pop();
  return (last === 'en' || last === 'ru' ? last : 'az');
};

/* ---------- Seed Data ---------- */
export function createSeedRoadState(): RoadState {
  let x = 7;
  const rnd = () => ((x = (x * 16807) % 2147483647) / 2147483647);

  let today = ds(new Date());
  if (today < '2026-12-22') today = '2026-12-22';

  const S: RoadState = {
    today,
    seq: { inv: 0, trip: 0, co: 0, pay: 0, led: 0, akt: 0, out: 0, ctr: 4, app: 0 },
    rates: { AZN: 1, USD: 1.7, EUR: 1.78, RUB: 0.0215, TRY: 0.048, CNY: 0.233 },
    rateDate: '2026-12-18',
    std: {
      AZN: { act: 500, trip: 20, min: 100, due: 5 },
      USD: { act: 300, trip: 12, min: 60, due: 5 },
      EUR: { act: 280, trip: 11, min: 55, due: 5 },
      RUB: { act: 25000, trip: 930, min: 5000, due: 5 },
      TRY: { act: 10000, trip: 415, min: 2000, due: 5 },
      CNY: { act: 2100, trip: 86, min: 420, due: 5 },
    },
    cos: [],
    invs: [],
    pays: [],
    akts: [],
    outs: [],
    audit: [],
    op: {
      name: 'UYOL MMC',
      voen: '1400000001',
      addr: 'Bakı şəhəri, Nərimanov rayonu',
      dir: 'Direktor',
      bank: 'Kapital Bank ASC',
      code: '200000',
      swift: 'AIIBAZ2X',
      iban: 'AZ00AIIB00000000000000000000',
      email: 'billing@uyol.app',
      nameEn: 'UYOL LLC',
      addrEn: 'Baku, Azerbaijan',
      bankEn: 'Kapital Bank OJSC',
      vat: true,
      vatR: 18,
      card: true,
      cardCur: ['AZN'],
    },
    drivers: [],
    esim: [
      { id: 'e1', n: 'Qafqaz + Türkiyə', gb: 10, days: 30, cost: 9, price: 12, on: true },
      { id: 'e2', n: 'Rusiya + Qazaxıstan', gb: 10, days: 30, cost: 11, price: 15, on: true },
      { id: 'e3', n: 'Avropa (35 ölkə)', gb: 20, days: 30, cost: 16, price: 22, on: true },
      { id: 'e4', n: 'Mərkəzi Asiya', gb: 5, days: 15, cost: 6, price: 9, on: true },
    ],
    vpn: [
      { n: 'Azərbaycan', a: true, m: 'vpn', note: '' },
      { n: 'Gürcüstan', a: true, m: 'vpn', note: '' },
      { n: 'Türkiyə', a: true, m: 'vpn', note: '' },
      { n: 'Qazaxıstan', a: true, m: 'vpn', note: '' },
      { n: 'Özbəkistan', a: true, m: 'vpn', note: '' },
      { n: 'Almaniya', a: true, m: 'vpn', note: '' },
      { n: 'Polşa', a: true, m: 'vpn', note: '' },
      { n: 'Rusiya', a: true, m: 'local', note: '' },
      { n: 'İran', a: false, m: 'off', note: '' },
      { n: 'Çin', a: true, m: 'roam', note: '' },
      { n: 'Türkmənistan', a: false, m: 'off', note: '' },
      { n: 'Belarus', a: false, m: 'off', note: '' },
    ],
    vpnNote:
      'Çin və Rusiyada sərbəst VPN qanunla məhdudlaşdırılıb. Çin üçün rouminq e-SIM (trafik ölkədən kənarda çıxır) VPN-siz işləyir; Rusiya üçün lokal provayderlə müqavilə planlaşdırılır. Siyahını hüquqşünas təsdiqləməlidir.',
    apps: [],
    dist: {
      android: 'https://logistics.uyol.app/app/android',
      ios: 'https://testflight.apple.com/join/[KOD]',
      ver: '1.0.3',
      sms: '{şirkət} sizi UYOL Driver tətbiqinə dəvət edir. Yükləyin: {link}',
    },
  };

  const mkCo = (
    name: string,
    voen: string,
    country: string,
    contact: string,
    email: string,
    cur: RoadCurrency,
    created: string,
    t: { act: number; trip: number; min: number; due: number },
    limit: number,
    months: ([string, number] | [string, number, number])[],
    mods: string[],
  ): RoadCompany => {
    const id = `co${++S.seq.co}`;
    const c: RoadCompany = {
      id,
      name,
      voen,
      country,
      contact,
      email,
      phone: `+994 50 000 00 0${S.seq.co}`,
      cur,
      created,
      activated: null,
      stop: false,
      stops: [],
      limit,
      ledger: [],
      closed: [],
      mods: Object.fromEntries(Object.keys(ROAD_MODULES).map((k) => [k, mods.includes(k)])),
      tariffs: [{ from: created, cur, ...t }],
      trips: [],
    };
    for (const item of months) {
      const m = item[0];
      const n = item[1];
      const d0 = item[2] || 1;
      for (let i = 0; i < n; i++) {
        const maxD = Math.min(dim(m), m === '2026-12' ? 21 : dim(m));
        const d = d0 + Math.floor(rnd() * Math.max(1, maxD - d0 + 1));
        c.trips.push({
          id: `R${++S.seq.trip}`,
          at: `${m}-${pad(d)}T${pad(8 + Math.floor(rnd() * 10))}:${pad(Math.floor(rnd() * 60))}`,
          price: t.trip,
          cur,
          del: null,
        });
      }
    }
    S.cos.push(c);
    return c;
  };

  const a = mkCo('ELVİN-R Group', '1234567891', 'Azərbaycan', 'Bahəddin bəy', 'info@elvinr.az', 'AZN', '2026-09-25', { act: 500, trip: 20, min: 100, due: 5 }, 0, [['2026-09', 1, 28], ['2026-10', 14], ['2026-11', 32], ['2026-12', 11]], Object.keys(ROAD_MODULES));
  const b = mkCo('Demo Cargo MMC', '1700000001', 'Azərbaycan', 'Rauf Məmmədov', 'ops@democargo.az', 'AZN', '2026-08-01', { act: 500, trip: 20, min: 150, due: 5 }, 0, [['2026-08', 20, 3], ['2026-09', 18], ['2026-10', 22], ['2026-11', 12], ['2026-12', 6]], ['tir', 'avto']);
  const c = mkCo('Caspian Demo Freight LLC', 'KZ-880011', 'Qazaxıstan', 'Aliya N.', 'hello@caspiandemo.kz', 'USD', '2026-11-18', { act: 300, trip: 12, min: 80, due: 5 }, 200, [['2026-11', 9, 20], ['2026-12', 15]], ['drv', 'tir']);
  const d = mkCo('Volga Demo Logistik OOO', 'RU-7700123', 'Rusiya', 'Sergey P.', 'office@volgademo.ru', 'RUB', '2026-09-28', { act: 25000, trip: 930, min: 9000, due: 5 }, 0, [['2026-10', 25], ['2026-11', 18], ['2026-12', 9]], ['drv', 'tir', 'gomruk']);
  const e = mkCo('Anadolu Test Taşımacılık', 'TR-4410099', 'Türkiyə', 'Mehmet Y.', 'info@anadolutest.com.tr', 'TRY', '2026-12-15', { act: 15000, trip: 415, min: 3000, due: 5 }, 0, [], ['drv']);

  const top = (co: RoadCompany, amt: number, date: string) => {
    const inv = mkAvans(S, co, amt, date);
    payIn(S, inv, inv.total, co.cur, 1, date, '');
  };

  const T: [RoadCompany, [number, string][]][] = [
    [a, [[1500, '2026-09-28'], [600, '2026-11-05'], [600, '2026-12-02']]],
    [b, [[1500, '2026-08-03'], [500, '2026-10-01'], [70, '2026-11-28']]],
    [c, [[340, '2026-11-20']]],
    [d, [[30000, '2026-10-01'], [14000, '2026-10-20'], [9000, '2026-12-01']]],
  ];

  for (const [co, tops] of T) {
    top(co, tops[0][0], tops[0][1]);
    const ev: { t: string; f: () => void }[] = [
      ...tops.slice(1).map(([amt, dt]) => ({ t: `${dt}T00:00`, f: () => top(co, amt, dt) })),
      ...co.trips
        .filter((tr) => co.activated && tr.at >= co.activated)
        .map((tr) => ({
          t: tr.at,
          f: () => {
            tr.charged = true;
            addL(S, co, tr.at.slice(0, 10), 'trip', -tr.price, `Reys ${tr.id}`, tr.id);
          },
        })),
    ];
    if (co.activated) {
      for (let m = co.activated.slice(0, 7); m < '2026-12'; m = mAdd(m, 1)) {
        const mm = m;
        ev.push({ t: `${mAdd(mm, 1)}-01T00:01`, f: () => closeMonth(S, co, mm) });
      }
    }
    ev.sort((x1, y1) => x1.t.localeCompare(y1.t)).forEach((v) => v.f());
  }
  mkAvans(S, e, 18000, '2026-12-15');

  const coIdByPrefix = (prefix: string) => S.cos.find((co) => co.name.startsWith(prefix))?.id;
  S.drivers = [
    {
      id: 'd1', name: 'Rəşad Quliyev', phone: '+994 50 111 22 33', type: 'both',
      cos: [coIdByPrefix('ELVİN-R')].filter(Boolean) as string[], st: 'bos', loc: 'Bakı, Binəqədi', seen: '10:58',
      docs: [
        { n: 'Pasport', until: '2031-05-01', st: 'ok' },
        { n: 'Sürücülük vəsiqəsi (C, CE)', until: '2029-03-10', st: 'ok' },
        { n: 'Viza — Rusiya', until: '2027-01-02', st: 'ok' },
        { n: 'Taxoqraf kartı', until: '2028-02-01', st: 'ok' },
        { n: 'CPC', until: '2030-06-01', st: 'chk' },
      ],
      car: { plate: '10-RQ-482', model: 'DAF XF 480 · tent 90 m³', st: 'chk' },
      esim: { plan: 'Qafqaz + Türkiyə 10 GB', left: '3,2 GB', until: '2027-01-08' },
      blocked: false, app: '1.0.3', joined: '2026-12-01',
    },
    {
      id: 'd2', name: 'Elçin Məmmədov', phone: '+994 55 222 33 44', type: 'isci',
      cos: [coIdByPrefix('ELVİN-R')].filter(Boolean) as string[], st: 'reys', loc: 'Gürcüstan, Lars', seen: '10:41',
      docs: [
        { n: 'Pasport', until: '2029-11-20', st: 'ok' },
        { n: 'Sürücülük vəsiqəsi (C, CE)', until: '2027-04-02', st: 'ok' },
        { n: 'Viza — Rusiya', until: '2026-12-28', st: 'ok' },
        { n: 'Taxoqraf kartı', until: '2027-09-01', st: 'ok' },
      ],
      car: null,
      esim: { plan: 'Rusiya + Qazaxıstan 10 GB', left: '7,9 GB', until: '2027-01-15' },
      blocked: false, app: '1.0.3', joined: '2026-12-01',
    },
    {
      id: 'd3', name: 'Vüqar Əliyev', phone: '+994 70 333 44 55', type: 'musteqil',
      cos: [], st: 'bos', loc: 'Sumqayıt', seen: '09:12',
      docs: [
        { n: 'Pasport', until: '2030-02-14', st: 'ok' },
        { n: 'Sürücülük vəsiqəsi (C, CE)', until: '2028-08-30', st: 'chk' },
        { n: 'ADR şəhadətnaməsi', until: '2027-05-05', st: 'chk' },
      ],
      car: { plate: '90-VA-713', model: 'MAN TGX · refrijerator 82 m³', st: 'chk' },
      esim: null,
      blocked: false, app: '1.0.3', joined: '2026-12-01',
    },
    {
      id: 'd4', name: 'Aleksey Smirnov', phone: '+7 916 000 11 22', type: 'musteqil',
      cos: [coIdByPrefix('Volga')].filter(Boolean) as string[], st: 'reys', loc: 'Rusiya, Mahaçqala', seen: '10:05',
      docs: [
        { n: 'Pasport', until: '2032-01-01', st: 'ok' },
        { n: 'Sürücülük vəsiqəsi (C, CE)', until: '2029-01-01', st: 'ok' },
        { n: 'Taxoqraf kartı', until: '2026-12-30', st: 'ok' },
      ],
      car: { plate: 'A123BC 77', model: 'Scania R450 · tent', st: 'ok' },
      esim: null,
      blocked: false, app: '1.0.3', joined: '2026-12-01',
    },
    {
      id: 'd5', name: 'Murad Həsənov', phone: '+994 51 444 55 66', type: 'isci',
      cos: [coIdByPrefix('Demo Cargo')].filter(Boolean) as string[], st: 'off', loc: 'Bakı', seen: 'dünən 19:30',
      docs: [
        { n: 'Pasport', until: '2031-07-07', st: 'ok' },
        { n: 'Sürücülük vəsiqəsi (C, CE)', until: '2026-12-24', st: 'ok' },
      ],
      car: null,
      esim: null,
      blocked: false, app: '1.0.3', joined: '2026-12-01',
    },
    {
      id: 'd6', name: 'Nurlan Ospanov', phone: '+7 701 555 66 77', type: 'musteqil',
      cos: [coIdByPrefix('Caspian')].filter(Boolean) as string[], st: 'ist', loc: 'Qazaxıstan, Aktau', seen: '08:20',
      docs: [
        { n: 'Pasport', until: '2030-10-10', st: 'ok' },
        { n: 'Sürücülük vəsiqəsi (C, CE)', until: '2028-12-12', st: 'ok' },
        { n: 'Viza — Rusiya', until: '', st: 'no' },
      ],
      car: { plate: '123ABC02', model: 'Volvo FH · tent', st: 'ok' },
      esim: { plan: 'Mərkəzi Asiya 5 GB', left: '0,4 GB', until: '2026-12-25' },
      blocked: false, app: '1.0.3', joined: '2026-12-01',
    },
  ];

  S.apps = [
    { id: 'a1', email: 'info@nord-trans.az', phone: '+994 50 700 10 20', trips: 40, lang: 'AZ', at: '2026-12-21', st: 'new', due: addBiz('2026-12-21', 2), note: '' },
    { id: 'a2', email: 'logistics@silkway.kz', phone: '+7 701 300 40 50', trips: 120, lang: 'RU', at: '2026-12-17', st: 'new', due: addBiz('2026-12-17', 2), note: '' },
    {
      id: 'a3', email: 'ops@karadeniz-lojistik.com.tr', phone: '+90 532 000 11 22', trips: 25, lang: 'TR', at: '2026-12-15', st: 'offer', due: addBiz('2026-12-15', 2), note: '',
      offer: { cur: 'TRY', act: 12000, trip: 415, min: 2500, due: 10 },
      legal: { name: 'Karadeniz Lojistik A.Ş.', voen: 'TR-6100223', addr: 'Trabzon, Türkiyə', dir: 'Ahmet K.', country: 'Türkiyə' },
    },
    {
      id: 'a4', email: 'office@absheron-cargo.az', phone: '+994 55 410 22 33', trips: 15, lang: 'AZ', at: '2026-12-10', st: 'sign', due: addBiz('2026-12-10', 2), note: '',
      offer: { cur: 'AZN', act: 400, trip: 20, min: 80, due: 10 },
      legal: { name: 'Abşeron Cargo MMC', voen: '1402345671', addr: 'Bakı, Xətai r.', dir: 'Kamran Ə.', country: 'Azərbaycan' },
      contract: { no: 'UL-M-2026-004', date: '2026-12-16' },
    },
  ];

  S.audit = [];
  addRoadAudit(S, 'UYOL Logistics SaaS nümunə bazası yaradıldı', 'Sistem');
  return S;
}

export function loadRoadState(): RoadState {
  try {
    const raw = localStorage.getItem(ROAD_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as RoadState;
      if (parsed && Array.isArray(parsed.cos) && parsed.op) {
        if (!parsed.outs) parsed.outs = [];
        tickCurrencies(parsed);
        return parsed;
      }
    }
  } catch {
    // ignore corrupt localStorage
  }
  const fresh = createSeedRoadState();
  saveRoadState(fresh);
  return fresh;
}

export function saveRoadState(S: RoadState): void {
  try {
    localStorage.setItem(ROAD_STORAGE_KEY, JSON.stringify(S));
  } catch {
    // ignore quota error
  }
}

export function cloneRoadState(S: RoadState): RoadState {
  return JSON.parse(JSON.stringify(S)) as RoadState;
}
