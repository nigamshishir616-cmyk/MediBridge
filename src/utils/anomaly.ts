import type { AnomalyLevel, DonationRequest, MedicineListing } from '../types';
import { evaluateExpiry } from './validity';

export const CONTROLLED_SUBSTANCE_KEYWORDS = [
  'morphine',
  'oxycodone',
  'hydrocodone',
  'fentanyl',
  'tramadol',
  'codeine',
  'methadone',
  'alprazolam',
  'xanax',
  'diazepam',
  'valium',
  'lorazepam',
  'ativan',
  'clonazepam',
  'zolpidem',
  'ambien',
  'adderall',
  'amphetamine',
  'methylphenidate',
  'ritalin',
  'ketamine',
  'buprenorphine',
  'opioid',
  'narcotic',
];

export interface AnomalyReport {
  level: AnomalyLevel;
  flags: string[];
}

function deriveLevel(flags: string[]): AnomalyLevel {
  if (flags.length === 0) return 'clean';
  const highRiskKeywords = [
    'controlled',
    'tamper',
    'mismatch',
    'duplicate',
    'altered',
    'expired',
    'rejected',
    'missing',
    'restricted',
    'rapid',
    'excessive',
  ];
  const hasHigh = flags.some((f) =>
    highRiskKeywords.some((kw) => f.toLowerCase().includes(kw))
  );
  return hasHigh || flags.length >= 2 ? 'flagged' : 'watch';
}

export function detectListingAnomalies(
  listing: MedicineListing,
  allListings: MedicineListing[],
  ocrTamperSignals: string[] = []
): AnomalyReport {
  const flags: string[] = [...(listing.anomalyFlags ?? [])];

  // Controlled substance screening
  const searchable = `${listing.name} ${listing.genericName} ${listing.salts ?? ''}`.toLowerCase();
  const matchedControlled = CONTROLLED_SUBSTANCE_KEYWORDS.find((kw) =>
    searchable.includes(kw)
  );
  if (matchedControlled) {
    flags.push(`Controlled substance keyword detected ("${matchedControlled}")`);
  }

  // Duplicate lot screening
  const duplicates = allListings.filter(
    (other) =>
      other.id !== listing.id &&
      other.lotNumber.toLowerCase() === listing.lotNumber.toLowerCase() &&
      other.lotNumber.trim().length > 2
  );
  if (duplicates.length > 0) {
    flags.push(`Duplicate lot number ${listing.lotNumber} appears in ${duplicates.length + 1} listings`);
  }

  // Excessive bulk volume for non-institutional individual
  if (listing.donorType === 'Individual' && listing.quantityAvailable > 2000) {
    flags.push(`Unusually high individual quantity (${listing.quantityAvailable} ${listing.unitLabel})`);
  }

  // OCR extracted date altered manually
  if (
    listing.ocrScanned &&
    listing.ocrExtractedExpiry &&
    listing.ocrExtractedExpiry !== listing.expiryDate
  ) {
    flags.push(
      `OCR expiry mismatch: label scanned ${listing.ocrExtractedExpiry}, entered ${listing.expiryDate}`
    );
  }

  // OCR tamper signals
  for (const sig of ocrTamperSignals) {
    flags.push(`Packaging tamper signal: ${sig}`);
  }

  // High-velocity donor check (5+ listings within 24 hours)
  if (listing.donorUid) {
    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
    const recentByDonor = allListings.filter(
      (other) =>
        other.donorUid === listing.donorUid &&
        new Date(other.createdAt).getTime() >= dayAgo
    );
    if (recentByDonor.length >= 7) {
      flags.push(`High listing velocity: ${recentByDonor.length} lots posted within 24 hours`);
    }
  }

  const deduped = Array.from(new Set(flags)).slice(0, 8);
  return {
    level: deriveLevel(deduped),
    flags: deduped,
  };
}

export function detectRequestAnomalies(
  request: DonationRequest,
  listing: MedicineListing | undefined,
  allRequests: DonationRequest[]
): AnomalyReport {
  const flags: string[] = [...(request.anomalyFlags ?? [])];

  // Missing facility ID for institutional request
  if (
    request.recipientType !== 'Individual in Need' &&
    !request.organizationId.trim()
  ) {
    flags.push(`Missing facility registration ID for ${request.recipientType}`);
  }

  // Institutional restriction violation
  if (
    listing?.preferredRecipient === 'Hospitals & Clinics Only' &&
    request.recipientType === 'Individual in Need'
  ) {
    flags.push('Individual requesting a Hospitals & Clinics Only lot');
  }

  // Unusually large share requested by an individual
  if (
    listing &&
    request.recipientType === 'Individual in Need' &&
    listing.quantityPurchased >= 200 &&
    request.quantityRequested >= Math.round(listing.quantityPurchased * 0.8)
  ) {
    flags.push(
      `Large portion requested (${request.quantityRequested} ${request.unitLabel}) by individual`
    );
  }

  // Prescription verification flags
  if (request.rxVerificationStatus === 'Flagged') {
    flags.push('AI prescription check rejected or flagged a mismatch');
  } else if (request.rxVerificationStatus === 'Needs Review') {
    flags.push('Prescription requires manual pharmacist verification');
  } else if (
    listing?.prescriptionRequired &&
    (!request.rxVerificationStatus || request.rxVerificationStatus === 'Not Provided')
  ) {
    flags.push('Prescription-required medicine requested without uploaded Rx');
  }

  // Rapid repeat requesting (abuse / hoarding signal)
  if (request.requesterUid) {
    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
    const recentByRequester = allRequests.filter(
      (r) =>
        r.requesterUid === request.requesterUid &&
        new Date(r.createdAt).getTime() >= dayAgo
    );
    if (recentByRequester.length >= 3) {
      flags.push(`Rapid repeat requests: ${recentByRequester.length} submissions in 24 hours`);
    }
  }

  const deduped = Array.from(new Set(flags)).slice(0, 8);
  return {
    level: deriveLevel(deduped),
    flags: deduped,
  };
}

/**
 * Computes First Expire First Out (FEFO) priority rank among all active eligible listings.
 * Rank 1 = valid lot expiring soonest (>= 6 months) that should be dispensed first.
 */
export function computeFefoRanks(listings: MedicineListing[]): Map<string, number> {
  const active = listings
    .filter((item) => item.status === 'Available' && item.quantityAvailable > 0)
    .map((item) => ({
      id: item.id,
      days: evaluateExpiry(item.expiryDate).daysRemaining,
    }))
    .filter((entry) => entry.days > 0)
    .sort((a, b) => a.days - b.days);

  const ranks = new Map<string, number>();
  active.forEach((entry, idx) => {
    ranks.set(entry.id, idx + 1);
  });
  return ranks;
}
