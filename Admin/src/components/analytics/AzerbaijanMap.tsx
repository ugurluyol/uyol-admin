import React, { useMemo, useState } from 'react';
import { RegionStatsItem } from '../../api/stats.api';
import { formatAzNumber } from '../../utils/analyticsFormat';

export type RegionMetricKey =
  | 'users'
  | 'drivers'
  | 'outgoingTrips'
  | 'incomingTrips'
  | 'parcelsTotal'
  | 'passengers';

export const REGION_METRIC_LABELS: Record<RegionMetricKey, string> = {
  users: 'İstifadəçi',
  drivers: 'Sürücü',
  outgoingTrips: 'Gediş başlanğıcı',
  incomingTrips: 'Gediş təyinatı',
  parcelsTotal: 'Bağlama',
  passengers: 'Sərnişin',
};

// Geographic coordinates (lat, lon) for Azerbaijan's 71 regions/cities (matches locations.type='REGION')
const REGION_COORDS: Record<string, [number, number]> = {
  'Bakı': [40.4093, 49.8671],
  'Abşeron': [40.4600, 49.7400],
  'Sumqayıt': [40.5855, 49.6317],
  'Xızı': [40.9100, 49.0700],
  'Siyəzən': [41.0780, 49.1130],
  'Şabran': [41.2160, 48.9850],
  'Quba': [41.3611, 48.5134],
  'Qusar': [41.4275, 48.4302],
  'Xaçmaz': [41.4635, 48.8060],
  'Qobustan': [40.5330, 48.9270],
  'Şamaxı': [40.6314, 48.6414],
  'Ağsu': [40.5703, 48.4009],
  'İsmayıllı': [40.7871, 48.1523],
  'Qəbələ': [40.9814, 47.8458],
  'Oğuz': [41.0728, 47.4651],
  'Şəki': [41.1975, 47.1706],
  'Qax': [41.4207, 46.9240],
  'Zaqatala': [41.6316, 46.6448],
  'Balakən': [41.7263, 46.4048],
  'Göyçay': [40.6506, 47.7406],
  'Ağdaş': [40.6470, 47.4738],
  'Ucar': [40.5190, 47.6542],
  'Kürdəmir': [40.3453, 48.1509],
  'Zərdab': [40.2184, 47.7121],
  'Hacıqabul': [40.0433, 48.9428],
  'Sabirabad': [40.0087, 48.4770],
  'Saatlı': [39.9321, 48.3689],
  'İmişli': [39.8709, 48.0600],
  'Beyləqan': [39.7756, 47.6186],
  'Salyan': [39.5962, 48.9848],
  'Neftçala': [39.3768, 49.2470],
  'Biləsuvar': [39.4583, 48.5450],
  'Cəlilabad': [39.2096, 48.4919],
  'Masallı': [39.0353, 48.6654],
  'Yardımlı': [38.9077, 48.2405],
  'Lənkəran': [38.7543, 48.8506],
  'Lerik': [38.7739, 48.4149],
  'Astara': [38.4560, 48.8750],
  'Yevlax': [40.6183, 47.1501],
  'Bərdə': [40.3758, 47.1262],
  'Tərtər': [40.3420, 46.9316],
  'Ağcabədi': [40.0502, 47.4594],
  'Ağdam': [39.9910, 46.9274],
  'Ağdərə': [40.2140, 46.8140],
  'Xocalı': [39.9130, 46.7900],
  'Şuşa': [39.7601, 46.7500],
  'Xocavənd': [39.7950, 47.1100],
  'Füzuli': [39.6003, 47.1431],
  'Cəbrayıl': [39.4000, 47.0260],
  'Qubadlı': [39.3444, 46.5818],
  'Zəngilan': [39.0837, 46.6598],
  'Laçın': [39.6383, 46.5461],
  'Kəlbəcər': [40.1098, 46.0445],
  'Goranboy': [40.6103, 46.7897],
  'Gəncə': [40.6828, 46.3606],
  'Göygöl': [40.5906, 46.3189],
  'Samux': [40.7648, 46.4087],
  'Daşkəsən': [40.5202, 46.0779],
  'Şəmkir': [40.8297, 46.0178],
  'Gədəbəy': [40.5700, 45.8123],
  'Tovuz': [40.9925, 45.6284],
  'Ağstafa': [41.1189, 45.4539],
  'Qazax': [41.0925, 45.3656],
  // Naxçıvan MR
  'Sədərək': [39.7140, 44.8840],
  'Şərur': [39.5536, 44.9799],
  'Kəngərli': [39.3872, 45.1640],
  'Naxçıvan': [39.2089, 45.4122],
  'Babək': [39.1508, 45.4485],
  'Şahbuz': [39.4072, 45.5739],
  'Culfa': [38.9539, 45.6296],
  'Ordubad': [38.9096, 46.0227],
};

// Equirectangular projection tuned to Azerbaijan bounds (lon 44.6..50.6, lat 38.2..41.95)
function project([lat, lon]: [number, number]): [number, number] {
  const minLon = 44.65;
  const maxLon = 50.55;
  const minLat = 38.25;
  const maxLat = 41.98;
  const x = ((lon - minLon) / (maxLon - minLon)) * 740 + 30;
  const y = ((maxLat - lat) / (maxLat - minLat)) * 410 + 25;
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}

// Clean stylized Azerbaijan border polygons (Mainland + Nakhchivan AR)
const MAINLAND_PATH =
  'M 98,118 L 138,105 L 185,112 L 245,62 L 308,45 L 380,68 L 465,64 L 548,74 L 598,118 L 622,160 L 680,185 L 728,195 L 702,226 L 650,224 L 610,275 L 615,328 L 575,382 L 560,415 L 516,412 L 492,366 L 456,330 L 385,310 L 325,355 L 278,365 L 250,330 L 210,275 L 180,220 L 142,195 L 104,160 Z';
const NAKHCHIVAN_PATH =
  'M 42,272 L 85,280 L 135,305 L 185,358 L 210,375 L 160,382 L 108,358 L 62,320 Z';

function getChoroplethColor(value: number, maxVal: number): string {
  if (value <= 0 || maxVal <= 0) return '#94a3b8';
  const ratio = value / maxVal;
  if (ratio >= 0.75) return '#6d28d9'; // brand-700
  if (ratio >= 0.45) return '#7c3aed'; // brand-600
  if (ratio >= 0.2) return '#8b5cf6';  // brand-500
  if (ratio >= 0.05) return '#a855f7'; // brand-400
  return '#c084fc';                    // brand-300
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
  const [hovered, setHovered] = useState<RegionStatsItem | null>(null);

  const { plotted, maxVal } = useMemo(() => {
    let max = 0;
    const list: { item: RegionStatsItem; x: number; y: number; val: number }[] = [];
    for (const r of regions) {
      const coords = REGION_COORDS[r.name];
      if (!coords) continue;
      const val = Number(r[metric] || 0);
      if (val > max) max = val;
      const [x, y] = project(coords);
      list.push({ item: r, x, y, val });
    }
    // Render active/larger nodes on top
    list.sort((a, b) => a.val - b.val);
    return { plotted: list, maxVal: max };
  }, [regions, metric]);

  return (
    <div className="relative w-full">
      <svg
        viewBox="0 0 800 460"
        className="w-full h-auto max-h-[430px] select-none"
        role="img"
        aria-label="Azərbaycan regionları üzrə xəritə"
      >
        <defs>
          <linearGradient id="azMapBg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#7c3aed" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.06" />
          </linearGradient>
        </defs>

        {/* Azerbaijan Silhouette */}
        <path
          d={MAINLAND_PATH}
          fill="url(#azMapBg)"
          stroke="currentColor"
          className="text-slate-300 dark:text-slate-700"
          strokeWidth="1.5"
        />
        <path
          d={NAKHCHIVAN_PATH}
          fill="url(#azMapBg)"
          stroke="currentColor"
          className="text-slate-300 dark:text-slate-700"
          strokeWidth="1.5"
        />

        {/* Caspian Sea Label */}
        <text
          x="675"
          y="310"
          className="fill-slate-400/60 dark:fill-slate-600 text-[11px] italic font-medium"
        >
          Xəzər dənizi
        </text>
        <text
          x="72"
          y="398"
          className="fill-slate-400/70 dark:fill-slate-600 text-[10px] font-semibold"
        >
          Naxçıvan MR
        </text>

        {/* Region Choropleth Nodes */}
        {plotted.map(({ item, x, y, val }) => {
          const isSelected = selectedRegionId === item.id;
          const isHovered = hovered?.id === item.id;
          const baseRadius = val > 0 && maxVal > 0 ? 7 + Math.sqrt(val / maxVal) * 14 : 5.5;
          const radius = isSelected ? baseRadius + 3 : isHovered ? baseRadius + 2 : baseRadius;
          const fill = getChoroplethColor(val, maxVal);

          return (
            <g
              key={item.id}
              transform={`translate(${x}, ${y})`}
              onClick={() => onSelectRegion(item.id)}
              onMouseEnter={() => setHovered(item)}
              onMouseLeave={() => setHovered(null)}
              className="cursor-pointer transition-transform duration-150"
            >
              {isSelected && (
                <circle
                  r={radius + 5}
                  fill="none"
                  stroke="#7c3aed"
                  strokeWidth="2"
                  strokeDasharray="3 2"
                />
              )}
              <circle
                r={radius}
                fill={fill}
                fillOpacity={val > 0 ? 0.88 : 0.35}
                stroke={isSelected || isHovered ? '#ffffff' : 'rgba(255,255,255,0.6)'}
                strokeWidth={isSelected ? 2.5 : 1.2}
              />
              {(val > 0 || isSelected || isHovered || ['Bakı', 'Gəncə', 'Sumqayıt', 'Naxçıvan', 'Lənkəran', 'Şəki', 'Quba', 'Şuşa'].includes(item.name)) && (
                <text
                  y={-radius - 4}
                  textAnchor="middle"
                  className={`text-[9.5px] font-bold pointer-events-none ${
                    isSelected || isHovered
                      ? 'fill-brand-700 dark:fill-brand-300'
                      : 'fill-slate-700 dark:fill-slate-300'
                  }`}
                >
                  {item.name}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {/* Hover Tooltip */}
      {hovered && (
        <div className="absolute top-3 right-3 bg-slate-900/95 text-white rounded-xl p-3.5 shadow-xl border border-slate-700 text-xs min-w-[200px] pointer-events-none z-20 space-y-1.5">
          <div className="font-bold text-sm text-brand-300 border-b border-slate-700 pb-1">
            {hovered.name}
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-slate-400">{REGION_METRIC_LABELS[metric]}:</span>
            <span className="font-extrabold text-white">{formatAzNumber(hovered[metric])}</span>
          </div>
          <div className="flex justify-between gap-4 text-[11px] text-slate-300">
            <span>Çıxan / Gələn gediş:</span>
            <span>
              {formatAzNumber(hovered.outgoingTrips)} / {formatAzNumber(hovered.incomingTrips)}
            </span>
          </div>
          <div className="flex justify-between gap-4 text-[11px] text-slate-300">
            <span>Bağlama / Sərnişin:</span>
            <span>
              {formatAzNumber(hovered.parcelsTotal)} / {formatAzNumber(hovered.passengers)}
            </span>
          </div>
          <p className="text-[10px] text-brand-400 pt-1">Ətraflı baxmaq üçün klikləyin</p>
        </div>
      )}

      {/* Choropleth Color Scale Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 mt-2 border-t border-slate-150 dark:border-slate-800 text-[11px] text-slate-500">
        <span>Region üzərinə klikləyərək ətraflı drill-down panelini açın</span>
        <div className="flex items-center gap-1.5">
          <span>Az</span>
          {['#94a3b8', '#c084fc', '#a855f7', '#8b5cf6', '#7c3aed', '#6d28d9'].map((c, i) => (
            <span
              key={i}
              className="h-3 w-5 rounded-xs inline-block"
              style={{ backgroundColor: c, opacity: i === 0 ? 0.45 : 0.9 }}
            />
          ))}
          <span>Çox ({formatAzNumber(maxVal)})</span>
        </div>
      </div>
    </div>
  );
};

export default AzerbaijanMap;
