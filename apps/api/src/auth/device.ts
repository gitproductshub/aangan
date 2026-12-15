import type { DeviceKind } from '../generated/prisma/client.js';

/** Phone or computer, from the browser's own hints (device lock counts them separately, V5-23). */
export function deviceKind(userAgent: string | undefined, mobileHint: string | undefined): DeviceKind {
  if (mobileHint === '?1') return 'PHONE';
  if (mobileHint === '?0') return 'COMPUTER';
  return /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent ?? '') ? 'PHONE' : 'COMPUTER';
}

/** Short label for the "logged in on these devices" list, e.g. "Chrome on Android". No personal data. */
export function deviceLabel(userAgent: string | undefined): string {
  const ua = userAgent ?? '';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /SamsungBrowser\//.test(ua)
      ? 'Samsung Internet'
      : /(Chrome|CriOS)\//.test(ua)
        ? 'Chrome'
        : /(Firefox|FxiOS)\//.test(ua)
          ? 'Firefox'
          : /Safari\//.test(ua)
            ? 'Safari'
            : 'Browser';
  const os = /Android/.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/.test(ua)
      ? 'iPhone'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Mac OS X|Macintosh/.test(ua)
          ? 'Mac'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'device';
  return `${browser} on ${os}`;
}
