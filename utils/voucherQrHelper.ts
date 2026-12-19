import QRCode from 'qrcode';
import { Voucher, Currency, AppConfig } from '../types';

export const DEFAULT_PUBLIC_WEB_URL = 'https://hashmi-accounts.vercel.app';

export interface VerifiedVoucherPayload {
  vNum: string;
  type: string;
  date: string;
  pax?: string;
  cust?: string;
  amt?: number;
  curr?: string;
  roe?: number;
  ref?: string;
  comp?: string;
  details?: any;
}

export interface VerifiedDetailedVoucherPayload {
  vNo: string;
  mNo?: string;
  date: string;
  brand: string;
  type: string;
  pkg?: string;
  code?: string;
  head: string;
  wa?: string;
  st: string;
  paxCount: number;
  nights: number;
  hotels?: { city: string; hotel: string; checkin: string; checkout: string; nights: number }[];
  flights?: { dir: string; no: string; sector: string; dep: string; arr: string }[];
}

const safeDecodeURIComponent = (str: string): string => {
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
};

/**
 * Encodes a UTF-8 string into compact URL-safe Base64 (no %, +, /, or = padding bloat).
 */
const base64UrlEncode = (str: string): string => {
  try {
    if (typeof TextEncoder !== 'undefined' && typeof btoa !== 'undefined') {
      const bytes = new TextEncoder().encode(str);
      let binary = '';
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(str, 'utf-8')
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
    }
  } catch {
    // ignore
  }
  return '';
};

/**
 * Decodes URL-safe Base64 OR legacy btoa(encodeURIComponent(...)) strings safely.
 * Also handles '+' converted to space ' ' by URLSearchParams.
 */
const decodeBase64Flexible = (raw: string): string | null => {
  if (!raw) return null;
  const normalized = raw.trim().replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);

  try {
    if (typeof atob !== 'undefined' && typeof TextDecoder !== 'undefined') {
      const binary = atob(padded);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const utf8 = new TextDecoder().decode(bytes);
      if (utf8.trim().startsWith('{')) return utf8;
      // Legacy format: btoa(encodeURIComponent(json))
      const decodedLegacy = safeDecodeURIComponent(binary);
      if (decodedLegacy.trim().startsWith('{')) return decodedLegacy;
      return utf8;
    }
    if (typeof Buffer !== 'undefined') {
      const rawBuf = Buffer.from(padded, 'base64').toString('utf-8');
      if (rawBuf.trim().startsWith('{')) return rawBuf;
      return safeDecodeURIComponent(rawBuf);
    }
  } catch {
    // Try legacy single-step decode if URL-encoded
    try {
      const once = safeDecodeURIComponent(raw);
      const norm2 = once.trim().replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/');
      const pad2 = norm2 + '='.repeat((4 - (norm2.length % 4)) % 4);
      const binary = atob(pad2);
      const decodedLegacy = safeDecodeURIComponent(binary);
      if (decodedLegacy.trim().startsWith('{')) return decodedLegacy;
      if (binary.trim().startsWith('{')) return binary;
    } catch {
      return null;
    }
  }
  return null;
};

/**
 * Checks whether a hostname is private/local (unreachable from a customer's phone camera).
 */
const isPrivateOrDevHost = (hostname: string): boolean => {
  const h = (hostname || '').toLowerCase();
  return (
    !h ||
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h.endsWith('.local') ||
    /^ais-dev-/.test(h) ||
    /^ais-pre-/.test(h) ||
    /\.run\.app$/.test(h) ||
    /^\d+\.\d+\.\d+\.\d+$/.test(h)
  );
};

/**
 * Resolves the publicly scannable base URL for QR verification links.
 * Priority:
 *  1. Admin-configured `config.publicWebUrl` (or `verificationUrl`)
 *  2. Current browser origin (if on a real public domain like Vercel)
 *  3. Live production fallback (`DEFAULT_PUBLIC_WEB_URL`)
 */
export const resolveVerificationBaseUrl = (config?: AppConfig): string => {
  const customWebUrl = (
    (config as any)?.publicWebUrl ||
    (config as any)?.verificationUrl ||
    ''
  ).trim();
  if (customWebUrl && /^https?:\/\//i.test(customWebUrl)) {
    return customWebUrl.replace(/\/+$/, '');
  }

  if (typeof window !== 'undefined') {
    const { protocol, hostname, origin, pathname } = window.location;
    if (
      (protocol === 'https:' || protocol === 'http:') &&
      !isPrivateOrDevHost(hostname)
    ) {
      const cleanPath = (pathname || '/').replace(/\/+$/, '');
      return `${origin}${cleanPath}`;
    }
  }

  return DEFAULT_PUBLIC_WEB_URL;
};

/**
 * Compactly encodes key voucher details into URL-safe Base64 for offline fallback.
 * Uses short keys to keep QR codes crisp and easy to scan on any phone camera.
 */
export const encodeVoucherData = (voucher: Voucher, config?: AppConfig): string => {
  try {
    const compact: Record<string, any> = {
      v: voucher.voucherNum,
      t: voucher.type,
      d: voucher.date?.split('T')[0] || '',
      p: (voucher.details?.paxName || voucher.details?.headName || '').slice(0, 40),
    };
    const hotel = voucher.details?.hotelName || voucher.details?.items?.[0]?.hotelName;
    if (hotel) compact.h = String(hotel).slice(0, 35);
    const ref = voucher.reference || voucher.details?.bookingRef;
    if (ref) compact.r = String(ref).slice(0, 25);
    const city = voucher.details?.city || voucher.details?.items?.[0]?.city;
    if (city) compact.ct = String(city).slice(0, 20);
    const sector = voucher.details?.sector || voucher.details?.items?.[0]?.sector;
    if (sector) compact.sc = String(sector).slice(0, 30);
    if (config?.companyName) compact.co = config.companyName.slice(0, 32);

    const encoded = base64UrlEncode(JSON.stringify(compact));
    // Keep QR URL short so modules remain large and instantly scannable
    return encoded.length <= 220 ? encoded : '';
  } catch (e) {
    console.error('Failed to encode voucher for QR:', e);
    return '';
  }
};

/**
 * Decodes either new compact payloads OR legacy VerifiedVoucherPayload formats.
 */
export const decodeVoucherData = (encodedData: string): VerifiedVoucherPayload | null => {
  try {
    const jsonStr = decodeBase64Flexible(encodedData);
    if (!jsonStr) return null;
    const raw = JSON.parse(jsonStr);
    if (!raw || typeof raw !== 'object') return null;

    // Legacy format
    if (raw.vNum) return raw as VerifiedVoucherPayload;

    // Compact format
    return {
      vNum: raw.v || '',
      type: raw.t || 'HV',
      date: raw.d || '',
      pax: raw.p || '',
      ref: raw.r || '',
      comp: raw.co || '',
      details: {
        paxName: raw.p || '',
        hotelName: raw.h || undefined,
        hotel: raw.h || undefined,
        city: raw.ct || undefined,
        sector: raw.sc || undefined,
        bookingRef: raw.r || undefined,
      },
    };
  } catch (e) {
    console.error('Failed to decode voucher payload:', e);
    return null;
  }
};

/**
 * Generates the full public verification web URL for a standard voucher.
 * Kept short and crisp so smartphone cameras scan it instantaneously.
 */
export const getVoucherVerificationUrl = (voucher: Voucher, config?: AppConfig): string => {
  const base = resolveVerificationBaseUrl(config);
  const vNum = encodeURIComponent((voucher.voucherNum || '').trim());
  const encoded = encodeVoucherData(voucher, config);
  const dataParam = encoded ? `&d=${encoded}` : '';

  if (vNum) {
    return `${base}/?verify=${vNum}${dataParam}`;
  }
  const id = voucher.id ? encodeURIComponent(voucher.id) : '';
  return `${base}/?verify=${id}&id=${id}${dataParam}`;
};

/**
 * Generates crisp, high-DPI QR Code Data URL (PNG image) with proper quiet zone.
 */
export const generateQRCodeDataUrl = async (
  text: string,
  options: { width?: number; margin?: number; color?: { dark: string; light: string } } = {}
): Promise<string> => {
  const { width = 320, margin = 2, color = { dark: '#0f172a', light: '#ffffff' } } = options;
  try {
    return await QRCode.toDataURL(text, {
      width,
      margin,
      color,
      errorCorrectionLevel: 'M',
    });
  } catch (err) {
    console.error('QR Code generation error:', err);
    return '';
  }
};

export const encodeDetailedVoucherData = (dv: {
  voucherNo: string;
  manualNo?: string;
  voucherDate: string;
  brandName: string;
  typeLabel: string;
  packageName: string;
  packageCode: string;
  familyHead: string;
  whatsapp: string;
  status: string;
  mutamers: any[];
  accommodations: any[];
  flights: any[];
}): string => {
  try {
    const totalNights = (dv.accommodations || []).reduce(
      (s, a) => s + (Number(a.nights) || 0),
      0
    );
    const compact: Record<string, any> = {
      v: dv.voucherNo,
      d: dv.voucherDate?.split('T')[0] || '',
      h: (dv.familyHead || '').slice(0, 36),
      t: (dv.typeLabel || 'PACKAGE').slice(0, 28),
      px: (dv.mutamers || []).length,
      nt: totalNights,
      st: dv.status || 'Draft',
    };
    if (dv.brandName) compact.b = dv.brandName.slice(0, 28);
    if (dv.accommodations && dv.accommodations.length > 0) {
      compact.ht = dv.accommodations.slice(0, 2).map((a: any) => [
        (a.city || '').slice(0, 12),
        (a.hotelName || '').slice(0, 26),
        a.checkin ? String(a.checkin).split('T')[0] : '',
        a.checkout ? String(a.checkout).split('T')[0] : '',
        Number(a.nights) || 0,
      ]);
    }
    const encoded = base64UrlEncode(JSON.stringify(compact));
    return encoded.length <= 240 ? encoded : '';
  } catch (e) {
    console.error('Failed to encode detailed voucher for QR:', e);
    return '';
  }
};

export const decodeDetailedVoucherData = (
  encodedData: string
): VerifiedDetailedVoucherPayload | null => {
  try {
    const jsonStr = decodeBase64Flexible(encodedData);
    if (!jsonStr) return null;
    const raw = JSON.parse(jsonStr);
    if (!raw || typeof raw !== 'object') return null;

    // Legacy format
    if (raw.vNo) return raw as VerifiedDetailedVoucherPayload;

    // Compact format
    const hotels = Array.isArray(raw.ht)
      ? raw.ht.map((arr: any) =>
          Array.isArray(arr)
            ? {
                city: arr[0] || '',
                hotel: arr[1] || '',
                checkin: arr[2] || '',
                checkout: arr[3] || '',
                nights: Number(arr[4]) || 0,
              }
            : arr
        )
      : undefined;

    return {
      vNo: raw.v || '',
      date: raw.d || '',
      brand: raw.b || '',
      type: raw.t || 'ALL IN ONE TRAVEL VOUCHER',
      head: raw.h || '',
      st: raw.st || 'Draft',
      paxCount: Number(raw.px) || 0,
      nights: Number(raw.nt) || 0,
      hotels,
    };
  } catch (e) {
    console.error('Failed to decode detailed voucher payload:', e);
    return null;
  }
};

export const getDetailedVoucherVerificationUrl = (
  dv: {
    id: string;
    voucherNo: string;
    manualNo?: string;
    voucherDate: string;
    brandName: string;
    typeLabel: string;
    packageName: string;
    packageCode: string;
    familyHead: string;
    whatsapp: string;
    status: string;
    mutamers: any[];
    accommodations: any[];
    flights: any[];
  },
  config?: AppConfig
): string => {
  const base = resolveVerificationBaseUrl(config);
  const vNo = encodeURIComponent((dv.voucherNo || '').trim());
  const encoded = encodeDetailedVoucherData(dv);
  const dataParam = encoded ? `&d=${encoded}` : '';

  if (vNo) {
    return `${base}/?verifyDetailed=${vNo}${dataParam}`;
  }
  const id = encodeURIComponent(dv.id || '');
  return `${base}/?verifyDetailed=${id}&id=${id}${dataParam}`;
};
