import { supabase } from './supabase';
import { invalidateDbCache } from './db';
import {
  Account,
  AccountType,
  Currency,
  DetailedVoucher,
  DetailedVoucherAccommodation,
  DetailedVoucherAuditEntry,
  DetailedVoucherFlight,
  DetailedVoucherMutamer,
  DetailedVoucherStatus,
  DetailedVoucherTransport,
} from '../types';
import {
  computeDetailedVoucherServiceTotals,
  DEFAULT_DETAILED_VOUCHER_PREFIX,
  DEFAULT_DETAILED_VOUCHER_URDU_TERMS,
  DETAILED_VOUCHER_MASTER_HOTELS,
  formatSlashVoucherDate,
} from '../utils/detailedVoucherDefaults';

const LOCAL_STORAGE_KEY = 'tlp_detailed_vouchers_v1';
const PENDING_SYNC_KEY = 'tlp_detailed_vouchers_pending_sync_v1';
const DELETED_SYNC_KEY = 'tlp_detailed_vouchers_deleted_v1';

const isMissingTableError = (err: any): boolean => {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  );
};

const isMissingColumnError = (err: any): boolean => {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    msg.includes('could not find the') ||
    (msg.includes('column') && msg.includes('does not exist'))
  );
};

const generateUuid = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

const readLocalVouchers = (): DetailedVoucher[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeLocalVouchers = (items: DetailedVoucher[]): void => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(items));
  } catch (e) {
    console.warn('Unable to cache detailed vouchers locally:', e);
  }
};

const readPendingSyncMap = (): Record<string, string> => {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(PENDING_SYNC_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const markPendingSync = (id: string, reason: string): void => {
  if (typeof window === 'undefined') return;
  try {
    const map = readPendingSyncMap();
    map[id] = reason || 'Pending cloud sync';
    localStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
};

const clearPendingSync = (id: string): void => {
  if (typeof window === 'undefined') return;
  try {
    const map = readPendingSyncMap();
    if (id in map) {
      delete map[id];
      localStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(map));
    }
  } catch {
    // Ignore storage errors
  }
};

const readDeletedSet = (): Set<string> => {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(DELETED_SYNC_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed) : new Set();
  } catch {
    return new Set();
  }
};

const markDeletedId = (id: string): void => {
  if (typeof window === 'undefined') return;
  try {
    const set = readDeletedSet();
    set.add(id);
    const trimmed = Array.from(set).slice(-200);
    localStorage.setItem(DELETED_SYNC_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage errors
  }
};

const extractMissingColumnName = (err: any): string | null => {
  const msg = String(err?.message || '') + ' ' + String(err?.details || '');
  const pgrstMatch = msg.match(/Could not find the ['"]([^'"]+)['"] column/i);
  if (pgrstMatch) return pgrstMatch[1];
  const pgQuoteMatch = msg.match(/column "([^"]+)" of relation/i);
  if (pgQuoteMatch) return pgQuoteMatch[1];
  const pgDotMatch = msg.match(/column [a-z0-9_]+\.([a-z0-9_]+) does not exist/i);
  if (pgDotMatch) return pgDotMatch[1];
  const pgPlainMatch = msg.match(/column ([a-z0-9_]+) does not exist/i);
  if (pgPlainMatch) return pgPlainMatch[1];
  return null;
};

const mapRowToDetailedVoucher = (
  row: any,
  mutamers: any[] = [],
  accommodations: any[] = [],
  transports: any[] = [],
  flights: any[] = [],
  localFallbackRecord?: DetailedVoucher
): DetailedVoucher => {
  const sortByOrder = (a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0);

  return {
    id: row.id,
    voucherNo: row.voucher_no || localFallbackRecord?.voucherNo || '',
    manualNo: row.manual_no || '',
    bookingRef: row.booking_ref || localFallbackRecord?.bookingRef || '',
    voucherDate: row.date || new Date().toISOString().split('T')[0],
    customerId: row.customer_id || '',
    vendorId: row.vendor_id || '',
    brandName: row.brand_name || '',
    typeLabel: row.type_label || 'ALL IN ONE TRAVEL VOUCHER',
    packageName: row.package_name || '',
    packageCode: row.package_code || '',
    whatsapp: row.whatsapp || '',
    familyHead: row.family_head || '',
    status: (row.status as DetailedVoucherStatus) || 'Draft',
    specialInstructions: row.special_instructions || '',
    termsList:
      Array.isArray(row.terms_json) && row.terms_json.length > 0
        ? row.terms_json
        : DEFAULT_DETAILED_VOUCHER_URDU_TERMS,
    visaDetails: row.visa_details || localFallbackRecord?.visaDetails,
    ticketDetails: row.ticket_details || localFallbackRecord?.ticketDetails,
    currency:
      (row.currency as Currency) ||
      localFallbackRecord?.currency ||
      Currency.PKR,
    roe: Number(row.roe ?? localFallbackRecord?.roe ?? 1) || 1,
    customerAmount:
      Number(row.customer_amount ?? localFallbackRecord?.customerAmount ?? 0) ||
      0,
    vendorAmount:
      Number(row.vendor_amount ?? localFallbackRecord?.vendorAmount ?? 0) || 0,
    incomeAccountId:
      row.income_account_id || localFallbackRecord?.incomeAccountId || '',
    showRatesOnDocument:
      row.show_rates_on_document !== undefined
        ? Boolean(row.show_rates_on_document)
        : Boolean(localFallbackRecord?.showRatesOnDocument),
    auditLog: Array.isArray(row.audit_log) ? row.audit_log : [],
    createdBy: row.created_by || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    mutamers: mutamers.sort(sortByOrder).map(
      (m): DetailedVoucherMutamer => ({
        id: m.id || generateUuid(),
        passportNo: m.passport || '',
        mutamerName: m.name || '',
        gender: m.gender === 'F' ? 'F' : 'M',
        paxType:
          m.pax_type === 'Child' || m.pax_type === 'Infant' ? m.pax_type : 'Adult',
        bed: m.bed === 'No' ? 'No' : 'Yes',
        mofaNo: m.mofa_no || '',
        grpNo: m.grp_no || '',
        visaNo: m.visa_no || '',
        pnr: m.pnr || '',
      })
    ),
    accommodations: accommodations.sort(sortByOrder).map(
      (a, idx): DetailedVoucherAccommodation => {
        const localMatch = localFallbackRecord?.accommodations?.[idx];
        return {
          id: a.id || generateUuid(),
          city: a.city || 'Makkah',
          country: a.country || localMatch?.country || 'Saudi Arabia',
          hotelName: a.hotel || '',
          orSimilar: Boolean(a.or_similar),
          view: a.view || 'Standard',
          meal: a.meal || 'RO',
          meals: Array.isArray(a.meals) ? a.meals : localMatch?.meals || [],
          confirmationNo: a.conf_no || '',
          roomType: a.room_type || 'Sharing (Gender)',
          numRooms: a.num_rooms ?? localMatch?.numRooms ?? 1,
          adults: a.adults ?? localMatch?.adults ?? 2,
          children: a.children ?? localMatch?.children ?? 0,
          checkInTimeNote:
            a.check_in_time_note ||
            localMatch?.checkInTimeNote ||
            '4:00 PM - 06:00 PM',
          checkin: a.checkin || '',
          checkout: a.checkout || '',
          nights: Number(a.nights) || 0,
          customerRate:
            Number(a.customer_rate ?? localMatch?.customerRate ?? 0) || 0,
          vendorRate: Number(a.vendor_rate ?? localMatch?.vendorRate ?? 0) || 0,
          roe:
            Number(
              a.roe ??
                localMatch?.roe ??
                (row.currency === 'SAR' ? row.roe : 1)
            ) || 1,
          vendorId: a.vendor_id || localMatch?.vendorId || '',
        };
      }
    ),
    transports: transports.sort(sortByOrder).map(
      (t, idx): DetailedVoucherTransport => {
        const localMatch = localFallbackRecord?.transports?.[idx];
        return {
          id: t.id || generateUuid(),
          travelDate: t.travel_date || '',
          sector: t.sector || localMatch?.sector || '',
          customLabel: t.custom_label || localMatch?.customLabel || '',
          vehicle: t.vehicle || localMatch?.vehicle || 'Car',
          numVehicles: t.num_vehicles ?? localMatch?.numVehicles ?? 1,
          isMultiSector:
            t.is_multi_sector !== undefined
              ? Boolean(t.is_multi_sector)
              : Boolean(localMatch?.isMultiSector),
          subSectors: Array.isArray(t.sub_sectors)
            ? t.sub_sectors
            : localMatch?.subSectors || [],
          transporter: t.transporter || 'COMPANY TRANSPORT',
          transportType: t.type || 'Company Transport',
          driverName: t.driver_name || localMatch?.driverName || '',
          driverContact: t.driver_contact || localMatch?.driverContact || '',
          transportBooked:
            t.transport_booked !== undefined
              ? Boolean(t.transport_booked)
              : Boolean(localMatch?.transportBooked),
          confirmedVendorName:
            t.confirmed_vendor_name || localMatch?.confirmedVendorName || '',
          description: t.description || '',
          customerRate:
            Number(t.customer_rate ?? localMatch?.customerRate ?? 0) || 0,
          vendorRate: Number(t.vendor_rate ?? localMatch?.vendorRate ?? 0) || 0,
          roe:
            Number(
              t.roe ??
                localMatch?.roe ??
                (row.currency === 'SAR' ? row.roe : 1)
            ) || 1,
          vendorId: t.vendor_id || localMatch?.vendorId || '',
        };
      }
    ),
    flights: flights.sort(sortByOrder).map(
      (f, idx): DetailedVoucherFlight => {
        const localMatch = localFallbackRecord?.flights?.[idx];
        return {
          id: f.id || generateUuid(),
          direction: f.direction === 'arrival' ? 'arrival' : 'departure',
          flightNo: f.flight_no || '',
          airline: f.airline || localMatch?.airline || '',
          pnr: f.pnr || localMatch?.pnr || '',
          sector: f.sector || '',
          depDatetime: f.dep_datetime || '',
          arrDatetime: f.arr_datetime || '',
        };
      }
    ),
  };
};

let localFallbackActive = false;
let lastSyncError: string | null = null;
let autoSyncInProgress = false;

const upsertVoucherRecordToCloud = async (
  record: DetailedVoucher
): Promise<string> => {
  const now = record.updatedAt || new Date().toISOString();
  let effectiveId = record.id;

  const buildParentPayload = (targetId: string): Record<string, any> => ({
    id: targetId,
    voucher_no: record.voucherNo,
    manual_no: record.manualNo || null,
    booking_ref: record.bookingRef || null,
    date: record.voucherDate || now.split('T')[0],
    customer_id: record.customerId || null,
    vendor_id: record.vendorId || null,
    brand_name: record.brandName,
    type_label: record.typeLabel,
    package_name: record.packageName,
    package_code: record.packageCode,
    whatsapp: record.whatsapp,
    family_head: record.familyHead,
    status: record.status,
    special_instructions: record.specialInstructions,
    terms_json: record.termsList,
    visa_details: record.visaDetails || null,
    ticket_details: record.ticketDetails || null,
    currency: record.currency || Currency.PKR,
    roe: Number(record.roe) || 1,
    customer_amount: Number(record.customerAmount) || 0,
    vendor_amount: Number(record.vendorAmount) || 0,
    income_account_id: record.incomeAccountId || null,
    show_rates_on_document: Boolean(record.showRatesOnDocument),
    audit_log: record.auditLog,
    created_by: record.createdBy,
    updated_at: now,
  });

  const LEGACY_REMOVABLE_KEYS = [
    'booking_ref',
    'visa_details',
    'ticket_details',
    'currency',
    'roe',
    'customer_amount',
    'vendor_amount',
    'income_account_id',
    'show_rates_on_document',
  ];

  let currentPayload: Record<string, any> = buildParentPayload(effectiveId);
  let parentErr: any = null;
  let adoptedExistingId = false;

  for (let attempt = 0; attempt < 22; attempt++) {
    const res = await supabase
      .from('detailed_vouchers')
      .upsert(currentPayload);
    parentErr = res.error;
    if (!parentErr) break;

    const code = String(parentErr.code || '').toUpperCase();
    const msg = String(parentErr.message || '').toLowerCase();
    if (
      !adoptedExistingId &&
      (code === '23505' || msg.includes('voucher_no'))
    ) {
      const { data: existingByNo } = await supabase
        .from('detailed_vouchers')
        .select('id')
        .ilike('voucher_no', record.voucherNo)
        .limit(1)
        .maybeSingle();
      if (existingByNo?.id) {
        adoptedExistingId = true;
        effectiveId = existingByNo.id;
        currentPayload = { ...currentPayload, id: effectiveId };
        continue;
      }
    }

    if (!isMissingColumnError(parentErr)) break;

    const missingCol = extractMissingColumnName(parentErr);
    if (missingCol && missingCol in currentPayload) {
      const next = { ...currentPayload };
      delete next[missingCol];
      currentPayload = next;
      continue;
    }

    let strippedAny = false;
    const next = { ...currentPayload };
    for (const k of LEGACY_REMOVABLE_KEYS) {
      if (k in next) {
        delete next[k];
        strippedAny = true;
      }
    }
    if (!strippedAny) break;
    currentPayload = next;
  }

  if (parentErr) {
    throw parentErr;
  }

  await Promise.all([
    supabase.from('voucher_mutamers').delete().eq('voucher_id', effectiveId),
    supabase.from('voucher_accommodations').delete().eq('voucher_id', effectiveId),
    supabase.from('voucher_transports').delete().eq('voucher_id', effectiveId),
    supabase.from('voucher_flights').delete().eq('voucher_id', effectiveId),
  ]);

  const saveChildSafe = async (
    table: string,
    fullRows: any[],
    legacyMapper: (r: any) => any
  ) => {
    if (fullRows.length === 0) return;
    let rowsToInsert = fullRows;
    let usedLegacyMapper = false;

    for (let attempt = 0; attempt < 25; attempt++) {
      const { error } = await supabase.from(table).insert(rowsToInsert);
      if (!error) return;
      if (!isMissingColumnError(error)) {
        console.warn(`Child table ${table} insert error:`, error);
        return;
      }
      const missingCol = extractMissingColumnName(error);
      if (missingCol && missingCol in rowsToInsert[0]) {
        rowsToInsert = rowsToInsert.map((r) => {
          const copy = { ...r };
          delete copy[missingCol];
          return copy;
        });
        continue;
      }
      if (!usedLegacyMapper) {
        usedLegacyMapper = true;
        rowsToInsert = fullRows.map(legacyMapper);
        continue;
      }
      return;
    }
  };

  await Promise.all([
    saveChildSafe(
      'voucher_mutamers',
      (record.mutamers || []).map((m, idx) => ({
        voucher_id: effectiveId,
        sort_order: idx,
        passport: (m.passportNo || '').trim().toUpperCase(),
        name: (m.mutamerName || '').trim(),
        gender: m.gender,
        pax_type: m.paxType,
        bed: m.bed,
        mofa_no: m.mofaNo,
        grp_no: m.grpNo,
        visa_no: m.visaNo,
        pnr: m.pnr,
      })),
      (r) => r
    ),
    saveChildSafe(
      'voucher_accommodations',
      (record.accommodations || []).map((a, idx) => ({
        voucher_id: effectiveId,
        sort_order: idx,
        city: a.city,
        country: a.country || 'Saudi Arabia',
        hotel: a.hotelName,
        or_similar: a.orSimilar,
        view: a.view,
        meal: a.meal,
        meals: a.meals || [],
        conf_no: a.confirmationNo,
        room_type: a.roomType,
        num_rooms: a.numRooms ?? 1,
        adults: a.adults ?? 2,
        children: a.children ?? 0,
        check_in_time_note: a.checkInTimeNote || '4:00 PM - 06:00 PM',
        checkin: a.checkin || null,
        checkout: a.checkout || null,
        nights: Number(a.nights) || 0,
        customer_rate: Number(a.customerRate) || 0,
        vendor_rate: Number(a.vendorRate ?? a.customerRate) || 0,
        roe: Number(a.roe) || 1,
        vendor_id: a.vendorId || null,
      })),
      ({
        country: _c,
        meals: _m,
        num_rooms: _nr,
        adults: _a,
        children: _ch,
        check_in_time_note: _cn,
        customer_rate: _cr,
        vendor_rate: _vr,
        roe: _roe,
        vendor_id: _vi,
        ...rest
      }) => rest
    ),
    saveChildSafe(
      'voucher_transports',
      (record.transports || []).map((t, idx) => ({
        voucher_id: effectiveId,
        sort_order: idx,
        travel_date: t.travelDate || null,
        sector: t.sector || '',
        custom_label: t.customLabel || '',
        vehicle: t.vehicle || 'Car',
        num_vehicles: t.numVehicles ?? 1,
        is_multi_sector: Boolean(t.isMultiSector),
        sub_sectors: t.subSectors || [],
        transporter: t.transporter,
        type: t.transportType,
        driver_name: t.driverName || '',
        driver_contact: t.driverContact || '',
        transport_booked: Boolean(t.transportBooked),
        confirmed_vendor_name: t.confirmedVendorName || '',
        description: t.description,
        customer_rate: Number(t.customerRate) || 0,
        vendor_rate: Number(t.vendorRate ?? t.customerRate) || 0,
        roe: Number(t.roe) || 1,
        vendor_id: t.vendorId || null,
      })),
      ({
        sector: _s,
        custom_label: _cl,
        vehicle: _v,
        num_vehicles: _nv,
        is_multi_sector: _im,
        sub_sectors: _ss,
        driver_name: _dn,
        driver_contact: _dc,
        transport_booked: _tb,
        confirmed_vendor_name: _cv,
        customer_rate: _cr,
        vendor_rate: _vr,
        roe: _roe,
        vendor_id: _vi,
        ...rest
      }) => rest
    ),
    saveChildSafe(
      'voucher_flights',
      (record.flights || []).map((f, idx) => ({
        voucher_id: effectiveId,
        sort_order: idx,
        direction: f.direction,
        flight_no: f.flightNo,
        airline: f.airline || '',
        pnr: f.pnr || '',
        sector: f.sector,
        dep_datetime: f.depDatetime,
        arr_datetime: f.arrDatetime,
      })),
      ({ airline: _a, pnr: _p, ...rest }) => rest
    ),
  ]);

  return effectiveId;
};

export const DetailedVoucherService = {
  isUsingLocalFallback(): boolean {
    return localFallbackActive;
  },

  getLastSyncError(): string | null {
    return lastSyncError;
  },

  getPendingSyncCount(): number {
    return Object.keys(readPendingSyncMap()).length;
  },

  async getCurrentStaffEmail(): Promise<string> {
    try {
      const { data } = await supabase.auth.getUser();
      return data?.user?.email || 'staff@system';
    } catch {
      return 'staff@system';
    }
  },

  async syncPendingToCloud(): Promise<{
    synced: number;
    failed: number;
    error?: string;
  }> {
    if (autoSyncInProgress) {
      return { synced: 0, failed: 0 };
    }
    autoSyncInProgress = true;
    let synced = 0;
    let failed = 0;
    let latestErr: string | undefined;

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData?.session) {
        return { synced: 0, failed: 0, error: 'Not signed in to Supabase' };
      }

      const localRecords = readLocalVouchers();
      const pendingMap = readPendingSyncMap();
      const deletedSet = readDeletedSet();
      const candidates = localRecords.filter(
        (r) => !deletedSet.has(r.id) && Boolean(pendingMap[r.id])
      );

      for (const rec of candidates) {
        try {
          const effectiveId = await upsertVoucherRecordToCloud(rec);
          clearPendingSync(rec.id);
          if (effectiveId && effectiveId !== rec.id) {
            const updatedLocal = readLocalVouchers().map((item) =>
              item.id === rec.id ? { ...item, id: effectiveId } : item
            );
            writeLocalVouchers(updatedLocal);
            clearPendingSync(effectiveId);
          }
          synced++;
        } catch (err: any) {
          failed++;
          latestErr = err?.message || String(err || 'Cloud sync failed');
          markPendingSync(rec.id, latestErr);
          if (isMissingTableError(err)) {
            localFallbackActive = true;
          }
        }
      }

      if (failed === 0 && synced > 0) {
        lastSyncError = null;
        localFallbackActive = false;
      } else if (latestErr) {
        lastSyncError = latestErr;
      }

      return { synced, failed, error: latestErr };
    } finally {
      autoSyncInProgress = false;
    }
  },

  async getMissingCloudVoucherNumbers(
    knownVoucherNos: string[]
  ): Promise<string[]> {
    try {
      const knownSet = new Set(
        knownVoucherNos.map((n) => (n || '').trim().toUpperCase()).filter(Boolean)
      );
      const { data, error } = await supabase
        .from('ledger_entries')
        .select('voucher_num')
        .is('voucher_id', null)
        .ilike('description', '%[DV]%')
        .limit(500);
      if (error || !data) return [];
      const missing = new Set<string>();
      data.forEach((row: any) => {
        const vn = String(row.voucher_num || '').trim().toUpperCase();
        if (vn && vn !== '-' && !knownSet.has(vn)) {
          missing.add(vn);
        }
      });
      return Array.from(missing);
    } catch {
      return [];
    }
  },

  async recoverMissingVouchersFromLedger(
    accounts: Account[]
  ): Promise<{ recovered: number; error?: string }> {
    try {
      const [{ data: ledgerRows, error: ledErr }, { data: existingRows, error: exErr }] =
        await Promise.all([
          supabase
            .from('ledger_entries')
            .select('*')
            .is('voucher_id', null)
            .ilike('description', '%[DV]%')
            .order('date', { ascending: false })
            .limit(1000),
          supabase.from('detailed_vouchers').select('id, voucher_no'),
        ]);

      if (ledErr) return { recovered: 0, error: ledErr.message };
      if (exErr) return { recovered: 0, error: exErr.message };

      const existingNos = new Set(
        (existingRows || [])
          .map((r: any) => String(r.voucher_no || '').trim().toUpperCase())
          .filter(Boolean)
      );

      const grouped = new Map<string, any[]>();
      (ledgerRows || []).forEach((row: any) => {
        const vn = String(row.voucher_num || '').trim().toUpperCase();
        if (!vn || vn === '-' || existingNos.has(vn)) return;
        const list = grouped.get(vn) || [];
        list.push(row);
        grouped.set(vn, list);
      });

      if (grouped.size === 0) return { recovered: 0 };

      const accMap = new Map(accounts.map((a) => [a.id, a]));
      const userEmail = await this.getCurrentStaffEmail();
      const now = new Date().toISOString();
      let recovered = 0;

      for (const [voucherNo, rows] of grouped.entries()) {
        let customerId = '';
        let vendorId = '';
        let incomeAccountId = '';
        let customerAmount = 0;
        let vendorAmount = 0;
        let familyHead = '';
        let voucherDate = rows[0]?.date || now.split('T')[0];

        const hotelMap = new Map<string, DetailedVoucherAccommodation>();
        const transportMap = new Map<string, DetailedVoucherTransport>();
        let visaDetails: DetailedVoucher['visaDetails'];
        let ticketDetails: DetailedVoucher['ticketDetails'];

        rows.forEach((r: any) => {
          const acc = accMap.get(r.account_id);
          const dr = Number(r.debit) || 0;
          const cr = Number(r.credit) || 0;
          const desc = String(r.description || '');
          const isMargin = desc.startsWith('Margin |');

          if (acc?.type === AccountType.CUSTOMER || (!acc && dr > 0 && !isMargin)) {
            if (!customerId) customerId = r.account_id;
            customerAmount += dr - cr;
          } else if (acc?.type === AccountType.VENDOR || (!acc && cr > 0 && !isMargin)) {
            if (!vendorId) vendorId = r.account_id;
            vendorAmount += cr - dr;
          } else if (acc?.type === AccountType.REVENUE || isMargin) {
            if (!incomeAccountId) incomeAccountId = r.account_id;
          }

          if (isMargin) return;

          const rateMatch = desc.match(/\|\s*Rate:\s*([0-9.]+)/i);
          const roeMatch = desc.match(/\|\s*ROE:\s*([0-9.]+)/i);
          const parsedRate = rateMatch ? Number(rateMatch[1]) || 0 : 0;
          const parsedRoe = roeMatch ? Number(roeMatch[1]) || 1 : 1;

          if (desc.startsWith('[DV] Hotel:')) {
            const parts = desc.replace('[DV] Hotel:', '').split('|').map((s) => s.trim());
            if (!familyHead && parts[0]) familyHead = parts[0];
            const hotelName = parts[1] || 'Hotel';
            const rmNtMatch = (parts[2] || '').match(/(\d+)\s*Rm\s*[×x]\s*(\d+)\s*Nts/i);
            const rooms = rmNtMatch ? Number(rmNtMatch[1]) || 1 : 1;
            const nights = rmNtMatch ? Number(rmNtMatch[2]) || 0 : 0;
            const key = `${hotelName}|${rooms}|${nights}`;
            const existing = hotelMap.get(key) || {
              id: generateUuid(),
              city: hotelName.toLowerCase().includes('madina') ? 'Madinah' : 'Makkah',
              country: 'Saudi Arabia',
              hotelName,
              orSimilar: false,
              view: 'Standard',
              meal: 'RO',
              meals: ['Room Only'],
              confirmationNo: '',
              roomType: 'Sharing (Gender)',
              numRooms: rooms,
              adults: 2,
              children: 0,
              checkInTimeNote: '4:00 PM - 06:00 PM',
              checkin: '',
              checkout: '',
              nights,
              customerRate: 0,
              vendorRate: 0,
              roe: parsedRoe,
              vendorId: '',
            };
            if (dr > 0) existing.customerRate = parsedRate;
            if (cr > 0) {
              existing.vendorRate = parsedRate;
              existing.vendorId = r.account_id;
            }
            hotelMap.set(key, existing);
          } else if (desc.startsWith('[DV] Transport:')) {
            const parts = desc.replace('[DV] Transport:', '').split('|').map((s) => s.trim());
            if (!familyHead && parts[0]) familyHead = parts[0];
            const secMatch = (parts[1] || '').match(/^(.+?)\s*\((.+?)\s*[×x]\s*(\d+)\)$/);
            const sector = secMatch ? secMatch[1].trim() : parts[1] || '';
            const vehicle = secMatch ? secMatch[2].trim() : 'Car';
            const numVehicles = secMatch ? Number(secMatch[3]) || 1 : 1;
            const key = `${sector}|${vehicle}|${numVehicles}`;
            const existing = transportMap.get(key) || {
              id: generateUuid(),
              travelDate: voucherDate,
              sector,
              customLabel: '',
              vehicle,
              numVehicles,
              isMultiSector: false,
              subSectors: [],
              transporter: 'COMPANY TRANSPORT',
              transportType: 'Company Transport',
              driverName: '',
              driverContact: '',
              transportBooked: false,
              confirmedVendorName: '',
              description: sector,
              customerRate: 0,
              vendorRate: 0,
              roe: parsedRoe,
              vendorId: '',
            };
            if (dr > 0) existing.customerRate = parsedRate;
            if (cr > 0) {
              existing.vendorRate = parsedRate;
              existing.vendorId = r.account_id;
            }
            transportMap.set(key, existing);
          } else if (desc.startsWith('[DV] Visa:')) {
            const parts = desc.replace('[DV] Visa:', '').split('|').map((s) => s.trim());
            if (!familyHead && parts[0]) familyHead = parts[0];
            const vMatch = (parts[1] || '').match(/^(.+?)\s*[×x]\s*(\d+)\s*Pax/i);
            visaDetails = visaDetails || {
              sendToEmbassy: true,
              visaType: vMatch ? vMatch[1].trim() : 'Umrah Visa',
              embassyNotes: '',
              defaultCheckInDate: '',
              defaultKsaArrivalTime: '',
              defaultCheckOutDate: '',
              defaultDurationOfStay: 0,
              quantity: vMatch ? Number(vMatch[2]) || 1 : 1,
              customerRate: 0,
              vendorRate: 0,
              roe: parsedRoe,
              applicants: [],
            };
            if (dr > 0) visaDetails.customerRate = parsedRate;
            if (cr > 0) {
              visaDetails.vendorRate = parsedRate;
              visaDetails.vendorId = r.account_id;
            }
          } else if (desc.startsWith('[DV] Ticket:')) {
            const parts = desc.replace('[DV] Ticket:', '').split('|').map((s) => s.trim());
            if (!familyHead && parts[0]) familyHead = parts[0];
            const qtyMatch = desc.match(/[×x]\s*(\d+)/);
            const pnrPart = parts.find((p) => p.startsWith('PNR:'));
            ticketDetails = ticketDetails || {
              airline: parts[1] || '',
              sector: parts[2] && !parts[2].startsWith('PNR:') ? parts[2].replace(/[×x]\s*\d+/, '').trim() : '',
              pnrOrTicketNo: pnrPart ? pnrPart.replace('PNR:', '').replace(/[×x]\s*\d+/, '').trim() : '',
              passengerName: familyHead || '',
              passportNumber: '',
              notes: '',
              quantity: qtyMatch ? Number(qtyMatch[1]) || 1 : 1,
              customerRate: 0,
              vendorRate: 0,
              roe: parsedRoe,
            };
            if (dr > 0) ticketDetails.customerRate = parsedRate;
            if (cr > 0) {
              ticketDetails.vendorRate = parsedRate;
              ticketDetails.vendorId = r.account_id;
            }
          } else if (desc.startsWith('[DV] ')) {
            const parts = desc.replace('[DV] ', '').split('|').map((s) => s.trim());
            if (!familyHead && parts[0] && !parts[0].includes('Adjustment:')) {
              familyHead = parts[0];
            }
          }
        });

        const record: DetailedVoucher = {
          id: generateUuid(),
          voucherNo,
          manualNo: '',
          bookingRef: '',
          voucherDate,
          customerId,
          vendorId,
          brandName: 'Hashmi Travel Solutions',
          typeLabel: 'ALL IN ONE TRAVEL VOUCHER',
          packageName: '',
          packageCode: '',
          whatsapp: '',
          familyHead: familyHead || voucherNo,
          status: 'Draft',
          specialInstructions: '',
          termsList: DEFAULT_DETAILED_VOUCHER_URDU_TERMS,
          mutamers: familyHead
            ? [
                {
                  id: generateUuid(),
                  passportNo: '',
                  mutamerName: familyHead,
                  gender: 'M',
                  paxType: 'Adult',
                  bed: 'Yes',
                  mofaNo: '',
                  grpNo: '0',
                  visaNo: '',
                  pnr: ticketDetails?.pnrOrTicketNo || '',
                },
              ]
            : [],
          accommodations: Array.from(hotelMap.values()),
          transports: Array.from(transportMap.values()),
          visaDetails,
          ticketDetails,
          flights: [],
          currency: Currency.PKR,
          roe: 1,
          customerAmount: Math.round(customerAmount * 100) / 100,
          vendorAmount: Math.round(vendorAmount * 100) / 100,
          incomeAccountId: incomeAccountId || undefined,
          showRatesOnDocument: false,
          auditLog: [
            {
              id: generateUuid(),
              timestamp: now,
              action: 'CREATE',
              user: userEmail,
              summary: 'Recovered from posted [DV] ledger entries',
            },
          ],
          createdBy: userEmail,
          createdAt: now,
          updatedAt: now,
        };

        await upsertVoucherRecordToCloud(record);
        const curLocal = readLocalVouchers().filter(
          (v) => v.voucherNo.toUpperCase() !== voucherNo
        );
        writeLocalVouchers([record, ...curLocal]);
        recovered++;
      }

      return { recovered };
    } catch (err: any) {
      return { recovered: 0, error: err?.message || String(err) };
    }
  },

  async getAll(): Promise<DetailedVoucher[]> {
    const localRecords = readLocalVouchers();
    const localMap = new Map(localRecords.map((r) => [r.id, r]));
    const deletedSet = readDeletedSet();

    try {
      let { data: vouchersData, error: vErr } = await supabase
        .from('detailed_vouchers')
        .select('*')
        .order('date', { ascending: false })
        .order('created_at', { ascending: false });

      if (vErr && isMissingColumnError(vErr)) {
        const retry = await supabase
          .from('detailed_vouchers')
          .select('*')
          .order('date', { ascending: false });
        vouchersData = retry.data;
        vErr = retry.error;
      }

      if (vErr) {
        lastSyncError = vErr.message || String(vErr);
        if (isMissingTableError(vErr)) {
          localFallbackActive = true;
        }
        localRecords.forEach((r) => {
          if (!deletedSet.has(r.id)) {
            markPendingSync(r.id, lastSyncError || 'Cloud fetch failed');
          }
        });
        return localRecords;
      }

      localFallbackActive = false;
      const remoteRows = vouchersData || [];
      const remoteIds = new Set(remoteRows.map((v: any) => v.id).filter(Boolean));
      remoteRows.forEach((v: any) => clearPendingSync(v.id));

      // Any local record not yet present in Supabase (including older pre-sync records)
      // should be marked pending and auto-pushed so live app / other devices can see it.
      const unsyncedLocals = localRecords.filter(
        (r) => !remoteIds.has(r.id) && !deletedSet.has(r.id)
      );
      if (unsyncedLocals.length > 0) {
        const pendingMapBefore = readPendingSyncMap();
        unsyncedLocals.forEach((r) => {
          if (!pendingMapBefore[r.id]) {
            markPendingSync(r.id, 'Saved locally; syncing to Supabase');
          }
        });
        const syncOutcome = await this.syncPendingToCloud();
        if (syncOutcome.synced > 0) {
          // Re-fetch once after auto-push so newly synced rows come straight from Supabase
          let { data: refreshedRows, error: refErr } = await supabase
            .from('detailed_vouchers')
            .select('*')
            .order('date', { ascending: false })
            .order('created_at', { ascending: false });
          if (refErr && isMissingColumnError(refErr)) {
            const retry = await supabase
              .from('detailed_vouchers')
              .select('*')
              .order('date', { ascending: false });
            refreshedRows = retry.data;
            refErr = retry.error;
          }
          if (!refErr && refreshedRows) {
            vouchersData = refreshedRows;
          }
        }
      }

      const finalRemoteRows = vouchersData || [];
      if (finalRemoteRows.length === 0) {
        const pendingMapAfter = readPendingSyncMap();
        const remainingLocals = localRecords.filter(
          (r) => !deletedSet.has(r.id)
        );
        if (remainingLocals.length > 0 && !lastSyncError) {
          lastSyncError = pendingMapAfter[remainingLocals[0].id] || null;
        }
        return remainingLocals;
      }

      const ids = finalRemoteRows.map((v: any) => v.id).filter(Boolean);
      const mutRows: any[] = [];
      const accRows: any[] = [];
      const trnRows: any[] = [];
      const fltRows: any[] = [];

      const CHUNK_SIZE = 100;
      for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
        const chunk = ids.slice(i, i + CHUNK_SIZE);
        const [mutRes, accRes, trnRes, fltRes] = await Promise.all([
          supabase.from('voucher_mutamers').select('*').in('voucher_id', chunk),
          supabase.from('voucher_accommodations').select('*').in('voucher_id', chunk),
          supabase.from('voucher_transports').select('*').in('voucher_id', chunk),
          supabase.from('voucher_flights').select('*').in('voucher_id', chunk),
        ]);
        if (mutRes.data) mutRows.push(...mutRes.data);
        if (accRes.data) accRows.push(...accRes.data);
        if (trnRes.data) trnRows.push(...trnRes.data);
        if (fltRes.data) fltRows.push(...fltRes.data);
      }

      const groupByVoucher = (rows: any[]) => {
        const map = new Map<string, any[]>();
        rows.forEach((r) => {
          const list = map.get(r.voucher_id) || [];
          list.push(r);
          map.set(r.voucher_id, list);
        });
        return map;
      };

      const mutMap = groupByVoucher(mutRows);
      const accMap = groupByVoucher(accRows);
      const trnMap = groupByVoucher(trnRows);
      const fltMap = groupByVoucher(fltRows);

      const mapped = finalRemoteRows.map((row: any) =>
        mapRowToDetailedVoucher(
          row,
          mutMap.get(row.id) || [],
          accMap.get(row.id) || [],
          trnMap.get(row.id) || [],
          fltMap.get(row.id) || [],
          localMap.get(row.id)
        )
      );

      const confirmedIds = new Set(mapped.map((m) => m.id));
      mapped.forEach((m) => clearPendingSync(m.id));

      const pendingMapAfter = readPendingSyncMap();
      const pendingLocalRecords = localRecords.filter(
        (r) =>
          !confirmedIds.has(r.id) &&
          !deletedSet.has(r.id) &&
          Boolean(pendingMapAfter[r.id])
      );

      const merged = [...pendingLocalRecords, ...mapped];
      if (pendingLocalRecords.length > 0 && !lastSyncError) {
        lastSyncError = pendingMapAfter[pendingLocalRecords[0].id] || null;
      }

      writeLocalVouchers(merged);
      return merged;
    } catch (err: any) {
      console.warn('DetailedVoucherService.getAll fallback:', err);
      lastSyncError = err?.message || String(err || 'Cloud fetch failed');
      localFallbackActive = true;
      return localRecords;
    }
  },

  async getByIdOrNo(idOrNo: string, fallbackNo?: string): Promise<DetailedVoucher | null> {
    const safeDecode = (val: string) => {
      try {
        return decodeURIComponent(val).trim();
      } catch {
        return val.trim();
      }
    };
    const candidates = [idOrNo, fallbackNo]
      .filter((x): x is string => Boolean(x && x.trim()))
      .map(safeDecode)
      .filter((val, idx, arr) => arr.findIndex((v) => v.toLowerCase() === val.toLowerCase()) === idx);
    if (candidates.length === 0) return null;

    const local = readLocalVouchers();

    for (const cleanTarget of candidates) {
      const localMatch =
        local.find(
          (v) =>
            v.id.toLowerCase() === cleanTarget.toLowerCase() ||
            v.voucherNo.toLowerCase() === cleanTarget.toLowerCase()
        ) || undefined;

      try {
        const isUuid =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanTarget);
        let row: any = null;
        if (isUuid) {
          const { data, error } = await supabase
            .from('detailed_vouchers')
            .select('*')
            .eq('id', cleanTarget)
            .limit(1)
            .maybeSingle();
          if (error) {
            if (isMissingTableError(error)) localFallbackActive = true;
            throw error;
          }
          row = data;
        }

        if (!row) {
          const { data, error } = await supabase
            .from('detailed_vouchers')
            .select('*')
            .ilike('voucher_no', cleanTarget)
            .limit(1)
            .maybeSingle();
          if (error) {
            if (isMissingTableError(error)) localFallbackActive = true;
            throw error;
          }
          row = data;
        }

        if (row) {
          const [mutRes, accRes, trnRes, fltRes] = await Promise.all([
            supabase.from('voucher_mutamers').select('*').eq('voucher_id', row.id),
            supabase.from('voucher_accommodations').select('*').eq('voucher_id', row.id),
            supabase.from('voucher_transports').select('*').eq('voucher_id', row.id),
            supabase.from('voucher_flights').select('*').eq('voucher_id', row.id),
          ]);
          return mapRowToDetailedVoucher(
            row,
            mutRes.data || [],
            accRes.data || [],
            trnRes.data || [],
            fltRes.data || [],
            localMatch
          );
        }
      } catch {
        // Continue to next candidate / local fallback
      }

      if (localMatch) return localMatch;
    }

    return null;
  },

  async getByIdOrNoWithSource(
    idOrNo: string,
    fallbackNo?: string
  ): Promise<{ voucher: DetailedVoucher | null; source: 'live' | 'local' | 'not_found' }> {
    const safeDecode = (val: string) => {
      try {
        return decodeURIComponent(val).trim();
      } catch {
        return val.trim();
      }
    };
    const candidates = [idOrNo, fallbackNo]
      .filter((x): x is string => Boolean(x && x.trim()))
      .map(safeDecode)
      .filter((val, idx, arr) => arr.findIndex((v) => v.toLowerCase() === val.toLowerCase()) === idx);
    if (candidates.length === 0) return { voucher: null, source: 'not_found' };

    const local = readLocalVouchers();

    for (const cleanTarget of candidates) {
      const localMatch =
        local.find(
          (v) =>
            v.id.toLowerCase() === cleanTarget.toLowerCase() ||
            v.voucherNo.toLowerCase() === cleanTarget.toLowerCase()
        ) || undefined;

      try {
        const isUuid =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanTarget);
        let row: any = null;
        if (isUuid) {
          const { data, error } = await supabase
            .from('detailed_vouchers')
            .select('*')
            .eq('id', cleanTarget)
            .limit(1)
            .maybeSingle();
          if (error) {
            if (isMissingTableError(error)) localFallbackActive = true;
            throw error;
          }
          row = data;
        }
        if (!row) {
          const { data, error } = await supabase
            .from('detailed_vouchers')
            .select('*')
            .ilike('voucher_no', cleanTarget)
            .limit(1)
            .maybeSingle();
          if (error) {
            if (isMissingTableError(error)) localFallbackActive = true;
            throw error;
          }
          row = data;
        }
        if (row) {
          const [mutRes, accRes, trnRes, fltRes] = await Promise.all([
            supabase.from('voucher_mutamers').select('*').eq('voucher_id', row.id),
            supabase.from('voucher_accommodations').select('*').eq('voucher_id', row.id),
            supabase.from('voucher_transports').select('*').eq('voucher_id', row.id),
            supabase.from('voucher_flights').select('*').eq('voucher_id', row.id),
          ]);
          return {
            voucher: mapRowToDetailedVoucher(
              row,
              mutRes.data || [],
              accRes.data || [],
              trnRes.data || [],
              fltRes.data || [],
              localMatch
            ),
            source: 'live',
          };
        }
      } catch {
        // fallback to local
      }
      if (localMatch) {
        return { voucher: localMatch, source: 'local' };
      }
    }
    return { voucher: null, source: 'not_found' };
  },

  async generateNextVoucherNo(prefixInput?: string): Promise<string> {
    const prefix = (prefixInput || DEFAULT_DETAILED_VOUCHER_PREFIX).trim() || 'UB-';
    const existing = await this.getAll();
    const numericMatches = existing
      .map((v) => v.voucherNo || '')
      .filter((no) => no.toUpperCase().startsWith(prefix.toUpperCase()))
      .map((no) => {
        const tail = no.slice(prefix.length).replace(/\D/g, '');
        return Number(tail);
      })
      .filter((n) => Number.isFinite(n) && n >= 100000);

    const maxNum = numericMatches.length > 0 ? Math.max(...numericMatches) : 116069;
    return `${prefix}${maxNum + 1}`;
  },

  async isVoucherNoUnique(voucherNo: string, excludeId?: string): Promise<boolean> {
    const target = voucherNo.trim().toLowerCase();
    if (!target) return false;
    const all = await this.getAll();
    return !all.some(
      (v) => v.voucherNo.trim().toLowerCase() === target && v.id !== excludeId
    );
  },

  async getSavedHotelSuggestions(): Promise<string[]> {
    const existing = await this.getAll();
    const usedHotels = existing.flatMap((v) =>
      v.accommodations.map((a) => a.hotelName?.trim()).filter(Boolean)
    );
    const set = new Set<string>([...usedHotels, ...DETAILED_VOUCHER_MASTER_HOTELS]);
    return Array.from(set);
  },

  async syncLedgerEntries(
    record: DetailedVoucher,
    previousVoucherNo?: string
  ): Promise<void> {
    const voucherNumsToClear = Array.from(
      new Set(
        [record.voucherNo, previousVoucherNo]
          .map((n) => (n || '').trim())
          .filter(Boolean)
      )
    );

    if (voucherNumsToClear.length === 0) return;

    try {
      // Clear only Detailed Voucher ledger rows (voucher_id IS NULL) matching this voucher number
      await supabase
        .from('ledger_entries')
        .delete()
        .is('voucher_id', null)
        .in('voucher_num', voucherNumsToClear);

      if (record.status === 'Cancelled') {
        invalidateDbCache('all');
        return;
      }

      const round2 = (n: number) => Math.round(n * 100) / 100;
      const multiplier =
        record.currency === Currency.SAR ? Number(record.roe) || 1 : 1;
      const resolveRoe = (segRoe?: number) =>
        Number(segRoe) > 0 ? Number(segRoe) : multiplier;
      const serviceTotals = computeDetailedVoucherServiceTotals(record);

      const desiredCustomerPKR =
        Number(record.customerAmount) > 0
          ? round2(Number(record.customerAmount) * multiplier)
          : serviceTotals.totalCustomer;
      const desiredVendorPKR =
        Number(record.vendorAmount) > 0
          ? round2(Number(record.vendorAmount) * multiplier)
          : serviceTotals.totalVendor;

      if (
        desiredCustomerPKR <= 0 &&
        desiredVendorPKR <= 0 &&
        !serviceTotals.hasAnyServiceRates
      ) {
        invalidateDbCache('all');
        return;
      }

      const currTag =
        record.currency === Currency.SAR
          ? ` (SAR @ ${Number(record.roe) || 1})`
          : '';
      const entryDate =
        record.voucherDate || new Date().toISOString().split('T')[0];
      const entries: any[] = [];
      const headLabel = record.familyHead || 'N/A';

      if (serviceTotals.hasAnyServiceRates) {
        let postedCustPKR = 0;
        let postedVendPKR = 0;

        // 1. Hotel Accommodations
        (record.accommodations || []).forEach((a, idx) => {
          const cRate = Number(a.customerRate) || 0;
          const vRate = Number(a.vendorRate ?? a.customerRate) || 0;
          if (cRate <= 0 && vRate <= 0) return;
          const rooms = Math.max(1, Number(a.numRooms) || 1);
          const nights = Math.max(0, Number(a.nights) || 0);
          const nFactor = nights > 0 ? nights : 1;
          const segRoe = resolveRoe(a.roe);
          const cPKR = round2(cRate * rooms * nFactor * segRoe);
          const vPKR = round2(vRate * rooms * nFactor * segRoe);
          const targetVendorId = a.vendorId || record.vendorId;
          const baseHotelDesc = `[DV] Hotel: ${headLabel} | ${a.hotelName || a.city || `#${idx + 1}`} | ${rooms} Rm × ${nights} Nts (${formatSlashVoucherDate(a.checkin)}→${formatSlashVoucherDate(a.checkout)})`;

          if (record.customerId && cPKR > 0) {
            postedCustPKR = round2(postedCustPKR + cPKR);
            entries.push({
              account_id: record.customerId,
              voucher_id: null,
              date: entryDate,
              debit: cPKR,
              credit: 0,
              description: `${baseHotelDesc} | Rate: ${cRate} | ROE: ${segRoe}`,
              voucher_num: record.voucherNo,
            });
          }
          if (targetVendorId && vPKR > 0) {
            postedVendPKR = round2(postedVendPKR + vPKR);
            entries.push({
              account_id: targetVendorId,
              voucher_id: null,
              date: entryDate,
              debit: 0,
              credit: vPKR,
              description: `${baseHotelDesc} | Rate: ${vRate} | ROE: ${segRoe}`,
              voucher_num: record.voucherNo,
            });
          }
        });

        // 2. Visa & Immigration
        if (serviceTotals.visaCustomer > 0 || serviceTotals.visaVendor > 0) {
          const cPKR = serviceTotals.visaCustomer;
          const vPKR = serviceTotals.visaVendor;
          const cRate = Number(record.visaDetails?.customerRate) || 0;
          const vRate = Number(record.visaDetails?.vendorRate ?? record.visaDetails?.customerRate) || 0;
          const segRoe = resolveRoe(record.visaDetails?.roe);
          const targetVendorId = record.visaDetails?.vendorId || record.vendorId;
          const baseVisaDesc = `[DV] Visa: ${headLabel} | ${
            record.visaDetails?.visaType || 'Umrah Visa'
          } × ${serviceTotals.visaQty} Pax`;

          if (record.customerId && cPKR > 0) {
            postedCustPKR = round2(postedCustPKR + cPKR);
            entries.push({
              account_id: record.customerId,
              voucher_id: null,
              date: entryDate,
              debit: cPKR,
              credit: 0,
              description: `${baseVisaDesc} | Rate: ${cRate} | ROE: ${segRoe}`,
              voucher_num: record.voucherNo,
            });
          }
          if (targetVendorId && vPKR > 0) {
            postedVendPKR = round2(postedVendPKR + vPKR);
            entries.push({
              account_id: targetVendorId,
              voucher_id: null,
              date: entryDate,
              debit: 0,
              credit: vPKR,
              description: `${baseVisaDesc} | Rate: ${vRate} | ROE: ${segRoe}`,
              voucher_num: record.voucherNo,
            });
          }
        }

        // 3. Transport
        (record.transports || []).forEach((t) => {
          const cRate = Number(t.customerRate) || 0;
          const vRate = Number(t.vendorRate ?? t.customerRate) || 0;
          if (cRate <= 0 && vRate <= 0) return;
          const qty = Math.max(1, Number(t.numVehicles) || 1);
          const segRoe = resolveRoe(t.roe);
          const cPKR = round2(cRate * qty * segRoe);
          const vPKR = round2(vRate * qty * segRoe);
          const targetVendorId = t.vendorId || record.vendorId;
          const sectorTitle = t.isMultiSector
            ? t.subSectors?.map((s) => s.route).filter(Boolean).join(' -> ') ||
              'Multi-Sector'
            : t.sector === 'CUSTOM'
              ? t.customLabel || 'Custom Route'
              : t.sector || t.transportType || 'Transport';
          const baseTransportDesc = `[DV] Transport: ${headLabel} | ${sectorTitle} (${
            t.vehicle || 'Car'
          } × ${qty})`;

          if (record.customerId && cPKR > 0) {
            postedCustPKR = round2(postedCustPKR + cPKR);
            entries.push({
              account_id: record.customerId,
              voucher_id: null,
              date: entryDate,
              debit: cPKR,
              credit: 0,
              description: `${baseTransportDesc} | Rate: ${cRate} | ROE: ${segRoe}`,
              voucher_num: record.voucherNo,
            });
          }
          if (targetVendorId && vPKR > 0) {
            postedVendPKR = round2(postedVendPKR + vPKR);
            entries.push({
              account_id: targetVendorId,
              voucher_id: null,
              date: entryDate,
              debit: 0,
              credit: vPKR,
              description: `${baseTransportDesc} | Rate: ${vRate} | ROE: ${segRoe}`,
              voucher_num: record.voucherNo,
            });
          }
        });

        // 4. Ticket / Flight
        if (serviceTotals.ticketCustomer > 0 || serviceTotals.ticketVendor > 0) {
          const cPKR = serviceTotals.ticketCustomer;
          const vPKR = serviceTotals.ticketVendor;
          const tk = record.ticketDetails;
          const cRate = Number(tk?.customerRate) || 0;
          const vRate = Number(tk?.vendorRate ?? tk?.customerRate) || 0;
          const segRoe = resolveRoe(tk?.roe);
          const targetVendorId = tk?.vendorId || record.vendorId;
          const baseTicketDesc = `[DV] Ticket: ${headLabel} | ${
            tk?.airline || 'Flight'
          }${tk?.sector ? ` | ${tk.sector}` : ''}${
            tk?.pnrOrTicketNo ? ` | PNR: ${tk.pnrOrTicketNo}` : ''
          } × ${serviceTotals.ticketQty}`;

          if (record.customerId && cPKR > 0) {
            postedCustPKR = round2(postedCustPKR + cPKR);
            entries.push({
              account_id: record.customerId,
              voucher_id: null,
              date: entryDate,
              debit: cPKR,
              credit: 0,
              description: `${baseTicketDesc} | Rate: ${cRate} | ROE: ${segRoe}`,
              voucher_num: record.voucherNo,
            });
          }
          if (targetVendorId && vPKR > 0) {
            postedVendPKR = round2(postedVendPKR + vPKR);
            entries.push({
              account_id: targetVendorId,
              voucher_id: null,
              date: entryDate,
              debit: 0,
              credit: vPKR,
              description: `${baseTicketDesc} | Rate: ${vRate} | ROE: ${segRoe}`,
              voucher_num: record.voucherNo,
            });
          }
        }

        // 5. Optional manual lump-sum difference (discount/markup vs service sum)
        const custDiff = round2(desiredCustomerPKR - postedCustPKR);
        if (record.customerId && Math.abs(custDiff) >= 0.01) {
          entries.push({
            account_id: record.customerId,
            voucher_id: null,
            date: entryDate,
            debit: custDiff > 0 ? custDiff : 0,
            credit: custDiff < 0 ? Math.abs(custDiff) : 0,
            description: `[DV] Package Adjustment: ${headLabel} | ${record.typeLabel}${currTag}`,
            voucher_num: record.voucherNo,
          });
        }
        const vendDiff = round2(desiredVendorPKR - postedVendPKR);
        if (record.vendorId && Math.abs(vendDiff) >= 0.01) {
          entries.push({
            account_id: record.vendorId,
            voucher_id: null,
            date: entryDate,
            debit: vendDiff < 0 ? Math.abs(vendDiff) : 0,
            credit: vendDiff > 0 ? vendDiff : 0,
            description: `[DV] Vendor Adjustment: ${headLabel} | ${record.typeLabel}${currTag}`,
            voucher_num: record.voucherNo,
          });
        }

        const marginPKR = round2(desiredCustomerPKR - desiredVendorPKR);
        if (Math.abs(marginPKR) >= 0.01) {
          let targetIncomeId = record.incomeAccountId;
          if (!targetIncomeId) {
            const { data: incomeAcc } = await supabase
              .from('accounts')
              .select('id')
              .eq('type', 'REVENUE')
              .limit(1)
              .maybeSingle();
            targetIncomeId = incomeAcc?.id;
          }
          if (targetIncomeId) {
            entries.push({
              account_id: targetIncomeId,
              voucher_id: null,
              date: entryDate,
              debit: marginPKR < 0 ? Math.abs(marginPKR) : 0,
              credit: marginPKR > 0 ? marginPKR : 0,
              description: `Margin | [DV] ${headLabel} | ${record.typeLabel}${currTag}`,
              voucher_num: record.voucherNo,
            });
          }
        }
      } else {
        // Lump-sum fallback when no per-service rates are set
        const hotelsSummary = (record.accommodations || [])
          .map((a) => a.hotelName)
          .filter(Boolean)
          .slice(0, 2)
          .join(' / ');
        const paxCount = (record.mutamers || []).length;
        const ledgerDesc = `[DV] ${headLabel} | ${record.typeLabel}${
          record.packageCode ? ` (${record.packageCode})` : ''
        }${hotelsSummary ? ` | ${hotelsSummary}` : ''}${
          paxCount > 0 ? ` | PAX: ${paxCount}` : ''
        }${currTag}`;

        if (record.customerId && desiredCustomerPKR > 0) {
          entries.push({
            account_id: record.customerId,
            voucher_id: null,
            date: entryDate,
            debit: desiredCustomerPKR,
            credit: 0,
            description: ledgerDesc,
            voucher_num: record.voucherNo,
          });
        }

        if (record.vendorId && desiredVendorPKR > 0) {
          entries.push({
            account_id: record.vendorId,
            voucher_id: null,
            date: entryDate,
            debit: 0,
            credit: desiredVendorPKR,
            description: ledgerDesc,
            voucher_num: record.voucherNo,
          });
        }

        const marginPKR = round2(desiredCustomerPKR - desiredVendorPKR);
        if (marginPKR !== 0 && (desiredCustomerPKR > 0 || desiredVendorPKR > 0)) {
          let targetIncomeId = record.incomeAccountId;
          if (!targetIncomeId) {
            const { data: incomeAcc } = await supabase
              .from('accounts')
              .select('id')
              .eq('type', 'REVENUE')
              .limit(1)
              .maybeSingle();
            targetIncomeId = incomeAcc?.id;
          }
          if (targetIncomeId) {
            entries.push({
              account_id: targetIncomeId,
              voucher_id: null,
              date: entryDate,
              debit: marginPKR < 0 ? Math.abs(marginPKR) : 0,
              credit: marginPKR > 0 ? marginPKR : 0,
              description: `Margin | ${ledgerDesc}`,
              voucher_num: record.voucherNo,
            });
          }
        }
      }

      if (entries.length > 0) {
        const { error: ledErr } = await supabase
          .from('ledger_entries')
          .insert(entries);
        if (ledErr) {
          console.error('Detailed voucher ledger posting error:', ledErr);
          throw ledErr;
        }
      }

      invalidateDbCache('all');
    } catch (err) {
      console.warn('DetailedVoucherService.syncLedgerEntries warning:', err);
      throw err;
    }
  },

  async save(
    payload: Omit<DetailedVoucher, 'id' | 'createdAt' | 'updatedAt'> & {
      id?: string;
      createdAt?: string;
    },
    auditSummary?: string,
    previousVoucherNo?: string
  ): Promise<DetailedVoucher> {
    const now = new Date().toISOString();
    const userEmail = await this.getCurrentStaffEmail();
    const isEdit = Boolean(payload.id);
    const id = payload.id || generateUuid();

    const auditEntry: DetailedVoucherAuditEntry = {
      id: generateUuid(),
      timestamp: now,
      action: isEdit ? 'UPDATE' : 'CREATE',
      user: userEmail,
      summary:
        auditSummary ||
        (isEdit
          ? `Updated detailed voucher (${payload.status})`
          : `Created detailed voucher (${payload.status})`),
    };

    const record: DetailedVoucher = {
      ...payload,
      id,
      voucherDate: payload.voucherDate || now.split('T')[0],
      voucherNo: payload.voucherNo.trim().toUpperCase(),
      createdBy: payload.createdBy || userEmail,
      createdAt: payload.createdAt || now,
      updatedAt: now,
      auditLog: [...(payload.auditLog || []), auditEntry],
    };

    // Always persist to local cache first so UI stays fast & resilient
    const existingLocal = readLocalVouchers().filter((v) => v.id !== id);
    writeLocalVouchers([record, ...existingLocal]);
    lastSyncError = null;

    try {
      await upsertVoucherRecordToCloud(record);
      localFallbackActive = false;
      clearPendingSync(record.id);
    } catch (err: any) {
      const errMsg = err?.message || String(err || 'Cloud sync failed');
      lastSyncError = errMsg;
      markPendingSync(record.id, errMsg);
      if (isMissingTableError(err)) {
        localFallbackActive = true;
      } else {
        console.warn('Supabase detailed voucher save warning (saved locally, pending sync):', err);
      }
    }

    await this.syncLedgerEntries(record, previousVoucherNo);
    return record;
  },

  async delete(id: string): Promise<void> {
    const localTarget = readLocalVouchers().find((v) => v.id === id);
    let targetVoucherNo = localTarget?.voucherNo || '';

    const remaining = readLocalVouchers().filter((v) => v.id !== id);
    writeLocalVouchers(remaining);
    clearPendingSync(id);
    markDeletedId(id);

    try {
      if (!targetVoucherNo) {
        const { data: row } = await supabase
          .from('detailed_vouchers')
          .select('voucher_no')
          .eq('id', id)
          .maybeSingle();
        targetVoucherNo = row?.voucher_no || '';
      }

      if (targetVoucherNo) {
        await supabase
          .from('ledger_entries')
          .delete()
          .is('voucher_id', null)
          .eq('voucher_num', targetVoucherNo);
      }

      const { error } = await supabase.from('detailed_vouchers').delete().eq('id', id);
      if (error && !isMissingTableError(error)) {
        throw error;
      }
      invalidateDbCache('all');
    } catch (err) {
      console.warn('Supabase detailed voucher delete warning:', err);
    }
  },
};
