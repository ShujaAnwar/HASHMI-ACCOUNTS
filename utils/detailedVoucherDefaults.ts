import {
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
  'ACCOMMODATION + TRANSPORT',
  'UMRAH PACKAGE',
  'VISA + ACCOMMODATION',
  'FULL PACKAGE',
];

export const DETAILED_VOUCHER_CITIES: string[] = [
  'Makkah',
  'Madinah',
  'Jeddah',
  'Taif',
  'Riyadh',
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
  'BB',
  'HB',
  'FB',
  'Room Only',
  'Breakfast',
  'Half Board',
  'Full Board',
];

export const DETAILED_VOUCHER_ROOM_TYPES: string[] = [
  'Sharing (Gender)',
  'Single',
  'Double',
  'Triple',
  'Quad',
  'Quint',
  'Suite',
  'Executive Suite',
];

export const DETAILED_VOUCHER_TRANSPORT_TYPES: string[] = [
  'Self Transport',
  'Company Transport',
  'Private Car',
  'Private GMC',
  'Private Hiace',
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

export const DETAILED_VOUCHER_FLIGHT_SECTORS: string[] = [
  'ISB-MED',
  'MED-ISB',
  'ISB-JED',
  'JED-ISB',
  'KHI-JED',
  'JED-KHI',
  'KHI-MED',
  'MED-KHI',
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

export const DETAILED_VOUCHER_MASTER_HOTELS: string[] = [
  'JIWAR AL MUNAWWARAH HOTEL',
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
  'Emaar Grand',
  'Kiswah Tower',
  'Voco Makkah',
  'Rose Holiday',
  'Masa Bustan',
  'Gulnar Taiba',
  'Diyar Taiba',
  'Diyar Al Habib',
  'Karam Al Hajjaz',
  'Erjwan Sada',
  'Al Zahra',
  'Raiz Al Zahra',
  'Burj Mawadda',
  'Riyaz Al Madina',
  'Hilton Madina',
  'Al Haram Madina',
  'Anwar Al Madina',
  'Shaza Regency',
  'Al Aqeeq',
  'Pullman Zamzam Madina',
  'Al Ansar Golden Tulip',
  'Saja Al Madina',
  'Dallah Taibah',
  'Rua Al Hijra',
  'Province Al Sham',
  'Grand Plaza Badar Al Maqam',
  'Al Muna Kareem',
  'Golden Tulip Zahabi',
  'Mokhtara International',
  'Dar Al Naeem',
  'Zowar International',
  'Arkan Al Manar',
  'Anwar Al Madinah Movenpick',
  'Concorde Dar Al Khair',
  'Emaar Elite Madinah',
  'Dar Al Iman InterContinental',
  'Frontel Al Harithia',
  'Taiba Front & Suites',
  'Maden Madinah',
  'Grand Plaza Madinah',
  'Dar Al Eiman Al Haram',
  'Odst Al Madinah',
  'Ruve Al Madinah',
  'Valy Madinah',
];

export const calculateDetailedNights = (checkin?: string, checkout?: string): number => {
  if (!checkin || !checkout) return 0;
  const start = new Date(`${checkin.split('T')[0]}T00:00:00`);
  const end = new Date(`${checkout.split('T')[0]}T00:00:00`);
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return 0;
  const diffDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  return diffDays;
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

export const DETAILED_VOUCHER_SQL_SCHEMA = `-- DETAILED ACCOMMODATION VOUCHER MODULE (STANDALONE TABLES)
ALTER TABLE public.app_config
  ADD COLUMN IF NOT EXISTS detailed_voucher_prefix TEXT DEFAULT 'UB-',
  ADD COLUMN IF NOT EXISTS detailed_voucher_urdu_terms JSONB DEFAULT '[]';

CREATE TABLE IF NOT EXISTS public.detailed_vouchers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  voucher_no TEXT UNIQUE NOT NULL,
  manual_no TEXT,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  customer_id UUID REFERENCES public.accounts(id),
  vendor_id UUID REFERENCES public.accounts(id),
  brand_name TEXT,
  type_label TEXT DEFAULT 'ONLY ACCOMMODATION',
  package_name TEXT,
  package_code TEXT,
  whatsapp TEXT,
  family_head TEXT,
  status TEXT DEFAULT 'Draft',
  special_instructions TEXT,
  terms_json JSONB DEFAULT '[]',
  audit_log JSONB DEFAULT '[]',
  created_by TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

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
  hotel TEXT,
  or_similar BOOLEAN DEFAULT FALSE,
  view TEXT,
  meal TEXT,
  conf_no TEXT,
  room_type TEXT,
  checkin DATE,
  checkout DATE,
  nights INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.voucher_transports (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  voucher_id UUID NOT NULL REFERENCES public.detailed_vouchers(id) ON DELETE CASCADE,
  sort_order INTEGER DEFAULT 0,
  travel_date DATE,
  transporter TEXT,
  type TEXT,
  description TEXT
);

CREATE TABLE IF NOT EXISTS public.voucher_flights (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  voucher_id UUID NOT NULL REFERENCES public.detailed_vouchers(id) ON DELETE CASCADE,
  sort_order INTEGER DEFAULT 0,
  direction TEXT NOT NULL DEFAULT 'departure',
  flight_no TEXT,
  sector TEXT,
  dep_datetime TEXT,
  arr_datetime TEXT
);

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
