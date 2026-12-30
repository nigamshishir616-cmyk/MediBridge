import React from 'react';
import type { AppView } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface FooterProps {
  onNavigate: (view: AppView) => void;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate }) => {
  const go = (view: AppView) => {
    onNavigate(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer className="border-t border-[#E0E6EA] bg-white mt-auto pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-0">
      <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2.5">
            <img
              src="/icon.svg"
              alt=""
              width={28}
              height={28}
              className="w-7 h-7 rounded-lg shrink-0"
            />
            <p className="font-display text-lg font-medium tracking-[-0.02em] text-[#0F1B24]">
              MediBridge
            </p>
          </div>
          <p className="text-xs text-[#667785] max-w-md leading-relaxed">
            Community exchange for sealed, unused bulk-purchased medicines with FEFO priority dispensing, OCR verification, and anomaly screening. All handoffs should be verified by a qualified pharmacist or clinician.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5">
          <nav
            aria-label="Footer"
            className="flex flex-wrap items-center gap-6 text-xs font-medium text-[#465764]"
          >
            <button type="button" onClick={() => go('browse')} className="hover:text-[#0F1B24] cursor-pointer">
              Browse Stock
            </button>
            <button type="button" onClick={() => go('donate')} className="hover:text-[#0F1B24] cursor-pointer">
              Scan/Donate
            </button>
            <button type="button" onClick={() => go('requests')} className="hover:text-[#0F1B24] cursor-pointer">
              Requests
            </button>
            <button type="button" onClick={() => go('partners')} className="hover:text-[#0F1B24] cursor-pointer">
              Partners
            </button>
            <button type="button" onClick={() => go('guidelines')} className="hover:text-[#0F1B24] cursor-pointer">
              Safety Rules
            </button>
          </nav>
          <PWAInstallButton variant="subtle" />
        </div>
      </div>
    </footer>
  );
};
