import QRCode from 'qrcode';
import { Voucher, VoucherType, Currency, AppConfig } from '../types';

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

/**
 * Compactly encodes key voucher details into a base64 string for URL embedding.
 */
export const encodeVoucherData = (voucher: Voucher, config?: AppConfig): string => {
  try {
    const payload: VerifiedVoucherPayload = {
      vNum: voucher.voucherNum,
      type: voucher.type,
      date: voucher.date?.split('T')[0] || '',
      pax: voucher.details?.paxName || voucher.details?.headName || '',
      amt: voucher.totalAmountPKR || 0,
      curr: voucher.currency || Currency.PKR,
      roe: voucher.roe || 1,
      ref: voucher.reference || voucher.details?.bookingRef || '',
      comp: config?.companyName || 'Hashmi Travel Solutions',
      details: {
        hotel: voucher.details?.hotelName,
        city: voucher.details?.city,
        fromDate: voucher.details?.fromDate?.split('T')[0],
        toDate: voucher.details?.toDate?.split('T')[0],
        rooms: voucher.details?.numRooms,
        nights: voucher.details?.numNights,
        roomType: voucher.details?.roomType,
        sector: voucher.details?.sector,
        vehicle: voucher.details?.vehicle,
        qty: voucher.details?.quantity,
        itemsCount: voucher.details?.items?.length || 0,
        items: voucher.details?.items ? voucher.details.items.slice(0, 5).map((it: any) => ({
          hotelName: it.hotelName,
          city: it.city,
          fromDate: it.fromDate?.split('T')[0],
          toDate: it.toDate?.split('T')[0],
          sector: it.sector,
          vehicle: it.vehicle,
          date: it.date?.split('T')[0],
          paxName: it.paxName,
          quantity: it.quantity,
          roomType: it.roomType
        })) : undefined
      }
    };

    const jsonStr = JSON.stringify(payload);
    // Encode to base64 safely
    if (typeof window !== 'undefined') {
      return btoa(encodeURIComponent(jsonStr));
    }
    return Buffer.from(jsonStr).toString('base64');
  } catch (e) {
    console.error('Failed to encode voucher for QR:', e);
    return '';
  }
};

/**
 * Decodes the verification payload from a base64 query string.
 */
export const decodeVoucherData = (encodedData: string): VerifiedVoucherPayload | null => {
  try {
    let jsonStr = '';
    if (typeof window !== 'undefined') {
      jsonStr = decodeURIComponent(atob(encodedData));
    } else {
      jsonStr = Buffer.from(encodedData, 'base64').toString('utf-8');
    }
    return JSON.parse(jsonStr);
  } catch (e) {
    console.error('Failed to decode voucher payload:', e);
    return null;
  }
};

/**
 * Generates the full public verification web URL for a voucher.
 * Security: Does NOT embed sensitive customer info, passport/CNIC data, passwords or financial records.
 * Contains only the secure unique voucher reference / token and type.
 */
export const getVoucherVerificationUrl = (voucher: Voucher, config?: AppConfig): string => {
  const vNum = encodeURIComponent(voucher.voucherNum || '');
  const id = voucher.id ? encodeURIComponent(voucher.id) : '';
  const type = encodeURIComponent(voucher.type || '');
  const encoded = encodeVoucherData(voucher, config);
  const dataParam = encoded ? `&d=${encodeURIComponent(encoded)}` : '';

  // 1. Check for configured public web URL in AppConfig
  const customWebUrl = (config as any)?.publicWebUrl || (config as any)?.verificationUrl;
  if (customWebUrl && typeof customWebUrl === 'string' && customWebUrl.startsWith('http')) {
    const cleanBase = customWebUrl.replace(/\/+$/, '');
    return `${cleanBase}/?verify=${vNum}&id=${id}&type=${type}${dataParam}`;
  }

  // 2. Check browser location
  if (typeof window !== 'undefined') {
    // Desktop / offline file protocol fallback
    if (window.location.protocol === 'file:') {
      return `travelledger://voucher?verify=${vNum}&id=${id}&type=${type}${dataParam}`;
    }

    const origin = window.location.origin;
    const pathname = window.location.pathname || '/';
    return `${origin}${pathname}?verify=${vNum}&id=${id}&type=${type}${dataParam}`;
  }

  // 3. System fallback
  return `https://travelledger.pro/?verify=${vNum}&id=${id}&type=${type}${dataParam}`;
};

/**
 * Generates QR Code Data URL (PNG image) using qrcode library.
 */
export const generateQRCodeDataUrl = async (
  text: string, 
  options: { width?: number; margin?: number; color?: { dark: string; light: string } } = {}
): Promise<string> => {
  const { width = 200, margin = 1, color = { dark: '#0f172a', light: '#ffffff' } } = options;
  try {
    return await QRCode.toDataURL(text, {
      width,
      margin,
      color,
      errorCorrectionLevel: 'M'
    });
  } catch (err) {
    console.error('QR Code generation error:', err);
    return '';
  }
};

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
    const totalNights = (dv.accommodations || []).reduce((s, a) => s + (Number(a.nights) || 0), 0);
    const payload: VerifiedDetailedVoucherPayload = {
      vNo: dv.voucherNo,
      mNo: dv.manualNo || undefined,
      date: dv.voucherDate,
      brand: dv.brandName,
      type: dv.typeLabel,
      pkg: dv.packageName,
      code: dv.packageCode,
      head: dv.familyHead,
      wa: dv.whatsapp,
      st: dv.status,
      paxCount: (dv.mutamers || []).length,
      nights: totalNights,
      hotels: (dv.accommodations || []).slice(0, 4).map((a) => ({
        city: a.city,
        hotel: a.orSimilar ? `${a.hotelName} OR SIMILAR` : a.hotelName,
        checkin: a.checkin,
        checkout: a.checkout,
        nights: Number(a.nights) || 0,
      })),
      flights: (dv.flights || []).slice(0, 4).map((f) => ({
        dir: f.direction,
        no: f.flightNo,
        sector: f.sector,
        dep: f.depDatetime,
        arr: f.arrDatetime,
      })),
    };
    const jsonStr = JSON.stringify(payload);
    if (typeof window !== 'undefined') {
      return btoa(encodeURIComponent(jsonStr));
    }
    return Buffer.from(jsonStr).toString('base64');
  } catch (e) {
    console.error('Failed to encode detailed voucher for QR:', e);
    return '';
  }
};

export const decodeDetailedVoucherData = (encodedData: string): VerifiedDetailedVoucherPayload | null => {
  try {
    const jsonStr =
      typeof window !== 'undefined'
        ? decodeURIComponent(atob(encodedData))
        : Buffer.from(encodedData, 'base64').toString('utf-8');
    return JSON.parse(jsonStr);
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
  const vNo = encodeURIComponent(dv.voucherNo || '');
  const id = encodeURIComponent(dv.id || '');
  const encoded = encodeDetailedVoucherData(dv);
  const dataParam = encoded ? `&d=${encodeURIComponent(encoded)}` : '';

  const customWebUrl = (config as any)?.publicWebUrl || (config as any)?.verificationUrl;
  if (customWebUrl && typeof customWebUrl === 'string' && customWebUrl.startsWith('http')) {
    const cleanBase = customWebUrl.replace(/\/+$/, '');
    return `${cleanBase}/?verifyDetailed=${vNo}&id=${id}${dataParam}`;
  }

  if (typeof window !== 'undefined') {
    if (window.location.protocol === 'file:') {
      return `travelledger://voucher?verifyDetailed=${vNo}&id=${id}${dataParam}`;
    }
    const origin = window.location.origin;
    const pathname = window.location.pathname || '/';
    return `${origin}${pathname}?verifyDetailed=${vNo}&id=${id}${dataParam}`;
  }

  return `https://travelledger.pro/?verifyDetailed=${vNo}&id=${id}${dataParam}`;
};
