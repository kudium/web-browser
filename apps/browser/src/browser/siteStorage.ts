export interface StorageSite {
  detailsLoaded?: boolean;
  origin: string;
  usageBytes: number | null;
  cookies: number;
  breakdown: { label: string; bytes: number }[];
}
export interface StorageProfile {
  id: string;
  name: string;
  groups: string[];
  reviewId: string;
  diskBytes: number | null;
  cacheBytes: number | null;
  partial: boolean;
  sites: StorageSite[];
}
export interface StorageReport {
  kind: 'storage-report';
  profiles: StorageProfile[];
  notices: string[];
}
export interface StorageClearRequest {
  kind: 'cache' | 'data';
  reviewId: string;
  origin?: string;
}
export interface StorageClearResult {
  kind: 'storage-cleared';
  cleared: boolean;
}
export function websiteOrigin(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 4096) return undefined;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.origin
      : undefined;
  } catch {
    return undefined;
  }
}
export function storageBytes(bytes: number | null) {
  if (bytes === null) return 'Unavailable';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024,
    unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    ++unit;
  }
  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`;
}

export interface StorageSiteRequest {
  reviewId: string;
  origin: string;
}
export interface StorageSiteResult {
  kind: 'storage-site';
  site: StorageSite;
}
