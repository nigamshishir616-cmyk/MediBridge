import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, ChevronDown, X } from 'lucide-react';
import { addMonthsIso, evaluateExpiry, formatFullDate, getMinEligibleDateIso } from '../utils/validity';

interface GuidelinesViewProps {
  onNavigateDonate: () => void;
}

const FAQ_ITEMS = [
  {
    q: 'Why does MediBridge require at least 6 months of validity?',
    a: 'Hospital pharmacies and community clinics need lead time to inspect factory seals, log lot numbers, match prescriptions, and dispense complete treatment courses before expiration.',
  },
  {
    q: 'How does First Expire First Out (FEFO) dispensing work?',
    a: 'Every eligible lot (6+ months left) is ranked automatically so the medicine expiring soonest appears first in the Browse queue and FEFO Lots table. Valid shorter-dated lots get used before longer-dated reserves.',
  },
  {
    q: 'What do the AI OCR scans check?',
    a: 'The packaging scanner reads medicine brand names, active salts, strength, dosage form, lot numbers, manufacturer expiry dates, controlled substance risks, and visible packaging tamper signals. The prescription scanner compares an uploaded Rx photo against the requested drug and strength.',
  },
  {
    q: 'How are anomalies and abuse flagged?',
    a: 'Both automated rules and on-demand AI audits watch for duplicate batch/lot entries, OCR expiry date mismatches, controlled substance keywords, missing facility IDs on institutional requests, and mismatched prescriptions.',
  },
];

export const GuidelinesView: React.FC<GuidelinesViewProps> = ({ onNavigateDonate }) => {
  const [checkDate, setCheckDate] = useState<string>(addMonthsIso(9));
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const evaluation = useMemo(() => evaluateExpiry(checkDate), [checkDate]);
  const minCutoff = useMemo(() => getMinEligibleDateIso(), []);
  const yearCutoff = useMemo(() => addMonthsIso(12), []);

  const approxMonths = useMemo(
    () => Math.max(0, Math.min(36, Math.round(evaluation.daysRemaining / 30.44))),
    [evaluation.daysRemaining]
  );

  const markerPercent = useMemo(
    () => Math.max(2, Math.min(98, (approxMonths / 36) * 100)),
    [approxMonths]
  );

  return (
    <section className="max-w-[1000px] mx-auto px-5 sm:px-8 py-10 lg:py-14 space-y-14">
      <div className="max-w-2xl">
        <p className="text-xs font-medium text-[#0F5C4D]">
          Safety Standards & Shelf-Life Policy
        </p>
        <h1 className="mt-2 font-display text-3xl sm:text-4xl font-medium text-[#0F1B24] leading-tight">
          Why we require at least 6 months of validity
        </h1>
        <p className="mt-4 text-base text-[#465764] leading-relaxed">
          Community clinics and hospital pharmacies need enough lead time to verify packaging seals, log lot numbers, match prescriptions, and safely dispense full treatment courses before a medicine reaches expiration.
        </p>
      </div>

      {/* Interactive Eligibility Quick-Check */}
      <div className="bg-white border border-[#E0E6EA] rounded-2xl p-6 sm:p-8 shadow-[0_2px_12px_rgba(15,27,36,0.04)] space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-medium text-[#0F1B24]">
              Interactive shelf-life simulator
            </h2>
            <p className="mt-1 text-sm text-[#667785]">
              Drag the slider or pick a printed expiry date to test eligibility and FEFO tiering live.
            </p>
          </div>
          <span className="font-mono text-2xl font-medium text-[#0F1B24] tabular-nums shrink-0">
            {approxMonths} mo
          </span>
        </div>

        {/* Live 3-zone validity bar */}
        <div className="space-y-2.5">
          <div className="relative h-3 w-full rounded-full overflow-hidden flex bg-[#EDF1F3]">
            <div className="h-full bg-[#991B1B]/25" style={{ width: '16.66%' }} />
            <div className="h-full bg-[#92400E]/25" style={{ width: '16.67%' }} />
            <div className="h-full bg-[#0F5C4D]/25" style={{ width: '66.67%' }} />
            <div
              aria-hidden="true"
              className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full border-2 border-white shadow transition-all duration-200 ${
                evaluation.tier === 'long'
                  ? 'bg-[#0F5C4D]'
                  : evaluation.tier === 'standard'
                    ? 'bg-[#92400E]'
                    : 'bg-[#991B1B]'
              }`}
              style={{ left: `${markerPercent}%` }}
            />
          </div>
          <input
            type="range"
            min={1}
            max={36}
            step={1}
            aria-label="Months remaining until expiration"
            value={Math.max(1, Math.min(36, approxMonths || 1))}
            onChange={(e) => setCheckDate(addMonthsIso(Number(e.target.value)))}
            className="medibridge-slider w-full"
          />
          <div className="flex justify-between text-[11px] font-mono text-[#667785] tabular-nums">
            <span>1 mo</span>
            <span className="text-[#991B1B]">6 mo min</span>
            <span className="text-[#92400E]">12 mo preferred</span>
            <span>36 mo</span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <input
            type="date"
            aria-label="Expiration date to check"
            value={checkDate}
            onChange={(e) => setCheckDate(e.target.value)}
            className="w-full sm:w-52 px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
          />
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[#667785]">Jump to:</span>
            {[3, 6, 9, 12, 18, 24].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setCheckDate(addMonthsIso(m))}
                className={`tap-feedback min-h-[36px] px-3 py-1 rounded-sm cursor-pointer font-mono tabular-nums ${
                  approxMonths === m
                    ? 'bg-[#0F5C4D] text-white'
                    : 'bg-[#EDF1F3] hover:bg-[#E0E6EA] text-[#0F1B24]'
                }`}
              >
                {m} mo
              </button>
            ))}
          </div>
        </div>

        <div
          role="status"
          aria-live="polite"
          className={`rounded-md p-4 border flex items-start gap-3 transition-colors duration-200 ${
            evaluation.tier === 'long'
              ? 'bg-[#E8F2EF] border-[#0F5C4D]/25'
              : evaluation.tier === 'standard'
                ? 'bg-[#FEF6E7] border-[#92400E]/25'
                : 'bg-[#FDECEC] border-[#991B1B]/25'
          }`}
        >
          {evaluation.eligible ? (
            <CheckCircle2
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                evaluation.tier === 'long' ? 'text-[#0F5C4D]' : 'text-[#92400E]'
              }`}
            />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-[#991B1B]" />
          )}
          <div className="space-y-1">
            <p
              className={`text-sm font-semibold ${
                evaluation.tier === 'long'
                  ? 'text-[#0F5C4D]'
                  : evaluation.tier === 'standard'
                    ? 'text-[#92400E]'
                    : 'text-[#991B1B]'
              }`}
            >
              {evaluation.label}
            </p>
            <p className="text-xs text-[#465764] leading-relaxed">{evaluation.reason}</p>
            <p className="text-xs font-mono text-[#667785] tabular-nums">
              {evaluation.daysRemaining > 0
                ? `${evaluation.daysRemaining} calendar days remaining · `
                : ''}
              6-mo cutoff: {formatFullDate(minCutoff)} · 12-mo target: {formatFullDate(yearCutoff)}
            </p>
          </div>
        </div>
      </div>

      {/* Clickable Validity Tiers */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 border-t border-[#E0E6EA] pt-10">
        {[
          {
            tier: 'long',
            months: 18,
            kicker: 'Preferred Tier',
            title: '12+ Months Remaining',
            body: 'Ideal for public hospitals, rural health centers, and chronic-care inventories requiring long-term stock rotation.',
            accent: 'text-[#0F5C4D]',
            activeBorder: 'border-[#0F5C4D] bg-[#E8F2EF]/40',
          },
          {
            tier: 'standard',
            months: 9,
            kicker: 'Standard FEFO Tier',
            title: '6 to 11 Months Remaining',
            body: 'Prioritized first under FEFO and directed to high-turnover outpatient clinics, acute relief drives, and immediate patient courses.',
            accent: 'text-[#92400E]',
            activeBorder: 'border-[#92400E] bg-[#FEF6E7]/50',
          },
          {
            tier: 'rejected',
            months: 3,
            kicker: 'Blocked Automatically',
            title: 'Under 6 Months Remaining',
            body: 'Rejected by the donation form. Please dispose of short-dated or expired medications safely at a licensed pharmacy take-back kiosk.',
            accent: 'text-[#991B1B]',
            activeBorder: 'border-[#991B1B] bg-[#FDECEC]/50',
          },
        ].map((item) => {
          const isCurrent = evaluation.tier === item.tier;
          return (
            <button
              key={item.tier}
              type="button"
              onClick={() => setCheckDate(addMonthsIso(item.months))}
              className={`fast-tap text-left p-5 rounded-2xl border space-y-2 shadow-[0_2px_8px_rgba(15,27,36,0.03)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C4D] ${
                isCurrent
                  ? item.activeBorder
                  : 'bg-white border-[#E0E6EA] hover:border-[#C9D3D9] hover:shadow-[0_8px_20px_rgba(15,27,36,0.07)]'
              }`}
            >
              <p className={`text-xs font-semibold ${item.accent}`}>{item.kicker}</p>
              <h3 className="font-display text-xl font-medium text-[#0F1B24]">{item.title}</h3>
              <p className="text-sm text-[#465764] leading-relaxed">{item.body}</p>
              <p className="pt-1 text-xs font-medium text-[#0F5C4D]">
                {isCurrent ? 'Selected in simulator' : `Simulate ${item.months} months →`}
              </p>
            </button>
          );
        })}
      </div>

      {/* Accepted vs Not Accepted */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 border-t border-[#E0E6EA] pt-10">
        <div className="bg-white border border-[#E0E6EA] rounded-2xl p-6 sm:p-7 shadow-[0_2px_8px_rgba(15,27,36,0.03)] space-y-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[#E8F2EF] text-[#0F5C4D]">
              <CheckCircle2 className="w-5 h-5" strokeWidth={1.9} />
            </span>
            <h2 className="font-display text-2xl font-medium text-[#0F1B24]">
              Accepted for listing
            </h2>
          </div>
          <ul className="space-y-3 text-sm text-[#465764]">
            {[
              'Intact, factory-sealed blister strips from partially used bulk cartons',
              'Unopened bottles with unbroken tamper-evident foil or ring seals',
              'Legible manufacturer label, generic name, strength, lot number, and expiry date',
              'Medicines stored continuously within label temperature guidelines',
              'Over-the-counter recovery aids, diagnostic test strips, and non-controlled prescriptions',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#0F5C4D] shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="bg-white border border-[#E0E6EA] rounded-2xl p-6 sm:p-7 shadow-[0_2px_8px_rgba(15,27,36,0.03)] space-y-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[#FDECEC] text-[#991B1B]">
              <X className="w-5 h-5" strokeWidth={2} />
            </span>
            <h2 className="font-display text-2xl font-medium text-[#0F1B24]">
              Not accepted
            </h2>
          </div>
          <ul className="space-y-3 text-sm text-[#465764]">
            {[
              'Any medicine expiring in fewer than 6 full calendar months',
              'Loose pills, cut/punctured blister pockets, or opened syrup bottles',
              'Controlled substances, narcotics, opioids, or sedatives',
              'Refrigerated biologics or vaccines without verified cold-chain logs',
              'Recalled batches, compounded preparations, or unlabeled containers',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <X className="w-4 h-4 text-[#991B1B] shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Interactive FAQ Accordion */}
      <div className="border-t border-[#E0E6EA] pt-10 space-y-4">
        <h2 className="font-display text-2xl font-medium text-[#0F1B24]">
          Common questions
        </h2>
        <div className="bg-white border border-[#E0E6EA] rounded-2xl shadow-[0_2px_8px_rgba(15,27,36,0.03)] divide-y divide-[#EDF1F3] overflow-hidden">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full min-h-[52px] px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-[#F7F8F9] transition-colors cursor-pointer"
                >
                  <span className="text-sm font-medium text-[#0F1B24]">{item.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#667785] shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-[#0F5C4D]' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="view-enter px-5 pb-5 text-sm text-[#465764] leading-relaxed">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Medical Verification Notice & CTA */}
      <div className="border-t border-[#E0E6EA] pt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <p className="text-xs text-[#667785] max-w-xl leading-relaxed">
          Verification notice: MediBridge uses OCR packaging scans, AI prescription checks, FEFO priority ordering, and anomaly screening to assist donors and receiving facilities. It does not substitute for licensed pharmacist inspection, local drug redistribution regulations, or clinical judgment prior to dispensing.
        </p>
        <button
          type="button"
          onClick={onNavigateDonate}
          className="fast-tap min-h-[46px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463B] rounded-xl shadow-[0_4px_14px_rgba(15,92,77,0.22)] whitespace-nowrap shrink-0 cursor-pointer"
        >
          List Eligible Medicine
        </button>
      </div>
    </section>
  );
};
