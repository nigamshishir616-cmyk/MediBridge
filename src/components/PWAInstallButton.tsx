import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'default' | 'subtle';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'default',
  className = '',
}) => {
  const { canPromptInstall, isIOS, showInstallOption, install } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);

  if (!showInstallOption) return null;

  const handleClick = async () => {
    if (canPromptInstall) {
      await install();
    } else if (isIOS) {
      setShowIosGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
          variant === 'default'
            ? 'text-[#0F5C4D] bg-[#E8F2EF] hover:bg-[#D7EAE4] border border-[#0F5C4D]/20'
            : 'text-[#465764] hover:text-[#0F1B24] border border-[#C9D3D9] bg-white hover:bg-[#F7F8F9]'
        } ${className}`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Install App</span>
      </button>

      {showIosGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
        >
          <div
            className="absolute inset-0 bg-[#0F1B24]/40 backdrop-blur-[1px]"
            onClick={() => setShowIosGuide(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-sm bg-white border border-[#E0E6EA] rounded-xl p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="ios-install-title"
                  className="font-display text-xl font-medium text-[#0F1B24]"
                >
                  Install MediBridge
                </h2>
                <p className="mt-1 text-xs text-[#667785]">
                  Add to your iPhone or iPad home screen for quick camera OCR access.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                aria-label="Close install instructions"
                className="inline-flex items-center justify-center w-9 h-9 rounded-md text-[#465764] hover:bg-[#EDF1F3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="space-y-3 text-sm text-[#465764] list-decimal list-inside">
              <li>
                Tap the{' '}
                <span className="inline-flex items-center gap-1 font-medium text-[#0F1B24]">
                  Share <Share className="w-3.5 h-3.5 inline" />
                </span>{' '}
                button in Safari.
              </li>
              <li>
                Scroll down and tap{' '}
                <span className="font-medium text-[#0F1B24]">Add to Home Screen</span>.
              </li>
              <li>
                Tap <span className="font-medium text-[#0F1B24]">Add</span> to launch MediBridge like a native app.
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="w-full min-h-[44px] px-4 py-2.5 text-sm font-medium text-white bg-[#0F5C4D] hover:bg-[#0B463B] rounded-md transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
