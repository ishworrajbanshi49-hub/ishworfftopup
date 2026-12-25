/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useEffect, useMemo, useState} from 'react';
import {ArrowRight, Lock, Search} from 'lucide-react';
import {CheckoutPanel} from './components/CheckoutPanel.tsx';
import {OwnerPanelModal} from './components/OwnerPanelModal.tsx';
import {SafeImage} from './components/SafeImage.tsx';
import {TrackOrderModal} from './components/TrackOrderModal.tsx';
import {HERO_BANNER_IMAGE, PLATFORM_MEDIA, getPackageImage} from './lib/media.ts';
import {
  BASE_PACKAGES,
  DEFAULT_ESEWA_NUMBER,
  PLATFORMS,
  PLATFORM_MAP,
  STORE_NAME,
  formatNpr,
} from './shared/catalog.ts';
import type {PlatformId, StorePublicConfig, TopupPackage} from './shared/types.ts';

const INITIAL_STORE_CONFIG: StorePublicConfig = {
  storeName: STORE_NAME,
  esewaNumber: DEFAULT_ESEWA_NUMBER,
  esewaQrDataUrl: null,
  priceOverrides: {},
  unavailableIds: [],
  storageMode: 'local',
};

export default function App() {
  const [storeConfig, setStoreConfig] = useState<StorePublicConfig>(INITIAL_STORE_CONFIG);
  const [activePlatform, setActivePlatform] = useState<PlatformId>('freefire');
  const [selectedPackageId, setSelectedPackageId] = useState<string>('ff-100');

  const [trackOpen, setTrackOpen] = useState(false);
  const [trackInitialQuery, setTrackInitialQuery] = useState('');
  const [ownerOpen, setOwnerOpen] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/store')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: StorePublicConfig | null) => {
        if (active && data && data.esewaNumber) {
          setStoreConfig(data);
        }
      })
      .catch(() => {
        // Keep defaults if backend fetch fails transiently
      });
    return () => {
      active = false;
    };
  }, []);

  const currentPlatform = PLATFORM_MAP[activePlatform];

  const platformPackages = useMemo<TopupPackage[]>(() => {
    const unavailable = new Set(storeConfig.unavailableIds);
    return BASE_PACKAGES.filter((pkg) => pkg.platform === activePlatform).map((pkg) => ({
      ...pkg,
      priceNpr: storeConfig.priceOverrides[pkg.id] ?? pkg.priceNpr,
      available: !unavailable.has(pkg.id),
    }));
  }, [activePlatform, storeConfig]);

  const selectedPackage = useMemo<TopupPackage | null>(() => {
    const exact = platformPackages.find((p) => p.id === selectedPackageId && p.available);
    if (exact) return exact;
    return platformPackages.find((p) => p.available) ?? null;
  }, [platformPackages, selectedPackageId]);

  const handleSelectPlatform = (id: PlatformId, scrollToCatalog = false) => {
    setActivePlatform(id);
    const unavailable = new Set(storeConfig.unavailableIds);
    const firstAvailable = BASE_PACKAGES.find(
      (pkg) => pkg.platform === id && !unavailable.has(pkg.id),
    );
    if (firstAvailable) {
      setSelectedPackageId(firstAvailable.id);
    }
    if (scrollToCatalog) {
      window.setTimeout(() => {
        document.getElementById('topup-catalog')?.scrollIntoView({behavior: 'smooth'});
      }, 40);
    }
  };

  const handleSelectPackage = (pkg: TopupPackage) => {
    if (pkg.available === false) return;
    setSelectedPackageId(pkg.id);
    if (window.innerWidth < 1024) {
      window.setTimeout(() => {
        document.getElementById('checkout-panel')?.scrollIntoView({behavior: 'smooth'});
      }, 60);
    }
  };

  const handleOpenTrack = (orderId = '') => {
    setTrackInitialQuery(orderId);
    setTrackOpen(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0D12] text-[#F4F6FA]">
      {/* Top Navigation Bar — strict 3-zone contract */}
      <header className="sticky top-0 z-40 border-b border-white/8 bg-[#0B0D12]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-[#F4F6FA] whitespace-nowrap shrink-0"
          >
            Ishwor FF Topup
          </a>

          {/* Zone 2: 4 concise single-line text nav links */}
          <nav
            aria-label="Platforms"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#94A3B8]"
          >
            {PLATFORMS.map((platform) => (
              <button
                key={platform.id}
                type="button"
                onClick={() => handleSelectPlatform(platform.id, true)}
                className={`transition-colors whitespace-nowrap shrink-0 hover:text-[#F4F6FA] ${
                  activePlatform === platform.id
                    ? 'text-[#FBBF24] underline underline-offset-8 decoration-[#F59E0B]'
                    : ''
                }`}
              >
                {platform.shortName}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 primary action */}
          <button
            type="button"
            onClick={() => handleOpenTrack()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0D12] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
          >
            <Search className="w-3.5 h-3.5" />
            Track Order
          </button>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Section 1: Split Storefront Hero */}
        <section className="border-b border-white/6">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-12 lg:pt-14 lg:pb-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="text-xs font-medium text-[#FBBF24] tracking-wide">
                  ईश्वर एफएफ टपअप · Nepal Instant Top-Up Store
                </p>
                <h1
                  className="mt-3 font-display font-bold tracking-tight text-[#F4F6FA] leading-[1.08]"
                  style={{
                    fontSize: 'clamp(2.25rem, 4.2vw, 3.6rem)',
                    textWrap: 'balance',
                  }}
                >
                  Free Fire Diamonds, PUBG UC &amp; Live Coins at Real Nepal Prices
                </h1>
                <p className="mt-4 text-base text-[#94A3B8] leading-relaxed max-w-xl">
                  Select your package, enter your Player UID or username, pay directly through
                  eSewa (<span className="font-mono text-[#E2E8F0] tabular-nums">{storeConfig.esewaNumber}</span>),
                  and upload the payment screenshot. Orders are verified fast with full timestamp tracking.
                </p>
                <div className="mt-7 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => handleSelectPlatform('freefire', true)}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0D12] text-sm font-bold transition-colors whitespace-nowrap"
                  >
                    Top Up Free Fire
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenTrack()}
                    className="text-sm font-medium text-[#CBD5E1] hover:text-[#F4F6FA] underline underline-offset-4 decoration-white/25 transition-colors whitespace-nowrap"
                  >
                    Check existing order
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="relative w-full h-full min-h-[240px] lg:min-h-[340px] rounded-2xl overflow-hidden border border-white/10 bg-[#131720]">
                  <SafeImage
                    src={HERO_BANNER_IMAGE}
                    alt="Faceted Free Fire diamonds, gold PUBG coins, and VIP membership cards"
                    fallbackKind="hero"
                    className="w-full h-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0D12]/65 via-transparent to-transparent" />
                </div>
              </div>
            </div>

            {/* Clean 4-column trust strip */}
            <div className="mt-10 pt-7 border-t border-white/8 grid grid-cols-2 lg:grid-cols-4 gap-6">
              <div>
                <p className="text-xs text-[#94A3B8]">Official eSewa ID</p>
                <p className="mt-1 font-mono text-base font-semibold text-[#F4F6FA] tabular-nums">
                  {storeConfig.esewaNumber}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#94A3B8]">Delivery Window</p>
                <p className="mt-1 text-base font-semibold text-[#F4F6FA]">5–15 minutes</p>
              </div>
              <div>
                <p className="text-xs text-[#94A3B8]">Account Safety</p>
                <p className="mt-1 text-base font-semibold text-[#F4F6FA]">UID &amp; handle only</p>
              </div>
              <div>
                <p className="text-xs text-[#94A3B8]">Supported Platforms</p>
                <p className="mt-1 text-base font-semibold text-[#F4F6FA]">4 digital stores</p>
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Platform Picker + Contiguous Top-Up Catalog & Checkout */}
        <section id="topup-catalog" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F6FA] tracking-tight">
                Choose Your Game or Platform
              </h2>
              <p className="mt-1.5 text-sm text-[#94A3B8]">
                Click any platform below to view real Nepal market rates and order instantly.
              </p>
            </div>
          </div>

          {/* 4 Platform Selector Cards */}
          <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-4">
            {PLATFORMS.map((platform) => {
              const active = activePlatform === platform.id;
              return (
                <button
                  key={platform.id}
                  type="button"
                  onClick={() => handleSelectPlatform(platform.id)}
                  className={`group text-left rounded-2xl overflow-hidden border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] ${
                    active
                      ? 'bg-[#181D28] border-[#F59E0B]'
                      : 'bg-[#131720] border-white/8 hover:border-white/25'
                  }`}
                >
                  <div className="aspect-[16/10] w-full overflow-hidden bg-[#0F131B]">
                    <SafeImage
                      src={PLATFORM_MEDIA[platform.id]}
                      alt={`${platform.name} ${platform.currencyName}`}
                      fallbackKind={platform.id}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                    />
                  </div>
                  <div className="p-3.5 sm:p-4">
                    <p
                      className={`text-sm font-semibold truncate ${
                        active ? 'text-[#FBBF24]' : 'text-[#F4F6FA]'
                      }`}
                    >
                      {platform.name}
                    </p>
                    <p className="mt-0.5 text-xs text-[#94A3B8] truncate">
                      {platform.nepaliName} · {platform.currencyName}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Platform Packages + Sticky Checkout */}
          <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left: Package Catalog Grid */}
            <div className="lg:col-span-7 space-y-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-white/8">
                <div>
                  <h3 className="font-display text-xl sm:text-2xl font-semibold text-[#F4F6FA]">
                    {currentPlatform.name} {currentPlatform.currencyName}
                  </h3>
                  <p className="mt-1 text-sm text-[#94A3B8]">{currentPlatform.description}</p>
                </div>
                <span className="text-xs text-[#94A3B8] whitespace-nowrap shrink-0">
                  {platformPackages.length} packages
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {platformPackages.map((pkg) => {
                  const isSelected = selectedPackage?.id === pkg.id;
                  const unavailable = pkg.available === false;
                  return (
                    <button
                      key={pkg.id}
                      type="button"
                      disabled={unavailable}
                      onClick={() => handleSelectPackage(pkg)}
                      className={`group flex flex-col text-left rounded-xl overflow-hidden border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] ${
                        unavailable
                          ? 'bg-[#11141B] border-white/5 opacity-50 cursor-not-allowed'
                          : isSelected
                          ? 'bg-[#181D28] border-[#F59E0B] -translate-y-0.5'
                          : 'bg-[#131720] border-white/8 hover:border-white/25 hover:-translate-y-0.5'
                      }`}
                    >
                      <div className="aspect-square w-full overflow-hidden bg-[#0F131B]">
                        <SafeImage
                          src={getPackageImage(pkg.visual, pkg.platform)}
                          alt={pkg.name}
                          fallbackKind={pkg.platform}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                        />
                      </div>

                      <div className="flex-1 w-full p-3.5 flex flex-col justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-medium text-[#94A3B8] min-h-[16px]">
                            {unavailable
                              ? 'Out of stock'
                              : pkg.tag || currentPlatform.currencyName}
                          </div>
                          <p className="mt-0.5 text-sm font-semibold text-[#F4F6FA] leading-snug">
                            {pkg.name}
                          </p>
                          <p className="mt-0.5 text-xs text-[#94A3B8] line-clamp-1">
                            {pkg.amountLabel}
                          </p>
                        </div>

                        <div className="pt-2 border-t border-white/6 flex items-baseline justify-between gap-1">
                          <span
                            className={`font-mono text-sm font-bold tabular-nums ${
                              isSelected ? 'text-[#FBBF24]' : 'text-[#F4F6FA]'
                            }`}
                          >
                            {formatNpr(pkg.priceNpr)}
                          </span>
                          {isSelected && (
                            <span className="text-[11px] font-medium text-[#FBBF24]">Selected</span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right: Contiguous Sticky Checkout Module */}
            <div className="lg:col-span-5">
              <CheckoutPanel
                platform={currentPlatform}
                selectedPackage={selectedPackage}
                effectivePrice={selectedPackage?.priceNpr ?? 0}
                esewaNumber={storeConfig.esewaNumber}
                esewaQrDataUrl={storeConfig.esewaQrDataUrl}
                onTrackOrder={handleOpenTrack}
              />
            </div>
          </div>
        </section>

        {/* Section 3: How It Works */}
        <section className="border-t border-white/8 bg-[#0E1118]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
            <h2 className="font-display text-2xl font-bold text-[#F4F6FA] tracking-tight">
              How Ordering Works
            </h2>
            <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-8">
              <div>
                <p className="font-mono text-xs text-[#FBBF24]">01</p>
                <h3 className="mt-2 text-base font-semibold text-[#F4F6FA]">Pick a Package</h3>
                <p className="mt-1.5 text-sm text-[#94A3B8] leading-relaxed">
                  Choose Free Fire Diamonds, Weekly or Monthly membership, PUBG UC, TikTok Coins,
                  or Facebook Stars and enter your ID and email.
                </p>
              </div>
              <div>
                <p className="font-mono text-xs text-[#FBBF24]">02</p>
                <h3 className="mt-2 text-base font-semibold text-[#F4F6FA]">
                  Send Payment via eSewa
                </h3>
                <p className="mt-1.5 text-sm text-[#94A3B8] leading-relaxed">
                  Transfer the exact package amount to eSewa{' '}
                  <span className="font-mono text-[#E2E8F0] tabular-nums">
                    {storeConfig.esewaNumber}
                  </span>{' '}
                  or scan the QR code shown inside checkout.
                </p>
              </div>
              <div>
                <p className="font-mono text-xs text-[#FBBF24]">03</p>
                <h3 className="mt-2 text-base font-semibold text-[#F4F6FA]">
                  Upload Screenshot &amp; Receive
                </h3>
                <p className="mt-1.5 text-sm text-[#94A3B8] leading-relaxed">
                  Tap the upload box to attach your payment screenshot and place your order. Your
                  timestamped order goes straight to the Owner Panel for verification.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer / Info Section with Owner Panel access */}
      <footer className="border-t border-white/8 bg-[#090B0F]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div>
              <p className="font-display text-lg font-bold text-[#F4F6FA]">Ishwor FF Topup</p>
              <p className="mt-2 text-sm text-[#94A3B8] leading-relaxed">
                ईश्वर एफएफ टपअप — Trusted digital top-up store for Nepal gamers and creators.
              </p>
            </div>

            <div>
              <p className="text-xs font-semibold text-[#CBD5E1]">Platforms</p>
              <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-2 text-sm text-[#94A3B8]">
                {PLATFORMS.map((platform) => (
                  <button
                    key={platform.id}
                    type="button"
                    onClick={() => handleSelectPlatform(platform.id, true)}
                    className="hover:text-[#F4F6FA] transition-colors"
                  >
                    {platform.shortName}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-[#CBD5E1]">Payment &amp; Info</p>
              <p className="mt-2 text-sm text-[#94A3B8]">
                eSewa ID:{' '}
                <span className="font-mono text-[#F4F6FA] tabular-nums">
                  {storeConfig.esewaNumber}
                </span>
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => handleOpenTrack()}
                  className="text-xs font-medium text-[#CBD5E1] hover:text-[#F4F6FA] underline underline-offset-4 decoration-white/25"
                >
                  Track Order
                </button>
                <button
                  type="button"
                  onClick={() => setOwnerOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FBBF24] hover:text-[#FDE68A] transition-colors"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Owner Panel
                </button>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-white/6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#64748B]">
            <span>© {new Date().getFullYear()} Ishwor FF Topup · All orders logged in NPT</span>
            <span>eSewa Verified · Instant Support</span>
          </div>
        </div>
      </footer>

      <TrackOrderModal
        open={trackOpen}
        onClose={() => setTrackOpen(false)}
        initialQuery={trackInitialQuery}
      />

      <OwnerPanelModal
        open={ownerOpen}
        onClose={() => setOwnerOpen(false)}
        storeConfig={storeConfig}
        onConfigUpdated={setStoreConfig}
      />
    </div>
  );
}
