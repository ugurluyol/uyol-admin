export function formatAzNumber(val: number | null | undefined): string {
  const num = Number(val ?? 0);
  if (!Number.isFinite(num)) return '0';
  // Format with space thousands separator (az-AZ style: 12 450)
  const parts = Math.round(num).toString().split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return parts.join(',');
}

export function formatAzDecimal(val: number | null | undefined, digits = 1): string {
  const num = Number(val ?? 0);
  if (!Number.isFinite(num)) return '0';
  return num.toFixed(digits).replace('.', ',');
}

export function formatAzPct(val: number | null | undefined): string {
  return `${formatAzDecimal(val, 1)}%`;
}

export function formatAzCurrency(val: number | null | undefined): string {
  const num = Number(val ?? 0);
  if (!Number.isFinite(num)) return '0 ₼';
  return `${formatAzNumber(Math.round(num))} ₼`;
}

export function formatDurationSec(seconds: number | null | undefined): string {
  const s = Math.max(0, Math.round(Number(seconds ?? 0)));
  if (s < 60) return `${s} san`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${m} dəq ${rem} san` : `${m} dəq`;
}

export function formatDurationMin(minutes: number | null | undefined): string {
  const m = Math.max(0, Math.round(Number(minutes ?? 0)));
  if (m < 60) return `${m} dəq`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem > 0 ? `${h} saat ${rem} dəq` : `${h} saat`;
}

export function formatHHmm(iso?: string | null): string {
  try {
    const d = iso ? new Date(iso) : new Date();
    return d.toLocaleTimeString('az-AZ', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Baku',
    });
  } catch {
    return '--:--';
  }
}

export function downloadCsv(filename: string, rows: Record<string, any>[]): void {
  if (!rows || rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const escapeCell = (v: any) => {
    const str = v === null || v === undefined ? '' : String(v);
    if (/[",\n\r;]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvLines = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => headers.map((h) => escapeCell(row[h])).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function downloadChartContainerPng(container: HTMLElement | null, filename: string, title?: string): void {
  if (!container) return;
  const svg = container.querySelector('svg');
  if (!svg) return;

  const rect = svg.getBoundingClientRect();
  const width = Math.max(600, Math.round(rect.width || 800));
  const height = Math.max(300, Math.round(rect.height || 360));
  const padTop = title ? 44 : 16;
  const scale = 2;

  const cloned = svg.cloneNode(true) as SVGSVGElement;
  cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  cloned.setAttribute('width', String(width));
  cloned.setAttribute('height', String(height));

  const svgStr = new XMLSerializer().serializeToString(cloned);
  const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = (width + 32) * scale;
    canvas.height = (height + padTop + 16) * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isDark = document.documentElement.classList.contains('dark');
    ctx.scale(scale, scale);
    ctx.fillStyle = isDark ? '#0f172a' : '#ffffff';
    ctx.fillRect(0, 0, width + 32, height + padTop + 16);

    if (title) {
      ctx.fillStyle = isDark ? '#f8fafc' : '#0f172a';
      ctx.font = 'bold 15px system-ui, -apple-system, sans-serif';
      ctx.fillText(title, 16, 28);
    }

    ctx.drawImage(img, 16, padTop, width, height);
    URL.revokeObjectURL(url);

    const pngUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = filename.endsWith('.png') ? filename : `${filename}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  img.src = url;
}
