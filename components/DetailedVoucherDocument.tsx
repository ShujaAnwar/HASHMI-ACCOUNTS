import React, { useEffect, useMemo, useState } from 'react';
import { Account, AppConfig, DetailedVoucher } from '../types';
import {
  computePaxSummary,
  computeTotalNights,
  DEFAULT_DETAILED_VOUCHER_URDU_TERMS,
  formatFlightDateTimeLabel,
  formatShortVoucherDate,
  formatSlashVoucherDate,
} from '../utils/detailedVoucherDefaults';
import {
  generateQRCodeDataUrl,
  getDetailedVoucherVerificationUrl,
} from '../utils/voucherQrHelper';

interface DetailedVoucherDocumentProps {
  voucher: DetailedVoucher;
  config: AppConfig;
  customerAccount?: Account;
  vendorAccount?: Account;
  documentRef?: React.RefObject<HTMLDivElement>;
}

const DetailedVoucherDocument: React.FC<DetailedVoucherDocumentProps> = ({
  voucher,
  config,
  customerAccount,
  documentRef,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const verificationUrl = useMemo(
    () => getDetailedVoucherVerificationUrl(voucher, config),
    [voucher, config]
  );

  useEffect(() => {
    let active = true;
    generateQRCodeDataUrl(verificationUrl, {
      width: 180,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    }).then((url) => {
      if (active && url) setQrDataUrl(url);
    });
    return () => {
      active = false;
    };
  }, [verificationUrl]);

  const paxStats = useMemo(
    () => computePaxSummary(voucher.mutamers || []),
    [voucher.mutamers]
  );

  const totalNights = useMemo(
    () => computeTotalNights(voucher.accommodations || []),
    [voucher.accommodations]
  );

  const departureFlights = useMemo(
    () => (voucher.flights || []).filter((f) => f.direction === 'departure'),
    [voucher.flights]
  );

  const arrivalFlights = useMemo(
    () => (voucher.flights || []).filter((f) => f.direction === 'arrival'),
    [voucher.flights]
  );

  const termsToRender =
    voucher.termsList && voucher.termsList.length > 0
      ? voucher.termsList
      : config.detailedVoucherUrduTerms && config.detailedVoucherUrduTerms.length > 0
        ? config.detailedVoucherUrduTerms
        : DEFAULT_DETAILED_VOUCHER_URDU_TERMS;

  const displayBrand =
    voucher.brandName?.trim() || config.companyName || 'TRAVEL AGENCY';
  const displayWhatsapp =
    voucher.whatsapp?.trim() || config.companyCell || config.companyPhone || '';

  return (
    <div
      ref={documentRef}
      className="dv-sheet relative bg-white text-slate-900 w-[794px] min-h-[1112px] mx-auto px-7 py-6 box-border font-inter border border-slate-200 shadow-sm print:shadow-none print:border-none"
      style={{ color: '#0f172a', backgroundColor: '#ffffff' }}
    >
      {/* Diagonal Status Watermark */}
      {(voucher.status === 'Approved' || voucher.status === 'Cancelled') && (
        <div
          className="pointer-events-none select-none fixed sm:absolute inset-0 flex items-center justify-center z-20 overflow-hidden"
          aria-hidden="true"
        >
          <span
            className="font-extrabold tracking-wide uppercase"
            style={{
              fontSize: '74px',
              transform: 'rotate(-30deg)',
              color:
                voucher.status === 'Approved'
                  ? 'rgba(22, 163, 74, 0.22)'
                  : 'rgba(225, 29, 72, 0.22)',
              letterSpacing: '0.06em',
              whiteSpace: 'nowrap',
            }}
          >
            {voucher.status}
          </span>
        </div>
      )}

      {/* Multi-page Print Repeating Wrapper */}
      <table className="w-full border-collapse">
        <thead className="dv-print-repeat-header hidden print:table-header-group">
          <tr>
            <td className="pb-2 border-b border-slate-300">
              <div className="flex items-center justify-between text-[9px] font-bold text-slate-600 uppercase">
                <span>{displayBrand}</span>
                <span>Voucher: {voucher.voucherNo}</span>
                <span>Family Head: {voucher.familyHead || '-'}</span>
              </div>
            </td>
          </tr>
        </thead>

        <tfoot className="dv-print-repeat-footer hidden print:table-footer-group">
          <tr>
            <td className="pt-2 border-t border-slate-200">
              <div className="flex items-center justify-between text-[8px] text-slate-500">
                <span>{displayBrand}</span>
                <span>Voucher #{voucher.voucherNo} • {voucher.status}</span>
                <span>Scan QR Code for Online Verification</span>
              </div>
            </td>
          </tr>
        </tfoot>

        <tbody>
          <tr>
            <td className="align-top">
              {/* TOP HEADER */}
              <div className="dv-avoid-break flex items-start justify-between gap-4 pb-3 border-b-2 border-slate-800/15">
                <div className="flex items-start gap-3">
                  {config.companyLogo && (
                    <img
                      src={config.companyLogo}
                      alt={displayBrand}
                      className="object-contain shrink-0 rounded"
                      style={{
                        height: `${Math.min(54, Math.max(36, config.logoSize || 48))}px`,
                        maxWidth: '90px',
                      }}
                    />
                  )}
                  <div className="space-y-0.5">
                    <h1 className="text-[16px] font-extrabold tracking-tight uppercase text-[#0f2b5b] leading-tight">
                      {displayBrand}
                    </h1>
                    {customerAccount?.name && (
                      <p className="text-[9.5px] font-semibold text-slate-500 uppercase">
                        Agent / Customer:{' '}
                        <span className="text-slate-800 font-bold">
                          {customerAccount.name}
                        </span>
                      </p>
                    )}
                    <div className="pt-1 space-y-0.5 text-[11px] text-slate-800">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-600 w-24">
                          Voucher Date:
                        </span>
                        <span className="font-semibold tabular-nums">
                          {formatSlashVoucherDate(voucher.voucherDate)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-600 w-24">
                          Package:
                        </span>
                        <span className="font-bold text-slate-900">
                          {[voucher.packageName, voucher.packageCode]
                            .filter(Boolean)
                            .join('   ') || '-'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-600 w-24">
                          PAX:
                        </span>
                        <span className="font-bold tabular-nums text-slate-900">
                          {paxStats.label}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="text-right flex flex-col items-end justify-between min-h-[78px]">
                  <div className="space-y-1">
                    <div className="text-[14px] font-extrabold uppercase tracking-wide text-[#0f2b5b]">
                      {voucher.typeLabel || 'ONLY ACCOMMODATION'}
                    </div>
                    <div className="inline-flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                      <span>Status:</span>
                      <span
                        className={
                          voucher.status === 'Approved'
                            ? 'text-emerald-700'
                            : voucher.status === 'Cancelled'
                              ? 'text-rose-700'
                              : voucher.status === 'Pending'
                                ? 'text-amber-700'
                                : 'text-slate-700'
                        }
                      >
                        {voucher.status}
                      </span>
                    </div>
                  </div>

                  <div className="text-[11px] font-bold text-slate-900 pt-2">
                    <span>Whats APP: </span>
                    <span className="tabular-nums font-extrabold text-[#0f2b5b]">
                      {displayWhatsapp || '-'}
                    </span>
                  </div>
                </div>
              </div>

              {/* FAMILY HEAD BAR */}
              <div className="dv-avoid-break mt-2.5 border border-slate-700 rounded-sm overflow-hidden grid grid-cols-12 text-[11.5px] bg-white">
                <div className="col-span-6 px-2.5 py-1.5 flex items-center gap-2 border-r border-slate-700">
                  <span className="font-medium text-slate-600 shrink-0">
                    Family Head:
                  </span>
                  <span className="font-extrabold text-slate-950 truncate">
                    {voucher.familyHead || '-'}
                  </span>
                </div>
                <div className="col-span-3 px-2.5 py-1.5 flex items-center justify-center font-extrabold text-slate-950 border-r border-slate-700 tabular-nums bg-slate-50/70">
                  {voucher.voucherNo}
                </div>
                <div className="col-span-3 px-2.5 py-1.5 flex items-center gap-1.5">
                  <span className="font-medium text-slate-600 shrink-0">
                    Manual No:
                  </span>
                  <span className="font-bold text-slate-900 truncate">
                    {voucher.manualNo || ''}
                  </span>
                </div>
              </div>

              {/* SECTION 1: MUTAMERS */}
              <div className="mt-2.5">
                <div className="bg-slate-200/80 border border-slate-600 border-b-0 text-center py-0.5 text-[11px] font-bold text-slate-900 rounded-t-sm">
                  Mutamers
                </div>
                <table className="w-full border border-slate-600 text-[10px]">
                  <thead>
                    <tr className="bg-slate-50 text-slate-900 font-bold border-b border-slate-600">
                      <th className="py-1 px-1.5 border-r border-slate-500 text-center w-8">
                        SNO
                      </th>
                      <th className="py-1 px-1.5 border-r border-slate-500 text-left w-24">
                        Passport
                      </th>
                      <th className="py-1 px-1.5 border-r border-slate-500 text-left">
                        Mutamer Name
                      </th>
                      <th className="py-1 px-1 border-r border-slate-500 text-center w-7">
                        G
                      </th>
                      <th className="py-1 px-1.5 border-r border-slate-500 text-center w-12">
                        PAX
                      </th>
                      <th className="py-1 px-1 border-r border-slate-500 text-center w-9">
                        Bed
                      </th>
                      <th className="py-1 px-1.5 border-r border-slate-500 text-center w-16">
                        MOFA #
                      </th>
                      <th className="py-1 px-1.5 border-r border-slate-500 text-center w-14">
                        GRP #
                      </th>
                      <th className="py-1 px-1.5 border-r border-slate-500 text-center w-16">
                        Visa #
                      </th>
                      <th className="py-1 px-1.5 text-center w-14">PNR</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(voucher.mutamers || []).length === 0 ? (
                      <tr>
                        <td
                          colSpan={10}
                          className="py-2 text-center text-slate-400 italic"
                        >
                          No mutamers listed
                        </td>
                      </tr>
                    ) : (
                      voucher.mutamers.map((m, idx) => (
                        <tr
                          key={m.id || idx}
                          className="border-b border-slate-300 last:border-b-0"
                        >
                          <td className="py-1 px-1.5 border-r border-slate-300 text-center tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="py-1 px-1.5 border-r border-slate-300 font-mono font-semibold uppercase">
                            {m.passportNo || '-'}
                          </td>
                          <td className="py-1 px-1.5 border-r border-slate-300 font-semibold text-slate-900">
                            {m.mutamerName || '-'}
                          </td>
                          <td className="py-1 px-1 border-r border-slate-300 text-center">
                            {m.gender}
                          </td>
                          <td className="py-1 px-1.5 border-r border-slate-300 text-center">
                            {m.paxType}
                          </td>
                          <td className="py-1 px-1 border-r border-slate-300 text-center">
                            {m.bed}
                          </td>
                          <td className="py-1 px-1.5 border-r border-slate-300 text-center tabular-nums">
                            {m.mofaNo || ''}
                          </td>
                          <td className="py-1 px-1.5 border-r border-slate-300 text-center tabular-nums">
                            {m.grpNo || ''}
                          </td>
                          <td className="py-1 px-1.5 border-r border-slate-300 text-center tabular-nums">
                            {m.visaNo || ''}
                          </td>
                          <td className="py-1 px-1.5 text-center font-mono uppercase">
                            {m.pnr || ''}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* SECTION 2: ACCOMMODATION */}
              <div className="mt-2.5">
                <div className="bg-slate-200/80 border border-slate-600 border-b-0 text-center py-0.5 text-[11px] font-bold text-slate-900 rounded-t-sm">
                  Accommodation
                </div>
                <table className="w-full border border-slate-600 text-[10px]">
                  <thead>
                    <tr className="bg-slate-50 text-slate-900 font-bold border-b border-slate-600">
                      <th className="py-1 px-1.5 border-r border-slate-500 text-left w-16">
                        City
                      </th>
                      <th className="py-1 px-1.5 border-r border-slate-500 text-left">
                        Hotel Name
                      </th>
                      <th className="py-1 px-1.5 border-r border-slate-500 text-center w-16">
                        View
                      </th>
                      <th className="py-1 px-1.5 border-r border-slate-500 text-center w-11">
                        Meal
                      </th>
                      <th className="py-1 px-1.5 border-r border-slate-500 text-center w-16">
                        Conf#
                      </th>
                      <th className="py-1 px-1.5 border-r border-slate-500 text-center w-24">
                        Room Type
                      </th>
                      <th className="py-1 px-1.5 border-r border-slate-500 text-center w-16">
                        Checkin
                      </th>
                      <th className="py-1 px-1.5 border-r border-slate-500 text-center w-16">
                        Checkout
                      </th>
                      <th className="py-1 px-1.5 text-center w-11">Nights</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(voucher.accommodations || []).length === 0 ? (
                      <tr>
                        <td
                          colSpan={9}
                          className="py-2 text-center text-slate-400 italic"
                        >
                          No accommodations listed
                        </td>
                      </tr>
                    ) : (
                      voucher.accommodations.map((a, idx) => {
                        const hotelDisplay = a.orSimilar
                          ? a.hotelName.toUpperCase().includes('OR SIMILAR')
                            ? a.hotelName
                            : `${a.hotelName} OR SIMILAR`
                          : a.hotelName;
                        return (
                          <tr
                            key={a.id || idx}
                            className="border-b border-slate-300 last:border-b-0"
                          >
                            <td className="py-1 px-1.5 border-r border-slate-300 font-medium">
                              {a.city || '-'}
                            </td>
                            <td className="py-1 px-1.5 border-r border-slate-300 font-semibold uppercase text-slate-900">
                              {hotelDisplay || '-'}
                            </td>
                            <td className="py-1 px-1.5 border-r border-slate-300 text-center">
                              {a.view || 'Standard'}
                            </td>
                            <td className="py-1 px-1.5 border-r border-slate-300 text-center">
                              {a.meal || 'RO'}
                            </td>
                            <td className="py-1 px-1.5 border-r border-slate-300 text-center font-mono">
                              {a.confirmationNo || ''}
                            </td>
                            <td className="py-1 px-1.5 border-r border-slate-300 text-center">
                              {a.roomType || '-'}
                            </td>
                            <td className="py-1 px-1.5 border-r border-slate-300 text-center tabular-nums">
                              {formatShortVoucherDate(a.checkin)}
                            </td>
                            <td className="py-1 px-1.5 border-r border-slate-300 text-center tabular-nums">
                              {formatShortVoucherDate(a.checkout)}
                            </td>
                            <td className="py-1 px-1.5 text-center font-bold tabular-nums">
                              {a.nights}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
                <div className="flex justify-end items-center text-[10.5px]">
                  <span className="font-bold text-slate-900 pr-3 py-1">
                    Total Nights:
                  </span>
                  <span className="w-[44px] text-center font-extrabold py-1 border border-t-0 border-slate-600 tabular-nums bg-slate-50">
                    {totalNights}
                  </span>
                </div>
              </div>

              {/* SECTION 3: TRANSPORT / SERVICES */}
              <div className="mt-2">
                <div className="bg-slate-200/80 border border-slate-600 border-b-0 text-center py-0.5 text-[11px] font-bold text-slate-900 rounded-t-sm">
                  Transport/Services
                </div>
                <table className="w-full border border-slate-600 text-[10px]">
                  <thead>
                    <tr className="bg-slate-50 text-slate-900 font-bold border-b border-slate-600">
                      <th className="py-1 px-2 border-r border-slate-500 text-left w-24">
                        Travel Date
                      </th>
                      <th className="py-1 px-2 border-r border-slate-500 text-left w-48">
                        Transporter
                      </th>
                      <th className="py-1 px-2 border-r border-slate-500 text-left w-40">
                        Type
                      </th>
                      <th className="py-1 px-2 text-left">Description</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(voucher.transports || []).length === 0 ? (
                      <tr>
                        <td className="py-1 px-2 border-r border-slate-300">-</td>
                        <td className="py-1 px-2 border-r border-slate-300 font-medium uppercase">
                          COMPANY TRANSPORT
                        </td>
                        <td className="py-1 px-2 border-r border-slate-300 font-medium uppercase">
                          SELF TRANSPORT
                        </td>
                        <td className="py-1 px-2 font-medium uppercase">SELF</td>
                      </tr>
                    ) : (
                      voucher.transports.map((t, idx) => (
                        <tr
                          key={t.id || idx}
                          className="border-b border-slate-300 last:border-b-0"
                        >
                          <td className="py-1 px-2 border-r border-slate-300 tabular-nums">
                            {t.travelDate ? formatShortVoucherDate(t.travelDate) : ''}
                          </td>
                          <td className="py-1 px-2 border-r border-slate-300 uppercase font-medium">
                            {t.transporter || '-'}
                          </td>
                          <td className="py-1 px-2 border-r border-slate-300 uppercase font-medium">
                            {t.transportType || '-'}
                          </td>
                          <td className="py-1 px-2 uppercase">
                            {t.description || ''}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* SECTION 4: FLIGHTS (DEPARTURE & ARRIVAL) + QR CODE */}
              <div className="dv-avoid-break mt-2.5 flex items-start gap-2.5">
                <div className="flex-1 grid grid-cols-2 gap-2">
                  {/* Departure Table */}
                  <div>
                    <div className="bg-slate-200/80 border border-slate-600 border-b-0 text-center py-0.5 text-[10.5px] font-bold text-[#0f2b5b]">
                      Departure (Pakistan to KSA)
                    </div>
                    <table className="w-full border border-slate-600 text-[9.5px]">
                      <thead>
                        <tr className="bg-slate-50 font-bold border-b border-slate-600 text-slate-900">
                          <th className="py-0.5 px-1 border-r border-slate-500 text-left">
                            Flight
                          </th>
                          <th className="py-0.5 px-1 border-r border-slate-500 text-center">
                            Sector
                          </th>
                          <th className="py-0.5 px-1 border-r border-slate-500 text-center">
                            Departure
                          </th>
                          <th className="py-0.5 px-1 text-center">Arrival</th>
                        </tr>
                      </thead>
                      <tbody>
                        {departureFlights.length === 0 ? (
                          <tr>
                            <td
                              colSpan={4}
                              className="py-1.5 text-center text-slate-400 italic"
                            >
                              No departure flight
                            </td>
                          </tr>
                        ) : (
                          departureFlights.map((f, idx) => (
                            <tr
                              key={f.id || idx}
                              className="border-b border-slate-300 last:border-b-0"
                            >
                              <td className="py-1 px-1 border-r border-slate-300 font-semibold uppercase">
                                {f.flightNo || '-'}
                              </td>
                              <td className="py-1 px-1 border-r border-slate-300 text-center uppercase">
                                {f.sector || '-'}
                              </td>
                              <td className="py-1 px-1 border-r border-slate-300 text-center tabular-nums">
                                {formatFlightDateTimeLabel(f.depDatetime)}
                              </td>
                              <td className="py-1 px-1 text-center tabular-nums">
                                {formatFlightDateTimeLabel(f.arrDatetime)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Arrival Table */}
                  <div>
                    <div className="bg-slate-200/80 border border-slate-600 border-b-0 text-center py-0.5 text-[10.5px] font-bold text-[#0f2b5b]">
                      Arrival (KSA to PAK)
                    </div>
                    <table className="w-full border border-slate-600 text-[9.5px]">
                      <thead>
                        <tr className="bg-slate-50 font-bold border-b border-slate-600 text-slate-900">
                          <th className="py-0.5 px-1 border-r border-slate-500 text-left">
                            Flight
                          </th>
                          <th className="py-0.5 px-1 border-r border-slate-500 text-center">
                            Sector
                          </th>
                          <th className="py-0.5 px-1 border-r border-slate-500 text-center">
                            Departure
                          </th>
                          <th className="py-0.5 px-1 text-center">Arrival</th>
                        </tr>
                      </thead>
                      <tbody>
                        {arrivalFlights.length === 0 ? (
                          <tr>
                            <td
                              colSpan={4}
                              className="py-1.5 text-center text-slate-400 italic"
                            >
                              No return flight
                            </td>
                          </tr>
                        ) : (
                          arrivalFlights.map((f, idx) => (
                            <tr
                              key={f.id || idx}
                              className="border-b border-slate-300 last:border-b-0"
                            >
                              <td className="py-1 px-1 border-r border-slate-300 font-semibold uppercase">
                                {f.flightNo || '-'}
                              </td>
                              <td className="py-1 px-1 border-r border-slate-300 text-center uppercase">
                                {f.sector || '-'}
                              </td>
                              <td className="py-1 px-1 border-r border-slate-300 text-center tabular-nums">
                                {formatFlightDateTimeLabel(f.depDatetime)}
                              </td>
                              <td className="py-1 px-1 text-center tabular-nums">
                                {formatFlightDateTimeLabel(f.arrDatetime)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* QR Code Verification Block */}
                <div className="w-[82px] shrink-0 flex flex-col items-center justify-center border border-slate-300 rounded p-1 bg-white">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt={`Verify ${voucher.voucherNo}`}
                      className="w-[70px] h-[70px] object-contain"
                    />
                  ) : (
                    <div className="w-[70px] h-[70px] bg-slate-100 flex items-center justify-center text-[8px] text-slate-400">
                      QR
                    </div>
                  )}
                  <span className="text-[6.5px] font-bold uppercase tracking-wider text-slate-500 mt-0.5">
                    SCAN TO VERIFY
                  </span>
                </div>
              </div>

              {/* SPECIAL INSTRUCTIONS */}
              <div className="dv-avoid-break mt-2 min-h-[28px]">
                <span className="text-[11px] font-extrabold italic text-[#0f2b5b]">
                  Special Instructions:
                </span>
                {voucher.specialInstructions?.trim() && (
                  <p className="mt-1 text-[10.5px] text-slate-800 whitespace-pre-line leading-snug bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5">
                    {voucher.specialInstructions}
                  </p>
                )}
              </div>

              {/* URDU TERMS & INSTRUCTIONS SECTION */}
              {termsToRender.length > 0 && (
                <div className="dv-avoid-break mt-6 pt-4 border-t border-slate-300">
                  <ul
                    dir="rtl"
                    className="font-urdu text-[11.5px] text-slate-900 space-y-1.5 pr-2"
                  >
                    {termsToRender.map((line, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 leading-[2.15]"
                      >
                        <span className="font-bold text-slate-700 shrink-0">-</span>
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
};

export default DetailedVoucherDocument;
