import {
  DetailedVoucher,
  DetailedVoucherAccommodation,
  DetailedVoucherMutamer,
} from '../types';

export const DEFAULT_DETAILED_VOUCHER_PREFIX = 'UB-';

export const DEFAULT_DETAILED_VOUCHER_URDU_TERMS: string[] = [
  'آپ کا ہوٹل اور پیکج اس دستاویز میں لکھ دیا گیا ہے۔ اس کے مطابق آپ کو رہائش اور دیگر سہولیات فراہم کی جائیں گی۔',
  'سفری سامان حرمین شریفین کی طرف لے جانا سعودی انتظامیہ کی طرف سے ممنوع ہے، خلاف ورزی کی صورت میں حکومت جرمانہ کر سکتی ہے جس کی ادائیگی آپ کے ذمہ ہوگی۔',
  'نشہ آور اشیاء لانا اور کھانا ممنوع ہیں، سعودی عرب میں منشیات لے جانے کی سزا موت ہے۔',
  'حرمین شریفین (مسجد الحرام و مسجد نبوی) کے اندر زمین پر گری پڑی چیز (پرس، موبائل فون یا کوئی قیمتی چیز) ہرگز نہ اٹھائیں ورنہ آپ مشکل میں پڑ جائیں گے۔',
  'جدہ ائیر پورٹ پر امیگریشن اور سعودی وزارت و سعودی کمپنی کے انتظام میں 3 سے 5 گھنٹے لگ سکتے ہیں اور سعودیہ پہنچ کر اپنے گھر والوں کو خیریت سے پہنچنے کا فون ضرور کر لیں۔',
  'ہوٹل سے چیک آؤٹ ٹائم دوپہر 2 بجے ہے اس کے بعد اگلی Night چارج ہوگی اور ہوٹل واؤچر کی چار فوٹو کاپیاں آپ کے پاس ہونی چاہئیں۔',
  'واپسی فلائٹ سے دس گھنٹے پہلے معتمر اپنے سامان سمیت ہوٹل کی ریسپشن پر موجود رہیں۔ واپسی کی فلائٹ کی معلومات معتمر کی اپنی ذمہ داری ہے۔ نیچے دیئے ہوئے نمبروں پر رابطہ کریں۔',
  'سعودی حکومت کے قانون کے مطابق کمپنی کے ہوٹلوں کے علاوہ کسی غیر رجسٹرڈ ہوٹل میں قیام کرنا جرم ہے۔ اگر کوئی معتمر اپنے طور پر نقد پر ہوٹل کا کمرہ لے گا تو اس کے قانونی اور معاشی نقصان کا خود ذمہ دار ہوگا۔',
];

export const DETAILED_VOUCHER_TYPE_LABELS: string[] = [
  'ONLY ACCOMMODATION',
  'FULL PACKAGE',
  'PARTIAL PACKAGE',
  'ALL IN ONE TRAVEL VOUCHER',
  'ACCOMMODATION + TRANSPORT',
  'UMRAH PACKAGE',
  'VISA + ACCOMMODATION',
];

export const DETAILED_VOUCHER_CITIES: string[] = [
  'Makkah',
  'Madinah',
  'Jeddah',
  'Taif',
  'Riyadh',
  'Karachi',
  'Lahore',
  'Islamabad',
  'Dubai',
];

export const DETAILED_VOUCHER_COUNTRIES: string[] = [
  'Saudi Arabia',
  'Pakistan',
  'UAE',
  'Turkey',
  'USA',
  'UK',
];

export const DETAILED_VOUCHER_VIEWS: string[] = [
  'Standard',
  'Kaaba View',
  'Haram View',
  'City View',
  'Partial Haram View',
  'Courtyard View',
];

export const DETAILED_VOUCHER_MEALS: string[] = [
  'RO',
  'Room Only',
  'BB',
  'Breakfast',
  'HB',
  'Half Board',
  'FB',
  'Full Board',
  'Lunch',
  'Dinner',
];

export const DETAILED_VOUCHER_ROOM_TYPES: string[] = [
  'Sharing (Gender)',
  'Single',
  'Double',
  'Triple',
  'Quad',
  'Quint',
  'DBL C.V',
  'Executive Suite',
  'Suite',
];

export const DETAILED_VOUCHER_TRANSPORT_TYPES: string[] = [
  'Company Transport',
  'Self Transport',
  'Private Car',
  'Private H1',
  'Private Hiace',
  'Private Staria',
  'Private GMC',
  'Private Coaster',
  'Sharing Bus',
  'Haramain Train',
];

export const DETAILED_VOUCHER_TRANSPORTERS: string[] = [
  'COMPANY TRANSPORT',
  'SELF ARRANGEMENT',
  'HARAMAIN HIGH SPEED RAIL',
  'SAPCO BUS',
  'PRIVATE FLEET',
];

export const DETAILED_VOUCHER_TRANSPORT_VEHICLES: string[] = [
  'Car',
  'H1',
  'Staria/H1',
  'Hiace',
  'Staria',
  'GMC',
  'Coaster',
  'Bus',
  'SUV',
  'Pickup',
  'Self',
  'Train',
  'Other',
];

export const DETAILED_VOUCHER_TRANSPORT_SECTORS: {
  label: string;
  vehicle: string;
}[] = [
  { label: 'Makkah → Jeddah', vehicle: 'Car' },
  { label: 'Makkah → Madinah', vehicle: 'Car' },
  { label: 'Madinah → Makkah', vehicle: 'Car' },
  { label: 'Madinah → Jeddah', vehicle: 'Car' },
  { label: 'Madina Airport to Madina Hotel', vehicle: 'Car' },
  { label: 'Madinah Airport → Madinah Hotel', vehicle: 'Car' },
  { label: 'Madinah Hotel → Madinah Airport', vehicle: 'Car' },
  { label: 'Jeddah Airport → Makkah', vehicle: 'Car' },
  { label: 'Jeddah Airport → Madinah', vehicle: 'Car' },
  { label: 'Makkah Hotel → Jeddah Airport', vehicle: 'Car' },
  { label: 'Ziyarat Makkah', vehicle: 'H1' },
  { label: 'Ziyarat Madinah', vehicle: 'H1' },
  { label: 'Ziyaraat e Taif', vehicle: 'H1' },
];

export const DETAILED_VOUCHER_MULTI_SECTOR_TEMPLATES: {
  label: string;
  routes: string[];
}[] = [
  {
    label: 'JED → MAK | MAK → MED | MED → MAK | MAK → JED',
    routes: ['JED → MAK', 'MAK → MED', 'MED → MAK', 'MAK → JED'],
  },
  {
    label: 'JED → MAK | MAK → MED | MED HTL → MED AIRPORT',
    routes: ['JED → MAK', 'MAK → MED', 'MED HTL → MED AIRPORT'],
  },
  {
    label: 'JED → MAK | MAK → MED | MED HTL → JED AIRPORT',
    routes: ['JED → MAK', 'MAK → MED', 'MED HTL → JED AIRPORT'],
  },
  {
    label: 'MED AIRPORT → MED HTL | MED HTL → MAK | MAK → JED',
    routes: ['MED AIRPORT → MED HTL', 'MED HTL → MAK', 'MAK → JED'],
  },
];

export const DETAILED_VOUCHER_VISA_TYPES: string[] = [
  'Umrah Visa',
  'Visit Visa',
  'Tourist E-Visa',
  'Transit / Stopover Visa',
  'Work / Business Visa',
];

export const DETAILED_VOUCHER_VISA_STATUSES: string[] = [
  'Issued',
  'Sent to Embassy',
  'Under Process',
  'Printed / Ready',
  'Pending Documents',
];

export const DETAILED_VOUCHER_AIRLINES: string[] = [
  'PIA',
  'SAUDIA',
  'SERENE AIR',
  'AIRBLUE',
  'AIR SIAL',
  'FLYADEAL',
  'FLYNAS',
  'EMIRATES',
  'QATAR AIRWAYS',
  'ETIHAD',
  'GULF AIR',
];

export const DETAILED_VOUCHER_FLIGHT_SECTORS: string[] = [
  'KHI - JED',
  'JED - KHI',
  'KHI - MED',
  'MED - KHI',
  'ISB-MED',
  'MED-ISB',
  'ISB-JED',
  'JED-ISB',
  'LHE-JED',
  'JED-LHE',
  'LHE-MED',
  'MED-LHE',
  'PEW-JED',
  'JED-PEW',
  'MUX-JED',
  'JED-MUX',
  'SKT-JED',
  'JED-SKT',
  'ISB-RUH-MED',
  'MED-RUH-ISB',
];

export const DETAILED_VOUCHER_MAKKAH_HOTELS: string[] = [
  'Anwar Deafah',
  'Nada Deafah',
  'Mira Ajyaad',
  'Sunood Ajyaad',
  'Barka Mawadda',
  'Grand Massa (Shohda Side)',
  'Rihab Taqwa (Hijra)',
  'Waha Deafah',
  'Mather Jawar (Hijra)',
  'Dar Al Khalil (Misfala)',
  'Awtad Makkah',
  'Fajar Badee 5 (Misfala)',
  'Tara Ajyad (Bir Barila)',
  'Jaad Ajyad',
  'Burj Deafah',
  'Sharooq Al Misq',
  'Keyan Al Dana',
  'Asfaar Al Hijjaz 1',
  'Asfaar Al Hijjaz 2',
  'Asfaar Al Hijjaz 3',
  'Johra Mayassar',
  'Dorrat Al Khayr',
  'Makkah Clock Tower',
  'Pullman Zamzam Makkah',
  'Swissotel Makkah',
  'Swissotel Al Maqam',
  'Raffles Makkah Palace',
  'Movenpick Hajar Tower',
  'Al Safwah Tower',
  'Dorrar Aleiman',
  'Elaf Kinda',
  'Makkah Tower',
  'Intercontinental Dar Al Tawhid',
  'Jumeirah Jabal Omar',
  'Address Jabal Omar',
  'DoubleTree by Hilton',
  'Anjum Makkah',
  'Sheraton Jabal Al Kaaba',
  'Le Meridien Makkah',
  'Kunuz Ajyad',
  'Azka Al Safa',
  'Makarem Ajyad',
  'Elaf Ajyad',
  'Emaar Andalusia',
  'Areej Al Wafa',
  'Nawarat Shams 3',
  'Emaar Khalil',
  'Emaar Grand',
  'Al Massa Badar',
  'Yasmeen Al Majd',
  'Le Meridien Towers',
  'Saja Makkah',
  'Voco Makkah',
  'Holiday Inn',
  'Kiswah Tower',
  'Hidaya Tower',
];

export const DETAILED_VOUCHER_MADINAH_HOTELS: string[] = [
  'JIWAR AL MUNAWWARAH HOTEL',
  'Rose Holiday',
  'Masa Bustan',
  'Gulnar Taiba',
  'Diyar Taiba',
  'Diyar Al Habib',
  'Karam Al Hajjaz',
  'Karam Al Khair',
  'Erjwan Sada',
  'Sebal Plus',
  'Al Zahra',
  'Raiz Al Zahra',
  'Al Madina Star',
  'Guest Time',
  'Mona Salam',
  'Karam Sada',
  'Burj Mawadda',
  'Riyaz Al Madina',
  'Rua Al Khair',
  'Jood Al Marjan 1',
  'Jood Al Marjan 2',
  'Jood Al Marjan 3',
  'Marina Golden',
  'Hilton Madina',
  'Al Haram Madina',
  'Anwar Al Madina',
  'Shaza Regency',
  'Al Aqeeq',
  'Pullman Zamzam Madina',
  'Al Ansar Golden Tulip',
  'Valley Madina',
  'Saja Al Madina',
  'Dallah Taibah',
  'Rua Al Hijra',
  'Province Al Sham',
  'Grand Plaza Badar Al Maqam',
  'Ritz Al Madina',
  'Al Muna Kareem',
  'Golden Tulip Zahabi',
  'Mokhtara International',
  'Andalus Golden',
  'Dar Al Naeem',
  'Zowar International',
  'Sonabel Al Madina',
  'Arkan Al Manar',
  'Qasar Al Ansar Golden Tulip',
  'Golden Tulip Shufra',
  'Anwar Al Madinah Movenpick',
  'Concorde Dar Al Khair',
  'Emaar Elite Madinah',
  'Dar Al Iman InterContinental',
  'Frontel Al Harithia',
  'Taiba Front & Suites',
  'Maden Madinah',
  'Madinah Hilton',
  'Sofitel Shad Al Madinah',
  'Grand Plaza Madinah',
  'Dar Al Eiman Al Haram',
  'Oberoi',
  'Safwat Al Madinah',
  'Ruve Al Madinah',
  'Artal International',
  'Odst Al Madinah',
  'Waqf Outhman',
  'Verta Al Madinah',
  'Jawhrat Al Rasheed',
  'Plaza Inn Ohud',
  'Valy Madinah',
  'Sky View',
];

export const DETAILED_VOUCHER_MASTER_HOTELS: string[] = [
  ...DETAILED_VOUCHER_MADINAH_HOTELS,
  ...DETAILED_VOUCHER_MAKKAH_HOTELS,
];

export const calculateDetailedNights = (checkin?: string, checkout?: string): number => {
  if (!checkin || !checkout) return 0;
  const start = new Date(`${checkin.split('T')[0]}T00:00:00`);
  const end = new Date(`${checkout.split('T')[0]}T00:00:00`);
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return 0;
  return Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
};

export const isValidPassportFormat = (passport?: string): boolean => {
  if (!passport) return false;
  const normalized = passport.trim().toUpperCase();
  return /^[A-Z0-9]{5,15}$/.test(normalized);
};

export interface PaxSummaryStats {
  total: number;
  adults: number;
  children: number;
  infants: number;
  beds: number;
  label: string;
}

export const computePaxSummary = (mutamers: DetailedVoucherMutamer[]): PaxSummaryStats => {
  const adults = mutamers.filter((m) => m.paxType === 'Adult').length;
  const children = mutamers.filter((m) => m.paxType === 'Child').length;
  const infants = mutamers.filter((m) => m.paxType === 'Infant').length;
  const beds = mutamers.filter((m) => m.bed === 'Yes').length;
  const total = mutamers.length;
  return {
    total,
    adults,
    children,
    infants,
    beds,
    label: `${total} (A:${adults},C:${children},I:${infants}),Beds=${beds}`,
  };
};

export const computeTotalNights = (accommodations: DetailedVoucherAccommodation[]): number => {
  return accommodations.reduce((sum, row) => {
    const nights = Number(row.nights);
    return sum + (Number.isFinite(nights) && nights > 0 ? nights : 0);
  }, 0);
};

export interface DetailedVoucherServiceTotals {
  hotelCustomer: number;
  hotelVendor: number;
  visaQty: number;
  visaCustomer: number;
  visaVendor: number;
  transportCustomer: number;
  transportVendor: number;
  ticketQty: number;
  ticketCustomer: number;
  ticketVendor: number;
  totalCustomer: number;
  totalVendor: number;
  hasAnyServiceRates: boolean;
}

export const computeDetailedVoucherServiceTotals = (
  v: Pick<
    DetailedVoucher,
    'accommodations' | 'transports' | 'visaDetails' | 'ticketDetails'
  > & { currency?: string; roe?: number }
): DetailedVoucherServiceTotals => {
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const fallbackRoe =
    v.currency === 'SAR' && Number(v.roe) > 0 ? Number(v.roe) : 1;
  const resolveRoe = (segRoe?: number) =>
    Number(segRoe) > 0 ? Number(segRoe) : fallbackRoe;

  const hotelCustomer = round2(
    (v.accommodations || []).reduce((sum, a) => {
      const rate = Number(a.customerRate) || 0;
      const rooms = Math.max(1, Number(a.numRooms) || 1);
      const nights = Math.max(0, Number(a.nights) || 0);
      return sum + rate * rooms * (nights > 0 ? nights : 1) * resolveRoe(a.roe);
    }, 0)
  );
  const hotelVendor = round2(
    (v.accommodations || []).reduce((sum, a) => {
      const rate = Number(a.vendorRate ?? a.customerRate) || 0;
      const rooms = Math.max(1, Number(a.numRooms) || 1);
      const nights = Math.max(0, Number(a.nights) || 0);
      return sum + rate * rooms * (nights > 0 ? nights : 1) * resolveRoe(a.roe);
    }, 0)
  );

  const visaAppCount = (v.visaDetails?.applicants || []).filter(
    (a) => a.paxName?.trim() || a.passportNumber?.trim()
  ).length;
  const visaQty =
    Number(v.visaDetails?.quantity) > 0
      ? Number(v.visaDetails?.quantity)
      : visaAppCount > 0
        ? visaAppCount
        : (Number(v.visaDetails?.customerRate) || 0) > 0 ||
            (Number(v.visaDetails?.vendorRate) || 0) > 0
          ? 1
          : 0;
  const visaRoe = resolveRoe(v.visaDetails?.roe);
  const visaCustomer = round2(
    (Number(v.visaDetails?.customerRate) || 0) * visaQty * visaRoe
  );
  const visaVendor = round2(
    (Number(v.visaDetails?.vendorRate ?? v.visaDetails?.customerRate) || 0) *
      visaQty *
      visaRoe
  );

  const transportCustomer = round2(
    (v.transports || []).reduce((sum, t) => {
      const rate = Number(t.customerRate) || 0;
      const qty = Math.max(1, Number(t.numVehicles) || 1);
      return sum + rate * qty * resolveRoe(t.roe);
    }, 0)
  );
  const transportVendor = round2(
    (v.transports || []).reduce((sum, t) => {
      const rate = Number(t.vendorRate ?? t.customerRate) || 0;
      const qty = Math.max(1, Number(t.numVehicles) || 1);
      return sum + rate * qty * resolveRoe(t.roe);
    }, 0)
  );

  const ticketCustRate = Number(v.ticketDetails?.customerRate) || 0;
  const ticketVendRate =
    Number(v.ticketDetails?.vendorRate ?? v.ticketDetails?.customerRate) || 0;
  const ticketQty =
    Number(v.ticketDetails?.quantity) > 0
      ? Number(v.ticketDetails?.quantity)
      : ticketCustRate > 0 || ticketVendRate > 0
        ? 1
        : 0;
  const ticketRoe = resolveRoe(v.ticketDetails?.roe);
  const ticketCustomer = round2(ticketCustRate * ticketQty * ticketRoe);
  const ticketVendor = round2(ticketVendRate * ticketQty * ticketRoe);

  const totalCustomer = round2(
    hotelCustomer + visaCustomer + transportCustomer + ticketCustomer
  );
  const totalVendor = round2(
    hotelVendor + visaVendor + transportVendor + ticketVendor
  );

  return {
    hotelCustomer,
    hotelVendor,
    visaQty,
    visaCustomer,
    visaVendor,
    transportCustomer,
    transportVendor,
    ticketQty,
    ticketCustomer,
    ticketVendor,
    totalCustomer,
    totalVendor,
    hasAnyServiceRates: totalCustomer > 0 || totalVendor > 0,
  };
};

export const formatShortVoucherDate = (dateStr?: string): string => {
  if (!dateStr) return '-';
  const clean = dateStr.split('T')[0];
  const parts = clean.split('-');
  if (parts.length !== 3) return dateStr;
  const [yyyy, mm, dd] = parts;
  return `${dd}-${mm}-${yyyy.slice(-2)}`;
};

export const formatSlashVoucherDate = (dateStr?: string): string => {
  if (!dateStr) return '-';
  const clean = dateStr.split('T')[0];
  const parts = clean.split('-');
  if (parts.length !== 3) return dateStr;
  const [yyyy, mm, dd] = parts;
  return `${dd}/${mm}/${yyyy.slice(-2)}`;
};

export const formatFlightDateTimeLabel = (dtStr?: string): string => {
  if (!dtStr) return '-';
  const d = new Date(dtStr);
  if (isNaN(d.getTime())) return dtStr;
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const day = String(d.getDate()).padStart(2, '0');
  const mon = months[d.getMonth()];
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${day}-${mon} ${hh}:${min}`;
};

export const DETAILED_VOUCHER_SQL_SCHEMA = `-- DETAILED ACCOMMODATION VOUCHER MODULE (ALL-IN-ONE TABLES)
ALTER TABLE public.app_config
  ADD COLUMN IF NOT EXISTS detailed_voucher_prefix TEXT DEFAULT 'UB-',
  ADD COLUMN IF NOT EXISTS detailed_voucher_urdu_terms JSONB DEFAULT '[]';

CREATE TABLE IF NOT EXISTS public.detailed_vouchers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  voucher_no TEXT UNIQUE NOT NULL,
  manual_no TEXT,
  booking_ref TEXT,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  customer_id UUID REFERENCES public.accounts(id),
  vendor_id UUID REFERENCES public.accounts(id),
  brand_name TEXT,
  type_label TEXT DEFAULT 'ALL IN ONE TRAVEL VOUCHER',
  package_name TEXT,
  package_code TEXT,
  whatsapp TEXT,
  family_head TEXT,
  status TEXT DEFAULT 'Draft',
  special_instructions TEXT,
  terms_json JSONB DEFAULT '[]',
  visa_details JSONB,
  ticket_details JSONB,
  currency TEXT DEFAULT 'PKR',
  roe NUMERIC DEFAULT 1,
  customer_amount NUMERIC DEFAULT 0,
  vendor_amount NUMERIC DEFAULT 0,
  income_account_id UUID REFERENCES public.accounts(id),
  show_rates_on_document BOOLEAN DEFAULT FALSE,
  audit_log JSONB DEFAULT '[]',
  created_by TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.detailed_vouchers
  ADD COLUMN IF NOT EXISTS booking_ref TEXT,
  ADD COLUMN IF NOT EXISTS visa_details JSONB,
  ADD COLUMN IF NOT EXISTS ticket_details JSONB,
  ADD COLUMN IF NOT EXISTS currency TEXT DEFAULT 'PKR',
  ADD COLUMN IF NOT EXISTS roe NUMERIC DEFAULT 1,
  ADD COLUMN IF NOT EXISTS customer_amount NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS vendor_amount NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS income_account_id UUID REFERENCES public.accounts(id),
  ADD COLUMN IF NOT EXISTS show_rates_on_document BOOLEAN DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS public.voucher_mutamers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  voucher_id UUID NOT NULL REFERENCES public.detailed_vouchers(id) ON DELETE CASCADE,
  sort_order INTEGER DEFAULT 0,
  passport TEXT,
  name TEXT NOT NULL,
  gender TEXT DEFAULT 'M',
  pax_type TEXT DEFAULT 'Adult',
  bed TEXT DEFAULT 'Yes',
  mofa_no TEXT,
  grp_no TEXT,
  visa_no TEXT,
  pnr TEXT
);

CREATE TABLE IF NOT EXISTS public.voucher_accommodations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  voucher_id UUID NOT NULL REFERENCES public.detailed_vouchers(id) ON DELETE CASCADE,
  sort_order INTEGER DEFAULT 0,
  city TEXT,
  country TEXT,
  hotel TEXT,
  or_similar BOOLEAN DEFAULT FALSE,
  view TEXT,
  meal TEXT,
  meals JSONB DEFAULT '[]',
  conf_no TEXT,
  room_type TEXT,
  num_rooms INTEGER DEFAULT 1,
  adults INTEGER DEFAULT 2,
  children INTEGER DEFAULT 0,
  check_in_time_note TEXT DEFAULT '4:00 PM - 06:00 PM',
  checkin DATE,
  checkout DATE,
  nights INTEGER DEFAULT 0,
  customer_rate NUMERIC DEFAULT 0,
  vendor_rate NUMERIC DEFAULT 0,
  roe NUMERIC DEFAULT 1,
  vendor_id UUID REFERENCES public.accounts(id)
);

ALTER TABLE public.voucher_accommodations
  ADD COLUMN IF NOT EXISTS country TEXT,
  ADD COLUMN IF NOT EXISTS meals JSONB DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS num_rooms INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS adults INTEGER DEFAULT 2,
  ADD COLUMN IF NOT EXISTS children INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS check_in_time_note TEXT DEFAULT '4:00 PM - 06:00 PM',
  ADD COLUMN IF NOT EXISTS customer_rate NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS vendor_rate NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS roe NUMERIC DEFAULT 1,
  ADD COLUMN IF NOT EXISTS vendor_id UUID REFERENCES public.accounts(id);

CREATE TABLE IF NOT EXISTS public.voucher_transports (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  voucher_id UUID NOT NULL REFERENCES public.detailed_vouchers(id) ON DELETE CASCADE,
  sort_order INTEGER DEFAULT 0,
  travel_date DATE,
  sector TEXT,
  custom_label TEXT,
  vehicle TEXT,
  num_vehicles INTEGER DEFAULT 1,
  is_multi_sector BOOLEAN DEFAULT FALSE,
  sub_sectors JSONB DEFAULT '[]',
  transporter TEXT,
  type TEXT,
  driver_name TEXT,
  driver_contact TEXT,
  transport_booked BOOLEAN DEFAULT FALSE,
  confirmed_vendor_name TEXT,
  description TEXT,
  customer_rate NUMERIC DEFAULT 0,
  vendor_rate NUMERIC DEFAULT 0,
  roe NUMERIC DEFAULT 1,
  vendor_id UUID REFERENCES public.accounts(id)
);

ALTER TABLE public.voucher_transports
  ADD COLUMN IF NOT EXISTS sector TEXT,
  ADD COLUMN IF NOT EXISTS custom_label TEXT,
  ADD COLUMN IF NOT EXISTS vehicle TEXT,
  ADD COLUMN IF NOT EXISTS num_vehicles INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS is_multi_sector BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS sub_sectors JSONB DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS driver_name TEXT,
  ADD COLUMN IF NOT EXISTS driver_contact TEXT,
  ADD COLUMN IF NOT EXISTS transport_booked BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS confirmed_vendor_name TEXT,
  ADD COLUMN IF NOT EXISTS customer_rate NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS vendor_rate NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS roe NUMERIC DEFAULT 1,
  ADD COLUMN IF NOT EXISTS vendor_id UUID REFERENCES public.accounts(id);

CREATE TABLE IF NOT EXISTS public.voucher_flights (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  voucher_id UUID NOT NULL REFERENCES public.detailed_vouchers(id) ON DELETE CASCADE,
  sort_order INTEGER DEFAULT 0,
  direction TEXT NOT NULL DEFAULT 'departure',
  flight_no TEXT,
  airline TEXT,
  pnr TEXT,
  sector TEXT,
  dep_datetime TEXT,
  arr_datetime TEXT
);

ALTER TABLE public.voucher_flights
  ADD COLUMN IF NOT EXISTS airline TEXT,
  ADD COLUMN IF NOT EXISTS pnr TEXT;

ALTER TABLE public.detailed_vouchers DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.voucher_mutamers DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.voucher_accommodations DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.voucher_transports DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.voucher_flights DISABLE ROW LEVEL SECURITY;

GRANT ALL ON public.detailed_vouchers TO anon, authenticated, service_role;
GRANT ALL ON public.voucher_mutamers TO anon, authenticated, service_role;
GRANT ALL ON public.voucher_accommodations TO anon, authenticated, service_role;
GRANT ALL ON public.voucher_transports TO anon, authenticated, service_role;
GRANT ALL ON public.voucher_flights TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';`;
