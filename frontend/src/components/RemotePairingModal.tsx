import { Check, Copy, Laptop, RefreshCw, Smartphone, Wifi, X } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { fetchRemoteInfo } from '../services/api';

interface RemotePairingModalProps {
  roomCode: string;
  remoteCount: number;
  onClose: () => void;
  onRegenerateRoom: () => void;
  onSwitchToPhoneRemote: () => void;
}

export function RemotePairingModal({
  roomCode,
  remoteCount,
  onClose,
  onRegenerateRoom,
  onSwitchToPhoneRemote
}: RemotePairingModalProps) {
  const [lanUrls, setLanUrls] = useState<string[]>([]);
  const [selectedUrl, setSelectedUrl] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [staticMode, setStaticMode] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchRemoteInfo(roomCode)
      .then((info) => {
        if (!active) return;
        setStaticMode(Boolean(info.staticMode));
        const urls =
          info.lanUrls.length > 0
            ? info.lanUrls
            : [`${window.location.origin}${import.meta.env.BASE_URL || '/'}?remote=${encodeURIComponent(roomCode)}`];
        setLanUrls(urls);
        setSelectedUrl(urls[0]);
      })
      .catch(() => {
        if (!active) return;
        const fallback = `${window.location.origin}/?remote=${encodeURIComponent(roomCode)}`;
        setLanUrls([fallback]);
        setSelectedUrl(fallback);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [roomCode]);

  useEffect(() => {
    if (!selectedUrl) return;
    let active = true;
    QRCode.toDataURL(selectedUrl, {
      width: 240,
      margin: 2,
      color: {
        dark: '#090B10',
        light: '#F4F6FA'
      }
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [selectedUrl]);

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

  const handleCopy = async () => {
    if (!selectedUrl) return;
    try {
      await navigator.clipboard.writeText(selectedUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures on non-HTTPS LAN origins
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xl"
      role="dialog"
      aria-modal="true"
      aria-label="Pair Phone Wi-Fi Remote"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="liquid-glass-elevated w-full max-w-2xl rounded-[28px] p-5 sm:p-7 text-white relative overflow-hidden">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.08] border border-white/[0.14] text-xs font-medium text-white/80 mb-2.5">
              <Wifi className="w-3.5 h-3.5" />
              Same-Wi-Fi Multi-Device Control
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
              Phone Remote for Windows TV
            </h2>
            <p className="text-xs sm:text-sm text-white/60 mt-1">
              Scan with your phone camera on the same Wi-Fi to turn your mobile into a live touch remote.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close remote pairing dialog"
            className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.12] flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[220px_1fr] gap-5 items-center">
          <div className="flex flex-col items-center justify-center p-3.5 rounded-2xl bg-white/[0.05] border border-white/[0.1]">
            {loading || !qrDataUrl ? (
              <div className="w-[188px] h-[188px] rounded-xl bg-white/10 animate-pulse flex items-center justify-center text-xs text-white/50">
                Generating QR…
              </div>
            ) : (
              <img
                src={qrDataUrl}
                alt={`QR code for room ${roomCode}`}
                className="w-[188px] h-[188px] rounded-xl object-contain"
              />
            )}
            <div className="mt-3 flex items-center gap-2 text-xs text-white/70">
              <span
                className={`w-2 h-2 rounded-full ${
                  remoteCount > 0 ? 'bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]' : 'bg-white/30'
                }`}
              />
              <span>
                {remoteCount > 0
                  ? `${remoteCount} phone ${remoteCount === 1 ? 'remote' : 'remotes'} paired`
                  : 'Waiting for phone connection'}
              </span>
            </div>
          </div>

          <div className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.1] flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-white/50 font-semibold">
                  TV Room Code
                </p>
                <p className="text-2xl font-bold tracking-[0.22em] text-white mt-0.5 font-mono">
                  {roomCode}
                </p>
              </div>
              <button
                type="button"
                onClick={onRegenerateRoom}
                className="px-3 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.12] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                New Code
              </button>
            </div>

            {lanUrls.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-white/60">
                    Local Wi-Fi Address {lanUrls.length > 1 ? `(${lanUrls.length} adapters)` : ''}
                  </span>
                  {lanUrls.length > 1 && (
                    <div className="flex items-center gap-1">
                      {lanUrls.map((url, idx) => (
                        <button
                          key={url}
                          type="button"
                          onClick={() => setSelectedUrl(url)}
                          className={`px-2 py-0.5 rounded-md text-[11px] transition-colors ${
                            selectedUrl === url
                              ? 'bg-white text-black font-semibold'
                              : 'bg-white/10 text-white/70 hover:bg-white/15'
                          }`}
                        >
                          LAN {idx + 1}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <code className="flex-1 min-w-0 truncate px-3 py-2 rounded-xl bg-black/45 border border-white/[0.1] text-xs text-white/85 font-mono">
                    {selectedUrl}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="px-3 py-2 rounded-xl bg-white/[0.1] hover:bg-white/[0.18] border border-white/[0.14] text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            )}

            <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.08] text-xs text-white/65 space-y-1.5 leading-relaxed">
              <div className="flex items-center gap-2 text-white/85 font-medium">
                <Laptop className="w-3.5 h-3.5" />
                <span>Includes live scrolling trackpad, D-Pad, channels, volume & 2 Mbps booster</span>
              </div>
              <p>
                {staticMode
                  ? 'Phone-to-TV Wi-Fi relay requires running the local Node server (start.bat or npm start). Static web hosting runs browser-only playback.'
                  : 'Ensure Windows Firewall allows port 4173 on your local network if your phone cannot reach the address above.'}
              </p>
            </div>

            <button
              type="button"
              onClick={onSwitchToPhoneRemote}
              className="w-full py-2.5 px-4 rounded-xl bg-white text-black hover:bg-white/90 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Smartphone className="w-4 h-4" />
              Open Phone Remote Mode on This Device
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
