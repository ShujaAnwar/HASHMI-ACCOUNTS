  import { supabase } from './supabase';
  import { Account, Voucher, AppConfig, AccountType, Currency, VoucherType, VoucherStatus, DashboardStats } from '../types';

  const mapVoucher = (v: any): Voucher => {
    let type = v.type as VoucherType;
    if (v.type === 'AV' && v.details && v.details.is_package) {
      type = VoucherType.PACKAGE;
    }
    return {
      id: v.id,
      type: type,
      voucherNum: v.voucher_num,
      date: v.date,
      currency: v.currency as Currency,
      roe: Number(v.roe),
      totalAmountPKR: Number(v.total_amount_pkr),
      description: v.description,
      status: v.status as VoucherStatus,
      reference: v.reference,
      customerId: v.customer_id,
      vendorId: v.vendor_id,
      details: v.details,
      createdAt: v.created_at
    };
  };

  const mapAccount = (a: any): Account => {
    const ledger = (a.ledger || []).map((l: any) => ({
      id: l.id,
      date: l.date,
      voucherId: l.voucher_id,
      voucherNum: l.voucher_num || '-', 
      description: l.description,
      debit: Number(l.debit),
      credit: Number(l.credit),
      balanceAfter: Number(l.balance_after),
      createdAt: l.created_at
    }));

    // Safety: Fallback to PKR if column is missing or null
    const currency = (a.currency as Currency) || Currency.PKR;

    // Recalculate dynamic balance from ledger entries
    const balance = ledger.reduce((sum, item) => sum + (item.debit - item.credit), 0);

    return {
      id: a.id,
      code: a.code,
      name: a.name,
      type: a.type as AccountType,
      cell: a.cell,
      location: a.location,
      currency,
      balance,
      companyName: a.company_name,
      contactNumber: a.contact_number,
      logoUrl: a.logo_url,
      ledger
    };
  };

// In-Memory Smart Cache to eliminate unnecessary DB Egress
let accountsCache: { data: Account[]; timestamp: number } | null = null;
let vouchersCache: { data: Voucher[]; timestamp: number } | null = null;
let configCache: { data: AppConfig & { fontSize?: number }; timestamp: number } | null = null;

const DATA_CACHE_TTL_MS = 60 * 1000; // 60 seconds TTL
const CONFIG_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes TTL

export const invalidateDbCache = (target?: 'accounts' | 'vouchers' | 'config' | 'all') => {
  if (!target || target === 'all') {
    accountsCache = null;
    vouchersCache = null;
    configCache = null;
  } else if (target === 'accounts') {
    accountsCache = null;
  } else if (target === 'vouchers') {
    vouchersCache = null;
  } else if (target === 'config') {
    configCache = null;
  }
};

  export const getAccounts = async (forceRefresh = false): Promise<Account[]> => {
    try {
      const now = Date.now();
      if (!forceRefresh && accountsCache && (now - accountsCache.timestamp < DATA_CACHE_TTL_MS)) {
        return accountsCache.data;
      }

      // Fetch accounts and all voucher statuses
      const accountsRes = await retryFetch(() => supabase
        .from('accounts')
        .select('*, ledger:ledger_entries(*)')
        .order('code', { ascending: true }));

      const { data, error } = accountsRes;
      if (error) {
        console.warn("Unable to fetch accounts:", error.message || error);
        return accountsCache ? accountsCache.data : [];
      }

      const vouchersMap = new Map<string, string>();
      if (vouchersCache?.data) {
        vouchersCache.data.forEach(v => vouchersMap.set(v.id, v.status));
      } else {
        // Fetch all voucher statuses in chunks so we never miss void statuses beyond 1000
        let vFrom = 0;
        let vMore = true;
        while (vMore) {
          const { data: vChunk } = await supabase
            .from('vouchers')
            .select('id, status')
            .range(vFrom, vFrom + 999);
          if (vChunk && vChunk.length > 0) {
            vChunk.forEach((v: any) => vouchersMap.set(v.id, v.status));
            if (vChunk.length < 1000) vMore = false;
            else vFrom += 1000;
          } else {
            vMore = false;
          }
        }
      }

      const result = ((data as any) || []).map((acc: any) => {
        const mappedAcc = mapAccount(acc);
        // Map voucher statuses locally
        mappedAcc.ledger = mappedAcc.ledger.map((l: any) => {
          const status = l.voucherId ? vouchersMap.get(l.voucherId) : undefined;
          return { ...l, voucherStatus: status as any };
        });
        
        // Recalculate balance excluding cancelled/voided vouchers
        mappedAcc.balance = mappedAcc.ledger.reduce((sum, item) => {
          if (item.voucherStatus === 'VOID') {
            return sum;
          }
          return sum + (item.debit - item.credit);
        }, 
        0);
        
        return mappedAcc;
      });

      accountsCache = { data: result, timestamp: Date.now() };
      return result;
    } catch (err) {
      console.error("System error fetching accounts:", err);
      return accountsCache ? accountsCache.data : [];
    }
  };

  const retryFetch = async (fn: () => PromiseLike<any>, retries = 3, delay = 1000): Promise<any> => {
    let lastError: any;
    for (let i = 0; i < retries; i++) {
      try {
        const result = await fn();
        if (!result.error) return result;
        lastError = result.error;
        if (result.error.message !== 'TypeError: Failed to fetch') return result; // Don't retry auth errors
      } catch (err) {
        lastError = err;
      }
      if (i < retries - 1) await new Promise(r => setTimeout(r, delay * Math.pow(2, i)));
    }
    return { data: null, error: lastError };
  };

  export const getVouchersCount = async (): Promise<number> => {
    try {
      const { count, error } = await supabase
        .from('vouchers')
        .select('*', { count: 'exact', head: true });
      if (!error && typeof count === 'number') {
        return count;
      }
    } catch (e) {
      console.warn("Failed to get voucher count:", e);
    }
    return vouchersCache?.data?.length || 0;
  };

  export const getVouchers = async (forceRefresh = false): Promise<Voucher[]> => {
    try {
      const now = Date.now();
      if (!forceRefresh && vouchersCache && (now - vouchersCache.timestamp < DATA_CACHE_TTL_MS)) {
        return vouchersCache.data;
      }

      const PAGE_SIZE = 1000;
      let allVouchersData: any[] = [];
      let from = 0;
      let hasMore = true;
      let fetchError: any = null;

      while (hasMore) {
        const { data, error } = await retryFetch(() => supabase
          .from('vouchers')
          .select('*')
          .order('date', { ascending: false })
          .order('created_at', { ascending: false })
          .range(from, from + PAGE_SIZE - 1));

        if (error) {
          fetchError = error;
          console.warn(`Error fetching vouchers chunk [${from} - ${from + PAGE_SIZE - 1}]:`, error.message || error);
          if (allVouchersData.length > 0) {
            // Keep partial results if earlier batches succeeded
            break;
          }
          return vouchersCache ? vouchersCache.data : [];
        }

        if (data && data.length > 0) {
          allVouchersData.push(...data);
          if (data.length < PAGE_SIZE) {
            hasMore = false;
          } else {
            from += PAGE_SIZE;
          }
        } else {
          hasMore = false;
        }
      }

      if (fetchError && allVouchersData.length === 0) {
        return vouchersCache ? vouchersCache.data : [];
      }

      const result = allVouchersData.map(mapVoucher);
      vouchersCache = { data: result, timestamp: Date.now() };
      return result;
    } catch (err) {
      console.error("System error fetching vouchers:", err);
      return vouchersCache ? vouchersCache.data : [];
    }
  };

  export const getAccountBasicById = async (id: string): Promise<Account | null> => {
    if (!id) return null;
    try {
      const { data, error } = await supabase
        .from('accounts')
        .select('id, code, name, type, cell, location, currency, company_name, contact_number, logo_url')
        .eq('id', id)
        .limit(1)
        .maybeSingle();
      if (error || !data) return null;
      return {
        id: data.id,
        code: data.code,
        name: data.name,
        type: data.type as AccountType,
        cell: data.cell,
        location: data.location,
        currency: (data.currency as Currency) || Currency.PKR,
        balance: 0,
        companyName: data.company_name,
        contactNumber: data.contact_number,
        logoUrl: data.logo_url,
        ledger: []
      };
    } catch {
      return null;
    }
  };

  const safeDecodeParam = (val: string): string => {
    try {
      return decodeURIComponent(val).trim();
    } catch {
      return val.trim();
    }
  };

  export const getVoucherByIdOrNum = async (idOrNum: string, fallbackNum?: string): Promise<Voucher | null> => {
    const candidates = [idOrNum, fallbackNum]
      .filter((x): x is string => Boolean(x && x.trim()))
      .map(safeDecodeParam)
      .filter((val, idx, arr) => arr.findIndex(v => v.toLowerCase() === val.toLowerCase()) === idx);

    if (candidates.length === 0) return null;

    for (const cleanTarget of candidates) {
      try {
        // 1. Check cached vouchers if available
        if (vouchersCache?.data) {
          const cached = vouchersCache.data.find(v =>
            (v.id && v.id.toLowerCase() === cleanTarget.toLowerCase()) ||
            (v.voucherNum && v.voucherNum.toLowerCase() === cleanTarget.toLowerCase())
          );
          if (cached) return cached;
        }

        // 2. Query Supabase by UUID or voucher_num
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanTarget);
        if (isUuid) {
          const { data } = await supabase
            .from('vouchers')
            .select('*')
            .eq('id', cleanTarget)
            .limit(1)
            .maybeSingle();
          if (data) return mapVoucher(data);
        }

        const { data: exactNum } = await supabase
          .from('vouchers')
          .select('*')
          .eq('voucher_num', cleanTarget)
          .limit(1)
          .maybeSingle();
        if (exactNum) return mapVoucher(exactNum);

        // 3. Case-insensitive fallback (handles lowercase/uppercase differences)
        const { data: ilikeList } = await supabase
          .from('vouchers')
          .select('*')
          .ilike('voucher_num', cleanTarget)
          .limit(1);
        if (ilikeList && ilikeList.length > 0) {
          return mapVoucher(ilikeList[0]);
        }
      } catch (err) {
        console.error("System error in getVoucherByIdOrNum:", err);
      }
    }
    return null;
  };

  export const getConfig = async (forceRefresh = false): Promise<AppConfig & { fontSize?: number }> => {
    try {
      const now = Date.now();
      if (!forceRefresh && configCache && (now - configCache.timestamp < CONFIG_CACHE_TTL_MS)) {
        return configCache.data;
      }

      const { data, error } = await retryFetch(() => supabase
        .from('app_config')
        .select('*')
        .limit(1)
        .maybeSingle());

      const localDvConfigRaw = typeof window !== 'undefined' ? localStorage.getItem('tlp_detailed_voucher_config') : null;
      const localDvConfig = localDvConfigRaw ? JSON.parse(localDvConfigRaw) : {};

      if (error || !data) {
        return {
          companyName: "TRAVELLDGER",
          appSubtitle: "Travels Services",
          companyAddress: "Karachi, Pakistan",
          companyPhone: "021000000",
          companyCell: "0334 3666777",
          companyEmail: "info@example.com",
          defaultROE: 74.5,
          logoSize: 80,
          fontSize: 16,
          accountNameCase: 'Sentence Case',
          banks: [],
          hotelPoliciesShow: true,
          hotelPoliciesText: "The usual check-in time is 2:00/4:00 PM hours however this might vary from hotel to hotel and with different destinations.\n\nRooms may not be available for early check-in, unless especially required in advance. However, luggage may be deposited at the hotel reception and collected once the room is allotted.\n\nNote that reservation may be canceled automatically after 18:00 hours if hotel is not informed about the approximate time of late arrivals.\n\nThe usual checkout time is at 12:00 hours however this might vary from hotel to hotel and with different destinations. Any late checkout may involve additional charges. Please check with the hotel reception in advance.\n\nFor any specific queries related to a particular hotel, kindly reach out to local support team for further assistance",
          publicWebUrl: localDvConfig.publicWebUrl || undefined,
          detailedVoucherPrefix: localDvConfig.detailedVoucherPrefix || 'UB-',
          detailedVoucherUrduTerms: Array.isArray(localDvConfig.detailedVoucherUrduTerms) ? localDvConfig.detailedVoucherUrduTerms : undefined
        };
      }

      const d = data as any;
      const result: AppConfig & { fontSize?: number } = {
        companyName: d.company_name,
        appSubtitle: d.app_subtitle,
        companyAddress: d.company_address,
        companyPhone: d.company_phone,
        companyCell: d.company_cell,
        companyEmail: d.company_email,
        companyLogo: d.company_logo,
        logoSize: d.logo_size,
        fontSize: d.font_size || 16,
        defaultROE: Number(d.default_roe),
        accountNameCase: d.account_name_case || 'Sentence Case',
        banks: d.banks || [],
        autoBackupEnabled: d.auto_backup_enabled || false,
        autoBackupIntervalEnabled: d.auto_backup_interval_enabled || false,
        autoBackupIntervalHours: d.auto_backup_interval_hours || 6,
        showHotelsList: d.show_hotels_list !== false,
        autoRefreshEnabled: d.auto_refresh_enabled || false,
        autoRefreshIntervalMinutes: d.auto_refresh_interval_minutes || 5,
        hotelPoliciesShow: d.hotel_policies_show !== false,
        hotelPoliciesText: d.hotel_policies_text || "The usual check-in time is 2:00/4:00 PM hours however this might vary from hotel to hotel and with different destinations.\n\nRooms may not be available for early check-in, unless especially required in advance. However, luggage may be deposited at the hotel reception and collected once the room is allotted.\n\nNote that reservation may be canceled automatically after 18:00 hours if hotel is not informed about the approximate time of late arrivals.\n\nThe usual checkout time is at 12:00 hours however this might vary from hotel to hotel and with different destinations. Any late checkout may involve additional charges. Please check with the hotel reception in advance.\n\nFor any specific queries related to a particular hotel, kindly reach out to local support team for further assistance",
        publicWebUrl: d.public_web_url || localDvConfig.publicWebUrl || undefined,
        detailedVoucherPrefix: d.detailed_voucher_prefix || localDvConfig.detailedVoucherPrefix || 'UB-',
        detailedVoucherUrduTerms: Array.isArray(d.detailed_voucher_urdu_terms) && d.detailed_voucher_urdu_terms.length > 0
          ? d.detailed_voucher_urdu_terms
          : (Array.isArray(localDvConfig.detailedVoucherUrduTerms) ? localDvConfig.detailedVoucherUrduTerms : undefined)
      };
      configCache = { data: result, timestamp: Date.now() };
      return result;
    } catch (err) {
      const localDvConfigRaw = typeof window !== 'undefined' ? localStorage.getItem('tlp_detailed_voucher_config') : null;
      const localDvConfig = localDvConfigRaw ? JSON.parse(localDvConfigRaw) : {};
      return {
        companyName: "Hashmi Travel Solutions",
        appSubtitle: "Travel Solutions by Shuja Anwar",
        companyAddress: "Karachi, Pakistan",
        companyPhone: "0313-2710182",
        companyCell: "0313-2710182",
        companyEmail: "Shujaanwaar@gmail.com",
        defaultROE: 74.5,
        logoSize: 80,
        fontSize: 16,
        accountNameCase: 'Sentence Case',
        banks: [],
        autoBackupEnabled: false,
        autoBackupIntervalEnabled: false,
        autoBackupIntervalHours: 6,
        showHotelsList: true,
        autoRefreshEnabled: false,
        autoRefreshIntervalMinutes: 5,
        hotelPoliciesShow: true,
        hotelPoliciesText: "The usual check-in time is 2:00/4:00 PM hours however this might vary from hotel to hotel and with different destinations.\n\nRooms may not be available for early check-in, unless especially required in advance. However, luggage may be deposited at the hotel reception and collected once the room is allotted.\n\nNote that reservation may be canceled automatically after 18:00 hours if hotel is not informed about the approximate time of late arrivals.\n\nThe usual checkout time is at 12:00 hours however this might vary from hotel to hotel and with different destinations. Any late checkout may involve additional charges. Please check with the hotel reception in advance.\n\nFor any specific queries related to a particular hotel, kindly reach out to local support team for further assistance",
        publicWebUrl: localDvConfig.publicWebUrl || undefined,
        detailedVoucherPrefix: localDvConfig.detailedVoucherPrefix || 'UB-',
        detailedVoucherUrduTerms: Array.isArray(localDvConfig.detailedVoucherUrduTerms) ? localDvConfig.detailedVoucherUrduTerms : undefined
      };
    }
  };

  export const saveConfig = async (config: AppConfig & { fontSize?: number }) => {
    invalidateDbCache('config');
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(
          'tlp_detailed_voucher_config',
          JSON.stringify({
            publicWebUrl: config.publicWebUrl?.trim() || '',
            detailedVoucherPrefix: config.detailedVoucherPrefix || 'UB-',
            detailedVoucherUrduTerms: config.detailedVoucherUrduTerms,
          })
        );
      } catch {
        // Ignore storage quota errors
      }
    }

    const payload: any = {
      id: '00000000-0000-0000-0000-000000000001',
      company_name: config.companyName,
      app_subtitle: config.appSubtitle,
      company_address: config.companyAddress,
      company_phone: config.companyPhone,
      company_cell: config.companyCell,
      company_email: config.companyEmail,
      company_logo: config.companyLogo,
      logo_size: config.logoSize,
      font_size: (config as any).fontSize || 16,
      default_roe: config.defaultROE,
      account_name_case: config.accountNameCase,
      banks: config.banks,
      auto_backup_enabled: config.autoBackupEnabled,
      auto_backup_interval_enabled: config.autoBackupIntervalEnabled,
      auto_backup_interval_hours: config.autoBackupIntervalHours,
      show_hotels_list: config.showHotelsList !== false,
      auto_refresh_enabled: config.autoRefreshEnabled,
      auto_refresh_interval_minutes: config.autoRefreshIntervalMinutes,
      hotel_policies_show: config.hotelPoliciesShow !== false,
      hotel_policies_text: config.hotelPoliciesText,
      detailed_voucher_prefix: config.detailedVoucherPrefix || 'UB-',
      detailed_voucher_urdu_terms: config.detailedVoucherUrduTerms || []
    };

    const { error } = await retryFetch(() => supabase
      .from('app_config')
      .upsert(payload));
    
    if (error) {
      console.warn("Config save failed, attempting fallback (Database schema might be outdated)...", error);
      // First retry without detailed_voucher_* columns in case only those two weren't migrated yet
      const midPayload = { ...payload };
      delete midPayload.detailed_voucher_prefix;
      delete midPayload.detailed_voucher_urdu_terms;

      const { error: midError } = await supabase
        .from('app_config')
        .upsert(midPayload);

      if (!midError) {
        return;
      }

      const fallbackPayload = { ...midPayload };
      delete fallbackPayload.account_name_case;
      delete fallbackPayload.banks;
      delete fallbackPayload.font_size;
      delete fallbackPayload.auto_backup_enabled;
      delete fallbackPayload.auto_backup_interval_enabled;
      delete fallbackPayload.auto_backup_interval_hours;
      delete fallbackPayload.show_hotels_list;
      delete fallbackPayload.auto_refresh_enabled;
      delete fallbackPayload.auto_refresh_interval_minutes;
      delete fallbackPayload.hotel_policies_show;
      delete fallbackPayload.hotel_policies_text;
      
      const { error: fallbackError } = await supabase
        .from('app_config')
        .upsert(fallbackPayload);
        
      if (fallbackError) {
        console.error("Critical config save failure:", fallbackError);
      } else {
        // Fallback succeeded, but new columns were skipped
        throw new Error("SCHEMA_OUT_OF_SYNC");
      }
    }
  };

  export const getDashboardMetrics = async (): Promise<DashboardStats> => {
    try {
      const { data, error } = await retryFetch(() => supabase.from('dashboard_stats').select('*').maybeSingle());
      if (error || !data) return { totalReceivables: 0, totalPayables: 0, totalIncome: 0, totalCash: 0 };
      const d = data as any;
      return {
        totalReceivables: Number(d.total_receivables),
        totalPayables: Number(d.total_payables),
        totalIncome: Number(d.total_revenue),
        totalCash: Number(d.total_cash_bank)
      };
    } catch (err) {
      return { totalReceivables: 0, totalPayables: 0, totalIncome: 0, totalCash: 0 };
    }
  };

  export const exportFullDatabase = async () => {
    const [accounts, vouchers, config, hajiMasterRes, resolutionsRes] = await Promise.all([
      getAccounts(),
      getVouchers(),
      getConfig(),
      supabase.from('haji_master').select('*'),
      supabase.from('haji_action_resolutions').select('*')
    ]);
    
    // Recalculate balances for export to ensure the backup is 100% accurate
    const verifiedAccounts = accounts.map(acc => {
      const calculatedBalance = (acc.ledger || []).reduce((sum, entry) => sum + (entry.debit - entry.credit), 0);
      return { ...acc, balance: calculatedBalance };
    });

    return { 
      accounts: verifiedAccounts, 
      vouchers, 
      config, 
      hajiMaster: hajiMasterRes.data || [], 
      hajiActionResolutions: resolutionsRes.data || [] 
    };
  };

  export const importFullDatabase = async (data: any) => {
    const { accounts, vouchers, config, hajiMaster, hajiActionResolutions } = data;

    try {
      console.log("Starting database restoration...");

      // 1. Restore Config (Upsert is safe)
      if (config) {
        console.log("Restoring config...");
        const mappedConfig: any = {
          companyName: config.companyName || config.company_name || config.CompanyName,
          appSubtitle: config.appSubtitle || config.app_subtitle || config.AppSubtitle,
          companyAddress: config.companyAddress || config.company_address || config.CompanyAddress,
          companyPhone: config.companyPhone || config.company_phone || config.CompanyPhone,
          companyCell: config.companyCell || config.company_cell || config.CompanyCell,
          companyEmail: config.companyEmail || config.company_email || config.CompanyEmail,
          companyLogo: config.companyLogo || config.company_logo || config.CompanyLogo,
          logoSize: config.logoSize || config.logo_size || config.LogoSize,
          fontSize: config.fontSize || config.font_size || config.FontSize || 16,
          defaultROE: config.defaultROE || config.default_roe || config.DefaultROE,
          accountNameCase: config.accountNameCase || config.account_name_case || config.AccountNameCase,
          banks: config.banks || config.Banks,
          autoBackupEnabled: config.autoBackupEnabled !== undefined ? config.autoBackupEnabled : (config.auto_backup_enabled !== undefined ? config.auto_backup_enabled : config.AutoBackupEnabled),
          autoBackupIntervalEnabled: config.autoBackupIntervalEnabled !== undefined ? config.autoBackupIntervalEnabled : (config.auto_backup_interval_enabled !== undefined ? config.auto_backup_interval_enabled : config.AutoBackupIntervalEnabled),
          autoBackupIntervalHours: config.autoBackupIntervalHours !== undefined ? config.autoBackupIntervalHours : (config.auto_backup_interval_hours !== undefined ? config.auto_backup_interval_hours : config.AutoBackupIntervalHours),
          showHotelsList: config.showHotelsList !== undefined ? config.showHotelsList : (config.show_hotels_list !== undefined ? config.show_hotels_list : config.ShowHotelsList),
          autoRefreshEnabled: config.autoRefreshEnabled !== undefined ? config.autoRefreshEnabled : (config.auto_refresh_enabled !== undefined ? config.auto_refresh_enabled : config.AutoRefreshEnabled),
          autoRefreshIntervalMinutes: config.autoRefreshIntervalMinutes !== undefined ? config.autoRefreshIntervalMinutes : (config.auto_refresh_interval_minutes !== undefined ? config.auto_refresh_interval_minutes : config.AutoRefreshIntervalMinutes),
          hotelPoliciesShow: config.hotelPoliciesShow !== undefined ? config.hotelPoliciesShow : (config.hotel_policies_show !== undefined ? config.hotel_policies_show : config.HotelPoliciesShow),
          hotelPoliciesText: config.hotelPoliciesText || config.hotel_policies_text || config.HotelPoliciesText
        };
        await saveConfig(mappedConfig);
      }

      // 1.1 Restore Haji Master
      if (hajiMaster && hajiMaster.length > 0) {
        console.log("Clearing haji_master...");
        await supabase.from('haji_master').delete().neq('id', '00000000-0000-0000-0000-000000000000');
        
        console.log(`Restoring ${hajiMaster.length} haji_master entries...`);
        const { error: hajiErr } = await supabase.from('haji_master').insert(hajiMaster);
        if (hajiErr) {
          console.error("Haji Master restoration failed:", hajiErr);
        }
      }

      // 1.2 Restore Haji Action Resolutions
      if (hajiActionResolutions && hajiActionResolutions.length > 0) {
        console.log("Clearing haji_action_resolutions...");
        await supabase.from('haji_action_resolutions').delete().neq('id', '00000000-0000-0000-0000-000000000000');
        
        console.log(`Restoring ${hajiActionResolutions.length} haji_action_resolutions entries...`);
        const { error: resErr } = await supabase.from('haji_action_resolutions').insert(hajiActionResolutions);
        if (resErr) {
          console.error("Haji Action Resolutions restoration failed:", resErr);
        }
      }

      // 2. Clear existing data (Order matters for foreign keys)
      // We delete ledger entries first as they depend on both accounts and vouchers
      console.log("Clearing ledger entries...");
      await supabase.from('ledger_entries').delete().neq('id', '00000000-0000-0000-0000-000000000000');

      console.log("Clearing vouchers...");
      await supabase.from('vouchers').delete().neq('id', '00000000-0000-0000-0000-000000000000');

      console.log("Clearing accounts...");
      await supabase.from('accounts').delete().neq('id', '00000000-0000-0000-0000-000000000000');

      // 3. Restore Accounts (Start with 0 balance, ledger will rebuild it)
      if (accounts && accounts.length > 0) {
        console.log(`Restoring ${accounts.length} accounts...`);
        const accountsToInsert = accounts.map((a: any) => ({
          id: a.id || a.ID,
          code: a.code || a.Code,
          name: a.name || a.Name,
          type: a.type || a.Type,
          cell: a.cell !== undefined ? a.cell : a.Cell,
          location: a.location !== undefined ? a.location : a.Location,
          currency: a.currency || a.Currency || 'PKR',
          balance: 0, // Reset to 0, will be recalculated from ledger
          company_name: a.companyName || a.company_name || a.CompanyName || null,
          contact_number: a.contactNumber || a.contact_number || a.ContactNumber || null,
          logo_url: a.logoUrl || a.logo_url || a.LogoUrl || null
        }));
        
        const { error: accErr } = await supabase.from('accounts').insert(accountsToInsert);
        if (accErr) {
          console.warn("Account restoration failed, attempting fallback without currency column...", accErr);
          const fallbackAccounts = accountsToInsert.map((a: any) => {
            const { currency, ...rest } = a;
            return rest;
          });
          const { error: accFallbackErr } = await supabase.from('accounts').insert(fallbackAccounts);
          if (accFallbackErr) throw new Error(`Failed to restore accounts: ${accFallbackErr.message}`);
        }
      }

      // 4. Restore Vouchers
      if (vouchers && vouchers.length > 0) {
        console.log(`Restoring ${vouchers.length} vouchers...`);
        const vouchersToInsert = vouchers.map((v: any) => ({
          id: v.id || v.ID,
          type: v.type || v.Type,
          voucher_num: v.voucherNum !== undefined ? v.voucherNum : (v.voucher_num !== undefined ? v.voucher_num : v.VoucherNum),
          date: v.date || v.Date,
          currency: v.currency || v.Currency,
          roe: v.roe !== undefined ? v.roe : v.ROE,
          total_amount_pkr: v.totalAmountPKR !== undefined ? v.totalAmountPKR : (v.total_amount_pkr !== undefined ? v.total_amount_pkr : v.TotalAmountPKR),
          description: v.description !== undefined ? v.description : v.Description,
          status: v.status || v.Status,
          reference: v.reference !== undefined ? v.reference : v.Reference,
          customer_id: v.customerId || v.customer_id || v.CustomerID || null,
          vendor_id: v.vendorId || v.vendor_id || v.VendorID || null,
          details: v.details || v.Details
        }));
        
        const { error: vchErr } = await supabase.from('vouchers').insert(vouchersToInsert);
        if (vchErr) throw new Error(`Failed to restore vouchers: ${vchErr.message}`);
      }

      // 5. Restore Ledger Entries
      const allLedgerEntries: any[] = [];
      if (accounts) {
        accounts.forEach((a: any) => {
          const ledgerList = a.ledger || a.Ledger;
          if (ledgerList && ledgerList.length > 0) {
            ledgerList.forEach((l: any) => {
              const entry: any = {
                account_id: a.id || a.ID,
                date: l.date || l.Date,
                voucher_id: (l.voucherId || l.voucher_id || l.VoucherID) ? (l.voucherId || l.voucher_id || l.VoucherID) : null,
                voucher_num: l.voucherNum !== undefined ? l.voucherNum : (l.voucher_num !== undefined ? l.voucher_num : l.VoucherNum),
                description: l.description !== undefined ? l.description : l.Description,
                debit: l.debit !== undefined ? l.debit : (l.Debit || 0),
                credit: l.credit !== undefined ? l.credit : (l.Credit || 0),
                balance_after: l.balanceAfter !== undefined ? l.balanceAfter : (l.balance_after !== undefined ? l.balance_after : (l.BalanceAfter || 0))
              };
              if (l.id || l.ID) {
                entry.id = l.id || l.ID;
              }
              allLedgerEntries.push(entry);
            });
          }
        });
      }

      if (allLedgerEntries.length > 0) {
        console.log(`Restoring ${allLedgerEntries.length} ledger entries...`);
        const chunkSize = 40;
        for (let i = 0; i < allLedgerEntries.length; i += chunkSize) {
          const chunk = allLedgerEntries.slice(i, i + chunkSize);
          const { error: ledgErr } = await supabase.from('ledger_entries').insert(chunk);
          if (ledgErr) {
            console.warn(`Ledger batch ${Math.floor(i/chunkSize) + 1} failed, attempting fallback without voucher_num...`, ledgErr);
            const fallbackChunk = chunk.map((l: any) => {
              const { voucher_num, ...rest } = l;
              return rest;
            });
            const { error: ledgFallbackErr } = await supabase.from('ledger_entries').insert(fallbackChunk);
            if (ledgFallbackErr) throw new Error(`Failed to restore ledger entries (batch ${Math.floor(i/chunkSize) + 1}): ${ledgFallbackErr.message}`);
          }
        }
      }

      // 6. Final Step: Recalculate all balances in the database to be absolutely sure
      console.log("Recalculating final balances...");
      const { error: finalErr } = await supabase.rpc('recalculate_all_balances');
      if (finalErr) {
        console.warn("RPC recalculate_all_balances failed, attempting manual update...", finalErr);
        // Fallback if RPC is not defined or fails
        const { data: accs } = await supabase.from('accounts').select('id');
        if (accs && accs.length > 0) {
          console.log(`Running manual balance recovery for ${accs.length} accounts...`);
          for (const acc of accs) {
            if (!acc.id) continue;
            const { data: ledger } = await supabase.from('ledger_entries').select('debit, credit').eq('account_id', acc.id);
            const bal = (ledger || []).reduce((s, e) => s + (e.debit - e.credit), 0);
            await supabase.from('accounts').update({ balance: bal }).eq('id', acc.id);
          }
          console.log("Manual balance recovery complete.");
        }
      }

      console.log("Database restoration complete.");
      invalidateDbCache('all');
    } catch (err) {
      console.error("Database restoration failed:", err);
      throw err;
    }
  };
