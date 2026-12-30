import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  MapPin,
  PackageCheck,
  ShieldCheck,
} from 'lucide-react';
import type { AnomalyLevel, MedicineListing } from '../types';
import { evaluateExpiry, formatExpiryDisplay } from '../utils/validity';

interface MedicineCardProps {
  listing: MedicineListing;
  fefoRank?: number;
  anomalyLevel?: AnomalyLevel;
  anomalyCount?: number;
  index?: number;
  onSelect: (listing: MedicineListing) => void;
}

export const MedicineCard: React.FC<MedicineCardProps> = ({
  listing,
  fefoRank,
  anomalyLevel = 'clean',
  anomalyCount = 0,
  index = 0,
  onSelect,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const validity = evaluateExpiry(listing.expiryDate);
  const remainingRatio =
    listing.quantityPurchased > 0
      ? Math.min(100, Math.round((listing.quantityAvailable / listing.quantityPurchased) * 100))
      : 0;

  return (
    <article
      onClick={() => onSelect(listing)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(listing);
        }
      }}
      tabIndex={0}
      role="button"
      aria-label={`View details for ${listing.name} ${listing.strength}`}
      style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }}
      className="card-enter tap-feedback group flex flex-col bg-white border border-[#E0E6EA] rounded-2xl overflow-hidden shadow-[0_2px_10px_rgba(15,27,36,0.04)] hover:-translate-y-1 hover:border-[#0F5C4D]/40 hover:shadow-[0_18px_38px_-10px_rgba(15,27,36,0.14)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C4D]"
    >
      {/* 16:10 visual header with single sleek frosted FEFO & shelf-life readout */}
      <div className="relative aspect-[16/10] w-full bg-[#EDF1F3] overflow-hidden">
        {listing.imageUrl && !imgFailed ? (
          <img
            src={listing.imageUrl}
            alt={`${listing.name} ${listing.strength} unopened packaging`}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-[#EDF1F3] to-[#DCE8E4]">
            <PackageCheck className="w-8 h-8 text-[#0F5C4D] mb-2" strokeWidth={1.5} />
            <span className="font-display text-lg text-[#0F1B24] leading-snug">
              {listing.name}
            </span>
            <span className="mt-1 font-mono text-xs text-[#465764] tabular-nums">
              {listing.strength} · {listing.form}
            </span>
          </div>
        )}
        {/* Subtle bottom scrim for legibility */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#0F1B24]/45 to-transparent pointer-events-none"
        />

        {fefoRank !== undefined && listing.status === 'Available' && (
          <div className="absolute left-3 bottom-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/92 backdrop-blur-md shadow-sm text-[11px] font-mono font-semibold tabular-nums">
            <Clock
              className={`w-3 h-3 shrink-0 ${
                fefoRank <= 3 || validity.tier === 'standard'
                  ? 'text-[#92400E]'
                  : 'text-[#0F5C4D]'
              }`}
              strokeWidth={2.2}
            />
            <span
              className={
                fefoRank <= 3 || validity.tier === 'standard'
                  ? 'text-[#92400E]'
                  : 'text-[#0F5C4D]'
              }
            >
              FEFO #{fefoRank}
            </span>
            <span className="text-[#C9D3D9]" aria-hidden="true">·</span>
            <span className="text-[#0F1B24]">{validity.shortLabel}</span>
          </div>
        )}

        {listing.status !== 'Available' && (
          <div className="absolute left-3 bottom-3 inline-flex items-center px-2.5 py-1 rounded-lg bg-[#0F1B24]/85 backdrop-blur-md text-white text-[11px] font-medium">
            {listing.status}
          </div>
        )}
      </div>

      {/* Structured body */}
      <div className="flex flex-col flex-1 p-5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-medium text-[#0F5C4D] truncate">{listing.category}</span>
          <div className="flex items-center gap-2 shrink-0">
            {listing.ocrScanned && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F5C4D]">
                <ShieldCheck className="w-3.5 h-3.5" strokeWidth={2} />
                OCR
              </span>
            )}
            {anomalyLevel !== 'clean' && (
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                  anomalyLevel === 'flagged' ? 'text-[#991B1B]' : 'text-[#92400E]'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" strokeWidth={2} />
                {anomalyCount}
              </span>
            )}
          </div>
        </div>

        <h3 className="mt-2 font-display text-[20px] leading-snug font-medium tracking-[-0.01em] text-[#0F1B24] group-hover:text-[#0F5C4D] transition-colors">
          {listing.name}
        </h3>
        <p className="mt-0.5 font-mono text-xs text-[#465764] tabular-nums truncate">
          {listing.strength} · {listing.form}
        </p>

        <p className="mt-3 text-[13px] text-[#465764] line-clamp-2 leading-relaxed">
          {listing.salts ? listing.salts : listing.originalIllness}
        </p>

        {/* Availability hero metric & Expiry bar */}
        <div className="mt-auto pt-5">
          <div className="flex items-end justify-between gap-2">
            <div>
              <p className="font-mono text-lg font-semibold text-[#0F1B24] leading-none tabular-nums">
                {listing.quantityAvailable}
                <span className="ml-1 text-xs font-normal text-[#667785]">
                  {listing.unitLabel} left
                </span>
              </p>
              <p className="mt-1 text-[11px] font-mono text-[#667785] tabular-nums">
                of {listing.quantityPurchased} sealed pack
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-[#667785]">Expires</p>
              <p
                className={`font-mono text-xs font-semibold tabular-nums ${
                  validity.tier === 'standard' ? 'text-[#92400E]' : 'text-[#0F1B24]'
                }`}
              >
                {formatExpiryDisplay(listing.expiryDate)}
              </p>
            </div>
          </div>

          <div
            className="mt-2.5 h-1.5 w-full bg-[#EDF1F3] rounded-full overflow-hidden"
            aria-label={`${remainingRatio}% of original bulk purchase available`}
          >
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                listing.quantityAvailable === 0
                  ? 'bg-[#C9D3D9]'
                  : validity.tier === 'standard'
                    ? 'bg-[#D97706]'
                    : 'bg-[#0F5C4D]'
              }`}
              style={{ width: `${remainingRatio}%` }}
            />
          </div>

          <div className="mt-4 pt-3.5 border-t border-[#EDF1F3] flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1 text-xs text-[#667785] truncate">
              <MapPin className="w-3.5 h-3.5 shrink-0 text-[#667785]" />
              <span className="truncate">{listing.city}</span>
            </span>
            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#E8F2EF] group-hover:bg-[#0F5C4D] text-[#0F5C4D] group-hover:text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0">
              Request
              <ArrowRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
            </span>
          </div>
        </div>
      </div>
    </article>
  );
};
