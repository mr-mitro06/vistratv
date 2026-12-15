import { CheckCircle2, Download, Laptop, Share, Smartphone, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';

interface InstallAppModalProps {
  onClose: () => void;
}

export function InstallAppModal({ onClose }: InstallAppModalProps) {
  const { canNativeInstall, isStandalone, promptNativeInstall } = useApp();
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleInstall = async () => {
    const res = await promptNativeInstall();
    if (res === 'accepted') {
      setStatusMsg('VISTRA TV installation started. You can launch it directly from your home screen or desktop.');
    } else if (res === 'dismissed') {
      setStatusMsg('Install dialog cancelled. You can install anytime from the browser bar.');
    } else {
      setStatusMsg(
        'If your browser did not open an automatic prompt, use the manual browser menu steps below.'
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/75 backdrop-blur-xl"
      role="dialog"
      aria-modal="true"
      aria-label="Install VISTRA TV on Device"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="liquid-glass-elevated w-full max-w-lg rounded-[28px] p-5 sm:p-7 text-white relative space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src={`${import.meta.env.BASE_URL}icons/icon-192.png`}
              alt="VISTRA TV icon"
              className="w-14 h-14 rounded-2xl border border-white/25 shadow-lg shrink-0"
            />
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight">
                Install VISTRA TV
              </h2>
              <p className="text-xs sm:text-sm text-white/60 mt-0.5">
                Install as a standalone app on Android, iOS, Windows, macOS, or Linux.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install dialog"
            className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.12] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isStandalone ? (
          <div className="p-4 rounded-2xl bg-white/[0.08] border border-white/[0.18] flex items-center gap-3 text-sm text-white">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>VISTRA TV is already running in standalone installed app mode.</span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => void handleInstall()}
            className="w-full min-h-[44px] px-5 py-2.5 rounded-full glass-pill-active text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-opacity hover:opacity-95"
          >
            <Download className="w-4 h-4" />
            <span>
              {canNativeInstall ? 'Install App on This Device' : 'Install VISTRA TV'}
            </span>
          </button>
        )}

        {statusMsg && (
          <div className="p-3 rounded-2xl bg-white/[0.08] border border-white/[0.16] text-xs text-white/90">
            {statusMsg}
          </div>
        )}

        <div className="space-y-2.5 p-4 rounded-2xl bg-black/40 border border-white/[0.1] text-xs text-white/70 leading-relaxed">
          <div className="flex items-start gap-2.5">
            <Laptop className="w-4 h-4 text-white/85 shrink-0 mt-0.5" />
            <div>
              <strong className="text-white">Chrome / Edge Desktop:</strong> Click the{' '}
              <span className="text-white/90">Install VISTRA TV</span> icon on the right side of the address bar, or open browser menu →{' '}
              <span className="text-white/90">Cast, save, and share → Install VISTRA TV</span>.
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Smartphone className="w-4 h-4 text-white/85 shrink-0 mt-0.5" />
            <div>
              <strong className="text-white">Android Chrome:</strong> Tap <span className="text-white/90">⋮ Menu → Add to home screen → Install</span>. Chrome shows native app install automatically over <code className="px-1 rounded bg-white/10">localhost</code> or <code className="px-1 rounded bg-white/10">https://</code>.
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Share className="w-4 h-4 text-white/85 shrink-0 mt-0.5" />
            <div>
              <strong className="text-white">iOS / iPadOS Safari:</strong> Tap <span className="text-white/90">Share → Add to Home Screen</span>.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
