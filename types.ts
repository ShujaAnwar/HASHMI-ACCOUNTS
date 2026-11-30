export enum Currency {
  SAR = 'SAR',
  PKR = 'PKR'
}

export enum AccountType {
  CUSTOMER = 'CUSTOMER',
  VENDOR = 'VENDOR',
  CASH_BANK = 'CASH_BANK',
  EXPENSE = 'EXPENSE',
  EQUITY = 'EQUITY',
  REVENUE = 'REVENUE'
}

export interface LedgerEntry {
  id: string;
  date: string;
  voucherId: string | null;
  voucherNum: string;
  description: string;
  debit: number;
  credit: number;
  balanceAfter: number;
  currency?: Currency;
  roe?: number;
  createdAt?: string;
  voucherStatus?: VoucherStatus;
}

export interface Account {
  id: string;
  code?: string;
  name: string;
  type: AccountType;
  cell?: string;
  location?: string;
  currency: Currency; // Mandatory head currency
  balance: number; // Stored in PKR
  ledger: LedgerEntry[];
  // Branding for white-label vouchers
  companyName?: string;
  contactNumber?: string;
  logoUrl?: string;
}

export enum VoucherType {
  RECEIPT = 'RV',
  HOTEL = 'HV',
  TRANSPORT = 'TV',
  VISA = 'VV',
  TICKET = 'TK',
  PAYMENT = 'PV',
  ALL_IN_ONE = 'AV',
  PACKAGE = 'PKV'
}

export enum VoucherStatus {
  POSTED = 'POSTED',
  VOID = 'VOID'
}

export interface Voucher {
  id: string;
  type: VoucherType;
  voucherNum: string;
  date: string;
  currency: Currency;
  roe: number;
  totalAmountPKR: number;
  description: string;
  status: VoucherStatus;
  reference?: string;
  customerId?: string;
  vendorId?: string;
  details?: any;
  createdAt?: string;
}

export interface AppConfig {
  companyName: string;
  appSubtitle: string;
  companyAddress: string;
  companyPhone: string;
  companyCell: string;
  companyEmail: string;
  companyLogo?: string;
  logoSize: number;
  defaultROE: number;
  accountNameCase?: 'Sentence Case' | 'camelCase' | 'UPPERCASE' | 'lowercase';
  banks: { id: string; name: string; accountNumber: string, address: string }[];
  autoBackupEnabled?: boolean;
  autoBackupIntervalEnabled?: boolean;
  autoBackupIntervalHours?: number;
  showHotelsList?: boolean;
  autoRefreshEnabled?: boolean;
  autoRefreshIntervalMinutes?: number;
  hotelPoliciesShow?: boolean;
  hotelPoliciesText?: string;
  showVoucherQRCode?: boolean;
  voucherQRCodeSize?: number;
  publicWebUrl?: string;
  detailedVoucherPrefix?: string;
  detailedVoucherUrduTerms?: string[];
}

export type DetailedVoucherStatus = 'Draft' | 'Pending' | 'Approved' | 'Cancelled';

export interface DetailedVoucherMutamer {
  id: string;
  passportNo: string;
  mutamerName: string;
  gender: 'M' | 'F';
  paxType: 'Adult' | 'Child' | 'Infant';
  bed: 'Yes' | 'No';
  mofaNo: string;
  grpNo: string;
  visaNo: string;
  pnr: string;
}

export interface DetailedVoucherAccommodation {
  id: string;
  city: string;
  country?: string;
  hotelName: string;
  orSimilar: boolean;
  view: string;
  meal: string;
  meals?: string[];
  confirmationNo: string;
  roomType: string;
  numRooms?: number;
  adults?: number;
  children?: number;
  checkInTimeNote?: string;
  checkin: string;
  checkout: string;
  nights: number;
  customerRate?: number;
  vendorRate?: number;
  roe?: number;
  vendorId?: string;
}

export interface DetailedVoucherTransportSubSector {
  route: string;
  date: string;
  note: string;
}

export interface DetailedVoucherTransport {
  id: string;
  travelDate: string;
  sector?: string;
  customLabel?: string;
  vehicle?: string;
  numVehicles?: number;
  isMultiSector?: boolean;
  subSectors?: DetailedVoucherTransportSubSector[];
  transporter: string;
  transportType: string;
  driverName?: string;
  driverContact?: string;
  transportBooked?: boolean;
  confirmedVendorName?: string;
  description: string;
  customerRate?: number;
  vendorRate?: number;
  roe?: number;
  vendorId?: string;
}

export interface DetailedVoucherVisaApplicant {
  id: string;
  paxName: string;
  passportNumber: string;
  mofaNo?: string;
  grpNo?: string;
  visaNo?: string;
  visaStatus?: string;
  checkInDate: string;
  ksaArrivalTime: string;
  checkOutDate: string;
  durationOfStay: number;
}

export interface DetailedVoucherVisaDetails {
  sendToEmbassy: boolean;
  visaType: string;
  embassyNotes: string;
  defaultCheckInDate: string;
  defaultKsaArrivalTime: string;
  defaultCheckOutDate: string;
  defaultDurationOfStay: number;
  quantity?: number;
  customerRate?: number;
  vendorRate?: number;
  roe?: number;
  vendorId?: string;
  applicants: DetailedVoucherVisaApplicant[];
}

export interface DetailedVoucherTicketDetails {
  airline: string;
  pnrOrTicketNo: string;
  sector: string;
  passengerName: string;
  passportNumber: string;
  notes: string;
  quantity?: number;
  customerRate?: number;
  vendorRate?: number;
  roe?: number;
  vendorId?: string;
}

export interface DetailedVoucherFlight {
  id: string;
  direction: 'departure' | 'arrival';
  flightNo: string;
  airline?: string;
  pnr?: string;
  sector: string;
  depDatetime: string;
  arrDatetime: string;
}

export interface DetailedVoucherAuditEntry {
  id: string;
  timestamp: string;
  action: 'CREATE' | 'UPDATE' | 'STATUS_CHANGE' | 'DUPLICATE';
  user: string;
  summary: string;
}

export interface DetailedVoucher {
  id: string;
  voucherNo: string;
  manualNo?: string;
  bookingRef?: string;
  voucherDate: string;
  customerId: string;
  vendorId: string;
  brandName: string;
  typeLabel: string;
  packageName: string;
  packageCode: string;
  whatsapp: string;
  familyHead: string;
  status: DetailedVoucherStatus;
  specialInstructions: string;
  termsList: string[];
  mutamers: DetailedVoucherMutamer[];
  accommodations: DetailedVoucherAccommodation[];
  transports: DetailedVoucherTransport[];
  flights: DetailedVoucherFlight[];
  visaDetails?: DetailedVoucherVisaDetails;
  ticketDetails?: DetailedVoucherTicketDetails;
  currency?: Currency;
  roe?: number;
  customerAmount?: number;
  vendorAmount?: number;
  incomeAccountId?: string;
  showRatesOnDocument?: boolean;
  auditLog: DetailedVoucherAuditEntry[];
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface HajiMaster {
  id: string;
  hajiId: string; // Friendly ID e.g. H-001
  fullName: string;
  passportNumber: string;
  contactNumber?: string;
  nationality?: string;
  createdAt?: string;
}

export interface DashboardStats {
  totalReceivables: number;
  totalPayables: number;
  totalIncome: number;
  totalCash: number;
}