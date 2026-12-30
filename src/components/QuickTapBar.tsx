import React from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  ClipboardList,
  PackageSearch,
  ScanLine,
  ShieldCheck,
} from 'lucide-react';

interface QuickTapBarProps {
  activeLotsCount: number;
  fefoPriorityCount: number;
  activeRequestsCount: number;
  flaggedCount: number;
  onBrowseQueue: () => void;
  onScanDonate: () => void;
  onOpenRequests: () => void;
  onOpenSafety: () => void;
}

export const QuickTapBar: React.FC<QuickTapBarProps> = ({
  activeLotsCount,
  fefoPriorityCount,
  activeRequestsCount,
  flaggedCount,
  onBrowseQueue,
  onScanDonate,
  onOpenRequests,
  onOpenSafety,
}) => {
  const options = [
    {
      id: 'browse',
      title: 'FEFO Queue',
      subtitle:
        fefoPriorityCount > 0
          ? `${activeLotsCount} lots · ${fefoPriorityCount} priority`
          : `${activeLotsCount} active lots ready`,
      Icon: PackageSearch,
      cardClass:
        'bg-gradient-to-br from-[#EAF6F2] to-[#F4FBF8] border-[#BFE0D6] hover:border-[#0F5C4D]/55',
      titleClass: 'text-[#0B463B]',
      subtitleClass: 'text-[#2D6A5B]',
      iconWrap: 'bg-[#0F5C4D] text-white shadow-[0_4px_10px_rgba(15,92,77,0.22)]',
      arrowClass: 'text-[#0F5C4D]',
      onClick: onBrowseQueue,
    },
    {
      id: 'scan',
      title: 'Scan & Donate',
      subtitle: 'AI OCR · Photo or PDF',
      Icon: ScanLine,
      cardClass:
        'bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] border-[#1D4ED8] shadow-[0_8px_22px_rgba(37,99,235,0.24)] hover:shadow-[0_12px_28px_rgba(37,99,235,0.3)]',
      titleClass: 'text-white',
      subtitleClass: 'text-[#DBEAFE]',
      iconWrap: 'bg-white/20 text-white',
      arrowClass: 'text-white/85',
      onClick: onScanDonate,
    },
    {
      id: 'requests',
      title: 'Requests & Lots',
      subtitle:
        activeRequestsCount > 0
          ? `${activeRequestsCount} open to review`
          : 'Rx checks & handoffs',
      Icon: ClipboardList,
      cardClass:
        'bg-gradient-to-br from-[#FEF4E6] to-[#FFFBF4] border-[#F8DAB0] hover:border-[#D97706]/55',
      titleClass: 'text-[#92400E]',
      subtitleClass: 'text-[#B45309]/85',
      iconWrap: 'bg-[#D97706] text-white shadow-[0_4px_10px_rgba(217,119,6,0.22)]',
      arrowClass: 'text-[#B45309]',
      onClick: onOpenRequests,
    },
    {
      id: 'safety',
      title: flaggedCount > 0 ? 'Safety & Alerts' : 'Safety Rules',
      subtitle:
        flaggedCount > 0
          ? `${flaggedCount} flagged for review`
          : '6+ mo validity & FEFO',
      Icon: flaggedCount > 0 ? AlertTriangle : ShieldCheck,
      cardClass:
        flaggedCount > 0
          ? 'bg-gradient-to-br from-[#FEECEF] to-[#FFF7F8] border-[#F9C6D0] hover:border-[#E11D48]/55'
          : 'bg-gradient-to-br from-[#F1EEFD] to-[#F9F8FF] border-[#D8CFF8] hover:border-[#6D28D9]/55',
      titleClass: flaggedCount > 0 ? 'text-[#9F1239]' : 'text-[#4C1D95]',
      subtitleClass: flaggedCount > 0 ? 'text-[#BE123C]/85' : 'text-[#5B21B6]/85',
      iconWrap:
        flaggedCount > 0
          ? 'bg-[#E11D48] text-white shadow-[0_4px_10px_rgba(225,29,72,0.22)]'
          : 'bg-[#6D28D9] text-white shadow-[0_4px_10px_rgba(109,40,217,0.22)]',
      arrowClass: flaggedCount > 0 ? 'text-[#BE123C]' : 'text-[#5B21B6]',
      onClick: onOpenSafety,
    },
  ];

  return (
    <div
      role="group"
      aria-label="Fast tap actions"
      className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
    >
      {options.map((opt) => {
        const Icon = opt.Icon;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={opt.onClick}
            className={`fast-tap group text-left p-4 sm:p-5 rounded-2xl border flex flex-col justify-between gap-3 cursor-pointer shadow-[0_3px_12px_rgba(15,27,36,0.04)] hover:shadow-[0_10px_24px_rgba(15,27,36,0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C4D] ${opt.cardClass}`}
          >
            <div className="flex items-start justify-between gap-2 w-full">
              <span
                className={`inline-flex items-center justify-center w-10 h-10 rounded-xl shrink-0 ${opt.iconWrap}`}
              >
                <Icon className="w-5 h-5" strokeWidth={1.9} />
              </span>
              <ArrowUpRight
                className={`w-4 h-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${opt.arrowClass}`}
              />
            </div>

            <div className="space-y-1">
              <p className={`font-display text-base sm:text-lg font-medium leading-tight ${opt.titleClass}`}>
                {opt.title}
              </p>
              <p className={`text-xs leading-snug tabular-nums ${opt.subtitleClass}`}>
                {opt.subtitle}
              </p>
            </div>
          </button>
        );
      })}
    </div>
  );
};
