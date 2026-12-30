import React from 'react';
import {
  AlertTriangle,
  Building2,
  ClipboardList,
  PackageSearch,
  ScanLine,
  ShieldCheck,
} from 'lucide-react';
import type { AppView } from '../types';

interface HeaderProps {
  activeView: AppView;
  pendingCount: number;
  flaggedCount: number;
  isSignedIn: boolean;
  onSignIn: () => void;
  onNavigate: (view: AppView) => void;
}

const NAV_ITEMS: {
  id: AppView;
  label: string;
  Icon: React.FC<{ className?: string; strokeWidth?: number }>;
  inactiveClass: string;
  activeClass: string;
  iconColor: string;
  badgeClass: string;
}[] = [
  {
    id: 'browse',
    label: 'Browse',
    Icon: PackageSearch,
    inactiveClass:
      'bg-[#E6F4F0] text-[#0F5C4D] border-[#BFE0D6] hover:bg-[#D7EDE6] hover:border-[#8BCAB8]',
    activeClass:
      'bg-[#0F5C4D] text-white border-[#0F5C4D] shadow-[0_4px_12px_rgba(15,92,77,0.28)]',
    iconColor: 'text-[#0F5C4D]',
    badgeClass: 'bg-white text-[#0F5C4D]',
  },
  {
    id: 'donate',
    label: 'Scan/Donate',
    Icon: ScanLine,
    inactiveClass:
      'bg-[#EAF2FE] text-[#1D4ED8] border-[#C5DCFD] hover:bg-[#DCE9FE] hover:border-[#93BEFC]',
    activeClass:
      'bg-[#2563EB] text-white border-[#2563EB] shadow-[0_4px_12px_rgba(37,99,235,0.28)]',
    iconColor: 'text-[#2563EB]',
    badgeClass: 'bg-white text-[#1D4ED8]',
  },
  {
    id: 'requests',
    label: 'Requests',
    Icon: ClipboardList,
    inactiveClass:
      'bg-[#FEF4E6] text-[#B45309] border-[#F8DAB0] hover:bg-[#FDE9CE] hover:border-[#F2C383]',
    activeClass:
      'bg-[#D97706] text-white border-[#D97706] shadow-[0_4px_12px_rgba(217,119,6,0.28)]',
    iconColor: 'text-[#D97706]',
    badgeClass: 'bg-[#B45309] text-white',
  },
  {
    id: 'partners',
    label: 'Partners',
    Icon: Building2,
    inactiveClass:
      'bg-[#E6F7FA] text-[#0E7490] border-[#BCE6F0] hover:bg-[#D6F1F6] hover:border-[#8AD2E3]',
    activeClass:
      'bg-[#0891B2] text-white border-[#0891B2] shadow-[0_4px_12px_rgba(8,145,178,0.28)]',
    iconColor: 'text-[#0891B2]',
    badgeClass: 'bg-white text-[#0E7490]',
  },
  {
    id: 'guidelines',
    label: 'Safety',
    Icon: ShieldCheck,
    inactiveClass:
      'bg-[#F1EEFD] text-[#5B21B6] border-[#D8CFF8] hover:bg-[#E7E1FC] hover:border-[#BEB0F5]',
    activeClass:
      'bg-[#6D28D9] text-white border-[#6D28D9] shadow-[0_4px_12px_rgba(109,40,217,0.28)]',
    iconColor: 'text-[#6D28D9]',
    badgeClass: 'bg-white text-[#5B21B6]',
  },
];

export const Header: React.FC<HeaderProps> = ({
  activeView,
  pendingCount,
  flaggedCount,
  isSignedIn,
  onSignIn,
  onNavigate,
}) => {
  const handleNav = (view: AppView) => {
    onNavigate(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <header className="sticky top-0 z-40 bg-white/82 backdrop-blur-md border-b border-[#DCE5E4] pt-safe">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-8 h-14 md:h-[68px] flex items-center justify-between gap-3">
        {/* Zone 1: Brand mark + wordmark */}
        <button
          type="button"
          onClick={() => handleNav('browse')}
          className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C4D] rounded-lg min-h-[44px] pr-1 group"
        >
          <img
            src="/icon.svg"
            alt=""
            width={32}
            height={32}
            className="w-8 h-8 rounded-lg shadow-[0_2px_6px_rgba(15,92,77,0.22)] transition-transform duration-150 group-hover:scale-105 shrink-0"
          />
          <span className="font-display text-[21px] font-medium tracking-[-0.025em] text-[#0F1B24]">
            MediBridge
          </span>
        </button>

        {/* Zone 2: Colorful fast-tap navigation tabs (desktop) */}
        <nav
          aria-label="Fast tap navigation"
          className="hidden md:flex items-center gap-1.5 lg:gap-2"
        >
          {NAV_ITEMS.map(({ id, label, Icon, inactiveClass, activeClass, iconColor, badgeClass }) => {
            const isActive = activeView === id;
            const badgeCount = id === 'requests' ? pendingCount : 0;
            const showFlagDot = id === 'requests' && flaggedCount > 0 && pendingCount === 0;

            return (
              <button
                key={id}
                type="button"
                onClick={() => handleNav(id)}
                aria-current={isActive ? 'page' : undefined}
                className={`fast-tap inline-flex items-center gap-1.5 lg:gap-2 min-h-[40px] px-3 lg:px-3.5 py-2 text-xs lg:text-[13px] font-semibold rounded-xl border whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C4D] ${
                  isActive ? activeClass : inactiveClass
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : iconColor}`}
                  strokeWidth={isActive ? 2.1 : 1.9}
                />
                <span>{label}</span>
                {badgeCount > 0 && (
                  <span
                    className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full font-mono text-[11px] font-semibold tabular-nums ${
                      isActive ? 'bg-white/25 text-white' : badgeClass
                    }`}
                  >
                    {badgeCount}
                  </span>
                )}
                {showFlagDot && (
                  <AlertTriangle
                    className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#FEF6E7]' : 'text-[#BE123C]'}`}
                    aria-label={`${flaggedCount} anomalies flagged`}
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          {isSignedIn ? (
            <button
              type="button"
              onClick={() => handleNav('donate')}
              className="fast-tap inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0F1B24] hover:bg-[#1E2E3A] rounded-xl shadow-[0_2px_8px_rgba(15,27,36,0.14)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0F5C4D]"
            >
              <ScanLine className="w-4 h-4" strokeWidth={2} />
              <span>Scan</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="fast-tap inline-flex items-center justify-center min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B463B] rounded-xl shadow-[0_2px_8px_rgba(15,92,77,0.22)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0F5C4D]"
            >
              Sign In
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
