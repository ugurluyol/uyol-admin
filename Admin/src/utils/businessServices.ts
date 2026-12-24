import {
  ERP_SERVICE_ID_REGEX,
  FALLBACK_ERP_SERVICES,
  type BusinessServiceLicense,
  type BusinessServiceLicenseMap,
  type ErpPlatformService,
} from '../types/erp';

export const DEFAULT_BUSINESS_SERVICES: string[] = ['admin', 'logistics', 'tasks', 'email'];

export function isValidServiceId(id: string): boolean {
  return ERP_SERVICE_ID_REGEX.test((id || '').trim());
}

/**
 * Adds N calendar months without end-of-month rollover bugs
 * (e.g., Jan 31 + 1 month -> Feb 28/29 instead of Mar 2/3).
 */
export function addMonths(base: Date = new Date(), months = 1): Date {
  const result = new Date(base.getTime());
  const originalDay = result.getDate();
  result.setDate(1);
  result.setMonth(result.getMonth() + Math.max(1, months));
  const lastDayOfTargetMonth = new Date(
    result.getFullYear(),
    result.getMonth() + 1,
    0,
  ).getDate();
  result.setDate(Math.min(originalDay, lastDayOfTargetMonth));
  return result;
}

export function addOneMonth(base: Date = new Date()): Date {
  return addMonths(base, 1);
}

export function buildOneMonthLicense(
  serviceId: string,
  grantedBy?: string,
  now: Date = new Date(),
  durationMonths = 1,
): BusinessServiceLicense {
  const months = Math.max(1, Number(durationMonths) || 1);
  const expires = addMonths(now, months);
  return {
    serviceId,
    enabled: true,
    grantedAt: now.toISOString(),
    expiresAt: expires.toISOString(),
    durationMonths: months,
    ...(grantedBy ? { grantedBy } : {}),
  };
}

export function extendLicenseOneMonth(
  existing: BusinessServiceLicense | undefined,
  serviceId: string,
  grantedBy?: string,
  now: Date = new Date(),
  addMonthsCount = 1,
): BusinessServiceLicense {
  const step = Math.max(1, Number(addMonthsCount) || 1);
  const existingExp = existing?.expiresAt ? new Date(existing.expiresAt) : null;
  const isStillActive = Boolean(
    existing?.enabled &&
      existingExp &&
      !Number.isNaN(existingExp.getTime()) &&
      existingExp.getTime() > now.getTime(),
  );
  const baseDate = isStillActive && existingExp ? existingExp : now;
  const nextExpires = addMonths(baseDate, step);
  return {
    serviceId,
    enabled: true,
    grantedAt: isStillActive && existing?.grantedAt ? existing.grantedAt : now.toISOString(),
    expiresAt: nextExpires.toISOString(),
    durationMonths: isStillActive ? (existing?.durationMonths || 1) + step : step,
    ...(grantedBy ? { grantedBy } : {}),
  };
}

export type LicenseState = 'active' | 'expiring_soon' | 'expired' | 'inactive';

export interface LicenseStatusInfo {
  state: LicenseState;
  daysLeft: number;
  expiresAt?: string;
  grantedAt?: string;
}

export function getServiceLicenseStatus(
  license: BusinessServiceLicense | undefined,
  now: Date = new Date(),
): LicenseStatusInfo {
  if (!license || !license.enabled) {
    return { state: 'inactive', daysLeft: 0 };
  }
  const exp = new Date(license.expiresAt);
  if (Number.isNaN(exp.getTime())) {
    return { state: 'active', daysLeft: 30, expiresAt: license.expiresAt, grantedAt: license.grantedAt };
  }
  const diffMs = exp.getTime() - now.getTime();
  if (diffMs <= 0) {
    return { state: 'expired', daysLeft: 0, expiresAt: license.expiresAt, grantedAt: license.grantedAt };
  }
  const daysLeft = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  return {
    state: daysLeft <= 5 ? 'expiring_soon' : 'active',
    daysLeft,
    expiresAt: license.expiresAt,
    grantedAt: license.grantedAt,
  };
}

export function extractBusinessLicenses(
  metadata?: Record<string, unknown> | null,
): BusinessServiceLicenseMap {
  const result: BusinessServiceLicenseMap = {};
  if (!metadata || typeof metadata !== 'object') return result;

  const rawMap = metadata.serviceLicenses;
  if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
    for (const [svcId, val] of Object.entries(rawMap as Record<string, unknown>)) {
      const cleanId = svcId.trim().toLowerCase();
      if (!isValidServiceId(cleanId)) continue;
      if (val && typeof val === 'object') {
        const rec = val as Record<string, unknown>;
        result[cleanId] = {
          serviceId: String(rec.serviceId || cleanId).trim().toLowerCase(),
          enabled: Boolean(rec.enabled),
          grantedAt: typeof rec.grantedAt === 'string' ? rec.grantedAt : '',
          expiresAt: typeof rec.expiresAt === 'string' ? rec.expiresAt : '',
          durationMonths: typeof rec.durationMonths === 'number' ? rec.durationMonths : 1,
          grantedBy: typeof rec.grantedBy === 'string' ? rec.grantedBy : undefined,
        };
      }
    }
    return result;
  }

  // Graceful fallback if only legacy allowedServices array exists
  const legacyAllowed = metadata.allowedServices;
  if (Array.isArray(legacyAllowed)) {
    const now = new Date();
    for (const item of legacyAllowed) {
      if (typeof item === 'string') {
        const cleanId = item.trim().toLowerCase();
        if (isValidServiceId(cleanId)) {
          result[cleanId] = buildOneMonthLicense(cleanId, undefined, now);
        }
      }
    }
  }
  return result;
}

/**
 * Dynamically computes ALL active (enabled && unexpired) service IDs from licenses
 * WITHOUT restricting to any hardcoded enum/allowlist!
 * If a catalog is provided, catalog services appear in catalog order first,
 * followed by any extra/legacy service IDs preserved from the account metadata.
 */
export function computeActiveAllowedServices(
  licenses: BusinessServiceLicenseMap,
  now: Date = new Date(),
  catalog?: ErpPlatformService[],
): string[] {
  const activeSet = new Set<string>();
  for (const [svcId, lic] of Object.entries(licenses)) {
    const cleanId = svcId.trim().toLowerCase();
    if (!isValidServiceId(cleanId)) continue;
    const status = getServiceLicenseStatus(lic, now);
    if (status.state === 'active' || status.state === 'expiring_soon') {
      activeSet.add(cleanId);
    }
  }

  const ordered: string[] = [];
  const orderSource = catalog && catalog.length > 0 ? catalog : FALLBACK_ERP_SERVICES;
  for (const svc of orderSource) {
    if (activeSet.has(svc.id)) {
      ordered.push(svc.id);
      activeSet.delete(svc.id);
    }
  }
  for (const extra of Array.from(activeSet).sort()) {
    ordered.push(extra);
  }
  return ordered;
}

/**
 * Merges the live/cached catalog with any unknown/legacy serviceIds already present
 * in an account's metadata.serviceLicenses so they are visible and never lost on save.
 */
export function mergeCatalogWithLegacyLicenses(
  catalog: ErpPlatformService[],
  licenses: BusinessServiceLicenseMap,
): ErpPlatformService[] {
  const existingIds = new Set(catalog.map((s) => s.id));
  const extras: ErpPlatformService[] = [];
  let extraOrder = catalog.length + 100;

  for (const svcId of Object.keys(licenses)) {
    const cleanId = svcId.trim().toLowerCase();
    if (!isValidServiceId(cleanId) || existingIds.has(cleanId)) continue;
    extras.push({
      id: cleanId,
      code: cleanId,
      order: extraOrder++,
      name: cleanId,
      shortName: cleanId,
      category: 'Əlavə / Köhnə Servis',
      description: 'Bu servis cari kataloqda tapılmadı, lakin biznesin mövcud lisenziyasında qorunub saxlanılır.',
      defaultDurationMonths: licenses[svcId]?.durationMonths || 1,
      licensable: true,
      status: 'legacy',
      isLegacy: true,
    });
  }
  return [...catalog, ...extras];
}

export function buildBusinessServiceMetadata(
  existingMetadata: Record<string, unknown> | undefined | null,
  licenses: BusinessServiceLicenseMap,
  actorEmail?: string,
  now: Date = new Date(),
  catalog?: ErpPlatformService[],
): Record<string, unknown> {
  // Preserve every valid serviceId entry in serviceLicenses (never strip unknown/legacy IDs)
  const sanitizedLicenses: BusinessServiceLicenseMap = {};
  for (const [k, v] of Object.entries(licenses)) {
    const cleanId = k.trim().toLowerCase();
    if (isValidServiceId(cleanId) && v) {
      sanitizedLicenses[cleanId] = { ...v, serviceId: cleanId };
    }
  }
  const activeServices = computeActiveAllowedServices(sanitizedLicenses, now, catalog);
  return {
    ...(existingMetadata || {}),
    allowedServices: activeServices,
    serviceLicenses: sanitizedLicenses,
    serviceAccessUpdatedAt: now.toISOString(),
    ...(actorEmail ? { serviceAccessUpdatedBy: actorEmail } : {}),
  };
}

export function formatAzShortDate(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('az-AZ', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Baku',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function getServiceShortName(
  serviceId: string,
  catalog?: ErpPlatformService[],
): string {
  const list = catalog && catalog.length > 0 ? catalog : FALLBACK_ERP_SERVICES;
  const found = list.find((s) => s.id === serviceId);
  if (!found) return serviceId;
  return found.shortName || found.name || serviceId;
}
