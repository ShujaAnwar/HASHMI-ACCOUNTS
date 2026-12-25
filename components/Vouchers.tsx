
import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { VoucherType, Currency, AccountType, Voucher, VoucherStatus, Account, AppConfig } from '../types';
import { formatDate, resolveNights } from '../utils/format';
import { generateA4PdfFromElement, downloadPdfBlob, printA4ElementFitToPage } from '../utils/voucherPdf';

const formatDateLong = (dateStr: string): string => {
  if (!dateStr || dateStr === '-') return '-';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const day = d.getDate();
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const month = months[d.getMonth()];
  const year = d.getFullYear();
  return `${day} ${month} ${year}`;
};

const formatMeals = (meals: any): string => {
  if (!meals) return 'ROOM ONLY';
  if (Array.isArray(meals)) return meals.length > 0 ? meals.join(', ') : 'ROOM ONLY';
  return String(meals).toUpperCase();
};
import { getAccounts, getVouchers, getConfig } from '../services/db';
import { AccountingService } from '../services/AccountingService';
import PaymentVoucherForm from './PaymentVoucherForm';
import ReceiptVoucherForm from './ReceiptVoucherForm';
import TransportVoucherForm from './TransportVoucherForm';
import VisaVoucherForm from './VisaVoucherForm';
// Removed duplicate import of HotelVoucherForm
import HotelVoucherForm from './HotelVoucherForm';
import TicketVoucherForm from './TicketVoucherForm';
import AllInOneVoucherForm from './AllInOneVoucherForm';
import { PackageVoucherForm } from './PackageVoucherForm';
import { VoucherConfirmationModal } from './VoucherConfirmationModal';
import DigitalVoucherVerification from './DigitalVoucherVerification';
import VoucherQRCode from './VoucherQRCode';
import DetailedVoucherModule from './DetailedVoucherModule';

const amountToWords = (num: number): string => {
  const a = ['', 'One ', 'Two ', 'Three ', 'Four ', 'Five ', 'Six ', 'Seven ', 'Eight ', 'Nine ', 'Ten ', 'Eleven ', 'Twelve ', 'Thirteen ', 'Fourteen ', 'Fifteen ', 'Sixteen ', 'Seventeen ', 'Eighteen ', 'Nineteen '];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const numStr = Math.floor(num).toString();
  if (numStr.length > 9) return 'Amount too large';
  let n = ('000000000' + numStr).substr(-9).match(/^(\d{2})(\d{2})(\d{2})(\d{1})(\d{2})$/);
  if (!n) return '';
  let str = '';
  str += (Number(n[1]) != 0) ? (a[Number(n[1])] || b[n[1][0]] + ' ' + a[n[1][1]]) + 'Crore ' : '';
  str += (Number(n[2]) != 0) ? (a[Number(n[2])] || b[n[2][0]] + ' ' + a[n[2][1]]) + 'Lakh ' : '';
  str += (Number(n[3]) != 0) ? (a[Number(n[3])] || b[n[3][0]] + ' ' + a[n[3][1]]) + 'Thousand ' : '';
  str += (Number(n[4]) != 0) ? (a[Number(n[4])] || b[n[4][0]] + ' ' + a[n[4][1]]) + 'Hundred ' : '';
  str += (Number(n[5]) != 0) ? ((str != '') ? 'and ' : '') + (a[Number(n[5])] || b[n[5][0]] + ' ' + a[n[5][1]]) + ' ' : '';
  return str.trim() + ' PKR Only';
};

interface VouchersProps {
  config: AppConfig;
  refreshKey?: number;
  externalIntent?: { type: 'EDIT' | 'VIEW', voucher: Voucher } | null;
  clearIntent?: () => void;
}

const Vouchers: React.FC<VouchersProps> = ({ config, refreshKey: globalRefreshKey, externalIntent, clearIntent }) => {
  const [voucherSectionMode, setVoucherSectionMode] = useState<'EXISTING' | 'DETAILED'>('EXISTING');
  const [activeType, setActiveType] = useState<VoucherType>(VoucherType.HOTEL);
  const [showForm, setShowForm] = useState(false);
  const [formMode, setFormMode] = useState<'CREATE' | 'EDIT' | 'CLONE'>('CREATE');
  const [viewingVoucher, setViewingVoucher] = useState<Voucher | null>(null);
  const [inspectorView, setInspectorView] = useState<'OFFICIAL' | 'PKR' | 'SAR' | 'SERVICE'>('OFFICIAL');
  const [showBookingAmounts, setShowBookingAmounts] = useState<boolean>(false);
  const [voucherToEdit, setVoucherToEdit] = useState<Voucher | null>(null);
  const [pendingVoucherToConfirm, setPendingVoucherToConfirm] = useState<Partial<Voucher> | null>(null);
  const [localRefreshKey, setLocalRefreshKey] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [inspectingPublicVoucher, setInspectingPublicVoucher] = useState<Voucher | null>(null);
  
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [allVouchers, setAllVouchers] = useState<Voucher[]>([]);
  const [selectedVoucherIds, setSelectedVoucherIds] = useState<string[]>([]);
  const [searchTerm, setSearchTerm] = useState('');

  const voucherRef = useRef<HTMLDivElement>(null);
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const [previewScale, setPreviewScale] = useState(1);
  const [previewContentHeight, setPreviewContentHeight] = useState<number | null>(null);
  
  const qrCodeSize = config?.voucherQRCodeSize || 72;
  const headerQrSize = Math.min(Math.max(qrCodeSize, 62), 76);
  const showVoucherQR = config?.showVoucherQRCode !== false;

  useEffect(() => {
    if (!viewingVoucher) {
      setPreviewScale(1);
      setPreviewContentHeight(null);
      return;
    }

    const updatePreviewMetrics = () => {
      const hostWidth = previewContainerRef.current?.clientWidth || window.innerWidth - 24;
      const targetA4WidthPx = 794;
      const nextScale = hostWidth > 0 && hostWidth < targetA4WidthPx ? hostWidth / targetA4WidthPx : 1;
      setPreviewScale(nextScale);
      if (voucherRef.current) {
        setPreviewContentHeight(voucherRef.current.scrollHeight || 1115);
      }
    };

    const raf = requestAnimationFrame(updatePreviewMetrics);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && previewContainerRef.current) {
      observer = new ResizeObserver(updatePreviewMetrics);
      observer.observe(previewContainerRef.current);
      if (voucherRef.current) observer.observe(voucherRef.current);
    }
    window.addEventListener('resize', updatePreviewMetrics);

    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
      window.removeEventListener('resize', updatePreviewMetrics);
    };
  }, [viewingVoucher, inspectorView, showBookingAmounts]);
  
  const toggleSelection = (id: string) => {
    setSelectedVoucherIds(prev => 
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const handleBulkDelete = async () => {
    if (selectedVoucherIds.length === 0) return;
    if (window.confirm(`Delete ${selectedVoucherIds.length} vouchers?`)) {
      setIsSaving(true);
      try {
        await AccountingService.deleteVouchers(selectedVoucherIds);
        setSelectedVoucherIds([]);
        setLocalRefreshKey(prev => prev + 1);
      } catch (err) {
        console.error("Bulk Delete Error:", err);
        alert("Failed to delete some vouchers.");
      } finally {
        setIsSaving(false);
      }
    }
  };

  const fetchVoucherData = useCallback(async () => {
    const [accs, vchs] = await Promise.all([
      getAccounts(true),
      getVouchers(true)
    ]);
    setAccounts(accs);
    setAllVouchers(vchs);
  }, []);

  useEffect(() => {
    fetchVoucherData();
  }, [globalRefreshKey, localRefreshKey, showForm, fetchVoucherData]);

  useEffect(() => {
    if (externalIntent) {
      setVoucherSectionMode('EXISTING');
      if (externalIntent.type === 'EDIT') handleEdit(externalIntent.voucher);
      else if (externalIntent.type === 'VIEW') {
        setActiveType(externalIntent.voucher.type);
        setViewingVoucher(externalIntent.voucher);
        setInspectorView('SERVICE'); 
      }
      if (clearIntent) clearIntent();
    }
  }, [externalIntent]);

  const handleEdit = (v: Voucher) => { 
    setActiveType(v.type); 
    setFormMode('EDIT'); 
    setVoucherToEdit(v); 
    setShowForm(true); 
  };

  const handleClone = (v: Voucher) => { 
    setActiveType(v.type); 
    setFormMode('CLONE'); 
    setVoucherToEdit(v); 
    setShowForm(true); 
  };
  
  const handleDelete = async (id: string) => { 
    if (window.confirm('Delete voucher?')) { 
      await AccountingService.deleteVoucher(id); 
      setLocalRefreshKey(prev => prev + 1); 
      setViewingVoucher(null); 
    } 
  };

  const handleToggleCancel = async (v: Voucher) => {
    const isCurrentlyCancelled = v.status === VoucherStatus.VOID;
    const actionText = isCurrentlyCancelled ? 'Undo Cancel' : 'Cancel';
    if (window.confirm(`${actionText} voucher ${v.voucherNum}?`)) {
      try {
        await AccountingService.toggleCancelVoucher(v.id, isCurrentlyCancelled);
        setLocalRefreshKey(prev => prev + 1);
        if (viewingVoucher?.id === v.id) {
          setViewingVoucher(prev => prev ? { ...prev, status: isCurrentlyCancelled ? VoucherStatus.POSTED : VoucherStatus.VOID } : null);
        }
      } catch (err: any) {
        alert(`Error: ${err.message}`);
      }
    }
  };

  const handleSave = (data: any) => {
    // Intercept form submission to open Confirmation Summary Dialog with Smart Validation
    setPendingVoucherToConfirm(data);
  };

  const handleConfirmAndSave = async () => {
    if (!pendingVoucherToConfirm) return;
    setIsSaving(true);
    try {
      if (formMode === 'EDIT' && voucherToEdit) {
        await AccountingService.updateVoucher(voucherToEdit.id, pendingVoucherToConfirm);
      } else {
        await AccountingService.postVoucher(pendingVoucherToConfirm);
      }
      setPendingVoucherToConfirm(null);
      setShowForm(false);
      setVoucherToEdit(null);
      setLocalRefreshKey(prev => prev + 1);
    } catch (error: any) {
      console.error("Voucher Save Error:", error);
      alert(`Failed to save voucher: ${error.message || 'Unknown error'}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditPendingVoucher = () => {
    // Close confirmation dialog while keeping voucher form open with all entered data intact
    setPendingVoucherToConfirm(null);
  };

  const handleCancelPendingVoucher = () => {
    setPendingVoucherToConfirm(null);
  };

  const getDetailedNarrative = (v: Voucher) => {
    if (!v.details) return v.description;
    
    switch (v.type) {
      case VoucherType.HOTEL:
        const hItems = v.details.items || [];
        const firstHItem = hItems[0] || {};
        const pax = (v.details.paxName || firstHItem.paxName || 'N/A').toUpperCase();
        
        if (hItems.length > 0) {
          const hSummary = hItems.map((i: any) => `${i.hotelName} (${i.city})`).join(' | ');
          return `${pax} | ${hSummary.toUpperCase()}`;
        }
        const hotel = (v.details.hotelName || 'N/A').toUpperCase();
        const ci = v.details.fromDate || '-';
        const co = v.details.toDate || '-';
        const rb = v.details.numRooms || '0';
        const ngt = resolveNights(v.details);
        const loc = v.details.city || 'N/A';
        const countrySuffix = (loc.toLowerCase().includes('makkah') || loc.toLowerCase().includes('madinah') || loc.toLowerCase().includes('jeddah')) ? '-KSA' : '';
        return `${pax} | ${hotel} |Checkin: ${ci} | Checkout: ${co} | R/B: ${rb} | Nights:${ngt} | ${loc.toUpperCase()} ${countrySuffix}`;
      case VoucherType.TRANSPORT:
        const tPax = v.details.paxName || '-';
        const tItems = v.details.items || [];
        const tSummary = tItems.map((i: any) => {
          if (i.isMultiSector && i.subSectors?.length > 0) {
            return i.subSectors.map((s: any) => s.route).join(' → ');
          }
          return `${i.sector === 'CUSTOM' ? i.customLabel : i.sector} (${i.vehicle})`;
        }).join(' | ');
        return `${tPax.toUpperCase()} | ${tSummary.toUpperCase()}`;
      case VoucherType.VISA:
        const vItems = v.details.items || [];
        const itemsSummary = vItems.map((i: any) => `${i.paxName || 'N/A'} (${i.passportNumber || 'N/A'})`).join(', ');
        return `Visa: ${itemsSummary} | ${v.description || ''}`;
      case VoucherType.TICKET:
        return `${(v.details.paxName || 'N/A').toUpperCase()} | ${v.details.airline || 'N/A'} | ${v.details.sector || 'N/A'} | PNR: ${v.reference || 'N/A'}`;
      case VoucherType.ALL_IN_ONE:
        const aiItems = v.details || {};
        const aiPax = (aiItems.paxName || 'N/A').toUpperCase();
        return `${aiPax} | ALL-IN-ONE VOUCHER | ${v.description || ''}`;
      case VoucherType.PACKAGE:
        const pkgDetails = v.details || {};
        const pilgrims = (pkgDetails.hajjis || []).map((h: any) => h.fullName).join(', ');
        const makkahRoomsStr = pkgDetails.makkahNumRooms ? `(${pkgDetails.makkahNumRooms} x ${pkgDetails.makkahRoomType})` : (pkgDetails.makkahRoomType || '');
        return `📦 PACKAGE: ${pilgrims || 'No Hajjis'} | Room: ${makkahRoomsStr} | Cost: ${pkgDetails.makkahHotelName || ''} / ${pkgDetails.madinahHotelName || ''} | Note: ${v.description || ''}`;
      default:
        return v.description;
    }
  };

  const filteredVouchers = useMemo(() => {
    let list = allVouchers.filter(v => v.type === activeType);
    if (searchTerm.trim() !== '') {
      const term = searchTerm.toLowerCase().trim();
      list = list.filter(v => {
        if (v.voucherNum?.toLowerCase().includes(term)) return true;
        if (v.reference?.toLowerCase().includes(term)) return true;
        if (v.description?.toLowerCase().includes(term)) return true;
        
        const narrative = getDetailedNarrative(v);
        if (narrative?.toLowerCase().includes(term)) return true;

        const customerName = accounts.find(a => a.id === v.customerId || a.id === v.vendorId)?.name || '';
        if (customerName.toLowerCase().includes(term)) return true;

        const bankName = accounts.find(a => a.id === v.details?.bankId)?.name || '';
        if (bankName.toLowerCase().includes(term)) return true;

        if (v.details) {
          if (v.details.paxName?.toLowerCase().includes(term)) return true;
          if (v.details.hotelName?.toLowerCase().includes(term)) return true;
          if (v.details.city?.toLowerCase().includes(term)) return true;
          if (Array.isArray(v.details.items)) {
            for (const item of v.details.items) {
              if (item.hotelName?.toLowerCase().includes(term)) return true;
              if (item.paxName?.toLowerCase().includes(term)) return true;
              if (item.passportNumber?.toLowerCase().includes(term)) return true;
              if (item.sector?.toLowerCase().includes(term)) return true;
              if (item.vehicle?.toLowerCase().includes(term)) return true;
            }
          }
        }
        return false;
      });
    }
    return list;
  }, [allVouchers, activeType, searchTerm, accounts]);

  const totalAmountFiltered = useMemo(() => {
    return filteredVouchers.reduce((sum, v) => sum + (v.totalAmountPKR || 0), 0);
  }, [filteredVouchers]);

  const getVoucherFileName = (v: Voucher): string => {
    let rawPaxName = '';
    let rawHotelName = '';
    let rawCity = '';
    let rawDate = '';

    if (v?.details) {
      // 1. Pax Name
      if (v.details.paxName) {
        rawPaxName = v.details.paxName;
      } else if (v.details.items && Array.isArray(v.details.items)) {
        const firstWithPax = v.details.items.find((item: any) => item.paxName);
        if (firstWithPax) rawPaxName = firstWithPax.paxName;
      } else if (v.details.visaItems && Array.isArray(v.details.visaItems)) {
        const firstWithPax = v.details.visaItems.find((item: any) => item.paxName);
        if (firstWithPax) rawPaxName = firstWithPax.paxName;
      } else if (v.details.hajjis && Array.isArray(v.details.hajjis)) {
        const firstWithPax = v.details.hajjis[0];
        if (firstWithPax) rawPaxName = firstWithPax.fullName;
      }

      // 2. Hotel Name
      if (v.details.hotelName) {
        rawHotelName = v.details.hotelName;
      } else if (v.details.items && Array.isArray(v.details.items)) {
        const firstWithHotel = v.details.items.find((item: any) => item.hotelName);
        if (firstWithHotel) rawHotelName = firstWithHotel.hotelName;
      } else if (v.details.hotelItems && Array.isArray(v.details.hotelItems)) {
        const firstWithHotel = v.details.hotelItems.find((item: any) => item.hotelName);
        if (firstWithHotel) rawHotelName = firstWithHotel.hotelName;
      }

      // 3. City
      if (v.details.city) {
        rawCity = v.details.city;
      } else if (v.details.items && Array.isArray(v.details.items)) {
        const firstWithCity = v.details.items.find((item: any) => item.city);
        if (firstWithCity) rawCity = firstWithCity.city;
      } else if (v.details.hotelItems && Array.isArray(v.details.hotelItems)) {
        const firstWithCity = v.details.hotelItems.find((item: any) => item.city);
        if (firstWithCity) rawCity = firstWithCity.city;
      }

      // 4. Date
      if (v.details.fromDate) {
        rawDate = v.details.fromDate;
      } else if (v.details.items && Array.isArray(v.details.items)) {
        const firstWithDate = v.details.items.find((item: any) => item.fromDate);
        if (firstWithDate) rawDate = firstWithDate.fromDate;
      } else if (v.details.hotelItems && Array.isArray(v.details.hotelItems)) {
        const firstWithDate = v.details.hotelItems.find((item: any) => item.fromDate);
        if (firstWithDate) rawDate = firstWithDate.fromDate;
      }
    }

    // Fallbacks
    if (!rawPaxName) {
      const customer = accounts.find(a => a.id === v.customerId);
      rawPaxName = customer?.name || 'Guest';
    }
    if (!rawHotelName) {
      rawHotelName = 'NoHotel';
    }
    if (!rawDate && v.date) {
      rawDate = v.date;
    }

    // Process Pax Name: keep alphanumeric, space, hyphens
    const hajiName = rawPaxName.trim().replace(/[^a-zA-Z0-9\s-]/g, '').replace(/\s+/g, ' ') || 'Guest';

    // Process Hotel Name to Short: first alphanumeric word
    let hotelShort = 'NoHotel';
    if (rawHotelName && rawHotelName.toLowerCase() !== 'nohotel' && rawHotelName.toLowerCase() !== 'n/a' && rawHotelName.toLowerCase() !== 'not specified') {
      const cleanedHotel = rawHotelName.trim().replace(/[^a-zA-Z0-9\s-]/g, '');
      const firstWord = cleanedHotel.split(/[\s-]+/)[0];
      if (firstWord) {
        hotelShort = firstWord.charAt(0).toUpperCase() + firstWord.slice(1);
      }
    }

    // Process City to MAK or MED
    let locLabel = 'MAK';
    if (rawCity) {
      const lowerCity = rawCity.toLowerCase().trim();
      if (lowerCity.includes('med') || lowerCity.includes('mad')) {
        locLabel = 'MED';
      } else {
        locLabel = 'MAK';
      }
    }

    // Process Date to Short
    let dateShort = 'NoDate';
    if (rawDate) {
      try {
        const d = new Date(rawDate);
        if (!isNaN(d.getTime())) {
          const day = String(d.getDate()).padStart(2, '0');
          const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
          const month = months[d.getMonth()];
          const year = String(d.getFullYear()).slice(-2);
          dateShort = `${day}${month}${year}`;
        }
      } catch (_) {}
    }

    const typeCode = v.type || 'V';
    let numPart = v.voucherNum || '0000';
    if (numPart.includes('-')) {
      numPart = numPart.split('-').pop() || '0000';
    } else if (numPart.startsWith(typeCode)) {
      numPart = numPart.slice(typeCode.length);
    }
    const typeAndNo = `${typeCode}-${numPart}`;

    if (v.type === VoucherType.RECEIPT) {
      const recFromAccount = accounts.find(a => a.id === v.customerId || a.id === v.vendorId);
      const recFromName = recFromAccount?.name || 'Guest';
      const cleanRecFrom = recFromName.trim().replace(/[^a-zA-Z0-9\s-]/g, '').replace(/\s+/g, ' ') || 'Guest';
      return `RV:${numPart} - ${cleanRecFrom} - ${dateShort}.pdf`;
    }

    if (v.type === VoucherType.VISA || v.type === VoucherType.TRANSPORT) {
      return `${typeAndNo} - ${hajiName}.pdf`;
    }

    if (v.type === VoucherType.PACKAGE) {
      return `${typeAndNo} - ${hajiName} - Package.pdf`;
    }

    return `${typeAndNo} - ${hajiName} - ${hotelShort} - ${locLabel} - ${dateShort}.pdf`;
  };

  const handleDownloadPDF = async () => {
    if (!viewingVoucher || !voucherRef.current) return;
    
    setIsDownloading(true);
    const element = voucherRef.current;
    const fileName = getVoucherFileName(viewingVoucher);

    try {
      await new Promise(r => setTimeout(r, 120));
      const { doc } = await generateA4PdfFromElement(element, fileName, {
        desktopWidthPx: 794,
        marginMm: 5,
        preserveMinHeight: true,
        fitSinglePage: true,
        scale: 2,
        imageQuality: 0.96
      });
      doc.save(fileName);
    } catch (err) {
      console.error("PDF Export Error:", err);
    } finally {
      setIsDownloading(false);
    }
  };

  const handleWhatsAppShare = async () => {
    if (!viewingVoucher || !voucherRef.current) return;
    
    setIsSharing(true);
    const element = voucherRef.current;
    const fileName = getVoucherFileName(viewingVoucher);

    try {
      await new Promise(r => setTimeout(r, 120));
      const { blob } = await generateA4PdfFromElement(element, fileName, {
        desktopWidthPx: 794,
        marginMm: 5,
        preserveMinHeight: true,
        fitSinglePage: true,
        scale: 2,
        imageQuality: 0.96
      });
      const file = new File([blob], fileName, { type: 'application/pdf' });

      let sharedSuccessfully = false;
      let userCancelled = false;
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: fileName,
            text: `Please find the attached document: ${fileName}`,
          });
          sharedSuccessfully = true;
        } catch (shareErr: any) {
          if (shareErr?.name === 'AbortError') {
            userCancelled = true;
          } else {
            console.warn("Navigator share failed, falling back:", shareErr);
          }
        }
      }

      if (!sharedSuccessfully && !userCancelled) {
        downloadPdfBlob(blob, fileName);
        const message = encodeURIComponent(`I've sent you the document: ${fileName}. Please check your downloads and attach the file.`);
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

  const renderOfficialInvoice = (v: Voucher) => {
    const customer = accounts.find(a => a.id === v.customerId);
    const invoiceNum = v.voucherNum.split('-').pop();
    const branding = getBranding(v);
    const isFinancial = true;
    return (
      <div ref={voucherRef} className="bg-white p-8 text-black font-inter min-h-[295mm] w-[210mm] flex flex-col box-border">
        <div className="flex justify-between items-start gap-2 mb-4">
          <div className="shrink-0 max-w-[140px]">
            {branding.logo && <img src={branding.logo} style={{ height: `${Math.min(config?.logoSize || 80, 76)}px` }} alt="logo" className="mb-2 object-contain max-w-full" />}
          </div>
          <div className="text-center flex-1 min-w-0 px-2 transition-all pt-2">
            <h1 className="text-[20px] font-black text-[#0f172a] uppercase tracking-tighter leading-tight mb-0.5">
              {v.type === VoucherType.HOTEL ? 'Hotel Booking Voucher' : 
               v.type === VoucherType.TRANSPORT ? 'Transport Voucher' :
               v.type === VoucherType.VISA ? 'Visa Voucher' :
               v.type === VoucherType.ALL_IN_ONE ? 'Unified Service Voucher' :
               v.type === VoucherType.RECEIPT ? 'Receipt Voucher' : 'Payment Voucher'}
            </h1>
            {config?.appSubtitle && config.appSubtitle !== 'Travel Solutions by Shuja Anwar' && (
              <p className="text-[13px] font-bold uppercase tracking-wider text-[#e11d48]">
                {config.appSubtitle}
              </p>
            )}
          </div>
          <div className="text-right flex items-center justify-end gap-2.5 shrink-0">
            <div className="border-2 border-slate-900 px-3.5 py-1.5 text-center min-w-[145px] rounded-sm shadow-sm">
              <p className="font-bold text-[10.5px] uppercase tracking-wide">
                {v.type === VoucherType.RECEIPT ? 'RECEIPT' : v.type === VoucherType.PAYMENT ? 'PAYMENT' : 'VOUCHER'} : {invoiceNum}
              </p>
              {isFinancial && (
                <p className="font-bold text-[10.5px] mt-0.5">(PKR) = {v.totalAmountPKR.toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
              )}
            </div>
            {showVoucherQR && (
              <VoucherQRCode 
                voucher={v} 
                config={config} 
                size={headerQrSize} 
                showLabel={true} 
                onClick={() => setInspectingPublicVoucher(v)} 
                className="shrink-0 cursor-pointer" 
              />
            )}
          </div>
        </div>

        <div className="mb-4 text-[9px] font-medium text-slate-800 leading-relaxed">
          <p>{config?.companyAddress}</p>
          <p className="mt-0.5">CELL : {config?.companyCell} - PHONE : {config?.companyPhone} - EMAIL : {config?.companyEmail}</p>
          <p className="mt-0.5"><span className="font-bold">Status:</span> {isFinancial ? 'Definite Invoice' : 'Definite Booking'}</p>
        </div>

        <div className="mb-4 border border-slate-300">
          <table className="w-full text-center border-collapse">
            <thead className="bg-[#0b7ea1] text-white">
              <tr>
                <th className="py-1.5 px-3 border-r border-slate-400 font-bold uppercase text-[9px]">Account Name:</th>
                <th className="py-1.5 px-3 border-r border-slate-400 font-bold uppercase text-[9px]">
                  {v.type === VoucherType.RECEIPT || v.type === VoucherType.PAYMENT ? 'Voucher Date' : 'Invoice Date'}
                </th>
                {(v.type === VoucherType.RECEIPT || v.type === VoucherType.PAYMENT) && (
                  <th className="py-1.5 px-3 border-r border-slate-400 font-bold uppercase text-[9px]">
                    Currency
                  </th>
                )}
                <th className="py-1.5 px-3 font-bold uppercase text-[9px]">
                  {v.type === VoucherType.RECEIPT || v.type === VoucherType.PAYMENT ? 'Reference / PNR' : 'Confirmation #'}
                </th>
              </tr>
            </thead>
            <tbody className="text-[10px] font-bold">
              <tr>
                <td className="py-2 px-3 border-r border-slate-300 uppercase">{customer?.name || 'N/A'}</td>
                <td className="py-2 px-3 border-r border-slate-300">{formatDate(v.date)}</td>
                {(v.type === VoucherType.RECEIPT || v.type === VoucherType.PAYMENT) && (
                  <td className="py-2 px-3 border-r border-slate-300 uppercase">
                    {v.currency}
                  </td>
                )}
                <td className="py-2 px-3 uppercase">
                  {v.reference || 'N/A'}
                  {v.details?.bookingRef && (
                    <div className="text-[8px] text-blue-600 mt-0.5 font-black">
                      REF: {v.details.bookingRef}
                    </div>
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="mb-4 border border-slate-300">
          <table className="w-full text-center border-collapse text-[9px]">
            <thead className="bg-[#0b7ea1] text-white">
              {v.type === VoucherType.RECEIPT || v.type === VoucherType.PAYMENT ? (
                <tr>
                  <th className="py-1.5 border-r border-slate-400 font-bold uppercase">Date</th>
                  <th className="py-1.5 border-r border-slate-400 font-bold uppercase">Description / Narration</th>
                  <th className="py-1.5 border-r border-slate-400 font-bold uppercase">
                    {v.type === VoucherType.RECEIPT ? 'Paid From' : 'Paid From (Source)'}
                  </th>
                  <th className="py-1.5 border-r border-slate-400 font-bold uppercase">
                    {v.type === VoucherType.RECEIPT ? 'Received In' : 'Paid To'}
                  </th>
                  <th className="py-1.5 font-bold uppercase">Amount(PKR)</th>
                </tr>
              ) : v.type === VoucherType.VISA ? (
                <tr>
                  <th className="py-1.5 border-r border-slate-400 font-bold uppercase">Pax Name</th>
                  <th className="py-1.5 border-r border-slate-400 font-bold uppercase">Passport Number</th>
                  <th className="py-1.5 border-r border-slate-400 font-bold uppercase">Qty</th>
                  {isFinancial && (
                    <>
                      <th className="py-1.5 border-r border-slate-400 font-bold uppercase">Rate ({v.currency})</th>
                      <th className="py-1.5 font-bold uppercase">Amount(PKR)</th>
                    </>
                  )}
                </tr>
              ) : v.type === VoucherType.TRANSPORT ? (
                <tr>
                  <th className="py-1.5 border-r border-slate-400 font-bold uppercase w-[20%]">Pax Name</th>
                  <th className="py-1.5 border-r border-slate-400 font-bold uppercase w-[45%]">Sector / Route</th>
                  <th className="py-1.5 border-r border-slate-400 font-bold uppercase w-[20%]">Vehicle</th>
                  <th className={`py-1.5 ${isFinancial ? 'border-r border-slate-400' : ''} font-bold uppercase w-[15%]`}>Vehicles</th>
                  {isFinancial && (
                    <>
                      <th className="py-1.5 border-r border-slate-400 font-bold uppercase w-[10%]">Rate ({v.currency})</th>
                      <th className="py-1.5 font-bold uppercase w-[10%]">Amount(PKR)</th>
                    </>
                  )}
                </tr>
              ) : (
                <tr>
                  <th className="py-1.5 border-r border-slate-400 font-bold uppercase">Pax Name</th>
                  <th className="py-1.5 border-r border-slate-400 font-bold uppercase">Hotel</th>
                  <th className="py-1.5 border-r border-slate-400 font-bold uppercase">Room Type</th>
                  <th className="py-1.5 border-r border-slate-400 font-bold uppercase">Meal</th>
                  <th className="py-1.5 border-r border-slate-400 font-bold uppercase">Destination</th>
                  <th className="py-1.5 border-r border-slate-400 font-bold uppercase">Checkin Checkout</th>
                  {isFinancial && <th className="py-1.5 font-bold uppercase">Amount(PKR)</th>}
                </tr>
              )}
            </thead>
            <tbody className="text-[9px] font-bold">
              {v.type === VoucherType.RECEIPT ? (
                <tr>
                  <td className="py-3 px-2 border-r border-slate-300 uppercase">
                    {formatDate(v.date)}
                  </td>
                  <td className="py-3 px-2 border-r border-slate-300 uppercase text-left">
                    {v.description || 'N/A'}
                  </td>
                  <td className="py-3 px-2 border-r border-slate-300 uppercase">
                    {accounts.find(a => a.id === v.customerId || a.id === v.vendorId)?.name || 'N/A'}
                  </td>
                  <td className="py-3 px-2 border-r border-slate-300 uppercase">
                    {accounts.find(a => a.id === v.details?.bankId)?.name || 'N/A'}
                  </td>
                  <td className="py-3 px-2 font-black">
                    {v.totalAmountPKR.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                </tr>
              ) : v.type === VoucherType.PAYMENT && v.details?.items?.length > 0 ? (
                v.details.items.map((item: any, i: number) => (
                  <tr key={i} className={i > 0 ? 'border-t border-slate-200' : ''}>
                    <td className="py-2 px-2 border-r border-slate-300 uppercase">
                      {formatDate(item.date || v.date)}
                    </td>
                    <td className="py-2 px-2 border-r border-slate-300 uppercase text-left">
                      {item.description || v.description}
                    </td>
                    <td className="py-2 px-2 border-r border-slate-300 uppercase">
                      {accounts.find(a => a.id === v.details?.bankId)?.name || 'N/A'}
                    </td>
                    <td className="py-2 px-2 border-r border-slate-300 uppercase">
                      {accounts.find(a => a.id === item.accountId)?.name || 'N/A'}
                    </td>
                    <td className="py-2 px-2 font-black">
                      {(Number(item.amount) * (v.currency === Currency.SAR ? v.roe : 1)).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))
              ) : v.type === VoucherType.VISA && v.details?.items?.length > 0 ? (
                v.details.items.map((item: any, i: number) => (
                  <tr key={i} className={i > 0 ? 'border-t border-slate-200' : ''}>
                    <td className="py-2 px-2 border-r border-slate-300 uppercase text-left">
                      {item.paxName || 'N/A'}
                    </td>
                    <td className="py-2 px-2 border-r border-slate-300 uppercase">
                      {item.passportNumber || v.details.passportNumber || 'N/A'}
                    </td>
                    <td className="py-2 px-2 border-r border-slate-300">
                      {item.quantity}
                    </td>
                    {isFinancial && (
                      <>
                        <td className="py-2 px-2 border-r border-slate-300 font-bold">
                          {Number(item.rate).toLocaleString()}
                        </td>
                        <td className="py-2 px-2 font-black">
                          {(Number(item.quantity) * Number(item.rate) * (v.currency === Currency.SAR ? v.roe : 1)).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </td>
                      </>
                    )}
                  </tr>
                ))
              ) : v.type === VoucherType.TRANSPORT && v.details?.items?.length > 0 ? (
                v.details.items.map((item: any, i: number) => (
                  <tr key={i} className={i > 0 ? 'border-t border-slate-200' : ''}>
                    <td className="py-2 px-2 border-r border-slate-300 uppercase text-left">
                      {v.details.paxName || 'N/A'}
                    </td>
                    <td className="py-2 px-2 border-r border-slate-300 uppercase text-left">
                      {item.isMultiSector && item.subSectors?.length > 0 ? (
                        <div className="space-y-0.5 py-1">
                          {item.subSectors.map((sub: any, si: number) => (
                            <div key={si} className="text-[8px] border-b border-slate-50 last:border-0 pb-0.5 whitespace-nowrap">
                              <span className="font-black text-blue-600">{sub.route}</span>
                              <span className="text-slate-400 font-bold ml-1 text-[7px]">({sub.date ? new Date(sub.date).toLocaleDateString('en-GB').replace(/\//g, '-') : ''})</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="py-1">
                          <span>{item.sector === 'CUSTOM' ? item.customLabel : item.sector}</span>
                          {item.date && (
                            <span className="text-slate-400 font-bold ml-2 text-[7px] lowercase">({new Date(item.date).toLocaleDateString('en-GB').replace(/\//g, '-')})</span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-2 border-r border-slate-300 uppercase">
                      {item.vehicle}
                    </td>
                    <td className={`py-2 px-2 font-bold ${isFinancial ? 'border-r border-slate-300' : ''}`}>
                      {item.numVehicles || 1}
                    </td>
                    {isFinancial && (
                      <>
                        <td className="py-2 px-2 border-r border-slate-300 font-bold">
                          {Number(item.rate).toLocaleString()}
                        </td>
                        <td className="py-2 px-2 font-black">
                          {(Number(item.rate) * (Number(item.numVehicles) || 1) * (v.currency === Currency.SAR ? v.roe : 1)).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </td>
                      </>
                    )}
                  </tr>
                ))
              ) : (v.type === VoucherType.HOTEL && v.details?.items?.length > 0) ? (
                v.details.items.map((item: any, i: number) => (
                  <tr key={i} className={i > 0 ? 'border-t border-slate-200' : ''}>
                    <td className="py-2 px-2 border-r border-slate-300 uppercase">{v.details?.paxName || 'N/A'}</td>
                    <td className="py-2 px-2 border-r border-slate-300 uppercase">
                      <div>{item.hotelName || 'N/A'}</div>
                      {(item.confirmationNo || item.hotelConfirmationNo || v.details?.confirmationNo || v.reference) && (
                        <div className="text-[8px] text-emerald-700 font-black mt-0.5">
                          Conf: {item.confirmationNo || item.hotelConfirmationNo || v.details?.confirmationNo || v.reference}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-2 border-r border-slate-300 uppercase">
                      {item.roomType || 'N/A'}
                      {item.adults !== undefined && (
                        <div className="text-[8px] opacity-60 mt-0.5 font-bold">
                          {item.adults || 0} ADT / {item.children || 0} CHD
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-2 border-r border-slate-300 uppercase">{formatMeals(item.meals)}</td>
                    <td className="py-2 px-2 border-r border-slate-300 uppercase">{item.city || '-'}, {item.country || '-'}</td>
                    <td className="py-2 px-2 border-r border-slate-300 leading-normal">
                      {item.fromDate ? formatDate(item.fromDate) : '-'}<br/>
                      {item.toDate ? formatDate(item.toDate) : '-'}
                    </td>
                    {isFinancial && (
                      <td className="py-2 px-2 font-black">
                        {(Number(item.unitRate) * Number(item.numRooms) * resolveNights(item, v.details) * (v.currency === Currency.SAR ? v.roe : 1)).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                    )}
                  </tr>
                ))
              ) : (
                <tr>
                  <td className="py-3 px-2 border-r border-slate-300 uppercase">{v.details?.paxName || v.details?.headName || accounts.find(a => a.id === v.customerId || a.id === v.vendorId)?.name || 'N/A'}</td>
                  <td className="py-3 px-2 border-r border-slate-300 uppercase">
                    <div>{v.details?.hotelName || v.details?.airline || v.description || 'N/A'}</div>
                    {(v.type === VoucherType.HOTEL && (v.details?.confirmationNo || v.reference)) && (
                      <div className="text-[8px] text-emerald-700 font-black mt-0.5">
                        Conf: {v.details?.confirmationNo || v.reference}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-2 border-r border-slate-300 uppercase">
                    {v.details?.roomType || 'N/A'}
                    {v.details?.adults !== undefined && (
                      <div className="text-[8px] opacity-60 mt-0.5 font-bold">
                        {v.details?.adults || 0} ADT / {v.details?.children || 0} CHD
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-2 border-r border-slate-300 uppercase">{formatMeals(v.details?.meals)}</td>
                  <td className="py-3 px-2 border-r border-slate-300 uppercase">{v.details?.city || '-'}, {v.details?.country || '-'}</td>
                  <td className="py-3 px-2 border-r border-slate-300 leading-normal">
                    {v.details?.fromDate ? formatDate(v.details.fromDate) : '-'}<br/>
                    {v.details?.toDate ? formatDate(v.details.toDate) : '-'}
                  </td>
                  {isFinancial && (
                    <td className="py-3 px-2 font-black">
                      {v.totalAmountPKR.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                  )}
                </tr>
              )}
              {isFinancial && (
                <tr className="bg-slate-50 border-t border-slate-300 font-bold">
                  <td colSpan={v.type === VoucherType.RECEIPT || v.type === VoucherType.PAYMENT ? 3 : (v.type === VoucherType.VISA ? 4 : 6)} className="py-2 text-right px-8 uppercase text-[9px]">Total:</td>
                  <td className="py-2 px-2">PKR {v.totalAmountPKR.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {isFinancial && (
          <div className="mb-6 text-[10px] font-bold text-slate-900 italic">
            <p>IN WORDS: <span className="uppercase">{amountToWords(v.totalAmountPKR)}</span></p>
          </div>
        )}

        <div className="mt-auto pt-4">
          <div className="text-center border-t border-b border-dashed border-slate-300 py-2.5 mb-3 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
            This is a computer-generated invoice and requires no signature or stamp
          </div>
          <div className="mt-2">
            <h3 className="text-[11px] font-black border-b border-slate-900 pb-1 mb-2 tracking-tight uppercase">Acknowledgement</h3>
            <ol className="text-[8px] space-y-0.5 font-bold text-slate-700 uppercase leading-tight">
              <li>1. ANY INVOICE OBJECTIONS MUST BE SENT TO US WITHIN 3 DAYS OF RECEIPT.</li>
              <li>2. IF PAYMENT'S MADE, DISREGARD THIS INVOICE.</li>
              <li>3. ALL PAYMENTS SHOULD BE MADE AGAINST THE COMPANY ACCOUNTS ONLY.</li>
            </ol>
          </div>
        </div>
      </div>
    );
  };

  const renderConfirmationLetter = (v: Voucher) => {
    const customer = accounts.find(a => a.id === v.customerId);
    const invoiceNum = v.voucherNum.split('-').pop();
    const branding = getBranding(v);
    return (
      <div ref={voucherRef} className="bg-white p-6 text-slate-900 font-inter min-h-[295mm] w-[210mm] flex flex-col box-border shadow-none">
        
        <div className="flex justify-between items-start gap-2 mb-4">
          <div className="flex flex-col items-center shrink-0 max-w-[140px]">
            {branding.logo ? (
              <img src={branding.logo} style={{ height: `${Math.min(config?.logoSize || 80, 76)}px` }} alt="logo" className="object-contain max-w-full" />
            ) : (
              <div className="font-black text-xl tracking-tighter text-[#0f172a]">{branding.name}</div>
            )}
          </div>
          <div className="text-center pt-2 flex-1 min-w-0 mx-2">
            <h1 className="text-xl font-bold uppercase tracking-tight" style={{ color: branding.isCustom ? '#2563eb' : '#e11d48' }}>
              {branding.name}
            </h1>
            {!branding.isCustom && config?.appSubtitle && config.appSubtitle !== 'Travel Solutions by Shuja Anwar' && (
              <p className="text-[10px] text-slate-400 font-bold">{config.appSubtitle}</p>
            )}
          </div>
          <div className="text-right flex items-center justify-end gap-2.5 shrink-0">
             <div className="max-w-[175px]">
               <div className="flex items-center justify-end space-x-2 border-b-2 border-slate-300 pb-0.5 mb-1">
                  <span className="text-slate-500 font-bold text-[13px]">Invoice #</span>
                  <span className="text-slate-900 font-black text-[17px] tracking-tighter">{invoiceNum}</span>
               </div>
               <p className="text-[#0b7ea1] font-black uppercase text-[11px] leading-tight">{v.details?.hotelName}</p>
             </div>
             {showVoucherQR && (
               <VoucherQRCode 
                 voucher={v} 
                 config={config} 
                 size={headerQrSize} 
                 showLabel={true} 
                 onClick={() => setInspectingPublicVoucher(v)} 
                 className="shrink-0 cursor-pointer" 
               />
             )}
          </div>
        </div>

        <hr className="border-slate-200 mb-4" />

        <div className="mb-4 text-[11px] leading-relaxed">
          <p>Dear Sir:</p>
          <p className="mt-1.5">Greeting From <span className="font-bold" style={{ color: branding.isCustom ? '#2563eb' : '#e11d48' }}>{branding.name}</span></p>
          <p className="mt-0.5">We are pleased to confirm the following reservation on a <span className="font-bold">Definite basis .</span></p>
        </div>

        <div className="flex space-x-8 mb-4 items-center bg-slate-50 p-2 rounded-lg">
          <p className="font-bold text-[10px] uppercase tracking-wider text-slate-500 whitespace-nowrap">Account Name:</p>
          <p className="font-black text-[12px] uppercase flex-1 border-b border-slate-400 pb-0.5">{customer?.name}</p>
        </div>

        <table className="w-full text-left mb-4 border-collapse border border-slate-300">
          <thead className="bg-[#bdc3c7] text-slate-700 text-[8px] font-black uppercase tracking-widest">
            <tr>
              <th className="p-1.5 border border-slate-400">Hotel</th>
              <th className="p-1.5 border border-slate-400">Guest Name</th>
              <th className="p-1.5 border border-slate-400">Location</th>
              <th className="p-1.5 border border-slate-400">CONF NO</th>
            </tr>
          </thead>
          <tbody className="text-[9px] uppercase font-bold text-slate-800">
            {v.details?.items?.length > 0 ? (
              v.details.items.map((item: any, i: number) => (
                <tr key={i} className="bg-white">
                  <td className="p-2 border border-slate-300">{item.hotelName || v.details?.hotelName}</td>
                  <td className="p-2 border border-slate-300">{v.details?.paxName}</td>
                  <td className="p-2 border border-slate-300">{item.city || v.details?.city}, {item.country || v.details?.country}</td>
                  <td className="p-2 border border-slate-300">
                    <span className="font-black text-emerald-700">
                      {item.confirmationNo || item.hotelConfirmationNo || v.details?.confirmationNo || v.reference || 'N/A'}
                    </span>
                    {v.details?.bookingRef && (
                      <div className="text-[8px] text-blue-600 mt-0.5 font-black">
                        REF: {v.details.bookingRef}
                      </div>
                    )}
                  </td>
                </tr>
              ))
            ) : (
              <tr className="bg-white">
                <td className="p-2 border border-slate-300">{v.details?.hotelName}</td>
                <td className="p-2 border border-slate-300">{v.details?.paxName}</td>
                <td className="p-2 border border-slate-300">{v.details?.city}, {v.details?.country}</td>
                <td className="p-2 border border-slate-300">
                  <span className="font-black text-emerald-700">
                    {v.details?.confirmationNo || v.reference || 'N/A'}
                  </span>
                  {v.details?.bookingRef && (
                    <div className="text-[8px] text-blue-600 mt-0.5 font-black">
                      REF: {v.details.bookingRef}
                    </div>
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>

        <table className="w-full text-left mb-4 border-collapse border border-slate-300">
          <thead className="bg-[#bdc3c7] text-slate-700 text-[8px] font-black uppercase tracking-widest">
            <tr>
              <th className="p-1.5 border border-slate-400">ROOM TYPE</th>
              <th className="p-1.5 border border-slate-400">MEAL</th>
              <th className="p-1.5 border border-slate-400">CHECK IN</th>
              <th className="p-1.5 border border-slate-400">CHECK OUT</th>
              <th className="p-1.5 border border-slate-400 text-center">NIGHT(s)</th>
              <th className="p-1.5 border border-slate-400 text-center">ROOM(s)</th>
              <th className="p-1.5 border border-slate-400 text-right">TOTAL</th>
            </tr>
          </thead>
          <tbody className="text-[9px] font-bold uppercase text-slate-800">
            {v.details?.items?.length > 0 ? (
              v.details.items.map((item: any, i: number) => (
                <tr key={i} className="bg-white">
                  <td className="p-2 border border-slate-300">
                    {item.roomType}
                    <div className="text-[8px] text-slate-500 mt-0.5 font-normal">
                      {item.adults || 0} ADULTS / {item.children || 0} CHILDREN
                    </div>
                  </td>
                  <td className="p-2 border border-slate-300">{formatMeals(item.meals)}</td>
                  <td className="p-2 border border-slate-300 whitespace-nowrap">{item.fromDate ? formatDate(item.fromDate) : '-'}</td>
                  <td className="p-2 border border-slate-300 whitespace-nowrap">{item.toDate ? formatDate(item.toDate) : '-'}</td>
                  <td className="p-2 border border-slate-300 text-center">{resolveNights(item, v.details)}</td>
                  <td className="p-2 border border-slate-300 text-center">{item.numRooms}</td>
                  <td className="p-2 border border-slate-300 font-black text-right">
                    PKR {(Number(item.unitRate) * Number(item.numRooms) * resolveNights(item, v.details) * (v.currency === Currency.SAR ? v.roe : 1)).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                </tr>
              ))
            ) : (
              <tr className="bg-white">
                <td className="p-2 border border-slate-300">
                  {v.details?.roomType}
                  <div className="text-[8px] text-slate-500 mt-0.5 font-normal">
                    {v.details?.adults || 0} ADULTS / {v.details?.children || 0} CHILDREN
                  </div>
                </td>
                <td className="p-2 border border-slate-300">{formatMeals(v.details?.meals)}</td>
                <td className="p-2 border border-slate-300 whitespace-nowrap">{v.details?.fromDate ? formatDate(v.details.fromDate) : '-'}</td>
                <td className="p-2 border border-slate-300 whitespace-nowrap">{v.details?.toDate ? formatDate(v.details.toDate) : '-'}</td>
                <td className="p-2 border border-slate-300 text-center">{resolveNights(v.details)}</td>
                <td className="p-2 border border-slate-300 text-center">{v.details?.numRooms}</td>
                <td className="p-2 border border-slate-300 font-black text-right">PKR {v.totalAmountPKR.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
              </tr>
            )}
          </tbody>
        </table>

        <div className="mt-auto pt-4 border-t border-slate-100">
          <div className="text-[9px] font-bold leading-relaxed space-y-1 text-slate-700 uppercase">
             <p className="underline font-black text-slate-900 mb-1 tracking-widest">Notes</p>
             <ul className="list-disc pl-4 space-y-0.5">
               <li>CHECK IN TIME: BETWEEN 4:00 PM TO 06:00 PM. CHECK OUT TIME: 12:00 PM.</li>
               <li>ANY INVOICE OBJECTIONS MUST BE SENT TO US WITHIN 3 DAYS OF RECEIPT.</li>
               <li>ALL PAYMENTS SHOULD BE MADE AGAINST THE COMPANY ACCOUNTS ONLY.</li>
             </ul>
             <p className="text-[10px] font-medium text-slate-600 mt-2 pt-1 border-t border-slate-100">
               <span className="font-black text-slate-900">Booking Notes: :</span> Check your Reservation details carefully and inform us immediately.
             </p>
          </div>
        </div>
      </div>
    );
  };

  const renderSARQuotation = (v: Voucher) => {
    const customer = accounts.find(a => a.id === v.customerId);
    const totalSAR = v.details?.totalSelectedCurrency || (v.totalAmountPKR / (v.roe || 1));
    const invoiceNum = v.voucherNum.split('-').pop();
    const branding = getBranding(v);
    return (
      <div ref={voucherRef} className="bg-white p-8 text-black font-inter min-h-[295mm] w-[210mm] flex flex-col box-border">
        <div className="flex justify-between items-start gap-2 mb-6 border-b border-slate-100 pb-3">
          <div className="w-[74px] shrink-0"></div>
          <div className="flex flex-col items-center flex-1 min-w-0 px-2">
            <div className="flex justify-center mb-2">
              {branding.logo ? (
                <img src={branding.logo} style={{ height: `${Math.min(config?.logoSize || 80, 76)}px` }} alt="logo" className="object-contain max-w-full" />
              ) : (
                <div className="font-black text-2xl tracking-tighter text-[#0f172a]">{branding.name}</div>
              )}
            </div>
            <div className="text-[10px] text-slate-500 font-semibold uppercase tracking-wide flex flex-wrap justify-center gap-x-3 gap-y-0.5 mt-1">
              {config?.companyCell && <span>CELL: {config.companyCell}</span>}
              {config?.companyPhone && <span>PHONE: {config.companyPhone}</span>}
              {config?.companyEmail && <span>EMAIL: {config.companyEmail}</span>}
            </div>
          </div>
          {showVoucherQR && (
            <div className="shrink-0">
              <VoucherQRCode 
                voucher={v} 
                config={config} 
                size={headerQrSize} 
                showLabel={true} 
                onClick={() => setInspectingPublicVoucher(v)} 
                className="shrink-0 cursor-pointer" 
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-y-1 mb-4 text-[10px] font-bold uppercase tracking-wide">
          <div className="flex space-x-3"><span>Account Name:</span> <span className="font-black">{customer?.name}</span></div>
          <div className="text-right flex justify-end space-x-3"><span>HVI #:</span> <span className="font-black">{invoiceNum}</span></div>
          <div className="flex space-x-3"><span>Subject:</span> <span className="font-black">Definite Invoice</span></div>
          <div className="text-right flex justify-end space-x-3"><span>Date:</span> <span className="font-black">{formatDate(v.date)}</span></div>
          {v.details?.bookingRef && (
            <div className="flex space-x-3"><span>Booking Ref:</span> <span className="font-black text-blue-600">{v.details.bookingRef}</span></div>
          )}
        </div>

        <p className="text-center font-bold mb-4 text-[11px] tracking-wide" style={{ color: branding.isCustom ? '#2563eb' : '#e11d48' }}>
          {branding.name} {(!branding.isCustom && config?.appSubtitle && config.appSubtitle !== 'Travel Solutions by Shuja Anwar') ? ` - ${config.appSubtitle}` : ''}
        </p>

        <div className="flex justify-between items-center mb-4 text-[11px] font-bold">
          <p className="uppercase">Guest Name: <span className="font-black">{v.details?.paxName}</span></p>
        </div>

        <table className="w-full text-center mb-6 border-collapse border border-slate-300 shadow-sm">
          <thead className="bg-[#0b7ea1] text-white text-[9px] font-black uppercase tracking-widest">
            <tr>
              <th className="p-2 border-r border-slate-400">Hotel</th>
              <th className="p-2 border-r border-slate-400">Room</th>
              <th className="p-2 border-r border-slate-400">Checkin</th>
              <th className="p-2 border-r border-slate-400">Checkout</th>
              <th className="p-2 border-r border-slate-400">Rooms</th>
              <th className="p-2 border-r border-slate-400">Nights</th>
              <th className="p-2">Total(SAR)</th>
            </tr>
          </thead>
          <tbody className="text-[9px] uppercase font-bold text-slate-800">
            {v.details?.items?.length > 0 ? (
              v.details.items.map((item: any, i: number) => (
                <tr key={i} className="bg-white border-b border-slate-200">
                  <td className="p-2 border-r border-slate-300">
                    <div>{item.hotelName}</div>
                    {(item.confirmationNo || item.hotelConfirmationNo) && (
                      <div className="text-[8px] font-black text-emerald-700 mt-0.5">
                        Conf: {item.confirmationNo || item.hotelConfirmationNo}
                      </div>
                    )}
                  </td>
                  <td className="p-2 border-r border-slate-300">
                    {item.roomType}
                    <div className="text-[8px] opacity-60 mt-0.5">
                      {item.adults || 0} ADT / {item.children || 0} CHD
                    </div>
                  </td>
                  <td className="p-2 border-r border-slate-300 whitespace-nowrap">{item.fromDate ? formatDate(item.fromDate) : '-'}</td>
                  <td className="p-2 border-r border-slate-300 whitespace-nowrap">{item.toDate ? formatDate(item.toDate) : '-'}</td>
                  <td className="p-2 border-r border-slate-300">{item.numRooms}</td>
                  <td className="p-2 border-r border-slate-300">{resolveNights(item, v.details)}</td>
                  <td className="p-2 font-black text-right">
                    {(Number(item.unitRate) * Number(item.numRooms) * resolveNights(item, v.details)).toLocaleString(undefined, { minimumFractionDigits: 0 })}
                  </td>
                </tr>
              ))
            ) : (
              <tr className="bg-white border-b border-slate-200">
                <td className="p-2 border-r border-slate-300">
                  <div>{v.details?.hotelName}</div>
                  {(v.details?.confirmationNo || v.reference) && (
                    <div className="text-[8px] font-black text-emerald-700 mt-0.5">
                      Conf: {v.details?.confirmationNo || v.reference}
                    </div>
                  )}
                </td>
                <td className="p-2 border-r border-slate-300">
                  {v.details?.roomType}
                  <div className="text-[8px] opacity-60 mt-0.5">
                    {v.details?.adults || 0} ADT / {v.details?.children || 0} CHD
                  </div>
                </td>
                <td className="p-2 border-r border-slate-300 whitespace-nowrap">{v.details?.fromDate ? formatDate(v.details.fromDate) : '-'}</td>
                <td className="p-2 border-r border-slate-300 whitespace-nowrap">{v.details?.toDate ? formatDate(v.details.toDate) : '-'}</td>
                <td className="p-2 border-r border-slate-300">{v.details?.numRooms}</td>
                <td className="p-2 border-r border-slate-300">{resolveNights(v.details)}</td>
                <td className="p-2 font-black text-right">{totalSAR.toLocaleString(undefined, { minimumFractionDigits: 0 })}</td>
              </tr>
            )}
            <tr className="bg-slate-50 font-black">
              <td colSpan={6} className="p-2 text-right uppercase">Total:</td>
              <td className="p-2 text-right">SAR {totalSAR.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
            </tr>
          </tbody>
        </table>

        <div className="mt-auto pt-4">
          <div className="bg-[#0b7ea1] text-white py-1.5 px-6 text-center font-black uppercase text-[11px] tracking-widest rounded-t-lg">
            TERMS AND CONDITIONS
          </div>
          <ul className="text-[9px] font-bold text-slate-700 p-3 space-y-1 uppercase border border-t-0 border-slate-300 bg-slate-50/50 rounded-b-lg">
            <li>▪ Above rates are net and non commission-able.</li>
            <li>▪ Once you Re-Confirm this booking it will be Non Cancellation.</li>
            <li>▪ Check in time between 4:00 PM to 06:00 PM and check out at 12:00 hour.</li>
          </ul>
        </div>
      </div>
    );
  };

  const getBranding = (v: Voucher) => {
    const customer = accounts.find(a => a.id === (v.customerId || v.vendorId));
    return {
      logo: customer?.logoUrl || config?.companyLogo,
      name: customer?.companyName || customer?.name || config?.companyName || 'ENTERPRISE',
      contact: customer?.contactNumber || customer?.cell || config?.companyCell || '0334 3666777',
      isCustom: !!(customer?.logoUrl || customer?.companyName || customer?.contactNumber)
    };
  };

  const renderServiceVoucher = (v: Voucher) => {
    const fromDateStr = v.details?.fromDate ? formatDate(v.details.fromDate) : '-';
    const toDateStr = v.details?.toDate ? formatDate(v.details.toDate) : '-';
    const branding = getBranding(v);
    const customerAccount = accounts.find(a => a.id === v.customerId);
    
    return (
      <div ref={voucherRef} className="bg-white p-6 text-slate-900 font-inter min-h-[295mm] w-[210mm] flex flex-col box-border shadow-none">
        
        {/* Header - Dynamic Branding */}
        <div className="flex justify-between items-center gap-2 mb-2 pb-2 border-b border-slate-100">
          <div className="shrink-0 max-w-[140px]">
             {branding.logo ? (
               <img src={branding.logo} style={{ height: `${Math.min(config?.logoSize || 80, 74)}px` }} alt="logo" className="object-contain max-w-full" />
             ) : (
               <div className="font-black text-xl tracking-tighter text-[#0f172a]">{branding.name}</div>
             )}
          </div>
          <div className="text-center flex-1 min-w-0 px-2 transition-all flex flex-col items-center justify-center">
            <h1 className="text-[21px] font-black text-[#0f172a] uppercase tracking-tighter leading-tight">Hotel Booking Voucher</h1>
            {branding.isCustom ? (
              <p className="text-[12px] font-bold uppercase tracking-wider text-blue-600 mt-0.5">
                {branding.name}
              </p>
            ) : (
              config?.appSubtitle && config.appSubtitle !== 'Travel Solutions by Shuja Anwar' && (
                <p className="text-[12px] font-bold uppercase tracking-wider text-[#e11d48] mt-0.5">
                  {config.appSubtitle}
                </p>
              )
            )}
          </div>
          <div className="shrink-0 flex items-center justify-end gap-2.5 text-right">
              <div className="space-y-0.5 max-w-[185px]">
                <p className="text-[9px] font-black text-slate-400 uppercase flex justify-end gap-1.5 text-right leading-tight">
                  Emergency Num: <span className="text-[#0f172a] font-bold whitespace-nowrap">{branding.contact}</span>
                </p>
                {!branding.isCustom && config?.companyPhone && (
                  <p className="text-[9px] font-black text-slate-400 uppercase flex justify-end gap-1.5 text-right leading-tight">
                    PHONE: <span className="text-[#0f172a] font-bold whitespace-nowrap">{config.companyPhone}</span>
                  </p>
                )}
                {customerAccount && (
                  <p className="text-[9px] font-black text-slate-400 uppercase flex justify-end gap-1.5 mt-0.5 text-right leading-tight">
                    <span className="text-blue-600 font-extrabold break-words">{customerAccount.companyName || customerAccount.name}</span>
                  </p>
                )}
              </div>
              {showVoucherQR && (
                <VoucherQRCode
                  voucher={v}
                  config={config}
                  size={headerQrSize}
                  showLabel={true}
                  onClick={() => setInspectingPublicVoucher(v)}
                  className="shrink-0 cursor-pointer"
                />
              )}
          </div>
        </div>

        {/* Reference Line */}
        <div className="mb-3 flex justify-between items-end">
          <p className="text-[13px] font-black text-[#0f172a]">Hotel Voucher: {v.voucherNum}</p>
          {v.details?.bookingRef && (
            <p className="text-[11px] font-black text-blue-600 uppercase tracking-tight">
              Booking Ref: {v.details.bookingRef}
            </p>
          )}
        </div>

        {/* Details Grid */}
        <div className="mb-3">
          <div className="border-b border-slate-100 pb-3 mb-3">
            <div className="space-y-0.5">
              <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">PASSENGER NAME</p>
              <p className="text-[12px] font-black uppercase text-[#0f172a] leading-tight">
                {v.details?.paxName || 'N/A'}
              </p>
            </div>
          </div>
          {v.details?.items?.length > 0 ? (
            v.details.items.map((item: any, i: number) => (
              <div key={i} className={`grid grid-cols-2 gap-x-16 gap-y-2 pb-3 ${i > 0 ? 'mt-3 pt-3 border-t border-slate-100' : ''}`}>
                <div className="space-y-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between">
                      <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">HOTEL NAME</p>
                      {(item.confirmationNo || item.hotelConfirmationNo) && (
                        <span className="text-[9px] font-black text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 uppercase tracking-wider">
                          Conf #: {item.confirmationNo || item.hotelConfirmationNo}
                        </span>
                      )}
                    </div>
                    <p className="text-[14px] font-black uppercase text-[#0f172a] leading-tight">
                      {item.hotelName || 'N/A'}
                    </p>
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">CITY / COUNTRY</p>
                    <p className="text-[12px] font-black uppercase text-slate-700">
                      {item.city || 'N/A'} - {item.country?.toUpperCase() || 'SAUDI ARABIA'}
                    </p>
                  </div>
                </div>
                
                <div className="space-y-2">
                  <div className="flex justify-between w-full max-w-[280px]">
                    <div className="space-y-0.5">
                      <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">CHECK-IN</p>
                      <p className="text-[12px] font-black text-[#0f172a]">{formatDate(item.fromDate)}</p>
                      <p className="text-[7.5px] font-bold text-indigo-700">Between 4:00 PM to 06:00 PM</p>
                    </div>
                    <div className="space-y-0.5 text-right pr-6">
                      <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest text-right">CHECK-OUT</p>
                      <p className="text-[12px] font-black text-[#0f172a] text-right">{formatDate(item.toDate)}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-0.5">
                      <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">ROOM(S)</p>
                      <p className="text-[12px] font-black text-slate-700">{item.numRooms || 1}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">NIGHT(S)</p>
                      <p className="text-[12px] font-black text-slate-700">{resolveNights(item, v.details)}</p>
                    </div>
                  </div>
                </div>
              </div>
            ))
          ) : (
            <div className="grid grid-cols-2 gap-x-16 gap-y-2 border-b border-slate-100 pb-3">
              <div className="space-y-2">
                <div className="space-y-0.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">HOTEL NAME</p>
                    {(v.details?.confirmationNo || v.reference) && (
                      <span className="text-[9px] font-black text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 uppercase tracking-wider">
                        Conf #: {v.details?.confirmationNo || v.reference}
                      </span>
                    )}
                  </div>
                  <p className="text-[14px] font-black uppercase text-[#0f172a] leading-tight">
                    {v.details?.hotelName || 'N/A'}
                  </p>
                </div>
                <div className="space-y-0.5">
                  <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">CITY / COUNTRY</p>
                  <p className="text-[12px] font-black uppercase text-slate-700">
                    {v.details?.city || 'N/A'} - {v.details?.country?.toUpperCase() || 'SAUDI ARABIA'}
                  </p>
                </div>
              </div>
              
              <div className="space-y-2">
                <div className="flex justify-between w-full max-w-[280px]">
                  <div className="space-y-0.5">
                    <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">CHECK-IN</p>
                    <p className="text-[12px] font-black text-[#0f172a]">{fromDateStr}</p>
                    <p className="text-[7.5px] font-bold text-indigo-700">Between 4:00 PM to 06:00 PM</p>
                  </div>
                  <div className="space-y-0.5 text-right pr-6">
                    <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest text-right">CHECK-OUT</p>
                    <p className="text-[12px] font-black text-[#0f172a] text-right">{toDateStr}</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Lead Guest bar */}
        <div className="grid grid-cols-2 gap-x-16 pt-2 border-t border-slate-100 mb-3">
           <div className="space-y-0.5">
              <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">LEAD GUEST</p>
              <p className="text-[12px] font-black uppercase text-[#0f172a]">{v.details?.paxName || 'N/A'}</p>
           </div>
        </div>

        {/* Table */}
        <div className="mb-3">
          <table className="w-full border-collapse">
            <thead>
              <tr className="text-[8px] font-black uppercase tracking-widest text-white bg-[#0f172a]">
                <th className="py-1.5 px-3 text-left border-r border-slate-700">HOTEL / CITY</th>
                <th className="py-1.5 px-3 text-left border-r border-slate-700">CONF NO</th>
                <th className="py-1.5 px-3 text-left border-r border-slate-700">ROOM TYPE</th>
                <th className="py-1.5 px-3 text-left border-r border-slate-700">MEAL</th>
                <th className="py-1.5 px-3 text-left border-r border-slate-700">NO OF ROOMS</th>
                <th className="py-1.5 px-3 text-left border-r border-slate-700">NTS</th>
                <th className="py-1.5 px-3 text-left">NO OF PAX</th>
              </tr>
            </thead>
            <tbody className="text-[10px] font-bold text-slate-800">
              {v.details?.items?.length > 0 ? (
                v.details.items.map((item: any, i: number) => (
                  <tr key={i} className="bg-slate-50 border-b border-slate-200">
                    <td className="py-1.5 px-3 border-r border-slate-200 uppercase">{item.hotelName} ({item.city})</td>
                    <td className="py-1.5 px-3 border-r border-slate-200 font-black text-emerald-700 uppercase">
                      {item.confirmationNo || item.hotelConfirmationNo || v.details?.confirmationNo || v.reference || '-'}
                    </td>
                    <td className="py-1.5 px-3 border-r border-slate-200 uppercase">{item.roomType}</td>
                    <td className="py-1.5 px-3 border-r border-slate-200 uppercase">{formatMeals(item.meals)}</td>
                    <td className="py-1.5 px-3 border-r border-slate-200">{item.numRooms}</td>
                    <td className="py-1.5 px-3 border-r border-slate-200">{resolveNights(item, v.details)}</td>
                    <td className="py-1.5 px-3">{item.adults || 0}</td>
                  </tr>
                ))
              ) : (
                <tr className="bg-slate-50 border-b border-slate-200">
                  <td className="py-1.5 px-3 border-r border-slate-200 uppercase">{v.details?.hotelName} ({v.details?.city})</td>
                  <td className="py-1.5 px-3 border-r border-slate-200 font-black text-emerald-700 uppercase">
                    {v.details?.confirmationNo || v.reference || '-'}
                  </td>
                  <td className="py-1.5 px-3 border-r border-slate-200 uppercase">{v.details?.roomType || 'TRIPLE'}</td>
                  <td className="py-1.5 px-3 border-r border-slate-200 uppercase">{formatMeals(v.details?.meals)}</td>
                  <td className="py-1.5 px-3 border-r border-slate-200">{v.details?.numRooms || 1}</td>
                  <td className="py-1.5 px-3 border-r border-slate-200">{resolveNights(v.details) || 1}</td>
                  <td className="py-1.5 px-3">{v.details?.adults || 0}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Policies - Managed dynamically via Control Panel */}
        {config?.hotelPoliciesShow !== false && (
          <div className="mb-2">
            <h4 className="text-[11px] font-black text-[#0f172a] uppercase tracking-tighter mb-2 border-b border-slate-100 pb-1">Check-in/Check-out Timings & Policies</h4>
            <ul className="text-[9px] font-medium text-slate-600 space-y-1 leading-tight list-disc ml-4">
              {config?.hotelPoliciesText ? (
                config.hotelPoliciesText.split('\n').filter(line => line.trim() !== '').map((policyLine, idx) => (
                  <li key={idx}>{policyLine.trim()}</li>
                ))
              ) : (
                <>
                  <li>The standard check-in time is between 4:00 PM to 06:00 PM (16:00 to 18:00 hours) however this might vary from hotel to hotel.</li>
                  <li>Rooms may not be available for early check-in, unless especially required in advance. However, luggage may be deposited at the hotel reception and collected once the room is allotted.</li>
                  <li>Note that reservation may be canceled automatically after 18:00 hours if hotel is not informed about the approximate time of late arrivals.</li>
                  <li>The usual checkout time is at 12:00 hours however this might vary from hotel to hotel and with different destinations. Any late checkout may involve additional charges. Please check with the hotel reception in advance.</li>
                  <li>For any specific queries related to a particular hotel, kindly reach out to local support team for further assistance</li>
                </>
              )}
            </ul>
          </div>
        )}

        {/* Booking Notes - Updated narrative and locked to bottom */}
        <div className="mt-auto pt-2 pb-1 border-t border-slate-100">
          <div className="border border-slate-200 p-2.5 rounded-md bg-slate-50/50 flex items-center justify-between gap-4">
            <p className="text-[10px] font-medium text-slate-700 leading-tight italic">
              <span className="font-black text-[#0f172a] not-italic">Booking Notes:</span> Check your Reservation details carefully and inform us immediately. If you need any further clarification, please do not hesitate to contact us.
            </p>
          </div>
        </div>
      </div>
    );
  };

  const renderTransportVoucher = (v: Voucher) => {
    const branding = getBranding(v);
    return (
      <div ref={voucherRef} className="bg-white p-6 text-slate-900 font-inter min-h-[295mm] w-[210mm] flex flex-col box-border shadow-none">
        
        {/* Header - Dynamic Branding */}
        <div className="flex justify-between items-center gap-2 mb-2 pb-2 border-b border-slate-100">
          <div className="shrink-0 max-w-[140px]">
             {branding.logo ? (
               <img src={branding.logo} style={{ height: `${Math.min(config?.logoSize || 80, 74)}px` }} alt="logo" className="object-contain max-w-full" />
             ) : (
               <div className="font-black text-xl tracking-tighter text-[#0f172a]">{branding.name}</div>
             )}
          </div>
          <div className="text-center flex-1 min-w-0 px-2 transition-all">
            <h1 className="text-[21px] font-black text-[#0f172a] uppercase tracking-tighter leading-tight mb-0.5">Transport Voucher</h1>
            {branding.isCustom ? (
              <p className="text-[13px] font-bold uppercase tracking-wider text-blue-600">
                {branding.name}
              </p>
            ) : (
              config?.appSubtitle && config.appSubtitle !== 'Travel Solutions by Shuja Anwar' && (
                <p className="text-[13px] font-bold uppercase tracking-wider text-[#e11d48]">
                  {config.appSubtitle}
                </p>
              )
            )}
          </div>
          <div className="shrink-0 flex items-center justify-end gap-2.5 text-right">
             <div className="space-y-0.5">
                <p className="text-[9px] font-black text-slate-400 uppercase flex justify-end gap-2">
                  {branding.isCustom ? 'CONTACT' : 'CELL'}: <span className="text-[#0f172a] font-bold whitespace-nowrap">{branding.contact}</span>
                </p>
                {!branding.isCustom && config?.companyPhone && (
                  <p className="text-[9px] font-black text-slate-400 uppercase flex justify-end gap-2">
                    PHONE: <span className="text-[#0f172a] font-bold whitespace-nowrap">{config.companyPhone}</span>
                  </p>
                )}
             </div>
             {showVoucherQR && (
               <VoucherQRCode 
                 voucher={v} 
                 config={config} 
                 size={headerQrSize} 
                 showLabel={true} 
                 onClick={() => setInspectingPublicVoucher(v)} 
                 className="shrink-0 cursor-pointer" 
               />
             )}
          </div>
        </div>

        {/* Reference Line */}
        <div className="mb-3 flex justify-between items-end">
          <p className="text-[13px] font-black text-[#0f172a]">Voucher No: {v.voucherNum}</p>
          <p className="text-[11px] font-black text-slate-500 uppercase tracking-tight">
            Date: {formatDate(v.date)}
          </p>
        </div>

        {/* Details Grid */}
        <div className="grid grid-cols-2 gap-x-16 gap-y-2 mb-3 border-b border-slate-100 pb-3">
          <div className="space-y-2">
            <div className="space-y-0.5">
              <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">CUSTOMER NAME</p>
              <p className="text-[14px] font-black uppercase text-[#0f172a] leading-tight">
                {accounts.find(a => a.id === v.customerId)?.name || 'N/A'}
              </p>
            </div>
            <div className="space-y-0.5">
              <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">PASSENGER NAME</p>
              <p className="text-[12px] font-black uppercase text-slate-700">
                {v.details?.paxName || 'N/A'}
              </p>
            </div>
          </div>
          
          <div className="space-y-2">
            <div className="space-y-0.5">
              <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">REFERENCE / PNR</p>
              <p className="text-[12px] font-black text-[#0f172a]">{v.reference || 'N/A'}</p>
            </div>
            {showBookingAmounts && (
              <div className="space-y-0.5">
                <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">CURRENCY / ROE</p>
                <p className="text-[12px] font-black text-slate-700">
                  {v.currency} @ {v.roe || 1}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Driver Details Card (if provided) */}
        {(v.details?.driverName || v.details?.driverContact) && (
          <div className="mb-3 py-2 px-3.5 bg-indigo-50/80 border border-indigo-200 rounded-xl flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="text-base">🪪</span>
              <div>
                <span className="text-[8px] font-black text-indigo-500 uppercase tracking-widest block">ASSIGNED DRIVER</span>
                <span className="text-[12px] font-black text-[#0f172a] uppercase">{v.details.driverName || 'DRIVER ASSIGNED'}</span>
              </div>
            </div>
            {v.details.driverContact && (
              <div className="text-right">
                <span className="text-[8px] font-black text-indigo-500 uppercase tracking-widest block">DRIVER MOBILE / CONTACT</span>
                <span className="text-[12px] font-black text-indigo-700 font-mono tracking-wide">{v.details.driverContact}</span>
              </div>
            )}
          </div>
        )}

        {/* Flight & Travel Tracking Details */}
        {(v.details?.flightNum || v.details?.departureFrom || v.details?.arrivalTo || v.details?.departureDate || v.details?.arrivalDate || v.details?.departureTime || v.details?.arrivalTime) && (
          <div className="mb-4 relative border-2 border-dashed border-slate-200 rounded-xl bg-slate-50/50 py-3.5 px-4 overflow-hidden flex items-stretch">
            {/* Ticket Left Notch */}
            <div className="absolute -left-3.5 top-1/2 -translate-y-1/2 w-6 h-6 bg-white border-r-2 border-dashed border-slate-200 rounded-full z-10" />
            {/* Ticket Right Notch */}
            <div className="absolute -right-3.5 top-1/2 -translate-y-1/2 w-6 h-6 bg-white border-l-2 border-dashed border-slate-200 rounded-full z-10" />
            
            <div className="w-full grid grid-cols-4 gap-2 px-3 items-center divide-x divide-dashed divide-slate-200">
              {/* Flight Info */}
              <div className="flex flex-col justify-center space-y-0.5 pl-1">
                <span className="text-[7.5px] font-black text-slate-400 tracking-widest uppercase">FLIGHT NUM</span>
                <span className="text-[12px] font-black text-indigo-700 tracking-wide uppercase flex items-center gap-1">
                  <span className="text-[10px]">✈️</span> {v.details.flightNum || 'N/A'}
                </span>
              </div>
              
              {/* Route */}
              <div className="flex flex-col justify-center space-y-0.5 pl-4">
                <span className="text-[7.5px] font-black text-slate-400 tracking-widest uppercase">ROUTE / SECTOR (DEP → ARR)</span>
                <span className="text-[12px] font-black text-[#0f172a] uppercase tracking-wide">
                  {v.details.departureFrom || 'N/A'} <span className="text-indigo-500 font-medium">→</span> {v.details.arrivalTo || 'N/A'}
                </span>
              </div>
              
              {/* Dates */}
              <div className="flex flex-col justify-center space-y-0.5 pl-4">
                <span className="text-[7.5px] font-black text-slate-400 tracking-widest uppercase">TRAVEL DATES (DEP - ARR)</span>
                <span className="text-[11px] font-bold text-slate-800 tracking-tight">
                  {v.details.departureDate ? formatDateLong(v.details.departureDate) : 'N/A'}
                  {v.details.arrivalDate ? ` - ${formatDateLong(v.details.arrivalDate)}` : ''}
                </span>
              </div>
              
              {/* Times */}
              <div className="flex flex-col justify-center space-y-0.5 pl-4">
                <span className="text-[7.5px] font-black text-slate-400 tracking-widest uppercase">DEP / ARR TIME</span>
                <span className="text-[11px] font-black text-slate-700 tracking-tight">
                  {v.details.departureTime || 'N/A'} {v.details.arrivalTime ? ` - ${v.details.arrivalTime}` : ''}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Table */}
        <div className="mb-3 flex-1">
          <table className="w-full border-collapse">
            <thead>
              <tr className="text-[8px] font-black uppercase tracking-widest text-white bg-[#0f172a]">
                <th className="py-1.5 px-3 text-left border-r border-slate-700 w-12">#</th>
                <th className="py-1.5 px-3 text-left border-r border-slate-700">SECTOR / ROUTE</th>
                <th className={`py-1.5 px-3 text-left ${showBookingAmounts ? 'border-r border-slate-700' : ''}`}>VEHICLE TYPE</th>
                {showBookingAmounts && (
                  <>
                    <th className="py-1.5 px-3 text-right border-r border-slate-700">RATE ({v.currency})</th>
                    <th className="py-1.5 px-3 text-right">AMOUNT (PKR)</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="text-[10px] font-bold text-slate-800">
              {v.details?.items?.map((item: any, i: number) => (
                <tr key={i} className="bg-white border-b border-slate-200">
                  <td className="py-1.5 px-3 border-r border-slate-200">{i + 1}</td>
                  <td className="py-1.5 px-3 border-r border-slate-200 uppercase">
                    {item.isMultiSector && item.subSectors?.length > 0 ? (
                      <div className="space-y-1 py-1">
                        {item.subSectors.map((sub: any, si: number) => (
                          <div key={si} className="border-b border-slate-100 last:border-0 pb-1">
                            <span className="font-black text-blue-600">{sub.route}</span>
                            <span className="text-indigo-700 font-black ml-2 text-[10px]">📅 {sub.date ? new Date(sub.date).toLocaleDateString('en-GB').replace(/\//g, '-') : ''}</span>
                            {sub.note && <span className="block text-[9.5px] font-bold text-slate-700 mt-0.5">{sub.note}</span>}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="py-1">
                        <span className="font-black text-slate-900">{item.sector === 'CUSTOM' ? item.customLabel : item.sector}</span>
                        {item.date && (
                          <span className="text-indigo-700 font-black ml-2 text-[10px]">📅 MOVEMENT: {new Date(item.date).toLocaleDateString('en-GB').replace(/\//g, '-')}</span>
                        )}
                        {item.note && <span className="block text-[9.5px] font-bold text-slate-700 mt-0.5">{item.note}</span>}
                      </div>
                    )}
                  </td>
                  <td className={`py-1.5 px-3 uppercase ${showBookingAmounts ? 'border-r border-slate-200' : ''}`}>{item.vehicle}</td>
                  {showBookingAmounts && (
                    <>
                      <td className="py-1.5 px-3 border-r border-slate-200 text-right">{Number(item.rate).toLocaleString()}</td>
                      <td className="py-1.5 px-3 text-right">
                        {(Number(item.rate) * (v.currency === Currency.SAR ? v.roe : 1)).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
            {showBookingAmounts && (
              <tfoot>
                <tr className="bg-slate-50 font-black text-[11px]">
                  <td colSpan={4} className="py-2 px-3 text-right uppercase tracking-widest">Grand Total:</td>
                  <td className="py-2 px-3 text-right text-blue-600">
                    PKR {v.totalAmountPKR.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Remarks Section */}
        <div className="mb-3">
          <div className="p-2.5 border border-slate-200 rounded-lg bg-slate-50/50 min-h-[56px]">
            <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest mb-1">REMARKS / INSTRUCTIONS</p>
            <p className="text-[10px] font-medium text-slate-700 leading-tight whitespace-pre-wrap">
              {v.description || 'Confirmed transport transfer service. Please present this voucher upon vehicle arrival.'}
            </p>
          </div>
        </div>

        {/* Signatures */}
        <div className="mt-auto pt-3 pb-2">
          <div className="flex justify-between items-end">
            <div className="text-center">
              <div className="w-40 border-t border-slate-900 pt-1 font-black text-[9px] uppercase tracking-widest">
                Prepared By
              </div>
            </div>
            <div className="text-center">
              <div className="w-40 border-t border-slate-900 pt-1 font-black text-[9px] uppercase tracking-widest">
                Customer Signature
              </div>
            </div>
            <div className="text-center">
              <div className="w-40 border-t border-slate-900 pt-1 font-black text-[9px] uppercase tracking-widest">
                Authorized Stamp
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderVisaVoucher = (v: Voucher) => {
    const branding = getBranding(v);
    return (
      <div ref={voucherRef} className="bg-white p-6 text-slate-900 font-inter min-h-[295mm] w-[210mm] flex flex-col box-border shadow-none">
        
        {/* Header - Dynamic Branding */}
        <div className="flex justify-between items-center gap-2 mb-2 pb-2 border-b border-slate-100">
          <div className="shrink-0 max-w-[140px]">
             {branding.logo ? (
               <img src={branding.logo} style={{ height: `${Math.min(config?.logoSize || 80, 74)}px` }} alt="logo" className="object-contain max-w-full" />
             ) : (
               <div className="font-black text-xl tracking-tighter text-[#0f172a]">{branding.name}</div>
             )}
          </div>
          <div className="text-center flex-1 min-w-0 px-2 transition-all">
            <h1 className="text-[21px] font-black text-[#0f172a] uppercase tracking-tighter leading-tight mb-0.5">Visa Voucher</h1>
            {branding.isCustom ? (
              <p className="text-[13px] font-bold uppercase tracking-wider text-blue-600">
                {branding.name}
              </p>
            ) : (
              config?.appSubtitle && config.appSubtitle !== 'Travel Solutions by Shuja Anwar' && (
                <p className="text-[13px] font-bold uppercase tracking-wider text-[#e11d48]">
                  {config.appSubtitle}
                </p>
              )
            )}
          </div>
          <div className="shrink-0 flex items-center justify-end gap-2.5 text-right">
             <div className="space-y-0.5">
                <p className="text-[9px] font-black text-slate-400 uppercase flex justify-end gap-2">
                  {branding.isCustom ? 'CONTACT' : 'CELL'}: <span className="text-[#0f172a] font-bold whitespace-nowrap">{branding.contact}</span>
                </p>
                {!branding.isCustom && config?.companyPhone && (
                  <p className="text-[9px] font-black text-slate-400 uppercase flex justify-end gap-2">
                    PHONE: <span className="text-[#0f172a] font-bold whitespace-nowrap">{config.companyPhone}</span>
                  </p>
                )}
             </div>
             {showVoucherQR && (
               <VoucherQRCode 
                 voucher={v} 
                 config={config} 
                 size={headerQrSize} 
                 showLabel={true} 
                 onClick={() => setInspectingPublicVoucher(v)} 
                 className="shrink-0 cursor-pointer" 
               />
             )}
          </div>
        </div>

        {/* Reference Line */}
        <div className="mb-3 flex justify-between items-end">
          <p className="text-[13px] font-black text-[#0f172a]">Voucher No: {v.voucherNum}</p>
          {v.details?.sendToEmbassy && (
            <span className="px-2.5 py-1 bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-black uppercase rounded-lg tracking-wider animate-pulse flex items-center gap-1">
              <span>🏛️</span> Send to Embassy
            </span>
          )}
          <p className="text-[11px] font-black text-slate-500 uppercase tracking-tight">
            Date: {formatDate(v.date)}
          </p>
        </div>

        {/* Details Grid */}
        <div className="grid grid-cols-2 gap-x-16 gap-y-2 mb-3 border-b border-slate-100 pb-3">
          <div className="space-y-2">
            <div className="space-y-0.5">
              <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">CUSTOMER NAME</p>
              <p className="text-[14px] font-black uppercase text-[#0f172a] leading-tight">
                {accounts.find(a => a.id === v.customerId)?.name || 'N/A'}
              </p>
            </div>
          </div>
          
          <div className="space-y-2">
            <div className="space-y-0.5">
              <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">REFERENCE / PNR</p>
              <p className="text-[12px] font-black text-[#0f172a]">{v.reference || 'N/A'}</p>
            </div>
            {showBookingAmounts && (
              <div className="space-y-0.5">
                <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">CURRENCY / ROE</p>
                <p className="text-[12px] font-black text-slate-700">
                  {v.currency} @ {v.roe || 1}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="mb-3 flex-1">
          <table className="w-full border-collapse">
            <thead>
              <tr className="text-[8px] font-black uppercase tracking-widest text-white bg-[#0f172a]">
                <th className="py-1.5 px-3 text-left border-r border-slate-700">#</th>
                <th className="py-1.5 px-3 text-left border-r border-slate-700">PAX NAME</th>
                <th className="py-1.5 px-3 text-left border-r border-slate-700">PASSPORT NO</th>
                <th className={`py-1.5 px-3 text-center ${showBookingAmounts ? 'border-r border-slate-700' : ''}`}>QTY</th>
                {showBookingAmounts && (
                  <>
                    <th className="py-1.5 px-3 text-right border-r border-slate-700">RATE ({v.currency})</th>
                    <th className="py-1.5 px-3 text-right">AMOUNT (PKR)</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="text-[10px] font-bold text-slate-800">
              {v.details?.items?.map((item: any, i: number) => (
                <React.Fragment key={i}>
                  <tr className="bg-white border-b border-slate-200">
                    <td className="py-1.5 px-3 border-r border-slate-200">{i + 1}</td>
                    <td className="py-1.5 px-3 border-r border-slate-200 uppercase">{item.paxName || 'N/A'}</td>
                    <td className="py-1.5 px-3 border-r border-slate-200 uppercase">{item.passportNumber || 'N/A'}</td>
                    <td className={`py-1.5 px-3 text-center ${showBookingAmounts ? 'border-r border-slate-200' : ''}`}>{item.quantity}</td>
                    {showBookingAmounts && (
                      <>
                        <td className="py-1.5 px-3 border-r border-slate-200 text-right">{Number(item.rate).toLocaleString()}</td>
                        <td className="py-1.5 px-3 text-right">
                          {(Number(item.quantity) * Number(item.rate) * (v.currency === Currency.SAR ? v.roe : 1)).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </td>
                      </>
                    )}
                  </tr>
                  {(item.checkInDate || item.checkOutDate) && (
                    <tr className="bg-slate-50/50 text-[9px] text-slate-500 border-b border-slate-200">
                      <td colSpan={showBookingAmounts ? 6 : 4} className="py-1 px-3">
                        <div className="flex flex-wrap gap-x-6 gap-y-1">
                          {item.checkInDate && (
                            <div>
                              <span className="font-bold text-slate-400 uppercase tracking-wide">Check-in:</span>{' '}
                              <span className="font-black text-slate-700">{formatDate(item.checkInDate)}</span>
                              {item.ksaArrivalTime && (
                                <span className="ml-1 text-slate-600 font-bold">({item.ksaArrivalTime})</span>
                              )}
                            </div>
                          )}
                          {item.checkOutDate && (
                            <div>
                              <span className="font-bold text-slate-400 uppercase tracking-wide">Check-out:</span>{' '}
                              <span className="font-black text-slate-700">{formatDate(item.checkOutDate)}</span>
                            </div>
                          )}
                          {(item.checkInDate && item.checkOutDate) && (
                            <div>
                              <span className="font-bold text-slate-400 uppercase tracking-wide">Stay Days:</span>{' '}
                              <span className="font-black text-indigo-700">
                                {Math.ceil((new Date(item.checkOutDate).getTime() - new Date(item.checkInDate).getTime()) / (1000 * 60 * 60 * 24))} Days
                              </span>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
            {showBookingAmounts && (
              <tfoot>
                <tr className="bg-slate-50 font-black text-[11px]">
                  <td colSpan={5} className="py-2 px-3 text-right uppercase tracking-widest">Grand Total:</td>
                  <td className="py-2 px-3 text-right text-blue-600">
                    PKR {v.totalAmountPKR.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Remarks Section */}
        <div className="mb-3">
          <div className="p-2.5 border border-slate-200 rounded-lg bg-slate-50/50 min-h-[56px]">
            <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest mb-1">REMARKS / INSTRUCTIONS</p>
            <p className="text-[10px] font-medium text-slate-700 leading-tight whitespace-pre-wrap">
              {v.description || 'Confirmed visa processing service.'}
            </p>
          </div>
        </div>

        {/* Signatures */}
        <div className="mt-auto pt-3 pb-2">
          <div className="flex justify-between items-end">
            <div className="text-center">
              <div className="w-40 border-t border-slate-900 pt-1 font-black text-[9px] uppercase tracking-widest">
                Prepared By
              </div>
            </div>
            <div className="text-center">
              <div className="w-40 border-t border-slate-900 pt-1 font-black text-[9px] uppercase tracking-widest">
                Customer Signature
              </div>
            </div>
            <div className="text-center">
              <div className="w-40 border-t border-slate-900 pt-1 font-black text-[9px] uppercase tracking-widest">
                Authorized Stamp
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderTicketVoucher = (v: Voucher) => {
    const branding = getBranding(v);
    const customerAccount = accounts.find(a => a.id === v.customerId);
    const details = v.details || {};
    const ticketItems = details.ticketItems && details.ticketItems.length > 0 ? details.ticketItems : [
      {
        paxName: details.paxName || 'N/A',
        passportNumber: details.passportNumber || 'N/A',
        airline: details.airline || 'N/A',
        sector: details.sector || 'N/A',
        reference: v.reference || details.reference || 'N/A',
        rate: details.unitRate || details.amount || (v.totalAmountPKR / (v.roe || 1))
      }
    ];

    return (
      <div ref={voucherRef} className="bg-white p-6 text-slate-900 font-inter min-h-[295mm] w-[210mm] flex flex-col box-border shadow-none">
        {/* Header - Dynamic Branding */}
        <div className="flex justify-between items-center gap-2 mb-2 pb-2 border-b border-slate-100">
          <div className="shrink-0 max-w-[140px]">
             {branding.logo ? (
               <img src={branding.logo} style={{ height: `${Math.min(config?.logoSize || 80, 74)}px` }} alt="logo" className="object-contain max-w-full" />
             ) : (
               <div className="font-black text-xl tracking-tighter text-[#0f172a]">{branding.name}</div>
             )}
          </div>
          <div className="text-center flex-1 min-w-0 px-2 transition-all">
            <h1 className="text-[21px] font-black text-[#0f172a] uppercase tracking-tighter leading-tight mb-0.5">Air Ticket Voucher</h1>
            {branding.isCustom ? (
              <p className="text-[13px] font-bold uppercase tracking-wider text-blue-600">
                {branding.name}
              </p>
            ) : (
              config?.appSubtitle && config.appSubtitle !== 'Travel Solutions by Shuja Anwar' && (
                <p className="text-[13px] font-bold uppercase tracking-wider text-[#e11d48]">
                  {config.appSubtitle}
                </p>
              )
            )}
          </div>
          <div className="shrink-0 flex items-center justify-end gap-2.5 text-right">
             <div className="space-y-0.5">
                <p className="text-[9px] font-black text-slate-400 uppercase flex justify-end gap-2">
                  {branding.isCustom ? 'CONTACT' : 'CELL'}: <span className="text-[#0f172a] font-bold whitespace-nowrap">{branding.contact}</span>
                </p>
                {!branding.isCustom && config?.companyPhone && (
                  <p className="text-[9px] font-black text-slate-400 uppercase flex justify-end gap-2">
                    PHONE: <span className="text-[#0f172a] font-bold whitespace-nowrap">{config.companyPhone}</span>
                  </p>
                )}
             </div>
             {showVoucherQR && (
               <VoucherQRCode 
                 voucher={v} 
                 config={config} 
                 size={headerQrSize} 
                 showLabel={true} 
                 onClick={() => setInspectingPublicVoucher(v)} 
                 className="shrink-0 cursor-pointer" 
               />
             )}
          </div>
        </div>

        {/* Reference Line */}
        <div className="mb-3 flex justify-between items-end">
          <p className="text-[13px] font-black text-[#0f172a]">Ticket Voucher No: {v.voucherNum}</p>
          <p className="text-[11px] font-black text-slate-500 uppercase tracking-tight">
            Date: {formatDate(v.date)}
          </p>
        </div>

        {/* Details Grid */}
        <div className="grid grid-cols-2 gap-x-16 gap-y-2 mb-3 border-b border-slate-100 pb-3">
          <div className="space-y-2">
            <div className="space-y-0.5">
              <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">CUSTOMER / ACCOUNT</p>
              <p className="text-[14px] font-black uppercase text-[#0f172a] leading-tight">
                {customerAccount?.companyName || customerAccount?.name || 'N/A'}
              </p>
            </div>
            <div className="space-y-0.5">
              <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">PRIMARY PASSENGER</p>
              <p className="text-[12px] font-black uppercase text-slate-700">
                {details.paxName || 'N/A'}
              </p>
            </div>
          </div>
          
          <div className="space-y-2">
            <div className="space-y-0.5">
              <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">PNR / E-TICKET REF</p>
              <p className="text-[12px] font-black text-[#0f172a] font-mono">{v.reference || details.reference || 'N/A'}</p>
            </div>
            {details.passportNumber && (
              <div className="space-y-0.5">
                <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">PASSPORT NUMBER</p>
                <p className="text-[12px] font-black text-slate-700 font-mono">
                  {details.passportNumber}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Flight & Travel Sector Banner */}
        <div className="mb-4 relative border-2 border-dashed border-slate-200 rounded-xl bg-slate-50/50 py-3.5 px-4 overflow-hidden flex items-stretch">
          <div className="absolute -left-3.5 top-1/2 -translate-y-1/2 w-6 h-6 bg-white border-r-2 border-dashed border-slate-200 rounded-full z-10" />
          <div className="absolute -right-3.5 top-1/2 -translate-y-1/2 w-6 h-6 bg-white border-l-2 border-dashed border-slate-200 rounded-full z-10" />
          
          <div className="w-full grid grid-cols-4 gap-2 px-3 items-center divide-x divide-dashed divide-slate-200">
            <div className="flex flex-col justify-center space-y-0.5 pl-1">
              <span className="text-[7.5px] font-black text-slate-400 tracking-widest uppercase">AIRLINE</span>
              <span className="text-[12px] font-black text-indigo-700 tracking-wide uppercase flex items-center gap-1">
                <span>✈️</span> {details.airline || 'Commercial Airline'}
              </span>
            </div>
            <div className="flex flex-col justify-center space-y-0.5 pl-4">
              <span className="text-[7.5px] font-black text-slate-400 tracking-widest uppercase">SECTOR / ROUTE</span>
              <span className="text-[12px] font-black text-[#0f172a] uppercase tracking-wide">
                {details.sector || 'N/A'}
              </span>
            </div>
            <div className="flex flex-col justify-center space-y-0.5 pl-4">
              <span className="text-[7.5px] font-black text-slate-400 tracking-widest uppercase">PNR / BOOKING REF</span>
              <span className="text-[12px] font-black text-blue-600 font-mono">
                {v.reference || details.reference || 'CONFIRMED'}
              </span>
            </div>
            <div className="flex flex-col justify-center space-y-0.5 pl-4">
              <span className="text-[7.5px] font-black text-slate-400 tracking-widest uppercase">FLIGHT STATUS</span>
              <span className="text-[11px] font-black text-emerald-700 uppercase tracking-tight">
                Confirmed Ticket
              </span>
            </div>
          </div>
        </div>

        {/* Ticket Items Table */}
        <div className="mb-3 flex-1">
          <table className="w-full border-collapse">
            <thead>
              <tr className="text-[8px] font-black uppercase tracking-widest text-white bg-[#0f172a]">
                <th className="py-1.5 px-3 text-left border-r border-slate-700 w-10">#</th>
                <th className="py-1.5 px-3 text-left border-r border-slate-700">PASSENGER NAME</th>
                <th className="py-1.5 px-3 text-left border-r border-slate-700">PASSPORT #</th>
                <th className="py-1.5 px-3 text-center border-r border-slate-700">AIRLINE</th>
                <th className="py-1.5 px-3 text-center border-r border-slate-700">SECTOR</th>
                <th className={`py-1.5 px-3 text-center ${showBookingAmounts ? 'border-r border-slate-700' : ''}`}>PNR / TICKET</th>
                {showBookingAmounts && (
                  <th className="py-1.5 px-3 text-right">AMOUNT ({v.currency})</th>
                )}
              </tr>
            </thead>
            <tbody className="text-[9px] font-bold text-slate-800">
              {ticketItems.map((item: any, i: number) => (
                <tr key={i} className="border border-slate-200 border-t-0 hover:bg-slate-50/50">
                  <td className="py-2 px-3 border-r border-slate-200 font-mono text-slate-400">{i + 1}</td>
                  <td className="py-2 px-3 border-r border-slate-200 uppercase font-black">{item.paxName || details.paxName || 'N/A'}</td>
                  <td className="py-2 px-3 border-r border-slate-200 uppercase font-mono">{item.passportNumber || details.passportNumber || 'N/A'}</td>
                  <td className="py-2 px-3 text-center border-r border-slate-200 uppercase">{item.airline || details.airline || 'N/A'}</td>
                  <td className="py-2 px-3 text-center border-r border-slate-200 uppercase">{item.sector || details.sector || 'N/A'}</td>
                  <td className={`py-2 px-3 text-center uppercase font-mono text-blue-700 font-black ${showBookingAmounts ? 'border-r border-slate-200' : ''}`}>{item.reference || v.reference || details.reference || 'N/A'}</td>
                  {showBookingAmounts && (
                    <td className="py-2 px-3 text-right font-black text-slate-900">{Number(item.rate || 0).toLocaleString()}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Footer Policies */}
        <div className="mt-auto pt-2 border-t border-slate-100">
          <div className="border border-slate-200 p-2.5 rounded-md bg-slate-50/50">
            <p className="text-[9px] font-medium text-slate-700 leading-tight">
              <span className="font-black text-[#0f172a]">Important Notice:</span> Please report to the airport at least 3-4 hours prior to departure for international flights. Ensure passport validity of at least 6 months and valid visas. Reconfirm flight timings 24 hours before travel.
            </p>
          </div>
          <div className="flex justify-between items-end mt-4 pt-2">
            <div className="text-[8px] text-slate-400 uppercase font-bold">
              Issued: {new Date(v.date).toLocaleDateString()} | System Verified Electronic Voucher
            </div>
            <div className="w-40 border-t border-slate-900 pt-1 text-center font-black text-[9px] uppercase tracking-widest">
              Authorized Signature
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderInspectorContent = () => {
    if (!viewingVoucher) return null;
    
    // For Receipt and Payment Vouchers, always show the financial view
    if (viewingVoucher.type === VoucherType.RECEIPT || viewingVoucher.type === VoucherType.PAYMENT) {
      return renderOfficialInvoice(viewingVoucher);
    }

    if (viewingVoucher.type === VoucherType.PACKAGE) {
      return renderPackageVoucher(viewingVoucher);
    }

    switch (inspectorView) {
      case 'OFFICIAL': return renderOfficialInvoice(viewingVoucher);
      case 'PKR': return renderConfirmationLetter(viewingVoucher);
      case 'SAR': return renderSARQuotation(viewingVoucher);
      case 'SERVICE': 
        if (viewingVoucher.type === VoucherType.TRANSPORT) return renderTransportVoucher(viewingVoucher);
        if (viewingVoucher.type === VoucherType.VISA) return renderVisaVoucher(viewingVoucher);
        if (viewingVoucher.type === VoucherType.TICKET) return renderTicketVoucher(viewingVoucher);
        if (viewingVoucher.type === VoucherType.ALL_IN_ONE) return renderAllInOneVoucher(viewingVoucher);
        return renderServiceVoucher(viewingVoucher);
      default: return renderOfficialInvoice(viewingVoucher);
    }
  };

  const renderAllInOneVoucher = (v: Voucher) => {
    const details = v.details || {};
    const customer = accounts.find(a => a.id === v.customerId);
    
    // White-label branding logic
    const branding = {
      logo: customer?.logoUrl || config?.companyLogo,
      name: customer?.companyName || customer?.name || config?.companyName || 'ENTERPRISE',
      contact: customer?.contactNumber || customer?.cell || config?.companyCell || '0334 3666777',
      isCustom: !!(customer?.logoUrl || customer?.companyName || customer?.contactNumber)
    };

    return (
      <div ref={voucherRef} className="bg-white p-6 text-[#0f172a] font-inter min-h-[295mm] w-[210mm] flex flex-col box-border shadow-none">
        
        {/* Header - Dynamic Branding */}
        <div className="flex justify-between items-center gap-2 mb-2 pb-2 border-b border-slate-100">
          <div className="shrink-0 max-w-[140px]">
             {branding.logo ? (
               <img src={branding.logo} style={{ height: `${Math.min(config?.logoSize || 80, 74)}px` }} alt="logo" className="object-contain max-w-full" />
             ) : (
               <div className="font-black text-xl tracking-tighter text-[#0f172a]">{branding.name}</div>
             )}
          </div>
          <div className="text-center flex-1 min-w-0 px-2 transition-all">
            <h1 className="text-[21px] font-black text-[#0f172a] uppercase tracking-tighter leading-tight mb-0.5">Unified Service Voucher</h1>
            {branding.isCustom ? (
              <p className="text-[13px] font-bold uppercase tracking-wider text-blue-600">
                {branding.name}
              </p>
            ) : (
              config?.appSubtitle && config.appSubtitle !== 'Travel Solutions by Shuja Anwar' && (
                <p className="text-[13px] font-bold uppercase tracking-wider text-[#e11d48]">
                  {config.appSubtitle}
                </p>
              )
            )}
          </div>
          <div className="shrink-0 flex items-center justify-end gap-2.5 text-right">
             <div className="space-y-0.5">
                <p className="text-[9px] font-black text-slate-400 uppercase flex justify-end gap-2 text-right">
                  {branding.isCustom ? 'CONTACT' : 'CELL'}: <span className="text-[#0f172a] font-bold whitespace-nowrap">{branding.contact}</span>
                </p>
                {!branding.isCustom && config?.companyPhone && (
                  <p className="text-[9px] font-black text-slate-400 uppercase flex justify-end gap-2 text-right">
                    PHONE: <span className="text-[#0f172a] font-bold whitespace-nowrap">{config.companyPhone}</span>
                  </p>
                )}
             </div>
             {showVoucherQR && (
               <VoucherQRCode 
                 voucher={v} 
                 config={config} 
                 size={headerQrSize} 
                 showLabel={true} 
                 onClick={() => setInspectingPublicVoucher(v)} 
                 className="shrink-0 cursor-pointer" 
               />
             )}
          </div>
        </div>

        {/* Reference Line */}
        <div className="mb-3 flex justify-between items-end">
          <p className="text-[13px] font-black text-[#0f172a]">Voucher Number: {v.voucherNum}</p>
          <div className="text-right">
            <p className="text-[11px] font-black text-slate-500 uppercase tracking-tight">
              Date: {formatDate(v.date)}
            </p>
          </div>
        </div>

        {/* Guest Details bar */}
        <div className="py-2 border-y border-slate-100 mb-3">
           <div className="space-y-0.5">
              <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">PASSENGER NAME</p>
              <p className="text-[12px] font-black uppercase text-[#0f172a]">{details.paxName || 'N/A'}</p>
           </div>
        </div>

        {/* Main Content Area */}
        <div className="flex-1 space-y-4">
          
          {/* SECTION 1: HOTEL ACCOMMODATIONS (First as requested) */}
          {(details.hotelItems?.length > 0) && (
            <div className="space-y-2">
               <h3 className="text-[10px] font-black bg-[#0f172a] text-white px-3 py-1 uppercase tracking-widest rounded-sm mb-2">1. Hotel Accommodations</h3>
               
               {/* Properties Header Display (Like Sample) */}
               <div className="grid grid-cols-1 gap-4 mb-3">
                 {details.hotelItems.map((item: any, i: number) => (
                   <div key={i} className="grid grid-cols-2 gap-x-16 gap-y-2 border-b border-slate-50 pb-2">
                     <div className="space-y-2">
                       <div className="space-y-0.5">
                         <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">HOTEL NAME</p>
                         <p className="text-[13px] font-black uppercase text-[#0f172a] leading-tight">{item.hotelName || 'N/A'}</p>
                       </div>
                       <div className="space-y-0.5">
                         <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">CITY / COUNTRY</p>
                         <p className="text-[11px] font-black uppercase text-slate-700">{item.city || 'N/A'} - {item.country || 'SAUDI ARABIA'}</p>
                       </div>
                     </div>
                     <div className="space-y-2 text-right">
                       <div className="space-y-0.5">
                         </div>
                         <div className="flex justify-between w-full pl-8 max-w-[280px] ml-auto">
                           <div className="space-y-0.5 text-left">
                             <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">CHECK-IN</p>
                             <p className="text-[11px] font-black text-[#0f172a]">{formatDateLong(item.fromDate)}</p>
                           </div>
                           <div className="space-y-0.5 text-right">
                             <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest text-right">CHECK-OUT</p>
                             <p className="text-[11px] font-black text-[#0f172a] text-right">{formatDateLong(item.toDate)}</p>
                           </div>
                         </div>
                         <div className="space-y-0.5 hidden">
                         <p className="text-[11px] font-black text-[#0f172a] text-right">
                           {formatDateLong(item.fromDate)} &nbsp; &nbsp; &mdash; &nbsp; &nbsp; {formatDateLong(item.toDate)}
                         </p>
                       </div>
                       <div className="grid grid-cols-2 gap-4">
                         <div className="space-y-0.5 text-right">
                           <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">ROOM(S)</p>
                           <p className="text-[11px] font-black text-slate-700">{item.numRooms}</p>
                         </div>
                         <div className="space-y-0.5 text-right">
                           <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">NIGHT(S)</p>
                           <p className="text-[11px] font-black text-slate-700">{resolveNights(item)}</p>
                         </div>
                       </div>
                     </div>
                   </div>
                 ))}
               </div>

               {/* Hotel Summary Table */}
               <table className="w-full border-collapse">
                 <thead>
                   <tr className="text-[8px] font-black uppercase tracking-widest text-white bg-[#0f172a]">
                     <th className="py-1 px-2 text-left border-r border-slate-700">HOTEL / CITY</th>
                     <th className="py-1 px-2 text-left border-r border-slate-700">ROOM TYPE</th>
                     <th className="py-1 px-2 text-left border-r border-slate-700">MEAL</th>
                     <th className="py-1 px-2 text-center border-r border-slate-700">NO OF ROOMS</th>
                     <th className="py-1 px-2 text-center border-r border-slate-700">NTS</th>
                     <th className="py-1 px-2 text-right">AMOUNT ({v.currency})</th>
                   </tr>
                 </thead>
                 <tbody className="text-[9px] font-bold text-slate-800">
                   {details.hotelItems.map((item: any, i: number) => (
                     <tr key={i} className="bg-slate-50 border-b border-slate-200">
                       <td className="py-1 px-2 border-r border-slate-200 uppercase">{item.hotelName} ({item.city})</td>
                       <td className="py-1 px-2 border-r border-slate-200 uppercase">{item.roomType}</td>
                       <td className="py-1 px-2 border-r border-slate-200 uppercase">{formatMeals(item.meals)}</td>
                       <td className="py-1 px-2 border-r border-slate-200 text-center">{item.numRooms}</td>
                       <td className="py-1 px-2 border-r border-slate-200 text-center">{resolveNights(item)}</td>
                       <td className="py-1 px-2 text-right">{(Number(item.unitRate) * Number(item.numRooms) * resolveNights(item)).toLocaleString()}</td>
                     </tr>
                   ))}
                 </tbody>
               </table>
            </div>
          )}

          {/* SECTION 2: VISA SERVICES (Second as requested) */}
          {(details.visaItems?.length > 0) && (
            <div className="space-y-2">
               <h3 className="text-[10px] font-black bg-[#0f172a] text-white px-3 py-1 uppercase tracking-widest rounded-sm mb-2">2. Visa Services</h3>
               <table className="w-full border-collapse">
                 <thead>
                   <tr className="text-[8px] font-black uppercase tracking-widest text-[#0f172a] bg-slate-50 border border-slate-200">
                     <th className="py-1 px-3 text-left border-r border-slate-200 w-12">SR#</th>
                     <th className="py-1 px-3 text-left border-r border-slate-200">PASSENGER NAME</th>
                     <th className="py-1 px-3 text-left border-r border-slate-200">PASSPORT NO</th>
                     <th className="py-1 px-3 text-right">AMOUNT ({v.currency})</th>
                   </tr>
                 </thead>
                 <tbody className="text-[9px] font-bold text-slate-800">
                   {details.visaItems.map((item: any, i: number) => (
                     <tr key={i} className="border border-slate-200 border-t-0">
                       <td className="py-1 px-3 border-r border-slate-200">{i + 1}</td>
                       <td className="py-1 px-3 border-r border-slate-200 uppercase">{item.paxName}</td>
                       <td className="py-1 px-3 border-r border-slate-200 uppercase">{item.passportNumber || 'N/A'}</td>
                       <td className="py-1 px-3 text-right">{(Number(item.quantity) * Number(item.rate)).toLocaleString()}</td>
                     </tr>
                   ))}
                 </tbody>
               </table>
            </div>
          )}

          {/* SECTION 3: TRANSPORT LOGISTICS (Third as requested) */}
          {(details.transportItems?.length > 0) && (
            <div className="space-y-2">
               <h3 className="text-[10px] font-black bg-[#0f172a] text-white px-3 py-1 uppercase tracking-widest rounded-sm mb-2">3. Transport Logistics</h3>
               <table className="w-full border-collapse">
                 <thead>
                   <tr className="text-[8px] font-black uppercase tracking-widest text-[#0f172a] bg-slate-50 border border-slate-200">
                     <th className="py-1 px-3 text-left border-r border-slate-200">ROUTING / SECTOR</th>
                     <th className="py-1 px-3 text-center border-r border-slate-200">VEHICLE</th>
                     <th className="py-1 px-3 text-center border-r border-slate-200">DATE</th>
                     <th className="py-1 px-3 text-right">AMOUNT ({v.currency})</th>
                   </tr>
                 </thead>
                 <tbody className="text-[9px] font-bold text-slate-800">
                   {details.transportItems.map((item: any, i: number) => (
                     <tr key={i} className="border border-slate-200 border-t-0">
                       <td className="py-1 px-3 border-r border-slate-200 uppercase">
                         {item.isMultiSector && item.subSectors ? (
                           <div className="flex flex-wrap gap-1">
                             {item.subSectors.map((s: any, si: number) => (
                               <span key={si}>{s.route}{si < item.subSectors.length - 1 ? ' | ' : ''}</span>
                             ))}
                           </div>
                         ) : (item.sector === 'CUSTOM' ? item.customLabel : item.sector)}
                       </td>
                       <td className="py-1 px-3 text-center border-r border-slate-200 uppercase">{item.vehicle}</td>
                       <td className="py-1 px-3 text-center border-r border-slate-200">{formatDateLong(item.date)}</td>
                       <td className="py-1 px-3 text-right">{Number(item.rate).toLocaleString()}</td>
                     </tr>
                   ))}
                 </tbody>
               </table>
            </div>
          )}
        </div>

          {/* SECTION 4: TICKET & FLIGHT VOUCHERS */}
          {(details.ticketItems?.length > 0) && (
            <div className="space-y-2 mb-4">
               <h3 className="text-[10px] font-black bg-[#0f172a] text-white px-3 py-1 uppercase tracking-widest rounded-sm mb-1 font-orbitron">4. Airline Flight Ticketing</h3>
               <table className="w-full border-collapse">
                 <thead>
                   <tr className="text-[8px] font-black uppercase tracking-widest text-[#0f172a] bg-slate-50 border border-slate-200 font-orbitron">
                     <th className="py-1 px-3 text-left border-r border-slate-200">PASSENGER NAME</th>
                     <th className="py-1 px-3 text-left border-r border-slate-200">PASSPORT</th>
                     <th className="py-1 px-3 text-center border-r border-slate-200">AIRLINE</th>
                     <th className="py-1 px-3 text-center border-r border-slate-200">SECTOR</th>
                     <th className="py-1 px-3 text-center border-r border-slate-200">PNR / TICKET #</th>
                     <th className="py-1 px-3 text-right">AMOUNT ({v.currency})</th>
                   </tr>
                 </thead>
                 <tbody className="text-[9px] font-bold text-slate-800">
                   {details.ticketItems.map((item: any, i: number) => (
                     <tr key={i} className="border border-slate-200 border-t-0">
                       <td className="py-1 px-3 border-r border-slate-200 uppercase">{item.paxName}</td>
                       <td className="py-1 px-3 border-r border-slate-200 uppercase">{item.passportNumber || 'N/A'}</td>
                       <td className="py-1 px-3 text-center border-r border-slate-200 uppercase">{item.airline || 'N/A'}</td>
                       <td className="py-1 px-3 text-center border-r border-slate-200 uppercase">{item.sector || 'N/A'}</td>
                       <td className="py-1 px-3 text-center border-r border-slate-200 uppercase font-mono">{item.reference || 'N/A'}</td>
                       <td className="py-1 px-3 text-right">{Number(item.rate).toLocaleString()}</td>
                     </tr>
                   ))}
                 </tbody>
               </table>
            </div>
          )}

        {/* Footer Policies */}
        {config?.hotelPoliciesShow !== false && (
          <div className="mt-4 pt-2 border-t border-slate-100 mb-2">
             <h4 className="text-[10px] font-black text-[#0f172a] uppercase tracking-tighter mb-1 border-b border-slate-50 pb-0.5">Important Policies & Information</h4>
             <ul className="text-[8px] font-medium text-slate-500 space-y-0.5 leading-tight list-disc ml-4 uppercase">
               {config?.hotelPoliciesText ? (
                 config.hotelPoliciesText.split('\n').filter(line => line.trim() !== '').map((policyLine, idx) => (
                   <li key={idx}>{policyLine.trim()}</li>
                 ))
               ) : (
                 <>
                   <li>The usual check-in time is 2:00/4:00 PM hours however this might vary from hotel to hotel.</li>
                   <li>Rooms may not be available for early check-in unless confirmed in advance.</li>
                   <li>Booking cancellation charges apply as per vendor policies.</li>
                   <li>Transport arrival times are subject to local traffic and regulatory conditions.</li>
                   <li>For any queries, please contact our support team at the numbers provided in header.</li>
                 </>
               )}
             </ul>
          </div>
        )}

        {/* Booking Notes - Locked to Bottom like sample */}
        <div className="mt-auto pt-2 pb-1">
          <div className="border border-slate-200 p-2.5 rounded-md bg-slate-50 flex items-center justify-between gap-4">
            <p className="text-[10px] font-medium text-slate-700 leading-tight italic">
              <span className="font-black text-[#0f172a] not-italic uppercase">Booking Notes:</span> Check your Reservation details carefully and inform us immediately. If you need any further clarification, please do not hesitate to contact us.
            </p>
            {showVoucherQR && (
              <div className="shrink-0 flex items-center gap-1.5 pl-3 border-l border-slate-200 text-[8px] text-slate-600 font-bold whitespace-nowrap">
                <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span>
                <span>DIGITAL E-VOUCHER • SCAN QR TO VERIFY</span>
              </div>
            )}
          </div>
        </div>

        {/* Authorized Bar */}
        <div className="flex justify-between items-end mt-2 px-4">
           <div className="text-center pt-4">
              <div className="w-32 border-t border-slate-300 pt-1 text-[7px] font-black text-slate-400 uppercase tracking-widest">PREPARED BY</div>
           </div>
           <div className="text-center pt-4">
              <div className="w-32 border-t border-slate-300 pt-1 text-[7px] font-black text-slate-400 uppercase tracking-widest">AUTHORIZED SIGNATURE</div>
           </div>
        </div>
      </div>
    );
  };

  const renderPackageVoucher = (v: Voucher) => {
    const details = v.details || {};
    const customer = accounts.find(a => a.id === v.customerId);
    
    // White-label branding logic
    const branding = {
      logo: customer?.logoUrl || config?.companyLogo,
      name: customer?.companyName || customer?.name || config?.companyName || 'ENTERPRISE',
      contact: customer?.contactNumber || customer?.cell || config?.companyCell || '0334 3666777',
      isCustom: !!(customer?.logoUrl || customer?.companyName || customer?.contactNumber)
    };

    const hajjis = details.hajjis || [];

    return (
      <div ref={voucherRef} className="bg-white p-6 text-[#0f172a] font-inter min-h-[295mm] w-[210mm] flex flex-col box-border shadow-none">
        
        {/* Header - Dynamic Branding */}
        <div className="flex justify-between items-center gap-2 mb-2 pb-2 border-b border-slate-100">
          <div className="shrink-0 max-w-[140px]">
             {branding.logo ? (
                <img src={branding.logo} style={{ height: `${Math.min(config?.logoSize || 80, 74)}px` }} alt="logo" className="object-contain max-w-full" />
             ) : (
                <div className="font-black text-xl tracking-tighter text-[#0f172a]">{branding.name}</div>
             )}
          </div>
          <div className="text-center flex-1 min-w-0 px-2 transition-all">
            <h1 className="text-[21px] font-black text-[#0f172a] uppercase tracking-tighter leading-tight mb-0.5">Package Booking Voucher</h1>
            {branding.isCustom ? (
              <p className="text-[13px] font-bold uppercase tracking-wider text-blue-600">
                {branding.name}
              </p>
            ) : (
              config?.appSubtitle && config.appSubtitle !== 'Travel Solutions by Shuja Anwar' && (
                <p className="text-[13px] font-bold uppercase tracking-wider text-[#e11d48]">
                  {config.appSubtitle}
                </p>
              )
            )}
          </div>
          <div className="shrink-0 flex items-center justify-end gap-2.5 text-right">
             <div className="space-y-0.5">
                <p className="text-[9px] font-black text-slate-400 uppercase flex justify-end gap-2 text-right">
                  {branding.isCustom ? 'CONTACT' : 'CELL'}: <span className="text-[#0f172a] font-bold whitespace-nowrap">{branding.contact}</span>
                </p>
                {!branding.isCustom && config?.companyPhone && (
                  <p className="text-[9px] font-black text-slate-400 uppercase flex justify-end gap-2 text-right">
                    PHONE: <span className="text-[#0f172a] font-bold whitespace-nowrap">{config.companyPhone}</span>
                  </p>
                )}
             </div>
             {showVoucherQR && (
               <VoucherQRCode 
                 voucher={v} 
                 config={config} 
                 size={headerQrSize} 
                 showLabel={true} 
                 onClick={() => setInspectingPublicVoucher(v)} 
                 className="shrink-0 cursor-pointer" 
               />
             )}
          </div>
        </div>

        {/* Reference Line */}
        <div className="mb-3 flex justify-between items-end">
          <p className="text-[13px] font-black text-[#0f172a]">Voucher Number: {v.voucherNum}</p>
          <div className="text-right">
            <p className="text-[11px] font-black text-slate-500 uppercase tracking-tight">
              Date: {formatDate(v.date)}
            </p>
          </div>
        </div>

        {/* Guest Details bar */}
        <div className="py-2 border-y border-slate-100 mb-3">
           <div className="space-y-0.5">
              <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">PACKAGE TYPE</p>
              <p className="text-[12px] font-black uppercase text-[#0f172a]">Group Umrah Package ({hajjis.length} Hajjis)</p>
           </div>
        </div>

        {/* Main Content Area */}
        <div className="flex-1 space-y-4">
          
          {/* SECTION 1: HOTEL ACCOMMODATIONS */}
          {((details.hotelStays && details.hotelStays.length > 0) || details.makkahHotelName || details.madinahHotelName) && (
            <div className="space-y-1">
               <h3 className="text-[10px] font-black bg-[#0f172a] text-white px-3 py-1 uppercase tracking-widest rounded-sm mb-2 font-orbitron">1. Hotel Accommodations</h3>
               
               <div className="grid grid-cols-2 gap-4">
                 {details.hotelStays && details.hotelStays.length > 0 ? (
                   details.hotelStays.map((stay: any, idx: number) => {
                     const isMakkah = stay.city === "Makkah";
                     const cityBadgeColor = isMakkah ? "text-rose-600" : "text-emerald-600";
                     const cityLabel = isMakkah ? "MAKKAH HOTEL" : "MADINAH HOTEL";
                     
                     return (
                       <div key={stay.id || idx} className="border border-slate-100 rounded-lg p-3 space-y-1 bg-white">
                         <p className={`text-[9px] font-black ${cityBadgeColor} uppercase tracking-widest font-orbitron flex justify-between`}>
                           <span>{cityLabel}</span>
                           <span className="text-slate-400">STAY #{idx + 1}</span>
                         </p>
                         <p className="text-[12px] font-black uppercase text-[#0f172a] leading-tight line-clamp-1">{stay.hotelName || '- Not Specified -'}</p>
                         
                         <div className="grid grid-cols-2 gap-1.5 text-[9px] font-bold pt-1 text-slate-700">
                            <div>Check-In: <span className="font-black text-[#0f172a]">{stay.checkIn ? formatDate(stay.checkIn) : 'N/A'}</span></div>
                            <div>Check-Out: <span className="font-black text-[#0f172a]">{stay.checkOut ? formatDate(stay.checkOut) : 'N/A'}</span></div>
                            <div>Nights: <span className="font-black text-[#0f172a]">{resolveNights(stay)}</span></div>
                            <div>Room: <span className="font-black text-[#0f172a] uppercase">{stay.roomType || 'N/A'} {stay.numRooms ? `(${stay.numRooms} R)` : ''}</span></div>
                            <div className="col-span-2">Meal Option: <span className="font-black text-[#0f172a] uppercase">{stay.mealPlan || 'None'}</span></div>
                         </div>
                       </div>
                     );
                   })
                 ) : (
                   <>
                     {details.makkahHotelName && (
                       <div className="border border-slate-100 rounded-lg p-3 space-y-1.5 bg-white">
                         <p className="text-[9px] font-black text-rose-600 uppercase tracking-widest font-orbitron">MAKKAH HOTEL</p>
                         <p className="text-[13px] font-black uppercase text-[#0f172a] leading-tight">{details.makkahHotelName}</p>
                         
                         <div className="grid grid-cols-2 gap-2 text-[10px] font-bold pt-1 text-slate-700">
                            <div>Check-In: <span className="font-black text-[#0f172a]">{details.makkahCheckIn ? formatDate(details.makkahCheckIn) : 'N/A'}</span></div>
                            <div>Check-Out: <span className="font-black text-[#0f172a]">{details.makkahCheckOut ? formatDate(details.makkahCheckOut) : 'N/A'}</span></div>
                            <div>Nights: <span className="font-black text-[#0f172a]">{resolveNights({ checkIn: details.makkahCheckIn, checkOut: details.makkahCheckOut, nights: details.makkahNights }) || 'N/A'}</span></div>
                            <div>Room: <span className="font-black text-[#0f172a] uppercase">{details.makkahRoomType} {details.makkahNumRooms ? `(${details.makkahNumRooms} Rooms)` : ''}</span></div>
                            <div className="col-span-2">Meal Option: <span className="font-black text-[#0f172a] uppercase">{details.makkahMealPlan}</span></div>
                         </div>
                       </div>
                     )}

                     {details.madinahHotelName && (
                       <div className="border border-slate-100 rounded-lg p-3 space-y-1.5 bg-white">
                         <p className="text-[9px] font-black text-emerald-600 uppercase tracking-widest font-orbitron">MADINAH HOTEL</p>
                         <p className="text-[13px] font-black uppercase text-[#0f172a] leading-tight">{details.madinahHotelName}</p>
                         
                         <div className="grid grid-cols-2 gap-2 text-[10px] font-bold pt-1 text-slate-700">
                            <div>Check-In: <span className="font-black text-[#0f172a]">{details.madinahCheckIn ? formatDate(details.madinahCheckIn) : 'N/A'}</span></div>
                            <div>Check-Out: <span className="font-black text-[#0f172a]">{details.madinahCheckOut ? formatDate(details.madinahCheckOut) : 'N/A'}</span></div>
                            <div>Nights: <span className="font-black text-[#0f172a]">{resolveNights({ checkIn: details.madinahCheckIn, checkOut: details.madinahCheckOut, nights: details.madinahNights }) || 'N/A'}</span></div>
                            <div>Room: <span className="font-black text-[#0f172a] uppercase">{details.madinahRoomType} {details.madinahNumRooms ? `(${details.madinahNumRooms} Rooms)` : ''}</span></div>
                            <div className="col-span-2">Meal Option: <span className="font-black text-[#0f172a] uppercase">{details.madinahMealPlan}</span></div>
                         </div>
                       </div>
                     )}
                   </>
                 )}
               </div>
            </div>
          )}

          {/* SECTION 2: TRANSPORT & LOGISTICS */}
          {(details.transportRoute || details.ziyaratDetails || details.ticketPNR || details.ticketAirline || details.ticketSector || details.otherServices) && (
            <div className="space-y-2">
               <h3 className="text-[10px] font-black bg-[#0f172a] text-white px-3 py-1 uppercase tracking-widest rounded-sm mb-2 font-orbitron">2. Included Logistics & Services</h3>
               
               <table className="w-full border-collapse">
                 <thead>
                   <tr className="text-[8px] font-black uppercase tracking-widest text-[#0f172a] bg-slate-50 border border-slate-200">
                     <th className="py-1 px-3 text-left border-r border-slate-200 w-1/3">SERVICE CATEGORY</th>
                     <th className="py-1 px-3 text-left">SERVICE DETAILS & DESCRIPTION</th>
                   </tr>
                 </thead>
                 <tbody className="text-[10px] font-bold text-slate-800">
                   {details.transportRoute && (
                     <tr className="border border-slate-200 border-t-0">
                       <td className="py-1.5 px-3 border-r border-slate-200 uppercase text-slate-400 font-extrabold text-[9px]">🚗 TRANSPORTATION</td>
                       <td className="py-1.5 px-3 uppercase text-[#0f172a]">{details.transportVehicle || 'Bus'}: {details.transportRoute}</td>
                     </tr>
                   )}
                   {details.ziyaratDetails && (
                     <tr className="border border-slate-200 border-t-0">
                       <td className="py-1.5 px-3 border-r border-slate-200 uppercase text-slate-400 font-extrabold text-[9px]">🕌 ZIYARAT SIGHTSEEING</td>
                       <td className="py-1.5 px-3 uppercase text-[#0f172a]">{details.ziyaratDetails}</td>
                     </tr>
                   )}
                   {(details.ticketPNR || details.ticketAirline || details.ticketSector) && (
                     <tr className="border border-slate-200 border-t-0">
                       <td className="py-1.5 px-3 border-r border-slate-200 uppercase text-slate-400 font-extrabold text-[9px]">✈️ FLIGHT TICKETS</td>
                       <td className="py-1.5 px-3 uppercase text-[#0f172a] flex flex-wrap gap-1 items-center">
                         {details.ticketAirline && <span className="font-black text-[#0f172a]">{details.ticketAirline}</span>}
                         {details.ticketSector && <span className="text-slate-500">({details.ticketSector})</span>}
                         {details.ticketPNR && (
                           <span className="font-mono text-cyan-600 bg-cyan-50 border border-cyan-100 px-1 py-0.5 rounded text-[9px] font-black tracking-normal uppercase ml-1">
                             PNR: {details.ticketPNR}
                           </span>
                         )}
                       </td>
                     </tr>
                   )}
                   {details.otherServices && (
                     <tr className="border border-slate-200 border-t-0">
                       <td className="py-1.5 px-3 border-r border-slate-200 uppercase text-slate-400 font-extrabold text-[9px]">📦 ADDITIONAL SERVICES</td>
                       <td className="py-1.5 px-3 uppercase text-[#0f172a]">{details.otherServices}</td>
                     </tr>
                   )}
                 </tbody>
               </table>
            </div>
          )}

          {/* SECTION 3: REGISTERED GROUP PILGRIMS */}
          {hajjis.length > 0 && (
            <div className="space-y-2">
               <h3 className="text-[10px] font-black bg-[#0f172a] text-white px-3 py-1 uppercase tracking-widest rounded-sm mb-2 font-orbitron">3. Registered Group Pilgrims</h3>
               
               <table className="w-full border-collapse">
                 <thead>
                   <tr className="text-[8px] font-black uppercase tracking-widest text-[#0f172a] bg-slate-50 border border-slate-200 font-orbitron">
                     <th className="py-1 px-3 text-center border-r border-slate-200 w-16">SR #</th>
                     <th className="py-1 px-3 text-left border-r border-slate-200">PILGRIM FULL NAME</th>
                     <th className="py-1 px-3 text-center border-r border-slate-200">PASSPORT NUMBER</th>
                     <th className="py-1 px-3 text-center w-36">PILGRIM MASTER ID</th>
                   </tr>
                 </thead>
                 <tbody className="text-[10px] font-bold text-slate-800">
                   {hajjis.map((haji: any, i: number) => (
                     <tr key={i} className="border border-slate-200 border-t-0">
                       <td className="py-1 px-3 border-r border-slate-200 text-center text-slate-400">{i + 1}</td>
                       <td className="py-1 px-3 border-r border-slate-200 uppercase text-[#0f172a] font-bold">{haji.fullName}</td>
                       <td className="py-1 px-3 border-r border-slate-200 text-center font-mono text-blue-600">{haji.passportNumber || 'N/A'}</td>
                       <td className="py-1 px-3 text-center font-mono text-slate-400 text-[10px] uppercase">{haji.hajiId || 'N/A'}</td>
                     </tr>
                   ))}
                 </tbody>
               </table>
            </div>
          )}
        </div>

        {/* Footer Policies */}
        {config?.hotelPoliciesShow !== false && (
          <div className="mt-4 pt-2 border-t border-slate-100 mb-2">
             <h4 className="text-[10px] font-black text-[#0f172a] uppercase tracking-tighter mb-1 border-b border-slate-50 pb-0.5 font-orbitron">Important Policies & Information</h4>
             <ul className="text-[8px] font-medium text-slate-500 space-y-0.5 leading-tight list-disc ml-4 uppercase">
               {config?.hotelPoliciesText ? (
                 config.hotelPoliciesText.split('\n').filter(line => line.trim() !== '').map((policyLine, idx) => (
                   <li key={idx}>{policyLine.trim()}</li>
                 ))
               ) : (
                 <>
                   <li>The usual check-in time is 2:00/4:00 PM hours however this might vary from hotel to hotel.</li>
                   <li>Rooms may not be available for early check-in unless confirmed in advance.</li>
                   <li>Booking cancellation charges apply as per vendor policies.</li>
                   <li>Transport arrival times are subject to local traffic and regulatory conditions.</li>
                   <li>For any queries, please contact our support team at the numbers provided in header.</li>
                 </>
               )}
             </ul>
          </div>
        )}

        {/* Booking Notes - Locked to Bottom like sample */}
        <div className="mt-auto pt-2 pb-1">
          <div className="border border-slate-200 p-2.5 rounded-md bg-slate-50 flex items-center justify-between gap-4">
            <p className="text-[10px] font-medium text-slate-700 leading-tight italic">
              <span className="font-black text-[#0f172a] not-italic uppercase">Booking Notes:</span> Check your Reservation details carefully and inform us immediately. If you need any further clarification, please do not hesitate to contact us.
            </p>
            {showVoucherQR && (
              <div className="shrink-0 flex items-center gap-1.5 pl-3 border-l border-slate-200 text-[8px] text-slate-600 font-bold whitespace-nowrap">
                <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span>
                <span>DIGITAL E-VOUCHER • SCAN QR TO VERIFY</span>
              </div>
            )}
          </div>
        </div>

        {/* Authorized Bar */}
        <div className="flex justify-between items-end mt-2 px-4">
           <div className="text-center pt-4">
              <div className="w-32 border-t border-slate-300 pt-1 text-[7px] font-black text-slate-400 uppercase tracking-widest">PREPARED BY</div>
           </div>
           <div className="text-center pt-4">
              <div className="w-32 border-t border-slate-300 pt-1 text-[7px] font-black text-slate-400 uppercase tracking-widest">AUTHORIZED SIGNATURE</div>
           </div>
        </div>
      </div>
    );
  };


  const renderVoucherForm = () => {
    const props = {
      initialData: formMode === 'CREATE' ? undefined : (voucherToEdit || {}),
      onSave: handleSave,
      onCancel: () => setShowForm(false),
      isClone: formMode === 'CLONE'
    };
    switch (activeType) {
      case VoucherType.RECEIPT: return <ReceiptVoucherForm {...props} />;
      case VoucherType.HOTEL: return <HotelVoucherForm {...props} />;
      case VoucherType.TRANSPORT: return <TransportVoucherForm key={voucherToEdit?.id ? `${voucherToEdit.id}-${formMode}` : `tv-${formMode}`} {...props} />;
      case VoucherType.VISA: return <VisaVoucherForm {...props} />;
      case VoucherType.TICKET: return <TicketVoucherForm {...props} />;
      case VoucherType.PAYMENT: return <PaymentVoucherForm {...props} />;
      case VoucherType.ALL_IN_ONE: return <AllInOneVoucherForm key={voucherToEdit?.id ? `${voucherToEdit.id}-${formMode}` : `aio-${formMode}`} {...props} />;
      case VoucherType.PACKAGE: return <PackageVoucherForm {...props} />;
      default: return null;
    }
  };

  const renderMobileVouchers = () => (
    <div className="md:hidden space-y-4">
      {filteredVouchers.map((v) => {
        const isCancelled = v.status === VoucherStatus.VOID;
        return (
          <div 
            key={v.id} 
            onClick={() => { setActiveType(v.type); setViewingVoucher(v); setInspectorView('SERVICE'); }}
            className={`bg-white dark:bg-slate-900 p-5 rounded-[2rem] border transition-all relative ${
              isCancelled ? 'border-red-200 bg-rose-50/5 opacity-80' : 'border-slate-100 dark:border-slate-800'
            } ${selectedVoucherIds.includes(v.id) ? 'ring-2 ring-blue-500 bg-blue-50/50 dark:bg-blue-900/10' : ''}`}
          >
            <div className="absolute top-4 left-4 z-10">
              <input 
                type="checkbox" 
                className="w-5 h-5 rounded-full border-slate-300 text-blue-600 focus:ring-blue-500 shadow-sm"
                checked={selectedVoucherIds.includes(v.id)}
                onChange={(e) => { e.stopPropagation(); toggleSelection(v.id); }}
              />
            </div>
            <div className="flex justify-between items-start mb-3 ml-8">
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`text-[8px] font-black px-2 py-0.5 rounded-lg uppercase tracking-widest ${
                    isCancelled 
                      ? 'bg-red-100 text-red-600' 
                      : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30'
                  }`}>
                    {v.voucherNum} {isCancelled && " - CANCELLED"}
                  </span>
                  {v.type === VoucherType.TRANSPORT ? (
                    v.details?.transportBooked ? (
                      <span className="px-2 py-0.5 rounded-lg text-[8px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-100/40">
                        ✅ Confirmed ({accounts.find(a => a.id === v.details?.ksaVendorId)?.name || 'Vendor'})
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-lg text-[8px] font-black uppercase tracking-wider bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 border border-amber-100/40 animate-pulse">
                        ⚠️ Not Confirmed
                      </span>
                    )
                  ) : (
                    <span className={`px-2 py-0.5 rounded-lg text-[8px] font-black uppercase tracking-wider ${
                      isCancelled 
                        ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400 border border-rose-100/40' 
                        : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-100/40'
                    }`}>
                      {isCancelled ? 'Void' : 'Active'}
                    </span>
                  )}
                </div>
                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest leading-none mt-1">{formatDate(v.date)}</p>
              </div>
              <div className="text-right">
                <p className={`text-lg font-orbitron font-black tracking-tighter ${
                  isCancelled ? 'text-red-500/80 line-through' : 'text-slate-900 dark:text-white'
                }`}>
                  Rs {(v.totalAmountPKR || 0).toLocaleString()}
                </p>
                {v.currency === Currency.SAR && (
                  <p className="text-[8px] font-black text-blue-600 uppercase tracking-widest mt-0.5">
                    SAR {((v.totalAmountPKR || 0) / (v.roe || 1)).toLocaleString(undefined, { maximumFractionDigits: 2 })} @ {v.roe}
                  </p>
                )}
              </div>
            </div>
            
            <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-2xl mb-4">
              <p className={`text-[11px] font-bold uppercase leading-relaxed line-clamp-2 ${
                isCancelled ? 'line-through text-slate-400' : 'text-slate-700 dark:text-slate-300'
              }`}>
                {getDetailedNarrative(v)}
              </p>
            </div>

            <div className="flex justify-between items-center pt-3 border-t border-slate-50 dark:border-slate-800">
               <div className="flex -space-x-2">
                 <div className="w-8 h-8 rounded-full bg-blue-100 border-2 border-white dark:border-slate-900 flex items-center justify-center text-[10px]">👤</div>
                 {v.type === VoucherType.HOTEL && <div className="w-8 h-8 rounded-full bg-emerald-100 border-2 border-white dark:border-slate-900 flex items-center justify-center text-[10px]">🏨</div>}
               </div>
               <div className="flex space-x-2">
                 <button 
                   onClick={(e) => { e.stopPropagation(); handleEdit(v); }}
                   className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl text-xs active:bg-blue-600 active:text-white transition-colors"
                   title="Edit"
                 >✏️</button>
                 <button 
                   onClick={(e) => { e.stopPropagation(); handleClone(v); }}
                   className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl text-xs active:bg-blue-600 active:text-white transition-colors"
                   title="Clone"
                 >👯</button>
                 <button 
                   onClick={(e) => { e.stopPropagation(); handleToggleCancel(v); }}
                   className={`p-3 rounded-xl text-xs active:text-white transition-colors ${
                     isCancelled 
                       ? 'bg-amber-100 text-amber-700 active:bg-amber-600' 
                       : 'bg-rose-50 text-rose-600 active:bg-rose-600'
                   }`}
                   title={isCancelled ? "Undo Cancel" : "Cancel Voucher"}
                 >
                   {isCancelled ? "🔄" : "🚫"}
                 </button>
                 <button 
                   onClick={(e) => { e.stopPropagation(); handleDelete(v.id); }}
                   className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl text-xs active:bg-rose-600 active:text-white transition-colors"
                   title="Delete"
                 >🗑️</button>
               </div>
            </div>
          </div>
        );
      })}
      {filteredVouchers.length === 0 && (
        <div className="py-20 text-center">
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">No vouchers found</p>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Top Module Switcher: Existing Vouchers vs Detailed Voucher */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-2 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm no-print">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setVoucherSectionMode('EXISTING')}
            className={`px-5 py-2.5 rounded-xl text-xs font-extrabold uppercase tracking-wider transition-all ${
              voucherSectionMode === 'EXISTING'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm'
                : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Existing Voucher
          </button>
          <button
            type="button"
            onClick={() => setVoucherSectionMode('DETAILED')}
            className={`px-5 py-2.5 rounded-xl text-xs font-extrabold uppercase tracking-wider transition-all flex items-center gap-2 ${
              voucherSectionMode === 'DETAILED'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span>Detailed Voucher</span>
            <span className={`text-[9px] px-1.5 py-0.5 rounded font-black ${
              voucherSectionMode === 'DETAILED'
                ? 'bg-white/20 text-white'
                : 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-300'
            }`}>
              NEW
            </span>
          </button>
        </div>
        <span className="text-[11px] font-semibold text-slate-400 px-2 hidden sm:inline">
          {voucherSectionMode === 'EXISTING'
            ? 'Standard Accounting & Ledger Vouchers'
            : 'Customer Accommodation, Mutamers & Urdu Terms Voucher'}
        </span>
      </div>

      {voucherSectionMode === 'DETAILED' ? (
        <DetailedVoucherModule config={config} refreshKey={globalRefreshKey} />
      ) : (
      <>
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 no-print">
        <div className="flex bg-white dark:bg-slate-900 p-1.5 rounded-[1.5rem] md:rounded-2xl border dark:border-slate-800 shadow-sm overflow-x-auto w-full md:w-auto no-scrollbar scroll-smooth">
          {Object.values(VoucherType).map(t => {
            const count = allVouchers.filter(v => v.type === t).length;
            return (
              <button key={t} onClick={() => { setActiveType(t); setSelectedVoucherIds([]); }} className={`px-6 py-2.5 rounded-[1.2rem] md:rounded-xl font-black text-[10px] transition-all uppercase whitespace-nowrap group relative ${activeType === t ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20' : 'text-slate-400 hover:text-blue-500'}`}>
                {count > 0 && (
                  <span className={`absolute -top-1 -right-1 flex items-center justify-center px-1.5 py-0.5 rounded-full text-[7px] font-black leading-none min-w-[14px] ${activeType === t ? 'bg-white text-blue-600' : 'bg-slate-200 dark:bg-slate-700 text-slate-500'}`}>
                    {count}
                  </span>
                )}
                {t}
              </button>
            );
          })}
        </div>
        <div className="flex items-center space-x-3 w-full md:w-auto">
          {selectedVoucherIds.length > 0 && (
            <button 
              onClick={handleBulkDelete}
              className="flex-1 md:flex-none bg-rose-600 hover:bg-rose-700 text-white px-6 py-4 rounded-[1.5rem] md:rounded-2xl font-black shadow-xl shadow-rose-500/20 uppercase tracking-widest text-[11px] transition-all active:scale-95 flex items-center justify-center"
            >
              <span className="mr-2">🗑️</span> Delete ({selectedVoucherIds.length})
            </button>
          )}
          <button 
            disabled={isSaving}
            onClick={() => { setFormMode('CREATE'); setShowForm(true); }} 
            className="flex-1 md:flex-none bg-blue-600 hover:bg-blue-700 text-white px-10 py-4 rounded-[1.5rem] md:rounded-2xl font-black shadow-xl shadow-blue-500/20 uppercase tracking-widest text-[11px] transition-all active:scale-95 disabled:opacity-50"
          >
            {isSaving ? 'Saving...' : '+ New Voucher'}
          </button>
        </div>
      </div>

      {/* Search Input Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-[1.5rem] md:rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex flex-col md:flex-row items-center gap-4 no-print">
        <div className="relative w-full">
          <span className="absolute inset-y-0 left-0 flex items-center pl-4 text-slate-400">
            🔍
          </span>
          <input
            type="text"
            placeholder="Search Vouchers by Number, Pax Name, Hotel, Sector, Account, or Reference..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 rounded-xl pl-11 pr-10 py-3.5 text-xs font-bold text-slate-700 dark:text-slate-300 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all uppercase"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute inset-y-0 right-0 flex items-center pr-4 text-slate-400 hover:text-slate-600 transition-colors"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Dynamic Summary Stats Panel on Top of the Table */}
      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-slate-800/40 dark:to-slate-800/20 px-6 py-4 rounded-[1.5rem] md:rounded-2xl border border-blue-100/50 dark:border-slate-800 flex flex-col sm:flex-row justify-between items-center gap-4 no-print text-[11px] font-black">
        <div className="flex items-center space-x-3">
          <span className="text-xl">📊</span>
          <div>
            <span className="text-slate-400 uppercase tracking-widest text-[9px] block">Active Voucher Category</span>
            <span className="text-blue-600 dark:text-blue-400 uppercase text-[14px] font-bold tracking-tight">{activeType} Vouchers</span>
          </div>
        </div>
        <div className="flex items-center gap-6 w-full sm:w-auto justify-between sm:justify-end">
          <div className="text-right">
            <span className="text-slate-400 uppercase tracking-widest text-[9px] block">Voucher Count</span>
            <span className="text-slate-900 dark:text-white text-[15px] font-bold tracking-tight">{filteredVouchers.length} Items</span>
          </div>
          <div className="h-8 w-[1px] bg-slate-200 dark:bg-slate-700 hidden sm:block"></div>
          <div className="text-right">
            <span className="text-slate-400 uppercase tracking-widest text-[9px] block">Total Amount</span>
            <span className="text-emerald-600 dark:text-emerald-400 text-lg md:text-xl font-orbitron font-extrabold tracking-tighter">
              Rs {totalAmountFiltered.toLocaleString()}
            </span>
          </div>
        </div>
      </div>

      {renderMobileVouchers()}

      <div className="hidden md:block bg-white dark:bg-slate-900 rounded-[2rem] border dark:border-slate-800 shadow-xl overflow-hidden no-print">
        <div className="overflow-x-auto max-h-[70vh]">
          <table className="w-full text-left border-separate border-spacing-0">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 text-slate-400 text-[10px] uppercase font-black tracking-widest">
              <tr>
                <th className="px-5 py-5 border-b dark:border-slate-800 w-10">
                  <input 
                    type="checkbox" 
                    className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    checked={filteredVouchers.length > 0 && selectedVoucherIds.length === filteredVouchers.length}
                    onChange={() => {
                      if (selectedVoucherIds.length === filteredVouchers.length) {
                        setSelectedVoucherIds([]);
                      } else {
                        setSelectedVoucherIds(filteredVouchers.map(v => v.id));
                      }
                    }}
                  />
                </th>
                <th className="px-5 py-5 border-b dark:border-slate-800">S.No</th>
                <th className="px-5 py-5 border-b dark:border-slate-800">Date / Number</th>
                <th className="px-5 py-5 border-b dark:border-slate-800">Particulars</th>
                <th className="px-5 py-5 border-b dark:border-slate-800">Narrative</th>
                <th className="px-5 py-5 border-b dark:border-slate-800">Status</th>
                <th className="px-5 py-5 border-b dark:border-slate-800 text-right">Aggregate (PKR)</th>
                <th className="px-5 py-5 border-b dark:border-slate-800 text-center">Command</th>
              </tr>
            </thead>
            <tbody className="divide-y dark:divide-slate-800">
              {filteredVouchers.map((v, idx) => {
                const isCancelled = v.status === VoucherStatus.VOID;
                return (
                  <tr 
                    key={v.id} 
                    className={`group hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-all ${
                      isCancelled ? 'bg-rose-50/10 dark:bg-rose-950/5 opacity-80' : ''
                    } ${selectedVoucherIds.includes(v.id) ? 'bg-blue-50/50 dark:bg-blue-900/10' : ''}`}
                  >
                    <td className="px-5 py-6 border-b dark:border-slate-800">
                      <input 
                        type="checkbox" 
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        checked={selectedVoucherIds.includes(v.id)}
                        onChange={() => toggleSelection(v.id)}
                      />
                    </td>
                    <td className="px-5 py-6 text-[10px] font-black text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="px-5 py-6">
                      <div>
                        <p className={`font-black leading-none text-sm flex items-center gap-2 ${
                          isCancelled ? 'text-red-600 dark:text-red-400 line-through' : 'text-slate-900 dark:text-white'
                        }`}>
                          {v.voucherNum}
                          {isCancelled && (
                            <span className="px-1.5 py-0.5 text-[8px] font-black uppercase tracking-widest bg-red-100 text-red-600 rounded-md">CANCELLED</span>
                          )}
                        </p>
                        <p className="text-[10px] text-slate-400 mt-1 font-bold">{formatDate(v.date)}</p>
                      </div>
                    </td>
                    <td className="px-5 py-6">
                      <div className={`space-y-1 ${isCancelled ? 'line-through text-slate-400' : ''}`}>
                        {v.type === VoucherType.RECEIPT ? (
                          <>
                            <p className="font-black text-xs uppercase text-slate-700 dark:text-slate-300">
                              <span className="text-[8px] text-slate-400 mr-1">FROM:</span>
                              {accounts.find(a => a.id === v.customerId || a.id === v.vendorId)?.name || 'N/A'}
                            </p>
                            <p className="font-bold text-[10px] uppercase text-blue-600 dark:text-blue-400">
                              <span className="text-[8px] text-slate-400 mr-1">IN:</span>
                              {accounts.find(a => a.id === v.details?.bankId)?.name || 'N/A'}
                            </p>
                          </>
                        ) : v.type === VoucherType.PAYMENT ? (
                          <>
                            <p className="font-black text-xs uppercase text-slate-700 dark:text-slate-300">
                              <span className="text-[8px] text-slate-400 mr-1">FROM:</span>
                              {accounts.find(a => a.id === v.details?.bankId)?.name || 'N/A'}
                            </p>
                            <p className="font-bold text-[10px] uppercase text-rose-600 dark:text-rose-400">
                              <span className="text-[8px] text-slate-400 mr-1">TO:</span>
                              {v.details?.items?.length > 1 
                                ? `${v.details.items.length} ACCOUNTS` 
                                : (accounts.find(a => a.id === v.details?.items?.[0]?.accountId)?.name || 'N/A')}
                            </p>
                          </>
                        ) : (
                          <p className="font-black text-xs uppercase text-slate-700 dark:text-slate-300 text-wrap max-w-[200px]">
                            {accounts.find(a => a.id === v.customerId || a.id === v.vendorId)?.name || 'N/A'}
                          </p>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-6 max-w-xs truncate">
                      <p className={`text-[11px] font-medium italic ${isCancelled ? 'line-through text-slate-400' : 'text-slate-500'}`} title={getDetailedNarrative(v)}>{getDetailedNarrative(v)}</p>
                    </td>
                    <td className="px-5 py-6">
                      {v.type === VoucherType.TRANSPORT ? (
                        v.details?.transportBooked ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[9px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-100/40">
                            ✅ Confirmed by {accounts.find(a => a.id === v.details?.ksaVendorId)?.name || 'Confirmed Vendor'}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[9px] font-black uppercase tracking-wider bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 border border-amber-100/40 animate-pulse">
                            ⚠️ Not Confirmed
                          </span>
                        )
                      ) : (
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[9px] font-black uppercase tracking-wider ${
                          isCancelled 
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400 border border-rose-100/40' 
                            : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-100/40'
                        }`}>
                          {isCancelled ? '🚫 Void' : '✅ Active'}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-6 text-right">
                      <p className={`font-black text-base leading-none ${isCancelled ? 'text-red-500/80 line-through' : 'text-slate-900 dark:text-white'}`}>{v.totalAmountPKR.toLocaleString()}</p>
                    </td>
                    <td className="px-5 py-6">
                      <div className="flex justify-center space-x-1.5">
                         <button onClick={() => { setActiveType(v.type); setViewingVoucher(v); setInspectorView('SERVICE'); }} className="p-2.5 bg-slate-100 dark:bg-slate-800 rounded-xl hover:bg-blue-600 hover:text-white transition-all text-xs" title="View Voucher">👁️</button>
                         <button onClick={() => setInspectingPublicVoucher(v)} className="p-2.5 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 rounded-xl hover:bg-indigo-600 hover:text-white transition-all text-xs font-bold" title="Scan / Share QR Digital E-Voucher">📱</button>
                         <button onClick={() => handleEdit(v)} className="p-2.5 bg-slate-100 dark:bg-slate-800 rounded-xl hover:bg-amber-500 hover:text-white transition-all text-xs" title="Edit">✏️</button>
                         <button onClick={() => handleClone(v)} className="p-2.5 bg-slate-100 dark:bg-slate-800 rounded-xl hover:bg-indigo-600 hover:text-white transition-all text-xs" title="Clone">👯</button>
                         <button 
                           onClick={() => handleToggleCancel(v)} 
                           className={`p-2.5 rounded-xl transition-all text-xs ${
                             isCancelled 
                               ? 'bg-amber-100 text-amber-700 hover:bg-amber-600 hover:text-white' 
                               : 'bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white'
                           }`}
                           title={isCancelled ? "Undo Cancel" : "Cancel Voucher"}
                         >
                           {isCancelled ? "🔄" : "🚫"}
                         </button>
                         <button onClick={() => handleDelete(v.id)} className="p-2.5 bg-slate-100 dark:bg-slate-800 rounded-xl hover:bg-rose-600 hover:text-white transition-all text-xs" title="Delete">🗑️</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {viewingVoucher && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/90 backdrop-blur-xl md:p-4 overflow-hidden print:static print:overflow-visible print:p-0 print:bg-white print:block">
          <div className="bg-white dark:bg-slate-900 w-full md:max-w-5xl h-full md:h-auto md:max-h-[92vh] md:rounded-[3rem] shadow-2xl flex flex-col print:max-h-none print:h-auto print:w-full print:max-w-none print:shadow-none print:rounded-none">
            <div className="no-print p-4 md:p-6 border-b dark:border-slate-800 flex flex-col sm:flex-row justify-between items-center gap-4 bg-slate-50 dark:bg-slate-800/50 shrink-0">
               <div className="flex overflow-x-auto w-full sm:w-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 space-x-2">
                  {!(viewingVoucher.type === VoucherType.RECEIPT || viewingVoucher.type === VoucherType.PAYMENT) && [
                    { id: 'SERVICE', label: 'Booking', icon: '🏨' },
                    { id: 'OFFICIAL', label: 'Invoice', icon: '📄' },
                    { id: 'PKR', label: 'Confirm', icon: '✅' },
                    { id: 'SAR', label: 'Quote', icon: '🇸🇦' }
                  ].map(tab => (
                    <button key={tab.id} onClick={() => setInspectorView(tab.id as any)} className={`shrink-0 px-4 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all flex items-center space-x-2 ${inspectorView === tab.id ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
                      <span>{tab.icon}</span> <span className="hidden sm:inline">{tab.label}</span>
                    </button>
                  ))}
                  {(viewingVoucher.type === VoucherType.RECEIPT || viewingVoucher.type === VoucherType.PAYMENT) && (
                    <div className="px-4 py-2 bg-blue-600 text-white rounded-xl text-[9px] font-black uppercase tracking-widest shadow-lg flex items-center space-x-2">
                      <span>📄</span> <span>Financial Entry</span>
                    </div>
                  )}
               </div>
               <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto justify-end">
                  {inspectorView === 'SERVICE' && (viewingVoucher.type === VoucherType.VISA || viewingVoucher.type === VoucherType.TRANSPORT) && (
                    <label className="flex items-center space-x-2 cursor-pointer bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest text-slate-700 dark:text-slate-300 shadow-sm mr-2 select-none">
                      <input 
                        type="checkbox" 
                        checked={showBookingAmounts} 
                        onChange={(e) => setShowBookingAmounts(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                      <span>Show Amounts</span>
                    </label>
                  )}
                  <button 
                    onClick={() => {
                      const v = viewingVoucher;
                      setViewingVoucher(null);
                      handleClone(v);
                    }} 
                    className="flex-1 sm:flex-none justify-center bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-600 hover:text-white px-3.5 py-3 md:py-2 rounded-xl font-black uppercase text-[9px] tracking-widest transition-all flex items-center space-x-1.5 shadow-sm"
                    title="Clone / Duplicate this Voucher"
                  >
                    <span>👯</span> 
                    <span className="hidden sm:inline">Clone</span>
                  </button>
                  <button 
                    onClick={() => setInspectingPublicVoucher(viewingVoucher)} 
                    className="flex-1 sm:flex-none justify-center bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-3 md:py-2 rounded-xl font-black uppercase text-[9px] tracking-widest transition-all flex items-center space-x-1.5 shadow-xl shadow-indigo-500/20"
                    title="View Digital E-Voucher & QR Code Portal"
                  >
                    <span>📱</span> 
                    <span className="hidden sm:inline">QR Portal</span>
                  </button>
                  <button 
                    onClick={() => printA4ElementFitToPage(voucherRef.current, getVoucherFileName(viewingVoucher).replace(/\.pdf$/i, ''), {
                      desktopWidthPx: 794,
                      marginTopBottomMm: 8,
                      marginLeftRightMm: 8,
                      orientation: 'portrait',
                      fitSinglePage: true,
                      preserveMinHeight: true
                    })} 
                    className="flex-1 sm:flex-none justify-center bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-3 md:py-2 rounded-xl font-black uppercase text-[9px] tracking-widest transition-all flex items-center space-x-1.5 shadow-xl shadow-blue-500/20"
                    title="Print Voucher on Paper / Printer for Customer (Ctrl+P)"
                  >
                    <span>🖨️</span> 
                    <span className="hidden sm:inline">Print</span>
                  </button>
                  <button 
                    onClick={handleDownloadPDF} 
                    disabled={isDownloading}
                    className="flex-1 sm:flex-none justify-center bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-3 md:py-2 rounded-xl font-black uppercase text-[9px] tracking-widest transition-all flex items-center space-x-2 disabled:opacity-50 shadow-xl"
                  >
                    <span>{isDownloading ? '⏳' : '📥'}</span> 
                    <span className="hidden sm:inline">{isDownloading ? 'Saving...' : 'Download'}</span>
                  </button>
                  <button 
                    onClick={handleWhatsAppShare} 
                    disabled={isSharing}
                    className="flex-1 sm:flex-none justify-center bg-emerald-600 text-white px-4 py-3 md:py-2 rounded-xl font-black uppercase text-[9px] tracking-widest transition-all flex items-center space-x-2 disabled:opacity-50 shadow-xl shadow-emerald-500/20"
                  >
                    <span>{isSharing ? '⏳' : '🟢'}</span> 
                    <span className="hidden sm:inline">{isSharing ? 'Share' : 'WhatsApp'}</span>
                  </button>
                  <button onClick={() => setViewingVoucher(null)} className="p-3 bg-slate-200 dark:bg-slate-700 text-slate-500 rounded-xl active:bg-rose-500 active:text-white transition-colors">
                    <span className="text-sm">✕</span>
                  </button>
               </div>
            </div>
            <div className="flex-1 overflow-y-auto no-scrollbar print:overflow-visible flex justify-center py-4 md:py-10 print:py-0 print:block print:bg-white bg-slate-50/30 dark:bg-slate-950/20">
              <div className="w-full max-w-4xl px-2 sm:px-6 print:px-0 print:max-w-none">
                <div
                  ref={previewContainerRef}
                  className={`bg-white shadow-2xl md:rounded-2xl border border-slate-100 overflow-hidden print:shadow-none print:border-none print:p-0 print:rounded-none print:overflow-visible print:w-full print:h-auto ${
                    previewScale < 1 ? 'block p-0' : 'flex justify-center p-0 sm:p-2'
                  }`}
                  style={previewScale < 1 && previewContentHeight ? { height: `${Math.ceil(previewContentHeight * previewScale)}px` } : undefined}
                >
                  <div
                    className="print:transform-none print:w-auto"
                    style={
                      previewScale < 1
                        ? {
                            width: '794px',
                            transform: `scale(${previewScale})`,
                            transformOrigin: 'top left'
                          }
                        : undefined
                    }
                  >
                    {renderInspectorContent()}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {inspectingPublicVoucher && (
        <DigitalVoucherVerification
          voucherObj={inspectingPublicVoucher}
          config={config}
          accounts={accounts}
          onClose={() => setInspectingPublicVoucher(null)}
        />
      )}

      {showForm && renderVoucherForm()}

      {pendingVoucherToConfirm && (
        <VoucherConfirmationModal
          voucherData={pendingVoucherToConfirm}
          accounts={accounts}
          onConfirm={handleConfirmAndSave}
          onEdit={handleEditPendingVoucher}
          onCancel={handleCancelPendingVoucher}
          isSaving={isSaving}
        />
      )}
      </>
      )}
    </div>
  );
};

export default Vouchers;
    