import React, { useMemo, useState } from 'react';
import { RegionStatsItem } from '../../api/stats.api';
import { formatAzNumber } from '../../utils/analyticsFormat';
import { useTheme } from '../../context/ThemeContext';
import {
  AZ_DISTRICTS,
  AZERBAIJAN_OUTLINE_PATH,
  AZERBAIJAN_MAP_WIDTH,
  AZERBAIJAN_MAP_HEIGHT,
} from './azerbaijanGeoData';

export type RegionMetricKey =
  | 'users'
  | 'drivers'
  | 'outgoingTrips'
  | 'incomingTrips'
  | 'parcelsTotal'
  | 'passengers';

export const REGION_METRIC_LABELS: Record<RegionMetricKey, string> = {
  outgoingTrips: 'Gediş başlanğıcı',
  incomingTrips: 'Gediş təyinatı',
  users: 'İstifadəçi',
  drivers: 'Sürücü',
  parcelsTotal: 'Bağlama',
  passengers: 'Sərnişin',
};

// Normalize names for fuzzy matching between DB locations and Geo features
function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .replace(/[əe]/g, 'e')
    .replace(/[ıi]/g, 'i')
    .replace(/[öo]/g, 'o')
    .replace(/[üu]/g, 'u')
    .replace(/[ğg]/g, 'g')
    .replace(/[şs]/g, 's')
    .replace(/[çc]/g, 'c')
    .replace(/[^a-z0-9]/g, '');
}

function getChoroplethColor(value: number, maxVal: number, isDark: boolean): string {
  if (value <= 0 || maxVal <= 0) {
    return isDark ? '#2A2A2A' : '#E6E6E6';
  }
  const ratio = Math.min(1, Math.max(0, value / maxVal));

  if (isDark) {
    if (ratio >= 0.7) return '#DDF32C'; // U YOL Accent 500 Lime
    if (ratio >= 0.4) return '#B8CC22';
    if (ratio >= 0.2) return '#899A1B';
    if (ratio >= 0.08) return '#5C6815';
    return '#3B4212';
  } else {
    if (ratio >= 0.7) return '#1E1E1E'; // U YOL Tünd
    if (ratio >= 0.4) return '#4A5214';
    if (ratio >= 0.2) return '#889919';
    if (ratio >= 0.08) return '#C5DB24';
    return '#EBF799';
  }
}

interface AzerbaijanMapProps {
  regions: RegionStatsItem[];
  metric: RegionMetricKey;
  selectedRegionId: number | null;
  onSelectRegion: (regionId: number) => void;
}

export const AzerbaijanMap: React.FC<AzerbaijanMapProps> = ({
  regions,
  metric,
  selectedRegionId,
  onSelectRegion,
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [hoveredDistrict, setHoveredDistrict] = useState<{
    name: string;
    item?: RegionStatsItem;
    center: [number, number];
  } | null>(null);

  // Fast normalized lookup dictionary from region names to stats items
  const lookup = useMemo(() => {
    const map = new Map<string, RegionStatsItem>();
    for (const r of regions) {
      map.set(normalizeName(r.name), r);
    }
    return map;
  }, [regions]);

  // Max value calculation for choropleth scale
  const { maxVal, matchedData } = useMemo(() => {
    let max = 0;
    const districtMap = new Map<
      string,
      { item?: RegionStatsItem; val: number; isSelected: boolean }
    >();

    for (const d of AZ_DISTRICTS) {
      const norm = normalizeName(d.name);
      const item = lookup.get(norm);
      const val = item ? Number(item[metric] || 0) : 0;
      if (val > max) max = val;
      const isSelected = item ? item.id === selectedRegionId : false;
      districtMap.set(d.id, { item, val, isSelected });
    }

    return { maxVal: max, matchedData: districtMap };
  }, [AZ_DISTRICTS, lookup, metric, selectedRegionId]);

  // Key hubs that should always show clear labels
  const KEY_LABELS = useMemo(
    () => new Set(['Bakı', 'Gəncə', 'Sumqayıt', 'Şəki', 'Quba', 'Lənkəran', 'Şuşa', 'Naxçıvan']),
    []
  );

  // Deduplicated labels (ensures cities and districts sharing the same name like Şəki, Şuşa, Lənkəran only render once)
  const distinctLabels = useMemo(() => {
    const seen = new Set<string>();
    const list: {
      name: string;
      center: [number, number];
      isSelected: boolean;
      isHovered: boolean;
      val: number;
    }[] = [];

    // Prioritize selected or hovered first, then key labels
    for (const d of AZ_DISTRICTS) {
      const data = matchedData.get(d.id);
      const isSelected = data?.isSelected || false;
      const isHovered = hoveredDistrict?.name === d.name;
      const isKey = KEY_LABELS.has(d.name);

      if (!isSelected && !isHovered && !isKey) continue;

      if (!seen.has(d.name)) {
        seen.add(d.name);
        list.push({
          name: d.name,
          center: d.center,
          isSelected,
          isHovered,
          val: data?.val || 0,
        });
      } else {
        // If already added, update selection / hover state if true
        const existing = list.find((item) => item.name === d.name);
        if (existing) {
          if (isSelected) existing.isSelected = true;
          if (isHovered) existing.isHovered = true;
        }
      }
    }

    return list;
  }, [AZ_DISTRICTS, matchedData, hoveredDistrict, KEY_LABELS]);

  return (
    <div className="relative w-full overflow-hidden select-none">
      <svg
        viewBox={`0 0 ${AZERBAIJAN_MAP_WIDTH} ${AZERBAIJAN_MAP_HEIGHT}`}
        className="w-full h-auto max-h-[520px] transition-all"
        role="img"
        aria-label="Azərbaycan rayon və şəhərlər xəritəsi"
      >
        <defs>
          <filter id="mapShadow" x="-5%" y="-5%" width="110%" height="110%">
            <feDropShadow
              dx="0"
              dy="4"
              stdDeviation="6"
              floodColor={isDark ? '#000000' : '#0f172a'}
              floodOpacity={isDark ? 0.35 : 0.08}
            />
          </filter>
          <linearGradient id="caspianGrad" x1="0" y1="0" x2="1" y2="1">
            <stop
              offset="0%"
              stopColor={isDark ? '#0284c7' : '#38bdf8'}
              stopOpacity={isDark ? 0.12 : 0.08}
            />
            <stop
              offset="100%"
              stopColor={isDark ? '#0369a1' : '#0284c7'}
              stopOpacity={isDark ? 0.22 : 0.16}
            />
          </linearGradient>
        </defs>

        {/* Caspian Sea Area */}
        <rect
          x={AZERBAIJAN_MAP_WIDTH - 210}
          y={40}
          width={195}
          height={AZERBAIJAN_MAP_HEIGHT - 80}
          rx={20}
          fill="url(#caspianGrad)"
          className="pointer-events-none"
        />
        <text
          x={AZERBAIJAN_MAP_WIDTH - 110}
          y={280}
          textAnchor="middle"
          className="text-xs italic font-semibold tracking-widest pointer-events-none select-none"
          style={{
            fill: isDark ? '#38bdf8' : '#0284c7',
            opacity: isDark ? 0.6 : 0.7,
          }}
        >
          XƏZƏR DƏNİZİ
        </text>

        {/* Nakhchivan label */}
        <text
          x={120}
          y={AZERBAIJAN_MAP_HEIGHT - 35}
          className="text-[11px] font-bold tracking-wide pointer-events-none select-none"
          style={{
            fill: isDark ? '#94a3b8' : '#64748b',
          }}
        >
          Naxçıvan MR
        </text>

        {/* Outer National Outline */}
        <path
          d={AZERBAIJAN_OUTLINE_PATH}
          filter="url(#mapShadow)"
          fill="none"
          stroke={isDark ? '#475569' : '#94a3b8'}
          strokeWidth="3.5"
          strokeLinejoin="round"
          className="opacity-40 pointer-events-none"
        />

        {/* District Boundaries (79 Rayons / Cities) */}
        <g id="districts-layer">
          {AZ_DISTRICTS.map((d) => {
            const data = matchedData.get(d.id);
            const val = data?.val || 0;
            const isSelected = data?.isSelected || false;
            const isHovered = hoveredDistrict?.name === d.name;
            const hasData = Boolean(data?.item);

            const fill = getChoroplethColor(val, maxVal, isDark);

            return (
              <path
                key={d.id}
                d={d.path}
                fill={
                  isSelected
                    ? '#DDF32C'
                    : isHovered
                    ? isDark
                      ? '#EBF87D'
                      : '#333333'
                    : fill
                }
                fillOpacity={
                  isSelected ? 1 : isHovered ? 0.95 : val > 0 ? 0.9 : isDark ? 0.5 : 0.45
                }
                stroke={
                  isSelected
                    ? '#1E1E1E'
                    : isHovered
                    ? '#DDF32C'
                    : val > 0
                    ? isDark
                      ? '#1E1E1E'
                      : '#FCFCFC'
                    : isDark
                    ? '#3A3A3A'
                    : '#CCCCCC'
                }
                strokeWidth={isSelected ? 2.5 : isHovered ? 2 : val > 0 ? 1 : 0.6}
                strokeLinejoin="round"
                className={`transition-colors duration-150 ${
                  hasData ? 'cursor-pointer' : 'cursor-default'
                }`}
                onClick={() => {
                  if (data?.item) {
                    onSelectRegion(data.item.id);
                  }
                }}
                onMouseEnter={() => {
                  setHoveredDistrict({
                    name: d.name,
                    item: data?.item,
                    center: d.center,
                  });
                }}
                onMouseLeave={() => {
                  setHoveredDistrict(null);
                }}
              />
            );
          })}
        </g>

        {/* Clean, Theme-Aware Distinct Region Labels */}
        <g id="labels-layer" className="pointer-events-none">
          {distinctLabels.map((lbl) => {
            const [cx, cy] = lbl.center;
            const isSel = lbl.isSelected;
            const isHov = lbl.isHovered;

            // Halo color ensures high contrast against any background:
            // In dark mode: dark halo with white text
            // In light mode: white halo with dark text
            const haloColor = isDark ? '#1E1E1E' : '#FCFCFC';
            const textColor = isSel
              ? isDark
                ? '#DDF32C'
                : '#1E1E1E'
              : isHov
              ? isDark
                ? '#FFFFFF'
                : '#1E1E1E'
              : isDark
              ? '#F2F2F2'
              : '#333333';

            return (
              <g key={`lbl-${lbl.name}`} transform={`translate(${cx}, ${cy})`}>
                {isSel && (
                  <circle
                    r="9"
                    fill="#DDF32C"
                    fillOpacity="0.35"
                    stroke="#1E1E1E"
                    strokeWidth="2"
                    className="animate-ping"
                  />
                )}
                {isSel && (
                  <circle
                    r="4.5"
                    fill="#DDF32C"
                    stroke="#1E1E1E"
                    strokeWidth="2"
                  />
                )}
                <text
                  y={isSel ? -11 : -2}
                  textAnchor="middle"
                  className="select-none font-bold tracking-tight"
                  style={{
                    fontSize: isSel || isHov ? '11px' : '10px',
                    fontWeight: isSel || isHov ? 800 : 700,
                    fill: textColor,
                    stroke: haloColor,
                    strokeWidth: 3.5,
                    strokeLinejoin: 'round',
                    paintOrder: 'stroke fill',
                  }}
                >
                  {lbl.name}
                </text>
              </g>
            );
          })}
        </g>
      </svg>

      {/* Floating Hover Card / Tooltip */}
      {hoveredDistrict && (
        <div className="absolute top-3 right-3 bg-slate-900/95 dark:bg-slate-950/95 backdrop-blur-md text-white rounded-2xl p-4 shadow-2xl border border-slate-750 dark:border-slate-800 text-xs min-w-[220px] pointer-events-none z-30 space-y-2 animate-in fade-in duration-150">
          <div className="flex items-center justify-between border-b border-slate-750 dark:border-slate-800 pb-2">
            <span className="font-extrabold text-sm text-brand-300">
              {hoveredDistrict.name}
            </span>
            {hoveredDistrict.item ? (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-brand-500/20 text-brand-300 font-semibold">
                Region #{hoveredDistrict.item.id}
              </span>
            ) : (
              <span className="text-[10px] text-slate-400">Statistika yoxdur</span>
            )}
          </div>

          {hoveredDistrict.item ? (
            <>
              <div className="flex justify-between items-baseline gap-4 pt-0.5">
                <span className="text-slate-400 font-medium">
                  {REGION_METRIC_LABELS[metric]}:
                </span>
                <span className="font-black text-sm text-brand-400">
                  {formatAzNumber(hoveredDistrict.item[metric])}
                </span>
              </div>
              <div className="space-y-1 pt-1 border-t border-slate-800 text-[11px]">
                <div className="flex justify-between text-slate-300">
                  <span>Çıxan / Gələn gediş:</span>
                  <span className="font-semibold text-white">
                    {formatAzNumber(hoveredDistrict.item.outgoingTrips)} /{' '}
                    {formatAzNumber(hoveredDistrict.item.incomingTrips)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Sürücü / İstifadəçi:</span>
                  <span className="font-semibold text-white">
                    {formatAzNumber(hoveredDistrict.item.drivers)} /{' '}
                    {formatAzNumber(hoveredDistrict.item.users)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Bağlama / Sərnişin:</span>
                  <span className="font-semibold text-white">
                    {formatAzNumber(hoveredDistrict.item.parcelsTotal)} /{' '}
                    {formatAzNumber(hoveredDistrict.item.passengers)}
                  </span>
                </div>
              </div>
              <p className="text-[10px] text-brand-300/80 pt-1 text-center font-medium">
                Detalları açmaq üçün klikləyin →
              </p>
            </>
          ) : (
            <p className="text-slate-400 text-[11px]">
              Bu rayon üzrə seçilmiş tarixdə aktiv məlumat tapılmadı.
            </p>
          )}
        </div>
      )}

      {/* Bottom Scale Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 mt-1 border-t border-slate-150 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="font-medium">
          Dəqiq rayon xəritəsi. Rayonun üzərinə klikləyərək ətraflı statistikaya baxın.
        </span>
        <div className="flex items-center gap-2">
          <span>0</span>
          <div className="flex items-center gap-0.5">
            {(isDark
              ? ['#2A2A2A', '#3B4212', '#5C6815', '#899A1B', '#B8CC22', '#DDF32C']
              : ['#E6E6E6', '#EBF799', '#C5DB24', '#889919', '#4A5214', '#1E1E1E']
            ).map((c, i) => (
              <span
                key={i}
                className="h-3 w-5 rounded-xs inline-block border border-slate-200 dark:border-slate-700"
                style={{ backgroundColor: c }}
                title={i === 0 ? 'Məlumat yoxdur' : `Aktivlik dərəcəsi ${i}`}
              />
            ))}
          </div>
          <span className="font-bold text-slate-700 dark:text-slate-200">
            {formatAzNumber(maxVal)}
          </span>
        </div>
      </div>
    </div>
  );
};

export default AzerbaijanMap;
