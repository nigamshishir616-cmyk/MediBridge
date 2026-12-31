import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  FileCheck2,
  Loader2,
  Minus,
  PackageCheck,
  Plus,
  Upload,
  X,
} from 'lucide-react';
import type {
  DonationRequest,
  HandoffMethod,
  MedicineListing,
  RecipientType,
  RequestUrgency,
  RxVerificationResult,
  RxVerificationStatus,
} from '../types';
import {
  compressImageForOcr,
  isSupportedOcrFile,
  OCR_ACCEPT_ATTRIBUTE,
} from '../utils/imageCompress';
import { detectListingAnomalies } from '../utils/anomaly';
import { postJson } from '../utils/apiClient';
import { generatePickupCode } from '../utils/firestoreService';
import { evaluateExpiry, formatFullDate } from '../utils/validity';

interface MedicineDrawerProps {
  listing: MedicineListing | null;
  allListings: MedicineListing[];
  fefoRank?: number;
  isSignedIn: boolean;
  onSignIn: () => void;
  onClose: () => void;
  onSubmitRequest: (
    request: Omit<DonationRequest, 'id' | 'status' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onViewRequests: () => void;
}

const RECIPIENT_TYPES: RecipientType[] = [
  'Hospital',
  'Community Clinic',
  'Health NGO',
  'Individual in Need',
];

const URGENCY_OPTIONS: RequestUrgency[] = ['Routine', 'Urgent', 'Critical'];

const DEFAULT_HANDOFF_OPTIONS: HandoffMethod[] = [
  'Hospital Pickup',
  'Donor Drop-off',
];

const PICKUP_SLOTS = [
  'Morning (9:00 AM – 12:00 PM)',
  'Afternoon (12:00 PM – 4:00 PM)',
  'Evening (4:00 PM – 7:00 PM)',
];

function getTomorrowIso(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return date.toISOString().slice(0, 10);
}

export const MedicineDrawer: React.FC<MedicineDrawerProps> = ({
  listing,
  allListings,
  fefoRank,
  isSignedIn,
  onSignIn,
  onClose,
  onSubmitRequest,
  onViewRequests,
}) => {
  const rxInputRef = useRef<HTMLInputElement>(null);
  const rxCameraRef = useRef<HTMLInputElement>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [quantityRequested, setQuantityRequested] = useState<number>(1);
  const [recipientName, setRecipientName] = useState('');
  const [recipientType, setRecipientType] = useState<RecipientType>('Community Clinic');
  const [organizationId, setOrganizationId] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [urgency, setUrgency] = useState<RequestUrgency>('Routine');
  const [handoffMethod, setHandoffMethod] = useState<HandoffMethod>('Hospital Pickup');
  const [preferredPickupDate, setPreferredPickupDate] = useState<string>(getTomorrowIso);
  const [preferredPickupSlot, setPreferredPickupSlot] = useState<string>(PICKUP_SLOTS[0]);
  const [pickupLocationNote, setPickupLocationNote] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submittedPickupCode, setSubmittedPickupCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // AI Prescription OCR Verification state
  const [rxPreview, setRxPreview] = useState<string | null>(null);
  const [rxVerifying, setRxVerifying] = useState(false);
  const [rxError, setRxError] = useState('');
  const [rxResult, setRxResult] = useState<RxVerificationResult | null>(null);
  const [copiedLot, setCopiedLot] = useState(false);
  const [rxZoomed, setRxZoomed] = useState(false);

  useEffect(() => {
    if (!listing) return;
    setImgFailed(false);
    const defaultQty = Math.min(
      listing.quantityAvailable,
      Math.max(1, Math.round(listing.quantityAvailable / 2))
    );
    setQuantityRequested(listing.quantityAvailable > 0 ? defaultQty : 0);
    setRecipientType(
      listing.preferredRecipient === 'Hospitals & Clinics Only'
        ? 'Hospital'
        : listing.preferredRecipient === 'NGOs & Relief Programs'
          ? 'Health NGO'
          : 'Community Clinic'
    );
    setRecipientName('');
    setOrganizationId('');
    setContactInfo('');
    setUrgency('Routine');
    setHandoffMethod(
      listing.handoffOptions?.length ? listing.handoffOptions[0] : 'Hospital Pickup'
    );
    setPreferredPickupDate(getTomorrowIso());
    setPreferredPickupSlot(PICKUP_SLOTS[0]);
    setPickupLocationNote('');
    setReason('');
    setError('');
    setSubmitted(false);
    setSubmittedPickupCode('');
    setRxPreview(null);
    setRxVerifying(false);
    setRxError('');
    setRxResult(null);
    setCopiedLot(false);
    setRxZoomed(false);
  }, [listing]);

  useEffect(() => {
    if (!listing) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.body.style.overflow = '';
    };
  }, [listing, onClose]);

  if (!listing) return null;

  const validity = evaluateExpiry(listing.expiryDate);
  const listingAnomalies = detectListingAnomalies(listing, allListings);
  const canRequest = listing.status === 'Available' && listing.quantityAvailable > 0;
  const isInstitution = recipientType !== 'Individual in Need';
  const availableHandoffOptions: HandoffMethod[] =
    listing.handoffOptions && listing.handoffOptions.length > 0
      ? listing.handoffOptions
      : DEFAULT_HANDOFF_OPTIONS;

  const handleRxUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isSupportedOcrFile(file)) {
      setRxError(
        'Please upload a prescription photo (JPG, PNG, WebP, HEIC, AVIF, BMP, TIFF, GIF) or PDF under 20 MB.'
      );
      if (rxInputRef.current) rxInputRef.current.value = '';
      if (rxCameraRef.current) rxCameraRef.current.value = '';
      return;
    }
    setRxError('');
    setRxResult(null);
    setRxPreview(null);
    setRxZoomed(false);
    setRxVerifying(true);

    try {
      const prepared = await compressImageForOcr(file);
      setRxPreview(prepared.previewUrl);

      const payload = await postJson<RxVerificationResult>('/api/verify-rx', {
        base64: prepared.base64,
        mimeType: prepared.mimeType,
        requestedMedicineName: listing.name,
        requestedGenericName: listing.salts || listing.genericName,
        requestedStrength: listing.strength,
      });
      if (payload.normalizedPreviewUrl) {
        setRxPreview(payload.normalizedPreviewUrl);
      }
      setRxResult(payload);
    } catch (err) {
      setRxPreview(null);
      setRxError(err instanceof Error ? err.message : 'Unable to verify prescription.');
    } finally {
      setRxVerifying(false);
      if (rxInputRef.current) rxInputRef.current.value = '';
      if (rxCameraRef.current) rxCameraRef.current.value = '';
    }
  };

  const deriveRxStatus = (): RxVerificationStatus => {
    if (!listing.prescriptionRequired && !rxResult) return 'Not Required';
    if (!rxResult) return 'Not Provided';
    if (rxResult.verdict === 'Match Verified') return 'Verified';
    if (rxResult.verdict === 'Rejected / Mismatch') return 'Flagged';
    return 'Needs Review';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!isSignedIn) {
      setError('Enable your local profile to submit a donation request.');
      return;
    }
    if (!recipientName.trim() || recipientName.trim().length < 2) {
      setError('Enter the recipient or organization name (at least 2 characters).');
      return;
    }
    if (!contactInfo.trim() || contactInfo.trim().length < 4) {
      setError('Enter a valid contact email or phone number for pickup coordination.');
      return;
    }
    if (quantityRequested < 1 || quantityRequested > listing.quantityAvailable) {
      setError(
        `Requested amount must be between 1 and ${listing.quantityAvailable} ${listing.unitLabel}.`
      );
      return;
    }
    if (
      listing.preferredRecipient === 'Hospitals & Clinics Only' &&
      recipientType === 'Individual in Need'
    ) {
      setError(
        'This donor has restricted this lot to Hospitals, Clinics, or verified medical facilities.'
      );
      return;
    }
    if (!reason.trim() || reason.trim().length < 5) {
      setError(
        'Add a short note (at least 5 characters) explaining the medical need or distribution plan.'
      );
      return;
    }

    const rxStatus = deriveRxStatus();
    const anomalyFlags: string[] = [...(rxResult?.anomalyFlags ?? [])];
    if (rxStatus === 'Flagged') {
      anomalyFlags.push('AI prescription verification flagged a mismatch');
    } else if (listing.prescriptionRequired && rxStatus === 'Not Provided') {
      anomalyFlags.push('Prescription-required medicine requested without uploaded Rx');
    }
    if (isInstitution && !organizationId.trim()) {
      anomalyFlags.push(`Missing facility registration ID for ${recipientType}`);
    }

    const anomalyLevel =
      rxStatus === 'Flagged' || anomalyFlags.length >= 2
        ? 'flagged'
        : anomalyFlags.length === 1
          ? 'watch'
          : 'clean';

    const pickupCode = generatePickupCode();
    setSubmitting(true);
    try {
      await onSubmitRequest({
        listingId: listing.id,
        listingName: listing.name,
        listingStrength: listing.strength,
        unitLabel: listing.unitLabel,
        quantityRequested,
        recipientName: recipientName.trim(),
        recipientType,
        organizationId: organizationId.trim(),
        contactInfo: contactInfo.trim(),
        urgency,
        reason: reason.trim(),
        handoffMethod,
        preferredPickupDate: preferredPickupDate || undefined,
        preferredPickupSlot: preferredPickupSlot || undefined,
        pickupLocationNote: pickupLocationNote.trim() || undefined,
        pickupCode,
        rxVerificationStatus: rxStatus,
        rxSummary: rxResult?.explanation
          ? rxResult.explanation.slice(0, 480)
          : rxStatus === 'Not Provided'
            ? 'No prescription uploaded; donor or pharmacist must verify at pickup.'
            : undefined,
        anomalyLevel,
        anomalyFlags: anomalyFlags.slice(0, 8),
      });
      setSubmittedPickupCode(pickupCode);
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  const remainingAfterClaim = Math.max(0, listing.quantityAvailable - (quantityRequested || 0));
  const claimPercent =
    listing.quantityAvailable > 0
      ? Math.round((Math.min(quantityRequested || 0, listing.quantityAvailable) / listing.quantityAvailable) * 100)
      : 0;

  const handleCopyLot = () => {
    navigator.clipboard?.writeText(listing.lotNumber).catch(() => {});
    setCopiedLot(true);
    window.setTimeout(() => setCopiedLot(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-title"
    >
      <div
        className="backdrop-fade absolute inset-0 bg-[#0F1B24]/40 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="sheet-enter relative z-10 w-full md:max-w-xl bg-white max-h-[92dvh] md:max-h-none md:h-full rounded-t-2xl md:rounded-none overflow-y-auto shadow-2xl flex flex-col">
        {/* Mobile sheet drag handle indicator */}
        <div className="md:hidden pt-2.5 flex justify-center shrink-0" aria-hidden="true">
          <div className="w-10 h-1 rounded-full bg-[#C9D3D9]" />
        </div>
        <div className="sticky top-0 z-20 flex items-center justify-between gap-3 px-5 sm:px-6 py-3.5 md:py-4 bg-white/95 backdrop-blur-sm border-b border-[#E0E6EA]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-medium text-[#667785] truncate">
              {fefoRank !== undefined ? `FEFO #${fefoRank} · ` : ''}
              {listing.category} · Lot {listing.lotNumber}
            </span>
            <button
              type="button"
              onClick={handleCopyLot}
              aria-label="Copy lot number"
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0F5C4D] hover:bg-[#E8F2EF] rounded transition-colors cursor-pointer shrink-0"
            >
              {copiedLot ? (
                <>
                  <Check className="w-3 h-3" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  Copy
                </>
              )}
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close detail panel"
            className="inline-flex items-center justify-center w-11 h-11 md:w-9 md:h-9 rounded-md text-[#465764] hover:text-[#0F1B24] hover:bg-[#EDF1F3] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-8 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] space-y-8">
          {/* Header media & title */}
          <div>
            <div className="aspect-[16/9] w-full rounded-lg overflow-hidden bg-[#EDF1F3] mb-6">
              {listing.imageUrl && !imgFailed ? (
                <img
                  src={listing.imageUrl}
                  alt={`${listing.name} ${listing.strength}`}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-[#0F5C4D]">
                  <PackageCheck className="w-8 h-8 mb-2" strokeWidth={1.5} />
                  <span className="font-display text-lg text-[#0F1B24]">{listing.name}</span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#667785]">
              <span
                className={
                  validity.tier === 'long'
                    ? 'text-[#0F5C4D] font-medium'
                    : 'text-[#92400E] font-medium'
                }
              >
                {validity.label}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {listing.prescriptionRequired
                  ? 'Rx verification required'
                  : 'Non-prescription / OTC'}
              </span>
              {listing.ocrScanned && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#0F5C4D] font-medium">OCR scanned</span>
                </>
              )}
            </div>

            <h2
              id="drawer-title"
              className="mt-2 font-display text-3xl font-medium text-[#0F1B24] leading-tight"
            >
              {listing.name}
            </h2>
            <p className="mt-1 font-mono text-sm text-[#465764] tabular-nums">
              {listing.salts || listing.genericName} · {listing.strength} · {listing.form}
            </p>
            <p className="mt-4 text-sm text-[#465764] leading-relaxed">{listing.notes}</p>
          </div>

          {/* Listing anomaly alerts */}
          {listingAnomalies.flags.length > 0 && (
            <div className="p-4 bg-[#FDECEC] border border-[#991B1B]/25 rounded-lg space-y-1.5">
              <p className="text-xs font-semibold text-[#991B1B] flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Anomaly & Abuse Screening Alert
              </p>
              <ul className="text-xs text-[#465764] list-disc list-inside space-y-0.5">
                {listingAnomalies.flags.map((flag, i) => (
                  <li key={i}>{flag}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Specification accession list */}
          <div className="border-t border-[#E0E6EA]">
            <dl className="divide-y divide-[#EDF1F3] text-sm">
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-[#667785]">Unused available</dt>
                <dd className="font-mono font-medium text-[#0F1B24] tabular-nums text-right">
                  {listing.quantityAvailable} of {listing.quantityPurchased} {listing.unitLabel}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-[#667785]">FEFO priority</dt>
                <dd className="font-mono text-[#0F1B24] tabular-nums text-right">
                  {fefoRank !== undefined
                    ? `Rank #${fefoRank} (${validity.daysRemaining} days left)`
                    : 'Not active'}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-[#667785]">Expiration date</dt>
                <dd className="font-mono text-[#0F1B24] tabular-nums text-right">
                  {formatFullDate(listing.expiryDate)}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-[#667785]">Lot & manufacturer</dt>
                <dd className="text-[#0F1B24] text-right">
                  <span className="font-mono tabular-nums">{listing.lotNumber}</span> ·{' '}
                  {listing.manufacturer}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-[#667785]">Original bulk purpose</dt>
                <dd className="text-[#0F1B24] text-right max-w-[60%]">
                  {listing.originalIllness}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-[#667785]">Storage condition</dt>
                <dd className="text-[#0F1B24] text-right">{listing.storage}</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-[#667785]">Pickup location & hours</dt>
                <dd className="text-[#0F1B24] text-right">
                  {listing.city} · {listing.pickupWindow}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-[#667785]">Physical handoff</dt>
                <dd className="text-[#0F1B24] text-right">
                  <span>{availableHandoffOptions.join(', ')}</span>
                  {listing.pickupAddress && (
                    <span className="block text-xs text-[#667785] mt-0.5">
                      Landmark: {listing.pickupAddress}
                    </span>
                  )}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-[#667785]">Donor</dt>
                <dd className="text-[#0F1B24] text-right">
                  {listing.donorName} ({listing.donorType})
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-[#667785]">Preferred recipient</dt>
                <dd className="text-[#0F1B24] text-right">{listing.preferredRecipient}</dd>
              </div>
            </dl>
          </div>

          {/* Packaging integrity declarations */}
          <div className="bg-[#F7F8F9] rounded-lg p-4 space-y-2">
            <p className="text-xs font-medium text-[#0F1B24]">Donor Packaging Attestations</p>
            <ul className="space-y-1.5 text-xs text-[#465764]">
              <li className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 text-[#0F5C4D] shrink-0" />
                <span>Factory-sealed blisters or unopened tamper-evident containers</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 text-[#0F5C4D] shrink-0" />
                <span>Stored continuously within labeled temperature and moisture limits</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 text-[#0F5C4D] shrink-0" />
                <span>Manufacturer expiry date and lot code clearly printed and legible</span>
              </li>
            </ul>
          </div>

          {/* Request Allocation Form */}
          <section className="pt-2 border-t border-[#E0E6EA]">
            <h3 className="font-display text-xl font-medium text-[#0F1B24]">
              Request an unused portion
            </h3>
            <p className="mt-1 text-sm text-[#667785]">
              Hospitals, clinics, NGOs, and patients may claim part or all of the remaining valid stock.
            </p>

            {submitted ? (
              <div className="mt-5 p-5 bg-[#E8F2EF] border border-[#0F5C4D]/20 rounded-lg space-y-3">
                <p className="text-sm font-semibold text-[#0F1B24]">
                  Request submitted for {quantityRequested} {listing.unitLabel}
                </p>
                <p className="text-sm text-[#465764] leading-relaxed">
                  Your request for {listing.name} has been saved under Pending Review with
                  prescription status: <strong>{deriveRxStatus()}</strong>.
                </p>
                <div className="p-3.5 bg-white border border-[#0F5C4D]/25 rounded-md space-y-1 text-xs text-[#465764]">
                  <p className="font-semibold text-[#0F1B24]">
                    Physical pickup confirmation
                  </p>
                  {submittedPickupCode && (
                    <p>
                      Pickup code:{' '}
                      <span className="font-mono font-semibold text-[#0F5C4D] tracking-wide">
                        {submittedPickupCode}
                      </span>
                    </p>
                  )}
                  <p>
                    Method: <span className="text-[#0F1B24] font-medium">{handoffMethod}</span>
                  </p>
                  {preferredPickupDate && (
                    <p>
                      Preferred slot:{' '}
                      <span className="text-[#0F1B24] font-medium">
                        {formatFullDate(preferredPickupDate)} · {preferredPickupSlot}
                      </span>
                    </p>
                  )}
                  <p className="text-[11px] text-[#667785] pt-0.5">
                    Show this code during in-person handoff once approved.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onViewRequests();
                    }}
                    className="px-4 py-2 text-sm font-medium text-white bg-[#0F5C4D] hover:bg-[#0B463B] rounded-md transition-colors cursor-pointer"
                  >
                    Open Requests
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-sm font-medium text-[#0F1B24] bg-white border border-[#C9D3D9] hover:bg-[#F7F8F9] rounded-md transition-colors cursor-pointer"
                  >
                    Continue Browsing
                  </button>
                </div>
              </div>
            ) : !isSignedIn ? (
              <div className="mt-5 p-5 bg-[#F7F8F9] border border-[#E0E6EA] rounded-lg space-y-3">
                <p className="text-sm font-medium text-[#0F1B24]">
                  Sign in required to request medicine
                </p>
                <p className="text-xs text-[#667785] leading-relaxed">
                  Your contact details are kept private and visible only to you and the donor reviewing your request.
                </p>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="px-4 py-2 text-sm font-medium text-white bg-[#0F5C4D] hover:bg-[#0B463B] rounded-md transition-colors cursor-pointer"
                >
                  Continue with Local Profile
                </button>
              </div>
            ) : !canRequest ? (
              <div className="mt-5 p-4 bg-[#EDF1F3] rounded-lg text-sm text-[#465764]">
                This lot is currently {listing.status.toLowerCase()} with no remaining units
                available for allocation.
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                <div className="p-4 bg-[#F7F8F9] border border-[#E0E6EA] rounded-lg space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <label htmlFor="req-qty" className="text-xs font-medium text-[#0F1B24]">
                      Quantity needed ({listing.unitLabel})
                    </label>
                    <span className="font-mono text-xs text-[#0F5C4D] font-medium tabular-nums">
                      {claimPercent}% of lot · {remainingAfterClaim} left after
                    </span>
                  </div>

                  <input
                    type="range"
                    min={1}
                    max={listing.quantityAvailable}
                    value={Math.max(1, Math.min(listing.quantityAvailable, quantityRequested || 1))}
                    onChange={(e) => setQuantityRequested(Number(e.target.value))}
                    aria-label="Slide to choose requested quantity"
                    className="medibridge-slider w-full"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex items-center border border-[#C9D3D9] rounded-md bg-white overflow-hidden">
                      <button
                        type="button"
                        aria-label="Decrease quantity"
                        onClick={() => setQuantityRequested((q) => Math.max(1, (q || 1) - 1))}
                        className="w-10 h-10 inline-flex items-center justify-center text-[#0F1B24] hover:bg-[#EDF1F3] cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        id="req-qty"
                        type="number"
                        min={1}
                        max={listing.quantityAvailable}
                        value={quantityRequested}
                        onChange={(e) => setQuantityRequested(Number(e.target.value))}
                        className="w-20 h-10 text-center text-sm font-mono tabular-nums bg-white border-x border-[#E0E6EA] focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label="Increase quantity"
                        onClick={() =>
                          setQuantityRequested((q) =>
                            Math.min(listing.quantityAvailable, (q || 0) + 1)
                          )
                        }
                        className="w-10 h-10 inline-flex items-center justify-center text-[#0F1B24] hover:bg-[#EDF1F3] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 text-xs">
                      {[25, 50, 100].map((pct) => {
                        const targetQty = Math.max(
                          1,
                          Math.round((listing.quantityAvailable * pct) / 100)
                        );
                        return (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => setQuantityRequested(targetQty)}
                            className={`tap-feedback min-h-[34px] px-2.5 py-1 font-mono rounded-sm cursor-pointer tabular-nums ${
                              quantityRequested === targetQty
                                ? 'bg-[#0F5C4D] text-white'
                                : 'bg-white border border-[#C9D3D9] text-[#465764] hover:text-[#0F1B24]'
                            }`}
                          >
                            {pct === 100 ? 'All' : `${pct}%`}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* AI Prescription OCR Verifier */}
                <div className="p-4 bg-[#F7F8F9] border border-[#E0E6EA] rounded-lg space-y-3">
                  <div className="space-y-3">
                    <div>
                      <p className="text-xs font-semibold text-[#0F1B24] flex items-center gap-1.5">
                        <FileCheck2 className="w-4 h-4 text-[#0F5C4D]" />
                        AI Prescription Verification (OCR)
                      </p>
                      <p className="mt-0.5 text-xs text-[#667785]">
                        {listing.prescriptionRequired
                          ? 'Recommended: upload any prescription photo or PDF (JPG, PNG, WebP, HEIC, TIFF, PDF) to verify drug, salt, strength, and date.'
                          : 'Optional for non-prescription items. Supports all photo formats & PDF.'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={rxCameraRef}
                        type="file"
                        accept={OCR_ACCEPT_ATTRIBUTE}
                        capture="environment"
                        onChange={handleRxUpload}
                        className="hidden"
                      />
                      <input
                        ref={rxInputRef}
                        type="file"
                        accept={OCR_ACCEPT_ATTRIBUTE}
                        onChange={handleRxUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={rxVerifying}
                        onClick={() => rxCameraRef.current?.click()}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3.5 py-2 text-xs font-medium text-white bg-[#0F5C4D] hover:bg-[#0B463B] rounded-md transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                      >
                        {rxVerifying ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Verifying...
                          </>
                        ) : (
                          <>
                            <Camera className="w-3.5 h-3.5" />
                            {rxResult ? 'Rescan Camera' : 'Scan Rx'}
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={rxVerifying}
                        onClick={() => rxInputRef.current?.click()}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3.5 py-2 text-xs font-medium text-[#0F1B24] bg-white border border-[#C9D3D9] hover:bg-[#EDF1F3] rounded-md transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Upload Rx
                      </button>
                    </div>
                  </div>

                  {rxError && (
                    <p role="alert" className="text-xs font-medium text-[#991B1B]">
                      {rxError}
                    </p>
                  )}

                  {rxResult && (
                    <div
                      className={`view-enter p-3 rounded-md border text-xs space-y-2.5 ${
                        rxResult.verdict === 'Match Verified'
                          ? 'bg-[#E8F2EF] border-[#0F5C4D]/25'
                          : rxResult.verdict === 'Needs Pharmacist Review'
                            ? 'bg-[#FEF6E7] border-[#92400E]/25'
                            : 'bg-[#FDECEC] border-[#991B1B]/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-semibold">
                          {rxResult.verdict === 'Match Verified' ? (
                            <CheckCircle2 className="w-4 h-4 text-[#0F5C4D] shrink-0" />
                          ) : (
                            <AlertTriangle
                              className={`w-4 h-4 shrink-0 ${
                                rxResult.verdict === 'Rejected / Mismatch'
                                  ? 'text-[#991B1B]'
                                  : 'text-[#92400E]'
                              }`}
                            />
                          )}
                          <span
                            className={
                              rxResult.verdict === 'Match Verified'
                                ? 'text-[#0F5C4D]'
                                : rxResult.verdict === 'Rejected / Mismatch'
                                  ? 'text-[#991B1B]'
                                  : 'text-[#92400E]'
                            }
                          >
                            {rxResult.verdict}
                          </span>
                        </div>
                        {rxPreview && (
                          <button
                            type="button"
                            onClick={() => setRxZoomed((prev) => !prev)}
                            className="text-[11px] font-medium text-[#0F5C4D] hover:underline cursor-pointer shrink-0"
                          >
                            {rxZoomed ? 'Hide Preview' : 'Preview Rx'}
                          </button>
                        )}
                      </div>
                      {rxPreview && rxZoomed && (
                        <div className="rounded overflow-hidden border border-[#E0E6EA] bg-white">
                          <img
                            src={rxPreview}
                            alt="Uploaded prescription preview"
                            className="w-full max-h-60 object-contain"
                          />
                        </div>
                      )}
                      <p className="text-[#465764] leading-relaxed">{rxResult.explanation}</p>
                      {(rxResult.rawRxDateText || rxResult.prescriptionDate) && (
                        <p className="text-[11px] text-[#0F1B24]">
                          <span className="text-[#667785]">Printed Rx date:</span>{' '}
                          <span className="font-mono">
                            {rxResult.rawRxDateText
                              ? `"${rxResult.rawRxDateText}"`
                              : rxResult.prescriptionDate}
                          </span>
                          {rxResult.rawRxDateText && rxResult.prescriptionDate ? (
                            <span className="font-mono text-[#0F5C4D]">
                              {' '}→ {rxResult.prescriptionDate}
                            </span>
                          ) : null}
                        </p>
                      )}
                      <p className="font-mono text-[11px] text-[#667785]">
                        Med match: {rxResult.matchesRequestedMedicine ? 'Yes' : 'No'} · Strength:{' '}
                        {rxResult.matchesStrength ? 'Yes' : 'Check'} · Date recent:{' '}
                        {rxResult.isDateRecent ? 'Yes' : 'No'} · Prescriber:{' '}
                        {rxResult.hasPrescriberDetails ? 'Yes' : 'Missing'}
                      </p>
                      {rxResult.unreadableFields && rxResult.unreadableFields.length > 0 && (
                        <p className="text-[11px] font-medium text-[#92400E]">
                          Could not clearly read: {rxResult.unreadableFields.join(', ')}
                        </p>
                      )}
                      {rxResult.anomalyFlags.length > 0 && (
                        <ul className="list-disc list-inside text-[#991B1B] space-y-0.5">
                          {rxResult.anomalyFlags.map((f, i) => (
                            <li key={i}>{f}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="req-type"
                      className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                    >
                      Recipient type
                    </label>
                    <select
                      id="req-type"
                      value={recipientType}
                      onChange={(e) => setRecipientType(e.target.value as RecipientType)}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                    >
                      {RECIPIENT_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {type}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="req-urgency"
                      className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                    >
                      Urgency
                    </label>
                    <select
                      id="req-urgency"
                      value={urgency}
                      onChange={(e) => setUrgency(e.target.value as RequestUrgency)}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                    >
                      {URGENCY_OPTIONS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="req-name"
                    className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                  >
                    {isInstitution ? 'Hospital, clinic, or organization name' : 'Your full name'}
                  </label>
                  <input
                    id="req-name"
                    type="text"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder={isInstitution ? 'e.g., Harborview Free Clinic' : 'e.g., Alex Morgan'}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {isInstitution && (
                    <div>
                      <label
                        htmlFor="req-orgid"
                        className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                      >
                        Facility / registration ID
                      </label>
                      <input
                        id="req-orgid"
                        type="text"
                        value={organizationId}
                        onChange={(e) => setOrganizationId(e.target.value)}
                        placeholder="License ref."
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                      />
                    </div>
                  )}
                  <div className={isInstitution ? '' : 'sm:col-span-2'}>
                    <label
                      htmlFor="req-contact"
                      className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                    >
                      Contact email or phone
                    </label>
                    <input
                      id="req-contact"
                      type="text"
                      value={contactInfo}
                      onChange={(e) => setContactInfo(e.target.value)}
                      placeholder="pharmacy@clinic.org or phone"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                    />
                  </div>
                </div>

                {/* Physical Pickup Scheduling */}
                <div className="p-4 bg-[#F7F8F9] border border-[#E0E6EA] rounded-lg space-y-3">
                  <div>
                    <p className="text-xs font-semibold text-[#0F1B24]">
                      Physical pickup scheduling
                    </p>
                    <p className="text-[11px] text-[#667785]">
                      Choose how and when you plan to collect this medicine in person.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {availableHandoffOptions.map((option) => {
                      const active = handoffMethod === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => setHandoffMethod(option)}
                          aria-pressed={active}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#0F5C4D] border-[#0F5C4D] text-white'
                              : 'bg-white border-[#C9D3D9] text-[#465764] hover:border-[#0F5C4D]'
                          }`}
                        >
                          {option}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="req-pickup-date"
                        className="block text-xs font-medium text-[#0F1B24] mb-1"
                      >
                        Preferred date
                      </label>
                      <input
                        id="req-pickup-date"
                        type="date"
                        min={new Date().toISOString().slice(0, 10)}
                        value={preferredPickupDate}
                        onChange={(e) => setPreferredPickupDate(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="req-pickup-slot"
                        className="block text-xs font-medium text-[#0F1B24] mb-1"
                      >
                        Time slot
                      </label>
                      <select
                        id="req-pickup-slot"
                        value={preferredPickupSlot}
                        onChange={(e) => setPreferredPickupSlot(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                      >
                        {PICKUP_SLOTS.map((slot) => (
                          <option key={slot} value={slot}>
                            {slot}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="req-pickup-note"
                      className="block text-xs font-medium text-[#0F1B24] mb-1"
                    >
                      Pickup or drop-off location note (optional)
                    </label>
                    <input
                      id="req-pickup-note"
                      type="text"
                      value={pickupLocationNote}
                      onChange={(e) => setPickupLocationNote(e.target.value)}
                      placeholder="e.g., Pharmacy counter gate 2, volunteer courier name, or hub reference"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="req-reason"
                    className="block text-xs font-medium text-[#0F1B24] mb-1.5"
                  >
                    Brief need & dispensing plan
                  </label>
                  <textarea
                    id="req-reason"
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Share who will receive these units and confirmation that a licensed pharmacist or clinician will verify seals upon handoff."
                    className="w-full px-3 py-2 text-sm bg-white border border-[#C9D3D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                  />
                </div>

                {error && (
                  <p role="alert" className="text-xs font-medium text-[#991B1B]">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full px-5 py-2.5 text-sm font-medium text-white bg-[#0F5C4D] hover:bg-[#0B463B] rounded-md transition-colors duration-150 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0F5C4D]"
                >
                  {submitting
                    ? 'Submitting Request...'
                    : `Submit Request for ${quantityRequested} ${listing.unitLabel}`}
                </button>
              </form>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
};
