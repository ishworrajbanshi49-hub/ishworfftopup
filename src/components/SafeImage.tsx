import {useState} from 'react';
import {Coins, Gem, Shield, Star} from 'lucide-react';
import type {PlatformId} from '../shared/types.ts';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackKind?: PlatformId | 'hero';
}

export function SafeImage({src, alt, className = '', fallbackKind = 'freefire'}: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex items-center justify-center bg-[#181D28] text-[#94A3B8] ${className}`}
        aria-label={alt}
      >
        {fallbackKind === 'freefire' && <Gem className="w-8 h-8 text-[#38BDF8]" />}
        {fallbackKind === 'pubg' && <Shield className="w-8 h-8 text-[#F59E0B]" />}
        {fallbackKind === 'tiktok' && <Coins className="w-8 h-8 text-[#FBBF24]" />}
        {fallbackKind === 'facebook' && <Star className="w-8 h-8 text-[#60A5FA]" />}
        {fallbackKind === 'hero' && <Gem className="w-12 h-12 text-[#F59E0B]" />}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
