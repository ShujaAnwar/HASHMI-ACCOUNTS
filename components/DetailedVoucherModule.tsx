import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Account,
  AccountType,
  AppConfig,
  DetailedVoucher,
} from '../types';
import { getAccounts } from '../services/db';
import { DetailedVoucherService } from '../services/DetailedVoucherService';
import DetailedVoucherForm from './DetailedVoucherForm';
import DetailedVoucherDocument from './DetailedVoucherDocument';
import DetailedVoucherVerification from './DetailedVoucherVerification';
import {
  computePaxSummary,
  computeTotalNights,
  DETAILED_VOUCHER_SQL_SCHEMA,
  DETAILED_VOUCHER_TYPE_LABELS,
  formatSlashVoucherDate,
} from '../utils/detailedVoucherDefaults';
import {
  downloadPdfBlob,
  generateA4PdfFromElement,
  printA4ElementFitToPage,
} from '../utils/voucherPdf';
import { getDetailedVoucherVerificationUrl } from '../utils/voucherQrHelper';

interface DetailedVoucherModuleProps {
  config: AppConfig;
  refreshKey?: number;
}

const DetailedVoucherModule: React.FC<DetailedVoucherModuleProps> = ({
  config,
  refreshKey,
}) => {
  const [vouchers, setVouchers] = useState<DetailedVoucher[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [usingLocalFallback, setUsingLocalFallback] = useState<boolean>(false);
  const [syncErrorMsg, setSyncErrorMsg] = useState<string | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [missingLedgerVoucherNos, setMissingLedgerVoucherNos] = useState<string[]>([]);
  const [isSyncingCloud, setIsSyncingCloud] = useState<boolean>(false);

  const [viewMode, setViewMode] = useState<'LIST' | 'FORM'>('LIST');
  const [editingVoucher, setEditingVoucher] = useState<DetailedVoucher | null>(
    null
  );
  const [isDuplicating, setIsDuplicating] = useState<boolean>(false);
  const [inspectingVoucher, setInspectingVoucher] =
    useState<DetailedVoucher | null>(null);
  const [verifyingVoucher, setVerifyingVoucher] =
    useState<DetailedVoucher | null>(null);
  const [showAuditModal, setShowAuditModal] = useState<DetailedVoucher | null>(
    null
  );

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterTypeLabel, setFilterTypeLabel] = useState('');
  const [filterCustomerId, setFilterCustomerId] = useState('');
  const [filterVendorId, setFilterVendorId] = useState('');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');

  // PDF / Share States
  const [isDownloading, setIsDownloading] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  const documentRef = useRef<HTMLDivElement>(null);
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const [previewScale, setPreviewScale] = useState(1);

  const customers = useMemo(
    () => accounts.filter((a) => a.type === AccountType.CUSTOMER),
    [accounts]
  );
  const vendors = useMemo(
    () => accounts.filter((a) => a.type === AccountType.VENDOR),
    [accounts]
  );

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3500);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [accs, initialList] = await Promise.all([
        getAccounts(true),
        DetailedVoucherService.getAll(),
      ]);
      let list = initialList;
      let pendingCount = DetailedVoucherService.getPendingSyncCount();
      let syncErr = DetailedVoucherService.getLastSyncError();
      let missingNos =
        await DetailedVoucherService.getMissingCloudVoucherNumbers(
          list.map((v) => v.voucherNo)
        );

      // If posted [DV] ledger entries exist in Supabase for vouchers not yet in detailed_vouchers,
      // auto-reconstruct their voucher records so they appear immediately in the live app table.
      if (missingNos.length > 0 && pendingCount === 0) {
        const recRes =
          await DetailedVoucherService.recoverMissingVouchersFromLedger(accs);
        if (recRes.recovered > 0) {
          list = await DetailedVoucherService.getAll();
          pendingCount = DetailedVoucherService.getPendingSyncCount();
          missingNos =
            await DetailedVoucherService.getMissingCloudVoucherNumbers(
              list.map((v) => v.voucherNo)
            );
        } else if (recRes.error && !syncErr) {
          syncErr = recRes.error;
        }
      }

      setAccounts(accs);
      setVouchers(list);
      setUsingLocalFallback(DetailedVoucherService.isUsingLocalFallback());
      setSyncErrorMsg(syncErr);
      setPendingSyncCount(pendingCount);
      setMissingLedgerVoucherNos(missingNos);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleRecoverFromLedger = async () => {
    setIsSyncingCloud(true);
    try {
      const res =
        await DetailedVoucherService.recoverMissingVouchersFromLedger(accounts);
      await loadData();
      if (res.recovered > 0) {
        showToast(
          `Recovered ${res.recovered} detailed voucher(s) from ledger entries.`
        );
      } else if (res.error) {
        showToast(res.error);
      } else {
        showToast('No missing detailed vouchers found in ledger.');
      }
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const handleSyncToCloud = async () => {
    setIsSyncingCloud(true);
    try {
      const res = await DetailedVoucherService.syncPendingToCloud();
      await loadData();
      if (res.synced > 0 && res.failed === 0) {
        showToast(`Synced ${res.synced} detailed voucher(s) to Supabase cloud.`);
      } else if (res.failed > 0) {
        showToast(
          res.error ||
            `Cloud sync failed for ${res.failed} voucher(s). Run SQL schema in Supabase.`
        );
      } else {
        showToast('All local detailed vouchers are already synced.');
      }
    } finally {
      setIsSyncingCloud(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [loadData, refreshKey]);

  useEffect(() => {
    if (!inspectingVoucher) {
      setPreviewScale(1);
      return;
    }
    const updateScale = () => {
      const hostWidth =
        previewContainerRef.current?.clientWidth || window.innerWidth - 32;
      setPreviewScale(hostWidth > 0 && hostWidth < 794 ? hostWidth / 794 : 1);
    };
    const raf = requestAnimationFrame(updateScale);
    window.addEventListener('resize', updateScale);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateScale);
    };
  }, [inspectingVoucher]);

  const getVoucherVendorIds = (v: DetailedVoucher): string[] => {
    const ids = new Set<string>();
    if (v.vendorId) ids.add(v.vendorId);
    (v.accommodations || []).forEach((a) => {
      if (a.vendorId) ids.add(a.vendorId);
    });
    if (v.visaDetails?.vendorId) ids.add(v.visaDetails.vendorId);
    (v.transports || []).forEach((t) => {
      if (t.vendorId) ids.add(t.vendorId);
    });
    if (v.ticketDetails?.vendorId) ids.add(v.ticketDetails.vendorId);
    return Array.from(ids);
  };

  const filteredVouchers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return vouchers.filter((v) => {
      const voucherVendorIds = getVoucherVendorIds(v);
      if (
        filterTypeLabel &&
        (v.typeLabel || '').toUpperCase() !== filterTypeLabel.toUpperCase()
      ) {
        return false;
      }
      if (filterCustomerId && v.customerId !== filterCustomerId) return false;
      if (filterVendorId && !voucherVendorIds.includes(filterVendorId)) {
        return false;
      }
      if (filterDateFrom && v.voucherDate < filterDateFrom) return false;
      if (filterDateTo && v.voucherDate > filterDateTo) return false;

      if (!q) return true;
      const custName =
        accounts.find((a) => a.id === v.customerId)?.name?.toLowerCase() || '';
      const vendNames = voucherVendorIds
        .map((id) => accounts.find((a) => a.id === id)?.name?.toLowerCase() || '')
        .filter(Boolean)
        .join(' ');
      const mutamerMatch = (v.mutamers || []).some(
        (m) =>
          m.mutamerName.toLowerCase().includes(q) ||
          m.passportNo.toLowerCase().includes(q) ||
          m.pnr.toLowerCase().includes(q)
      );
      const hotelMatch = (v.accommodations || []).some((a) =>
        a.hotelName.toLowerCase().includes(q)
      );
      const transportMatch = (v.transports || []).some(
        (t) =>
          (t.sector || '').toLowerCase().includes(q) ||
          (t.driverName || '').toLowerCase().includes(q) ||
          (t.transporter || '').toLowerCase().includes(q)
      );
      const ticketMatch =
        (v.ticketDetails?.airline || '').toLowerCase().includes(q) ||
        (v.ticketDetails?.pnrOrTicketNo || '').toLowerCase().includes(q) ||
        (v.ticketDetails?.sector || '').toLowerCase().includes(q);

      return (
        v.voucherNo.toLowerCase().includes(q) ||
        (v.manualNo || '').toLowerCase().includes(q) ||
        (v.bookingRef || '').toLowerCase().includes(q) ||
        v.familyHead.toLowerCase().includes(q) ||
        v.packageCode.toLowerCase().includes(q) ||
        custName.includes(q) ||
        vendNames.includes(q) ||
        mutamerMatch ||
        hotelMatch ||
        transportMatch ||
        ticketMatch
      );
    });
  }, [
    vouchers,
    accounts,
    searchTerm,
    filterTypeLabel,
    filterCustomerId,
    filterVendorId,
    filterDateFrom,
    filterDateTo,
  ]);

  const stats = useMemo(() => {
    const totalTransports = vouchers.reduce(
      (sum, v) => sum + (v.transports?.length || 0),
      0
    );
    const totalPax = vouchers.reduce(
      (sum, v) => sum + (v.mutamers?.length || 0),
      0
    );
    const totalNights = vouchers.reduce(
      (sum, v) => sum + computeTotalNights(v.accommodations || []),
      0
    );
    return {
      total: vouchers.length,
      totalTransports,
      totalPax,
      totalNights,
    };
  }, [vouchers]);

  const handleDownloadPDF = async () => {
    if (!documentRef.current || !inspectingVoucher) return;
    setIsDownloading(true);
    try {
      const safeName = `${inspectingVoucher.voucherNo}-${inspectingVoucher.familyHead || 'Voucher'}`
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .slice(0, 60);
      const { blob, fileName } = await generateA4PdfFromElement(
        documentRef.current,
        `${safeName}.pdf`,
        { preserveMinHeight: false, fitSinglePage: true, marginMm: 6 }
      );
      downloadPdfBlob(blob, fileName);
      showToast('Single-page A4 PDF downloaded successfully.');
    } catch (err: any) {
      showToast(err?.message || 'PDF export failed.');
    } finally {
      setIsDownloading(false);
    }
  };

  const handleWhatsAppShare = async () => {
    if (!inspectingVoucher) return;
    setIsSharing(true);
    try {
      const verifyUrl = getDetailedVoucherVerificationUrl(
        inspectingVoucher,
        config
      );
      const totalNights = computeTotalNights(inspectingVoucher.accommodations);
      const text = [
        `*${inspectingVoucher.brandName || config.companyName}*`,
        `Voucher No: *${inspectingVoucher.voucherNo}*`,
        `Family Head: ${inspectingVoucher.familyHead}`,
        `Date: ${formatSlashVoucherDate(inspectingVoucher.voucherDate)} | Nights: ${totalNights}`,
        `Verify Online: ${verifyUrl}`,
      ].join('\n');

      if (documentRef.current && navigator.share) {
        try {
          const { blob, fileName } = await generateA4PdfFromElement(
            documentRef.current,
            `${inspectingVoucher.voucherNo}.pdf`,
            { preserveMinHeight: false, fitSinglePage: true, marginMm: 6 }
          );
          const file = new File([blob], fileName, { type: 'application/pdf' });
          if (
            navigator.canShare &&
            navigator.canShare({ files: [file] })
          ) {
            await navigator.share({
              title: `Voucher ${inspectingVoucher.voucherNo}`,
              text,
              files: [file],
            });
            setIsSharing(false);
            return;
          }
        } catch {
          // Fall through to WhatsApp link
        }
      }

      const rawPhone = (inspectingVoucher.whatsapp || '').replace(/\D/g, '');
      const waLink = rawPhone
        ? `https://wa.me/${rawPhone}?text=${encodeURIComponent(text)}`
        : `https://wa.me/?text=${encodeURIComponent(text)}`;
      window.open(waLink, '_blank', 'noopener,noreferrer');
    } finally {
      setIsSharing(false);
    }
  };

  const handleEmailSend = () => {
    if (!inspectingVoucher) return;
    const verifyUrl = getDetailedVoucherVerificationUrl(
      inspectingVoucher,
      config
    );
    const subject = `${inspectingVoucher.brandName || config.companyName} - Voucher ${inspectingVoucher.voucherNo} (${inspectingVoucher.familyHead})`;
    const body = [
      `Assalam-o-Alaikum,`,
      ``,
      `Please find your travel voucher details below:`,
      `Voucher No: ${inspectingVoucher.voucherNo}`,
      `Family Head: ${inspectingVoucher.familyHead}`,
      `Package: ${inspectingVoucher.packageName} ${inspectingVoucher.packageCode}`,
      `Total Nights: ${computeTotalNights(inspectingVoucher.accommodations)}`,
      ``,
      `Digital Verification Link:`,
      verifyUrl,
      ``,
      `Regards,`,
      `${inspectingVoucher.brandName || config.companyName}`,
    ].join('\n');

    window.location.href = `mailto:?subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(body)}`;
  };

  const handleDelete = async (voucher: DetailedVoucher) => {
    if (!window.confirm(`Delete Detailed Voucher "${voucher.voucherNo}"?`)) return;

    await DetailedVoucherService.delete(voucher.id);
    await loadData();
    showToast(`Voucher ${voucher.voucherNo} deleted.`);
  };

  if (viewMode === 'FORM') {
    return (
      <DetailedVoucherForm
        config={config}
        accounts={accounts}
        initialVoucher={editingVoucher}
        isDuplicate={isDuplicating}
        onSaveSuccess={async (saved) => {
          setViewMode('LIST');
          setEditingVoucher(null);
          setIsDuplicating(false);
          setSearchTerm('');
          setFilterTypeLabel('');
          setFilterCustomerId('');
          setFilterVendorId('');
          setFilterDateFrom('');
          setFilterDateTo('');
          await loadData();
          setInspectingVoucher(saved);
          showToast(`Voucher ${saved.voucherNo} saved.`);
        }}
        onCancel={() => {
          setViewMode('LIST');
          setEditingVoucher(null);
          setIsDuplicating(false);
        }}
      />
    );
  }

  return (
    <div className="space-y-5">
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-[200] bg-slate-900 text-white px-5 py-3 rounded-xl shadow-xl text-xs font-bold">
          {toastMsg}
        </div>
      )}

      {/* Supabase SQL migration / sync notice when running on local fallback, pending sync, or missing cloud rows */}
      {(usingLocalFallback ||
        pendingSyncCount > 0 ||
        missingLedgerVoucherNos.length > 0) && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
          <div className="text-xs text-amber-900 dark:text-amber-200 space-y-1">
            <div>
              <strong className="uppercase tracking-wide">
                Cloud Database Sync Pending
                {pendingSyncCount > 0 ? ` (${pendingSyncCount})` : ''}:
              </strong>{' '}
              {pendingSyncCount > 0 || usingLocalFallback
                ? 'Detailed Vouchers are saved in this browser and need cloud sync to appear on the live app.'
                : `Ledger entries found for ${missingLedgerVoucherNos.join(', ')}, but those voucher rows are not in Supabase detailed_vouchers yet. Open the browser/AI Studio tab where they were created (it auto-syncs now), or run Copy SQL Schema in Supabase SQL Editor.`}
              {syncErrorMsg ? ` (${syncErrorMsg})` : ''}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {pendingSyncCount > 0 && (
              <button
                type="button"
                onClick={handleSyncToCloud}
                disabled={isSyncingCloud}
                className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                {isSyncingCloud ? 'Syncing...' : 'Sync to Cloud'}
              </button>
            )}
            {missingLedgerVoucherNos.length > 0 && (
              <button
                type="button"
                onClick={handleRecoverFromLedger}
                disabled={isSyncingCloud}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50 transition-colors"
              >
                {isSyncingCloud ? 'Recovering...' : 'Recover from Ledger'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(DETAILED_VOUCHER_SQL_SCHEMA);
                showToast('Detailed Voucher SQL copied to clipboard!');
              }}
              className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 transition-colors"
            >
              Copy SQL Schema
            </button>
          </div>
        </div>
      )}

      {/* Header + Create Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Detailed Accommodation Vouchers
          </h2>
          <p className="text-xs text-slate-500">
            Standalone Mutamer, Hotel, Transport, Flight & Urdu Terms Voucher Manager
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingVoucher(null);
            setIsDuplicating(false);
            setViewMode('FORM');
          }}
          className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold uppercase tracking-wider shadow-lg shadow-blue-500/20 transition-all"
        >
          + New Detailed Voucher
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 no-print">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Total Vouchers
          </span>
          <p className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-1">
            {stats.total}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Transport Sectors
          </span>
          <p className="text-2xl font-extrabold text-emerald-600 tabular-nums mt-1">
            {stats.totalTransports}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Total Mutamers
          </span>
          <p className="text-2xl font-extrabold text-blue-600 tabular-nums mt-1">
            {stats.totalPax}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Total Hotel Nights
          </span>
          <p className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-1">
            {stats.totalNights}
          </p>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 no-print">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-3">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search voucher #, family head, passport, hotel, sector, PNR..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="md:col-span-2">
            <select
              value={filterTypeLabel}
              onChange={(e) => setFilterTypeLabel(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
            >
              <option value="">All Package Types</option>
              {DETAILED_VOUCHER_TYPE_LABELS.map((lbl) => (
                <option key={lbl} value={lbl}>
                  {lbl}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              value={filterCustomerId}
              onChange={(e) => setFilterCustomerId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
            >
              <option value="">All Customers</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              value={filterVendorId}
              onChange={(e) => setFilterVendorId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
            >
              <option value="">All Vendors</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3 flex gap-1.5">
            <input
              type="date"
              value={filterDateFrom}
              onChange={(e) => setFilterDateFrom(e.target.value)}
              title="From Date"
              className="w-1/2 px-2 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold outline-none"
            />
            <input
              type="date"
              value={filterDateTo}
              onChange={(e) => setFilterDateTo(e.target.value)}
              title="To Date"
              className="w-1/2 px-2 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold outline-none"
            />
          </div>
        </div>
      </div>

      {/* Voucher List */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm no-print">
        {loading ? (
          <div className="py-16 text-center text-xs font-bold text-slate-400">
            Loading detailed vouchers...
          </div>
        ) : filteredVouchers.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <p className="text-sm font-bold text-slate-500">
              No detailed vouchers found.
            </p>
            <button
              type="button"
              onClick={() => {
                setEditingVoucher(null);
                setIsDuplicating(false);
                setViewMode('FORM');
              }}
              className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 transition-colors"
            >
              Create First Detailed Voucher
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-[10px] uppercase font-extrabold text-slate-500">
                  <th className="py-3.5 px-4">Voucher # / Date</th>
                  <th className="py-3.5 px-4">Family Head & Package</th>
                  <th className="py-3.5 px-4">Customer / Vendor</th>
                  <th className="py-3.5 px-4">PAX & Nights</th>
                  <th className="py-3.5 px-4">Included Modules</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredVouchers.map((v) => {
                  const cust = accounts.find((a) => a.id === v.customerId);
                  const vendorNames = getVoucherVendorIds(v)
                    .map((id) => accounts.find((a) => a.id === id)?.name)
                    .filter((name): name is string => Boolean(name));
                  const vendorLabel =
                    vendorNames.length > 0 ? vendorNames.join(', ') : 'N/A';
                  const pax = computePaxSummary(v.mutamers || []);
                  const nights = computeTotalNights(v.accommodations || []);
                  const hasVisa =
                    Boolean(v.visaDetails?.sendToEmbassy) ||
                    (v.visaDetails?.applicants?.length || 0) > 0;
                  const hasTransport = (v.transports?.length || 0) > 0;
                  const hasFlights =
                    (v.flights?.length || 0) > 0 ||
                    Boolean(v.ticketDetails?.pnrOrTicketNo);
                  const mult = v.currency === 'SAR' ? Number(v.roe) || 1 : 1;
                  const custPKR = Math.round((Number(v.customerAmount) || 0) * mult);
                  const vendPKR = Math.round((Number(v.vendorAmount) || 0) * mult);
                  return (
                    <tr
                      key={v.id}
                      className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-extrabold text-slate-900 dark:text-white tabular-nums">
                          {v.voucherNo}
                        </div>
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          {formatSlashVoucherDate(v.voucherDate)}
                          {v.manualNo ? ` • Manual: ${v.manualNo}` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {v.familyHead || '-'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {v.typeLabel}
                          {v.packageCode ? ` • ${v.packageCode}` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          C: {cust?.name || 'N/A'}
                          {custPKR > 0 && (
                            <span className="ml-1.5 text-[10px] font-extrabold text-emerald-600 tabular-nums">
                              (Dr {custPKR.toLocaleString()})
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          V: {vendorLabel}
                          {vendPKR > 0 && (
                            <span className="ml-1.5 text-[10px] font-bold text-rose-500 tabular-nums">
                              (Cr {vendPKR.toLocaleString()})
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 tabular-nums">
                        <div className="font-bold text-slate-800 dark:text-slate-200">
                          {pax.total} PAX ({nights} Nights)
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {(v.accommodations || [])
                            .map((a) => a.hotelName)
                            .filter(Boolean)
                            .join(', ') || '-'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap gap-1 text-[9.5px] font-bold">
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                            Hotel
                          </span>
                          {hasVisa && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                              Visa
                            </span>
                          )}
                          {hasTransport && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Transport
                            </span>
                          )}
                          {hasFlights && (
                            <span className="px-1.5 py-0.5 rounded bg-cyan-50 text-cyan-700 border border-cyan-200">
                              Ticket/Flight
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectingVoucher(v)}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-bold hover:bg-blue-100"
                            title="View & Print/PDF"
                          >
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingVoucher(v);
                              setIsDuplicating(false);
                              setViewMode('FORM');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold hover:bg-slate-200"
                            title="Edit Voucher"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingVoucher(v);
                              setIsDuplicating(true);
                              setViewMode('FORM');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-bold hover:bg-indigo-100"
                            title="Duplicate Voucher"
                          >
                            Duplicate
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowAuditModal(v)}
                            className="px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 font-bold hover:bg-slate-200"
                            title="Audit History"
                          >
                            Log
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(v)}
                            className="px-2 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 font-bold hover:bg-rose-100"
                            title="Delete Voucher"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* A4 DOCUMENT INSPECTOR MODAL */}
      {inspectingVoucher && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/90 backdrop-blur-md md:p-4 overflow-hidden print:static print:overflow-visible print:p-0 print:bg-white print:block">
          <div className="bg-white dark:bg-slate-900 w-full md:max-w-5xl h-full md:h-auto md:max-h-[94vh] md:rounded-3xl shadow-2xl flex flex-col print:max-h-none print:h-auto print:w-full print:max-w-none print:shadow-none print:rounded-none">
            <div className="no-print p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/60">
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-sm text-slate-900 dark:text-white">
                  {inspectingVoucher.voucherNo}
                </span>
                <span className="text-xs font-semibold text-slate-500">
                  {inspectingVoucher.familyHead}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVerifyingVoucher(inspectingVoucher)}
                  className="px-3 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700"
                >
                  QR Link
                </button>
                <button
                  type="button"
                  onClick={() =>
                    printA4ElementFitToPage(
                      documentRef.current,
                      `${inspectingVoucher.voucherNo}-${inspectingVoucher.familyHead || 'Voucher'}`,
                      {
                        desktopWidthPx: 794,
                        marginTopBottomMm: 8,
                        marginLeftRightMm: 8,
                        orientation: 'portrait',
                        fitSinglePage: true,
                        preserveMinHeight: false,
                      }
                    )
                  }
                  className="px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
                >
                  Print
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPDF}
                  disabled={isDownloading}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold disabled:opacity-50"
                >
                  {isDownloading ? 'Generating...' : 'PDF'}
                </button>
                <button
                  type="button"
                  onClick={handleWhatsAppShare}
                  disabled={isSharing}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
                >
                  WhatsApp
                </button>
                <button
                  type="button"
                  onClick={handleEmailSend}
                  className="px-3.5 py-2 rounded-xl bg-slate-700 text-white text-xs font-bold hover:bg-slate-800"
                >
                  Email
                </button>
                <button
                  type="button"
                  onClick={() => setInspectingVoucher(null)}
                  className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto print:overflow-visible py-6 px-3 sm:px-6 bg-slate-100 dark:bg-slate-950/40 print:bg-white print:p-0">
              <div ref={previewContainerRef} className="max-w-[794px] mx-auto">
                <div
                  className="print:transform-none print:w-auto"
                  style={
                    previewScale < 1
                      ? {
                          width: '794px',
                          transform: `scale(${previewScale})`,
                          transformOrigin: 'top left',
                        }
                      : undefined
                  }
                >
                  <DetailedVoucherDocument
                    voucher={inspectingVoucher}
                    config={config}
                    customerAccount={accounts.find(
                      (a) => a.id === inspectingVoucher.customerId
                    )}
                    vendorAccount={accounts.find(
                      (a) => a.id === inspectingVoucher.vendorId
                    )}
                    documentRef={documentRef}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* QR Verification Modal */}
      {verifyingVoucher && (
        <DetailedVoucherVerification
          voucherObj={verifyingVoucher}
          config={config}
          accounts={accounts}
          onClose={() => setVerifyingVoucher(null)}
        />
      )}

      {/* Audit Log Modal */}
      {showAuditModal && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/80 p-4">
          <div className="bg-white dark:bg-slate-900 w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Audit History — {showAuditModal.voucherNo}
              </h3>
              <button
                type="button"
                onClick={() => setShowAuditModal(null)}
                className="text-xs font-bold text-slate-500 hover:text-slate-800"
              >
                Close
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto space-y-2.5">
              {(showAuditModal.auditLog || []).length === 0 ? (
                <p className="text-xs text-slate-400">No audit history logged yet.</p>
              ) : (
                [...showAuditModal.auditLog].reverse().map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                  >
                    <div className="flex justify-between font-bold text-slate-800 dark:text-slate-200">
                      <span>{entry.action}</span>
                      <span className="text-[11px] text-slate-400">
                        {new Date(entry.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 mt-1">
                      {entry.summary}
                    </p>
                    <p className="text-[10px] text-slate-400 mt-1">
                      By: {entry.user}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DetailedVoucherModule;
