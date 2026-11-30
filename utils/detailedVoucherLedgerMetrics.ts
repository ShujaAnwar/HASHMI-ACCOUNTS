import { DetailedVoucher, LedgerEntry } from '../types';
import { formatDate, resolveNights } from './format';

export interface DetailedVoucherLedgerMetrics {
  isDetailedVoucher: boolean;
  dv?: DetailedVoucher;
  rate: string;
  rooms: string;
  nights: string;
  roe: string;
  numericRoe?: number;
}

const formatRateValue = (val: number): string => {
  if (!Number.isFinite(val) || val <= 0) return '-';
  return val.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
};

const formatDateCandidates = (raw?: string): string[] => {
  if (!raw) return [];
  const lower = String(raw).toLowerCase();
  const candidates = [lower, formatDate(raw).toLowerCase()];
  const parsed = new Date(raw);
  if (!isNaN(parsed.getTime())) {
    const dd = String(parsed.getDate()).padStart(2, '0');
    const mm = String(parsed.getMonth() + 1).padStart(2, '0');
    const yyyy = parsed.getFullYear();
    const yy = String(yyyy).slice(-2);
    candidates.push(
      `${dd}/${mm}/${yyyy}`,
      `${dd}-${mm}-${yyyy}`,
      `${dd}/${mm}/${yy}`,
      `${dd}-${mm}-${yy}`
    );
  }
  return candidates.filter(Boolean);
};

export const isDetailedVoucherLedgerEntry = (
  entry: Partial<LedgerEntry> | any,
  detailedVouchers: DetailedVoucher[] = []
): boolean => {
  const desc = String(entry?.description || '');
  if (
    desc.startsWith('[DV]') ||
    desc.startsWith('Margin | [DV]') ||
    desc.includes('[DV] ')
  ) {
    return true;
  }
  const vNum = String(entry?.voucherNum || '').trim().toLowerCase();
  if (!entry?.voucherId && vNum && detailedVouchers.length > 0) {
    return detailedVouchers.some(
      (dv) => String(dv.voucherNo || '').trim().toLowerCase() === vNum
    );
  }
  return false;
};

export const resolveDetailedVoucherLedgerMetrics = (
  entry: Partial<LedgerEntry> | any,
  detailedVouchers: DetailedVoucher[] = []
): DetailedVoucherLedgerMetrics => {
  const desc = String(entry?.description || '');
  const descLower = desc.toLowerCase();
  const vNum = String(entry?.voucherNum || '').trim().toLowerCase();

  const dv = vNum
    ? detailedVouchers.find(
        (d) => String(d.voucherNo || '').trim().toLowerCase() === vNum
      )
    : undefined;

  const isDV =
    desc.startsWith('[DV]') ||
    desc.startsWith('Margin | [DV]') ||
    desc.includes('[DV] ') ||
    (!entry?.voucherId && Boolean(dv));

  if (!isDV) {
    return {
      isDetailedVoucher: false,
      rate: '-',
      rooms: '-',
      nights: '-',
      roe: '-',
    };
  }

  // Margin or manual package adjustment rows don't carry room/night/unit-rate breakdown
  if (
    descLower.startsWith('margin | [dv]') ||
    descLower.includes('package adjustment:')
  ) {
    return {
      isDetailedVoucher: true,
      dv,
      rate: '-',
      rooms: '-',
      nights: '-',
      roe: dv?.roe && dv.roe > 0 ? String(dv.roe) : '-',
      numericRoe: dv?.roe && dv.roe > 0 ? dv.roe : undefined,
    };
  }

  const isVendorSide = (Number(entry?.credit) || 0) > (Number(entry?.debit) || 0);
  const entryAmt = Math.max(Number(entry?.debit) || 0, Number(entry?.credit) || 0);

  // Fallback regex extractors from description text
  const rateColonMatch = desc.match(/\bRate:\s*(\d+(?:\.\d+)?)/i);
  const rateParenMatch = desc.match(/\(Rate\s+(\d+(?:\.\d+)?)\s*[×x*]\s*ROE\s+(\d+(?:\.\d+)?)\)/i);
  const roeColonMatch = desc.match(/\bROE:\s*(\d+(?:\.\d+)?)/i);
  const rmNtsMatch = desc.match(/\b(\d+)\s*Rm\s*[×x]\s*(\d+)\s*Nts\b/i);
  const paxQtyMatch = desc.match(/[×x]\s*(\d+)\s*Pax\b/i);
  const genericQtyMatch = desc.match(/[×x]\s*(\d+)\b/i);

  const fallbackRate = rateColonMatch
    ? Number(rateColonMatch[1])
    : rateParenMatch
      ? Number(rateParenMatch[1])
      : undefined;
  const fallbackRoe = roeColonMatch
    ? Number(roeColonMatch[1])
    : rateParenMatch
      ? Number(rateParenMatch[2])
      : undefined;

  // 1. Hotel segment
  if (descLower.includes('[dv] hotel:')) {
    const accs = dv?.accommodations || [];
    let matchedAcc = accs[0];

    if (accs.length > 1) {
      const scored = accs.map((a) => {
        let score = 0;
        if (a.hotelName && descLower.includes(a.hotelName.toLowerCase())) score += 4;
        else if (a.city && descLower.includes(a.city.toLowerCase())) score += 2;

        const ciMatch = formatDateCandidates(a.checkin).some((c) => descLower.includes(c));
        const coMatch = formatDateCandidates(a.checkout).some((c) => descLower.includes(c));
        if (ciMatch) score += 2;
        if (coMatch) score += 2;

        const segRate = isVendorSide
          ? Number(a.vendorRate ?? a.customerRate) || 0
          : Number(a.customerRate) || 0;
        const rooms = Math.max(1, Number(a.numRooms) || 1);
        const nights = Math.max(0, Number(a.nights) || resolveNights({ fromDate: a.checkin, toDate: a.checkout, nights: a.nights }) || 0);
        const nFactor = nights > 0 ? nights : 1;
        const segRoe = Number(a.roe) > 0 ? Number(a.roe) : (dv?.roe && dv.roe > 0 ? dv.roe : 1);
        const expectedPKR = segRate * rooms * nFactor * segRoe;
        if (entryAmt > 0 && expectedPKR > 0 && Math.abs(expectedPKR - entryAmt) <= 2) {
          score += 5;
        }
        return { acc: a, score };
      });
      scored.sort((a, b) => b.score - a.score);
      matchedAcc = scored[0]?.acc;
    }

    const segRate = matchedAcc
      ? (isVendorSide
          ? Number(matchedAcc.vendorRate ?? matchedAcc.customerRate) || 0
          : Number(matchedAcc.customerRate) || 0)
      : 0;
    const finalRate = fallbackRate !== undefined && fallbackRate > 0 ? fallbackRate : segRate;

    const roomsNum = matchedAcc
      ? Number(matchedAcc.numRooms) || (rmNtsMatch ? Number(rmNtsMatch[1]) : 1)
      : (rmNtsMatch ? Number(rmNtsMatch[1]) : undefined);

    const resolvedAccNights = matchedAcc
      ? (Number(matchedAcc.nights) > 0
          ? Number(matchedAcc.nights)
          : resolveNights({ fromDate: matchedAcc.checkin, toDate: matchedAcc.checkout, nights: matchedAcc.nights }))
      : 0;
    const nightsNum =
      resolvedAccNights > 0
        ? resolvedAccNights
        : rmNtsMatch
          ? Number(rmNtsMatch[2])
          : undefined;

    const segRoe =
      fallbackRoe !== undefined && fallbackRoe > 0
        ? fallbackRoe
        : matchedAcc && Number(matchedAcc.roe) > 0
          ? Number(matchedAcc.roe)
          : dv?.roe && dv.roe > 0
            ? dv.roe
            : 1;

    return {
      isDetailedVoucher: true,
      dv,
      rate: finalRate > 0 ? formatRateValue(finalRate) : '-',
      rooms: roomsNum !== undefined && roomsNum > 0 ? String(roomsNum) : '-',
      nights: nightsNum !== undefined && nightsNum > 0 ? String(nightsNum) : '-',
      roe: String(segRoe),
      numericRoe: segRoe,
    };
  }

  // 2. Transport segment
  if (descLower.includes('[dv] transport:')) {
    const trs = dv?.transports || [];
    let matchedTr = trs[0];

    if (trs.length > 1) {
      const scored = trs.map((t) => {
        let score = 0;
        const sectorTitle = t.isMultiSector
          ? t.subSectors?.map((s) => s.route).filter(Boolean).join(' -> ') || ''
          : t.sector === 'CUSTOM'
            ? t.customLabel || ''
            : t.sector || t.transportType || '';
        if (sectorTitle && descLower.includes(sectorTitle.toLowerCase())) score += 4;
        if (t.vehicle && descLower.includes(t.vehicle.toLowerCase())) score += 2;

        const segRate = isVendorSide
          ? Number(t.vendorRate ?? t.customerRate) || 0
          : Number(t.customerRate) || 0;
        const qty = Math.max(1, Number(t.numVehicles) || 1);
        const segRoe = Number(t.roe) > 0 ? Number(t.roe) : (dv?.roe && dv.roe > 0 ? dv.roe : 1);
        const expectedPKR = segRate * qty * segRoe;
        if (entryAmt > 0 && expectedPKR > 0 && Math.abs(expectedPKR - entryAmt) <= 2) {
          score += 5;
        }
        return { tr: t, score };
      });
      scored.sort((a, b) => b.score - a.score);
      matchedTr = scored[0]?.tr;
    }

    const segRate = matchedTr
      ? (isVendorSide
          ? Number(matchedTr.vendorRate ?? matchedTr.customerRate) || 0
          : Number(matchedTr.customerRate) || 0)
      : 0;
    const finalRate = fallbackRate !== undefined && fallbackRate > 0 ? fallbackRate : segRate;

    const qtyNum = matchedTr
      ? Math.max(1, Number(matchedTr.numVehicles) || 1)
      : genericQtyMatch
        ? Number(genericQtyMatch[1])
        : 1;

    const segRoe =
      fallbackRoe !== undefined && fallbackRoe > 0
        ? fallbackRoe
        : matchedTr && Number(matchedTr.roe) > 0
          ? Number(matchedTr.roe)
          : dv?.roe && dv.roe > 0
            ? dv.roe
            : 1;

    return {
      isDetailedVoucher: true,
      dv,
      rate: finalRate > 0 ? formatRateValue(finalRate) : '-',
      rooms: String(qtyNum),
      nights: '-',
      roe: String(segRoe),
      numericRoe: segRoe,
    };
  }

  // 3. Visa segment
  if (descLower.includes('[dv] visa:')) {
    const vd = dv?.visaDetails;
    const segRate = vd
      ? (isVendorSide
          ? Number(vd.vendorRate ?? vd.customerRate) || 0
          : Number(vd.customerRate) || 0)
      : 0;
    const finalRate = fallbackRate !== undefined && fallbackRate > 0 ? fallbackRate : segRate;

    const qtyNum =
      vd && Number(vd.quantity) > 0
        ? Number(vd.quantity)
        : paxQtyMatch
          ? Number(paxQtyMatch[1])
          : dv?.mutamers?.length || undefined;

    const segRoe =
      fallbackRoe !== undefined && fallbackRoe > 0
        ? fallbackRoe
        : vd && Number(vd.roe) > 0
          ? Number(vd.roe)
          : dv?.roe && dv.roe > 0
            ? dv.roe
            : 1;

    return {
      isDetailedVoucher: true,
      dv,
      rate: finalRate > 0 ? formatRateValue(finalRate) : '-',
      rooms: qtyNum !== undefined && qtyNum > 0 ? String(qtyNum) : '-',
      nights: '-',
      roe: String(segRoe),
      numericRoe: segRoe,
    };
  }

  // 4. Ticket / Flight segment
  if (descLower.includes('[dv] ticket:')) {
    const tk = dv?.ticketDetails;
    const segRate = tk
      ? (isVendorSide
          ? Number(tk.vendorRate ?? tk.customerRate) || 0
          : Number(tk.customerRate) || 0)
      : 0;
    const finalRate = fallbackRate !== undefined && fallbackRate > 0 ? fallbackRate : segRate;

    const qtyNum =
      tk && Number(tk.quantity) > 0
        ? Number(tk.quantity)
        : genericQtyMatch
          ? Number(genericQtyMatch[1])
          : dv?.mutamers?.length || undefined;

    const segRoe =
      fallbackRoe !== undefined && fallbackRoe > 0
        ? fallbackRoe
        : tk && Number(tk.roe) > 0
          ? Number(tk.roe)
          : dv?.roe && dv.roe > 0
            ? dv.roe
            : 1;

    return {
      isDetailedVoucher: true,
      dv,
      rate: finalRate > 0 ? formatRateValue(finalRate) : '-',
      rooms: qtyNum !== undefined && qtyNum > 0 ? String(qtyNum) : '-',
      nights: '-',
      roe: String(segRoe),
      numericRoe: segRoe,
    };
  }

  // 5. Lump-sum [DV] entry (without service-level breakdown)
  const totalAccRooms = (dv?.accommodations || []).reduce(
    (sum, a) => sum + Math.max(1, Number(a.numRooms) || 1),
    0
  );
  const totalNights = (dv?.accommodations || []).reduce(
    (sum, a) =>
      sum +
      (Number(a.nights) > 0
        ? Number(a.nights)
        : resolveNights({ fromDate: a.checkin, toDate: a.checkout, nights: a.nights })),
    0
  );
  const lumpRoe =
    fallbackRoe !== undefined && fallbackRoe > 0
      ? fallbackRoe
      : dv?.roe && dv.roe > 0
        ? dv.roe
        : 1;

  return {
    isDetailedVoucher: true,
    dv,
    rate:
      fallbackRate !== undefined && fallbackRate > 0
        ? formatRateValue(fallbackRate)
        : entryAmt > 0 && lumpRoe > 1
          ? formatRateValue(entryAmt / lumpRoe)
          : '-',
    rooms: totalAccRooms > 0 ? String(totalAccRooms) : '-',
    nights: totalNights > 0 ? String(totalNights) : '-',
    roe: String(lumpRoe),
    numericRoe: lumpRoe,
  };
};
