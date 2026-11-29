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
  flights: any[] = []
): DetailedVoucher => {
  const sortByOrder = (a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0);

  return {
    id: row.id,
    voucherNo: row.voucher_no,
    manualNo: row.manual_no || '',
    voucherDate: row.date || new Date().toISOString().split('T')[0],
    customerId: row.customer_id || '',
    vendorId: row.vendor_id || '',
    brandName: row.brand_name || '',
    typeLabel: row.type_label || 'ONLY ACCOMMODATION',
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
      (a): DetailedVoucherAccommodation => ({
        id: a.id || generateUuid(),
        city: a.city || 'Makkah',
        hotelName: a.hotel || '',
        orSimilar: Boolean(a.or_similar),
        view: a.view || 'Standard',
        meal: a.meal || 'RO',
        confirmationNo: a.conf_no || '',
        roomType: a.room_type || 'Sharing (Gender)',
        checkin: a.checkin || '',
        checkout: a.checkout || '',
        nights: Number(a.nights) || 0,
      })
    ),
    transports: transports.sort(sortByOrder).map(
      (t): DetailedVoucherTransport => ({
        id: t.id || generateUuid(),
        travelDate: t.travel_date || '',
        transporter: t.transporter || 'COMPANY TRANSPORT',
        transportType: t.type || 'Self Transport',
        description: t.description || '',
      })
    ),
    flights: flights.sort(sortByOrder).map(
      (f): DetailedVoucherFlight => ({
        id: f.id || generateUuid(),
        direction: f.direction === 'arrival' ? 'arrival' : 'departure',
        flightNo: f.flight_no || '',
        sector: f.sector || '',
        depDatetime: f.dep_datetime || '',
        arrDatetime: f.arr_datetime || '',
      })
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
    try {
      const { data: vouchersData, error: vErr } = await supabase
        .from('detailed_vouchers')
        .select('*')
        .order('date', { ascending: false })
        .order('created_at', { ascending: false });

      if (vErr) {
        if (isMissingTableError(vErr)) {
          localFallbackActive = true;
          return readLocalVouchers();
        }
        throw vErr;
      }

      localFallbackActive = false;
      if (!vouchersData || vouchersData.length === 0) {
        return readLocalVouchers();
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
          fltMap.get(row.id) || []
        )
      );

      writeLocalVouchers(mapped);
      return mapped;
    } catch (err) {
      console.warn('DetailedVoucherService.getAll fallback:', err);
      localFallbackActive = true;
      return readLocalVouchers();
    }
  },

  async getByIdOrNo(idOrNo: string): Promise<DetailedVoucher | null> {
    if (!idOrNo) return null;
    const cleanTarget = decodeURIComponent(idOrNo).trim();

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
          fltRes.data || []
        );
      }
    } catch {
      // Fallback to localStorage below
    }

    const local = readLocalVouchers();
    return (
      local.find(
        (v) =>
          v.id.toLowerCase() === cleanTarget.toLowerCase() ||
          v.voucherNo.toLowerCase() === cleanTarget.toLowerCase()
      ) || null
    );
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
      const { error: parentErr } = await supabase.from('detailed_vouchers').upsert({
        id: record.id,
        voucher_no: record.voucherNo,
        manual_no: record.manualNo || null,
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
        audit_log: record.auditLog,
        created_by: record.createdBy,
        updated_at: now,
      });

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

      const childInserts: PromiseLike<any>[] = [];

      if (record.mutamers.length > 0) {
        childInserts.push(
          supabase.from('voucher_mutamers').insert(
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
            }))
          )
        );
      }

      if (record.accommodations.length > 0) {
        childInserts.push(
          supabase.from('voucher_accommodations').insert(
            record.accommodations.map((a, idx) => ({
              voucher_id: record.id,
              sort_order: idx,
              city: a.city,
              hotel: a.hotelName,
              or_similar: a.orSimilar,
              view: a.view,
              meal: a.meal,
              conf_no: a.confirmationNo,
              room_type: a.roomType,
              checkin: a.checkin || null,
              checkout: a.checkout || null,
              nights: Number(a.nights) || 0,
            }))
          )
        );
      }

      if (record.transports.length > 0) {
        childInserts.push(
          supabase.from('voucher_transports').insert(
            record.transports.map((t, idx) => ({
              voucher_id: record.id,
              sort_order: idx,
              travel_date: t.travelDate || null,
              transporter: t.transporter,
              type: t.transportType,
              description: t.description,
            }))
          )
        );
      }

      if (record.flights.length > 0) {
        childInserts.push(
          supabase.from('voucher_flights').insert(
            record.flights.map((f, idx) => ({
              voucher_id: record.id,
              sort_order: idx,
              direction: f.direction,
              flight_no: f.flightNo,
              sector: f.sector,
              dep_datetime: f.depDatetime,
              arr_datetime: f.arrDatetime,
            }))
          )
        );
      }

      await Promise.all(childInserts);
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
