import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardList,
  Clock,
  Copy,
  Loader2,
  MapPin,
  Pause,
  Play,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { DonationRequest, MedicineListing } from '../types';
import { computeFefoRanks, detectListingAnomalies, detectRequestAnomalies } from '../utils/anomaly';
import { postJson } from '../utils/apiClient';
import { evaluateExpiry, formatExpiryDisplay, formatFullDate } from '../utils/validity';

interface RequestsViewProps {
  currentUid: string | null;
  currentEmail: string | null;
  requests: DonationRequest[];
  listings: MedicineListing[];
  onSignIn: () => void;
  onSignOut: () => void;
  onApproveRequest: (requestId: string) => void;
  onCompleteRequest: (requestId: string) => void;
  onDeclineRequest: (requestId: string) => void;
  onTogglePauseListing: (listingId: string) => void;
  onDeleteListing: (listingId: string) => void;
  onSelectListing: (listing: MedicineListing) => void;
  onNavigateDonate: () => void;
}

interface AuditOutput {
  riskLevel: 'low' | 'moderate' | 'high';
  findings: string[];
  recommendedAction: string;
}

export const RequestsView: React.FC<RequestsViewProps> = ({
  currentUid,
  currentEmail,
  requests,
  listings,
  onSignIn,
  onSignOut,
  onApproveRequest,
  onCompleteRequest,
  onDeclineRequest,
  onTogglePauseListing,
  onDeleteListing,
  onSelectListing,
  onNavigateDonate,
}) => {
  const [tab, setTab] = useState<'requests' | 'inventory' | 'anomalies'>('requests');
  const [statusFilter, setStatusFilter] = useState<'All' | DonationRequest['status']>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [auditingKey, setAuditingKey] = useState<string | null>(null);
  const [auditResults, setAuditResults] = useState<Record<string, AuditOutput>>({});
  const [auditError, setAuditError] = useState('');
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  const fefoRanks = useMemo(() => computeFefoRanks(listings), [listings]);

  const flaggedItems = useMemo(() => {
    const out: {
      key: string;
      itemType: 'listing' | 'request';
      title: string;
      subtitle: string;
      level: 'watch' | 'flagged';
      flags: string[];
      record: Record<string, unknown>;
      listing?: MedicineListing;
    }[] = [];

    for (const lot of listings) {
      const report = detectListingAnomalies(lot, listings);
      if (report.level !== 'clean') {
        out.push({
          key: `listing-${lot.id}`,
          itemType: 'listing',
          title: `${lot.name} (${lot.strength})`,
          subtitle: `Listing · Lot ${lot.lotNumber} · ${lot.donorName}`,
          level: report.level,
          flags: report.flags,
          record: {
            name: lot.name,
            salts: lot.salts ?? lot.genericName,
            strength: lot.strength,
            lotNumber: lot.lotNumber,
            donorType: lot.donorType,
            quantityPurchased: lot.quantityPurchased,
            quantityAvailable: lot.quantityAvailable,
            expiryDate: lot.expiryDate,
            ocrScanned: lot.ocrScanned,
            ocrExtractedExpiry: lot.ocrExtractedExpiry,
          },
          listing: lot,
        });
      }
    }

    for (const req of requests) {
      const linked = listings.find((l) => l.id === req.listingId);
      const report = detectRequestAnomalies(req, linked, requests);
      if (report.level !== 'clean') {
        out.push({
          key: `request-${req.id}`,
          itemType: 'request',
          title: `${req.recipientName} — ${req.listingName}`,
          subtitle: `Request · ${req.recipientType} · ${req.quantityRequested} ${req.unitLabel}`,
          level: report.level,
          flags: report.flags,
          record: {
            recipientName: req.recipientName,
            recipientType: req.recipientType,
            organizationId: req.organizationId,
            quantityRequested: req.quantityRequested,
            urgency: req.urgency,
            rxVerificationStatus: req.rxVerificationStatus,
            rxSummary: req.rxSummary,
            reason: req.reason,
          },
          listing: linked,
        });
      }
    }

    return out;
  }, [listings, requests]);

  const handleRunAudit = async (
    key: string,
    itemType: 'listing' | 'request',
    record: Record<string, unknown>,
    existingFlags: string[]
  ) => {
    setAuditError('');
    setAuditingKey(key);
    try {
      const data = await postJson<AuditOutput>('/api/audit-anomaly', {
        itemType,
        record,
        existingFlags,
      });
      setAuditResults((prev) => ({ ...prev, [key]: data }));
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Unable to run anomaly audit.');
    } finally {
      setAuditingKey(null);
    }
  };

  if (!currentUid) {
    return (
      <section className="max-w-[720px] mx-auto px-5 sm:px-8 py-16">
        <div className="bg-white border border-[#E0E6EA] rounded-lg p-8 sm:p-10 space-y-5 text-center">
          <ShieldCheck className="w-8 h-8 text-[#0F5C4D] mx-auto" strokeWidth={1.5} />
          <h1 className="font-display text-3xl font-medium text-[#0F1B24]">
            Sign in to manage requests & audits
          </h1>
          <p className="text-sm sm:text-base text-[#465764] leading-relaxed max-w-md mx-auto">
            Donation requests contain private recipient contact details and are visible only to the verified donor and requester involved.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onSignIn}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#0F5C4D] hover:bg-[#0B463B] rounded-md transition-colors cursor-pointer"
            >
              Sign in with Google
            </button>
          </div>
        </div>
      </section>
    );
  }

  const myListings = listings
    .filter((item) => item.donorUid === currentUid)
    .sort((a, b) => evaluateExpiry(a.expiryDate).daysRemaining - evaluateExpiry(b.expiryDate).daysRemaining);
  const pendingCount = requests.filter((r) => r.status === 'Pending Review').length;
  const approvedCount = requests.filter((r) => r.status === 'Approved').length;
  const completedCount = requests.filter((r) => r.status === 'Handed Off').length;

  const filteredRequests = requests.filter((r) => {
    if (statusFilter !== 'All' && r.status !== statusFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      r.recipientName.toLowerCase().includes(q) ||
      r.listingName.toLowerCase().includes(q) ||
      r.recipientType.toLowerCase().includes(q) ||
      (r.organizationId ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <section className="max-w-[1200px] mx-auto px-5 sm:px-8 py-10 lg:py-14">
      <div className="space-y-6">
        <div>
          <p className="text-xs font-medium text-[#0F5C4D]">
            FEFO Allocation, Handoff & Risk Ledger
          </p>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl font-medium text-[#0F1B24] leading-tight">
            Requests, lots & anomaly review
          </h1>
          <p className="mt-2 text-sm text-[#667785] max-w-xl">
            Signed in as <span className="text-[#0F1B24] font-medium">{currentEmail}</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={onSignOut}
              className="text-[#0F5C4D] hover:underline cursor-pointer"
            >
              Sign out
            </button>
          </p>
        </div>

        {/* Fast-Tap Option Cards replacing traditional tabs */}
        <div
          role="group"
          aria-label="Fast tap management options"
          className="grid grid-cols-1 sm:grid-cols-3 gap-3"
        >
          {(
            [
              {
                id: 'requests',
                title: 'Requests',
                subtitle: pendingCount > 0 ? `${pendingCount} pending review` : 'Incoming & sent',
                count: requests.length,
                Icon: ClipboardList,
                idleCard: 'bg-gradient-to-br from-[#FEF4E6] to-[#FFFBF4] border-[#F8DAB0] hover:border-[#D97706]/55',
                activeCard: 'bg-gradient-to-br from-[#D97706] to-[#B45309] text-white border-[#B45309] shadow-[0_8px_20px_rgba(217,119,6,0.24)]',
                idleTitle: 'text-[#92400E]',
                idleSub: 'text-[#B45309]/85',
                idleIcon: 'bg-[#D97706] text-white',
                idleBadge: 'bg-white text-[#B45309]',
              },
              {
                id: 'inventory',
                title: 'FEFO Lots',
                subtitle: 'Sorted soonest expiry first',
                count: myListings.length,
                Icon: Clock,
                idleCard: 'bg-gradient-to-br from-[#EAF6F2] to-[#F4FBF8] border-[#BFE0D6] hover:border-[#0F5C4D]/55',
                activeCard: 'bg-gradient-to-br from-[#0F5C4D] to-[#0B463B] text-white border-[#0F5C4D] shadow-[0_8px_20px_rgba(15,92,77,0.24)]',
                idleTitle: 'text-[#0B463B]',
                idleSub: 'text-[#2D6A5B]',
                idleIcon: 'bg-[#0F5C4D] text-white',
                idleBadge: 'bg-white text-[#0F5C4D]',
              },
              {
                id: 'anomalies',
                title: 'Anomalies',
                subtitle: flaggedItems.length > 0 ? 'Review flagged items' : 'All clear right now',
                count: flaggedItems.length,
                Icon: flaggedItems.length > 0 ? AlertTriangle : ShieldCheck,
                idleCard:
                  flaggedItems.length > 0
                    ? 'bg-gradient-to-br from-[#FEECEF] to-[#FFF7F8] border-[#F9C6D0] hover:border-[#E11D48]/55'
                    : 'bg-gradient-to-br from-[#F1EEFD] to-[#F9F8FF] border-[#D8CFF8] hover:border-[#6D28D9]/55',
                activeCard:
                  flaggedItems.length > 0
                    ? 'bg-gradient-to-br from-[#E11D48] to-[#BE123C] text-white border-[#BE123C] shadow-[0_8px_20px_rgba(225,29,72,0.24)]'
                    : 'bg-gradient-to-br from-[#6D28D9] to-[#5B21B6] text-white border-[#5B21B6] shadow-[0_8px_20px_rgba(109,40,217,0.24)]',
                idleTitle: flaggedItems.length > 0 ? 'text-[#9F1239]' : 'text-[#4C1D95]',
                idleSub: flaggedItems.length > 0 ? 'text-[#BE123C]/85' : 'text-[#5B21B6]/85',
                idleIcon: flaggedItems.length > 0 ? 'bg-[#E11D48] text-white' : 'bg-[#6D28D9] text-white',
                idleBadge: flaggedItems.length > 0 ? 'bg-white text-[#BE123C]' : 'bg-white text-[#5B21B6]',
              },
            ] as const
          ).map(({ id, title, subtitle, count, Icon, idleCard, activeCard, idleTitle, idleSub, idleIcon, idleBadge }) => {
            const isActive = tab === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={isActive}
                onClick={() => setTab(id)}
                className={`fast-tap text-left p-4 rounded-2xl border flex items-center gap-3.5 cursor-pointer shadow-[0_3px_10px_rgba(15,27,36,0.04)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C4D] ${
                  isActive ? activeCard : idleCard
                }`}
              >
                <span
                  className={`inline-flex items-center justify-center w-11 h-11 rounded-xl shrink-0 ${
                    isActive ? 'bg-white/20 text-white' : idleIcon
                  }`}
                >
                  <Icon className="w-5 h-5" strokeWidth={1.9} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-display text-lg font-medium leading-tight ${isActive ? 'text-white' : idleTitle}`}>
                      {title}
                    </span>
                    <span
                      className={`font-mono text-xs font-semibold px-2 py-0.5 rounded-full tabular-nums ${
                        isActive ? 'bg-white/22 text-white' : idleBadge
                      }`}
                    >
                      {count}
                    </span>
                  </div>
                  <p className={`mt-0.5 text-xs truncate ${isActive ? 'text-white/85' : idleSub}`}>
                    {subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Quiet inline status counts */}
      <div className="mt-8 pb-6 border-b border-[#E0E6EA] flex flex-wrap items-center gap-x-8 gap-y-2 text-sm text-[#465764]">
        <span>
          <strong className="font-mono font-medium text-[#0F1B24] tabular-nums">{pendingCount}</strong> Pending review
        </span>
        <span>
          <strong className="font-mono font-medium text-[#0F5C4D] tabular-nums">{approvedCount}</strong> Approved for pickup
        </span>
        <span>
          <strong className="font-mono font-medium text-[#0F1B24] tabular-nums">{completedCount}</strong> Completed handoffs
        </span>
        <span>
          <strong
            className={`font-mono font-medium tabular-nums ${
              flaggedItems.length > 0 ? 'text-[#991B1B]' : 'text-[#0F5C4D]'
            }`}
          >
            {flaggedItems.length}
          </strong>{' '}
          Flagged / review alerts
        </span>
      </div>

      {tab === 'requests' ? (
        <div key="tab-requests" className="view-enter mt-6 space-y-4">
          {requests.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {(['All', 'Pending Review', 'Approved', 'Handed Off', 'Declined'] as const).map(
                  (status) => {
                    const count =
                      status === 'All'
                        ? requests.length
                        : requests.filter((r) => r.status === status).length;
                    const active = statusFilter === status;
                    const statusStyle = {
                      All: {
                        idle: 'bg-white text-[#0F1B24] border-[#DCE5E4] hover:bg-[#EAF1F0]',
                        on: 'bg-[#0F1B24] text-white border-[#0F1B24] shadow-[0_2px_8px_rgba(15,27,36,0.2)]',
                      },
                      'Pending Review': {
                        idle: 'bg-[#FEF4E6] text-[#B45309] border-[#F8DAB0] hover:bg-[#FDE9CE]',
                        on: 'bg-[#D97706] text-white border-[#D97706] shadow-[0_2px_8px_rgba(217,119,6,0.22)]',
                      },
                      Approved: {
                        idle: 'bg-[#E6F4F0] text-[#0F5C4D] border-[#BFE0D6] hover:bg-[#D7EDE6]',
                        on: 'bg-[#0F5C4D] text-white border-[#0F5C4D] shadow-[0_2px_8px_rgba(15,92,77,0.22)]',
                      },
                      'Handed Off': {
                        idle: 'bg-[#EAF2FE] text-[#1D4ED8] border-[#C5DCFD] hover:bg-[#DCE9FE]',
                        on: 'bg-[#2563EB] text-white border-[#2563EB] shadow-[0_2px_8px_rgba(37,99,235,0.22)]',
                      },
                      Declined: {
                        idle: 'bg-[#FEECEF] text-[#BE123C] border-[#F9C6D0] hover:bg-[#FDE0E6]',
                        on: 'bg-[#E11D48] text-white border-[#E11D48] shadow-[0_2px_8px_rgba(225,29,72,0.22)]',
                      },
                    }[status];
                    return (
                      <button
                        key={status}
                        type="button"
                        onClick={() => setStatusFilter(status)}
                        className={`fast-tap inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer whitespace-nowrap shrink-0 ${
                          active ? statusStyle.on : statusStyle.idle
                        }`}
                      >
                        <span>{status}</span>
                        <span
                          className={`font-mono text-[11px] tabular-nums ${
                            active ? 'text-white/85' : 'opacity-75'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  }
                )}
              </div>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by recipient or medicine..."
                aria-label="Filter requests"
                className="w-full sm:w-60 min-h-[38px] px-3 py-1.5 text-xs bg-white border border-[#C9D3D9] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
              />
            </div>
          )}

          {filteredRequests.length === 0 ? (
            <div className="py-14 px-6 text-center bg-white border border-[#E0E6EA] rounded-lg space-y-2">
              <p className="font-display text-xl text-[#0F1B24]">
                {requests.length === 0 ? 'No requests yet' : 'No matching requests'}
              </p>
              <p className="text-sm text-[#667785]">
                {requests.length === 0
                  ? 'Requests you send or receive on your medicine listings will appear here in real time.'
                  : 'Try switching the status filter or clearing the search text.'}
              </p>
              {requests.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('All');
                    setSearchQuery('');
                  }}
                  className="mt-2 px-3.5 py-2 text-xs font-medium text-[#0F5C4D] hover:underline cursor-pointer"
                >
                  Reset filters
                </button>
              )}
            </div>
          ) : (
            filteredRequests.map((req) => {
              const linkedListing = listings.find((l) => l.id === req.listingId);
              const report = detectRequestAnomalies(req, linkedListing, requests);
              const isDonor = req.donorUid === currentUid;
              const isRequester = req.requesterUid === currentUid;
              const enoughStock = linkedListing
                ? linkedListing.quantityAvailable >= req.quantityRequested
                : false;

              return (
                <article
                  key={req.id}
                  className="bg-white border border-[#E0E6EA] rounded-lg p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
                >
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#667785]">
                      <span
                        className={`font-semibold ${
                          req.status === 'Pending Review'
                            ? 'text-[#92400E]'
                            : req.status === 'Approved'
                              ? 'text-[#0F5C4D]'
                              : req.status === 'Handed Off'
                                ? 'text-[#0F1B24]'
                                : 'text-[#991B1B]'
                        }`}
                      >
                        {req.status}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{isDonor ? 'Incoming' : 'Sent'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{req.recipientType}</span>
                      <span aria-hidden="true">·</span>
                      <span>{req.urgency} urgency</span>
                      {req.rxVerificationStatus && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-medium ${
                              req.rxVerificationStatus === 'Verified'
                                ? 'text-[#0F5C4D]'
                                : req.rxVerificationStatus === 'Flagged'
                                  ? 'text-[#991B1B]'
                                  : 'text-[#92400E]'
                            }`}
                          >
                            Rx: {req.rxVerificationStatus}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatFullDate(req.createdAt.slice(0, 10))}
                      </span>
                    </div>

                    <h2 className="font-display text-xl font-medium text-[#0F1B24]">
                      {req.recipientName}
                      {req.organizationId ? (
                        <span className="ml-2 font-mono text-xs font-normal text-[#667785]">
                          ({req.organizationId})
                        </span>
                      ) : null}
                    </h2>

                    <p className="text-sm text-[#0F1B24]">
                      Requesting{' '}
                      <span className="font-mono font-medium tabular-nums">
                        {req.quantityRequested} {req.unitLabel}
                      </span>{' '}
                      of{' '}
                      <span className="font-medium">
                        {req.listingName} ({req.listingStrength})
                      </span>
                    </p>

                    <p className="text-sm text-[#465764] leading-relaxed max-w-2xl">
                      {req.reason}
                    </p>

                    {req.rxSummary && (
                      <p className="text-xs text-[#465764]">
                        <span className="font-medium text-[#0F1B24]">OCR Rx note:</span>{' '}
                        {req.rxSummary}
                      </p>
                    )}

                    {report.flags.length > 0 && (
                      <p className="text-xs font-medium text-[#991B1B]">
                        Anomaly alerts: {report.flags.join(' · ')}
                      </p>
                    )}

                    {(req.handoffMethod ||
                      req.preferredPickupDate ||
                      req.preferredPickupSlot ||
                      req.pickupLocationNote ||
                      req.pickupCode) && (
                      <div className="mt-1 inline-flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 bg-[#F7F8F9] border border-[#E0E6EA] rounded-md text-xs text-[#465764]">
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#0F1B24]">
                          <MapPin className="w-3.5 h-3.5 text-[#0F5C4D] shrink-0" />
                          {req.handoffMethod || 'Hospital Pickup'}
                        </span>
                        {req.preferredPickupDate && (
                          <span className="font-mono tabular-nums">
                            {formatFullDate(req.preferredPickupDate)}
                          </span>
                        )}
                        {req.preferredPickupSlot && (
                          <span>{req.preferredPickupSlot}</span>
                        )}
                        {req.pickupLocationNote && (
                          <span className="text-[#465764]">
                            Note: {req.pickupLocationNote}
                          </span>
                        )}
                        {req.pickupCode && (
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(req.pickupCode ?? '');
                              setCopiedCodeId(req.id);
                              window.setTimeout(() => {
                                setCopiedCodeId((prev) => (prev === req.id ? null : prev));
                              }, 1800);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 font-mono font-semibold text-[#0F5C4D] bg-[#E8F2EF] hover:bg-[#D5E8E2] rounded border border-[#0F5C4D]/20 transition-colors cursor-pointer"
                            title="Copy pickup confirmation code"
                          >
                            {copiedCodeId === req.id ? (
                              <>
                                <Check className="w-3 h-3" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                {req.pickupCode}
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    )}

                    <p className="text-xs text-[#667785]">
                      Contact: <span className="text-[#0F1B24]">{req.contactInfo}</span>
                      {linkedListing && req.status === 'Pending Review' && (
                        <>
                          <span className="mx-2" aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {linkedListing.quantityAvailable} {linkedListing.unitLabel} left in lot
                          </span>
                        </>
                      )}
                    </p>
                  </div>

                  {/* Role-aware action controls */}
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    {isDonor && req.status === 'Pending Review' && (
                      <>
                        <button
                          type="button"
                          disabled={!enoughStock}
                          onClick={() => onApproveRequest(req.id)}
                          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            enoughStock
                              ? 'bg-[#0F5C4D] hover:bg-[#0B463B] text-white cursor-pointer'
                              : 'bg-[#EDF1F3] text-[#667785] cursor-not-allowed'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          {enoughStock ? 'Approve & Reserve' : 'Insufficient Stock'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeclineRequest(req.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#465764] hover:text-[#991B1B] hover:bg-[#FDECEC] border border-[#E0E6EA] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          Decline
                        </button>
                      </>
                    )}

                    {!isDonor && isRequester && req.status === 'Pending Review' && (
                      <button
                        type="button"
                        onClick={() => onDeclineRequest(req.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#465764] hover:text-[#991B1B] hover:bg-[#FDECEC] border border-[#E0E6EA] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        Withdraw
                      </button>
                    )}

                    {isDonor && req.status === 'Approved' && (
                      <button
                        type="button"
                        onClick={() => onCompleteRequest(req.id)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F1B24] hover:bg-[#233442] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Mark Handed Off
                      </button>
                    )}

                    {linkedListing && (
                      <button
                        type="button"
                        onClick={() => onSelectListing(linkedListing)}
                        className="px-3.5 py-2 text-xs font-medium text-[#0F5C4D] hover:bg-[#E8F2EF] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                      >
                        View Lot
                      </button>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      ) : tab === 'inventory' ? (
        <div key="tab-inventory" className="view-enter mt-6 bg-white border border-[#E0E6EA] rounded-lg overflow-hidden">
          {myListings.length === 0 ? (
            <div className="py-14 px-6 text-center space-y-3">
              <p className="font-display text-xl text-[#0F1B24]">You have not listed any lots yet</p>
              <p className="text-sm text-[#667785]">
                Scan unopened bulk-purchased medicines with at least 6 months of validity remaining.
              </p>
              <button
                type="button"
                onClick={onNavigateDonate}
                className="mt-2 px-4 py-2 text-sm font-medium text-white bg-[#0F5C4D] hover:bg-[#0B463B] rounded-md transition-colors cursor-pointer"
              >
                Scan & List Medicine
              </button>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#F7F8F9] border-b border-[#E0E6EA] text-xs font-medium text-[#667785]">
                    <tr>
                      <th className="py-3 px-4">FEFO Order</th>
                      <th className="py-3 px-4">Medicine & Lot</th>
                      <th className="py-3 px-4">Expiry & Validity</th>
                      <th className="py-3 px-4">Remaining Qty</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF1F3]">
                    {myListings.map((item) => {
                      const val = evaluateExpiry(item.expiryDate);
                      const rank = fefoRanks.get(item.id);
                      return (
                        <tr key={item.id} className="hover:bg-[#F7F8F9]/60 transition-colors">
                          <td className="py-3.5 px-4 font-mono text-xs font-medium tabular-nums whitespace-nowrap">
                            {rank !== undefined ? (
                              <span className={rank <= 3 ? 'text-[#92400E]' : 'text-[#0F5C4D]'}>
                                FEFO #{rank}
                              </span>
                            ) : (
                              <span className="text-[#667785]">—</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            <button
                              type="button"
                              onClick={() => onSelectListing(item)}
                              className="text-left group cursor-pointer"
                            >
                              <p className="font-medium text-[#0F1B24] group-hover:text-[#0F5C4D] transition-colors">
                                {item.name} · {item.strength}
                              </p>
                              <p className="text-xs text-[#667785] font-mono tabular-nums">
                                {item.lotNumber} · {item.city}
                                {item.ocrScanned ? ' · OCR' : ''}
                              </p>
                            </button>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <p className="font-mono text-xs text-[#0F1B24] tabular-nums">
                              {formatExpiryDisplay(item.expiryDate)}
                            </p>
                            <p
                              className={`text-xs ${
                                val.tier === 'long' ? 'text-[#0F5C4D]' : 'text-[#92400E]'
                              }`}
                            >
                              {val.shortLabel}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-[#0F1B24] tabular-nums whitespace-nowrap">
                            {item.quantityAvailable} / {item.quantityPurchased} {item.unitLabel}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#465764] whitespace-nowrap">
                            {item.status}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {item.quantityAvailable > 0 && item.status !== 'Fully Allocated' && (
                                <button
                                  type="button"
                                  onClick={() => onTogglePauseListing(item.id)}
                                  aria-label={item.status === 'Paused' ? 'Resume listing' : 'Pause listing'}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#465764] hover:text-[#0F1B24] hover:bg-[#EDF1F3] rounded-md transition-colors cursor-pointer"
                                >
                                  {item.status === 'Paused' ? (
                                    <>
                                      <Play className="w-3.5 h-3.5" />
                                      Resume
                                    </>
                                  ) : (
                                    <>
                                      <Pause className="w-3.5 h-3.5" />
                                      Pause
                                    </>
                                  )}
                                </button>
                              )}
                              {confirmDeleteId === item.id ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setConfirmDeleteId(null);
                                      onDeleteListing(item.id);
                                    }}
                                    className="px-2.5 py-1.5 text-xs font-medium text-white bg-[#991B1B] hover:bg-[#7F1D1D] rounded-md cursor-pointer"
                                  >
                                    Remove
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-1.5 text-xs font-medium text-[#465764] hover:text-[#0F1B24] cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(item.id)}
                                  aria-label={`Remove ${item.name}`}
                                  className="inline-flex items-center justify-center w-8 h-8 text-[#667785] hover:text-[#991B1B] hover:bg-[#FDECEC] rounded-md transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="px-4 py-3.5 bg-[#F7F8F9] border-t border-[#E0E6EA] flex items-center justify-between text-xs text-[#667785]">
                <span className="tabular-nums">
                  {myListings.length} lots sorted by FEFO (dispense soonest eligible first)
                </span>
                <button
                  type="button"
                  onClick={onNavigateDonate}
                  className="font-medium text-[#0F5C4D] hover:underline cursor-pointer"
                >
                  + List another medicine
                </button>
              </div>
            </>
          )}
        </div>
      ) : (
        <div key="tab-anomalies" className="view-enter mt-6 space-y-4">
          {auditError && (
            <p role="alert" className="text-xs font-medium text-[#991B1B]">
              {auditError}
            </p>
          )}
          {flaggedItems.length === 0 ? (
            <div className="py-14 px-6 text-center bg-white border border-[#E0E6EA] rounded-lg space-y-2">
              <p className="font-display text-xl text-[#0F1B24]">No anomalies flagged</p>
              <p className="text-sm text-[#667785] max-w-md mx-auto">
                Duplicate lots, controlled substance keywords, OCR expiry mismatches, missing facility IDs, and unverified prescription requests will surface here automatically.
              </p>
            </div>
          ) : (
            flaggedItems.map((entry) => {
              const aiAudit = auditResults[entry.key];
              const isAuditing = auditingKey === entry.key;

              return (
                <article
                  key={entry.key}
                  className="bg-white border border-[#E0E6EA] rounded-lg p-5 sm:p-6 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1.5">
                      <p
                        className={`text-xs font-semibold flex items-center gap-1.5 ${
                          entry.level === 'flagged' ? 'text-[#991B1B]' : 'text-[#92400E]'
                        }`}
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        {entry.level === 'flagged' ? 'Flagged Anomaly' : 'Needs Review'}
                        <span aria-hidden="true" className="text-[#667785]">·</span>
                        <span className="font-normal text-[#667785]">{entry.subtitle}</span>
                      </p>
                      <h3 className="font-display text-xl font-medium text-[#0F1B24]">
                        {entry.title}
                      </h3>
                      <ul className="pt-1 space-y-1 text-sm text-[#465764] list-disc list-inside">
                        {entry.flags.map((f, idx) => (
                          <li key={idx}>{f}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isAuditing}
                        onClick={() =>
                          handleRunAudit(entry.key, entry.itemType, entry.record, entry.flags)
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F5C4D] hover:bg-[#0B463B] rounded-md transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                      >
                        {isAuditing ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Auditing...
                          </>
                        ) : (
                          'Run AI Audit'
                        )}
                      </button>
                      {entry.listing && (
                        <button
                          type="button"
                          onClick={() => onSelectListing(entry.listing!)}
                          className="px-3.5 py-2 text-xs font-medium text-[#0F1B24] border border-[#C9D3D9] hover:bg-[#F7F8F9] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Inspect Lot
                        </button>
                      )}
                    </div>
                  </div>

                  {aiAudit && (
                    <div className="p-4 bg-[#F7F8F9] border border-[#E0E6EA] rounded-md space-y-2 text-xs">
                      <p className="font-semibold text-[#0F1B24]">
                        AI Risk Assessment:{' '}
                        <span
                          className={
                            aiAudit.riskLevel === 'high'
                              ? 'text-[#991B1B] uppercase'
                              : aiAudit.riskLevel === 'moderate'
                                ? 'text-[#92400E] uppercase'
                                : 'text-[#0F5C4D] uppercase'
                          }
                        >
                          {aiAudit.riskLevel}
                        </span>
                      </p>
                      <ul className="list-disc list-inside text-[#465764] space-y-1">
                        {aiAudit.findings.map((finding, i) => (
                          <li key={i}>{finding}</li>
                        ))}
                      </ul>
                      <p className="text-[#0F1B24] pt-1">
                        <span className="text-[#667785]">Recommended action:</span>{' '}
                        {aiAudit.recommendedAction}
                      </p>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}
    </section>
  );
};
