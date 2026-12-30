import React from 'react';
import {
  Building2,
  ClipboardList,
  PackageSearch,
  ScanLine,
  ShieldCheck,
} from 'lucide-react';
import type { AppView } from '../types';

interface MobileBottomNavProps {
  activeView: AppView;
  pendingCount: number;
  flaggedCount: number;
  onNavigate: (view: AppView) => void;
}

const ITEMS: {
  id: AppView;
  label: string;
  Icon: React.FC<{ className?: string; strokeWidth?: number }>;
  inactiveClass: string;
  activeClass: string;
}[] = [
  {
    id: 'browse',
    label: 'Browse',
    Icon: PackageSearch,
    inactiveClass: 'bg-[#E6F4F0]/80 text-[#0F5C4D] hover:bg-[#D7EDE6]',
    activeClass: 'bg-[#0F5C4D] text-white shadow-[0_4px_12px_rgba(15,92,77,0.28)]',
  },
  {
    id: 'donate',
    label: 'Scan/Donate',
    Icon: ScanLine,
    inactiveClass: 'bg-[#EAF2FE]/80 text-[#1D4ED8] hover:bg-[#DCE9FE]',
    activeClass: 'bg-[#2563EB] text-white shadow-[0_4px_12px_rgba(37,99,235,0.28)]',
  },
  {
    id: 'requests',
    label: 'Requests',
    Icon: ClipboardList,
    inactiveClass: 'bg-[#FEF4E6]/80 text-[#B45309] hover:bg-[#FDE9CE]',
    activeClass: 'bg-[#D97706] text-white shadow-[0_4px_12px_rgba(217,119,6,0.28)]',
  },
  {
    id: 'partners',
    label: 'Partners',
    Icon: Building2,
    inactiveClass: 'bg-[#E6F7FA]/80 text-[#0E7490] hover:bg-[#D6F1F6]',
    activeClass: 'bg-[#0891B2] text-white shadow-[0_4px_12px_rgba(8,145,178,0.28)]',
  },
  {
    id: 'guidelines',
    label: 'Safety',
    Icon: ShieldCheck,
    inactiveClass: 'bg-[#F1EEFD]/80 text-[#5B21B6] hover:bg-[#E7E1FC]',
    activeClass: 'bg-[#6D28D9] text-white shadow-[0_4px_12px_rgba(109,40,217,0.28)]',
  },
];

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeView,
  pendingCount,
  flaggedCount,
  onNavigate,
}) => {
  return (
    <div className="md:hidden fixed bottom-0 inset-x-0 z-40 px-2.5 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] pointer-events-none">
      <nav
        aria-label="Fast tap navigation"
        className="pointer-events-auto bg-white/92 backdrop-blur-md border border-[#DCE5E4] rounded-2xl shadow-[0_10px_30px_rgba(15,27,36,0.14)] p-1.5"
      >
        <div className="grid grid-cols-5 gap-1">
          {ITEMS.map(({ id, label, Icon, inactiveClass, activeClass }) => {
            const isActive = activeView === id;
            const count = id === 'requests' ? pendingCount : 0;
            const alertDot = id === 'requests' && flaggedCount > 0 && pendingCount === 0;

            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  onNavigate(id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`fast-tap relative flex flex-col items-center justify-center gap-1 min-h-[52px] rounded-xl cursor-pointer ${
                  isActive ? activeClass : inactiveClass
                }`}
              >
                <span className="relative inline-flex items-center justify-center">
                  <Icon className="w-[17px] h-[17px]" strokeWidth={isActive ? 2.1 : 1.9} />
                  {count > 0 && (
                    <span
                      className={`absolute -top-1.5 -right-2.5 inline-flex items-center justify-center min-w-[15px] h-4 px-1 rounded-full font-mono text-[10px] font-semibold leading-none tabular-nums ${
                        isActive ? 'bg-white text-[#B45309]' : 'bg-[#B45309] text-white'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                  {alertDot && (
                    <span
                      aria-label={`${flaggedCount} alerts`}
                      className={`absolute -top-0.5 -right-1 w-2 h-2 rounded-full ${
                        isActive ? 'bg-[#FEF6E7]' : 'bg-[#E11D48]'
                      }`}
                    />
                  )}
                </span>
                <span className="text-[9.5px] sm:text-[10px] font-semibold leading-none tracking-[-0.01em] whitespace-nowrap">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
