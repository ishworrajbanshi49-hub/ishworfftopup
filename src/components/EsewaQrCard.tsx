import {useState} from 'react';
import {Check, Copy} from 'lucide-react';
import {formatNpr} from '../shared/catalog.ts';

const DEFAULT_ESEWA_QR_IMAGE = './assets/aistudio/IMG_5885_3692fbe5.jpeg';

interface EsewaQrCardProps {
  esewaNumber: string;
  qrDataUrl: string | null;
  amountNpr: number;
}

export function EsewaQrCard({esewaNumber, qrDataUrl, amountNpr}: EsewaQrCardProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(esewaNumber);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="rounded-xl bg-[#0F1611] border border-[#60BB46]/30 p-4">
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#60BB46]/20">
        <div>
          <p className="text-sm font-semibold text-[#60BB46] tracking-tight">eSewa Payment</p>
          <p className="text-xs text-[#94A3B8]">Send exact amount &amp; upload screenshot</p>
        </div>
        <span className="font-mono text-sm font-semibold text-[#F4F6FA] tabular-nums">
          {formatNpr(amountNpr)}
        </span>
      </div>

      <div className="mt-4 flex flex-col sm:flex-row items-center gap-4">
        <div className="shrink-0 bg-white rounded-lg p-1.5 shadow-sm overflow-hidden">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`eSewa QR for ${esewaNumber}`}
              className="w-40 h-auto object-contain rounded block"
            />
          ) : (
            <div className="relative w-44 aspect-[1169/975] bg-white select-none overflow-hidden">
              <img
                src={DEFAULT_ESEWA_QR_IMAGE}
                alt={`eSewa QR code for Ishwor Rajbanshi ${esewaNumber}`}
                className="w-full h-full object-contain block"
              />
              {/* Keep QR, e-Sewa logo, and number 100% pixel-original; update only the display name */}
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-[78%] bottom-[13%] bg-white flex items-center justify-center"
              >
                <span className="text-[#4F5763] font-bold text-[12px] tracking-[-0.01em] leading-none whitespace-nowrap">
                  Ishwor Rajbanshi
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="flex-1 w-full text-center sm:text-left">
          <p className="text-xs text-[#94A3B8]">eSewa ID / Phone Number</p>
          <div className="mt-1 flex items-center justify-center sm:justify-start gap-2">
            <span className="font-mono text-lg font-semibold text-[#F4F6FA] tabular-nums tracking-wide">
              {esewaNumber}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#60BB46]/15 hover:bg-[#60BB46]/25 text-[#86EFAC] text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60BB46]"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy
                </>
              )}
            </button>
          </div>
          <p className="mt-2 text-xs text-[#94A3B8] leading-relaxed">
            Scan this eSewa QR or send directly to the ID above.
          </p>
        </div>
      </div>
    </div>
  );
}
