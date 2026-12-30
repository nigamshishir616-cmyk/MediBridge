import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:bottom-5 left-4 right-4 md:left-auto md:right-5 z-40 md:max-w-sm bg-[#0F1B24] text-white px-4 py-3 rounded-md shadow-lg text-xs flex items-center gap-2.5"
    >
      <WifiOff className="w-4 h-4 text-[#FBBF24] shrink-0" aria-hidden="true" />
      <span>
        You are offline. Cached views remain readable; OCR scans and live updates resume when reconnected.
      </span>
    </div>
  );
};
