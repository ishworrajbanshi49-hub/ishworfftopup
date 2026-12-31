import type {PlatformId, VisualKind} from '../shared/types.ts';

export const HERO_BANNER_IMAGE = './src/assets/images/hero_gaming_showcase_1798173174278.jpg';

export const PLATFORM_MEDIA: Record<PlatformId, string> = {
  freefire: './src/assets/images/game_freefire_diamonds_1798173174516.jpg',
  pubg: './src/assets/images/game_pubg_uc_1798173172886.jpg',
  tiktok: './src/assets/images/game_tiktok_coins_1798173174547.jpg',
  facebook: './src/assets/images/game_facebook_stars_1798173174512.jpg',
};

export const MEMBERSHIP_PASS_IMAGE = './src/assets/images/pack_membership_pass_1798173176488.jpg';

export function getPackageImage(visual: VisualKind, platform: PlatformId): string {
  if (visual === 'membership') return MEMBERSHIP_PASS_IMAGE;
  return PLATFORM_MEDIA[platform];
}

export async function compressImageFile(
  file: File,
  maxWidth = 1080,
  quality = 0.82,
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (PNG, JPG, or WebP).');
  }
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Unsupported image format.'));
    el.src = rawDataUrl;
  });

  const scale = img.width > maxWidth ? maxWidth / img.width : 1;
  const targetWidth = Math.max(1, Math.round(img.width * scale));
  const targetHeight = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return rawDataUrl;

  ctx.fillStyle = '#0B0D12';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  return canvas.toDataURL('image/jpeg', quality);
}
