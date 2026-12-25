import {useRef, useState} from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ImageUp,
  Loader2,
  Trash2,
} from 'lucide-react';
import {compressImageFile, getPackageImage} from '../lib/media.ts';
import {formatNpr} from '../shared/catalog.ts';
import type {
  PlatformConfig,
  TopupPackage,
  TrackedOrderPublic,
} from '../shared/types.ts';
import {EsewaQrCard} from './EsewaQrCard.tsx';
import {SafeImage} from './SafeImage.tsx';

interface CheckoutPanelProps {
  platform: PlatformConfig;
  selectedPackage: TopupPackage | null;
  effectivePrice: number;
  esewaNumber: string;
  esewaQrDataUrl: string | null;
  onTrackOrder: (orderId: string) => void;
}

export function CheckoutPanel({
  platform,
  selectedPackage,
  effectivePrice,
  esewaNumber,
  esewaQrDataUrl,
  onTrackOrder,
}: CheckoutPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [accountId, setAccountId] = useState('');
  const [inGameName, setInGameName] = useState('');
  const [email, setEmail] = useState('');
  const [screenshotDataUrl, setScreenshotDataUrl] = useState('');
  const [screenshotName, setScreenshotName] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedOrder, setSubmittedOrder] = useState<TrackedOrderPublic | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setCompressing(true);
    try {
      const compressed = await compressImageFile(file, 1080, 0.8);
      setScreenshotDataUrl(compressed);
      setScreenshotName(file.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load screenshot.');
      setScreenshotDataUrl('');
      setScreenshotName('');
    } finally {
      setCompressing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const clearScreenshot = () => {
    setScreenshotDataUrl('');
    setScreenshotName('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleCopyOrderId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      setCopiedId(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPackage) {
      setError('Please select a top-up package first.');
      return;
    }
    if (accountId.trim().length < 3) {
      setError(`Please enter your ${platform.accountFieldLabel}.`);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!screenshotDataUrl) {
      setError('Please upload your eSewa payment screenshot.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          platform: platform.id,
          packageId: selectedPackage.id,
          accountId: accountId.trim(),
          inGameName: platform.requiresInGameName ? inGameName.trim() : '',
          email: email.trim(),
          screenshotDataUrl,
        }),
      });
      const data = (await res.json()) as {
        order?: TrackedOrderPublic;
        error?: string;
      };
      if (!res.ok || !data.order) {
        setError(data.error || 'Could not submit order. Please try again.');
        return;
      }
      setSubmittedOrder(data.order);
      setAccountId('');
      setInGameName('');
      setEmail('');
      clearScreenshot();
    } catch {
      setError('Network error while placing order. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedOrder) {
    return (
      <aside className="rounded-2xl bg-[#131720] border border-white/10 p-6 lg:sticky lg:top-24">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="w-6 h-6 text-[#4ADE80] shrink-0 mt-0.5" />
          <div>
            <h3 className="text-xl font-semibold text-[#F4F6FA]">Order Received</h3>
            <p className="mt-1 text-sm text-[#94A3B8]">
              तपाईंको अर्डर सफलतापूर्वक प्राप्त भयो। Verification takes 5–15 minutes.
            </p>
          </div>
        </div>

        <div className="mt-5 rounded-xl bg-[#0B0D12] border border-white/8 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#94A3B8]">Order ID</span>
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-semibold text-[#FBBF24] tabular-nums">
                {submittedOrder.id}
              </span>
              <button
                type="button"
                onClick={() => handleCopyOrderId(submittedOrder.id)}
                className="text-xs text-[#94A3B8] hover:text-[#F4F6FA] inline-flex items-center gap-1"
              >
                {copiedId ? <Check className="w-3.5 h-3.5 text-[#4ADE80]" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="text-[#94A3B8]">Package</span>
            <span className="text-[#F4F6FA] font-medium">
              {submittedOrder.platformLabel} · {submittedOrder.packageName}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="text-[#94A3B8]">Amount Paid</span>
            <span className="font-mono font-semibold text-[#F4F6FA] tabular-nums">
              {formatNpr(submittedOrder.priceNpr)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="text-[#94A3B8]">Order Time</span>
            <span className="font-mono text-xs text-[#CBD5E1] tabular-nums">
              {submittedOrder.createdAtNpt}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 text-sm pt-2 border-t border-white/8">
            <span className="text-[#94A3B8]">Status</span>
            <span className="text-xs font-medium text-[#FBBF24]">Pending Verification</span>
          </div>
        </div>

        <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={() => onTrackOrder(submittedOrder.id)}
            className="flex-1 px-4 py-2.5 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0D12] text-sm font-semibold transition-colors whitespace-nowrap"
          >
            Track Status
          </button>
          <button
            type="button"
            onClick={() => setSubmittedOrder(null)}
            className="flex-1 px-4 py-2.5 rounded-lg bg-white/6 hover:bg-white/10 text-[#F4F6FA] text-sm font-medium transition-colors whitespace-nowrap"
          >
            Place Another Order
          </button>
        </div>
      </aside>
    );
  }

  return (
    <aside
      id="checkout-panel"
      className="rounded-2xl bg-[#131720] border border-white/10 p-5 sm:p-6 lg:sticky lg:top-24"
    >
      <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/8">
        <div>
          <h3 className="text-lg font-semibold text-[#F4F6FA]">Complete Your Order</h3>
          <p className="text-xs text-[#94A3B8] mt-0.5">{platform.name} · {platform.deliveryTime}</p>
        </div>
      </div>

      {selectedPackage ? (
        <div className="mt-4 flex items-center gap-3.5 rounded-xl bg-[#0B0D12] border border-white/8 p-3">
          <SafeImage
            src={getPackageImage(selectedPackage.visual, selectedPackage.platform)}
            alt={selectedPackage.name}
            fallbackKind={selectedPackage.platform}
            className="w-14 h-14 rounded-lg object-cover shrink-0 bg-[#181D28]"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[#F4F6FA] truncate">{selectedPackage.name}</p>
            <p className="text-xs text-[#94A3B8] truncate">{selectedPackage.amountLabel}</p>
          </div>
          <div className="text-right shrink-0">
            <p className="font-mono text-base font-bold text-[#FBBF24] tabular-nums">
              {formatNpr(effectivePrice)}
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-4 rounded-xl bg-[#0B0D12] border border-dashed border-white/15 p-4 text-sm text-[#94A3B8] text-center">
          Select a package from the list to continue.
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {/* Step 1: Account ID / Username */}
        <div>
          <label
            htmlFor="checkout-account-id"
            className="block text-xs font-medium text-[#CBD5E1] mb-1.5"
          >
            01. {platform.accountFieldLabel} <span className="text-[#F59E0B]">*</span>
          </label>
          <input
            id="checkout-account-id"
            type="text"
            required
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            placeholder={platform.accountFieldPlaceholder}
            className="w-full rounded-lg bg-[#0B0D12] border border-white/12 px-3.5 py-2.5 text-sm text-[#F4F6FA] placeholder:text-[#64748B] font-mono focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
          />
          <p className="mt-1 text-xs text-[#64748B]">{platform.accountHelperText}</p>
        </div>

        {/* Optional In-Game Name for Free Fire & PUBG */}
        {platform.requiresInGameName && (
          <div>
            <label
              htmlFor="checkout-ign"
              className="block text-xs font-medium text-[#CBD5E1] mb-1.5"
            >
              {platform.inGameNameLabel || 'In-Game Name (optional)'}
            </label>
            <input
              id="checkout-ign"
              type="text"
              value={inGameName}
              onChange={(e) => setInGameName(e.target.value)}
              placeholder={platform.inGameNamePlaceholder || 'Player name'}
              className="w-full rounded-lg bg-[#0B0D12] border border-white/12 px-3.5 py-2.5 text-sm text-[#F4F6FA] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
            />
          </div>
        )}

        {/* Email ID */}
        <div>
          <label
            htmlFor="checkout-email"
            className="block text-xs font-medium text-[#CBD5E1] mb-1.5"
          >
            02. Email ID (इमेल आइडी) <span className="text-[#F59E0B]">*</span>
          </label>
          <input
            id="checkout-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@gmail.com"
            className="w-full rounded-lg bg-[#0B0D12] border border-white/12 px-3.5 py-2.5 text-sm text-[#F4F6FA] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
          />
          <p className="mt-1 text-xs text-[#64748B]">Used for order confirmation and status tracking.</p>
        </div>

        {/* eSewa Payment Card */}
        <div>
          <p className="text-xs font-medium text-[#CBD5E1] mb-2">
            03. Pay via eSewa & Upload Screenshot <span className="text-[#F59E0B]">*</span>
          </p>
          <EsewaQrCard
            esewaNumber={esewaNumber}
            qrDataUrl={esewaQrDataUrl}
            amountNpr={selectedPackage ? effectivePrice : 0}
          />
        </div>

        {/* Click-to-upload Payment Screenshot */}
        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/*"
            onChange={handleFileChange}
            className="hidden"
          />

          {!screenshotDataUrl ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={compressing}
              className="w-full rounded-xl border border-dashed border-white/20 hover:border-[#F59E0B]/70 bg-[#0B0D12] hover:bg-[#161B26] px-4 py-6 flex flex-col items-center justify-center gap-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
            >
              {compressing ? (
                <>
                  <Loader2 className="w-6 h-6 text-[#F59E0B] animate-spin" />
                  <span className="text-sm font-medium text-[#CBD5E1]">Processing image...</span>
                </>
              ) : (
                <>
                  <ImageUp className="w-6 h-6 text-[#F59E0B]" />
                  <span className="text-sm font-semibold text-[#F4F6FA]">
                    Upload eSewa Payment Screenshot
                  </span>
                  <span className="text-xs text-[#94A3B8]">
                    Click here to select image (PNG, JPG, WebP) · स्क्रिनसट अपलोड गर्नुहोस्
                  </span>
                </>
              )}
            </button>
          ) : (
            <div className="rounded-xl bg-[#0B0D12] border border-[#60BB46]/40 p-3 flex items-center gap-3">
              <img
                src={screenshotDataUrl}
                alt="eSewa payment screenshot preview"
                className="w-16 h-16 rounded-lg object-cover border border-white/10 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-[#86EFAC]">Screenshot ready</p>
                <p className="text-xs text-[#94A3B8] truncate mt-0.5">{screenshotName || 'payment.jpg'}</p>
                <div className="mt-1.5 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-xs font-medium text-[#FBBF24] hover:underline"
                  >
                    Change image
                  </button>
                  <button
                    type="button"
                    onClick={clearScreenshot}
                    className="text-xs font-medium text-[#F87171] hover:underline inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    Remove
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {error && (
          <p className="text-xs font-medium text-[#F87171] rounded-lg bg-[#7F1D1D]/20 border border-[#F87171]/30 px-3 py-2">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting || !selectedPackage}
          className="w-full py-3 px-4 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-50 text-[#0B0D12] text-sm font-bold tracking-tight transition-colors inline-flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Submitting Order...
            </>
          ) : selectedPackage ? (
            `Place Order · ${formatNpr(effectivePrice)}`
          ) : (
            'Select a Package'
          )}
        </button>

        <p className="text-center text-[11px] text-[#64748B]">
          No game password is ever requested. Order timestamp is saved for verification.
        </p>
      </form>
    </aside>
  );
}
