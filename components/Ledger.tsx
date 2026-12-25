  import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { Account, AccountType, Voucher, Currency, AppConfig, VoucherType, DetailedVoucher } from '../types';
import { formatCurrency, formatDate, resolveNights } from '../utils/format';
import DateInput from './DateInput';
import { generateSearchableLedgerPdf, printElementAsVectorPdf } from '../utils/searchablePdfExport';
import { AccountingService } from '../services/AccountingService';
import { DetailedVoucherService } from '../services/DetailedVoucherService';
import { resolveDetailedVoucherLedgerMetrics } from '../utils/detailedVoucherLedgerMetrics';
import { getAccounts, getVouchers, getConfig } from '../services/db';
import { supabase } from '../services/supabase';

  interface LedgerProps {
    config: AppConfig;
    refreshKey?: number;
    type?: AccountType;
    onEditVoucher: (v: Voucher) => void;
    onViewVoucher?: (v: Voucher) => void;
    initialAccountId?: string | null;
    clearInitialAccount?: () => void;
  }

  const Ledger: React.FC<LedgerProps> = ({ config, refreshKey, type, onEditVoucher, onViewVoucher, initialAccountId, clearInitialAccount }) => {
    const [searchTerm, setSearchTerm] = useState('');
    const [ledgerSearchTerm, setLedgerSearchTerm] = useState('');
    const [selectedAccount, setSelectedAccount] = useState<Account | null>(null);
    const [showAddModal, setShowAddModal] = useState(false);
    const [formMode, setFormMode] = useState<'CREATE' | 'EDIT'>('CREATE');
    const [accountToEdit, setAccountToEdit] = useState<Account | null>(null);
    const [accountList, setAccountList] = useState<Account[]>([]);
    const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
    const [allAccountsForCode, setAllAccountsForCode] = useState<Account[]>([]);
    const [vouchers, setVouchers] = useState<Voucher[]>([]);
    const [detailedVouchers, setDetailedVouchers] = useState<DetailedVoucher[]>([]);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleBulkDelete = async () => {
      if (selectedAccountIds.length === 0) return;
      if (window.confirm(`Delete ${selectedAccountIds.length} account heads? This will purge ALL history for these IDs.`)) {
        setIsSubmitting(true);
        try {
          await AccountingService.deleteAccounts(selectedAccountIds);
          setSelectedAccountIds([]);
          await refreshAccountList();
        } catch (err: any) {
          alert(`Bulk Deletion Error: ${err.message}`);
        } finally {
          setIsSubmitting(false);
        }
      }
    };
    const [isExporting, setIsExporting] = useState(false);
    const [isSharing, setIsSharing] = useState(false);
    const [sendPaymentReminder, setSendPaymentReminder] = useState(true);
    
    const [viewCurrency, setViewCurrency] = useState<Currency>(Currency.PKR);
    const [fromDate, setFromDate] = useState<string>('');
    const [toDate, setToDate] = useState<string>('');
    const [sortOrder, setSortOrder] = useState<'asc' | 'desc' | 'none'>('none');
    const pdfRef = useRef<HTMLDivElement>(null);

    const [formData, setFormData] = useState<any>({ 
      name: '', cell: '', location: '', code: '', openingBalance: 0, 
      balanceType: type === AccountType.CUSTOMER ? 'dr' : 'cr',
      currency: Currency.PKR,
      type: type || AccountType.CASH_BANK,
      companyName: '',
      contactNumber: '',
      logoUrl: ''
    });

    const refreshAccountList = useCallback(async () => {
      const data = await getAccounts();
      setAllAccountsForCode(data);
      const filtered = type ? data.filter(a => a.type === type) : data;
      setAccountList(filtered);
      
      setSelectedAccount(prev => {
        if (!prev) return null;
        return data.find(a => a.id === prev.id) || null;
      });
    }, [type]);

    useEffect(() => {
      getVouchers().then(setVouchers);
      DetailedVoucherService.getAll().then(setDetailedVouchers).catch(console.error);
    }, []);

    useEffect(() => {
      setSelectedAccount(null);
      setSearchTerm('');
      setSelectedAccountIds([]);
      refreshAccountList();
    }, [type, refreshAccountList]);

    useEffect(() => {
      if (initialAccountId && accountList.length > 0) {
        const acc = accountList.find(a => a.id === initialAccountId);
        if (acc) {
          setSelectedAccount(acc);
          clearInitialAccount?.();
        }
      }
    }, [initialAccountId, accountList, clearInitialAccount]);

    useEffect(() => {
      refreshAccountList();
      getVouchers().then(setVouchers);
      DetailedVoucherService.getAll().then(setDetailedVouchers).catch(console.error);
    }, [refreshKey, refreshAccountList]);

    const generateNextCode = useCallback((targetType?: AccountType) => {
      if (!targetType) return '';
      const prefix = targetType === AccountType.CUSTOMER ? '11' : '21';
      const existing = allAccountsForCode.filter(a => a.code?.startsWith(prefix));
      if (existing.length === 0) return `${prefix}01`;
      const codes = existing.map(a => parseInt(a.code || '0')).filter(n => !isNaN(n));
      return (Math.max(...codes) + 1).toString();
    }, [allAccountsForCode]);

    const handleEditAccount = (acc: Account) => {
      setFormMode('EDIT');
      setAccountToEdit(acc);
      
      const obEntry = acc.ledger?.find(e => e.description === 'Opening Balance (Initial Measurement)');
      
      setFormData({
        name: acc.name,
        cell: acc.cell || '',
        location: acc.location || '',
        code: acc.code || '',
        openingBalance: obEntry ? (obEntry.debit || obEntry.credit) : 0,
        balanceType: obEntry ? (obEntry.debit > 0 ? 'dr' : 'cr') : (acc.balance >= 0 ? 'dr' : 'cr'),
        currency: acc.currency || Currency.PKR,
        companyName: acc.companyName || '',
        contactNumber: acc.contactNumber || '',
        logoUrl: acc.logoUrl || ''
      });
      setShowAddModal(true);
    };

    const handleCloneAccount = (acc: Account) => {
      setFormMode('CREATE');
      setAccountToEdit(null);
      setFormData({
        name: `${acc.name} (Clone)`,
        cell: acc.cell || '',
        location: acc.location || '',
        code: generateNextCode(type),
        openingBalance: 0,
        balanceType: type === AccountType.CUSTOMER ? 'dr' : 'cr',
        currency: acc.currency || Currency.PKR,
        companyName: acc.companyName || '',
        contactNumber: acc.contactNumber || '',
        logoUrl: acc.logoUrl || ''
      });
      setShowAddModal(true);
    };

    const handleDeleteAccount = async (id: string) => {
      if (window.confirm('Delete account head? This will purge all transaction history associated with this ID.')) {
        try {
          await AccountingService.deleteAccount(id);
          await refreshAccountList();
        } catch (err: any) {
          alert(`Deletion Error: ${err.message}`);
        }
      }
    };

    const filteredAccounts = useMemo(() => {
      let result = [...accountList];
      
      if (searchTerm) {
        const lowSearch = searchTerm.toLowerCase();
        result = result.filter(a => 
          a.name.toLowerCase().includes(lowSearch) || 
          a.code?.includes(searchTerm)
        );
      }

      if (sortOrder === 'asc') {
        result.sort((a, b) => a.balance - b.balance);
      } else if (sortOrder === 'desc') {
        result.sort((a, b) => b.balance - a.balance);
      }

      return result;
    }, [accountList, searchTerm, sortOrder]);

    const listStats = useMemo(() => {
      const count = filteredAccounts.length;
      const totalBalance = filteredAccounts.reduce((sum, acc) => sum + acc.balance, 0);
      return { count, totalBalance };
    }, [filteredAccounts]);

    const currentROE = config?.defaultROE || 74.5;

    const getConvertedVal = useCallback((val: number, roeOverride?: number) => {
      if (viewCurrency === Currency.PKR) return val;
      const roe = roeOverride || currentROE;
      return val / (roe || 1);
    }, [viewCurrency, currentROE]);

    const findMatchingBookingItem = (entry: any, voucher: Voucher | undefined) => {
      if (!voucher || !voucher.details) return undefined;
      const desc = entry.description || '';
      const descLower = desc.toLowerCase();

      let items: any[] = [];
      if (voucher.type === VoucherType.ALL_IN_ONE || (voucher.type as string) === 'AV') {
        if (descLower.includes('transport:')) {
          items = voucher.details.transportItems || [];
        } else if (descLower.includes('visa:')) {
          items = voucher.details.visaItems || [];
        } else if (descLower.includes('ticket:')) {
          items = voucher.details.ticketItems || [];
        } else if (descLower.includes('hotel:')) {
          items = voucher.details.hotelItems || [];
        } else {
          items = voucher.details.items || voucher.details.hotelItems || voucher.details.transportItems || voucher.details.visaItems || [];
        }
      } else if (voucher.type === VoucherType.PACKAGE || (voucher.type as string) === 'PKV') {
        items = voucher.details.hotelStays || voucher.details.items || [];
      } else {
        items = voucher.details.items || voucher.details.hotelItems || voucher.details.hotelStays || [];
      }

      if (!items.length) return voucher.details;
      if (items.length === 1) return items[0];

      // 1. Check explicit index tag like (#1), (#2), Stay #1
      const idxTagMatch = desc.match(/\(#(\d+)\)\s*$/) || desc.match(/Stay #(\d+)/i) || desc.match(/\b#(\d+)\b\s*$/);
      if (idxTagMatch) {
        const idx = parseInt(idxTagMatch[1], 10) - 1;
        if (items[idx]) return items[idx];
      }

      const amt = Number(entry.debit || entry.credit || 0);
      const rateMul = voucher.currency === Currency.SAR ? (voucher.roe || 1) : 1;

      const getExpectedPKR = (it: any) => {
        if (voucher.type === VoucherType.TRANSPORT || descLower.includes('transport:')) {
          const ur = Number(it.rate || 0);
          const vehicles = Number(it.numVehicles) || 1;
          return ur * vehicles * rateMul;
        }
        if (voucher.type === VoucherType.VISA || descLower.includes('visa:')) {
          const ur = Number(it.rate || 0);
          const qty = Number(it.quantity) || 1;
          return ur * qty * rateMul;
        }
        if (it.cost !== undefined && Number(it.cost) > 0 && (voucher.type === VoucherType.PACKAGE || !it.unitRate)) {
          return Number(it.cost) * rateMul;
        }
        const ur = Number(it.unitRate || 0);
        const rooms = Number(it.numRooms || 1);
        const nights = resolveNights(it, voucher.details) || 1;
        return ur * rooms * nights * rateMul;
      };

      const matchesItemDate = (it: any) => {
        const rawDate = it.fromDate || it.checkIn || it.date;
        if (!rawDate) return false;
        const candidates = [
          String(rawDate).toLowerCase(),
          formatDate(rawDate).toLowerCase(),
        ];
        const parsed = new Date(rawDate);
        if (!isNaN(parsed.getTime())) {
          const dd = String(parsed.getDate()).padStart(2, '0');
          const mm = String(parsed.getMonth() + 1).padStart(2, '0');
          const yyyy = parsed.getFullYear();
          candidates.push(`${dd}-${mm}-${yyyy}`, `${dd}/${mm}/${yyyy}`);
        }
        return candidates.some(c => c && descLower.includes(c));
      };

      let pool = items;
      if (voucher.type === VoucherType.TRANSPORT || descLower.includes('transport:')) {
        const bySector = items.filter((it: any) => {
          if (it.isMultiSector && Array.isArray(it.subSectors) && it.subSectors.length > 0) {
            return it.subSectors.some((s: any) => s.route && descLower.includes(String(s.route).toLowerCase()));
          }
          const sec = (it.sector === 'CUSTOM' ? it.customLabel : it.sector) || '';
          return sec && descLower.includes(sec.toLowerCase());
        });
        const sectorPool = bySector.length > 0 ? bySector : items;
        const byVehicle = sectorPool.filter((it: any) => {
          const veh = String(it.vehicle || '').trim().toLowerCase();
          return veh && (descLower.includes(`(${veh})`) || descLower.includes(`x ${veh})`));
        });
        pool = byVehicle.length > 0 ? byVehicle : sectorPool;
      } else if (voucher.type === VoucherType.VISA || descLower.includes('visa:')) {
        const byPax = items.filter((it: any) => {
          const pax = it.paxName || '';
          const pp = it.passportNumber || '';
          return (pax && descLower.includes(pax.toLowerCase())) || (pp && descLower.includes(pp.toLowerCase()));
        });
        pool = byPax.length > 0 ? byPax : items;
      } else {
        const byHotel = items.filter((it: any) => it.hotelName && descLower.includes(String(it.hotelName).toLowerCase()));
        pool = byHotel.length > 0 ? byHotel : items;
      }

      if (amt > 0) {
        const matchedByAmt = pool.filter((it: any) => Math.abs(getExpectedPKR(it) - amt) <= 2);
        if (matchedByAmt.length === 1) return matchedByAmt[0];
        if (matchedByAmt.length > 1) {
          const sub = matchedByAmt.find(matchesItemDate);
          if (sub) return sub;
          return matchedByAmt[0];
        }
      }

      const sub = pool.find(matchesItemDate);
      return sub || pool[0];
    };

    const getNarrativeForLedger = (entry: any, voucher: Voucher | undefined) => {
      if (!voucher || !voucher.details) {
        let desc = entry.description || '-';
        if (entry.voucherNum?.startsWith('RV') && entry.reference && !desc.toUpperCase().includes(entry.reference.toUpperCase())) {
          desc += ` | SLIP #: ${entry.reference}`;
        }
        return desc;
      }

      // For Transport, Hotel, Package, and Receipt vouchers, we dynamically construct/enhance the narrative
      if (
        voucher.type !== VoucherType.HOTEL && 
        voucher.type !== VoucherType.PACKAGE && 
        voucher.type !== VoucherType.TRANSPORT && 
        voucher.type !== ('TV' as any) &&
        voucher.type !== VoucherType.RECEIPT && 
        voucher.type !== ('RV' as any)
      ) {
        if (entry.description && entry.description !== '-' && entry.description.trim() !== '') {
          const suffix = (voucher.type === VoucherType.VISA && voucher.details?.sendToEmbassy)
            ? ' | 🏛️ SENT TO EMBASSY'
            : '';
          return entry.description + suffix;
        }
      }
      
      if (voucher.type === VoucherType.RECEIPT || voucher.type === ('RV' as any) || entry.voucherNum?.startsWith('RV')) {
        const slipNo = voucher.reference || voucher.details?.slipNo || voucher.details?.slipNumber || voucher.details?.reference || voucher.details?.chequeNumber || voucher.details?.receiptNo;
        const slipStr = slipNo ? ` | SLIP #: ${String(slipNo).toUpperCase()}` : '';
        
        let baseDesc = (entry.description && entry.description !== '-' && entry.description.trim() !== '' && entry.description !== 'Receipt Voucher') 
          ? entry.description 
          : (voucher.description || 'RECEIPT VOUCHER');
        
        if (slipNo && !baseDesc.toUpperCase().includes(String(slipNo).toUpperCase())) {
          return `${baseDesc}${slipStr}`;
        }
        return baseDesc;
      }

      if (voucher.type === VoucherType.PACKAGE) {
        if (entry.description && !entry.description.startsWith('UMRAH PACKAGE')) {
          return entry.description;
        }
        const details = voucher.details || {};
        const hajjisList = details.hajjis || [];
        const totalPilgrims = hajjisList.length || 1;
        const pilgrimNames = hajjisList.map((h: any) => h.fullName).join(', ');
        const pricePerHaji = Number(details.packagePricePerHaji || 0);
        const currencySymbol = voucher.currency === Currency.SAR ? 'SAR' : (voucher.currency || 'USD');
        const roe = voucher.roe || 1;
        const roeText = voucher.currency === Currency.SAR ? `(ROE: ${roe})` : '';
        const totalInOriginal = pricePerHaji * totalPilgrims;
        
        return `UMRAH PACKAGE: ${totalPilgrims} Pax @ ${currencySymbol} ${pricePerHaji.toLocaleString()}/Pax = ${currencySymbol} ${totalInOriginal.toLocaleString()} ${roeText} | Pilgrims: ${pilgrimNames} | Note: ${voucher.description || ''}`;
      }
      
      if (voucher.type === VoucherType.HOTEL) {
        const matchedItem = findMatchingBookingItem(entry, voucher) || voucher.details.items?.[0] || voucher.details || {};
        
        const pax = (voucher.details.paxName || matchedItem.paxName || 'N/A').toUpperCase();
        const hotel = (matchedItem.hotelName || voucher.details.hotelName || 'N/A').toUpperCase();
        const roomType = (matchedItem.roomType || voucher.details.roomType || '').toUpperCase();
        const ci = matchedItem.fromDate || voucher.details.fromDate || '-';
        const co = matchedItem.toDate || voucher.details.toDate || '-';
        const nights = resolveNights(matchedItem, voucher.details);
        const rooms = matchedItem.numRooms || voucher.details.numRooms || '1';
        const mealsRaw = matchedItem.meals || voucher.details.meals;
        const meals = Array.isArray(mealsRaw) 
          ? mealsRaw.join(', ') 
          : (mealsRaw && mealsRaw !== 'NONE' ? mealsRaw : 'N/A');
        
        const roomTypePart = roomType ? ` | Room Type: ${roomType}` : '';
        return `${pax} | ${hotel} | Checkin: ${ci} | Checkout: ${co} | Nights: ${nights} | Rooms: ${rooms}${roomTypePart} | Meals: ${meals}`;
      }

      if (voucher.type === VoucherType.ALL_IN_ONE) {
        const descLower = (entry.description || '').toLowerCase();
        const isExplicitNonHotel = descLower.includes('transport:') || descLower.includes('visa:') || descLower.includes('ticket:') || descLower.includes('service fee');
        if (descLower.includes('hotel:') || (!isExplicitNonHotel && voucher.details?.hotelItems && voucher.details.hotelItems.length > 0)) {
          const item = findMatchingBookingItem(entry, voucher) || voucher.details?.hotelItems?.[0];
          if (item) {
            const itemPax = (item.paxName || voucher.details.paxName || 'N/A').toUpperCase();
            const hotel = (item.hotelName || 'N/A').toUpperCase();
            const city = item.city ? ` (${item.city.toUpperCase()})` : '';
            const roomType = (item.roomType || 'N/A').toUpperCase();
            const ci = item.fromDate ? formatDate(item.fromDate) : '-';
            const co = item.toDate ? formatDate(item.toDate) : '-';
            const nights = resolveNights(item);
            const rooms = item.numRooms || '1';
            return `HOTEL: ${itemPax} | ${hotel}${city} | IN: ${ci} | OUT: ${co} | NIGHTS: ${nights} | ROOMS: ${rooms} | ROOM TYPE: ${roomType}`;
          }
        }
        if (descLower.includes('transport:') || (!descLower.includes('visa:') && !descLower.includes('ticket:') && !descLower.includes('service fee') && voucher.details?.transportItems && voucher.details.transportItems.length > 0)) {
          const item = findMatchingBookingItem(entry, voucher) || voucher.details?.transportItems?.[0];
          if (item) {
            const itemPax = (item.paxName || voucher.details.paxName || 'N/A').toUpperCase();
            let sectorName = '';
            if (item.isMultiSector && item.subSectors && Array.isArray(item.subSectors)) {
              sectorName = item.subSectors.map((ss: any) => ss.date ? `${ss.route} [${formatDate(ss.date)}]` : ss.route).join(' -> ');
            } else {
              sectorName = item.sector === 'CUSTOM' ? (item.customLabel || 'Custom Route') : item.sector;
            }
            const moveDate = item.date || voucher.details?.departureDate || voucher.date;
            const moveDateStr = moveDate && moveDate !== '-' ? ` | MOVEMENT DATE: ${formatDate(moveDate)}` : '';
            return `TRANSPORT: ${itemPax} | ${sectorName.toUpperCase()} (${(item.vehicle || 'CAR').toUpperCase()})${moveDateStr}`;
          }
        }
        return entry.description && entry.description !== '-' ? entry.description : (voucher.description || '-');
      }

      if (voucher.type === VoucherType.TRANSPORT || voucher.type === ('TV' as any)) {
        const matchedItem = findMatchingBookingItem(entry, voucher) || voucher.details.items?.[0] || voucher.details || {};
        const tPax = (voucher.details?.paxName || matchedItem.paxName || 'N/A').toUpperCase();
        const vehicle = (matchedItem.vehicle || voucher.details?.vehicle || 'N/A').toUpperCase();
        const vehicleCount = Number(matchedItem.numVehicles) || 1;
        const vehicleText = vehicleCount > 1 ? `${vehicleCount}X ${vehicle}` : vehicle;
        
        let sector = (matchedItem.sector === 'CUSTOM' ? matchedItem.customLabel : (matchedItem.sector === 'MULTI_SECTOR' ? 'Multi-Sector' : matchedItem.sector)) || 'N/A';
        if (matchedItem.isMultiSector && matchedItem.subSectors?.length > 0) {
          sector = matchedItem.subSectors.map((s: any) => {
            const sDate = s.date ? ` [${formatDate(s.date)}]` : '';
            return `${s.route}${sDate}`;
          }).join(' -> ');
        }
        
        const moveDate = matchedItem.date || voucher.details?.departureDate || voucher.details?.travelDate || voucher.date;
        const moveDateStr = moveDate && moveDate !== '-' ? ` | MOVEMENT DATE: ${formatDate(moveDate)}` : '';
        const flightStr = voucher.details?.flightNum ? ` | FLT: ${String(voucher.details.flightNum).toUpperCase()}` : '';
        const descStr = voucher.description ? ` | ${voucher.description.toUpperCase()}` : '';
        
        return `${tPax} | ${sector.toUpperCase()} (${vehicleText})${moveDateStr}${flightStr}${descStr}`;
      }

      if (voucher.type === VoucherType.VISA) {
        return entry.description || 'VISA PROCESSING';
      }

      if (voucher.type === VoucherType.TICKET) {
        const pax = (voucher.details.paxName || 'N/A').toUpperCase();
        const airline = (voucher.details.airline || 'N/A').toUpperCase();
        const sector = (voucher.details.sector || 'N/A').toUpperCase();
        const pnr = (voucher.reference || 'N/A').toUpperCase();
        return `${pax} | ${airline} | ${sector} | PNR: ${pnr}`;
      }
      
      return entry.description && entry.description !== '-' ? entry.description : (voucher.description || '-');
    };

    const isBookingCompleted = (entry: any, voucher: Voucher | undefined): boolean => {
      if (!voucher) return false;
      if ((entry as any).isCancelled || (entry as any).isOpening) return false;

      const isDatePassed = (dateVal?: string | Date | null): boolean => {
        if (!dateVal) return false;
        try {
          const str = String(dateVal).trim();
          if (!str || str === '-') return false;
          
          const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
          let d: Date;
          if (dmyMatch) {
            const day = parseInt(dmyMatch[1], 10);
            const month = parseInt(dmyMatch[2], 10) - 1;
            const year = parseInt(dmyMatch[3], 10);
            d = new Date(year, month, day);
          } else {
            d = new Date(str);
          }
          
          if (isNaN(d.getTime())) return false;
          
          const now = new Date();
          const targetDate = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
          const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
          return targetDate <= todayDate;
        } catch {
          return false;
        }
      };

      if (voucher.type === VoucherType.HOTEL) {
        const matchedItem = findMatchingBookingItem(entry, voucher) || voucher.details?.items?.[0] || voucher.details || {};
        const ci = matchedItem.fromDate || voucher.details?.fromDate || voucher.details?.checkIn || voucher.date;
        return isDatePassed(ci);
      }

      if (voucher.type === VoucherType.TRANSPORT) {
        const matchedItem = findMatchingBookingItem(entry, voucher) || voucher.details?.items?.[0] || {};
        const moveDate = matchedItem.date || voucher.details?.date || voucher.date;
        return isDatePassed(moveDate);
      }

      if (voucher.type === VoucherType.ALL_IN_ONE) {
        const descLower = (entry.description || '').toLowerCase();
        if (descLower.includes('hotel:') || (voucher.details?.hotelItems && voucher.details.hotelItems.length > 0)) {
          const item = findMatchingBookingItem(entry, voucher) || voucher.details?.hotelItems?.[0];
          const ci = item?.fromDate || voucher.details?.fromDate || voucher.date;
          return isDatePassed(ci);
        }
        if (descLower.includes('transport:') || (voucher.details?.transportItems && voucher.details.transportItems.length > 0)) {
          const item = findMatchingBookingItem(entry, voucher) || voucher.details?.transportItems?.[0];
          const moveDate = item?.date || voucher.details?.date || voucher.date;
          return isDatePassed(moveDate);
        }
      }

      if (voucher.type === VoucherType.PACKAGE) {
        const descLower = (entry.description || '').toLowerCase();
        if (descLower.includes('hotel stay') || descLower.includes('makkah hotel') || descLower.includes('madinah hotel')) {
          const item = findMatchingBookingItem(entry, voucher);
          const ci = item?.checkIn || voucher.details?.makkahCheckIn || voucher.details?.madinahCheckIn || voucher.date;
          return isDatePassed(ci);
        }
        if (descLower.includes('transport:')) {
          const moveDate = voucher.details?.transportDate || voucher.date;
          return isDatePassed(moveDate);
        }
      }

      return false;
    };

    const ledgerWithRunningBalance = useMemo(() => {
      if (!selectedAccount) return [];
      const sortedLedger = [...selectedAccount.ledger].sort((a, b) => {
        const dateA = new Date(a.date).getTime();
        const dateB = new Date(b.date).getTime();
        if (dateA !== dateB) return dateA - dateB;
        
        // Prioritize Opening Balance if dates are identical
        const isObA = a.description?.includes('Opening Balance');
        const isObB = b.description?.includes('Opening Balance');
        if (isObA && !isObB) return -1;
        if (!isObA && isObB) return 1;
        
        // Use createdAt as secondary sort key for same-day transactions
        if (a.createdAt && b.createdAt) {
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        }
        
        // Stable tie-breaker
        return (a.id || '').localeCompare(b.id || '');
      });

      let running = 0;
      const fullLedger = sortedLedger.map(entry => {
        const voucher = entry.voucherId ? vouchers.find(v => v.id === entry.voucherId) : undefined;
        const dvMetrics = !voucher ? resolveDetailedVoucherLedgerMetrics(entry, detailedVouchers) : undefined;
        const isCancelled = entry.voucherStatus === 'VOID' || (voucher?.status === 'VOID');
        const dvRoe = dvMetrics?.isDetailedVoucher && dvMetrics.numericRoe && dvMetrics.numericRoe > 1 ? dvMetrics.numericRoe : undefined;
        const itemRoe = voucher?.roe || dvRoe || currentROE || 1;

        let displayDebit = entry.debit;
        let displayCredit = entry.credit;

        if (viewCurrency === Currency.SAR) {
          displayDebit = entry.debit > 0 ? (entry.debit / itemRoe) : 0;
          displayCredit = entry.credit > 0 ? (entry.credit / itemRoe) : 0;
        }

        if (!isCancelled) {
          running += (displayDebit - displayCredit);
        }
        return { 
          ...entry, 
          displayDebit, 
          displayCredit, 
          balanceAfter: running, 
          itemRoe,
          isCancelled 
        };
      });

      if (!fromDate && !toDate) return fullLedger;

      const start = fromDate ? new Date(fromDate).getTime() : 0;
      const end = toDate ? new Date(toDate).getTime() : Infinity;

      const preEntries = fullLedger.filter(e => new Date(e.date).getTime() < start);
      const periodEntries = fullLedger.filter(e => {
        const t = new Date(e.date).getTime();
        return t >= start && t <= end;
      });

      if (preEntries.length === 0) return periodEntries;

      const lastPreEntry = preEntries[preEntries.length - 1];
      const openingBalanceRow = {
        id: 'period-opening',
        date: fromDate,
        description: 'Balance Brought Forward',
        debit: lastPreEntry.balanceAfter > 0 ? (viewCurrency === Currency.SAR ? lastPreEntry.balanceAfter * currentROE : lastPreEntry.balanceAfter) : 0,
        credit: lastPreEntry.balanceAfter < 0 ? (viewCurrency === Currency.SAR ? Math.abs(lastPreEntry.balanceAfter) * currentROE : Math.abs(lastPreEntry.balanceAfter)) : 0,
        displayDebit: lastPreEntry.balanceAfter > 0 ? lastPreEntry.balanceAfter : 0,
        displayCredit: lastPreEntry.balanceAfter < 0 ? Math.abs(lastPreEntry.balanceAfter) : 0,
        balanceAfter: lastPreEntry.balanceAfter,
        itemRoe: currentROE,
        isOpening: true
      };

      return [openingBalanceRow, ...periodEntries];
    }, [selectedAccount, fromDate, toDate, viewCurrency, vouchers, detailedVouchers, currentROE]);

    const getEntryLedgerMetrics = useCallback((entry: any, voucher: Voucher | undefined) => {
      const dvMetrics = !voucher
        ? resolveDetailedVoucherLedgerMetrics(entry, detailedVouchers)
        : { isDetailedVoucher: false, rate: '-', rooms: '-', nights: '-', roe: '-' };

      const displayType = voucher?.type || ((entry.description?.includes('Opening') || (entry as any).isOpening) ? 'OP' : dvMetrics.isDetailedVoucher ? 'DV' : '-');
      const isReceipt = voucher?.type === VoucherType.RECEIPT || voucher?.type === ('RV' as any) || displayType === 'RV' || entry.voucherNum?.startsWith('RV');
      const itemRoe = voucher?.roe || currentROE;
      const isSar = voucher?.currency === Currency.SAR;

      let displayRateSar = '-';
      let displayRooms = '-';
      let displayNights = '-';
      let displayRoe: string | number = '-';

      const descLower = (entry.description || '').toLowerCase();
      const isAioNonHotel = descLower.includes('transport:') || descLower.includes('visa:') || descLower.includes('ticket:') || descLower.includes('service fee');

      if (isReceipt) {
        displayRateSar = '-';
        displayRooms = '-';
        displayNights = '-';
        displayRoe = '-';
      } else if (voucher?.type === VoucherType.HOTEL || (voucher?.type as string) === 'HOTEL') {
        const item = findMatchingBookingItem(entry, voucher) || voucher.details.items?.[0] || voucher.details;
        const rateVal = item?.unitRate !== undefined ? Number(item.unitRate) : (voucher.details?.unitRate !== undefined ? Number(voucher.details.unitRate) : undefined);
        if (rateVal !== undefined && !isNaN(rateVal) && rateVal > 0) {
          displayRateSar = (isSar ? rateVal : rateVal / (voucher.roe || currentROE || 1)).toLocaleString(undefined, { minimumFractionDigits: 0 });
        } else if (isSar) {
          displayRateSar = ((entry.debit + entry.credit) / (voucher?.roe || 1)).toLocaleString(undefined, { minimumFractionDigits: 0 });
        }
        displayRooms = item?.numRooms || voucher.details?.numRooms || '-';
        const resolvedN = resolveNights(item, voucher.details);
        displayNights = resolvedN > 0 ? String(resolvedN) : '-';
        displayRoe = voucher?.roe ? voucher.roe : (viewCurrency === Currency.SAR ? ((entry as any).itemRoe || currentROE) : (isSar ? itemRoe : '-'));
      } else if (voucher?.type === VoucherType.ALL_IN_ONE && (descLower.includes('hotel:') || (!isAioNonHotel && voucher.details?.hotelItems && voucher.details.hotelItems.length > 0))) {
        const item = findMatchingBookingItem(entry, voucher) || voucher.details?.hotelItems?.[0];
        if (item && item.unitRate !== undefined && Number(item.unitRate) > 0) {
          displayRateSar = Number(item.unitRate).toLocaleString(undefined, { minimumFractionDigits: 0 });
          displayRooms = item.numRooms || '-';
          const resolvedN = resolveNights(item);
          displayNights = resolvedN > 0 ? String(resolvedN) : '-';
        } else if (isSar) {
          displayRateSar = (voucher?.details?.unitRate || (entry.debit + entry.credit) / (voucher?.roe || 1)).toLocaleString(undefined, { minimumFractionDigits: 0 });
        }
        displayRoe = voucher?.roe ? voucher.roe : (viewCurrency === Currency.SAR ? ((entry as any).itemRoe || currentROE) : (isSar ? itemRoe : '-'));
      } else if (voucher?.type === VoucherType.ALL_IN_ONE && descLower.includes('transport:')) {
        const item = findMatchingBookingItem(entry, voucher) || voucher.details?.transportItems?.[0];
        const rateVal = item?.rate !== undefined ? Number(item.rate) : undefined;
        if (rateVal !== undefined && !isNaN(rateVal) && rateVal > 0) {
          displayRateSar = rateVal.toLocaleString(undefined, { minimumFractionDigits: 0 });
        }
        displayRooms = item?.numVehicles || '1';
        displayNights = '-';
        displayRoe = voucher?.roe ? voucher.roe : (viewCurrency === Currency.SAR ? ((entry as any).itemRoe || currentROE) : (isSar ? itemRoe : '-'));
      } else if (voucher?.type === VoucherType.ALL_IN_ONE && descLower.includes('visa:')) {
        const item = findMatchingBookingItem(entry, voucher) || voucher.details?.visaItems?.[0];
        const rateVal = item?.rate !== undefined ? Number(item.rate) : undefined;
        if (rateVal !== undefined && !isNaN(rateVal) && rateVal > 0) {
          displayRateSar = (isSar ? rateVal : rateVal / (voucher.roe || currentROE || 1)).toLocaleString(undefined, { minimumFractionDigits: 0 });
        }
        displayRooms = item?.quantity || '-';
        displayNights = '-';
        displayRoe = voucher?.roe ? voucher.roe : (viewCurrency === Currency.SAR ? ((entry as any).itemRoe || currentROE) : (isSar ? itemRoe : '-'));
      } else if (voucher?.type === VoucherType.PACKAGE && (descLower.includes('hotel stay') || descLower.includes('makkah hotel') || descLower.includes('madinah hotel'))) {
        const item = findMatchingBookingItem(entry, voucher);
        if (item) {
          const resolvedN = resolveNights(item);
          displayRooms = item.numRooms || '-';
          displayNights = resolvedN > 0 ? String(resolvedN) : '-';
          const costVal = Number(item.cost || 0);
          const roomsVal = Number(item.numRooms || 1);
          const nightsVal = resolvedN || 1;
          if (costVal > 0 && nightsVal > 0 && roomsVal > 0) {
            displayRateSar = (costVal / (roomsVal * nightsVal)).toLocaleString(undefined, { minimumFractionDigits: 0 });
          }
        }
        displayRoe = voucher?.roe ? voucher.roe : (viewCurrency === Currency.SAR ? ((entry as any).itemRoe || currentROE) : (isSar ? itemRoe : '-'));
      } else if (voucher?.type === VoucherType.TRANSPORT || (voucher?.type as string) === 'TRANSPORT') {
        if (descLower.includes('service fee')) {
          displayRateSar = '-';
          displayRooms = '-';
          displayNights = '-';
        } else {
          const item = findMatchingBookingItem(entry, voucher) || voucher.details.items?.[0];
          const rateVal = item?.rate !== undefined ? Number(item.rate) : undefined;
          const amtVal = Number(entry.debit || 0) + Number(entry.credit || 0);
          const numV = Math.max(1, Number(item?.numVehicles || 1));
          const rateMul = isSar ? (voucher?.roe || 1) : 1;
          const expectedPKR = (rateVal !== undefined && !isNaN(rateVal) && rateVal > 0) ? (rateVal * numV * rateMul) : 0;
          if (rateVal !== undefined && !isNaN(rateVal) && rateVal > 0 && (amtVal <= 0 || Math.abs(expectedPKR - amtVal) <= 2)) {
            displayRateSar = rateVal.toLocaleString(undefined, { minimumFractionDigits: 0 });
          } else if (amtVal > 0) {
            displayRateSar = (amtVal / rateMul / numV).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
          }
          displayRooms = item?.numVehicles || 1;
          displayNights = '-';
        }
        displayRoe = voucher?.roe ? voucher.roe : (viewCurrency === Currency.SAR ? ((entry as any).itemRoe || currentROE) : (isSar ? itemRoe : '-'));
      } else if (voucher?.type === VoucherType.VISA) {
        const item = findMatchingBookingItem(entry, voucher) || voucher.details.items?.[0];
        const rateVal = item?.rate !== undefined ? Number(item.rate) : undefined;
        if (rateVal !== undefined && !isNaN(rateVal) && rateVal > 0) {
          displayRateSar = (isSar ? rateVal : rateVal / (voucher.roe || currentROE || 1)).toLocaleString(undefined, { minimumFractionDigits: 0 });
        } else {
          const amtVal = entry.debit + entry.credit;
          const roeVal = voucher?.roe || 1;
          const qtyVal = Number(item?.quantity || 1);
          displayRateSar = (amtVal / roeVal / qtyVal).toLocaleString(undefined, { minimumFractionDigits: 0 });
        }
        displayRooms = item?.quantity || '-';
        displayNights = '-';
        displayRoe = voucher?.roe ? voucher.roe : (viewCurrency === Currency.SAR ? ((entry as any).itemRoe || currentROE) : (isSar ? itemRoe : '-'));
      } else if (dvMetrics.isDetailedVoucher) {
        displayRateSar = dvMetrics.rate;
        displayRooms = dvMetrics.rooms;
        displayNights = dvMetrics.nights;
        displayRoe = dvMetrics.roe;
      } else {
        if (isSar) {
          displayRateSar = (voucher?.details?.unitRate || (entry.debit + entry.credit) / (voucher?.roe || 1)).toLocaleString(undefined, { minimumFractionDigits: 0 });
        }
        displayRoe = voucher?.roe ? voucher.roe : (viewCurrency === Currency.SAR ? ((entry as any).itemRoe || currentROE) : (isSar ? itemRoe : '-'));
      }

      return {
        displayType,
        isReceipt,
        displayRateSar,
        displayRooms,
        displayNights,
        displayRoe,
        dvMetrics,
      };
    }, [detailedVouchers, currentROE, viewCurrency]);

    const scrollToPos = (position: 'top' | 'middle' | 'bottom') => {
      const mainElem = document.querySelector('main');
      const targets = [window, mainElem, document.documentElement, document.body].filter(Boolean);

      targets.forEach((target) => {
        if (!target) return;
        let scrollHeight = 0;
        if (target === window) {
          scrollHeight = Math.max(
            document.body.scrollHeight,
            document.documentElement.scrollHeight,
            mainElem?.scrollHeight || 0
          );
        } else {
          scrollHeight = (target as HTMLElement).scrollHeight || 0;
        }

        let targetTop = 0;
        if (position === 'middle') {
          targetTop = scrollHeight / 2;
        } else if (position === 'bottom') {
          targetTop = scrollHeight;
        }

        if (typeof target.scrollTo === 'function') {
          try {
            target.scrollTo({ top: targetTop, behavior: 'smooth' });
          } catch (e) {
            if ('scrollTop' in target) {
              (target as HTMLElement).scrollTop = targetTop;
            }
          }
        } else if ('scrollTop' in target) {
          (target as HTMLElement).scrollTop = targetTop;
        }
      });
    };

    const scrollToTop = () => scrollToPos('top');
    const scrollToMiddle = () => scrollToPos('middle');
    const scrollToBottom = () => scrollToPos('bottom');

    const filteredLedgerEntries = useMemo(() => {
      if (!ledgerSearchTerm.trim()) return ledgerWithRunningBalance;
      const term = ledgerSearchTerm.toLowerCase().trim();
      return ledgerWithRunningBalance.filter(entry => {
        const voucher = vouchers.find(v => v.id === entry.voucherId);
        const displayVNum = (voucher?.voucherNum || entry.voucherNum || '').toLowerCase();
        const narration = getNarrativeForLedger(entry, voucher).toLowerCase();
        const origDesc = (entry.description || '').toLowerCase();
        const dateStr = (entry.date || '').toLowerCase();
        const formattedD = formatDate(entry.date).toLowerCase();
        const debitStr = entry.debit ? entry.debit.toString() : '';
        const creditStr = entry.credit ? entry.credit.toString() : '';
        const balStr = (entry as any).balanceAfter !== undefined ? (entry as any).balanceAfter.toString() : '';
        const isCompleted = isBookingCompleted(entry, voucher);

        return (
          displayVNum.includes(term) ||
          narration.includes(term) ||
          origDesc.includes(term) ||
          dateStr.includes(term) ||
          formattedD.includes(term) ||
          debitStr.includes(term) ||
          creditStr.includes(term) ||
          balStr.includes(term) ||
          (isCompleted && ('completed'.includes(term) || 'done'.includes(term)))
        );
      });
    }, [ledgerWithRunningBalance, ledgerSearchTerm, vouchers]);

    const visaColorsMap = useMemo(() => {
      const visaVoucherNums = new Set<string>();
      ledgerWithRunningBalance.forEach(entry => {
        const voucher = vouchers.find(v => v.id === entry.voucherId);
        const displayType = voucher?.type || ((entry.description?.includes('Opening') || (entry as any).isOpening) ? 'OP' : '-');
        const isVisa = voucher?.type === VoucherType.VISA || displayType === 'VV' || entry.voucherNum?.startsWith('VV');
        if (isVisa && entry.voucherNum) {
          visaVoucherNums.add(entry.voucherNum);
        }
      });

      const uniqueVouchers = Array.from(visaVoucherNums);
      const colorList = [
        'bg-blue-50/60 dark:bg-blue-950/20 border-blue-100/80 dark:border-blue-900/20 text-slate-800 dark:text-slate-200',
        'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-100/80 dark:border-emerald-900/20 text-slate-800 dark:text-slate-200',
        'bg-amber-50/60 dark:bg-amber-950/20 border-amber-100/80 dark:border-amber-900/20 text-slate-800 dark:text-slate-200',
        'bg-violet-50/60 dark:bg-violet-950/20 border-violet-100/80 dark:border-violet-900/20 text-slate-800 dark:text-slate-200',
        'bg-rose-50/60 dark:bg-rose-950/20 border-rose-100/80 dark:border-rose-900/20 text-slate-800 dark:text-slate-200',
        'bg-cyan-50/60 dark:bg-cyan-950/20 border-cyan-100/80 dark:border-cyan-900/20 text-slate-800 dark:text-slate-200',
        'bg-orange-50/60 dark:bg-orange-950/20 border-orange-100/80 dark:border-orange-900/20 text-slate-800 dark:text-slate-200',
      ];

      const map: Record<string, string> = {};
      uniqueVouchers.forEach((vNum, index) => {
        const matchingVoucher = vouchers.find(v => v.voucherNum === vNum);
        if (matchingVoucher?.details?.sendToEmbassy) {
          map[vNum] = 'bg-fuchsia-100/70 dark:bg-fuchsia-950/40 border-fuchsia-300 dark:border-fuchsia-900/50 text-fuchsia-950 dark:text-fuchsia-100 border-l-4 border-l-fuchsia-600 font-bold';
        } else {
          map[vNum] = colorList[index % colorList.length];
        }
      });
      return map;
    }, [ledgerWithRunningBalance, vouchers]);

    const handleDownloadPDF = async () => {
      if (!selectedAccount) return;
      
      setIsExporting(true);
      try {
        const { doc, fileName } = generateSearchableLedgerPdf({
          account: selectedAccount,
          entries: filteredLedgerEntries,
          vouchers,
          detailedVouchers,
          config,
          currency: viewCurrency,
          currentROE,
          fromDate,
          toDate,
          getNarrative: (entry, v) => getNarrativeForLedger(entry, v)
        });
        
        doc.save(fileName);
      } catch (err) {
        console.error("Searchable PDF Export Error, trying fallback:", err);
        if (pdfRef.current) {
          try {
            const fileName = `Ledger_${selectedAccount.name.replace(/\s+/g, '_')}_${formatDate(new Date())}.pdf`;
            const opt = {
              margin: 2,
              filename: fileName,
              image: { type: 'jpeg', quality: 0.98 },
              html2canvas: { scale: 2, useCORS: true, logging: false, backgroundColor: '#ffffff', width: 1122 },
              jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
              pagebreak: { mode: ['css', 'legacy'] }
            };
            // @ts-ignore
            await html2pdf().set(opt).from(pdfRef.current).save();
          } catch (err2) {
            alert("Failed to generate PDF. Please try again.");
          }
        }
      } finally {
        setIsExporting(false);
      }
    };

    const handlePrintVectorPDF = () => {
      if (!pdfRef.current || !selectedAccount) return;
      printElementAsVectorPdf(
        pdfRef.current,
        `Ledger_${selectedAccount.name.replace(/\s+/g, '_')}_${formatDate(new Date())}`,
        {
          marginTopBottomMm: 2,
          marginLeftRightMm: 4,
          compactVertical: true,
        }
      );
    };

    const handleWhatsAppShare = async () => {
      if (!selectedAccount) return;
      
      setIsSharing(true);
      try {
        const { blob, fileName } = generateSearchableLedgerPdf({
          account: selectedAccount,
          entries: filteredLedgerEntries,
          vouchers,
          detailedVouchers,
          config,
          currency: viewCurrency,
          currentROE,
          fromDate,
          toDate,
          getNarrative: (entry, v) => getNarrativeForLedger(entry, v)
        });

        const file = new File([blob], fileName, { type: 'application/pdf' });

        const finalBalance = ledgerWithRunningBalance.length > 0 
          ? ledgerWithRunningBalance[ledgerWithRunningBalance.length - 1].balanceAfter 
          : (viewCurrency === Currency.SAR ? ((selectedAccount.balance || 0) / currentROE) : selectedAccount.balance);
        const displayBalance = `${formatCurrency(Math.abs(finalBalance))} ${finalBalance >= 0 ? 'DR' : 'CR'}`;
        const currencyPrefix = viewCurrency === Currency.PKR ? 'Rs:' : 'SAR:';
        const customMessage = sendPaymentReminder
          ? `Assalam o alaikum - Your Balance amount is ${currencyPrefix} *${displayBalance}* please make the payment as soon as possible. JAZAKALLAH KHAIR.`
          : `Assalam o alaikum - Your Balance amount is ${currencyPrefix} *${displayBalance}*  JAZAKALLAH KHAIR.`;

        let sharedSuccessfully = false;
        if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({
              files: [file],
              title: fileName,
              text: customMessage,
            });
            sharedSuccessfully = true;
          } catch (shareErr) {
            console.warn("Navigator share failed, falling back:", shareErr);
          }
        }

        if (!sharedSuccessfully) {
          // Download the searchable vector PDF
          const link = document.createElement('a');
          link.href = URL.createObjectURL(blob);
          link.download = fileName;
          link.click();
          
          // Then open WhatsApp
          const message = encodeURIComponent(customMessage);
          const whatsappUrl = /Android|iPhone|iPad/i.test(navigator.userAgent) 
            ? `whatsapp://send?text=${message}`
            : `https://web.whatsapp.com/send?text=${message}`;
          
          window.open(whatsappUrl, '_blank');
        }
      } catch (err) {
        console.error("WhatsApp Share Error:", err);
      } finally {
        setIsSharing(false);
      }
    };

    const handleFormSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      setIsSubmitting(true);
      try {
        if (formMode === 'EDIT' && accountToEdit) {
          await AccountingService.updateAccount(accountToEdit.id, formData);
        } else {
          await AccountingService.createAccount(
            formData.name, 
            type || formData.type, 
            formData.cell, 
            formData.location, 
            formData.openingBalance, 
            formData.balanceType === 'dr', 
            formData.code, 
            formData.currency,
            formData.companyName,
            formData.contactNumber,
            formData.logoUrl
          );
        }
        setShowAddModal(false);
        await refreshAccountList();
      } catch (err: any) {
        alert(`Error: ${err.message}`);
      } finally { setIsSubmitting(false); }
    };

    const handleRecalculate = async () => {
      try {
        const { error } = await supabase.rpc('recalculate_all_balances');
        if (error) throw error;
        await refreshAccountList();
        alert("Database balances synchronized and recalculated successfully.");
      } catch (err) {
        console.error("Recalculation failed:", err);
        alert("Failed to recalculate balances. Please ensure the SQL script has been run in Supabase.");
      }
    };

    if (!config) return null;

    const totalVisibleDebit = ledgerWithRunningBalance.filter(e => !(e as any).isOpening && !(e as any).isCancelled).reduce((sum, entry) => sum + ((entry as any).displayDebit !== undefined ? (entry as any).displayDebit : entry.debit), 0);
    const totalVisibleCredit = ledgerWithRunningBalance.filter(e => !(e as any).isOpening && !(e as any).isCancelled).reduce((sum, entry) => sum + ((entry as any).displayCredit !== undefined ? (entry as any).displayCredit : entry.credit), 0);
    const totalTransactions = ledgerWithRunningBalance.filter(e => e.voucherId || (!(e as any).isOpening && e.voucherNum)).length;

    const renderMobileAccounts = () => (
      <div className="md:hidden space-y-4">
        {filteredAccounts.map((acc) => (
          <div 
            key={acc.id} 
            onClick={() => setSelectedAccount(acc)}
            className={`bg-white dark:bg-slate-900 p-5 rounded-[2rem] border border-slate-100 dark:border-slate-800 shadow-sm active:scale-[0.98] transition-all relative ${selectedAccountIds.includes(acc.id) ? 'ring-2 ring-blue-500 bg-blue-50/50 dark:bg-blue-900/10' : ''}`}
          >
            <div className="absolute top-4 left-4 z-10">
              <input 
                type="checkbox" 
                className="w-5 h-5 rounded-full border-slate-300 text-blue-600 focus:ring-blue-500 shadow-sm"
                checked={selectedAccountIds.includes(acc.id)}
                onChange={(e) => { 
                  e.stopPropagation(); 
                  setSelectedAccountIds(prev => 
                    prev.includes(acc.id) ? prev.filter(i => i !== acc.id) : [...prev, acc.id]
                  ); 
                }}
              />
            </div>
            <div className="flex justify-between items-start mb-3 ml-8">
              <div className="flex-1 flex items-center space-x-3">
                {acc.logoUrl && (
                  <div className="w-10 h-10 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-800 flex-shrink-0 overflow-hidden flex items-center justify-center p-1">
                    <img src={acc.logoUrl} alt="Logo" className="max-w-full max-h-full object-contain" />
                  </div>
                )}
                <div>
                  <span className="text-[8px] font-black text-blue-600 bg-blue-50 dark:bg-blue-900/30 px-2 py-0.5 rounded-lg uppercase tracking-widest">{acc.code || 'NO CODE'}</span>
                  <h3 className="text-lg font-black text-slate-800 dark:text-white uppercase tracking-tight mt-1 truncate">{acc.name}</h3>
                </div>
              </div>
              <div className="text-right">
                <p className={`text-lg font-orbitron font-black tracking-tighter ${acc.balance >= 0 ? 'text-blue-600' : 'text-rose-500'}`}>
                  {formatCurrency(Math.floor(acc.balance))}
                </p>
                <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest mt-0.5">{acc.balance >= 0 ? 'Debit (Dr)' : 'Credit (Cr)'}</p>
              </div>
            </div>
            <p className="ml-8 text-[9px] font-bold text-slate-400 uppercase tracking-widest leading-none mt-[-8px] mb-3">{acc.location || 'Location Independent'}</p>
            
            <div className="flex justify-end space-x-2 pt-3 border-t border-slate-50 dark:border-slate-800">
              <button 
                onClick={(e) => { e.stopPropagation(); handleEditAccount(acc); }}
                className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl text-xs active:bg-blue-600 active:text-white transition-colors"
              >✏️</button>
              <button 
                onClick={(e) => { e.stopPropagation(); handleCloneAccount(acc); }}
                className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl text-xs active:bg-blue-600 active:text-white transition-colors"
              >👯</button>
              <button 
                onClick={(e) => { e.stopPropagation(); handleDeleteAccount(acc.id); }}
                className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl text-xs active:bg-rose-600 active:text-white transition-colors"
              >🗑️</button>
            </div>
          </div>
        ))}
        {filteredAccounts.length === 0 && (
          <div className="py-20 text-center">
            <span className="text-3xl block mb-4">🔍</span>
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">No accounts found</p>
          </div>
        )}
      </div>
    );

    const renderMobileLedger = () => (
      <div className="md:hidden space-y-4">
        {filteredLedgerEntries.map((entry, idx) => {
          const voucher = vouchers.find(v => v.id === entry.voucherId);
          const { displayType, displayRateSar, displayRooms, displayNights, displayRoe } = getEntryLedgerMetrics(entry, voucher);
          const isVisa = voucher?.type === VoucherType.VISA || displayType === 'VV' || entry.voucherNum?.startsWith('VV');
          const highlightClass = (isVisa && entry.voucherNum) 
            ? visaColorsMap[entry.voucherNum] || '' 
            : '';
          const bgAndBorder = highlightClass 
            ? highlightClass.split(' ').filter(c => c.startsWith('bg-') || c.includes('dark:bg-') || c.startsWith('border-') || c.includes('dark:border-') || c.startsWith('border-l-')).join(' ') 
            : '';

          const isCancelled = (entry as any).isCancelled;
          const isCompleted = isBookingCompleted(entry, voucher);
          const hasMetrics = displayRateSar !== '-' || displayRooms !== '-' || displayNights !== '-' || displayRoe !== '-';
          return (
            <div 
              key={idx}
              className={`p-5 rounded-[2rem] border transition-all ${
                isCancelled
                  ? 'border-red-300 bg-rose-50/20 dark:border-red-900/40 dark:bg-rose-950/10'
                  : (entry as any).isOpening 
                    ? 'bg-blue-50/50 dark:bg-blue-900/10 border-blue-100 dark:border-blue-900/20' 
                    : bgAndBorder 
                      ? bgAndBorder 
                      : isCompleted
                        ? 'bg-white dark:bg-slate-900 border-emerald-200/70 dark:border-emerald-900/40'
                        : 'bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800'
              }`}
            >
              <div className="flex justify-between items-center mb-3">
                <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                  <span className="text-[9px] font-black text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 px-2 py-0.5 rounded-md">S.No: {idx + 1}</span>
                  <span className="text-[9px] font-black text-slate-400 uppercase tracking-[0.2em]">{formatDate(entry.date)}</span>
                  {entry.voucherNum && (
                    <span className="text-[9px] font-black text-slate-500 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md uppercase">{entry.voucherNum}</span>
                  )}
                  {isCancelled && (
                    <span className="px-1.5 py-0.5 text-[8px] font-black uppercase tracking-widest bg-red-100 text-red-600 rounded-md">CANCELLED</span>
                  )}
                  {isCompleted && !isCancelled && (
                    <span className="px-1.5 py-0.5 text-[8px] font-black uppercase tracking-widest bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300/60 dark:border-emerald-700/50 rounded-md flex items-center gap-1">
                      <span>✓</span> COMPLETED
                    </span>
                  )}
                </div>
                {entry.voucherId && (
                  <button 
                    onClick={() => onViewVoucher?.(vouchers.find(v => v.id === entry.voucherId)!)}
                    className="px-3 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-600 rounded-full text-[8px] font-black uppercase tracking-widest"
                  >
                    View Ref
                  </button>
                )}
              </div>
              
              <p className={`text-[11px] font-bold uppercase leading-relaxed mb-3 ${isCancelled ? 'line-through text-red-500/80' : 'text-slate-700 dark:text-slate-300'}`}>
                {getNarrativeForLedger(entry, vouchers.find(v => v.id === entry.voucherId))}
              </p>

              {hasMetrics && (
                <div className="grid grid-cols-4 gap-2 mb-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-700/50 text-center">
                  <div>
                    <span className="block text-[7px] font-black text-slate-400 uppercase tracking-widest">Rate</span>
                    <span className="text-[10px] font-black text-slate-700 dark:text-slate-200">{displayRateSar}</span>
                  </div>
                  <div>
                    <span className="block text-[7px] font-black text-slate-400 uppercase tracking-widest">Rooms/Qty</span>
                    <span className="text-[10px] font-black text-slate-700 dark:text-slate-200">{displayRooms}</span>
                  </div>
                  <div>
                    <span className="block text-[7px] font-black text-slate-400 uppercase tracking-widest">Nights</span>
                    <span className="text-[10px] font-black text-slate-700 dark:text-slate-200">{displayNights}</span>
                  </div>
                  <div>
                    <span className="block text-[7px] font-black text-slate-400 uppercase tracking-widest">ROE</span>
                    <span className="text-[10px] font-black text-slate-700 dark:text-slate-200">{displayRoe}</span>
                  </div>
                </div>
              )}
              
              <div className="flex justify-between items-end">
                <div className="space-y-1">
                  {((entry as any).displayDebit !== undefined ? (entry as any).displayDebit : entry.debit) > 0 && (
                    <div>
                      <span className="text-[8px] font-black text-emerald-500 uppercase tracking-widest block">Debit (+)</span>
                      <span className="text-sm font-orbitron font-black text-emerald-500">{viewCurrency === Currency.PKR ? 'Rs' : 'SAR'} {formatCurrency((entry as any).displayDebit !== undefined ? (entry as any).displayDebit : entry.debit)}</span>
                    </div>
                  )}
                  {((entry as any).displayCredit !== undefined ? (entry as any).displayCredit : entry.credit) > 0 && (
                    <div>
                      <span className="text-[8px] font-black text-rose-500 uppercase tracking-widest block">Credit (-)</span>
                      <span className="text-sm font-orbitron font-black text-rose-500">{viewCurrency === Currency.PKR ? 'Rs' : 'SAR'} {formatCurrency((entry as any).displayCredit !== undefined ? (entry as any).displayCredit : entry.credit)}</span>
                    </div>
                  )}
                </div>
                
                <div className="text-right">
                  <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Running Bal</span>
                  <span className="text-md font-orbitron font-bold text-slate-800 dark:text-white">
                    {viewCurrency === Currency.PKR ? 'Rs' : 'SAR'} {formatCurrency((entry as any).balanceAfter)}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
        {filteredLedgerEntries.length === 0 && (
          <div className="py-20 text-center">
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">
              {ledgerSearchTerm ? `No transactions match "${ledgerSearchTerm}"` : 'No transaction history'}
            </p>
          </div>
        )}
      </div>
    );

    return (
      <div className="space-y-6 max-w-full">
        {!selectedAccount ? (
          <>
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 no-print">
              <div className="relative flex-1 max-w-sm w-full">
                <input 
                  type="text" 
                  placeholder={`Search ${type ? type.toLowerCase() + 's' : 'all accounts'}...`} 
                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-[1.5rem] md:rounded-xl px-4 py-3 md:py-3 pl-10 md:pl-10 outline-none shadow-sm text-sm focus:ring-2 focus:ring-blue-500/20 transition-all" 
                  value={searchTerm} 
                  onChange={(e) => setSearchTerm(e.target.value)} 
                />
                <span className="absolute left-3.5 top-3.5 text-sm opacity-40">🔍</span>
              </div>
              
              <div className="hidden md:flex bg-white dark:bg-slate-900 p-1 rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm no-print">
                <button 
                  onClick={() => setSortOrder('none')}
                  className={`px-4 py-2 rounded-lg text-[9px] font-black uppercase tracking-widest transition-all ${sortOrder === 'none' ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
                >
                  Default
                </button>
                <button 
                  onClick={() => setSortOrder('asc')}
                  className={`px-4 py-2 rounded-lg text-[9px] font-black uppercase tracking-widest transition-all ${sortOrder === 'asc' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400 hover:text-slate-600'}`}
                >
                  Asc ⬆️
                </button>
                <button 
                  onClick={() => setSortOrder('desc')}
                  className={`px-4 py-2 rounded-lg text-[9px] font-black uppercase tracking-widest transition-all ${sortOrder === 'desc' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400 hover:text-slate-600'}`}
                >
                  Desc ⬇️
                </button>
              </div>
              
              <div className="flex gap-3 w-full md:w-auto overflow-x-auto pb-1 md:pb-0 scroll-smooth no-scrollbar">
                <div className="bg-white dark:bg-slate-900 p-2.5 px-5 rounded-[1.5rem] md:rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm flex flex-col items-center justify-center min-w-[90px] md:min-w-[90px]">
                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none">Heads</p>
                    <p className="text-lg font-orbitron font-bold text-blue-600 leading-none mt-1">{listStats.count}</p>
                </div>
                <div className="bg-white dark:bg-slate-900 p-2.5 px-6 rounded-[1.5rem] md:rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm flex flex-col items-center justify-center min-w-[160px] md:min-w-[160px]">
                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none">Exposure (PKR)</p>
                    <p className="text-lg font-orbitron font-bold text-slate-800 dark:text-white leading-none mt-1">
                      {formatCurrency(listStats.totalBalance)}
                      <span className="text-[10px] font-sans ml-1.5 opacity-50 uppercase font-black">{listStats.totalBalance >= 0 ? 'Dr' : 'Cr'}</span>
                    </p>
                </div>
                {selectedAccountIds.length > 0 && (
                  <button 
                    onClick={handleBulkDelete}
                    className="bg-rose-600 hover:bg-rose-700 text-white px-6 py-3 rounded-[1.5rem] md:rounded-xl font-black shadow-lg shadow-rose-500/20 uppercase tracking-widest text-[11px] transition-all active:scale-95 whitespace-nowrap flex items-center"
                  >
                    🗑️ Delete ({selectedAccountIds.length})
                  </button>
                )}
                <button 
                    onClick={() => { 
                      setFormMode('CREATE'); 
                      setFormData({ 
                        name: '', cell: '', location: '', 
                        code: type ? generateNextCode(type) : '', 
                        openingBalance: 0, 
                        balanceType: type === AccountType.CUSTOMER ? 'dr' : 'cr', 
                        currency: Currency.PKR,
                        type: type || AccountType.CASH_BANK
                      });
                      setShowAddModal(true); 
                    }}
                    className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-[1.5rem] md:rounded-xl font-black shadow-lg shadow-blue-500/20 uppercase tracking-widest text-[11px] transition-all active:scale-95 whitespace-nowrap"
                  >
                    + Create Head
                  </button>
              </div>
            </div>

            {renderMobileAccounts()}

            <div className="hidden md:block bg-white dark:bg-slate-900 rounded-2xl overflow-hidden border border-slate-100 dark:border-slate-800 shadow-sm no-print overflow-x-auto">
              <table className="w-full text-left table-auto">
                <thead className="bg-slate-50/50 dark:bg-slate-800/50 text-slate-400 text-[10px] uppercase tracking-[0.2em] font-black border-b border-slate-100 dark:border-slate-800">
                  <tr>
                    <th className="px-5 py-6 w-10">
                      <input 
                        type="checkbox" 
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        checked={filteredAccounts.length > 0 && selectedAccountIds.length === filteredAccounts.length}
                        onChange={() => {
                          if (selectedAccountIds.length === filteredAccounts.length) {
                            setSelectedAccountIds([]);
                          } else {
                            setSelectedAccountIds(filteredAccounts.map(a => a.id));
                          }
                        }}
                        onClick={(e) => e.stopPropagation()}
                      />
                    </th>
                    <th className="px-8 py-6 w-32">G/L Code</th>
                    <th className="px-8 py-6">Account Designation</th>
                    <th className="px-8 py-6">Origin/Location</th>
                    <th className="px-8 py-6 text-right flex items-center justify-end space-x-2">
                      <span>Balance Position (PKR)</span>
                      <span className="text-[8px] opacity-30">
                        {sortOrder === 'asc' ? '⬆️' : sortOrder === 'desc' ? '⬇️' : '↕️'}
                      </span>
                    </th>
                    <th className="px-8 py-6 text-center">Command</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAccounts.map((acc) => (
                    <tr 
                      key={acc.id} 
                      className={`group hover:bg-blue-50/10 dark:hover:bg-blue-900/10 transition-all cursor-pointer ${selectedAccountIds.includes(acc.id) ? 'bg-blue-50/20 dark:bg-blue-900/10 border-l-4 border-blue-500' : ''}`} 
                      onClick={() => setSelectedAccount(acc)}
                    >
                      <td className="px-5 py-7" onClick={(e) => e.stopPropagation()}>
                        <input 
                          type="checkbox" 
                          className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          checked={selectedAccountIds.includes(acc.id)}
                          onChange={() => {
                            setSelectedAccountIds(prev => 
                              prev.includes(acc.id) ? prev.filter(i => i !== acc.id) : [...prev, acc.id]
                            );
                          }}
                        />
                      </td>
                      <td className="px-8 py-7 font-mono text-[13px] font-bold text-blue-600 group-hover:scale-110 origin-left transition-transform">{acc.code || '-'}</td>
                      <td className="px-8 py-7">
                        <p className="font-black text-slate-800 dark:text-white text-base leading-none tracking-tight">{acc.name}</p>
                        {acc.cell && <p className="text-[10px] text-slate-400 font-bold mt-1.5 uppercase tracking-widest">{acc.cell}</p>}
                      </td>
                      <td className="px-8 py-7 text-[12px] text-slate-500 dark:text-slate-400 font-bold uppercase leading-none tracking-wide">{acc.location || '-'}</td>
                      <td className="px-8 py-7 text-right">
                        <p className="font-orbitron font-black text-lg text-slate-900 dark:text-white tracking-tighter">
                          {formatCurrency(acc.balance)}
                          <span className="text-[11px] font-sans ml-2 opacity-40 uppercase font-black">{acc.balance >= 0 ? 'Dr' : 'Cr'}</span>
                        </p>
                      </td>
                      <td className="px-8 py-7">
                        <div className="flex justify-center items-center space-x-2">
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleEditAccount(acc); }}
                            className="p-3 bg-slate-100 dark:bg-slate-800 rounded-xl hover:bg-amber-500 hover:text-white transition-all text-xs"
                            title="Edit Profile"
                          >✏️</button>
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleCloneAccount(acc); }}
                            className="p-3 bg-slate-100 dark:bg-slate-800 rounded-xl hover:bg-indigo-600 hover:text-white transition-all text-xs"
                            title="Clone Profile"
                          >👯</button>
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleDeleteAccount(acc.id); }}
                            className="p-3 bg-slate-100 dark:bg-slate-800 rounded-xl hover:bg-rose-600 hover:text-white transition-all text-xs"
                            title="Delete Profile"
                          >🗑️</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredAccounts.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-8 py-20 text-center text-slate-400 font-bold uppercase tracking-widest text-xs italic">
                        No matching account profiles found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="animate-in fade-in slide-in-from-bottom-1 duration-300">
            {/* TOP BALANCE POSITION BANNER */}
            {(() => {
              const activeFinalBal = ledgerWithRunningBalance.length > 0 
                ? ledgerWithRunningBalance[ledgerWithRunningBalance.length - 1].balanceAfter 
                : (viewCurrency === Currency.SAR ? ((selectedAccount.balance || 0) / currentROE) : (selectedAccount.balance || 0));
              return (
                <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white p-4 md:p-5 rounded-2xl shadow-xl border border-slate-700/60 mb-4 no-print flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                  <div className="flex items-center space-x-4">
                    <div className="w-12 h-12 rounded-2xl bg-blue-500/20 border border-blue-400/30 flex items-center justify-center text-blue-400 text-2xl font-bold flex-shrink-0">
                      ⚖️
                    </div>
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-400">Current Ledger Balance</span>
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-blue-500/20 text-blue-300 border border-blue-500/30">
                          GL Code: {selectedAccount.code || 'N/A'}
                        </span>
                      </div>
                      <div className="flex items-baseline space-x-3 mt-1">
                        <p className="text-2xl md:text-3xl font-orbitron font-black text-emerald-400 tracking-tight">
                          {viewCurrency === Currency.PKR ? 'Rs. ' : 'SAR '}
                          {formatCurrency(activeFinalBal)}
                        </p>
                        <span className={`text-xs font-black uppercase px-2.5 py-1 rounded-lg ${activeFinalBal >= 0 ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'}`}>
                          {activeFinalBal >= 0 ? 'Debit (DR)' : 'Credit (CR)'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between md:justify-end w-full md:w-auto gap-3 md:gap-4 pt-3 md:pt-0 border-t md:border-t-0 border-slate-700/50">
                    <div className="bg-slate-800/80 p-2 md:p-2.5 px-3 md:px-4 rounded-xl border border-slate-700/50 text-center flex-1 md:flex-initial">
                      <p className="text-[8px] font-black uppercase tracking-widest text-slate-400">Total Debit</p>
                      <p className="text-xs md:text-sm font-orbitron font-bold text-emerald-400 mt-0.5">
                        {viewCurrency === Currency.PKR ? 'Rs ' : 'SAR '}{formatCurrency(totalVisibleDebit)}
                      </p>
                    </div>
                    <div className="bg-slate-800/80 p-2 md:p-2.5 px-3 md:px-4 rounded-xl border border-slate-700/50 text-center flex-1 md:flex-initial">
                      <p className="text-[8px] font-black uppercase tracking-widest text-slate-400">Total Credit</p>
                      <p className="text-xs md:text-sm font-orbitron font-bold text-rose-400 mt-0.5">
                        {viewCurrency === Currency.PKR ? 'Rs ' : 'SAR '}{formatCurrency(totalVisibleCredit)}
                      </p>
                    </div>
                    <div className="bg-slate-800/80 p-2 md:p-2.5 px-3 md:px-4 rounded-xl border border-slate-700/50 text-center flex-1 md:flex-initial">
                      <p className="text-[8px] font-black uppercase tracking-widest text-slate-400">Vouchers</p>
                      <p className="text-xs md:text-sm font-orbitron font-bold text-blue-400 mt-0.5">
                        {totalTransactions}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-3 mb-3 no-print bg-white dark:bg-slate-900 p-3 px-5 rounded-2xl border shadow-sm">
              <div className="flex items-center space-x-3">
                <button onClick={() => { setSelectedAccount(null); setLedgerSearchTerm(''); }} className="w-9 h-9 flex items-center justify-center bg-slate-100 dark:bg-slate-800 rounded-xl text-slate-600 dark:text-slate-200 font-black hover:text-blue-600 hover:bg-blue-50 transition-all text-sm" title="Back to Accounts List">←</button>
                <div>
                  <h2 className="text-sm font-black uppercase tracking-tight text-slate-900 dark:text-white leading-none">{selectedAccount.name}</h2>
                  <p className="text-[8px] font-black text-blue-600 uppercase tracking-widest mt-1">GL Code: {selectedAccount.code || 'N/A'}</p>
                </div>
              </div>

              {/* Expanded Wildcard Search in Ledger */}
              <div className="relative flex-1 min-w-[260px] max-w-2xl">
                <input 
                  type="text" 
                  placeholder="🔍 Wildcard Search (Search Voucher #, Pax, Hotel, Narration, Amount, Date)..." 
                  value={ledgerSearchTerm}
                  onChange={(e) => setLedgerSearchTerm(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 pl-10 pr-9 text-xs md:text-sm font-bold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/20 transition-all shadow-inner"
                />
                <span className="absolute left-3.5 top-3 text-sm opacity-60">🔍</span>
                {ledgerSearchTerm && (
                  <button 
                    onClick={() => setLedgerSearchTerm('')}
                    className="absolute right-3 top-2.5 w-5 h-5 flex items-center justify-center rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-rose-500 hover:text-white transition-colors text-xs font-black"
                    title="Clear search"
                  >
                    ✕
                  </button>
                )}
              </div>

              <div className="flex items-center space-x-2 overflow-x-auto pb-1 lg:pb-0">
                <div className="flex items-center space-x-2 bg-slate-100 dark:bg-slate-800 p-1.5 rounded-xl border dark:border-slate-700 shadow-inner flex-shrink-0">
                  <div className="flex flex-col px-1">
                    <span className="text-[7px] font-black text-slate-400 uppercase tracking-widest">From Date</span>
                    <DateInput 
                      className="bg-transparent border-none text-[10px] font-bold outline-none text-slate-700 dark:text-slate-200 p-0 h-5 w-24"
                      value={fromDate}
                      onChange={val => setFromDate(val)}
                    />
                  </div>
                  <div className="w-px h-8 bg-slate-200 dark:bg-slate-700 mx-1"></div>
                  <div className="flex flex-col px-1">
                    <span className="text-[7px] font-black text-slate-400 uppercase tracking-widest">To Date</span>
                    <DateInput 
                      className="bg-transparent border-none text-[10px] font-bold outline-none text-slate-700 dark:text-slate-200 p-0 h-5 w-24"
                      value={toDate}
                      onChange={val => setToDate(val)}
                    />
                  </div>
                  {(fromDate || toDate) && (
                    <button 
                      onClick={() => { setFromDate(''); setToDate(''); }}
                      className="ml-1 p-1.5 text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/20 rounded-lg transition-all"
                      title="Clear Filters"
                    >
                      <span className="text-xs">✕</span>
                    </button>
                  )}
                </div>

                <div className="flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg shadow-inner flex-shrink-0">
                  <button onClick={() => setViewCurrency(Currency.PKR)} className={`px-2 py-1 rounded-md text-[7px] font-black uppercase transition-all ${viewCurrency === Currency.PKR ? 'bg-white dark:bg-slate-700 text-blue-600 shadow-sm' : 'text-slate-500'}`}>PKR</button>
                  <button onClick={() => setViewCurrency(Currency.SAR)} className={`px-2 py-1 rounded-md text-[7px] font-black uppercase transition-all ${viewCurrency === Currency.SAR ? 'bg-white dark:bg-slate-700 text-blue-600 shadow-sm' : 'text-slate-500'}`}>SAR</button>
                </div>
                <label className="flex items-center space-x-1.5 bg-slate-50 dark:bg-slate-800/60 p-1.5 px-2.5 rounded-lg border border-slate-100 dark:border-slate-800 text-[8px] font-black uppercase text-slate-600 dark:text-slate-300 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-all select-none no-print flex-shrink-0">
                  <input 
                    type="checkbox" 
                    checked={sendPaymentReminder}
                    onChange={(e) => setSendPaymentReminder(e.target.checked)}
                    className="w-3 h-3 rounded border-slate-300 text-blue-600 focus:ring-blue-500 shadow-sm cursor-pointer"
                  />
                  <span>Payment Request Msg</span>
                </label>
                <button 
                  onClick={handleDownloadPDF} 
                  disabled={isExporting}
                  className="px-3.5 py-1.5 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-lg text-[8px] font-black uppercase shadow-sm transition-all active:scale-95 disabled:opacity-50 flex items-center gap-1.5 flex-shrink-0"
                  title="Export 100% Text Searchable PDF (Ctrl+F supported)"
                >
                  <span>{isExporting ? '⏳' : '📥'}</span>
                  <span>{isExporting ? 'Generating...' : 'Searchable PDF (Ctrl+F)'}</span>
                </button>
                <button 
                  onClick={handlePrintVectorPDF} 
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[8px] font-black uppercase shadow-sm transition-all active:scale-95 flex items-center gap-1.5 flex-shrink-0"
                  title="Print or Save as Vector PDF (exact page preview)"
                >
                  <span>🖨️</span>
                  <span>Print / Save PDF</span>
                </button>
                <button 
                  onClick={handleWhatsAppShare} 
                  disabled={isSharing}
                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[8px] font-black uppercase shadow-sm transition-all active:scale-95 disabled:opacity-50 flex items-center gap-1.5 flex-shrink-0"
                  title="Share Searchable Vector PDF via WhatsApp"
                >
                  <span>{isSharing ? '⏳' : '💬'}</span>
                  <span>{isSharing ? 'Sharing...' : 'Share WhatsApp'}</span>
                </button>
              </div>
            </div>

            {renderMobileLedger()}

            <div className="hidden md:flex justify-center items-start py-6 print:py-0 print:min-h-0 print:bg-white print:block print:overflow-visible bg-slate-100/30 dark:bg-slate-950/20 rounded-xl overflow-x-auto min-h-screen">
              <div 
                ref={pdfRef} 
                className="bg-white text-[#0f172a] font-inter w-[297mm] min-w-[297mm] print:min-w-0 mx-auto p-[5mm] print:p-0 print:w-full box-border overflow-visible flex flex-col items-center"
                style={{ minHeight: 'auto', position: 'relative', margin: '0 auto' }}
              >
                <div className="w-full mb-4 print:mb-1 flex flex-col items-center text-center">
                  <h1 className="text-[32px] font-black tracking-tighter uppercase leading-none text-[#0f172a] mb-1">
                    {config.companyName}
                  </h1>
                  <div className="flex items-center justify-center text-[8px] font-bold text-slate-400 tracking-[0.2em] uppercase w-full">
                    <span>CONTACT: {config.companyCell}</span>
                    <span className="mx-6 opacity-30">|</span>
                    <span>EMAIL: {config.companyEmail}</span>
                  </div>
                </div>

                <div className="w-full mb-4 print:mb-2 print:pt-1.5 border-t border-slate-100 pt-4 flex flex-col items-center text-center">
                  <h2 className="text-[18px] font-black uppercase text-[#0f172a] tracking-tight mb-0.5">
                    {type ? (type === AccountType.VENDOR ? 'VENDOR' : 'CUSTOMER') : 'GENERAL'} LEDGER STATEMENT
                  </h2>
                  <p className="text-[12px] font-black text-slate-700 tracking-tight leading-none uppercase">
                    ACCOUNT: {selectedAccount.name} ({selectedAccount.code || 'N/A'})
                  </p>
                  <p className="text-[7px] text-slate-300 font-bold uppercase tracking-[0.2em] mt-1">
                    PERIOD: {fromDate ? formatDate(fromDate) : 'START'} TO {toDate ? formatDate(toDate) : 'END'}
                    <span className="mx-4">|</span>
                    PRINT DATE: {formatDate(new Date())} {new Date().toLocaleTimeString()}
                  </p>
                </div>

                <div className="w-full mb-6">
                  <table className="w-full text-left border-collapse table-auto mx-auto" style={{ pageBreakInside: 'auto' }}>
                      <thead className="bg-[#0f172a] text-white text-[10px] uppercase font-black tracking-wider" style={{ display: 'table-header-group' }}>
                        <tr>
                          <th className="px-1 py-3 text-center w-[40px]">S.No</th>
                          <th className="px-1 py-3 text-center w-[80px]">DATE</th>
                          <th className="px-1 py-3 text-center w-[80px]" style={{ whiteSpace: 'normal', wordBreak: 'break-word' }}>REF #</th>
                          <th className="px-1 py-3 text-center w-[40px]">TYPE</th>
                          <th className="px-2 py-3 min-w-[300px]">TRANSACTION NARRATION</th>
                          <th className="px-1 py-3 text-center w-[80px]">RATE(SAR)</th>
                          <th className="px-1 py-3 text-center w-[60px]">ROOMS</th>
                          <th className="px-1 py-3 text-center w-[60px]">NIGHTS</th>
                          <th className="px-1 py-3 text-center w-[60px]">ROE</th>
                          <th className="px-1 py-3 text-right w-[100px]">{viewCurrency === Currency.SAR ? 'DEBIT (SAR)' : 'DEBIT'}</th>
                          <th className="px-1 py-3 text-right w-[100px]">{viewCurrency === Currency.SAR ? 'CREDIT (SAR)' : 'CREDIT'}</th>
                          <th className="px-2 py-3 text-right w-[120px]">{viewCurrency === Currency.SAR ? 'ACCUMULATED (SAR)' : 'ACCUMULATED BALANCE'}</th>
                        </tr>
                      </thead>
                      <tbody className="text-[11px] font-medium text-slate-600">
                        {filteredLedgerEntries.map((entry, i) => {
                          const voucher = vouchers.find(v => v.id === entry.voucherId);
                          const displayVNum = voucher?.voucherNum || entry.voucherNum || '-';
                          const displayDescription = getNarrativeForLedger(entry, voucher);
                          const {
                            displayType,
                            displayRateSar,
                            displayRooms,
                            displayNights,
                            displayRoe,
                          } = getEntryLedgerMetrics(entry, voucher);

                          const isVisa = voucher?.type === VoucherType.VISA || displayType === 'VV' || entry.voucherNum?.startsWith('VV');
                          const highlightClass = (isVisa && entry.voucherNum) 
                            ? visaColorsMap[entry.voucherNum] || '' 
                            : '';
                          const bgClass = highlightClass 
                            ? highlightClass.split(' ').filter(c => c.startsWith('bg-') || c.includes('dark:bg-') || c.startsWith('border-l-')).join(' ') 
                            : '';

                          const isCancelled = (entry as any).isCancelled;
                          const isCompleted = isBookingCompleted(entry, voucher);
                          const textCol = (base: string) => isCancelled ? 'text-red-500/80 line-through decoration-red-500' : base;

                          return (
                            <tr 
                              key={i} 
                              className={`border-b border-slate-50 transition-colors ${
                                isCancelled
                                  ? 'bg-rose-50/25 dark:bg-rose-950/10'
                                  : (entry as any).isOpening 
                                    ? 'bg-slate-50/50' 
                                    : bgClass 
                                      ? bgClass 
                                      : isCompleted
                                        ? 'bg-emerald-50/20 dark:bg-emerald-950/10'
                                        : ''
                              }`} 
                              style={{ pageBreakInside: 'avoid', pageBreakAfter: 'auto' }}
                            >
                              <td className={`px-1 py-2 text-center font-bold ${textCol('text-slate-400')}`}>
                                {i + 1}
                              </td>
                              <td className={`px-1 py-2 text-center font-bold ${textCol('text-slate-400')}`}>
                                {(entry as any).isOpening ? '-' : (entry.date === '-' ? '-' : formatDate(entry.date))}
                              </td>
                              <td className="px-1 py-2 text-center" style={{ whiteSpace: 'normal', wordBreak: 'break-word' }}>
                                {voucher ? (
                                  <button 
                                    onClick={(e) => {
                                      e.preventDefault();
                                      onEditVoucher?.(voucher);
                                    }}
                                    className={`font-black hover:underline cursor-pointer text-center uppercase ${textCol('text-blue-600 hover:text-blue-800')}`}
                                    style={{ 
                                      background: 'none', 
                                      border: 'none', 
                                      padding: 0, 
                                      whiteSpace: 'normal', 
                                      fontSize: 'inherit',
                                      wordBreak: 'break-word',
                                      overflowWrap: 'break-word',
                                      maxWidth: '100%'
                                    }}
                                  >
                                    {displayVNum}
                                  </button>
                                ) : (
                                  <span className={`font-bold uppercase ${textCol('text-slate-400')}`}>{displayVNum}</span>
                                )}
                              </td>
                              <td className={`px-1 py-2 text-center uppercase font-bold text-[9px] ${textCol('text-slate-400')}`}>
                                {displayType}
                              </td>
                              <td className={`px-3 py-3 uppercase leading-normal font-bold text-[10px] ${textCol('text-slate-800')}`} style={{ whiteSpace: 'normal', wordBreak: 'break-word', overflowWrap: 'break-word' }}>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span>{displayDescription}</span>
                                  {isCompleted && !isCancelled && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700/60 shadow-xs print:border-emerald-500 print:text-emerald-800 shrink-0">
                                      ✓ COMPLETED
                                    </span>
                                  )}
                                </div>
                              </td>
                               <td className={`px-1 py-2 text-center font-bold ${textCol('text-slate-600')}`}>
                                 {displayRateSar}
                               </td>
                               <td className={`px-1 py-2 text-center font-bold ${textCol('text-slate-600')}`}>
                                 {displayRooms}
                               </td>
                               <td className={`px-1 py-2 text-center font-bold ${textCol('text-slate-600')}`}>
                                 {displayNights}
                               </td>
                               <td className={`px-1 py-2 text-center font-bold ${textCol('text-slate-600')}`}>
                                 {displayRoe}
                               </td>
                               <td className={`px-1 py-2 text-right font-black ${textCol('text-slate-900')}`}>
                                 {((entry as any).displayDebit !== undefined ? (entry as any).displayDebit : entry.debit) > 0 
                                   ? ((entry as any).displayDebit !== undefined ? (entry as any).displayDebit : entry.debit).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) 
                                   : '0'}
                               </td>
                               <td className={`px-1 py-2 text-right font-black ${textCol('text-slate-900')}`}>
                                 {((entry as any).displayCredit !== undefined ? (entry as any).displayCredit : entry.credit) > 0 
                                   ? ((entry as any).displayCredit !== undefined ? (entry as any).displayCredit : entry.credit).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) 
                                   : '0'}
                               </td>
                               <td className={`px-2 py-2 text-right font-black ${textCol('text-slate-900')}`}>
                                 {formatCurrency((entry as any).balanceAfter)}
                                 <span className="ml-0.5 text-[8px] opacity-40 uppercase">{(entry as any).balanceAfter >= 0 ? 'DR' : 'CR'}</span>
                               </td>
                             </tr>
                           );
                        })}
                        {filteredLedgerEntries.length === 0 && (
                          <tr>
                            <td colSpan={12} className="px-4 py-12 text-center text-slate-400 font-bold uppercase tracking-widest text-xs italic">
                              {ledgerSearchTerm ? `No transactions match "${ledgerSearchTerm}"` : 'No transactions recorded for this account.'}
                            </td>
                          </tr>
                        )}
                      </tbody>
                      <tfoot className="text-[#0f172a] font-black text-[11px] uppercase" style={{ display: 'table-header-group' }}>
                        <tr>
                          <td colSpan={8} className="px-4 py-4 text-right font-black tracking-tight border-t-2 border-slate-900">TOTAL FOR PERIOD:</td>
                          <td className="px-1 py-4 text-right text-emerald-700 bg-slate-50/50 border-t-2 border-slate-900">
                            {totalVisibleDebit.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="px-1 py-4 text-right text-rose-700 bg-slate-50/50 border-t-2 border-slate-900">
                            {totalVisibleCredit.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="px-2 py-4 text-right bg-slate-50 border-t-2 border-slate-900">
                            {formatCurrency(ledgerWithRunningBalance.length > 0 ? ledgerWithRunningBalance[ledgerWithRunningBalance.length - 1].balanceAfter : (viewCurrency === Currency.SAR ? ((selectedAccount.balance || 0) / currentROE) : (selectedAccount.balance || 0)))}
                            <span className="ml-1 text-[8px] opacity-50">
                              {(ledgerWithRunningBalance.length > 0 ? ledgerWithRunningBalance[ledgerWithRunningBalance.length - 1].balanceAfter : selectedAccount.balance) >= 0 ? 'DR' : 'CR'}
                            </span>
                          </td>
                        </tr>
                      </tfoot>
                  </table>
                </div>

                <div 
                  className="w-full bg-[#fcfdff] p-8 rounded-[2rem] border border-slate-100 flex flex-col items-center mt-4 mx-auto" 
                  style={{ pageBreakInside: 'avoid', breakInside: 'avoid' }}
                >
                  <h3 className="text-[10px] font-black text-[#0f172a] uppercase tracking-[0.3em] mb-8 text-center">FINANCIAL POSITION SUMMARY</h3>
                  
                  <div className="grid grid-cols-3 gap-8 w-full mb-8">
                      <div className="flex flex-col items-center">
                          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mb-1 text-center">ACCOUNT TRANSACTIONS</p>
                          <p className="text-xl font-black text-[#0f172a]">{totalTransactions}</p>
                      </div>
                      <div className="flex flex-col items-center">
                          <p className="text-[10px] text-rose-500 font-bold uppercase tracking-widest mb-1 text-center">TOTAL CREDITS</p>
                          <p className="text-xl font-black text-rose-600">
                            {viewCurrency === Currency.PKR ? 'Rs. ' : 'SAR '} 
                            {formatCurrency(totalVisibleCredit)}
                          </p>
                      </div>
                      <div className="flex flex-col items-center">
                          <p className="text-[10px] text-emerald-500 font-bold uppercase tracking-widest mb-1 text-center">TOTAL DEBITS</p>
                          <p className="text-xl font-black text-emerald-600">
                            {viewCurrency === Currency.PKR ? 'Rs. ' : 'SAR '} 
                            {formatCurrency(totalVisibleDebit)}
                          </p>
                      </div>
                  </div>

                  <div className="flex flex-col items-center w-full text-center">
                      <p className="text-slate-400 text-[11px] uppercase tracking-[0.2em] font-bold mb-3">NET ACCOUNT BALANCE POSITION</p>
                      <div className="flex items-baseline justify-center space-x-3">
                        <p className="text-4xl font-black text-[#0f172a] leading-none tracking-tighter uppercase">
                          {viewCurrency === Currency.PKR ? 'Rs. ' : 'SAR '}
                          {formatCurrency(ledgerWithRunningBalance.length > 0 ? ledgerWithRunningBalance[ledgerWithRunningBalance.length - 1].balanceAfter : (viewCurrency === Currency.SAR ? ((selectedAccount.balance || 0) / currentROE) : (selectedAccount.balance || 0)))}
                        </p>
                        <span className="font-black uppercase text-lg text-slate-300 leading-none">
                          {(ledgerWithRunningBalance.length > 0 ? ledgerWithRunningBalance[ledgerWithRunningBalance.length - 1].balanceAfter : selectedAccount.balance) >= 0 ? 'DR' : 'CR'}
                        </span>
                      </div>
                  </div>
                </div>
              </div>
            </div>

            {/* BOTTOM CONTROL BAR WITH BACK BUTTON & JUMP BUTTONS */}
            <div className="mt-6 p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row justify-between items-center gap-4 no-print">
              <button 
                onClick={() => { setSelectedAccount(null); setLedgerSearchTerm(''); }}
                className="w-full sm:w-auto px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-black uppercase text-xs tracking-widest shadow-lg shadow-blue-500/20 transition-all active:scale-95 flex items-center justify-center gap-2"
              >
                ← Back to Accounts List
              </button>

              <div className="flex items-center space-x-2 w-full sm:w-auto justify-center">
                <button 
                  onClick={scrollToTop} 
                  className="flex-1 sm:flex-none px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-blue-600 hover:text-white text-slate-700 dark:text-slate-200 rounded-xl font-black text-xs uppercase tracking-wider transition-all shadow-sm flex items-center justify-center gap-1"
                >
                  ⏫ Scroll to Top
                </button>
                <button 
                  onClick={scrollToMiddle} 
                  className="flex-1 sm:flex-none px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-blue-600 hover:text-white text-slate-700 dark:text-slate-200 rounded-xl font-black text-xs uppercase tracking-wider transition-all shadow-sm flex items-center justify-center gap-1"
                >
                  ↕️ Middle
                </button>
                <button 
                  onClick={scrollToBottom} 
                  className="flex-1 sm:flex-none px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-blue-600 hover:text-white text-slate-700 dark:text-slate-200 rounded-xl font-black text-xs uppercase tracking-wider transition-all shadow-sm flex items-center justify-center gap-1"
                >
                  ⏬ Bottom
                </button>
              </div>
            </div>

            {/* FLOATING OVERLAY QUICK ACTION TOOLBAR */}
            <div className="fixed bottom-6 right-6 z-[99] bg-slate-900/95 text-white backdrop-blur-xl p-2 px-3 rounded-2xl shadow-2xl border border-slate-700/80 flex items-center space-x-2.5 no-print animate-in slide-in-from-bottom-5 duration-300">
              <button 
                onClick={() => { setSelectedAccount(null); setLedgerSearchTerm(''); }} 
                className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-blue-500/30 active:scale-95 transition-all"
                title="Back to Accounts List"
              >
                <span>←</span>
                <span>Back to Accounts List</span>
              </button>
              <div className="w-px h-6 bg-slate-700/80"></div>
              <div className="flex items-center space-x-1">
                <button 
                  onClick={scrollToTop} 
                  className="px-2.5 py-1.5 hover:bg-slate-800 text-slate-200 hover:text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all active:scale-95 flex items-center gap-1" 
                  title="Scroll to Top of Page"
                >
                  <span>⏫</span>
                  <span className="hidden sm:inline">Top</span>
                </button>
                <button 
                  onClick={scrollToMiddle} 
                  className="px-2.5 py-1.5 hover:bg-slate-800 text-slate-200 hover:text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all active:scale-95 flex items-center gap-1" 
                  title="Scroll to Middle of Page"
                >
                  <span>↕️</span>
                  <span className="hidden sm:inline">Mid</span>
                </button>
                <button 
                  onClick={scrollToBottom} 
                  className="px-2.5 py-1.5 hover:bg-slate-800 text-slate-200 hover:text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all active:scale-95 flex items-center gap-1" 
                  title="Scroll to Bottom of Page"
                >
                  <span>⏬</span>
                  <span className="hidden sm:inline">Bot</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {showAddModal && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4 no-print">
            <div className="bg-white dark:bg-slate-900 w-full max-w-md rounded-2xl shadow-2xl p-6 border border-white/10 animate-in zoom-in-95 duration-200">
              <h3 className="text-sm font-black font-orbitron text-blue-600 uppercase tracking-tighter mb-4">
                {formMode === 'EDIT' ? 'Update' : 'Register'} Account Head
              </h3>
              <form onSubmit={handleFormSubmit} className="space-y-4">
                {!type && formMode === 'CREATE' && (
                  <div>
                    <label className="text-[7px] font-bold text-slate-400 uppercase tracking-widest block mb-1 px-1">Account Type</label>
                    <select 
                      className="w-full bg-slate-50 dark:bg-slate-800 rounded-lg p-2 font-bold outline-none text-[10px]"
                      value={formData.type}
                      onChange={e => setFormData({...formData, type: e.target.value as AccountType})}
                    >
                      {Object.values(AccountType).map(t => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}
                    </select>
                  </div>
                )}
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-1">
                    <label className="text-[7px] font-bold text-slate-400 uppercase tracking-widest block mb-1 px-1">Code</label>
                    <input className="w-full bg-slate-50 dark:bg-slate-800 rounded-lg p-2 font-mono font-bold text-blue-600 outline-none text-[10px]" placeholder="1101" value={formData.code} onChange={e => setFormData({...formData, code: e.target.value})} />
                  </div>
                  <div className="col-span-2">
                    <label className="text-[7px] font-bold text-slate-400 uppercase tracking-widest block mb-1 px-1">Title</label>
                    <input required className="w-full bg-slate-50 dark:bg-slate-800 rounded-lg p-2 font-bold outline-none text-[10px]" placeholder="Account Name" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[7px] font-bold text-slate-400 uppercase tracking-widest block mb-1 px-1">Contact No</label>
                    <input className="w-full bg-slate-50 dark:bg-slate-800 rounded-lg p-2 text-[10px] font-bold outline-none" placeholder="CELL #" value={formData.cell} onChange={e => setFormData({...formData, cell: e.target.value})} />
                  </div>
                  <div>
                    <label className="text-[7px] font-bold text-slate-400 uppercase tracking-widest block mb-1 px-1">Location</label>
                    <input className="w-full bg-slate-50 dark:bg-slate-800 rounded-lg p-2 text-[10px] font-bold outline-none uppercase" placeholder="CITY" value={formData.location} onChange={e => setFormData({...formData, location: e.target.value})} />
                  </div>
                </div>

                {(type === AccountType.CUSTOMER || type === AccountType.VENDOR || formData.type === AccountType.CUSTOMER || formData.type === AccountType.VENDOR) && (
                  <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl space-y-3 border border-slate-100 dark:border-slate-800">
                    <label className="text-[8px] font-black text-amber-600 uppercase tracking-widest block px-1">Branding for Vouchers</label>
                    
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[7px] font-bold text-slate-400 uppercase tracking-widest block mb-1 px-1">Co. Name (on PDF)</label>
                        <input className="w-full bg-white dark:bg-slate-800 rounded-lg p-2 text-[10px] font-bold outline-none uppercase" placeholder="ABC TRAVELS" value={formData.companyName} onChange={e => setFormData({...formData, companyName: e.target.value})} />
                      </div>
                      <div>
                        <label className="text-[7px] font-bold text-slate-400 uppercase tracking-widest block mb-1 px-1">Co. Contact (on PDF)</label>
                        <input className="w-full bg-white dark:bg-slate-800 rounded-lg p-2 text-[10px] font-bold outline-none" placeholder="0300-1234567" value={formData.contactNumber} onChange={e => setFormData({...formData, contactNumber: e.target.value})} />
                      </div>
                    </div>

                    <div>
                      <label className="text-[7px] font-bold text-slate-400 uppercase tracking-widest block mb-1 px-1">Custom Logo (Base64/URL)</label>
                      <div className="flex items-center space-x-3">
                        <input 
                          className="flex-1 bg-white dark:bg-slate-800 rounded-lg p-2 text-[10px] font-bold outline-none" 
                          placeholder="Logo URL or paste base64" 
                          value={formData.logoUrl} 
                          onChange={e => setFormData({...formData, logoUrl: e.target.value})} 
                        />
                        <div className="relative group">
                          <input 
                            type="file" 
                            accept="image/*" 
                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" 
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                const reader = new FileReader();
                                reader.onloadend = () => setFormData({...formData, logoUrl: reader.result as string});
                                reader.readAsDataURL(file);
                              }
                            }} 
                          />
                          <button type="button" className="p-2 bg-amber-100 dark:bg-amber-900/30 text-amber-600 rounded-lg text-xs">📁</button>
                        </div>
                      </div>
                      {formData.logoUrl && (
                        <div className="mt-2 flex justify-center p-2 bg-white dark:bg-slate-900 rounded-lg border border-slate-100 dark:border-slate-800">
                          <img src={formData.logoUrl} alt="logo preview" className="max-h-12 object-contain" />
                          <button 
                            type="button" 
                            onClick={() => setFormData({...formData, logoUrl: ''})}
                            className="ml-2 text-rose-500 text-xs hover:scale-110 transition-transform"
                          >✕</button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="bg-blue-50/50 dark:bg-blue-900/10 p-3 rounded-xl space-y-2">
                  <label className="text-[8px] font-black text-blue-600 uppercase tracking-widest block px-1">Opening Balance (PKR)</label>
                  <div className="flex items-center space-x-2">
                    <input type="number" step="0.01" className="flex-1 bg-white dark:bg-slate-800 rounded-lg p-2 font-bold text-xs outline-none" value={formData.openingBalance} onChange={e => setFormData({...formData, openingBalance: Number(e.target.value)})} />
                    <div className="flex bg-slate-200 dark:bg-slate-700 p-1 rounded-lg">
                      <button type="button" onClick={() => setFormData({...formData, balanceType: 'dr'})} className={`px-2 py-1 rounded-md text-[8px] font-black uppercase transition-all ${formData.balanceType === 'dr' ? 'bg-white dark:bg-slate-600 text-blue-600 shadow-sm' : 'text-slate-500'}`}>DR</button>
                      <button type="button" onClick={() => setFormData({...formData, balanceType: 'cr'})} className={`px-2 py-1 rounded-md text-[8px] font-black uppercase transition-all ${formData.balanceType === 'cr' ? 'bg-white dark:bg-slate-600 text-rose-500 shadow-sm' : 'text-slate-500'}`}>CR</button>
                    </div>
                  </div>
                </div>
                
                <div className="flex space-x-3 pt-4">
                  <button type="button" onClick={() => setShowAddModal(false)} className="flex-1 py-2 bg-slate-100 dark:bg-slate-800 rounded-lg font-bold uppercase text-[8px] tracking-widest">Discard</button>
                  <button type="submit" disabled={isSubmitting} className="flex-[2] py-2 bg-blue-600 text-white rounded-lg font-bold uppercase text-[8px] tracking-[0.2em] shadow-lg shadow-blue-500/20 active:scale-95 transition-all">
                    {formMode === 'EDIT' ? 'Update Head' : 'Register Head'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  };

  export default Ledger;