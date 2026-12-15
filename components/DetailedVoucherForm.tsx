import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Account,
  AccountType,
  AppConfig,
  Currency,
  DetailedVoucher,
  DetailedVoucherAccommodation,
  DetailedVoucherFlight,
  DetailedVoucherMutamer,
  DetailedVoucherTicketDetails,
  DetailedVoucherTransport,
  DetailedVoucherVisaApplicant,
  DetailedVoucherVisaDetails,
} from '../types';
import { SearchableAccountSelect } from './SearchableAccountSelect';
import DetailedVoucherDocument from './DetailedVoucherDocument';
import { DetailedVoucherService } from '../services/DetailedVoucherService';
import {
  calculateDetailedNights,
  computeDetailedVoucherServiceTotals,
  computePaxSummary,
  computeTotalNights,
  DEFAULT_DETAILED_VOUCHER_PREFIX,
  DEFAULT_DETAILED_VOUCHER_URDU_TERMS,
  DETAILED_VOUCHER_AIRLINES,
  DETAILED_VOUCHER_CITIES,
  DETAILED_VOUCHER_COUNTRIES,
  DETAILED_VOUCHER_FLIGHT_SECTORS,
  DETAILED_VOUCHER_MEALS,
  DETAILED_VOUCHER_MULTI_SECTOR_TEMPLATES,
  DETAILED_VOUCHER_ROOM_TYPES,
  DETAILED_VOUCHER_TRANSPORT_SECTORS,
  DETAILED_VOUCHER_TRANSPORT_TYPES,
  DETAILED_VOUCHER_TRANSPORT_VEHICLES,
  DETAILED_VOUCHER_TRANSPORTERS,
  DETAILED_VOUCHER_TYPE_LABELS,
  DETAILED_VOUCHER_VIEWS,
  DETAILED_VOUCHER_VISA_STATUSES,
  DETAILED_VOUCHER_VISA_TYPES,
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

const MEAL_PLAN_TOGGLES = ['Breakfast', 'Lunch', 'Dinner', 'Room Only'];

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
  city: 'Makkah',
  country: 'Saudi Arabia',
  hotelName: '',
  orSimilar: false,
  view: 'Standard',
  meal: 'RO',
  meals: ['Room Only'],
  confirmationNo: '',
  roomType: 'Sharing (Gender)',
  numRooms: 1,
  adults: 2,
  children: 0,
  checkInTimeNote: '4:00 PM - 06:00 PM',
  checkin: '',
  checkout: '',
  nights: 0,
  customerRate: 0,
  vendorRate: 0,
  roe: 1,
  vendorId: '',
});

const createEmptyTransport = (): DetailedVoucherTransport => ({
  id: makeRowId(),
  travelDate: '',
  sector: 'Jeddah Airport → Makkah',
  customLabel: '',
  vehicle: 'Car',
  numVehicles: 1,
  isMultiSector: false,
  subSectors: [],
  transporter: 'COMPANY TRANSPORT',
  transportType: 'Company Transport',
  driverName: '',
  driverContact: '',
  transportBooked: false,
  confirmedVendorName: '',
  description: '',
  customerRate: 0,
  vendorRate: 0,
  roe: 1,
  vendorId: '',
});

const createEmptyVisaApplicant = (
  defaults?: Partial<DetailedVoucherVisaDetails>
): DetailedVoucherVisaApplicant => ({
  id: makeRowId(),
  paxName: '',
  passportNumber: '',
  mofaNo: '',
  grpNo: '',
  visaNo: '',
  visaStatus: 'Issued',
  checkInDate: defaults?.defaultCheckInDate || '',
  ksaArrivalTime: defaults?.defaultKsaArrivalTime || '',
  checkOutDate: defaults?.defaultCheckOutDate || '',
  durationOfStay: defaults?.defaultDurationOfStay || 0,
});

const createEmptyVisaDetails = (): DetailedVoucherVisaDetails => ({
  sendToEmbassy: false,
  visaType: 'Umrah Visa',
  embassyNotes: '',
  defaultCheckInDate: '',
  defaultKsaArrivalTime: '',
  defaultCheckOutDate: '',
  defaultDurationOfStay: 0,
  customerRate: 0,
  vendorRate: 0,
  roe: 1,
  vendorId: '',
  applicants: [],
});

const createEmptyTicketDetails = (): DetailedVoucherTicketDetails => ({
  airline: '',
  pnrOrTicketNo: '',
  sector: '',
  passengerName: '',
  passportNumber: '',
  notes: '',
  customerRate: 0,
  vendorRate: 0,
  roe: 1,
  vendorId: '',
});

const createEmptyFlight = (
  direction: 'departure' | 'arrival'
): DetailedVoucherFlight => ({
  id: makeRowId(),
  direction,
  flightNo: '',
  airline: '',
  pnr: '',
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

  const customers = useMemo(
    () => accounts.filter((a) => a.type === AccountType.CUSTOMER),
    [accounts]
  );
  const vendors = useMemo(
    () => accounts.filter((a) => a.type === AccountType.VENDOR),
    [accounts]
  );
  const revenueAccounts = useMemo(
    () => accounts.filter((a) => a.type === AccountType.REVENUE),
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
  const [bookingRef, setBookingRef] = useState(
    isDuplicate ? '' : initialVoucher?.bookingRef || ''
  );
  const [voucherDate, setVoucherDate] = useState(
    initialVoucher?.voucherDate || new Date().toISOString().split('T')[0]
  );
  const [customerId, setCustomerId] = useState(initialVoucher?.customerId || '');
  const [vendorId, setVendorId] = useState(initialVoucher?.vendorId || '');
  const [brandName, setBrandName] = useState(
    initialVoucher?.brandName || config.companyName || ''
  );
  const [typeLabel, setTypeLabel] = useState(
    initialVoucher?.typeLabel || 'ALL IN ONE TRAVEL VOUCHER'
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
  const legacyRoeFallback =
    initialVoucher?.currency === Currency.SAR && Number(initialVoucher?.roe) > 0
      ? Number(initialVoucher.roe)
      : 1;

  const [accommodations, setAccommodations] = useState<
    DetailedVoucherAccommodation[]
  >(
    initialVoucher?.accommodations && initialVoucher.accommodations.length > 0
      ? initialVoucher.accommodations.map((a) => ({
          ...createEmptyAccommodation(),
          ...a,
          roe: Number(a.roe) > 0 ? Number(a.roe) : legacyRoeFallback,
          id: isDuplicate ? makeRowId() : a.id,
        }))
      : [createEmptyAccommodation()]
  );
  const [transports, setTransports] = useState<DetailedVoucherTransport[]>(
    initialVoucher?.transports && initialVoucher.transports.length > 0
      ? initialVoucher.transports.map((t) => ({
          ...createEmptyTransport(),
          ...t,
          roe: Number(t.roe) > 0 ? Number(t.roe) : legacyRoeFallback,
          id: isDuplicate ? makeRowId() : t.id,
        }))
      : [createEmptyTransport()]
  );
  const [visaDetails, setVisaDetails] = useState<DetailedVoucherVisaDetails>(
    initialVoucher?.visaDetails
      ? {
          ...createEmptyVisaDetails(),
          ...initialVoucher.visaDetails,
          roe:
            Number(initialVoucher.visaDetails.roe) > 0
              ? Number(initialVoucher.visaDetails.roe)
              : legacyRoeFallback,
          applicants: (initialVoucher.visaDetails.applicants || []).map((a) => ({
            ...a,
            id: isDuplicate ? makeRowId() : a.id,
          })),
        }
      : createEmptyVisaDetails()
  );
  const [ticketDetails, setTicketDetails] = useState<DetailedVoucherTicketDetails>(
    initialVoucher?.ticketDetails
      ? {
          ...createEmptyTicketDetails(),
          ...initialVoucher.ticketDetails,
          roe:
            Number(initialVoucher.ticketDetails.roe) > 0
              ? Number(initialVoucher.ticketDetails.roe)
              : legacyRoeFallback,
        }
      : createEmptyTicketDetails()
  );
  const [flights, setFlights] = useState<DetailedVoucherFlight[]>(
    initialVoucher?.flights && initialVoucher.flights.length > 0
      ? initialVoucher.flights.map((f) => ({
          ...f,
          id: isDuplicate ? makeRowId() : f.id,
        }))
      : [createEmptyFlight('departure'), createEmptyFlight('arrival')]
  );

  const [customerAmount, setCustomerAmount] = useState<number>(() =>
    Math.round((Number(initialVoucher?.customerAmount) || 0) * legacyRoeFallback * 100) / 100
  );
  const [vendorAmount, setVendorAmount] = useState<number>(() =>
    Math.round((Number(initialVoucher?.vendorAmount) || 0) * legacyRoeFallback * 100) / 100
  );
  const [incomeAccountId, setIncomeAccountId] = useState<string>(
    initialVoucher?.incomeAccountId || ''
  );
  const [showRatesOnDocument, setShowRatesOnDocument] = useState<boolean>(
    Boolean(initialVoucher?.showRatesOnDocument)
  );
  const [manualAmountOverride, setManualAmountOverride] = useState<boolean>(() => {
    if (!initialVoucher) return false;
    const initTotals = computeDetailedVoucherServiceTotals(initialVoucher);
    if (!initTotals.hasAnyServiceRates) return false;
    const savedCust =
      Math.round((Number(initialVoucher.customerAmount) || 0) * legacyRoeFallback * 100) /
      100;
    const savedVend =
      Math.round((Number(initialVoucher.vendorAmount) || 0) * legacyRoeFallback * 100) /
      100;
    const calcCust = Math.round(initTotals.totalCustomer * 100) / 100;
    const calcVend = Math.round(initTotals.totalVendor * 100) / 100;
    return savedCust !== calcCust || savedVend !== calcVend;
  });
  const [isCustomTypeLabel, setIsCustomTypeLabel] = useState<boolean>(
    Boolean(
      initialVoucher?.typeLabel &&
        !DETAILED_VOUCHER_TYPE_LABELS.includes(
          initialVoucher.typeLabel.toUpperCase()
        )
    )
  );

  const [hotelSuggestions, setHotelSuggestions] = useState<string[]>([]);
  const [showLivePreview, setShowLivePreview] = useState<boolean>(true);
  const [staffEmail, setStaffEmail] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [importFeedback, setImportFeedback] = useState<string>('');

  const excelInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!incomeAccountId && revenueAccounts.length > 0) {
      setIncomeAccountId(revenueAccounts[0].id);
    }
  }, [incomeAccountId, revenueAccounts]);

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

  const serviceTotals = useMemo(
    () =>
      computeDetailedVoucherServiceTotals({
        accommodations,
        transports,
        visaDetails,
        ticketDetails,
        currency: Currency.PKR,
        roe: 1,
      }),
    [accommodations, transports, visaDetails, ticketDetails]
  );

  useEffect(() => {
    if (serviceTotals.hasAnyServiceRates && !manualAmountOverride) {
      setCustomerAmount(Math.round(serviceTotals.totalCustomer * 100) / 100);
      setVendorAmount(Math.round(serviceTotals.totalVendor * 100) / 100);
    }
  }, [
    serviceTotals.hasAnyServiceRates,
    serviceTotals.totalCustomer,
    serviceTotals.totalVendor,
    manualAmountOverride,
  ]);

  const customerTotalPKR = Math.round((Number(customerAmount) || 0) * 100) / 100;
  const vendorTotalPKR = Math.round((Number(vendorAmount) || 0) * 100) / 100;
  const marginTotalPKR =
    Math.round((customerTotalPKR - vendorTotalPKR) * 100) / 100;

  const primaryVendorName = useMemo(
    () => vendors.find((v) => v.id === vendorId)?.name || '',
    [vendors, vendorId]
  );

  const serviceVendorEmptyLabel = primaryVendorName
    ? `Default: ${primaryVendorName}`
    : 'No Vendor Selected';
  const serviceVendorPlaceholder = primaryVendorName
    ? `Default (${primaryVendorName})`
    : 'Select Vendor...';

  const vendorLedgerBreakdown = useMemo(() => {
    const map = new Map<string, { vendorId: string; name: string; amount: number; services: string[] }>();
    const addImpact = (vId: string | undefined, amount: number, serviceLabel: string) => {
      if (amount <= 0) return;
      const targetId = vId || vendorId || '';
      const key = targetId || '__UNASSIGNED__';
      const name = targetId
        ? vendors.find((v) => v.id === targetId)?.name || 'Unknown Vendor'
        : 'Unassigned Vendor';
      const existing = map.get(key) || { vendorId: targetId, name, amount: 0, services: [] };
      existing.amount = Math.round((existing.amount + amount) * 100) / 100;
      if (!existing.services.includes(serviceLabel)) {
        existing.services.push(serviceLabel);
      }
      map.set(key, existing);
    };

    accommodations.forEach((a) => {
      const rate = Number(a.vendorRate ?? a.customerRate) || 0;
      if (rate <= 0) return;
      const rooms = Math.max(1, Number(a.numRooms) || 1);
      const nFactor = a.nights > 0 ? a.nights : 1;
      const roe = Number(a.roe) > 0 ? Number(a.roe) : 1;
      addImpact(a.vendorId, Math.round(rate * rooms * nFactor * roe * 100) / 100, 'Hotel');
    });

    if (serviceTotals.visaVendor > 0) {
      addImpact(visaDetails.vendorId, serviceTotals.visaVendor, 'Visa');
    }

    transports.forEach((t) => {
      const rate = Number(t.vendorRate ?? t.customerRate) || 0;
      if (rate <= 0) return;
      const qty = Math.max(1, Number(t.numVehicles) || 1);
      const roe = Number(t.roe) > 0 ? Number(t.roe) : 1;
      addImpact(t.vendorId, Math.round(rate * qty * roe * 100) / 100, 'Transport');
    });

    if (serviceTotals.ticketVendor > 0) {
      addImpact(ticketDetails.vendorId, serviceTotals.ticketVendor, 'Ticket');
    }

    return Array.from(map.values());
  }, [accommodations, visaDetails, transports, ticketDetails, serviceTotals.visaVendor, serviceTotals.ticketVendor, vendorId, vendors]);

  const previewVoucher: DetailedVoucher = useMemo(
    () => ({
      id: isEditingExisting && initialVoucher?.id ? initialVoucher.id : 'preview-temp',
      voucherNo: voucherNo || 'UB-PREVIEW',
      manualNo,
      bookingRef,
      voucherDate,
      customerId,
      vendorId,
      brandName,
      typeLabel,
      packageName,
      packageCode,
      whatsapp,
      familyHead,
      status: initialVoucher?.status || 'Draft',
      specialInstructions,
      termsList,
      mutamers,
      accommodations,
      transports,
      visaDetails,
      ticketDetails,
      flights,
      currency: Currency.PKR,
      roe: 1,
      customerAmount,
      vendorAmount,
      incomeAccountId,
      showRatesOnDocument,
      auditLog: initialVoucher?.auditLog || [],
    }),
    [
      isEditingExisting,
      initialVoucher,
      voucherNo,
      manualNo,
      bookingRef,
      voucherDate,
      customerId,
      vendorId,
      brandName,
      typeLabel,
      packageName,
      packageCode,
      whatsapp,
      familyHead,
      specialInstructions,
      termsList,
      mutamers,
      accommodations,
      transports,
      visaDetails,
      ticketDetails,
      flights,
      customerAmount,
      vendorAmount,
      incomeAccountId,
      showRatesOnDocument,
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

  const toggleHotelMealPlan = (accId: string, mealItem: string) => {
    setAccommodations((prev) =>
      prev.map((row) => {
        if (row.id !== accId) return row;
        const current = row.meals || [];
        let nextMeals: string[];
        if (mealItem === 'Room Only') {
          nextMeals = current.includes('Room Only') ? [] : ['Room Only'];
        } else {
          const withoutRO = current.filter((m) => m !== 'Room Only');
          nextMeals = withoutRO.includes(mealItem)
            ? withoutRO.filter((m) => m !== mealItem)
            : [...withoutRO, mealItem];
        }
        const summary =
          nextMeals.length > 0
            ? nextMeals.includes('Room Only')
              ? 'RO'
              : nextMeals.join(' + ')
            : row.meal;
        return { ...row, meals: nextMeals, meal: summary };
      })
    );
  };

  const cloneAccommodation = (row: DetailedVoucherAccommodation) => {
    setAccommodations((prev) => [...prev, { ...row, id: makeRowId() }]);
  };

  const updateTransport = (
    id: string,
    patch: Partial<DetailedVoucherTransport>
  ) => {
    setTransports((prev) =>
      prev.map((t) => (t.id === id ? { ...t, ...patch } : t))
    );
  };

  const cloneTransport = (row: DetailedVoucherTransport) => {
    setTransports((prev) => [
      ...prev,
      {
        ...row,
        id: makeRowId(),
        subSectors: (row.subSectors || []).map((s) => ({ ...s })),
      },
    ]);
  };

  const handleTransportSectorSelect = (id: string, value: string) => {
    setTransports((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        if (value === 'MULTI_SECTOR') {
          const starter =
            t.subSectors && t.subSectors.length > 0
              ? t.subSectors
              : [{ route: '', date: t.travelDate || '', note: '' }];
          return {
            ...t,
            sector: 'MULTI_SECTOR',
            isMultiSector: true,
            subSectors: starter,
          };
        }
        if (value === 'CUSTOM') {
          return {
            ...t,
            sector: 'CUSTOM',
            isMultiSector: false,
          };
        }
        const match = DETAILED_VOUCHER_TRANSPORT_SECTORS.find(
          (s) => s.label === value
        );
        return {
          ...t,
          sector: value,
          isMultiSector: false,
          vehicle: match?.vehicle || t.vehicle || 'Car',
        };
      })
    );
  };

  const updateVisaDefaults = (patch: Partial<DetailedVoucherVisaDetails>) => {
    setVisaDetails((prev) => {
      const next = { ...prev, ...patch };
      if (next.defaultCheckInDate && next.defaultCheckOutDate) {
        const diff = calculateDetailedNights(
          next.defaultCheckInDate,
          next.defaultCheckOutDate
        );
        next.defaultDurationOfStay = diff > 0 ? diff : 0;
      }
      return next;
    });
  };

  const applyVisaDefaultsToAllApplicants = () => {
    setVisaDetails((prev) => {
      const duration =
        prev.defaultCheckInDate && prev.defaultCheckOutDate
          ? Math.max(
              0,
              calculateDetailedNights(
                prev.defaultCheckInDate,
                prev.defaultCheckOutDate
              )
            )
          : prev.defaultDurationOfStay;
      return {
        ...prev,
        defaultDurationOfStay: duration,
        applicants: prev.applicants.map((a) => ({
          ...a,
          checkInDate: prev.defaultCheckInDate || a.checkInDate,
          ksaArrivalTime: prev.defaultKsaArrivalTime || a.ksaArrivalTime,
          checkOutDate: prev.defaultCheckOutDate || a.checkOutDate,
          durationOfStay: duration > 0 ? duration : a.durationOfStay,
        })),
      };
    });
  };

  const syncMutamersToVisa = () => {
    const valid = mutamers.filter(
      (m) => m.mutamerName.trim() || m.passportNo.trim()
    );
    if (valid.length === 0) return;
    setVisaDetails((prev) => {
      const existingByPassport = new Map<string, DetailedVoucherVisaApplicant>(
        prev.applicants.map((a) => [a.passportNumber.trim().toUpperCase(), a])
      );
      const merged: DetailedVoucherVisaApplicant[] = valid.map((m) => {
        const existing = existingByPassport.get(m.passportNo.trim().toUpperCase());
        return (
          existing || {
            id: makeRowId(),
            paxName: m.mutamerName,
            passportNumber: m.passportNo.toUpperCase(),
            mofaNo: m.mofaNo,
            grpNo: m.grpNo,
            visaNo: m.visaNo,
            visaStatus: m.visaNo ? 'Issued' : 'Sent to Embassy',
            checkInDate: prev.defaultCheckInDate || '',
            ksaArrivalTime: prev.defaultKsaArrivalTime || '',
            checkOutDate: prev.defaultCheckOutDate || '',
            durationOfStay: prev.defaultDurationOfStay || 0,
          }
        );
      });
      return { ...prev, applicants: merged };
    });
  };

  const updateVisaApplicant = (
    id: string,
    patch: Partial<DetailedVoucherVisaApplicant>
  ) => {
    setVisaDetails((prev) => ({
      ...prev,
      applicants: prev.applicants.map((a) => {
        if (a.id !== id) return a;
        const next = { ...a, ...patch };
        if (patch.checkInDate !== undefined || patch.checkOutDate !== undefined) {
          const diff = calculateDetailedNights(next.checkInDate, next.checkOutDate);
          next.durationOfStay = diff > 0 ? diff : 0;
        }
        return next;
      }),
    }));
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

    const activeTransports = transports.filter(
      (t) =>
        t.sector?.trim() ||
        t.transporter.trim() ||
        t.transportType.trim() ||
        t.driverName?.trim() ||
        t.description.trim() ||
        Number(t.customerRate) > 0 ||
        Number(t.vendorRate) > 0 ||
        Boolean(t.vendorId)
    );

    const serviceVendorIds = [
      ...accommodations.map((a) => a.vendorId),
      visaDetails.vendorId,
      ...activeTransports.map((t) => t.vendorId),
      ticketDetails.vendorId,
    ].filter(Boolean) as string[];

    if (!customerId) nextErrors.push('Customer selection is mandatory.');
    if (!vendorId && serviceVendorIds.length === 0) {
      nextErrors.push(
        'Select a Primary Vendor in Section A or choose a Vendor inside a service section.'
      );
    }
    if (!voucherNo.trim()) nextErrors.push('Voucher / Booking No is required.');

    const isUnique = await DetailedVoucherService.isVoucherNoUnique(
      voucherNo,
      isEditingExisting ? initialVoucher?.id : undefined
    );
    if (!isUnique) {
      nextErrors.push(
        `Voucher No "${voucherNo}" already exists. Please use a unique number.`
      );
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
        if (
          (Number(a.customerRate) > 0 || Number(a.vendorRate) > 0) &&
          !a.vendorId &&
          !vendorId
        ) {
          nextErrors.push(
            `Hotel #${idx + 1}: Select a Vendor for this hotel (or set a Default Vendor in Section A).`
          );
        }
      });
    }

    if (
      (Number(visaDetails.customerRate) > 0 || Number(visaDetails.vendorRate) > 0) &&
      !visaDetails.vendorId &&
      !vendorId
    ) {
      nextErrors.push(
        'Visa section: Select a Visa Vendor (or set a Default Vendor in Section A).'
      );
    }

    activeTransports.forEach((t, idx) => {
      if (
        (Number(t.customerRate) > 0 || Number(t.vendorRate) > 0) &&
        !t.vendorId &&
        !vendorId
      ) {
        nextErrors.push(
          `Transport #${idx + 1}: Select a Transport Vendor (or set a Default Vendor in Section A).`
        );
      }
    });

    if (
      (Number(ticketDetails.customerRate) > 0 || Number(ticketDetails.vendorRate) > 0) &&
      !ticketDetails.vendorId &&
      !vendorId
    ) {
      nextErrors.push(
        'Ticket section: Select a Ticket Vendor (or set a Default Vendor in Section A).'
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
      const resolvedPrimaryVendorId = vendorId || serviceVendorIds[0] || '';
      const normalizedAccommodations = validAccs.map((a) => ({
        ...a,
        nights:
          a.checkin && a.checkout
            ? Math.max(0, calculateDetailedNights(a.checkin, a.checkout))
            : a.nights || 0,
      }));

      const auditSummary = isDuplicate
        ? `Duplicated from ${initialVoucher?.voucherNo}`
        : undefined;

      const saved = await DetailedVoucherService.save(
        {
          id: isEditingExisting ? initialVoucher?.id : undefined,
          voucherNo: voucherNo.trim().toUpperCase(),
          manualNo: manualNo.trim(),
          bookingRef: bookingRef.trim().toUpperCase(),
          voucherDate,
          customerId,
          vendorId: resolvedPrimaryVendorId,
          brandName: brandName.trim() || config.companyName,
          typeLabel: typeLabel.trim() || 'ALL IN ONE TRAVEL VOUCHER',
          packageName: packageName.trim(),
          packageCode: packageCode.trim(),
          whatsapp: whatsapp.trim(),
          familyHead:
            familyHead.trim() || validMutamers[0]?.mutamerName.trim() || '',
          status: initialVoucher?.status || 'Draft',
          specialInstructions,
          termsList: termsList.map((t) => t.trim()).filter(Boolean),
          mutamers: validMutamers,
          accommodations: normalizedAccommodations,
          transports: activeTransports,
          visaDetails,
          ticketDetails,
          flights: flights.filter(
            (f) =>
              f.flightNo.trim() ||
              f.sector.trim() ||
              f.depDatetime ||
              f.arrDatetime
          ),
          currency: Currency.PKR,
          roe: 1,
          customerAmount: Number(customerAmount) || 0,
          vendorAmount: Number(vendorAmount) || 0,
          incomeAccountId: incomeAccountId || undefined,
          showRatesOnDocument,
          auditLog: isDuplicate ? [] : initialVoucher?.auditLog || [],
          createdBy: isDuplicate ? undefined : initialVoucher?.createdBy,
        },
        auditSummary,
        isEditingExisting ? initialVoucher?.voucherNo : undefined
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
                  : 'New All-In-One Detailed Voucher'}
            </span>
            {staffEmail && (
              <span className="text-[11px] text-slate-500 font-medium">
                Operator: {staffEmail}
              </span>
            )}
          </div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white mt-1">
            Detailed All-In-One Travel Voucher Builder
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
          {/* A. CUSTOMER & DEFAULT VENDOR SELECTION */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                A. Customer & Default Vendor Selection
              </h3>
              <span className="text-[11px] font-semibold text-rose-600">* Customer Required</span>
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
                  Default / Primary Vendor (Per-Service Fallback)
                </label>
                <SearchableAccountSelect
                  accounts={vendors}
                  value={vendorId}
                  onChange={setVendorId}
                  placeholder="Select Default Vendor (Optional if set per service)..."
                  emptyOptionLabel="None (Use Per-Service Vendors Only)"
                />
              </div>
            </div>

            {/* Ledger Billing & Account Posting */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                  Billing & Customer / Vendor Ledger Impact
                </span>
                <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showRatesOnDocument}
                    onChange={(e) => setShowRatesOnDocument(e.target.checked)}
                    className="w-3.5 h-3.5 rounded text-indigo-600"
                  />
                  <span>Show Customer Rates on Print/PDF</span>
                </label>
              </div>

              {/* Service-Wise Totals Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-[11px]">
                <div>
                  <span className="block text-[9.5px] font-bold uppercase text-slate-400">
                    Hotel Total (PKR)
                  </span>
                  <span className="font-extrabold text-slate-800 dark:text-slate-200 tabular-nums">
                    PKR {serviceTotals.hotelCustomer.toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="block text-[9.5px] font-bold uppercase text-slate-400">
                    Visa Total (PKR)
                  </span>
                  <span className="font-extrabold text-slate-800 dark:text-slate-200 tabular-nums">
                    PKR {serviceTotals.visaCustomer.toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="block text-[9.5px] font-bold uppercase text-slate-400">
                    Transport Total (PKR)
                  </span>
                  <span className="font-extrabold text-slate-800 dark:text-slate-200 tabular-nums">
                    PKR {serviceTotals.transportCustomer.toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="block text-[9.5px] font-bold uppercase text-slate-400">
                    Ticket Total (PKR)
                  </span>
                  <span className="font-extrabold text-slate-800 dark:text-slate-200 tabular-nums">
                    PKR {serviceTotals.ticketCustomer.toLocaleString()}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                      Customer Total (Dr) (PKR)
                    </label>
                    {manualAmountOverride && serviceTotals.hasAnyServiceRates && (
                      <button
                        type="button"
                        onClick={() => {
                          setManualAmountOverride(false);
                          setCustomerAmount(serviceTotals.totalCustomer);
                          setVendorAmount(serviceTotals.totalVendor);
                        }}
                        className="text-[9.5px] font-bold text-blue-600 hover:underline"
                      >
                        Auto Sum
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={customerAmount || ''}
                    onChange={(e) => {
                      setManualAmountOverride(true);
                      setCustomerAmount(Math.max(0, Number(e.target.value) || 0));
                    }}
                    placeholder="0.00"
                    className="w-full px-3 py-2 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 text-xs font-extrabold text-emerald-800 dark:text-emerald-200 tabular-nums outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[10px] font-bold uppercase text-rose-700 dark:text-rose-400">
                      Vendor Total (Cr) (PKR)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setManualAmountOverride(true);
                        setVendorAmount(customerAmount);
                      }}
                      className="text-[9.5px] font-bold text-blue-600 hover:underline"
                    >
                      = Same
                    </button>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={vendorAmount || ''}
                    onChange={(e) => {
                      setManualAmountOverride(true);
                      setVendorAmount(Math.max(0, Number(e.target.value) || 0));
                    }}
                    placeholder="0.00"
                    className="w-full px-3 py-2 rounded-xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800 text-xs font-extrabold text-rose-800 dark:text-rose-200 tabular-nums outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Profit / Margin A/C
                  </label>
                  <select
                    value={incomeAccountId}
                    onChange={(e) => setIncomeAccountId(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
                  >
                    <option value="">Auto Revenue</option>
                    {revenueAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {(customerTotalPKR > 0 || vendorTotalPKR > 0) && (
                <div className="p-3 rounded-xl bg-slate-900 dark:bg-slate-950 text-white text-xs space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <span className="block text-[9.5px] uppercase text-slate-400 font-bold">
                        Customer Ledger Debit
                      </span>
                      <span className="font-extrabold text-emerald-400 tabular-nums">
                        PKR {customerTotalPKR.toLocaleString()} Dr
                      </span>
                    </div>
                    <div>
                      <span className="block text-[9.5px] uppercase text-slate-400 font-bold">
                        Vendor Ledger Credit
                      </span>
                      <span className="font-extrabold text-rose-400 tabular-nums">
                        PKR {vendorTotalPKR.toLocaleString()} Cr
                      </span>
                    </div>
                    <div>
                      <span className="block text-[9.5px] uppercase text-slate-400 font-bold">
                        Margin / Service Profit
                      </span>
                      <span className="font-extrabold text-amber-400 tabular-nums">
                        PKR {marginTotalPKR.toLocaleString()}
                      </span>
                    </div>
                  </div>
                  {vendorLedgerBreakdown.length > 0 && (
                    <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="text-[9.5px] uppercase font-extrabold text-slate-400">
                        Vendor Ledger Split:
                      </span>
                      {vendorLedgerBreakdown.map((item) => (
                        <span
                          key={item.vendorId || item.name}
                          className={`px-2 py-0.5 rounded-md font-bold tabular-nums ${
                            item.vendorId
                              ? 'bg-slate-800 text-rose-300 border border-slate-700'
                              : 'bg-amber-950/60 text-amber-300 border border-amber-700'
                          }`}
                        >
                          {item.name} ({item.services.join(', ')}): PKR {item.amount.toLocaleString()} Cr
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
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
                  Voucher Type / Package List
                </label>
                <select
                  value={isCustomTypeLabel ? '__CUSTOM__' : typeLabel}
                  onChange={(e) => {
                    if (e.target.value === '__CUSTOM__') {
                      setIsCustomTypeLabel(true);
                    } else {
                      setIsCustomTypeLabel(false);
                      setTypeLabel(e.target.value);
                    }
                  }}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold uppercase outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {DETAILED_VOUCHER_TYPE_LABELS.map((lbl) => (
                    <option key={lbl} value={lbl}>
                      {lbl}
                    </option>
                  ))}
                  <option value="__CUSTOM__">Custom Label...</option>
                </select>
                {isCustomTypeLabel && (
                  <input
                    type="text"
                    value={typeLabel}
                    onChange={(e) => setTypeLabel(e.target.value.toUpperCase())}
                    placeholder="Enter custom voucher label..."
                    className="mt-1.5 w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-blue-300 text-xs font-bold uppercase outline-none"
                  />
                )}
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
                  placeholder="e.g. 15 Days Umrah"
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
                  Voucher No *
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
                  Manual No / Booking Ref
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={manualNo}
                    onChange={(e) => setManualNo(e.target.value)}
                    placeholder="Manual #"
                    className="w-full px-2.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <input
                    type="text"
                    value={bookingRef}
                    onChange={(e) => setBookingRef(e.target.value.toUpperCase())}
                    placeholder="Booking Ref"
                    className="w-full px-2.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold uppercase outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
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

          {/* E. HOTEL BOOKING SECTION (FULL HOTEL VOUCHER PARITY) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <div className="flex items-center gap-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  E. Hotel Booking Details ({accommodations.length})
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

            <div className="space-y-4">
              {accommodations.map((acc, idx) => {
                const invalidDates =
                  acc.checkin &&
                  acc.checkout &&
                  calculateDetailedNights(acc.checkin, acc.checkout) < 0;
                const isCustomRoomType =
                  Boolean(acc.roomType) &&
                  !DETAILED_VOUCHER_ROOM_TYPES.includes(acc.roomType);

                return (
                  <div
                    key={acc.id}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-extrabold uppercase text-slate-600 dark:text-slate-300">
                          Hotel Stay #{idx + 1}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300">
                          Check-in: {acc.checkInTimeNote || '4:00 PM - 06:00 PM'}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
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
                        <button
                          type="button"
                          onClick={() => cloneAccommodation(acc)}
                          className="text-xs font-bold text-blue-600 hover:underline"
                        >
                          + Clone
                        </button>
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
                          Country
                        </label>
                        <select
                          value={acc.country || 'Saudi Arabia'}
                          onChange={(e) =>
                            updateAccommodation(acc.id, { country: e.target.value })
                          }
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold outline-none"
                        >
                          {DETAILED_VOUCHER_COUNTRIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>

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
                          Hotel Name (Makkah / Madinah Auto-Suggest)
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
                          placeholder="HCN / Booking #"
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
                          Room Type
                        </label>
                        <select
                          value={isCustomRoomType ? 'OTHER' : acc.roomType}
                          onChange={(e) =>
                            updateAccommodation(acc.id, {
                              roomType:
                                e.target.value === 'OTHER' ? '' : e.target.value,
                            })
                          }
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold outline-none"
                        >
                          {DETAILED_VOUCHER_ROOM_TYPES.map((rt) => (
                            <option key={rt} value={rt}>
                              {rt}
                            </option>
                          ))}
                          <option value="OTHER">Other Type (Custom)...</option>
                        </select>
                        {isCustomRoomType && (
                          <input
                            type="text"
                            value={acc.roomType}
                            onChange={(e) =>
                              updateAccommodation(acc.id, {
                                roomType: e.target.value,
                              })
                            }
                            placeholder="Enter custom room type..."
                            className="mt-1.5 w-full px-2.5 py-1.5 rounded-lg border border-blue-300 bg-white dark:bg-slate-900 text-xs font-bold outline-none"
                          />
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-1.5">
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                            Rooms
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={acc.numRooms ?? 1}
                            onChange={(e) =>
                              updateAccommodation(acc.id, {
                                numRooms: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className="w-full px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-center outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                            Adults
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={acc.adults ?? 2}
                            onChange={(e) =>
                              updateAccommodation(acc.id, {
                                adults: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-center outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                            Children
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={acc.children ?? 0}
                            onChange={(e) =>
                              updateAccommodation(acc.id, {
                                children: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-center outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Meal Plan Multi-Select + Dates & Check-in Timing */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end pt-1">
                      <div className="lg:col-span-5">
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Meal Plan (Multi-select + Short Code)
                        </label>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {MEAL_PLAN_TOGGLES.map((mealOpt) => {
                            const active = (acc.meals || []).includes(mealOpt);
                            return (
                              <button
                                key={mealOpt}
                                type="button"
                                onClick={() => toggleHotelMealPlan(acc.id, mealOpt)}
                                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                                  active
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                {mealOpt}
                              </button>
                            );
                          })}
                          <select
                            value={acc.meal}
                            onChange={(e) =>
                              updateAccommodation(acc.id, { meal: e.target.value })
                            }
                            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-bold outline-none"
                          >
                            {DETAILED_VOUCHER_MEALS.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="lg:col-span-2">
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Check-in Time Note
                        </label>
                        <input
                          type="text"
                          value={acc.checkInTimeNote || '4:00 PM - 06:00 PM'}
                          onChange={(e) =>
                            updateAccommodation(acc.id, {
                              checkInTimeNote: e.target.value,
                            })
                          }
                          className="w-full px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold outline-none"
                        />
                      </div>

                      <div className="lg:col-span-2">
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Check-in Date
                        </label>
                        <input
                          type="date"
                          value={acc.checkin}
                          onChange={(e) =>
                            updateAccommodation(acc.id, {
                              checkin: e.target.value,
                            })
                          }
                          className="w-full px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold outline-none"
                        />
                      </div>

                      <div className="lg:col-span-2">
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Check-out Date
                        </label>
                        <input
                          type="date"
                          value={acc.checkout}
                          onChange={(e) =>
                            updateAccommodation(acc.id, {
                              checkout: e.target.value,
                            })
                          }
                          className={`w-full px-2 py-2 rounded-lg border text-[11px] font-bold outline-none ${
                            invalidDates
                              ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/30'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                          }`}
                        />
                      </div>

                      <div className="lg:col-span-1">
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

                    {/* Hotel Vendor, Rate, ROE & Total Sub-Bar */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                      <div className="sm:col-span-2 lg:col-span-5">
                        <label className="block text-[10px] font-bold uppercase text-rose-700 dark:text-rose-400 mb-1">
                          Hotel Vendor (Ledger A/C)
                        </label>
                        <SearchableAccountSelect
                          accounts={vendors}
                          value={acc.vendorId || ''}
                          onChange={(val) =>
                            updateAccommodation(acc.id, { vendorId: val })
                          }
                          placeholder={serviceVendorPlaceholder}
                          emptyOptionLabel={serviceVendorEmptyLabel}
                          buttonClassName="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs font-bold outline-none text-slate-800 dark:text-slate-100 transition-all flex items-center justify-between"
                        />
                      </div>
                      <div className="lg:col-span-2">
                        <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                          Rate (/ Rm / Nt)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={acc.customerRate || ''}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            updateAccommodation(acc.id, {
                              customerRate: val,
                              vendorRate: val,
                            });
                          }}
                          placeholder="0"
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-extrabold text-slate-900 dark:text-white tabular-nums outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div className="lg:col-span-2">
                        <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                          ROE
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={acc.roe ?? 1}
                          onChange={(e) =>
                            updateAccommodation(acc.id, {
                              roe: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          placeholder="1"
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-extrabold text-blue-700 dark:text-blue-300 tabular-nums outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div className="lg:col-span-3">
                        <label className="block text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400 mb-1">
                          Total (PKR)
                        </label>
                        <div className="w-full px-3 py-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs font-extrabold text-emerald-800 dark:text-emerald-200 tabular-nums flex items-center justify-between">
                          <span>
                            PKR{' '}
                            {(
                              Math.round(
                                (Number(acc.customerRate) || 0) *
                                  Math.max(1, Number(acc.numRooms) || 1) *
                                  (acc.nights > 0 ? acc.nights : 1) *
                                  (Number(acc.roe) > 0 ? Number(acc.roe) : 1) *
                                  100
                              ) / 100
                            ).toLocaleString()}
                          </span>
                          <span className="text-[9.5px] font-semibold text-emerald-600/80 dark:text-emerald-400/80">
                            {acc.numRooms ?? 1}R×{acc.nights > 0 ? acc.nights : 1}N
                          </span>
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

          {/* F. VISA SECTION (FULL VISA VOUCHER PARITY) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  F. Visa & Immigration Section ({visaDetails.applicants.length} Applicants)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Embassy filing status, KSA arrival timing, and stay duration per passport.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={syncMutamersToVisa}
                  className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[11px] font-bold hover:bg-amber-100 transition-colors"
                >
                  Sync from Mutamers
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setVisaDetails((prev) => ({
                      ...prev,
                      applicants: [
                        ...prev.applicants,
                        createEmptyVisaApplicant(prev),
                      ],
                    }))
                  }
                  className="px-3.5 py-1.5 rounded-xl bg-blue-600 text-white text-[11px] font-bold hover:bg-blue-700 transition-colors"
                >
                  + Add Visa Applicant
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-center p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={visaDetails.sendToEmbassy}
                  onChange={(e) =>
                    updateVisaDefaults({ sendToEmbassy: e.target.checked })
                  }
                  className="w-4 h-4 rounded text-amber-600"
                />
                <span>Send to Embassy (Embassy Filing)</span>
              </label>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Visa Type
                </label>
                <select
                  value={visaDetails.visaType}
                  onChange={(e) =>
                    updateVisaDefaults({ visaType: e.target.value })
                  }
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold outline-none"
                >
                  {DETAILED_VOUCHER_VISA_TYPES.map((vt) => (
                    <option key={vt} value={vt}>
                      {vt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">
                    Visa Qty
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      updateVisaDefaults({
                        quantity: Math.max(
                          1,
                          visaDetails.applicants.length || mutamers.length
                        ),
                      })
                    }
                    className="text-[9.5px] font-bold text-blue-600 hover:underline"
                  >
                    = PAX
                  </button>
                </div>
                <input
                  type="number"
                  min={0}
                  value={visaDetails.quantity ?? serviceTotals.visaQty ?? 0}
                  onChange={(e) =>
                    updateVisaDefaults({
                      quantity: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-extrabold text-center tabular-nums outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Embassy / Visa Notes
                </label>
                <input
                  type="text"
                  value={visaDetails.embassyNotes}
                  onChange={(e) =>
                    updateVisaDefaults({ embassyNotes: e.target.value })
                  }
                  placeholder="Optional embassy remarks..."
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium outline-none"
                />
              </div>
            </div>

            {/* Default Stay Details + Apply to All */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end p-3 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-800/40">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Default Check-in Date
                </label>
                <input
                  type="date"
                  value={visaDetails.defaultCheckInDate}
                  onChange={(e) =>
                    updateVisaDefaults({ defaultCheckInDate: e.target.value })
                  }
                  className="w-full px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  KSA Arrival Time
                </label>
                <input
                  type="text"
                  value={visaDetails.defaultKsaArrivalTime}
                  onChange={(e) =>
                    updateVisaDefaults({ defaultKsaArrivalTime: e.target.value })
                  }
                  placeholder="e.g. 04:30 PM"
                  className="w-full px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Default Check-out Date
                </label>
                <input
                  type="date"
                  value={visaDetails.defaultCheckOutDate}
                  onChange={(e) =>
                    updateVisaDefaults({ defaultCheckOutDate: e.target.value })
                  }
                  className="w-full px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Stay Duration (Days)
                </label>
                <input
                  type="number"
                  min={0}
                  value={visaDetails.defaultDurationOfStay}
                  onChange={(e) =>
                    updateVisaDefaults({
                      defaultDurationOfStay: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-extrabold text-center tabular-nums outline-none"
                />
              </div>
              <div>
                <button
                  type="button"
                  onClick={applyVisaDefaultsToAllApplicants}
                  disabled={visaDetails.applicants.length === 0}
                  className="w-full px-3 py-2 rounded-lg bg-amber-600 text-white text-[11px] font-bold hover:bg-amber-700 disabled:opacity-40 transition-colors"
                >
                  Apply Travel Details to All
                </button>
              </div>
            </div>

            {/* Visa Vendor, Rate, ROE & Total Sub-Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50">
              <div className="sm:col-span-2 lg:col-span-5">
                <label className="block text-[10px] font-bold uppercase text-rose-700 dark:text-rose-400 mb-1">
                  Visa Vendor (Ledger A/C)
                </label>
                <SearchableAccountSelect
                  accounts={vendors}
                  value={visaDetails.vendorId || ''}
                  onChange={(val) => updateVisaDefaults({ vendorId: val })}
                  placeholder={serviceVendorPlaceholder}
                  emptyOptionLabel={serviceVendorEmptyLabel}
                  buttonClassName="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs font-bold outline-none text-slate-800 dark:text-slate-100 transition-all flex items-center justify-between"
                />
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                  Rate (/ Visa)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={visaDetails.customerRate || ''}
                  onChange={(e) => {
                    const val = Math.max(0, Number(e.target.value) || 0);
                    updateVisaDefaults({
                      customerRate: val,
                      vendorRate: val,
                    });
                  }}
                  placeholder="0"
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-extrabold text-slate-900 dark:text-white tabular-nums outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                  ROE
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={visaDetails.roe ?? 1}
                  onChange={(e) =>
                    updateVisaDefaults({
                      roe: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  placeholder="1"
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-extrabold text-blue-700 dark:text-blue-300 tabular-nums outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="lg:col-span-3">
                <label className="block text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400 mb-1">
                  Total (PKR)
                </label>
                <div className="w-full px-3 py-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs font-extrabold text-emerald-800 dark:text-emerald-200 tabular-nums flex items-center justify-between">
                  <span>PKR {serviceTotals.visaCustomer.toLocaleString()}</span>
                  <span className="text-[9.5px] font-semibold text-emerald-600/80 dark:text-emerald-400/80">
                    {serviceTotals.visaQty} Pax
                  </span>
                </div>
              </div>
            </div>

            {visaDetails.applicants.length > 0 && (
              <div className="space-y-2.5">
                {visaDetails.applicants.map((app, aIdx) => (
                  <div
                    key={app.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-extrabold text-slate-500 uppercase">
                        Applicant #{aIdx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setVisaDetails((prev) => ({
                            ...prev,
                            applicants: prev.applicants.filter(
                              (row) => row.id !== app.id
                            ),
                          }))
                        }
                        className="text-xs font-bold text-rose-600 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Pax Name
                        </label>
                        <input
                          type="text"
                          value={app.paxName}
                          onChange={(e) =>
                            updateVisaApplicant(app.id, { paxName: e.target.value })
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Passport #
                        </label>
                        <input
                          type="text"
                          value={app.passportNumber}
                          onChange={(e) =>
                            updateVisaApplicant(app.id, {
                              passportNumber: e.target.value.toUpperCase(),
                            })
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono uppercase outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Visa #
                        </label>
                        <input
                          type="text"
                          value={app.visaNo || ''}
                          onChange={(e) =>
                            updateVisaApplicant(app.id, { visaNo: e.target.value })
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          MOFA / GRP #
                        </label>
                        <div className="grid grid-cols-2 gap-1">
                          <input
                            type="text"
                            value={app.mofaNo || ''}
                            onChange={(e) =>
                              updateVisaApplicant(app.id, { mofaNo: e.target.value })
                            }
                            placeholder="MOFA"
                            className="w-full px-1.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] outline-none"
                          />
                          <input
                            type="text"
                            value={app.grpNo || ''}
                            onChange={(e) =>
                              updateVisaApplicant(app.id, { grpNo: e.target.value })
                            }
                            placeholder="GRP"
                            className="w-full px-1.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] outline-none"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Visa Filing
                        </label>
                        <select
                          value={app.visaStatus || 'Issued'}
                          onChange={(e) =>
                            updateVisaApplicant(app.id, {
                              visaStatus: e.target.value,
                            })
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold outline-none"
                        >
                          {DETAILED_VOUCHER_VISA_STATUSES.map((vs) => (
                            <option key={vs} value={vs}>
                              {vs}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Check-in Date
                        </label>
                        <input
                          type="date"
                          value={app.checkInDate}
                          onChange={(e) =>
                            updateVisaApplicant(app.id, {
                              checkInDate: e.target.value,
                            })
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          KSA Arrival Time
                        </label>
                        <input
                          type="text"
                          value={app.ksaArrivalTime}
                          onChange={(e) =>
                            updateVisaApplicant(app.id, {
                              ksaArrivalTime: e.target.value,
                            })
                          }
                          placeholder="04:30 PM"
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Check-out Date
                        </label>
                        <input
                          type="date"
                          value={app.checkOutDate}
                          onChange={(e) =>
                            updateVisaApplicant(app.id, {
                              checkOutDate: e.target.value,
                            })
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Days in KSA
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={app.durationOfStay}
                          onChange={(e) =>
                            updateVisaApplicant(app.id, {
                              durationOfStay: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs font-extrabold text-center tabular-nums outline-none"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* G. TRANSPORT SECTION (FULL TRANSPORT VOUCHER PARITY + ALL SECTORS DROPDOWN) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                G. Transport & Logistics ({transports.length})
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
            <datalist id="dv-confirmed-vendors">
              {vendors.map((v) => (
                <option key={v.id} value={v.name} />
              ))}
            </datalist>

            <div className="space-y-4">
              {transports.map((tr, idx) => (
                <div
                  key={tr.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold uppercase text-slate-500">
                      Transport Movement #{idx + 1}
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => cloneTransport(tr)}
                        className="text-xs font-bold text-blue-600 hover:underline"
                      >
                        + Clone
                      </button>
                      {transports.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setTransports((prev) =>
                              prev.filter((row) => row.id !== tr.id)
                            )
                          }
                          className="text-xs font-bold text-rose-600 hover:underline"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
                    {/* Sector / Trip Type Dropdown */}
                    <div className="lg:col-span-5">
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Sector / Trip Type (All Sectors List)
                      </label>
                      <select
                        value={tr.sector || ''}
                        onChange={(e) =>
                          handleTransportSectorSelect(tr.id, e.target.value)
                        }
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold outline-none"
                      >
                        <option value="">Select Sector...</option>
                        {DETAILED_VOUCHER_TRANSPORT_SECTORS.map((sec) => (
                          <option key={sec.label} value={sec.label}>
                            {sec.label}
                          </option>
                        ))}
                        <option value="CUSTOM">
                          Other / Custom Single Route...
                        </option>
                        <option value="MULTI_SECTOR">
                          MULTI-SECTOR (Multiple Sectors in Single Row)
                        </option>
                      </select>
                    </div>

                    <div className="lg:col-span-3">
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Vehicle
                      </label>
                      <select
                        value={tr.vehicle || 'Car'}
                        onChange={(e) =>
                          updateTransport(tr.id, { vehicle: e.target.value })
                        }
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold outline-none"
                      >
                        {DETAILED_VOUCHER_TRANSPORT_VEHICLES.map((v) => (
                          <option key={v} value={v}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="lg:col-span-1">
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Qty
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={tr.numVehicles ?? 1}
                        onChange={(e) =>
                          updateTransport(tr.id, {
                            numVehicles: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        className="w-full px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-extrabold text-center outline-none"
                      />
                    </div>

                    <div className="lg:col-span-3">
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Movement / Travel Date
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
                  </div>

                  {/* Custom Sector Label */}
                  {tr.sector === 'CUSTOM' && (
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Custom Sector / Route Name
                      </label>
                      <input
                        type="text"
                        value={tr.customLabel || ''}
                        onChange={(e) =>
                          updateTransport(tr.id, { customLabel: e.target.value })
                        }
                        placeholder="e.g. Makkah Hotel → Taif → Makkah"
                        className="w-full px-3 py-2 rounded-lg border border-blue-300 bg-white dark:bg-slate-900 text-xs font-bold outline-none"
                      />
                    </div>
                  )}

                  {/* Multi-Sector Builder */}
                  {tr.isMultiSector && (
                    <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[10px] font-extrabold uppercase text-indigo-700 dark:text-indigo-300">
                          Multi-Sector Route Templates & Segments
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateTransport(tr.id, {
                              subSectors: [
                                ...(tr.subSectors || []),
                                { route: '', date: tr.travelDate || '', note: '' },
                              ],
                            })
                          }
                          className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-bold hover:bg-indigo-700"
                        >
                          + Add Sector Line
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {DETAILED_VOUCHER_MULTI_SECTOR_TEMPLATES.map((tpl) => (
                          <button
                            key={tpl.label}
                            type="button"
                            onClick={() =>
                              updateTransport(tr.id, {
                                subSectors: tpl.routes.map((route) => ({
                                  route,
                                  date: tr.travelDate || '',
                                  note: '',
                                })),
                              })
                            }
                            className="px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold hover:bg-indigo-100"
                          >
                            {tpl.label}
                          </button>
                        ))}
                      </div>

                      <div className="space-y-1.5">
                        {(tr.subSectors || []).map((sub, sIdx) => (
                          <div
                            key={sIdx}
                            className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                          >
                            <input
                              type="text"
                              value={sub.route}
                              onChange={(e) => {
                                const next = [...(tr.subSectors || [])];
                                next[sIdx] = { ...next[sIdx], route: e.target.value };
                                updateTransport(tr.id, { subSectors: next });
                              }}
                              placeholder="Route (e.g. JED → MAK)"
                              className="sm:col-span-5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold outline-none"
                            />
                            <input
                              type="date"
                              value={sub.date}
                              onChange={(e) => {
                                const next = [...(tr.subSectors || [])];
                                next[sIdx] = { ...next[sIdx], date: e.target.value };
                                updateTransport(tr.id, { subSectors: next });
                              }}
                              className="sm:col-span-3 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold outline-none"
                            />
                            <input
                              type="text"
                              value={sub.note}
                              onChange={(e) => {
                                const next = [...(tr.subSectors || [])];
                                next[sIdx] = { ...next[sIdx], note: e.target.value };
                                updateTransport(tr.id, { subSectors: next });
                              }}
                              placeholder="Hotel / Flight note"
                              className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const next = (tr.subSectors || []).filter(
                                  (_, i) => i !== sIdx
                                );
                                updateTransport(tr.id, { subSectors: next });
                              }}
                              className="sm:col-span-1 text-center text-rose-500 font-bold text-xs"
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Transporter, Type, Driver Details & Vendor Confirmation */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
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

                    <div>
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

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Driver Name
                      </label>
                      <input
                        type="text"
                        value={tr.driverName || ''}
                        onChange={(e) =>
                          updateTransport(tr.id, { driverName: e.target.value })
                        }
                        placeholder="Driver full name"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Driver Contact / Mobile
                      </label>
                      <input
                        type="text"
                        value={tr.driverContact || ''}
                        onChange={(e) =>
                          updateTransport(tr.id, { driverContact: e.target.value })
                        }
                        placeholder="+966 5X XXX XXXX"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                    <div className="sm:col-span-4">
                      <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(tr.transportBooked)}
                          onChange={(e) =>
                            updateTransport(tr.id, {
                              transportBooked: e.target.checked,
                            })
                          }
                          className="w-4 h-4 rounded text-emerald-600"
                        />
                        <span>Booking Confirmed with Vendor</span>
                      </label>
                    </div>
                    {tr.transportBooked && (
                      <div className="sm:col-span-4">
                        <input
                          type="text"
                          list="dv-confirmed-vendors"
                          value={tr.confirmedVendorName || ''}
                          onChange={(e) =>
                            updateTransport(tr.id, {
                              confirmedVendorName: e.target.value,
                            })
                          }
                          placeholder="Select/type Confirmed Vendor..."
                          className="w-full px-2.5 py-2 rounded-lg border border-emerald-300 bg-white dark:bg-slate-900 text-xs font-bold outline-none"
                        />
                      </div>
                    )}
                    <div className={tr.transportBooked ? 'sm:col-span-4' : 'sm:col-span-8'}>
                      <input
                        type="text"
                        value={tr.description}
                        onChange={(e) =>
                          updateTransport(tr.id, { description: e.target.value })
                        }
                        placeholder="Pickup/Drop hotel notes or description..."
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium outline-none"
                      />
                    </div>
                  </div>

                  {/* Transport Vendor, Rate, ROE & Total Sub-Bar */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                    <div className="sm:col-span-2 lg:col-span-5">
                      <label className="block text-[10px] font-bold uppercase text-rose-700 dark:text-rose-400 mb-1">
                        Transport Vendor (Ledger A/C)
                      </label>
                      <SearchableAccountSelect
                        accounts={vendors}
                        value={tr.vendorId || ''}
                        onChange={(val) =>
                          updateTransport(tr.id, { vendorId: val })
                        }
                        placeholder={serviceVendorPlaceholder}
                        emptyOptionLabel={serviceVendorEmptyLabel}
                        buttonClassName="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs font-bold outline-none text-slate-800 dark:text-slate-100 transition-all flex items-center justify-between"
                      />
                    </div>
                    <div className="lg:col-span-2">
                      <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                        Rate (/ Vehicle)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={tr.customerRate || ''}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          updateTransport(tr.id, {
                            customerRate: val,
                            vendorRate: val,
                          });
                        }}
                        placeholder="0"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-extrabold text-slate-900 dark:text-white tabular-nums outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div className="lg:col-span-2">
                      <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                        ROE
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={tr.roe ?? 1}
                        onChange={(e) =>
                          updateTransport(tr.id, {
                            roe: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        placeholder="1"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-extrabold text-blue-700 dark:text-blue-300 tabular-nums outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div className="lg:col-span-3">
                      <label className="block text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400 mb-1">
                        Total (PKR)
                      </label>
                      <div className="w-full px-3 py-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs font-extrabold text-emerald-800 dark:text-emerald-200 tabular-nums flex items-center justify-between">
                        <span>
                          PKR{' '}
                          {(
                            Math.round(
                              (Number(tr.customerRate) || 0) *
                                Math.max(1, Number(tr.numVehicles) || 1) *
                                (Number(tr.roe) > 0 ? Number(tr.roe) : 1) *
                                100
                            ) / 100
                          ).toLocaleString()}
                        </span>
                        <span className="text-[9.5px] font-semibold text-emerald-600/80 dark:text-emerald-400/80">
                          {tr.numVehicles ?? 1} Veh
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* H. TICKET & FLIGHT DETAILS (FULL TICKET VOUCHER PARITY) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5 shadow-sm">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              H. Ticket & Flight Details (Ticket Voucher Parity + Connecting Segments)
            </h3>

            <datalist id="dv-airlines">
              {DETAILED_VOUCHER_AIRLINES.map((air) => (
                <option key={air} value={air} />
              ))}
            </datalist>
            <datalist id="dv-flight-sectors">
              {DETAILED_VOUCHER_FLIGHT_SECTORS.map((sec) => (
                <option key={sec} value={sec} />
              ))}
            </datalist>

            {/* Master Ticket Details Box */}
            <div className="p-3.5 rounded-xl bg-cyan-50/50 dark:bg-cyan-950/20 border border-cyan-200/80 dark:border-cyan-800/40 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Airline
                </label>
                <input
                  type="text"
                  list="dv-airlines"
                  value={ticketDetails.airline}
                  onChange={(e) =>
                    setTicketDetails((prev) => ({
                      ...prev,
                      airline: e.target.value.toUpperCase(),
                    }))
                  }
                  placeholder="e.g. PIA, SAUDIA"
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold uppercase outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  PNR / E-Ticket #
                </label>
                <input
                  type="text"
                  value={ticketDetails.pnrOrTicketNo}
                  onChange={(e) =>
                    setTicketDetails((prev) => ({
                      ...prev,
                      pnrOrTicketNo: e.target.value.toUpperCase(),
                    }))
                  }
                  placeholder="e.g. 125-1234567890"
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold uppercase outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Overall Ticket Sector
                </label>
                <input
                  type="text"
                  list="dv-flight-sectors"
                  value={ticketDetails.sector}
                  onChange={(e) =>
                    setTicketDetails((prev) => ({
                      ...prev,
                      sector: e.target.value.toUpperCase(),
                    }))
                  }
                  placeholder="e.g. ISB-JED-ISB"
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold uppercase outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Lead Passenger Name
                </label>
                <input
                  type="text"
                  value={ticketDetails.passengerName}
                  onChange={(e) =>
                    setTicketDetails((prev) => ({
                      ...prev,
                      passengerName: e.target.value,
                    }))
                  }
                  placeholder="Optional if same as Family Head"
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Lead Passport #
                </label>
                <input
                  type="text"
                  value={ticketDetails.passportNumber}
                  onChange={(e) =>
                    setTicketDetails((prev) => ({
                      ...prev,
                      passportNumber: e.target.value.toUpperCase(),
                    }))
                  }
                  placeholder="Optional"
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono uppercase outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Ticket Baggage / Notes
                </label>
                <input
                  type="text"
                  value={ticketDetails.notes}
                  onChange={(e) =>
                    setTicketDetails((prev) => ({
                      ...prev,
                      notes: e.target.value,
                    }))
                  }
                  placeholder="e.g. 30KG + 7KG Hand Carry"
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">
                    Ticket Qty
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setTicketDetails((prev) => ({
                        ...prev,
                        quantity: Math.max(1, mutamers.length),
                      }))
                    }
                    className="text-[9.5px] font-bold text-blue-600 hover:underline"
                  >
                    = PAX
                  </button>
                </div>
                <input
                  type="number"
                  min={0}
                  value={ticketDetails.quantity ?? serviceTotals.ticketQty ?? 0}
                  onChange={(e) =>
                    setTicketDetails((prev) => ({
                      ...prev,
                      quantity: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-extrabold text-center tabular-nums outline-none"
                />
              </div>

              {/* Ticket Vendor, Rate, ROE & Total Sub-Bar */}
              <div className="sm:col-span-2 lg:col-span-3 pt-2 border-t border-cyan-200/70 dark:border-cyan-800/50 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-2 lg:col-span-5">
                  <label className="block text-[10px] font-bold uppercase text-rose-700 dark:text-rose-400 mb-1">
                    Ticket Vendor (Ledger A/C)
                  </label>
                  <SearchableAccountSelect
                    accounts={vendors}
                    value={ticketDetails.vendorId || ''}
                    onChange={(val) =>
                      setTicketDetails((prev) => ({
                        ...prev,
                        vendorId: val,
                      }))
                    }
                    placeholder={serviceVendorPlaceholder}
                    emptyOptionLabel={serviceVendorEmptyLabel}
                    buttonClassName="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs font-bold outline-none text-slate-800 dark:text-slate-100 transition-all flex items-center justify-between"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                    Rate (/ Ticket)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={ticketDetails.customerRate || ''}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      setTicketDetails((prev) => ({
                        ...prev,
                        customerRate: val,
                        vendorRate: val,
                      }));
                    }}
                    placeholder="0"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-extrabold text-slate-900 dark:text-white tabular-nums outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                    ROE
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={ticketDetails.roe ?? 1}
                    onChange={(e) =>
                      setTicketDetails((prev) => ({
                        ...prev,
                        roe: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    placeholder="1"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-extrabold text-blue-700 dark:text-blue-300 tabular-nums outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </div>

                <div className="lg:col-span-3">
                  <label className="block text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400 mb-1">
                    Total (PKR)
                  </label>
                  <div className="w-full px-3 py-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs font-extrabold text-emerald-800 dark:text-emerald-200 tabular-nums flex items-center justify-between">
                    <span>PKR {serviceTotals.ticketCustomer.toLocaleString()}</span>
                    <span className="text-[9.5px] font-semibold text-emerald-600/80 dark:text-emerald-400/80">
                      {serviceTotals.ticketQty} Tkt
                    </span>
                  </div>
                </div>
              </div>
            </div>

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
                          className="w-full px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold uppercase outline-none"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Airline
                        </label>
                        <input
                          type="text"
                          list="dv-airlines"
                          value={fl.airline || ''}
                          onChange={(e) =>
                            updateFlight(fl.id, {
                              airline: e.target.value.toUpperCase(),
                            })
                          }
                          placeholder="PIA"
                          className="w-full px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold uppercase outline-none"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Sector
                        </label>
                        <select
                          value={
                            DETAILED_VOUCHER_FLIGHT_SECTORS.includes(fl.sector)
                              ? fl.sector
                              : '__CUSTOM__'
                          }
                          onChange={(e) => {
                            if (e.target.value === '__CUSTOM__') {
                              updateFlight(fl.id, { sector: '' });
                            } else {
                              updateFlight(fl.id, { sector: e.target.value });
                            }
                          }}
                          className="w-full px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold uppercase outline-none"
                        >
                          {DETAILED_VOUCHER_FLIGHT_SECTORS.map((sec) => (
                            <option key={sec} value={sec}>
                              {sec}
                            </option>
                          ))}
                          <option value="__CUSTOM__">Custom...</option>
                        </select>
                        {!DETAILED_VOUCHER_FLIGHT_SECTORS.includes(fl.sector) && (
                          <input
                            type="text"
                            value={fl.sector}
                            onChange={(e) =>
                              updateFlight(fl.id, {
                                sector: e.target.value.toUpperCase(),
                              })
                            }
                            placeholder="KHI - JED"
                            className="mt-1 w-full px-2 py-1.5 rounded-lg border border-blue-300 bg-white dark:bg-slate-900 text-xs font-bold uppercase outline-none"
                          />
                        )}
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Departure Date/Time
                        </label>
                        <input
                          type="datetime-local"
                          value={fl.depDatetime}
                          onChange={(e) =>
                            updateFlight(fl.id, { depDatetime: e.target.value })
                          }
                          className="w-full px-1.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold outline-none"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Arrival Date/Time
                        </label>
                        <input
                          type="datetime-local"
                          value={fl.arrDatetime}
                          onChange={(e) =>
                            updateFlight(fl.id, { arrDatetime: e.target.value })
                          }
                          className="w-full px-1.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold outline-none"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          PNR
                        </label>
                        <input
                          type="text"
                          value={fl.pnr || ''}
                          onChange={(e) =>
                            updateFlight(fl.id, {
                              pnr: e.target.value.toUpperCase(),
                            })
                          }
                          className="w-full px-1.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono uppercase outline-none"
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

          {/* I. SPECIAL INSTRUCTIONS & J. URDU TERMS */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5 shadow-sm">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 mb-2">
                I. Special Instructions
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
                    J. Terms & Instructions (Urdu RTL)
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
                  Live A4 Single-Page Preview
                </span>
                <span className="text-[10px] font-bold text-slate-400">
                  Auto-updates as you type
                </span>
              </div>
              <div className="overflow-auto max-h-[82vh] rounded-xl bg-white border border-slate-200 p-1">
                <div
                  style={{
                    width: '794px',
                    zoom: 0.56,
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
