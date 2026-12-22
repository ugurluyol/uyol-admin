import {
  ERP_SERVICES_CATALOG,
  type BusinessServiceLicense,
  type BusinessServiceLicenseMap,
} from '../types/erp';

export const DEFAULT_BUSINESS_SERVICES: string[] = ['admin', 'logistics', 'tasks', 'email'];

/**
 * Adds exactly 1 calendar month without end-of-month rollover bugs
 * (e.g., Jan 31 -> Feb 28/29 instead of Mar 2/3).
 */
export function addOneMonth(base: Date = new Date()): Date {
  const result = new Date(base.getTime());
  const originalDay = result.getDate();
  result.setDate(1);
  result.setMonth(result.getMonth() + 1);
  const lastDayOfTargetMonth = new Date(
    result.getFullYear(),
    result.getMonth() + 1,
    0,
  ).getDate();
  result.setDate(Math.min(originalDay, lastDayOfTargetMonth));
  return result;
}

export function buildOneMonthLicense(
  serviceId: string,
  grantedBy?: string,
  now: Date = new Date(),
): BusinessServiceLicense {
  const expires = addOneMonth(now);
  return {
    serviceId,
    enabled: true,
    grantedAt: now.toISOString(),
    expiresAt: expires.toISOString(),
    durationMonths: 1,
    ...(grantedBy ? { grantedBy } : {}),
  };
}

export function extendLicenseOneMonth(
  existing: BusinessServiceLicense | undefined,
  serviceId: string,
  grantedBy?: string,
  now: Date = new Date(),
): BusinessServiceLicense {
  const existingExp = existing?.expiresAt ? new Date(existing.expiresAt) : null;
  const isStillActive = Boolean(
    existing?.enabled && existingExp && !Number.isNaN(existingExp.getTime()) && existingExp.getTime() > now.getTime(),
  );
  const baseDate = isStillActive && existingExp ? existingExp : now;
  const nextExpires = addOneMonth(baseDate);
  return {
    serviceId,
    enabled: true,
    grantedAt: isStillActive && existing?.grantedAt ? existing.grantedAt : now.toISOString(),
    expiresAt: nextExpires.toISOString(),
    durationMonths: isStillActive ? (existing?.durationMonths || 1) + 1 : 1,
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
      if (val && typeof val === 'object') {
        const rec = val as Record<string, unknown>;
        result[svcId] = {
          serviceId: String(rec.serviceId || svcId),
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
      if (typeof item === 'string' && item.trim()) {
        result[item] = buildOneMonthLicense(item, undefined, now);
      }
    }
  }
  return result;
}

export function computeActiveAllowedServices(
  licenses: BusinessServiceLicenseMap,
  now: Date = new Date(),
): string[] {
  return ERP_SERVICES_CATALOG.map((s) => s.id).filter((svcId) => {
    const status = getServiceLicenseStatus(licenses[svcId], now);
    return status.state === 'active' || status.state === 'expiring_soon';
  });
}

export function buildBusinessServiceMetadata(
  existingMetadata: Record<string, unknown> | undefined | null,
  licenses: BusinessServiceLicenseMap,
  actorEmail?: string,
  now: Date = new Date(),
): Record<string, unknown> {
  const activeServices = computeActiveAllowedServices(licenses, now);
  return {
    ...(existingMetadata || {}),
    allowedServices: activeServices,
    serviceLicenses: licenses,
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

export function getServiceShortName(serviceId: string): string {
  const found = ERP_SERVICES_CATALOG.find((s) => s.id === serviceId);
  if (!found) return serviceId;
  return found.label.replace(/^\d+\.\s*/, '');
}
