import React, { useEffect, useMemo, useState } from 'react';
import { Account, AppConfig, DetailedVoucher } from '../types';
import {
  computeDetailedVoucherServiceTotals,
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
      width: 320,
      margin: 2,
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

  const visa = voucher.visaDetails;
  const hasVisaData = Boolean(
    visa &&
      (visa.sendToEmbassy ||
        visa.visaType ||
        visa.embassyNotes?.trim() ||
        visa.defaultCheckInDate ||
        visa.defaultCheckOutDate ||
        (visa.applicants || []).some(
          (a) => a.paxName?.trim() || a.passportNumber?.trim()
        ))
  );

  const ticket = voucher.ticketDetails;
  const hasTicketMeta = Boolean(
    ticket &&
      (ticket.airline?.trim() ||
        ticket.pnrOrTicketNo?.trim() ||
        ticket.sector?.trim() ||
        ticket.passengerName?.trim() ||
        ticket.notes?.trim())
  );

  const serviceTotals = useMemo(
    () => computeDetailedVoucherServiceTotals(voucher),
    [voucher]
  );
  const currMult = voucher.currency === 'SAR' ? Number(voucher.roe) || 1 : 1;
  const totalCustomerPKR =
    Number(voucher.customerAmount) > 0
      ? Math.round(Number(voucher.customerAmount) * currMult * 100) / 100
      : serviceTotals.totalCustomer;

  return (
    <div
      ref={documentRef}
      className="dv-sheet relative bg-white text-slate-900 w-[794px] mx-auto px-5 py-4 box-border font-inter border border-slate-200 shadow-sm print:shadow-none print:border-none"
      style={{ color: '#0f172a', backgroundColor: '#ffffff' }}
    >
      {/* TOP HEADER */}
      <div className="dv-avoid-break flex items-start justify-between gap-4 pb-2.5 border-b-2 border-[#0f2b5b]/25">
        <div className="flex items-start gap-3">
          {config.companyLogo && (
            <img
              src={config.companyLogo}
              alt={displayBrand}
              className="object-contain shrink-0 rounded"
              style={{
                height: `${Math.min(50, Math.max(34, config.logoSize || 44))}px`,
                maxWidth: '86px',
              }}
            />
          )}
          <div className="space-y-0.5">
            <h1 className="text-[15px] font-extrabold tracking-tight uppercase text-[#0f2b5b] leading-tight">
              {displayBrand}
            </h1>
            {customerAccount?.name && (
              <p className="text-[9.5px] font-semibold text-slate-600 uppercase">
                Agent / Customer:{' '}
                <span className="text-slate-900 font-bold">
                  {customerAccount.name}
                </span>
              </p>
            )}
            <div className="pt-0.5 grid grid-cols-1 gap-0.5 text-[10px] text-slate-800">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-600 w-22">
                  Voucher Date:
                </span>
                <span className="font-bold tabular-nums">
                  {formatSlashVoucherDate(voucher.voucherDate)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-600 w-22">
                  Package:
                </span>
                <span className="font-bold text-slate-900">
                  {[voucher.packageName, voucher.packageCode]
                    .filter(Boolean)
                    .join(' • ') || '-'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-600 w-22">
                  PAX Summary:
                </span>
                <span className="font-bold tabular-nums text-slate-900">
                  {paxStats.label}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="text-right flex flex-col items-end justify-between gap-1.5">
          <div className="text-[13.5px] font-extrabold uppercase tracking-wide text-[#0f2b5b]">
            {voucher.typeLabel || 'ALL IN ONE TRAVEL VOUCHER'}
          </div>
          {voucher.bookingRef?.trim() && (
            <div className="text-[10px] font-bold text-slate-700">
              Booking Ref:{' '}
              <span className="font-extrabold text-slate-950 font-mono uppercase">
                {voucher.bookingRef}
              </span>
            </div>
          )}
          <div className="text-[10.5px] font-bold text-slate-900">
            <span>WhatsApp: </span>
            <span className="tabular-nums font-extrabold text-[#0f2b5b]">
              {displayWhatsapp || '-'}
            </span>
          </div>
        </div>
      </div>

      {/* FAMILY HEAD & REFERENCE BAR */}
      <div className="dv-avoid-break mt-2 border border-slate-700 rounded-sm overflow-hidden grid grid-cols-12 text-[10.5px] bg-white">
        <div className="col-span-5 px-2.5 py-1 flex items-center gap-1.5 border-r border-slate-700">
          <span className="font-semibold text-slate-600 shrink-0">
            Family Head:
          </span>
          <span className="font-extrabold text-slate-950 truncate">
            {voucher.familyHead || '-'}
          </span>
        </div>
        <div className="col-span-3 px-2 py-1 flex items-center justify-center font-extrabold text-[#0f2b5b] border-r border-slate-700 tabular-nums bg-slate-50">
          {voucher.voucherNo}
        </div>
        <div className="col-span-4 px-2.5 py-1 flex items-center justify-between gap-2">
          <span className="truncate">
            <span className="font-semibold text-slate-600">Manual No: </span>
            <span className="font-bold text-slate-900">
              {voucher.manualNo || '-'}
            </span>
          </span>
          {voucher.bookingRef?.trim() && (
            <span className="text-[9.5px] font-mono font-bold text-slate-700 shrink-0">
              Ref: {voucher.bookingRef}
            </span>
          )}
        </div>
      </div>

      {/* SECTION 1: MUTAMERS */}
      <div className="dv-avoid-break mt-2">
        <div className="bg-slate-200/80 border border-slate-600 border-b-0 text-center py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-900 rounded-t-sm">
          1. Mutamers / Passengers
        </div>
        <table className="w-full border border-slate-600 text-[9.5px]">
          <thead>
            <tr className="bg-slate-50 text-slate-900 font-bold border-b border-slate-600">
              <th className="py-0.5 px-1 border-r border-slate-500 text-center w-7">
                SNO
              </th>
              <th className="py-0.5 px-1.5 border-r border-slate-500 text-left w-22">
                Passport
              </th>
              <th className="py-0.5 px-1.5 border-r border-slate-500 text-left">
                Mutamer Name
              </th>
              <th className="py-0.5 px-1 border-r border-slate-500 text-center w-6">
                G
              </th>
              <th className="py-0.5 px-1 border-r border-slate-500 text-center w-11">
                PAX
              </th>
              <th className="py-0.5 px-1 border-r border-slate-500 text-center w-8">
                Bed
              </th>
              <th className="py-0.5 px-1 border-r border-slate-500 text-center w-16">
                MOFA #
              </th>
              <th className="py-0.5 px-1 border-r border-slate-500 text-center w-12">
                GRP #
              </th>
              <th className="py-0.5 px-1 border-r border-slate-500 text-center w-16">
                Visa #
              </th>
              <th className="py-0.5 px-1 text-center w-14">PNR</th>
            </tr>
          </thead>
          <tbody>
            {(voucher.mutamers || []).length === 0 ? (
              <tr>
                <td
                  colSpan={10}
                  className="py-1.5 text-center text-slate-400 italic"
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
                  <td className="py-0.5 px-1 border-r border-slate-300 text-center tabular-nums">
                    {idx + 1}
                  </td>
                  <td className="py-0.5 px-1.5 border-r border-slate-300 font-mono font-semibold uppercase">
                    {m.passportNo || '-'}
                  </td>
                  <td className="py-0.5 px-1.5 border-r border-slate-300 font-semibold text-slate-900">
                    {m.mutamerName || '-'}
                  </td>
                  <td className="py-0.5 px-1 border-r border-slate-300 text-center">
                    {m.gender}
                  </td>
                  <td className="py-0.5 px-1 border-r border-slate-300 text-center">
                    {m.paxType}
                  </td>
                  <td className="py-0.5 px-1 border-r border-slate-300 text-center">
                    {m.bed}
                  </td>
                  <td className="py-0.5 px-1 border-r border-slate-300 text-center tabular-nums">
                    {m.mofaNo || ''}
                  </td>
                  <td className="py-0.5 px-1 border-r border-slate-300 text-center tabular-nums">
                    {m.grpNo || ''}
                  </td>
                  <td className="py-0.5 px-1 border-r border-slate-300 text-center tabular-nums">
                    {m.visaNo || ''}
                  </td>
                  <td className="py-0.5 px-1 text-center font-mono uppercase">
                    {m.pnr || ''}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* SECTION 2: HOTEL ACCOMMODATION */}
      <div className="dv-avoid-break mt-2">
        <div className="bg-slate-200/80 border border-slate-600 border-b-0 text-center py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-900 rounded-t-sm">
          2. Hotel Accommodation Details
        </div>
        <table className="w-full border border-slate-600 text-[9px]">
          <thead>
            <tr className="bg-slate-50 text-slate-900 font-bold border-b border-slate-600">
              <th className="py-0.5 px-1 border-r border-slate-500 text-left w-16">
                City
              </th>
              <th className="py-0.5 px-1.5 border-r border-slate-500 text-left">
                Hotel Name
              </th>
              <th className="py-0.5 px-1 border-r border-slate-500 text-center w-14">
                View
              </th>
              <th className="py-0.5 px-1 border-r border-slate-500 text-center w-16">
                Meal Plan
              </th>
              <th className="py-0.5 px-1 border-r border-slate-500 text-center w-14">
                Conf#
              </th>
              <th className="py-0.5 px-1 border-r border-slate-500 text-center w-20">
                Room Type
              </th>
              <th className="py-0.5 px-1 border-r border-slate-500 text-center w-14">
                Rms / Pax
              </th>
              <th className="py-0.5 px-1 border-r border-slate-500 text-center w-20">
                Check-in
              </th>
              <th className="py-0.5 px-1 border-r border-slate-500 text-center w-14">
                Check-out
              </th>
              <th className="py-0.5 px-1 text-center w-9">Nts</th>
            </tr>
          </thead>
          <tbody>
            {(voucher.accommodations || []).length === 0 ? (
              <tr>
                <td
                  colSpan={10}
                  className="py-1.5 text-center text-slate-400 italic"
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
                const mealDisplay =
                  a.meals && a.meals.length > 0
                    ? a.meals.join(', ')
                    : a.meal || 'RO';
                const checkInTime = a.checkInTimeNote?.trim() || '4:00 PM - 06:00 PM';
                return (
                  <tr
                    key={a.id || idx}
                    className="border-b border-slate-300 last:border-b-0"
                  >
                    <td className="py-0.5 px-1 border-r border-slate-300 font-medium leading-tight">
                      <div>{a.city || '-'}</div>
                      {a.country && a.country !== 'Saudi Arabia' && (
                        <div className="text-[7.5px] text-slate-500">
                          {a.country}
                        </div>
                      )}
                    </td>
                    <td className="py-0.5 px-1.5 border-r border-slate-300 font-semibold uppercase text-slate-900 leading-tight">
                      {hotelDisplay || '-'}
                    </td>
                    <td className="py-0.5 px-1 border-r border-slate-300 text-center">
                      {a.view || 'Standard'}
                    </td>
                    <td className="py-0.5 px-1 border-r border-slate-300 text-center leading-tight">
                      {mealDisplay}
                    </td>
                    <td className="py-0.5 px-1 border-r border-slate-300 text-center font-mono">
                      {a.confirmationNo || '-'}
                    </td>
                    <td className="py-0.5 px-1 border-r border-slate-300 text-center leading-tight">
                      {a.roomType || '-'}
                    </td>
                    <td className="py-0.5 px-1 border-r border-slate-300 text-center tabular-nums leading-tight">
                      <div>{a.numRooms ?? 1} Rm</div>
                      <div className="text-[7.5px] text-slate-500">
                        A:{a.adults ?? 2} C:{a.children ?? 0}
                      </div>
                    </td>
                    <td className="py-0.5 px-1 border-r border-slate-300 text-center tabular-nums leading-tight">
                      <div className="font-semibold">
                        {formatShortVoucherDate(a.checkin)}
                      </div>
                      <div className="text-[7px] font-bold text-[#0f2b5b]">
                        {checkInTime}
                      </div>
                    </td>
                    <td className="py-0.5 px-1 border-r border-slate-300 text-center tabular-nums font-semibold">
                      {formatShortVoucherDate(a.checkout)}
                    </td>
                    <td className="py-0.5 px-1 text-center font-extrabold tabular-nums">
                      {a.nights}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        <div className="flex justify-between items-center text-[9.5px] border border-t-0 border-slate-600 px-2 py-0.5 bg-slate-50">
          <span className="text-[8.5px] font-semibold text-slate-600">
            Check-In Timing Note: <strong className="text-slate-900">Between 4:00 PM to 06:00 PM</strong> (Standard KSA Check-Out: 2:00 PM)
          </span>
          <span className="font-extrabold text-slate-900 tabular-nums">
            Total Nights: {totalNights}
          </span>
        </div>
      </div>

      {/* SECTION 3: VISA & IMMIGRATION DETAILS */}
      {hasVisaData && visa && (
        <div className="dv-avoid-break mt-2">
          <div className="bg-slate-200/80 border border-slate-600 border-b-0 px-2.5 py-0.5 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-slate-900 rounded-t-sm">
            <span>3. Visa & Immigration Details</span>
            <span className="text-[8.5px] font-bold text-[#0f2b5b]">
              {visa.visaType || 'Umrah Visa'}
              {visa.sendToEmbassy ? ' • Embassy Submission Active' : ''}
            </span>
          </div>
          <div className="border border-slate-600">
            {(visa.defaultCheckInDate ||
              visa.defaultCheckOutDate ||
              visa.defaultKsaArrivalTime ||
              visa.embassyNotes?.trim()) && (
              <div className="px-2.5 py-1 bg-slate-50 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2 text-[8.5px]">
                <div className="flex flex-wrap items-center gap-3">
                  {visa.defaultCheckInDate && (
                    <span>
                      <strong>Travel Check-in:</strong>{' '}
                      {formatShortVoucherDate(visa.defaultCheckInDate)}
                    </span>
                  )}
                  {visa.defaultKsaArrivalTime && (
                    <span>
                      <strong>KSA Arrival:</strong> {visa.defaultKsaArrivalTime}
                    </span>
                  )}
                  {visa.defaultCheckOutDate && (
                    <span>
                      <strong>Travel Check-out:</strong>{' '}
                      {formatShortVoucherDate(visa.defaultCheckOutDate)}
                    </span>
                  )}
                  {visa.defaultDurationOfStay > 0 && (
                    <span>
                      <strong>Stay Duration:</strong>{' '}
                      {visa.defaultDurationOfStay} Days
                    </span>
                  )}
                </div>
                {visa.embassyNotes?.trim() && (
                  <span className="text-slate-700 font-medium">
                    Note: {visa.embassyNotes}
                  </span>
                )}
              </div>
            )}

            {(visa.applicants || []).some(
              (a) => a.paxName?.trim() || a.passportNumber?.trim()
            ) && (
              <table className="w-full text-[9px]">
                <thead>
                  <tr className="bg-slate-50 text-slate-900 font-bold border-b border-slate-400">
                    <th className="py-0.5 px-1 border-r border-slate-400 text-center w-6">
                      #
                    </th>
                    <th className="py-0.5 px-1.5 border-r border-slate-400 text-left">
                      Applicant Name
                    </th>
                    <th className="py-0.5 px-1.5 border-r border-slate-400 text-left w-22">
                      Passport #
                    </th>
                    <th className="py-0.5 px-1 border-r border-slate-400 text-center w-22">
                      Visa / MOFA / GRP
                    </th>
                    <th className="py-0.5 px-1 border-r border-slate-400 text-center w-20">
                      Filing
                    </th>
                    <th className="py-0.5 px-1 border-r border-slate-400 text-center w-16">
                      Check-in
                    </th>
                    <th className="py-0.5 px-1 border-r border-slate-400 text-center w-14">
                      Arrival
                    </th>
                    <th className="py-0.5 px-1 border-r border-slate-400 text-center w-16">
                      Check-out
                    </th>
                    <th className="py-0.5 px-1 text-center w-10">Days</th>
                  </tr>
                </thead>
                <tbody>
                  {visa.applicants
                    .filter((a) => a.paxName?.trim() || a.passportNumber?.trim())
                    .map((app, idx) => (
                      <tr
                        key={app.id || idx}
                        className="border-b border-slate-300 last:border-b-0"
                      >
                        <td className="py-0.5 px-1 border-r border-slate-300 text-center tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-0.5 px-1.5 border-r border-slate-300 font-semibold">
                          {app.paxName || '-'}
                        </td>
                        <td className="py-0.5 px-1.5 border-r border-slate-300 font-mono uppercase">
                          {app.passportNumber || '-'}
                        </td>
                        <td className="py-0.5 px-1 border-r border-slate-300 text-center text-[8px] tabular-nums">
                          {[app.visaNo, app.mofaNo, app.grpNo]
                            .filter(Boolean)
                            .join(' / ') || '-'}
                        </td>
                        <td className="py-0.5 px-1 border-r border-slate-300 text-center">
                          {app.visaStatus || 'Issued'}
                        </td>
                        <td className="py-0.5 px-1 border-r border-slate-300 text-center tabular-nums">
                          {formatShortVoucherDate(app.checkInDate)}
                        </td>
                        <td className="py-0.5 px-1 border-r border-slate-300 text-center tabular-nums">
                          {app.ksaArrivalTime || '-'}
                        </td>
                        <td className="py-0.5 px-1 border-r border-slate-300 text-center tabular-nums">
                          {formatShortVoucherDate(app.checkOutDate)}
                        </td>
                        <td className="py-0.5 px-1 text-center font-bold tabular-nums">
                          {app.durationOfStay || 0}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* SECTION 4: TRANSPORT & LOGISTICS */}
      <div className="dv-avoid-break mt-2">
        <div className="bg-slate-200/80 border border-slate-600 border-b-0 text-center py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-900 rounded-t-sm">
          {hasVisaData ? '4.' : '3.'} Transport & Logistics Details
        </div>
        <table className="w-full border border-slate-600 text-[9px]">
          <thead>
            <tr className="bg-slate-50 text-slate-900 font-bold border-b border-slate-600">
              <th className="py-0.5 px-1.5 border-r border-slate-500 text-left w-18">
                Travel Date
              </th>
              <th className="py-0.5 px-1.5 border-r border-slate-500 text-left w-44">
                Sector / Trip Route
              </th>
              <th className="py-0.5 px-1 border-r border-slate-500 text-center w-20">
                Vehicle (Qty)
              </th>
              <th className="py-0.5 px-1.5 border-r border-slate-500 text-left w-36">
                Transporter & Type
              </th>
              <th className="py-0.5 px-1.5 text-left">
                Driver Details, Vendor & Notes
              </th>
            </tr>
          </thead>
          <tbody>
            {(voucher.transports || []).length === 0 ? (
              <tr>
                <td className="py-1 px-1.5 border-r border-slate-300">-</td>
                <td className="py-1 px-1.5 border-r border-slate-300 font-medium uppercase">
                  SELF / AS PER PACKAGE
                </td>
                <td className="py-1 px-1 border-r border-slate-300 text-center">
                  -
                </td>
                <td className="py-1 px-1.5 border-r border-slate-300 uppercase">
                  COMPANY TRANSPORT
                </td>
                <td className="py-1 px-1.5 uppercase">SELF</td>
              </tr>
            ) : (
              voucher.transports.map((t, idx) => {
                const sectorTitle = t.isMultiSector
                  ? 'MULTI-SECTOR ROUTE'
                  : t.sector === 'CUSTOM'
                    ? t.customLabel || 'CUSTOM ROUTE'
                    : t.sector || t.transportType || '-';

                return (
                  <tr
                    key={t.id || idx}
                    className="border-b border-slate-300 last:border-b-0"
                  >
                    <td className="py-0.5 px-1.5 border-r border-slate-300 tabular-nums font-medium">
                      {t.travelDate ? formatShortVoucherDate(t.travelDate) : '-'}
                    </td>
                    <td className="py-0.5 px-1.5 border-r border-slate-300 leading-tight">
                      <div className="font-bold text-slate-900 uppercase">
                        {sectorTitle}
                      </div>
                      {t.isMultiSector &&
                        t.subSectors &&
                        t.subSectors.length > 0 && (
                          <div className="mt-0.5 space-y-0.5 text-[8px] text-slate-700">
                            {t.subSectors.map((sub, sIdx) => (
                              <div key={sIdx}>
                                • {sub.route}
                                {sub.date
                                  ? ` (${formatShortVoucherDate(sub.date)})`
                                  : ''}
                                {sub.note ? ` - ${sub.note}` : ''}
                              </div>
                            ))}
                          </div>
                        )}
                    </td>
                    <td className="py-0.5 px-1 border-r border-slate-300 text-center font-semibold">
                      {t.vehicle || 'Car'} ({t.numVehicles ?? 1})
                    </td>
                    <td className="py-0.5 px-1.5 border-r border-slate-300 uppercase leading-tight">
                      <div className="font-semibold text-slate-900">
                        {t.transporter || '-'}
                      </div>
                      <div className="text-[8px] text-slate-600">
                        {t.transportType || ''}
                      </div>
                    </td>
                    <td className="py-0.5 px-1.5 leading-tight">
                      {(t.driverName?.trim() || t.driverContact?.trim()) && (
                        <div className="font-bold text-[#0f2b5b]">
                          Driver: {t.driverName || '-'}{' '}
                          {t.driverContact ? `(${t.driverContact})` : ''}
                        </div>
                      )}
                      {t.transportBooked && (
                        <div className="text-[8px] font-semibold text-emerald-700">
                          Confirmed Vendor:{' '}
                          {t.confirmedVendorName?.trim() || 'Yes'}
                        </div>
                      )}
                      {t.description?.trim() && (
                        <div className="text-slate-700 uppercase">
                          {t.description}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* SECTION 5: TICKET & FLIGHT DETAILS + QR CODE */}
      <div className="dv-avoid-break mt-2">
        {hasTicketMeta && ticket && (
          <div className="mb-1.5 border border-slate-600 rounded-sm bg-slate-50 px-2.5 py-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 text-[9px]">
            <div>
              <span className="font-bold uppercase text-slate-600">
                Airline:{' '}
              </span>
              <span className="font-extrabold text-slate-950 uppercase">
                {ticket.airline || '-'}
              </span>
            </div>
            <div>
              <span className="font-bold uppercase text-slate-600">
                PNR / Ticket #:{' '}
              </span>
              <span className="font-extrabold font-mono text-[#0f2b5b] uppercase">
                {ticket.pnrOrTicketNo || '-'}
              </span>
            </div>
            <div>
              <span className="font-bold uppercase text-slate-600">
                Sector:{' '}
              </span>
              <span className="font-bold text-slate-900 uppercase">
                {ticket.sector || '-'}
              </span>
            </div>
            {ticket.passengerName?.trim() && (
              <div>
                <span className="font-bold uppercase text-slate-600">
                  Lead Pax:{' '}
                </span>
                <span className="font-bold text-slate-900">
                  {ticket.passengerName}
                  {ticket.passportNumber ? ` (${ticket.passportNumber})` : ''}
                </span>
              </div>
            )}
            {ticket.notes?.trim() && (
              <div className="w-full text-[8.5px] text-slate-700 border-t border-slate-200 pt-0.5 mt-0.5">
                <strong>Ticket Note:</strong> {ticket.notes}
              </div>
            )}
          </div>
        )}

        <div className="flex items-start gap-2">
          <div className="flex-1 grid grid-cols-2 gap-1.5">
            {/* Departure Table */}
            <div>
              <div className="bg-slate-200/80 border border-slate-600 border-b-0 text-center py-0.5 text-[9.5px] font-extrabold text-[#0f2b5b]">
                Departure (Pakistan to KSA)
              </div>
              <table className="w-full border border-slate-600 text-[8.5px]">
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
                        <td className="py-0.5 px-1 border-r border-slate-300 font-semibold uppercase leading-tight">
                          <div>{f.flightNo || '-'}</div>
                          {(f.airline || f.pnr) && (
                            <div className="text-[7px] text-slate-500 font-mono">
                              {[f.airline, f.pnr].filter(Boolean).join(' • ')}
                            </div>
                          )}
                        </td>
                        <td className="py-0.5 px-1 border-r border-slate-300 text-center uppercase">
                          {f.sector || '-'}
                        </td>
                        <td className="py-0.5 px-1 border-r border-slate-300 text-center tabular-nums">
                          {formatFlightDateTimeLabel(f.depDatetime)}
                        </td>
                        <td className="py-0.5 px-1 text-center tabular-nums">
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
              <div className="bg-slate-200/80 border border-slate-600 border-b-0 text-center py-0.5 text-[9.5px] font-extrabold text-[#0f2b5b]">
                Arrival (KSA to PAK)
              </div>
              <table className="w-full border border-slate-600 text-[8.5px]">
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
                        <td className="py-0.5 px-1 border-r border-slate-300 font-semibold uppercase leading-tight">
                          <div>{f.flightNo || '-'}</div>
                          {(f.airline || f.pnr) && (
                            <div className="text-[7px] text-slate-500 font-mono">
                              {[f.airline, f.pnr].filter(Boolean).join(' • ')}
                            </div>
                          )}
                        </td>
                        <td className="py-0.5 px-1 border-r border-slate-300 text-center uppercase">
                          {f.sector || '-'}
                        </td>
                        <td className="py-0.5 px-1 border-r border-slate-300 text-center tabular-nums">
                          {formatFlightDateTimeLabel(f.depDatetime)}
                        </td>
                        <td className="py-0.5 px-1 text-center tabular-nums">
                          {formatFlightDateTimeLabel(f.arrDatetime)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* QR Code Verification Block (Crisp High-DPI, Never Clipped) */}
          <div className="w-[86px] shrink-0 flex flex-col items-center justify-center border border-slate-400 rounded p-1 bg-white">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`Verify ${voucher.voucherNo}`}
                style={{ imageRendering: 'pixelated' }}
                className="w-[74px] h-[74px] object-contain block"
              />
            ) : (
              <div className="w-[74px] h-[74px] bg-slate-100 flex items-center justify-center text-[8px] text-slate-400">
                QR
              </div>
            )}
            <span className="text-[6px] font-extrabold uppercase tracking-wider text-slate-700 mt-0.5 whitespace-nowrap">
              SCAN TO VERIFY
            </span>
          </div>
        </div>
      </div>

      {/* OPTIONAL CUSTOMER RATE SUMMARY (ONLY IF ENABLED) */}
      {voucher.showRatesOnDocument && totalCustomerPKR > 0 && (
        <div className="dv-avoid-break mt-2 border border-slate-600 rounded-sm overflow-hidden">
          <div className="bg-slate-200/80 border-b border-slate-600 px-2.5 py-0.5 flex items-center justify-between text-[9.5px] font-extrabold uppercase tracking-wider text-slate-900">
            <span>Package Charges & Rate Summary (Rate • ROE • Total)</span>
            <span className="text-[#0f2b5b] tabular-nums">
              Grand Total: PKR {totalCustomerPKR.toLocaleString()}
            </span>
          </div>
          <div className="px-2.5 py-1 bg-white grid grid-cols-4 gap-2 text-[8.5px] tabular-nums">
            <div>
              <span className="text-slate-500 font-semibold">Hotel: </span>
              <strong className="text-slate-900">
                PKR {serviceTotals.hotelCustomer.toLocaleString()}
              </strong>
            </div>
            <div>
              <span className="text-slate-500 font-semibold">Visa: </span>
              <strong className="text-slate-900">
                PKR {serviceTotals.visaCustomer.toLocaleString()}
              </strong>
              {Number(visa?.customerRate) > 0 && (
                <span className="text-slate-500 ml-1">
                  ({Number(visa?.customerRate)}×{Number(visa?.roe) || currMult})
                </span>
              )}
            </div>
            <div>
              <span className="text-slate-500 font-semibold">Transport: </span>
              <strong className="text-slate-900">
                PKR {serviceTotals.transportCustomer.toLocaleString()}
              </strong>
            </div>
            <div className="text-right">
              <span className="text-slate-500 font-semibold">Ticket: </span>
              <strong className="text-slate-900">
                PKR {serviceTotals.ticketCustomer.toLocaleString()}
              </strong>
              {Number(ticket?.customerRate) > 0 && (
                <span className="text-slate-500 ml-1">
                  ({Number(ticket?.customerRate)}×{Number(ticket?.roe) || currMult})
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SPECIAL INSTRUCTIONS */}
      {voucher.specialInstructions?.trim() && (
        <div className="dv-avoid-break mt-2">
          <span className="text-[10px] font-extrabold italic text-[#0f2b5b]">
            Special Instructions:
          </span>
          <p className="mt-0.5 text-[9.5px] text-slate-800 whitespace-pre-line leading-snug bg-slate-50 border border-slate-200 rounded px-2 py-1">
            {voucher.specialInstructions}
          </p>
        </div>
      )}

      {/* URDU TERMS & INSTRUCTIONS SECTION */}
      {termsToRender.length > 0 && (
        <div className="dv-avoid-break mt-2.5 pt-2 border-t border-slate-300">
          <ul
            dir="rtl"
            className="font-urdu text-[10px] text-slate-900 space-y-0.5 pr-1.5"
          >
            {termsToRender.map((line, idx) => (
              <li
                key={idx}
                className="flex items-start gap-1.5 leading-[1.85]"
              >
                <span className="font-bold text-slate-700 shrink-0">-</span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default DetailedVoucherDocument;
