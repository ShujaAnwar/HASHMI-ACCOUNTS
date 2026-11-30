import { supabase } from './supabase';
import {
  DetailedVoucher,
  DetailedVoucherAccommodation,
  DetailedVoucherAuditEntry,
  DetailedVoucherFlight,
  DetailedVoucherMutamer,
  DetailedVoucherStatus,
  DetailedVoucherTransport,
} from '../types';
import {
  DEFAULT_DETAILED_VOUCHER_PREFIX,
  DEFAULT_DETAILED_VOUCHER_URDU_TERMS,
  DETAILED_VOUCHER_MASTER_HOTELS,
} from '../utils/detailedVoucherDefaults';

const LOCAL_STORAGE_KEY = 'tlp_detailed_vouchers_v1';

const isMissingTableError = (err: any): boolean => {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('relation')
  );
};

const isMissingColumnError = (err: any): boolean => {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return code === '42703' || code === 'PGRST204' || msg.includes('column');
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
    voucherNo: row.voucher_no,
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

export const DetailedVoucherService = {
  isUsingLocalFallback(): boolean {
    return localFallbackActive;
  },

  async getCurrentStaffEmail(): Promise<string> {
    try {
      const { data } = await supabase.auth.getUser();
      return data?.user?.email || 'staff@system';
    } catch {
      return 'staff@system';
    }
  },

  async getAll(): Promise<DetailedVoucher[]> {
    const localRecords = readLocalVouchers();
    const localMap = new Map(localRecords.map((r) => [r.id, r]));

    try {
      const { data: vouchersData, error: vErr } = await supabase
        .from('detailed_vouchers')
        .select('*')
        .order('date', { ascending: false })
        .order('created_at', { ascending: false });

      if (vErr) {
        if (isMissingTableError(vErr)) {
          localFallbackActive = true;
          return localRecords;
        }
        throw vErr;
      }

      localFallbackActive = false;
      if (!vouchersData || vouchersData.length === 0) {
        return localRecords;
      }

      const ids = vouchersData.map((v: any) => v.id);
      const [mutRes, accRes, trnRes, fltRes] = await Promise.all([
        supabase.from('voucher_mutamers').select('*').in('voucher_id', ids),
        supabase.from('voucher_accommodations').select('*').in('voucher_id', ids),
        supabase.from('voucher_transports').select('*').in('voucher_id', ids),
        supabase.from('voucher_flights').select('*').in('voucher_id', ids),
      ]);

      const groupByVoucher = (rows: any[] | null) => {
        const map = new Map<string, any[]>();
        (rows || []).forEach((r) => {
          const list = map.get(r.voucher_id) || [];
          list.push(r);
          map.set(r.voucher_id, list);
        });
        return map;
      };

      const mutMap = groupByVoucher(mutRes.data);
      const accMap = groupByVoucher(accRes.data);
      const trnMap = groupByVoucher(trnRes.data);
      const fltMap = groupByVoucher(fltRes.data);

      const mapped = vouchersData.map((row: any) =>
        mapRowToDetailedVoucher(
          row,
          mutMap.get(row.id) || [],
          accMap.get(row.id) || [],
          trnMap.get(row.id) || [],
          fltMap.get(row.id) || [],
          localMap.get(row.id)
        )
      );

      writeLocalVouchers(mapped);
      return mapped;
    } catch (err) {
      console.warn('DetailedVoucherService.getAll fallback:', err);
      localFallbackActive = true;
      return localRecords;
    }
  },

  async getByIdOrNo(idOrNo: string): Promise<DetailedVoucher | null> {
    if (!idOrNo) return null;
    const cleanTarget = decodeURIComponent(idOrNo).trim();
    const local = readLocalVouchers();
    const localMatch =
      local.find(
        (v) =>
          v.id.toLowerCase() === cleanTarget.toLowerCase() ||
          v.voucherNo.toLowerCase() === cleanTarget.toLowerCase()
      ) || undefined;

    try {
      const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanTarget);
      let query = supabase.from('detailed_vouchers').select('*');
      if (isUuid) {
        query = query.or(`id.eq.${cleanTarget},voucher_no.eq.${cleanTarget}`);
      } else {
        query = query.ilike('voucher_no', cleanTarget);
      }

      const { data: row, error } = await query.limit(1).maybeSingle();
      if (error) {
        if (isMissingTableError(error)) {
          localFallbackActive = true;
        }
        throw error;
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
      // Fallback to localStorage below
    }

    return localMatch || null;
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

  async save(
    payload: Omit<DetailedVoucher, 'id' | 'createdAt' | 'updatedAt'> & {
      id?: string;
      createdAt?: string;
    },
    auditSummary?: string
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
      voucherNo: payload.voucherNo.trim().toUpperCase(),
      createdBy: payload.createdBy || userEmail,
      createdAt: payload.createdAt || now,
      updatedAt: now,
      auditLog: [...(payload.auditLog || []), auditEntry],
    };

    // Always persist to local cache first so UI stays fast & resilient
    const existingLocal = readLocalVouchers().filter((v) => v.id !== id);
    writeLocalVouchers([record, ...existingLocal]);

    try {
      const parentPayloadFull: any = {
        id: record.id,
        voucher_no: record.voucherNo,
        manual_no: record.manualNo || null,
        booking_ref: record.bookingRef || null,
        date: record.voucherDate,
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
        audit_log: record.auditLog,
        created_by: record.createdBy,
        updated_at: now,
      };

      let { error: parentErr } = await supabase
        .from('detailed_vouchers')
        .upsert(parentPayloadFull);

      if (parentErr && isMissingColumnError(parentErr)) {
        // Fallback if database hasn't run new ALTER TABLE columns yet
        const legacyParent = { ...parentPayloadFull };
        delete legacyParent.booking_ref;
        delete legacyParent.visa_details;
        delete legacyParent.ticket_details;
        const retryParent = await supabase.from('detailed_vouchers').upsert(legacyParent);
        parentErr = retryParent.error;
      }

      if (parentErr) {
        if (isMissingTableError(parentErr)) {
          localFallbackActive = true;
          return record;
        }
        throw parentErr;
      }

      localFallbackActive = false;

      // Replace child tables transactionally for this voucher_id
      await Promise.all([
        supabase.from('voucher_mutamers').delete().eq('voucher_id', record.id),
        supabase.from('voucher_accommodations').delete().eq('voucher_id', record.id),
        supabase.from('voucher_transports').delete().eq('voucher_id', record.id),
        supabase.from('voucher_flights').delete().eq('voucher_id', record.id),
      ]);

      const saveChildSafe = async (
        table: string,
        fullRows: any[],
        legacyMapper: (r: any) => any
      ) => {
        if (fullRows.length === 0) return;
        const { error } = await supabase.from(table).insert(fullRows);
        if (error && isMissingColumnError(error)) {
          await supabase.from(table).insert(fullRows.map(legacyMapper));
        }
      };

      await Promise.all([
        saveChildSafe(
          'voucher_mutamers',
          record.mutamers.map((m, idx) => ({
            voucher_id: record.id,
            sort_order: idx,
            passport: m.passportNo.trim().toUpperCase(),
            name: m.mutamerName.trim(),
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
          record.accommodations.map((a, idx) => ({
            voucher_id: record.id,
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
          })),
          ({
            country: _c,
            meals: _m,
            num_rooms: _nr,
            adults: _a,
            children: _ch,
            check_in_time_note: _cn,
            ...rest
          }) => rest
        ),
        saveChildSafe(
          'voucher_transports',
          record.transports.map((t, idx) => ({
            voucher_id: record.id,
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
            ...rest
          }) => rest
        ),
        saveChildSafe(
          'voucher_flights',
          record.flights.map((f, idx) => ({
            voucher_id: record.id,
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
    } catch (err) {
      if (isMissingTableError(err)) {
        localFallbackActive = true;
      } else {
        console.warn('Supabase detailed voucher save warning (saved locally):', err);
      }
    }

    return record;
  },

  async delete(id: string): Promise<void> {
    const remaining = readLocalVouchers().filter((v) => v.id !== id);
    writeLocalVouchers(remaining);

    try {
      const { error } = await supabase.from('detailed_vouchers').delete().eq('id', id);
      if (error && !isMissingTableError(error)) {
        throw error;
      }
    } catch (err) {
      console.warn('Supabase detailed voucher delete warning:', err);
    }
  },
};
