import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Account,
  AccountType,
  AppConfig,
  DetailedVoucher,
  DetailedVoucherAccommodation,
  DetailedVoucherFlight,
  DetailedVoucherMutamer,
  DetailedVoucherStatus,
  DetailedVoucherTransport,
} from '../types';
import { SearchableAccountSelect } from './SearchableAccountSelect';
import DetailedVoucherDocument from './DetailedVoucherDocument';
import { DetailedVoucherService } from '../services/DetailedVoucherService';
import {
  calculateDetailedNights,
  computePaxSummary,
  computeTotalNights,
  DEFAULT_DETAILED_VOUCHER_PREFIX,
  DEFAULT_DETAILED_VOUCHER_URDU_TERMS,
  DETAILED_VOUCHER_CITIES,
  DETAILED_VOUCHER_FLIGHT_SECTORS,
  DETAILED_VOUCHER_MEALS,
  DETAILED_VOUCHER_ROOM_TYPES,
  DETAILED_VOUCHER_TRANSPORT_TYPES,
  DETAILED_VOUCHER_TRANSPORTERS,
  DETAILED_VOUCHER_TYPE_LABELS,
  DETAILED_VOUCHER_VIEWS,
  isValidPassportFormat,
} from '../utils/detailedVoucherDefaults';

interface DetailedVoucherFormProps {
  config: AppConfig;
  accounts: Account[];
  initialVoucher?: DetailedVoucher | null;
  isDuplicate?: boolean;
  onSaveSuccess: (saved: DetailedVoucher) => void;
  onCancel: () => void;
}

const makeRowId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const createEmptyMutamer = (): DetailedVoucherMutamer => ({
  id: makeRowId(),
  passportNo: '',
  mutamerName: '',
  gender: 'M',
  paxType: 'Adult',
  bed: 'Yes',
  mofaNo: '',
  grpNo: '0',
  visaNo: '',
  pnr: '',
});

const createEmptyAccommodation = (): DetailedVoucherAccommodation => ({
  id: makeRowId(),
  city: 'Madinah',
  hotelName: '',
  orSimilar: false,
  view: 'Standard',
  meal: 'RO',
  confirmationNo: '',
  roomType: 'Sharing (Gender)',
  checkin: '',
  checkout: '',
  nights: 0,
});

const createEmptyTransport = (): DetailedVoucherTransport => ({
  id: makeRowId(),
  travelDate: '',
  transporter: 'COMPANY TRANSPORT',
  transportType: 'Self Transport',
  description: 'SELF',
});

const createEmptyFlight = (direction: 'departure' | 'arrival'): DetailedVoucherFlight => ({
  id: makeRowId(),
  direction,
  flightNo: '',
  sector: direction === 'departure' ? 'ISB-MED' : 'MED-ISB',
  depDatetime: '',
  arrDatetime: '',
});

const DetailedVoucherForm: React.FC<DetailedVoucherFormProps> = ({
  config,
  accounts,
  initialVoucher,
  isDuplicate = false,
  onSaveSuccess,
  onCancel,
}) => {
  const isEditingExisting = Boolean(initialVoucher?.id && !isDuplicate);
  const wasInitiallyApproved =
    isEditingExisting && initialVoucher?.status === 'Approved';

  const customers = useMemo(
    () => accounts.filter((a) => a.type === AccountType.CUSTOMER),
    [accounts]
  );
  const vendors = useMemo(
    () => accounts.filter((a) => a.type === AccountType.VENDOR),
    [accounts]
  );

  const defaultTerms = useMemo(() => {
    if (
      initialVoucher?.termsList &&
      initialVoucher.termsList.length > 0
    ) {
      return initialVoucher.termsList;
    }
    if (
      config.detailedVoucherUrduTerms &&
      config.detailedVoucherUrduTerms.length > 0
    ) {
      return config.detailedVoucherUrduTerms;
    }
    return DEFAULT_DETAILED_VOUCHER_URDU_TERMS;
  }, [initialVoucher, config.detailedVoucherUrduTerms]);

  const [voucherNo, setVoucherNo] = useState(
    isEditingExisting ? initialVoucher?.voucherNo || '' : ''
  );
  const [manualNo, setManualNo] = useState(initialVoucher?.manualNo || '');
  const [voucherDate, setVoucherDate] = useState(
    initialVoucher?.voucherDate || new Date().toISOString().split('T')[0]
  );
  const [customerId, setCustomerId] = useState(initialVoucher?.customerId || '');
  const [vendorId, setVendorId] = useState(initialVoucher?.vendorId || '');
  const [brandName, setBrandName] = useState(
    initialVoucher?.brandName || config.companyName || ''
  );
  const [typeLabel, setTypeLabel] = useState(
    initialVoucher?.typeLabel || 'ONLY ACCOMMODATION'
  );
  const [packageName, setPackageName] = useState(
    initialVoucher?.packageName || ''
  );
  const [packageCode, setPackageCode] = useState(
    initialVoucher?.packageCode || ''
  );
  const [whatsapp, setWhatsapp] = useState(
    initialVoucher?.whatsapp || config.companyCell || ''
  );
  const [familyHead, setFamilyHead] = useState(initialVoucher?.familyHead || '');
  const [status, setStatus] = useState<DetailedVoucherStatus>(
    isDuplicate ? 'Draft' : initialVoucher?.status || 'Draft'
  );
  const [specialInstructions, setSpecialInstructions] = useState(
    initialVoucher?.specialInstructions || ''
  );
  const [termsList, setTermsList] = useState<string[]>(defaultTerms);
  const [mutamers, setMutamers] = useState<DetailedVoucherMutamer[]>(
    initialVoucher?.mutamers && initialVoucher.mutamers.length > 0
      ? initialVoucher.mutamers.map((m) => ({
          ...m,
          id: isDuplicate ? makeRowId() : m.id,
        }))
      : [createEmptyMutamer()]
  );
  const [accommodations, setAccommodations] = useState<
    DetailedVoucherAccommodation[]
  >(
    initialVoucher?.accommodations && initialVoucher.accommodations.length > 0
      ? initialVoucher.accommodations.map((a) => ({
          ...a,
          id: isDuplicate ? makeRowId() : a.id,
        }))
      : [createEmptyAccommodation()]
  );
  const [transports, setTransports] = useState<DetailedVoucherTransport[]>(
    initialVoucher?.transports && initialVoucher.transports.length > 0
      ? initialVoucher.transports.map((t) => ({
          ...t,
          id: isDuplicate ? makeRowId() : t.id,
        }))
      : [createEmptyTransport()]
  );
  const [flights, setFlights] = useState<DetailedVoucherFlight[]>(
    initialVoucher?.flights && initialVoucher.flights.length > 0
      ? initialVoucher.flights.map((f) => ({
          ...f,
          id: isDuplicate ? makeRowId() : f.id,
        }))
      : [createEmptyFlight('departure'), createEmptyFlight('arrival')]
  );

  const [hotelSuggestions, setHotelSuggestions] = useState<string[]>([]);
  const [showLivePreview, setShowLivePreview] = useState<boolean>(true);
  const [approvedEditConfirmed, setApprovedEditConfirmed] = useState<boolean>(false);
  const [editReason, setEditReason] = useState<string>('');
  const [staffEmail, setStaffEmail] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [importFeedback, setImportFeedback] = useState<string>('');

  const excelInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    DetailedVoucherService.getSavedHotelSuggestions().then(setHotelSuggestions);
    DetailedVoucherService.getCurrentStaffEmail().then(setStaffEmail);

    if (!isEditingExisting) {
      DetailedVoucherService.generateNextVoucherNo(
        config.detailedVoucherPrefix || DEFAULT_DETAILED_VOUCHER_PREFIX
      ).then(setVoucherNo);
    }
  }, [isEditingExisting, config.detailedVoucherPrefix]);

  const paxStats = useMemo(() => computePaxSummary(mutamers), [mutamers]);
  const totalNights = useMemo(
    () => computeTotalNights(accommodations),
    [accommodations]
  );

  const departureFlights = useMemo(
    () => flights.filter((f) => f.direction === 'departure'),
    [flights]
  );
  const arrivalFlights = useMemo(
    () => flights.filter((f) => f.direction === 'arrival'),
    [flights]
  );

  const previewVoucher: DetailedVoucher = useMemo(
    () => ({
      id: isEditingExisting && initialVoucher?.id ? initialVoucher.id : 'preview-temp',
      voucherNo: voucherNo || 'UB-PREVIEW',
      manualNo,
      voucherDate,
      customerId,
      vendorId,
      brandName,
      typeLabel,
      packageName,
      packageCode,
      whatsapp,
      familyHead,
      status,
      specialInstructions,
      termsList,
      mutamers,
      accommodations,
      transports,
      flights,
      auditLog: initialVoucher?.auditLog || [],
    }),
    [
      isEditingExisting,
      initialVoucher,
      voucherNo,
      manualNo,
      voucherDate,
      customerId,
      vendorId,
      brandName,
      typeLabel,
      packageName,
      packageCode,
      whatsapp,
      familyHead,
      status,
      specialInstructions,
      termsList,
      mutamers,
      accommodations,
      transports,
      flights,
    ]
  );

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === customerId),
    [customers, customerId]
  );

  const updateMutamer = (
    id: string,
    patch: Partial<DetailedVoucherMutamer>
  ) => {
    setMutamers((prev) =>
      prev.map((m) => (m.id === id ? { ...m, ...patch } : m))
    );
  };

  const updateAccommodation = (
    id: string,
    patch: Partial<DetailedVoucherAccommodation>
  ) => {
    setAccommodations((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const next = { ...row, ...patch };
        if (patch.checkin !== undefined || patch.checkout !== undefined) {
          const calc = calculateDetailedNights(next.checkin, next.checkout);
          next.nights = calc > 0 ? calc : 0;
        }
        return next;
      })
    );
  };

  const updateTransport = (
    id: string,
    patch: Partial<DetailedVoucherTransport>
  ) => {
    setTransports((prev) =>
      prev.map((t) => (t.id === id ? { ...t, ...patch } : t))
    );
  };

  const updateFlight = (id: string, patch: Partial<DetailedVoucherFlight>) => {
    setFlights((prev) =>
      prev.map((f) => (f.id === id ? { ...f, ...patch } : f))
    );
  };

  const handleRegenerateVoucherNo = async () => {
    const nextNo = await DetailedVoucherService.generateNextVoucherNo(
      config.detailedVoucherPrefix || DEFAULT_DETAILED_VOUCHER_PREFIX
    );
    setVoucherNo(nextNo);
  };

  const handleDownloadMutamerSampleExcel = () => {
    const sampleRows = [
      {
        Passport: 'GY523621',
        MutamerName: 'Tanveer Hussain',
        Gender: 'M',
        PAX: 'Adult',
        Bed: 'Yes',
        MOFA: '',
        GRP: '0',
        Visa: '',
        PNR: '',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Mutamers');
    XLSX.writeFile(wb, 'mutamers_import_template.xlsx');
  };

  const handleImportMutamersExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = evt.target?.result;
        const wb = XLSX.read(data, { type: 'binary' });
        const firstSheet = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<Record<string, any>>(firstSheet);

        const parsed: DetailedVoucherMutamer[] = rows
          .map((r) => {
            const getField = (keys: string[]) => {
              for (const k of Object.keys(r)) {
                if (keys.includes(k.trim().toLowerCase())) return r[k];
              }
              return '';
            };

            const name = String(
              getField(['mutamer name', 'mutamername', 'name', 'pax name']) || ''
            ).trim();
            const passport = String(
              getField(['passport', 'passport no', 'passportno', 'passport number']) || ''
            )
              .trim()
              .toUpperCase();

            if (!name && !passport) return null;

            const rawG = String(getField(['g', 'gender']) || 'M')
              .trim()
              .toUpperCase();
            const rawPax = String(getField(['pax', 'pax type', 'paxtype']) || 'Adult')
              .trim()
              .toLowerCase();
            const rawBed = String(getField(['bed']) || 'Yes')
              .trim()
              .toLowerCase();

            return {
              id: makeRowId(),
              passportNo: passport,
              mutamerName: name,
              gender: rawG.startsWith('F') ? 'F' : 'M',
              paxType: rawPax.includes('child')
                ? 'Child'
                : rawPax.includes('inf')
                  ? 'Infant'
                  : 'Adult',
              bed: rawBed === 'no' || rawBed === 'n' || rawBed === '0' ? 'No' : 'Yes',
              mofaNo: String(getField(['mofa', 'mofa #', 'mofa no']) || ''),
              grpNo: String(getField(['grp', 'grp #', 'grp no']) || '0'),
              visaNo: String(getField(['visa', 'visa #', 'visa no']) || ''),
              pnr: String(getField(['pnr']) || '').toUpperCase(),
            } as DetailedVoucherMutamer;
          })
          .filter(Boolean) as DetailedVoucherMutamer[];

        if (parsed.length === 0) {
          setImportFeedback('No valid mutamer rows found in Excel file.');
        } else {
          setMutamers((prev) => {
            const nonEmptyExisting = prev.filter(
              (m) => m.mutamerName.trim() || m.passportNo.trim()
            );
            return [...nonEmptyExisting, ...parsed];
          });
          if (!familyHead && parsed[0]?.mutamerName) {
            setFamilyHead(parsed[0].mutamerName);
          }
          setImportFeedback(`Imported ${parsed.length} mutamer(s) from Excel.`);
        }
      } catch (err) {
        console.error('Excel import error:', err);
        setImportFeedback('Failed to read Excel file. Please use .xlsx or .csv format.');
      } finally {
        if (excelInputRef.current) excelInputRef.current.value = '';
      }
    };
    reader.readAsBinaryString(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: string[] = [];

    if (!customerId) nextErrors.push('Customer selection is mandatory.');
    if (!vendorId) nextErrors.push('Vendor selection is mandatory.');
    if (!voucherNo.trim()) nextErrors.push('Voucher / Booking No is required.');

    const isUnique = await DetailedVoucherService.isVoucherNoUnique(
      voucherNo,
      isEditingExisting ? initialVoucher?.id : undefined
    );
    if (!isUnique) {
      nextErrors.push(`Voucher No "${voucherNo}" already exists. Please use a unique number.`);
    }

    const validMutamers = mutamers.filter(
      (m) => m.mutamerName.trim() || m.passportNo.trim()
    );
    if (validMutamers.length === 0) {
      nextErrors.push('At least 1 Mutamer row is required.');
    } else {
      validMutamers.forEach((m, idx) => {
        if (!m.mutamerName.trim()) {
          nextErrors.push(`Mutamer #${idx + 1}: Name is required.`);
        }
        if (!isValidPassportFormat(m.passportNo)) {
          nextErrors.push(
            `Mutamer #${idx + 1}: Passport No must be 5–15 alphanumeric characters (no spaces/symbols).`
          );
        }
      });
    }

    const validAccs = accommodations.filter(
      (a) => a.hotelName.trim() || a.checkin || a.checkout
    );
    if (validAccs.length === 0) {
      nextErrors.push('At least 1 Accommodation row is required.');
    } else {
      validAccs.forEach((a, idx) => {
        if (!a.hotelName.trim()) {
          nextErrors.push(`Accommodation #${idx + 1}: Hotel Name is required.`);
        }
        if (a.checkin && a.checkout) {
          const diff = calculateDetailedNights(a.checkin, a.checkout);
          if (diff < 0) {
            nextErrors.push(
              `Accommodation #${idx + 1}: Check-out date cannot be before Check-in date.`
            );
          }
        }
      });
    }

    if (wasInitiallyApproved && !approvedEditConfirmed) {
      nextErrors.push(
        'This voucher is already Approved. Please confirm the Approved Voucher Edit Authorization checkbox before saving.'
      );
    }

    if (nextErrors.length > 0) {
      setErrors(nextErrors);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setErrors([]);
    setIsSaving(true);
    try {
      const normalizedAccommodations = validAccs.map((a) => ({
        ...a,
        nights:
          a.checkin && a.checkout
            ? Math.max(0, calculateDetailedNights(a.checkin, a.checkout))
            : a.nights || 0,
      }));

      const auditSummary = isDuplicate
        ? `Duplicated from ${initialVoucher?.voucherNo}`
        : wasInitiallyApproved
          ? `Approved voucher modified${editReason.trim() ? `: ${editReason.trim()}` : ''}`
          : undefined;

      const saved = await DetailedVoucherService.save(
        {
          id: isEditingExisting ? initialVoucher?.id : undefined,
          voucherNo: voucherNo.trim().toUpperCase(),
          manualNo: manualNo.trim(),
          voucherDate,
          customerId,
          vendorId,
          brandName: brandName.trim() || config.companyName,
          typeLabel: typeLabel.trim() || 'ONLY ACCOMMODATION',
          packageName: packageName.trim(),
          packageCode: packageCode.trim(),
          whatsapp: whatsapp.trim(),
          familyHead:
            familyHead.trim() || validMutamers[0]?.mutamerName.trim() || '',
          status,
          specialInstructions,
          termsList: termsList.map((t) => t.trim()).filter(Boolean),
          mutamers: validMutamers,
          accommodations: normalizedAccommodations,
          transports: transports.filter(
            (t) => t.transporter.trim() || t.transportType.trim() || t.description.trim()
          ),
          flights: flights.filter(
            (f) => f.flightNo.trim() || f.sector.trim() || f.depDatetime || f.arrDatetime
          ),
          auditLog: isDuplicate ? [] : initialVoucher?.auditLog || [],
          createdBy: isDuplicate ? undefined : initialVoucher?.createdBy,
        },
        auditSummary
      );
      onSaveSuccess(saved);
    } catch (err: any) {
      setErrors([err?.message || 'Failed to save Detailed Voucher.']);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-extrabold uppercase tracking-widest px-2.5 py-0.5 rounded bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
              {isDuplicate
                ? 'Duplicate Voucher'
                : isEditingExisting
                  ? `Editing ${initialVoucher?.voucherNo}`
                  : 'New Detailed Voucher'}
            </span>
            {staffEmail && (
              <span className="text-[11px] text-slate-500 font-medium">
                Operator: {staffEmail}
              </span>
            )}
          </div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white mt-1">
            Detailed Accommodation Voucher Builder
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowLivePreview((v) => !v)}
            className="px-3.5 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 transition-colors"
          >
            {showLivePreview ? 'Hide Live Preview' : 'Show Live Preview'}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>

      {/* Validation Errors */}
      {errors.length > 0 && (
        <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-800 rounded-2xl p-4 space-y-1">
          <p className="text-xs font-extrabold uppercase tracking-wider text-rose-700 dark:text-rose-400">
            Please fix the following before saving:
          </p>
          <ul className="list-disc pl-5 text-xs text-rose-700 dark:text-rose-300 space-y-0.5">
            {errors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Approved Voucher Edit Warning */}
      {wasInitiallyApproved && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-start gap-3">
            <span className="text-xl leading-none">⚠️</span>
            <div>
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                Approved Voucher Protection Active
              </h4>
              <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                This voucher is currently <strong>Approved</strong>. Any changes will be recorded in the permanent Audit Log.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            <label className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={approvedEditConfirmed}
                onChange={(e) => setApprovedEditConfirmed(e.target.checked)}
                className="w-4 h-4 rounded text-amber-600"
              />
              <span>I am authorized to modify this Approved voucher</span>
            </label>
            <input
              type="text"
              placeholder="Audit note / reason for edit (optional)"
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              className="px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 text-xs font-medium outline-none"
            />
          </div>
        </div>
      )}

      <div
        className={`grid gap-6 items-start ${
          showLivePreview ? 'grid-cols-1 xl:grid-cols-12' : 'grid-cols-1'
        }`}
      >
        {/* LEFT / MAIN FORM COLUMN */}
        <form
          onSubmit={handleSubmit}
          className={`${showLivePreview ? 'xl:col-span-7' : ''} space-y-6`}
        >
          {/* A. CUSTOMER & VENDOR SELECTION */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                A. Customer & Vendor Selection (Mandatory)
              </h3>
              <span className="text-[11px] font-semibold text-rose-600">* Required</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1.5">
                  Customer / Agent *
                </label>
                <SearchableAccountSelect
                  accounts={customers}
                  value={customerId}
                  onChange={setCustomerId}
                  placeholder="Select Customer..."
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1.5">
                  Vendor / Supplier *
                </label>
                <SearchableAccountSelect
                  accounts={vendors}
                  value={vendorId}
                  onChange={setVendorId}
                  placeholder="Select Vendor..."
                  required
                />
              </div>
            </div>
          </div>

          {/* B. VOUCHER HEADER & C. FAMILY HEAD */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                B. Voucher Header & C. Family Head
              </h3>
              <div className="text-xs font-bold px-3 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 tabular-nums">
                Auto PAX: {paxStats.label}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Company / Brand Name
                </label>
                <input
                  type="text"
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  placeholder={config.companyName}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Voucher Type Label
                </label>
                <input
                  type="text"
                  list="dv-type-labels"
                  value={typeLabel}
                  onChange={(e) => setTypeLabel(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold uppercase outline-none focus:ring-2 focus:ring-blue-500"
                />
                <datalist id="dv-type-labels">
                  {DETAILED_VOUCHER_TYPE_LABELS.map((lbl) => (
                    <option key={lbl} value={lbl} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Voucher Date
                </label>
                <input
                  type="date"
                  value={voucherDate}
                  onChange={(e) => setVoucherDate(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Package Name
                </label>
                <input
                  type="text"
                  value={packageName}
                  onChange={(e) => setPackageName(e.target.value)}
                  placeholder="e.g. 5"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Package Code
                </label>
                <input
                  type="text"
                  value={packageCode}
                  onChange={(e) => setPackageCode(e.target.value.toUpperCase())}
                  placeholder="e.g. PKG-5"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold uppercase outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  WhatsApp Number
                </label>
                <input
                  type="text"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="+92 300 0000000"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Family Head Name
                </label>
                <input
                  type="text"
                  value={familyHead}
                  onChange={(e) => setFamilyHead(e.target.value)}
                  placeholder="e.g. Tanveer Hussain"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Voucher / Booking No *
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={voucherNo}
                    onChange={(e) => setVoucherNo(e.target.value.toUpperCase())}
                    placeholder="UB-116070"
                    className="flex-1 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-extrabold uppercase tabular-nums outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={handleRegenerateVoucherNo}
                    title="Auto-generate next unique number"
                    className="px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold hover:bg-slate-200 transition-colors"
                  >
                    ↻
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Manual No (Optional)
                </label>
                <input
                  type="text"
                  value={manualNo}
                  onChange={(e) => setManualNo(e.target.value)}
                  placeholder="Optional reference"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Voucher Status (Controls Watermark)
                </label>
                <div className="flex flex-wrap gap-2">
                  {(['Draft', 'Pending', 'Approved', 'Cancelled'] as DetailedVoucherStatus[]).map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatus(st)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold border transition-all ${
                          status === st
                            ? st === 'Approved'
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                              : st === 'Cancelled'
                                ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                                : st === 'Pending'
                                  ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                                  : 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {st}
                      </button>
                    )
                  )}
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                Approved shows green diagonal watermark; Cancelled shows red watermark.
              </p>
            </div>
          </div>

          {/* D. MUTAMERS TABLE */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  D. Mutamers List ({mutamers.length})
                </h3>
                {importFeedback && (
                  <p className="text-[11px] font-semibold text-blue-600 mt-0.5">
                    {importFeedback}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={excelInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  hidden
                  onChange={handleImportMutamersExcel}
                />
                <button
                  type="button"
                  onClick={handleDownloadMutamerSampleExcel}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-bold hover:bg-slate-200 transition-colors"
                >
                  Sample Excel
                </button>
                <button
                  type="button"
                  onClick={() => excelInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold hover:bg-emerald-100 transition-colors"
                >
                  Import Excel
                </button>
                <button
                  type="button"
                  onClick={() => setMutamers((prev) => [...prev, createEmptyMutamer()])}
                  className="px-3.5 py-1.5 rounded-xl bg-blue-600 text-white text-[11px] font-bold hover:bg-blue-700 transition-colors"
                >
                  + Add Mutamer
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800 text-[10px] uppercase font-bold text-slate-500">
                    <th className="p-2 text-center w-10">SNO</th>
                    <th className="p-2 text-left">Passport No</th>
                    <th className="p-2 text-left">Mutamer Name</th>
                    <th className="p-2 text-center w-16">G</th>
                    <th className="p-2 text-center w-24">PAX</th>
                    <th className="p-2 text-center w-20">Bed</th>
                    <th className="p-2 text-left w-24">MOFA #</th>
                    <th className="p-2 text-left w-20">GRP #</th>
                    <th className="p-2 text-left w-24">Visa #</th>
                    <th className="p-2 text-left w-24">PNR</th>
                    <th className="p-2 text-center w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {mutamers.map((m, idx) => {
                    const passportBad =
                      m.passportNo.trim().length > 0 &&
                      !isValidPassportFormat(m.passportNo);
                    return (
                      <tr key={m.id}>
                        <td className="p-1.5 text-center font-bold text-slate-400 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={m.passportNo}
                            onChange={(e) =>
                              updateMutamer(m.id, {
                                passportNo: e.target.value.toUpperCase(),
                              })
                            }
                            placeholder="GY523621"
                            className={`w-full px-2 py-1.5 rounded-lg border text-xs font-mono uppercase outline-none ${
                              passportBad
                                ? 'border-rose-400 bg-rose-50 dark:bg-rose-950/30'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800'
                            }`}
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={m.mutamerName}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateMutamer(m.id, { mutamerName: val });
                              if (idx === 0 && !familyHead) setFamilyHead(val);
                            }}
                            placeholder="Full Name"
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold outline-none"
                          />
                        </td>
                        <td className="p-1.5">
                          <select
                            value={m.gender}
                            onChange={(e) =>
                              updateMutamer(m.id, {
                                gender: e.target.value as 'M' | 'F',
                              })
                            }
                            className="w-full px-1.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold outline-none"
                          >
                            <option value="M">M</option>
                            <option value="F">F</option>
                          </select>
                        </td>
                        <td className="p-1.5">
                          <select
                            value={m.paxType}
                            onChange={(e) =>
                              updateMutamer(m.id, {
                                paxType: e.target.value as 'Adult' | 'Child' | 'Infant',
                              })
                            }
                            className="w-full px-1.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold outline-none"
                          >
                            <option value="Adult">Adult</option>
                            <option value="Child">Child</option>
                            <option value="Infant">Infant</option>
                          </select>
                        </td>
                        <td className="p-1.5">
                          <select
                            value={m.bed}
                            onChange={(e) =>
                              updateMutamer(m.id, {
                                bed: e.target.value as 'Yes' | 'No',
                              })
                            }
                            className="w-full px-1.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold outline-none"
                          >
                            <option value="Yes">Yes</option>
                            <option value="No">No</option>
                          </select>
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={m.mofaNo}
                            onChange={(e) =>
                              updateMutamer(m.id, { mofaNo: e.target.value })
                            }
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={m.grpNo}
                            onChange={(e) =>
                              updateMutamer(m.id, { grpNo: e.target.value })
                            }
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={m.visaNo}
                            onChange={(e) =>
                              updateMutamer(m.id, { visaNo: e.target.value })
                            }
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={m.pnr}
                            onChange={(e) =>
                              updateMutamer(m.id, {
                                pnr: e.target.value.toUpperCase(),
                              })
                            }
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono uppercase outline-none"
                          />
                        </td>
                        <td className="p-1.5 text-center">
                          <button
                            type="button"
                            disabled={mutamers.length <= 1}
                            onClick={() =>
                              setMutamers((prev) =>
                                prev.filter((row) => row.id !== m.id)
                              )
                            }
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-30"
                            title="Remove Mutamer"
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* E. ACCOMMODATION */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <div className="flex items-center gap-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  E. Accommodation ({accommodations.length})
                </h3>
                <span className="text-xs font-extrabold px-2.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 tabular-nums">
                  Total Nights: {totalNights}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setAccommodations((prev) => [...prev, createEmptyAccommodation()])
                }
                className="px-3.5 py-1.5 rounded-xl bg-blue-600 text-white text-[11px] font-bold hover:bg-blue-700 transition-colors"
              >
                + Add Hotel
              </button>
            </div>

            <datalist id="dv-hotel-suggestions">
              {hotelSuggestions.map((h) => (
                <option key={h} value={h} />
              ))}
            </datalist>

            <div className="space-y-3">
              {accommodations.map((acc, idx) => {
                const invalidDates =
                  acc.checkin &&
                  acc.checkout &&
                  calculateDetailedNights(acc.checkin, acc.checkout) < 0;
                return (
                  <div
                    key={acc.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-extrabold uppercase text-slate-500">
                        Hotel #{idx + 1}
                      </span>
                      <div className="flex items-center gap-4">
                        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={acc.orSimilar}
                            onChange={(e) =>
                              updateAccommodation(acc.id, {
                                orSimilar: e.target.checked,
                              })
                            }
                            className="w-4 h-4 rounded text-blue-600"
                          />
                          <span>OR SIMILAR</span>
                        </label>
                        {accommodations.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setAccommodations((prev) =>
                                prev.filter((row) => row.id !== acc.id)
                              )
                            }
                            className="text-xs font-bold text-rose-600 hover:underline"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          City
                        </label>
                        <select
                          value={acc.city}
                          onChange={(e) =>
                            updateAccommodation(acc.id, { city: e.target.value })
                          }
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold outline-none"
                        >
                          {DETAILED_VOUCHER_CITIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Hotel Name (Auto-suggest)
                        </label>
                        <input
                          type="text"
                          list="dv-hotel-suggestions"
                          value={acc.hotelName}
                          onChange={(e) =>
                            updateAccommodation(acc.id, {
                              hotelName: e.target.value.toUpperCase(),
                            })
                          }
                          placeholder="e.g. JIWAR AL MUNAWWARAH HOTEL"
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold uppercase outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Confirmation #
                        </label>
                        <input
                          type="text"
                          value={acc.confirmationNo}
                          onChange={(e) =>
                            updateAccommodation(acc.id, {
                              confirmationNo: e.target.value,
                            })
                          }
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          View
                        </label>
                        <select
                          value={acc.view}
                          onChange={(e) =>
                            updateAccommodation(acc.id, { view: e.target.value })
                          }
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold outline-none"
                        >
                          {DETAILED_VOUCHER_VIEWS.map((v) => (
                            <option key={v} value={v}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Meal
                        </label>
                        <select
                          value={acc.meal}
                          onChange={(e) =>
                            updateAccommodation(acc.id, { meal: e.target.value })
                          }
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold outline-none"
                        >
                          {DETAILED_VOUCHER_MEALS.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Room Type
                        </label>
                        <select
                          value={acc.roomType}
                          onChange={(e) =>
                            updateAccommodation(acc.id, {
                              roomType: e.target.value,
                            })
                          }
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold outline-none"
                        >
                          {DETAILED_VOUCHER_ROOM_TYPES.map((rt) => (
                            <option key={rt} value={rt}>
                              {rt}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-3 gap-2 sm:col-span-2 lg:col-span-1">
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                            Check-in
                          </label>
                          <input
                            type="date"
                            value={acc.checkin}
                            onChange={(e) =>
                              updateAccommodation(acc.id, {
                                checkin: e.target.value,
                              })
                            }
                            className="w-full px-1.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                            Check-out
                          </label>
                          <input
                            type="date"
                            value={acc.checkout}
                            onChange={(e) =>
                              updateAccommodation(acc.id, {
                                checkout: e.target.value,
                              })
                            }
                            className={`w-full px-1.5 py-2 rounded-lg border text-[11px] font-bold outline-none ${
                              invalidDates
                                ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/30'
                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                            }`}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                            Nights
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={acc.nights}
                            onChange={(e) =>
                              updateAccommodation(acc.id, {
                                nights: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs font-extrabold text-center tabular-nums outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    {invalidDates && (
                      <p className="text-[11px] font-bold text-rose-600">
                        Check-out date cannot be before Check-in date.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* F. TRANSPORT / SERVICES */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                F. Transport / Services ({transports.length})
              </h3>
              <button
                type="button"
                onClick={() =>
                  setTransports((prev) => [...prev, createEmptyTransport()])
                }
                className="px-3.5 py-1.5 rounded-xl bg-blue-600 text-white text-[11px] font-bold hover:bg-blue-700 transition-colors"
              >
                + Add Transport
              </button>
            </div>

            <datalist id="dv-transporters">
              {DETAILED_VOUCHER_TRANSPORTERS.map((tr) => (
                <option key={tr} value={tr} />
              ))}
            </datalist>

            <div className="space-y-3">
              {transports.map((tr) => (
                <div
                  key={tr.id}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40"
                >
                  <div className="sm:col-span-3">
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Travel Date
                    </label>
                    <input
                      type="date"
                      value={tr.travelDate}
                      onChange={(e) =>
                        updateTransport(tr.id, { travelDate: e.target.value })
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold outline-none"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Transporter
                    </label>
                    <input
                      type="text"
                      list="dv-transporters"
                      value={tr.transporter}
                      onChange={(e) =>
                        updateTransport(tr.id, {
                          transporter: e.target.value.toUpperCase(),
                        })
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold uppercase outline-none"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Transport Type
                    </label>
                    <select
                      value={tr.transportType}
                      onChange={(e) =>
                        updateTransport(tr.id, {
                          transportType: e.target.value,
                        })
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold outline-none"
                    >
                      {DETAILED_VOUCHER_TRANSPORT_TYPES.map((tt) => (
                        <option key={tt} value={tt}>
                          {tt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Description
                    </label>
                    <input
                      type="text"
                      value={tr.description}
                      onChange={(e) =>
                        updateTransport(tr.id, { description: e.target.value })
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold outline-none"
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        setTransports((prev) =>
                          prev.filter((row) => row.id !== tr.id)
                        )
                      }
                      className="p-2 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg"
                      title="Remove transport row"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* G. FLIGHT DETAILS */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5 shadow-sm">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              G. Flight Details (Connecting Segments Supported)
            </h3>

            <datalist id="dv-flight-sectors">
              {DETAILED_VOUCHER_FLIGHT_SECTORS.map((sec) => (
                <option key={sec} value={sec} />
              ))}
            </datalist>

            {(['departure', 'arrival'] as const).map((dir) => {
              const list = dir === 'departure' ? departureFlights : arrivalFlights;
              return (
                <div key={dir} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-blue-700 dark:text-blue-400">
                      {dir === 'departure'
                        ? 'Departure (Pakistan to KSA)'
                        : 'Arrival (KSA to Pakistan)'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setFlights((prev) => [...prev, createEmptyFlight(dir)])
                      }
                      className="px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold hover:bg-slate-200 transition-colors"
                    >
                      + Add {dir === 'departure' ? 'Departure' : 'Arrival'} Segment
                    </button>
                  </div>

                  {list.map((fl) => (
                    <div
                      key={fl.id}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40"
                    >
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Flight No
                        </label>
                        <input
                          type="text"
                          value={fl.flightNo}
                          onChange={(e) =>
                            updateFlight(fl.id, {
                              flightNo: e.target.value.toUpperCase(),
                            })
                          }
                          placeholder="PK-778"
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold uppercase outline-none"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Sector
                        </label>
                        <input
                          type="text"
                          list="dv-flight-sectors"
                          value={fl.sector}
                          onChange={(e) =>
                            updateFlight(fl.id, {
                              sector: e.target.value.toUpperCase(),
                            })
                          }
                          placeholder="ISB-MED"
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold uppercase outline-none"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Departure Date & Time
                        </label>
                        <input
                          type="datetime-local"
                          value={fl.depDatetime}
                          onChange={(e) =>
                            updateFlight(fl.id, { depDatetime: e.target.value })
                          }
                          className="w-full px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold outline-none"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Arrival Date & Time
                        </label>
                        <input
                          type="datetime-local"
                          value={fl.arrDatetime}
                          onChange={(e) =>
                            updateFlight(fl.id, { arrDatetime: e.target.value })
                          }
                          className="w-full px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold outline-none"
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            setFlights((prev) =>
                              prev.filter((row) => row.id !== fl.id)
                            )
                          }
                          className="p-2 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg"
                          title="Remove flight segment"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>

          {/* H. SPECIAL INSTRUCTIONS & I. URDU TERMS */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5 shadow-sm">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 mb-2">
                H. Special Instructions
              </h3>
              <textarea
                rows={3}
                value={specialInstructions}
                onChange={(e) => setSpecialInstructions(e.target.value)}
                placeholder="Any special hotel/transport/check-in instructions for customer..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    I. Terms & Instructions (Urdu RTL)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Loaded from Control Panel template; customize for this voucher below.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setTermsList(
                        config.detailedVoucherUrduTerms?.length
                          ? config.detailedVoucherUrduTerms
                          : DEFAULT_DETAILED_VOUCHER_URDU_TERMS
                      )
                    }
                    className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-bold hover:bg-slate-200 transition-colors"
                  >
                    Reset to Default
                  </button>
                  <button
                    type="button"
                    onClick={() => setTermsList((prev) => [...prev, ''])}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-[11px] font-bold hover:bg-blue-700 transition-colors"
                  >
                    + Add Urdu Line
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                {termsList.map((term, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <span className="text-xs font-bold text-slate-400 pt-2.5 w-5 text-center">
                      {idx + 1}.
                    </span>
                    <textarea
                      dir="rtl"
                      rows={2}
                      value={term}
                      onChange={(e) =>
                        setTermsList((prev) =>
                          prev.map((item, i) => (i === idx ? e.target.value : item))
                        )
                      }
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-urdu text-sm outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setTermsList((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="p-2 mt-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg"
                      title="Delete instruction"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Submit Footer */}
          <div className="flex flex-wrap items-center justify-end gap-3 pb-6">
            <button
              type="button"
              onClick={onCancel}
              className="px-6 py-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-8 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold uppercase tracking-wider shadow-lg shadow-blue-500/20 disabled:opacity-50 transition-all"
            >
              {isSaving
                ? 'Saving Voucher...'
                : isEditingExisting
                  ? 'Update Detailed Voucher'
                  : 'Save Detailed Voucher'}
            </button>
          </div>
        </form>

        {/* RIGHT LIVE PREVIEW COLUMN */}
        {showLivePreview && (
          <div className="xl:col-span-5 xl:sticky xl:top-4 space-y-2">
            <div className="bg-slate-100 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-2xl p-3">
              <div className="flex items-center justify-between px-1 pb-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Live A4 Voucher Preview
                </span>
                <span className="text-[10px] font-bold text-slate-400">
                  Auto-updates as you type
                </span>
              </div>
              <div className="overflow-auto max-h-[80vh] rounded-xl bg-white border border-slate-200">
                <div
                  style={{
                    width: '794px',
                    transform: 'scale(0.56)',
                    transformOrigin: 'top left',
                    marginBottom: '-480px',
                  }}
                >
                  <DetailedVoucherDocument
                    voucher={previewVoucher}
                    config={config}
                    customerAccount={selectedCustomer}
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default DetailedVoucherForm;
