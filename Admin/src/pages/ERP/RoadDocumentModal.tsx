import React, { useRef, useState } from 'react';
import { Copy, Printer, X } from 'lucide-react';
import Button from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';
import {
  ROAD_DOC_LANGS,
  actAktOf,
  dmy,
  mNameL,
  money,
  r2,
  type RoadAkt,
  type RoadApplication,
  type RoadCompany,
  type RoadDocLang,
  type RoadInvoice,
  type RoadPayout,
  type RoadState,
} from '../../utils/roadBillingStore';

export type RoadDocSpec =
  | { kind: 'offer'; app: RoadApplication }
  | { kind: 'contract'; app: RoadApplication }
  | { kind: 'appAkt'; app: RoadApplication }
  | { kind: 'inv'; inv: RoadInvoice }
  | { kind: 'akt'; akt: RoadAkt }
  | { kind: 'out'; out: RoadPayout };

interface RoadDocumentModalProps {
  state: RoadState;
  doc: RoadDocSpec;
  initialLang?: RoadDocLang;
  onClose: () => void;
}

type SingleLang = 'az' | 'en' | 'ru';

const lineTranslate = (x: string, l: SingleLang): string => {
  if (l === 'az') return x;
  const en = l === 'en';
  if (/^Birdəfəlik/.test(x)) return en ? 'One-time activation fee' : 'Разовая плата за активацию';
  if (/^Balansın artırılması/.test(x)) return en ? 'Balance top-up (advance payment)' : 'Пополнение баланса (авансовый платёж)';
  const mTrip = /^Reys haqqı: (\d+)/.exec(x);
  if (mTrip) return en ? `Trip fees: ${mTrip[1]} trip${mTrip[1] === '1' ? '' : 's'}` : `Плата за рейсы: ${mTrip[1]}`;
  const mDel = /^Reys (\S+) 24 saat/.exec(x);
  if (mDel) return en ? `Trip ${mDel[1]} deleted within 24 hours` : `Рейс ${mDel[1]} удалён в течение 24 часов`;
  if (/^(Aylıq m|M)inimuma tamamlama/.test(x)) {
    const d = /(\d+)\/(\d+) gün/.exec(x);
    return (
      (en ? 'Top-up to monthly minimum' : 'Доплата до месячного минимума') +
      (d ? ` (${d[1]}/${d[2]} ${en ? 'days' : 'дней'})` : '') +
      (/düzəliş/.test(x) ? (en ? ' (correction)' : ' (корректировка)') : '')
    );
  }
  return x;
};

function getDict(S: RoadState, l: SingleLang) {
  const vatR = S.op.vatR || 18;
  if (l === 'en') {
    return {
      offer: 'Commercial offer',
      contract: 'Service agreement (SaaS)',
      akt: 'Certificate of services rendered',
      corr: 'Correction certificate',
      inv: 'Advance payment invoice',
      out: 'Balance refund',
      exec: 'Provider',
      cust: 'Customer',
      tax: 'Tax ID',
      reg: 'Tax / registration ID',
      acc: 'Account',
      code: 'code',
      dir: 'Director',
      noReq: 'Customer details have not been entered.',
      fee: 'One-time activation fee',
      trip: 'Per trip (each truck is a separate trip)',
      min: 'Monthly minimum',
      how: 'Payment terms',
      pre: 'prepaid balance (advance)',
      vat: 'VAT',
      total: 'Total',
      net: 'Amount excl. VAT',
      per: 'Period',
      due: 'Due date',
      purp: (n: string) => `Payment reference: payment under invoice ${n}`,
      ctr: 'Agreement',
      why: 'Reason',
      unsigned: '(not signed)',
      sign: 'Signature, stamp',
      vt: S.op.vat
        ? `Prices exclude VAT; ${vatR} % VAT is added for residents of Azerbaijan.`
        : 'The Provider is not registered for VAT.',
      o1: (n: number) => `Dear partner, thank you for your interest in the UYOL Logistics platform. Our offer for approximately ${n} trips per month:`,
      o2: (n: number, m: string) => `Estimated monthly payment at ${n} trips: ${m}. Trip fees are deducted from the balance when a trip is created; if they total less than the minimum for the month, the difference is deducted at month end.`,
      o3: 'If an order uses several trucks, each truck counts as a separate trip.',
      o4: 'This offer is valid for 30 days.',
      c0: (a: string, b: string) => `${a} (the “Provider”) and ${b} (the “Customer”) have agreed as follows:`,
      cl: (o: { act: number; trip: number; min: number; cur: string }, vt: string) => [
        ['Subject.', 'The Provider grants the Customer the right to use the UYOL Logistics platform (web and driver app).'],
        ['Price.', `Activation fee ${money(o.act, o.cur)}; each trip ${money(o.trip, o.cur)}; monthly minimum ${money(o.min, o.cur)}. Currency: ${o.cur}. ${vt} Each truck counts as a separate trip: an order with two trucks is two trips. A trip deleted within 24 hours is free of charge. Suspended days do not accrue monthly minimum.`],
        ['Payment terms.', 'The service is provided on a prepaid basis (advance balance). The Customer tops up its balance by bank card or bank transfer against invoice; the activation fee is deducted from the first payment and the agreed modules open.'],
        ['Deductions.', 'The trip fee is deducted when a trip is created; any shortfall against the monthly minimum is deducted at month end. A certificate of services rendered is issued at month end.'],
        ['Refund of balance.', 'On termination of the agreement, the unused balance is refunded to the Customer.'],
        ['Data.', 'The Customer’s data is the Customer’s property; the Provider does not disclose it to third parties.'],
        ['Term.', 'Valid for 1 year and renews automatically; either party may terminate on 30 days’ written notice.'],
      ],
      a1: (a: string, b: string) => `${a} has rendered the following services in full to ${b} on the UYOL Logistics platform. The parties have no claims against each other.`,
      a2: 'This certificate amends the amount of the earlier monthly certificate.',
      q1: (a: string, b: string) => `${a} refunds the unused advance balance to ${b}.`,
      q2: 'Deducted from balance',
      q3: 'Transferred to the company’s account',
    };
  }
  if (l === 'ru') {
    return {
      offer: 'Коммерческое предложение',
      contract: 'Договор оказания услуг (SaaS)',
      akt: 'Акт оказанных услуг',
      corr: 'Корректировочный акт',
      inv: 'Счёт на авансовый платёж',
      out: 'Возврат баланса',
      exec: 'Исполнитель',
      cust: 'Заказчик',
      tax: 'ИНН (VÖEN)',
      reg: 'ИНН / рег. номер',
      acc: 'Счёт',
      code: 'код',
      dir: 'Директор',
      noReq: 'Реквизиты клиента не заполнены.',
      fee: 'Разовая плата за активацию',
      trip: 'За каждый рейс (каждая машина — отдельный рейс)',
      min: 'Минимальный платёж в месяц',
      how: 'Порядок оплаты',
      pre: 'предоплаченный баланс (аванс)',
      vat: 'НДС',
      total: 'Итого',
      net: 'Сумма без НДС',
      per: 'Период',
      due: 'Срок оплаты',
      purp: (n: string) => `Назначение платежа: оплата по счёту ${n}`,
      ctr: 'Договор',
      why: 'Причина',
      unsigned: '(не подписан)',
      sign: 'Подпись, печать',
      vt: S.op.vat
        ? `Цены указаны без НДС; для резидентов Азербайджана добавляется НДС ${vatR} %.`
        : 'Исполнитель не является плательщиком НДС.',
      o1: (n: number) => `Уважаемый партнёр, благодарим за интерес к платформе UYOL Logistics. Наше предложение примерно на ${n} рейсов в месяц:`,
      o2: (n: number, m: string) => `Ориентировочный платёж в месяц при ${n} рейсах: ${m}. Плата за рейс списывается с баланса при создании рейса; если за месяц сумма меньше минимума, разница списывается в конце месяца.`,
      o3: 'Если в заказе несколько машин, каждая машина считается отдельным рейсом.',
      o4: 'Предложение действительно 30 дней.',
      c0: (a: string, b: string) => `${a} («Исполнитель») и ${b} («Заказчик») договорились о следующем:`,
      cl: (o: { act: number; trip: number; min: number; cur: string }, vt: string) => [
        ['Предмет.', 'Исполнитель предоставляет Заказчику право пользования платформой UYOL Logistics (веб-версия и приложение водителя).'],
        ['Цена.', `Плата за активацию ${money(o.act, o.cur)}; каждый рейс ${money(o.trip, o.cur)}; минимальный платёж в месяц ${money(o.min, o.cur)}. Валюта: ${o.cur}. ${vt} Каждая машина считается отдельным рейсом. Рейс, удалённый в течение 24 часов, не оплачивается. За дни приостановки минимум не начисляется.`],
        ['Порядок оплаты.', 'Услуга оказывается на условиях предоплаты (авансовый баланс). Из первого платежа удерживается плата за активацию, и согласованные разделы открываются.'],
        ['Списания.', 'Плата за рейс списывается с баланса при создании рейса; недостающая до минимума сумма списывается в конце месяца. В конце месяца выдаётся акт оказанных услуг.'],
        ['Возврат баланса.', 'При расторжении договора неиспользованный баланс возвращается Заказчику.'],
        ['Данные.', 'Данные Заказчика являются его собственностью; Исполнитель не передаёт их третьим лицам.'],
        ['Срок.', 'Договор действует 1 год и продлевается автоматически; расторжение — с письменным уведомлением за 30 дней.'],
      ],
      a1: (a: string, b: string) => `Исполнитель ${a} в полном объёме оказал компании ${b} следующие услуги на платформе UYOL Logistics. Стороны претензий друг к другу не имеют.`,
      a2: 'Настоящий акт изменяет сумму ранее выданного месячного акта.',
      q1: (a: string, b: string) => `${a} возвращает неиспользованный авансовый баланс компании ${b}.`,
      q2: 'Списано с баланса',
      q3: 'Перечислено на счёт компании',
    };
  }
  return {
    offer: 'Kommersiya təklifi',
    contract: 'Xidmət müqaviləsi (SaaS)',
    akt: 'Təhvil-təslim aktı',
    corr: 'Düzəliş aktı',
    inv: 'Avans hesab-fakturası',
    out: 'Balansın qaytarılması',
    exec: 'İcraçı',
    cust: 'Sifarişçi',
    tax: 'VÖEN',
    reg: 'VÖEN / qeydiyyat',
    acc: 'Hesab',
    code: 'kod',
    dir: 'Direktor',
    noReq: 'Müştərinin rekvizitləri daxil edilməyib.',
    fee: 'Birdəfəlik aktivləşdirmə haqqı',
    trip: 'Hər reys üçün (hər maşın ayrıca reysdir)',
    min: 'Aylıq minimum ödəniş',
    how: 'Ödəniş qaydası',
    pre: 'əvvəlcədən balans (avans)',
    vat: 'ƏDV',
    total: 'Yekun',
    net: 'ƏDV-siz məbləğ',
    per: 'Dövr',
    due: 'Ödəmə müddəti',
    purp: (n: string) => `Ödənişin təyinatı: ${n} hesab-fakturası üzrə ödəniş`,
    ctr: 'Müqavilə',
    why: 'Səbəb',
    unsigned: '(imzalanmayıb)',
    sign: 'İmza, möhür',
    vt: S.op.vat
      ? `Qiymətlər ƏDV-sizdir; Azərbaycan rezidentlərinə ${vatR} % ƏDV əlavə olunur.`
      : 'İcraçı ƏDV ödəyicisi deyil.',
    o1: (n: number) => `Hörmətli tərəfdaş, UYOL Logistics platformasına müraciətiniz üçün təşəkkür edirik. Ayda təxminən ${n} reys üçün təklifimiz:`,
    o2: (n: number, m: string) => `Ayda ${n} reysdə təxmini aylıq ödəniş: ${m}. Reys haqları balansdan reys yarananda çıxılır; ay ərzində minimumdan az olarsa, fərq ay sonunda balansdan tutulur.`,
    o3: 'Bir sifarişdə bir neçə maşın olanda hər maşın ayrıca reys sayılır.',
    o4: 'Təklif 30 gün qüvvədədir.',
    c0: (a: string, b: string) => `${a} («İcraçı») və ${b} («Sifarişçi») aşağıdakılar barədə razılığa gəldilər:`,
    cl: (o: { act: number; trip: number; min: number; cur: string }, vt: string) => [
      ['Predmet.', 'İcraçı Sifarişçiyə UYOL Logistics platformasından (veb və sürücü tətbiqi) istifadə hüququ verir.'],
      ['Qiymət.', `Aktivləşdirmə haqqı ${money(o.act, o.cur)}; hər reys ${money(o.trip, o.cur)}; aylıq minimum ${money(o.min, o.cur)}. Valyuta: ${o.cur}. ${vt} Hər maşın ayrıca reys sayılır. 24 saat ərzində silinən reys ödənişsizdir. Dayandırılan günlərə aylıq minimum hesablanmır.`],
      ['Ödəniş qaydası.', 'Xidmət əvvəlcədən ödəniş (avans balansı) əsasında göstərilir. İlk ödənişdən aktivləşdirmə haqqı tutulur və razılaşdırılan bölmələr açılır.'],
      ['Tutulmalar.', 'Reys haqqı reys yaradılanda balansdan tutulur; aylıq minimuma çatmayan fərq ay sonunda tutulur. Hər ayın sonunda akt verilir.'],
      ['Balansın qaytarılması.', 'Müqavilə xitam edildikdə istifadə olunmamış balans Sifarişçiyə qaytarılır.'],
      ['Məlumat.', 'Sifarişçinin məlumatı onun mülkiyyətidir; İcraçı onu üçüncü tərəfə vermir.'],
      ['Müddət.', 'Müqavilə 1 il qüvvədədir və avtomatik uzanır; tərəflər 30 gün əvvəl yazılı bildirişlə xitam verə bilər.'],
    ],
    a1: (a: string, b: string) => `${a} ${b} üçün UYOL Logistics platformasında aşağıdakı xidmətləri tam həcmdə göstərmişdir. Tərəflərin bir-birinə iddiası yoxdur.`,
    a2: 'Bu akt əvvəlki aylıq aktın məbləğini dəyişir.',
    q1: (a: string, b: string) => `${a} istifadə olunmamış avans balansını ${b} şirkətinə qaytarır.`,
    q2: 'Balansdan çıxılan',
    q3: 'Şirkətin hesabına köçürülən',
  };
}

export const RoadDocumentModal: React.FC<RoadDocumentModalProps> = ({
  state,
  doc,
  initialLang = 'az',
  onClose,
}) => {
  const { toast } = useToast();
  const [lang, setLang] = useState<RoadDocLang>(initialLang);
  const bodyRef = useRef<HTMLDivElement>(null);

  const coLegal = (c?: RoadCompany) => {
    if (!c) return undefined;
    const fromApp = state.apps.find((a) => a.coId === c.id && a.legal)?.legal;
    return fromApp || { name: c.name, voen: c.voen, addr: c.country, dir: c.contact };
  };

  const renderOpBlock = (l: SingleLang) => {
    const D = getDict(state, l);
    const o = state.op;
    const name = l !== 'az' && o.nameEn ? o.nameEn : o.name;
    const addr = l !== 'az' && o.addrEn ? o.addrEn : o.addr;
    const bank = l !== 'az' && o.bankEn ? o.bankEn : o.bank;
    return (
      <p className="text-xs leading-relaxed">
        <strong>{name}</strong>
        <br />
        {D.tax} {o.voen} · {addr}
        <br />
        {bank}, {D.code} {o.code}, SWIFT {o.swift}
        <br />
        {D.acc}: {o.iban}
      </p>
    );
  };

  const renderParties = (legal: { name: string; voen: string; addr?: string; dir?: string } | undefined, l: SingleLang) => {
    const D = getDict(state, l);
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#E6E6E6] dark:border-[#333333]">
        <div>
          <p className="text-[11px] uppercase text-[#737373] mb-1">{D.exec}</p>
          {renderOpBlock(l)}
          <p className="mt-6 text-xs text-[#666666]">____________ {D.sign}</p>
        </div>
        <div>
          <p className="text-[11px] uppercase text-[#737373] mb-1">{D.cust}</p>
          {legal ? (
            <p className="text-xs leading-relaxed">
              <strong>{legal.name}</strong>
              <br />
              {D.reg} {legal.voen}
              {legal.addr ? ` · ${legal.addr}` : ''}
              <br />
              {D.dir}: {legal.dir || '____________'}
            </p>
          ) : (
            <p className="text-xs text-[#737373]">{D.noReq}</p>
          )}
          <p className="mt-6 text-xs text-[#666666]">____________ {D.sign}</p>
        </div>
      </div>
    );
  };

  const renderSingleDoc = (l: SingleLang) => {
    const D = getDict(state, l);
    const opName = l !== 'az' && state.op.nameEn ? state.op.nameEn : state.op.name;

    if (doc.kind === 'offer' && doc.app.offer) {
      const o = doc.app.offer;
      return (
        <div className="space-y-3 text-sm">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E6E6E6] dark:border-[#333333]">
            <h4 className="text-base font-bold">{D.offer}</h4>
            <span className="text-xs font-mono text-[#737373]">
              № KT-{doc.app.id.toUpperCase()} · {dmy(doc.app.offerDate || state.today)}
            </span>
          </div>
          <p className="text-xs leading-relaxed">{D.o1(doc.app.trips)}</p>
          <div className="grid grid-cols-2 gap-y-1.5 text-xs p-3.5 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E]">
            <span>{D.fee}</span><strong className="text-right">{money(o.act, o.cur)}</strong>
            <span>{D.trip}</span><strong className="text-right">{money(o.trip, o.cur)}</strong>
            <span>{D.min}</span><strong className="text-right">{money(o.min, o.cur)}</strong>
            <span>{D.how}</span><strong className="text-right">{D.pre}</strong>
          </div>
          <p className="text-xs leading-relaxed">{D.o2(doc.app.trips, money(Math.max(doc.app.trips * o.trip, o.min), o.cur))}</p>
          <p className="text-xs">{D.o3}</p>
          <p className="text-[11px] text-[#737373]">{D.o4} {D.vt}</p>
        </div>
      );
    }

    if (doc.kind === 'contract' && doc.app.offer) {
      const o = doc.app.offer;
      const ctr = doc.app.contract || { no: D.unsigned, date: state.today };
      return (
        <div className="space-y-3 text-sm">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E6E6E6] dark:border-[#333333]">
            <h4 className="text-base font-bold">{D.contract}</h4>
            <span className="text-xs font-mono text-[#737373]">
              № {ctr.no} · {dmy(ctr.date)}
            </span>
          </div>
          <p className="text-xs">{D.c0(opName, doc.app.legal?.name || '[…]')}</p>
          <ol className="list-decimal pl-5 space-y-1.5 text-xs leading-relaxed">
            {D.cl(o, D.vt).map(([h, t], idx) => (
              <li key={idx}>
                <strong>{h}</strong> {t}
              </li>
            ))}
          </ol>
          {renderParties(doc.app.legal, l)}
        </div>
      );
    }

    if (doc.kind === 'inv') {
      const inv = doc.inv;
      const co = state.cos.find((c) => c.id === inv.co);
      return (
        <div className="space-y-3 text-sm">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E6E6E6] dark:border-[#333333]">
            <h4 className="text-base font-bold">{D.inv}</h4>
            <span className="text-xs font-mono text-[#737373]">
              № {inv.no} · {dmy(inv.issued)}
            </span>
          </div>
          {renderParties(coLegal(co), l)}
          <div className="grid grid-cols-2 gap-y-1.5 text-xs p-3.5 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E]">
            {inv.lines.map(([label, val], i) => (
              <React.Fragment key={i}>
                <span>{lineTranslate(label, l)}</span>
                <strong className="text-right">{money(val, inv.cur)}</strong>
              </React.Fragment>
            ))}
            <span>{D.vat} {inv.vat || 0} %</span>
            <strong className="text-right">{money(r2(inv.total - inv.net), inv.cur)}</strong>
            <span className="font-bold border-t border-[#D4D4D4] dark:border-[#444] pt-1.5">{D.total}</span>
            <strong className="text-right border-t border-[#D4D4D4] dark:border-[#444] pt-1.5">{money(inv.total, inv.cur)}</strong>
            <span>{D.due}</span>
            <strong className="text-right">{dmy(inv.due)}</strong>
          </div>
          <p className="text-xs font-medium">{D.purp(inv.no)}</p>
        </div>
      );
    }

    if (doc.kind === 'akt' || doc.kind === 'appAkt') {
      const akt =
        doc.kind === 'akt'
          ? doc.akt
          : actAktOf(state, state.cos.find((c) => c.id === doc.app.coId));
      if (!akt) return <p className="text-xs text-[#737373]">Akt tapılmadı.</p>;
      const co = state.cos.find((c) => c.id === akt.co);
      const ap = state.apps.find((a) => a.coId === akt.co && a.contract);
      const legal = coLegal(co);
      return (
        <div className="space-y-3 text-sm">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E6E6E6] dark:border-[#333333]">
            <h4 className="text-base font-bold">{akt.kind === 'corr' ? D.corr : D.akt}</h4>
            <span className="text-xs font-mono text-[#737373]">
              № {akt.no} · {dmy(akt.date)}
            </span>
          </div>
          <p className="text-xs leading-relaxed">
            {D.a1(opName, legal?.name || co?.name || '—')}
            {akt.kind === 'corr' ? ` ${D.a2}` : ''}
          </p>
          <div className="grid grid-cols-2 gap-y-1.5 text-xs p-3.5 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E]">
            {akt.kind !== 'act' && (
              <>
                <span>{D.per}</span>
                <strong className="text-right">{mNameL(akt.period, l)}</strong>
              </>
            )}
            {akt.lines.map(([label, val], i) => (
              <React.Fragment key={i}>
                <span>{lineTranslate(label, l)}</span>
                <strong className="text-right">{money(val, akt.cur)}</strong>
              </React.Fragment>
            ))}
            <span className="font-semibold pt-1 border-t border-[#D4D4D4] dark:border-[#444]">{D.net}</span>
            <strong className="text-right pt-1 border-t border-[#D4D4D4] dark:border-[#444]">{money(akt.net, akt.cur)}</strong>
            <span>{D.vat} {akt.vat || 0} %</span>
            <strong className="text-right">{money(r2(akt.total - akt.net), akt.cur)}</strong>
            <span className="font-bold pt-1 border-t border-[#D4D4D4] dark:border-[#444]">{D.total}</span>
            <strong className="text-right pt-1 border-t border-[#D4D4D4] dark:border-[#444]">{money(akt.total, akt.cur)}</strong>
            {ap?.contract && (
              <>
                <span>{D.ctr}</span>
                <strong className="text-right">{ap.contract.no}</strong>
              </>
            )}
          </div>
          {renderParties(legal, l)}
        </div>
      );
    }

    if (doc.kind === 'out') {
      const o = doc.out;
      const co = state.cos.find((c) => c.id === o.co);
      const legal = coLegal(co);
      return (
        <div className="space-y-3 text-sm">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E6E6E6] dark:border-[#333333]">
            <h4 className="text-base font-bold">{D.out}</h4>
            <span className="text-xs font-mono text-[#737373]">
              № {o.no} · {dmy(o.date)}
            </span>
          </div>
          <p className="text-xs">{D.q1(opName, legal?.name || co?.name || '—')}</p>
          <div className="grid grid-cols-2 gap-y-1.5 text-xs p-3.5 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E]">
            <span>{D.q2}</span><strong className="text-right">{money(o.net, o.cur)}</strong>
            {o.vat > 0 && (
              <>
                <span>{D.vat} {o.vat} %</span>
                <strong className="text-right">{money(r2(o.total - o.net), o.cur)}</strong>
              </>
            )}
            <span className="font-bold pt-1 border-t border-[#D4D4D4] dark:border-[#444]">{D.q3}</span>
            <strong className="text-right pt-1 border-t border-[#D4D4D4] dark:border-[#444]">{money(o.total, o.cur)}</strong>
            <span>{D.why}</span><strong className="text-right">{o.why}</strong>
          </div>
          {renderParties(legal, l)}
        </div>
      );
    }

    return null;
  };

  const langsToRender = lang.split('+') as SingleLang[];

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1E1E1E]/65 backdrop-blur-xs flex items-start justify-center p-4 sm:p-8 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[#FCFCFC] dark:bg-[#262626] text-[#333333] dark:text-[#F2F2F2] border border-[#E6E6E6] dark:border-[#333333] rounded-2xl max-w-3xl w-full p-6 space-y-5 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E6E6E6] dark:border-[#333333]">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Sənədin dili">
            {ROAD_DOC_LANGS.map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setLang(k)}
                className={`px-3 py-1.5 rounded-[8px] text-xs font-semibold transition-colors ${
                  lang === k
                    ? 'bg-[#DDF32C] text-[#1E1E1E]'
                    : 'bg-[#F2F2F7] dark:bg-[#1E1E1E] text-[#3A3A3A] dark:text-[#CCCCCC]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5 mr-1" />
              Çap / PDF
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(bodyRef.current?.innerText || '');
                  toast('success', 'Sənəd mətni kopyalandı');
                } catch {
                  toast('error', 'Kopyalamaq mümkün olmadı');
                }
              }}
            >
              <Copy className="h-3.5 w-3.5 mr-1" />
              Kopyala
            </Button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-[8px] hover:bg-[#F2F2F7] dark:hover:bg-[#333333]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div ref={bodyRef} className="space-y-6">
          {langsToRender.map((l, idx) => (
            <div key={l} lang={l} className={idx > 0 ? 'pt-6 border-t-2 border-dashed border-[#E6E6E6] dark:border-[#333333]' : ''}>
              {renderSingleDoc(l)}
            </div>
          ))}
        </div>

        <p className="text-[11px] text-[#737373]">
          Müqavilə şablonunu və tərcümələri hüquqşünas yoxlamalıdır.
        </p>
      </div>
    </div>
  );
};

export default RoadDocumentModal;
