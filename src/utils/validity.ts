import type { ValidityEvaluation } from '../types';

export const MIN_ELIGIBLE_MONTHS = 6;
export const LONG_VALIDITY_MONTHS = 12;

export function parseLocalDate(dateStr: string): Date | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return null;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const parsed = new Date(y, m - 1, d);
  if (
    parsed.getFullYear() !== y ||
    parsed.getMonth() !== m - 1 ||
    parsed.getDate() !== d
  ) {
    return null;
  }
  return parsed;
}

export function getTodayLocal(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function addMonthsIso(months: number): string {
  const base = getTodayLocal();
  const target = new Date(base.getFullYear(), base.getMonth() + months, base.getDate());
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const d = String(target.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMinEligibleDateIso(): string {
  return addMonthsIso(MIN_ELIGIBLE_MONTHS);
}

/**
 * Evaluates medicine expiry strictly against today's local date.
 * - < 6 full calendar months remaining: rejected (ineligible)
 * - 6 to < 12 months remaining: standard validity (eligible)
 * - >= 12 months remaining: long validity (preferred for hospital/bulk transfer)
 */
export function evaluateExpiry(expiryDateStr: string, referenceDate?: Date): ValidityEvaluation {
  const expiry = parseLocalDate(expiryDateStr);
  if (!expiry) {
    return {
      tier: 'rejected',
      daysRemaining: 0,
      monthsRemaining: 0,
      label: 'Invalid date',
      shortLabel: 'Invalid date',
      eligible: false,
      reason: 'Enter a valid expiration date printed on the manufacturer packaging.',
    };
  }

  const today = referenceDate
    ? new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate())
    : getTodayLocal();

  const msPerDay = 1000 * 60 * 60 * 24;
  const daysRemaining = Math.round((expiry.getTime() - today.getTime()) / msPerDay);

  if (daysRemaining <= 0) {
    return {
      tier: 'rejected',
      daysRemaining,
      monthsRemaining: 0,
      label: 'Expired — Ineligible',
      shortLabel: 'Expired',
      eligible: false,
      reason: 'Expired medicines cannot be listed or donated under any circumstances.',
    };
  }

  const sixMonthCutoff = new Date(today.getFullYear(), today.getMonth() + 6, today.getDate());
  const twelveMonthCutoff = new Date(today.getFullYear(), today.getMonth() + 12, today.getDate());
  const approxMonths = Math.max(0, Math.round((daysRemaining / 30.4375) * 10) / 10);
  const wholeMonths = Math.floor(daysRemaining / 30.4375);

  if (expiry < sixMonthCutoff) {
    return {
      tier: 'rejected',
      daysRemaining,
      monthsRemaining: approxMonths,
      label: `${approxMonths.toFixed(1)} months left — Below 6-month minimum`,
      shortLabel: `${approxMonths.toFixed(1)} mo left`,
      eligible: false,
      reason:
        'Only sealed medicines with at least 6 full months remaining before expiration are eligible for listing.',
    };
  }

  if (expiry >= twelveMonthCutoff) {
    return {
      tier: 'long',
      daysRemaining,
      monthsRemaining: approxMonths,
      label: `${wholeMonths} months remaining — Long Validity`,
      shortLabel: `${wholeMonths} mo remaining`,
      eligible: true,
      reason:
        'Meets the preferred 12+ month threshold for hospital pharmacies, clinics, and bulk redistribution.',
    };
  }

  return {
    tier: 'standard',
    daysRemaining,
    monthsRemaining: approxMonths,
    label: `${wholeMonths} months remaining — Standard Validity`,
    shortLabel: `${wholeMonths} mo remaining`,
    eligible: true,
    reason:
      'Meets the 6-month minimum rule. Best suited for rapid clinic dispatch or immediate patient courses.',
  };
}

export function formatExpiryDisplay(dateStr: string): string {
  const parsed = parseLocalDate(dateStr);
  if (!parsed) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
  });
}

export function formatFullDate(dateStr: string): string {
  const parsed = parseLocalDate(dateStr);
  if (!parsed) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
