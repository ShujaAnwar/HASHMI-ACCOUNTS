import React, { useEffect, useState } from 'react';
import { Account, AppConfig, DetailedVoucher } from '../types';
import { DetailedVoucherService } from '../services/DetailedVoucherService';
import { getAccounts, getConfig } from '../services/db';
import {
  decodeDetailedVoucherData,
  VerifiedDetailedVoucherPayload,
} from '../utils/voucherQrHelper';
import {
  formatFlightDateTimeLabel,
  formatShortVoucherDate,
  formatSlashVoucherDate,
} from '../utils/detailedVoucherDefaults';
import { supabase } from '../services/supabase';

interface DetailedVoucherVerificationProps {
  voucherNumFromUrl?: string;
  voucherIdFromUrl?: string;
  encodedDataFromUrl?: string;
  voucherObj?: DetailedVoucher | null;
  config?: AppConfig;
  accounts?: Account[];
  onClose?: () => void;
  isStandalonePage?: boolean;
}

const maskPassport = (passport?: string, isStaff = false): string => {
  if (!passport) return '-';
  if (isStaff) return passport;
  const str = passport.trim();
  if (str.length <= 4) return '••••';
  return str.slice(0, 2) + '••••' + str.slice(-2);
};

const DetailedVoucherVerification: React.FC<DetailedVoucherVerificationProps> = ({
  voucherNumFromUrl,
  voucherIdFromUrl,
  encodedDataFromUrl,
  voucherObj,
  config: initialConfig,
  accounts: initialAccounts = [],
  onClose,
  isStandalonePage = false,
}) => {
  const [voucher, setVoucher] = useState<DetailedVoucher | null>(voucherObj || null);
  const [fallbackPayload, setFallbackPayload] =
    useState<VerifiedDetailedVoucherPayload | null>(null);
  const [config, setConfig] = useState<AppConfig | null>(initialConfig || null);
  const [accounts, setAccounts] = useState<Account[]>(initialAccounts);
  const [loading, setLoading] = useState<boolean>(!voucherObj);
  const [isStaffAuthorized, setIsStaffAuthorized] = useState<boolean>(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data?.session) setIsStaffAuthorized(true);
    });
  }, []);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      if (!config) {
        try {
          const cfg = await getConfig();
          if (mounted) setConfig(cfg);
        } catch {
          // ignore
        }
      }
      if (accounts.length === 0) {
        try {
          const accs = await getAccounts();
          if (mounted) setAccounts(accs);
        } catch {
          // ignore
        }
      }
      if (voucherObj) {
        setVoucher(voucherObj);
        setLoading(false);
        return;
      }

      const target = voucherIdFromUrl || voucherNumFromUrl;
      if (target) {
        const fetched = await DetailedVoucherService.getByIdOrNo(target);
        if (mounted) {
          if (fetched) {
            setVoucher(fetched);
          } else if (encodedDataFromUrl) {
            setFallbackPayload(decodeDetailedVoucherData(encodedDataFromUrl));
          }
          setLoading(false);
        }
      } else if (encodedDataFromUrl) {
        if (mounted) {
          setFallbackPayload(decodeDetailedVoucherData(encodedDataFromUrl));
          setLoading(false);
        }
      } else {
        if (mounted) setLoading(false);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, [voucherObj, voucherIdFromUrl, voucherNumFromUrl, encodedDataFromUrl, config, accounts.length]);

  const statusValue = voucher?.status || fallbackPayload?.st || 'Unknown';
  const statusStyles =
    statusValue === 'Approved'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : statusValue === 'Cancelled'
        ? 'bg-rose-50 text-rose-700 border-rose-200'
        : statusValue === 'Pending'
          ? 'bg-amber-50 text-amber-700 border-amber-200'
          : 'bg-slate-100 text-slate-700 border-slate-200';

  return (
    <div
      className={
        isStandalonePage
          ? 'min-h-screen bg-slate-100 py-8 px-4'
          : 'fixed inset-0 z-[130] bg-slate-950/80 backdrop-blur-sm overflow-y-auto py-8 px-4'
      }
    >
      <div className="max-w-3xl mx-auto bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
        <div className="bg-slate-900 text-white px-6 py-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
              Official Digital Voucher Verification
            </p>
            <h1 className="text-lg font-extrabold tracking-tight mt-0.5">
              {voucher?.brandName || fallbackPayload?.brand || config?.companyName || 'Travel Voucher'}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <span
              className={`px-3 py-1 rounded-md text-xs font-extrabold uppercase border ${statusStyles}`}
            >
              {statusValue}
            </span>
            {onClose && (
              <button
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition-colors"
              >
                Close
              </button>
            )}
          </div>
        </div>

        <div className="p-6 space-y-6">
          {loading ? (
            <div className="py-12 text-center text-sm font-semibold text-slate-500">
              Verifying voucher authenticity...
            </div>
          ) : !voucher && !fallbackPayload ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-lg font-extrabold text-rose-600">Voucher Record Not Found</p>
              <p className="text-xs text-slate-500">
                The scanned QR reference could not be verified. Please contact the issuing office.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">
                    Voucher No
                  </span>
                  <span className="font-extrabold text-slate-900 tabular-nums">
                    {voucher?.voucherNo || fallbackPayload?.vNo}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">
                    Date
                  </span>
                  <span className="font-bold text-slate-800 tabular-nums">
                    {formatSlashVoucherDate(voucher?.voucherDate || fallbackPayload?.date)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">
                    Family Head
                  </span>
                  <span className="font-bold text-slate-900">
                    {voucher?.familyHead || fallbackPayload?.head || '-'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">
                    Type / Package
                  </span>
                  <span className="font-bold text-slate-800">
                    {voucher?.typeLabel || fallbackPayload?.type}
                    {(voucher?.packageCode || fallbackPayload?.code) &&
                      ` (${voucher?.packageCode || fallbackPayload?.code})`}
                  </span>
                </div>
              </div>

              {voucher && voucher.mutamers.length > 0 && (
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-2">
                    Mutamers ({voucher.mutamers.length})
                  </h3>
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-2 px-3">#</th>
                          <th className="py-2 px-3">Mutamer Name</th>
                          <th className="py-2 px-3">Passport</th>
                          <th className="py-2 px-3">PAX</th>
                          <th className="py-2 px-3">PNR</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {voucher.mutamers.map((m, idx) => (
                          <tr key={m.id || idx}>
                            <td className="py-2 px-3 tabular-nums">{idx + 1}</td>
                            <td className="py-2 px-3 font-semibold text-slate-900">
                              {m.mutamerName}
                            </td>
                            <td className="py-2 px-3 font-mono">
                              {maskPassport(m.passportNo, isStaffAuthorized)}
                            </td>
                            <td className="py-2 px-3">
                              {m.paxType} ({m.gender})
                            </td>
                            <td className="py-2 px-3 font-mono">{m.pnr || '-'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-2">
                  Accommodation Summary
                </h3>
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-2 px-3">City</th>
                        <th className="py-2 px-3">Hotel</th>
                        <th className="py-2 px-3">Check-in</th>
                        <th className="py-2 px-3">Check-out</th>
                        <th className="py-2 px-3 text-center">Nights</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(voucher?.accommodations || fallbackPayload?.hotels || []).map(
                        (h: any, idx: number) => (
                          <tr key={idx}>
                            <td className="py-2 px-3">{h.city}</td>
                            <td className="py-2 px-3 font-semibold text-slate-900">
                              {h.hotelName
                                ? h.orSimilar
                                  ? `${h.hotelName} OR SIMILAR`
                                  : h.hotelName
                                : h.hotel}
                            </td>
                            <td className="py-2 px-3 tabular-nums">
                              {formatShortVoucherDate(h.checkin)}
                            </td>
                            <td className="py-2 px-3 tabular-nums">
                              {formatShortVoucherDate(h.checkout)}
                            </td>
                            <td className="py-2 px-3 text-center font-bold tabular-nums">
                              {h.nights}
                            </td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {(voucher?.flights?.length || fallbackPayload?.flights?.length) ? (
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-2">
                    Flight Schedule
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(voucher?.flights || fallbackPayload?.flights || []).map(
                      (f: any, idx: number) => (
                        <div
                          key={idx}
                          className="border border-slate-200 rounded-xl p-3 text-xs bg-slate-50/70"
                        >
                          <div className="flex justify-between font-bold text-slate-900">
                            <span>
                              {(f.direction || f.dir || '').toUpperCase()} •{' '}
                              {f.flightNo || f.no}
                            </span>
                            <span>{f.sector}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                            Dep: {formatFlightDateTimeLabel(f.depDatetime || f.dep)} | Arr:{' '}
                            {formatFlightDateTimeLabel(f.arrDatetime || f.arr)}
                          </div>
                        </div>
                      )
                    )}
                  </div>
                </div>
              ) : null}

              <div className="text-[11px] text-slate-500 border-t border-slate-200 pt-3 flex flex-wrap justify-between gap-2">
                <span>
                  WhatsApp:{' '}
                  <strong className="text-slate-800">
                    {voucher?.whatsapp || fallbackPayload?.wa || config?.companyCell || '-'}
                  </strong>
                </span>
                <span>
                  Verified by {config?.companyName || 'System'}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default DetailedVoucherVerification;
