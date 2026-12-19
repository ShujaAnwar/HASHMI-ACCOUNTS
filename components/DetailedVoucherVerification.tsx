import React, { useEffect, useRef, useState } from 'react';
import { Account, AppConfig, DetailedVoucher, Voucher } from '../types';
import { DetailedVoucherService } from '../services/DetailedVoucherService';
import { getAccountBasicById, getConfig, getVoucherByIdOrNum } from '../services/db';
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
import { printA4ElementFitToPage } from '../utils/voucherPdf';
import DigitalVoucherVerification from './DigitalVoucherVerification';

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
  const [standardVoucherMatch, setStandardVoucherMatch] = useState<Voucher | null>(null);
  const [fallbackPayload, setFallbackPayload] =
    useState<VerifiedDetailedVoucherPayload | null>(null);
  const [verifySource, setVerifySource] = useState<'loading' | 'live' | 'local' | 'snapshot' | 'not_found'>(
    voucherObj ? 'live' : 'loading'
  );
  const [config, setConfig] = useState<AppConfig | null>(initialConfig || null);
  const [customerName, setCustomerName] = useState<string>('');
  const [isStaffAuthorized, setIsStaffAuthorized] = useState<boolean>(false);
  const printRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data?.session) setIsStaffAuthorized(true);
    });
  }, []);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      if (voucherObj) {
        setVoucher(voucherObj);
        setVerifySource('live');
        if (voucherObj.customerId) {
          const foundLocal = initialAccounts.find((a) => a.id === voucherObj.customerId);
          if (foundLocal) {
            setCustomerName(foundLocal.name);
          } else {
            getAccountBasicById(voucherObj.customerId).then((acc) => {
              if (mounted && acc?.name) setCustomerName(acc.name);
            });
          }
        }
        return;
      }

      setVerifySource('loading');

      // Fetch voucher FIRST (fast single-row lookup — never download full ledger on public scan!)
      const primaryTarget = voucherNumFromUrl || voucherIdFromUrl || '';
      const secondaryTarget =
        voucherNumFromUrl && voucherIdFromUrl && voucherNumFromUrl !== voucherIdFromUrl
          ? voucherIdFromUrl
          : undefined;

      const configPromise = initialConfig ? Promise.resolve(initialConfig) : getConfig().catch(() => null);

      if (primaryTarget || secondaryTarget) {
        const result = await DetailedVoucherService.getByIdOrNoWithSource(
          primaryTarget,
          secondaryTarget
        );

        if (!mounted) return;

        if (result.voucher) {
          setVoucher(result.voucher);
          setVerifySource(result.source === 'live' ? 'live' : 'local');
          const cfg = await configPromise;
          if (mounted && cfg) setConfig(cfg);
          if (result.voucher.customerId) {
            getAccountBasicById(result.voucher.customerId).then((acc) => {
              if (mounted && acc?.name) setCustomerName(acc.name);
            });
          }
          return;
        }

        // Cross-check standard vouchers table in case a standard voucher number was opened here
        const stdMatch = await getVoucherByIdOrNum(primaryTarget, secondaryTarget);
        if (!mounted) return;
        if (stdMatch) {
          setStandardVoucherMatch(stdMatch);
          const cfg = await configPromise;
          if (mounted && cfg) setConfig(cfg);
          return;
        }
      }

      // Offline snapshot fallback if embedded in QR URL
      const cfg = await configPromise;
      if (mounted && cfg) setConfig(cfg);

      if (encodedDataFromUrl) {
        const decoded = decodeDetailedVoucherData(encodedDataFromUrl);
        if (mounted && decoded && (decoded.vNo || decoded.head || decoded.hotels?.length)) {
          setFallbackPayload(decoded);
          setVerifySource('snapshot');
          return;
        }
      }

      if (mounted) {
        setVerifySource('not_found');
      }
    };
    load();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voucherObj, voucherIdFromUrl, voucherNumFromUrl, encodedDataFromUrl]);

  if (standardVoucherMatch) {
    return (
      <DigitalVoucherVerification
        voucherObj={standardVoucherMatch}
        config={config || initialConfig}
        accounts={initialAccounts}
        onClose={onClose}
        isStandalonePage={isStandalonePage}
      />
    );
  }

  const isCancelled = (voucher?.status || fallbackPayload?.st || '').toLowerCase() === 'cancelled';

  const getHeaderBadge = () => {
    if (verifySource === 'loading') {
      return {
        label: 'Verifying...',
        cls: 'bg-slate-100 text-slate-600 border-slate-300',
      };
    }
    if (verifySource === 'not_found') {
      return {
        label: 'Not Verified',
        cls: 'bg-rose-50 text-rose-700 border-rose-200',
      };
    }
    if (isCancelled) {
      return {
        label: 'CANCELLED',
        cls: 'bg-rose-600 text-white border-rose-400',
      };
    }
    if (verifySource === 'live') {
      return {
        label: '✓ Verified Official Record',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    }
    if (verifySource === 'local') {
      return {
        label: 'Verified (Local Device)',
        cls: 'bg-blue-50 text-blue-700 border-blue-200',
      };
    }
    return {
      label: 'QR Snapshot (Sync Pending)',
      cls: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  };

  const badge = getHeaderBadge();
  const handlePrint = async () => {
    if (!printRef.current) return;
    await printA4ElementFitToPage(
      printRef.current,
      `Verified_${voucher?.voucherNo || fallbackPayload?.vNo || 'Voucher'}`,
      {
        desktopWidthPx: 794,
        marginTopBottomMm: 8,
        marginLeftRightMm: 8,
        fitSinglePage: true,
        preserveMinHeight: false,
      }
    );
  };

  const visa = voucher?.visaDetails;
  const hasVisa = Boolean(
    visa &&
      (visa.sendToEmbassy ||
        visa.embassyNotes?.trim() ||
        (visa.applicants && visa.applicants.length > 0))
  );
  const transports = voucher?.transports || [];
  const ticket = voucher?.ticketDetails;
  const hasTicket = Boolean(
    ticket && (ticket.airline?.trim() || ticket.pnrOrTicketNo?.trim() || ticket.sector?.trim())
  );

  return (
    <div
      className={
        isStandalonePage
          ? 'min-h-screen bg-slate-100 py-6 px-3 sm:px-4'
          : 'fixed inset-0 z-[130] bg-slate-950/80 backdrop-blur-sm overflow-y-auto py-6 px-3 sm:px-4'
      }
    >
      <div
        ref={printRef}
        className="max-w-3xl mx-auto bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden"
      >
        <div className="bg-slate-900 text-white px-5 sm:px-6 py-4 sm:py-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {config?.companyLogo && (
              <img
                src={config.companyLogo}
                alt="Logo"
                className="w-11 h-11 rounded-lg bg-white p-1 object-contain shrink-0"
              />
            )}
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
                Official Digital Voucher Verification
              </p>
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight mt-0.5 truncate">
                {voucher?.brandName || fallbackPayload?.brand || config?.companyName || 'Travel Voucher'}
              </h1>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 no-print">
            <span className={`px-3 py-1 rounded-md text-[11px] font-extrabold uppercase border ${badge.cls}`}>
              {badge.label}
            </span>
            {(voucher || fallbackPayload) && (
              <button
                type="button"
                onClick={handlePrint}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-bold text-white transition-colors"
              >
                Print / PDF
              </button>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition-colors"
              >
                Close
              </button>
            )}
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {verifySource === 'loading' ? (
            <div className="py-12 text-center space-y-3">
              <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-sm font-semibold text-slate-500">
                Verifying voucher authenticity against live database...
              </p>
              {(voucherNumFromUrl || voucherIdFromUrl) && (
                <p className="text-xs font-mono text-slate-400">
                  Ref: {voucherNumFromUrl || voucherIdFromUrl}
                </p>
              )}
            </div>
          ) : verifySource === 'not_found' || (!voucher && !fallbackPayload) ? (
            <div className="py-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center text-2xl mx-auto font-black">
                !
              </div>
              <p className="text-lg font-extrabold text-rose-600">Voucher Record Not Found</p>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                Reference <strong className="font-mono">{voucherNumFromUrl || voucherIdFromUrl || '-'}</strong> could not be confirmed in the live database. Please contact the issuing office if you believe this is an error.
              </p>
            </div>
          ) : (
            <>
              {verifySource === 'snapshot' && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                  <strong>Note:</strong> This summary was read directly from the QR code because the record is not yet synced to the live online database. Please confirm with the issuing office for final verification.
                </div>
              )}

              {isCancelled && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-xs font-bold text-rose-800 text-center uppercase tracking-wide">
                  Warning: This voucher has been cancelled and is no longer valid.
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">
                    Voucher No
                  </span>
                  <span className="font-extrabold text-slate-900 tabular-nums font-mono">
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
                    Type / Status
                  </span>
                  <span className="font-bold text-slate-800">
                    {voucher?.typeLabel || fallbackPayload?.type}
                    {(voucher?.packageCode || fallbackPayload?.code) &&
                      ` (${voucher?.packageCode || fallbackPayload?.code})`}
                  </span>
                </div>
                {voucher?.bookingRef && (
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">
                      Booking Ref
                    </span>
                    <span className="font-mono font-bold text-slate-900">
                      {voucher.bookingRef}
                    </span>
                  </div>
                )}
                {customerName && (
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">
                      Agency / Customer
                    </span>
                    <span className="font-bold text-slate-900">{customerName}</span>
                  </div>
                )}
                {!voucher && fallbackPayload && (
                  <>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">
                        Total PAX
                      </span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {fallbackPayload.paxCount}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">
                        Total Nights
                      </span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {fallbackPayload.nights}
                      </span>
                    </div>
                  </>
                )}
              </div>

              {voucher && voucher.mutamers.length > 0 && (
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-2">
                    Mutamers / Passengers ({voucher.mutamers.length})
                  </h3>
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-2 px-3">#</th>
                          <th className="py-2 px-3">Mutamer Name</th>
                          <th className="py-2 px-3">Passport</th>
                          <th className="py-2 px-3">PAX</th>
                          <th className="py-2 px-3">Visa / PNR</th>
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
                            <td className="py-2 px-3 font-mono text-[11px]">
                              {m.visaNo || m.pnr || '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {(voucher?.accommodations?.length || fallbackPayload?.hotels?.length) ? (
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
                              <td className="py-2 px-3">{h.city || '-'}</td>
                              <td className="py-2 px-3 font-semibold text-slate-900">
                                {h.hotelName
                                  ? h.orSimilar
                                    ? `${h.hotelName} OR SIMILAR`
                                    : h.hotelName
                                  : h.hotel || '-'}
                                {h.roomType ? (
                                  <span className="block text-[10px] font-normal text-slate-500">
                                    {h.numRooms ? `${h.numRooms}× ` : ''}{h.roomType}
                                    {h.meal ? ` • ${h.meal}` : ''}
                                    {h.confirmationNo ? ` • Conf: ${h.confirmationNo}` : ''}
                                  </span>
                                ) : null}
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
              ) : null}

              {hasVisa && visa && (
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-2">
                    Visa Details
                  </h3>
                  <div className="border border-slate-200 rounded-xl p-3 bg-amber-50/40 text-xs flex flex-wrap gap-x-6 gap-y-1">
                    <span>
                      Type: <strong className="text-slate-900">{visa.visaType || 'Umrah Visa'}</strong>
                    </span>
                    {visa.applicants && visa.applicants.length > 0 && (
                      <span>
                        Applicants: <strong className="text-slate-900">{visa.applicants.length}</strong>
                      </span>
                    )}
                    {visa.defaultDurationOfStay > 0 && (
                      <span>
                        Stay: <strong className="text-slate-900">{visa.defaultDurationOfStay} Days</strong>
                      </span>
                    )}
                    {visa.embassyNotes && (
                      <span className="w-full text-slate-600 mt-1">{visa.embassyNotes}</span>
                    )}
                  </div>
                </div>
              )}

              {transports.length > 0 && (
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-2">
                    Transport Services ({transports.length})
                  </h3>
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-2 px-3">Date</th>
                          <th className="py-2 px-3">Sector / Route</th>
                          <th className="py-2 px-3">Vehicle</th>
                          <th className="py-2 px-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {transports.map((t, idx) => (
                          <tr key={t.id || idx}>
                            <td className="py-2 px-3 tabular-nums">
                              {formatShortVoucherDate(t.travelDate)}
                            </td>
                            <td className="py-2 px-3 font-semibold text-slate-900">
                              {t.isMultiSector
                                ? t.subSectors?.map((s) => s.route).filter(Boolean).join(' → ') || 'Multi-Sector'
                                : t.sector === 'CUSTOM'
                                  ? t.customLabel || 'Custom Route'
                                  : t.sector || t.transportType || '-'}
                            </td>
                            <td className="py-2 px-3">
                              {t.vehicle || '-'} {t.numVehicles ? `×${t.numVehicles}` : ''}
                            </td>
                            <td className="py-2 px-3">
                              {t.transportBooked ? (
                                <span className="text-emerald-700 font-bold">Confirmed</span>
                              ) : (
                                <span className="text-slate-500">Scheduled</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {(hasTicket || voucher?.flights?.length || fallbackPayload?.flights?.length) ? (
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-2">
                    Flight & Ticket Schedule
                  </h3>
                  {hasTicket && ticket && (
                    <div className="mb-2 p-2.5 rounded-xl bg-cyan-50/50 border border-cyan-200 text-xs flex flex-wrap gap-x-5 gap-y-1">
                      {ticket.airline && (
                        <span>Airline: <strong>{ticket.airline}</strong></span>
                      )}
                      {ticket.pnrOrTicketNo && (
                        <span>PNR / Ticket: <strong className="font-mono">{ticket.pnrOrTicketNo}</strong></span>
                      )}
                      {ticket.sector && (
                        <span>Sector: <strong>{ticket.sector}</strong></span>
                      )}
                    </div>
                  )}
                  {(voucher?.flights?.length || fallbackPayload?.flights?.length) ? (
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
                  ) : null}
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
                  {verifySource === 'live'
                    ? `Live verified by ${config?.companyName || 'Issuing Office'}`
                    : `Reference issued by ${config?.companyName || 'Issuing Office'}`}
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
