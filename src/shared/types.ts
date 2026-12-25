export type PlatformId = 'freefire' | 'pubg' | 'tiktok' | 'facebook';

export type OrderStatus = 'pending' | 'approved' | 'rejected';

export type VisualKind = 'diamond' | 'membership' | 'uc' | 'coin' | 'star';

export interface TopupPackage {
  id: string;
  platform: PlatformId;
  name: string;
  amountLabel: string;
  subtitle?: string;
  priceNpr: number;
  tag?: string;
  visual: VisualKind;
  popular?: boolean;
  available?: boolean;
}

export interface PlatformConfig {
  id: PlatformId;
  name: string;
  shortName: string;
  currencyName: string;
  nepaliName: string;
  description: string;
  accountFieldLabel: string;
  accountFieldPlaceholder: string;
  accountHelperText: string;
  requiresInGameName: boolean;
  inGameNameLabel?: string;
  inGameNamePlaceholder?: string;
  deliveryTime: string;
}

export interface OrderRecord {
  id: string;
  platform: PlatformId;
  platformLabel: string;
  packageId: string;
  packageName: string;
  amountLabel: string;
  priceNpr: number;
  accountId: string;
  accountLabel: string;
  email: string;
  inGameName?: string;
  esewaNumber: string;
  screenshotDataUrl: string;
  status: OrderStatus;
  ownerNote?: string;
  createdAt: string;
  createdAtNpt: string;
  updatedAt: string;
}

export interface TrackedOrderPublic {
  id: string;
  platform: PlatformId;
  platformLabel: string;
  packageName: string;
  amountLabel: string;
  priceNpr: number;
  accountLabel: string;
  accountIdMasked: string;
  emailMasked: string;
  status: OrderStatus;
  ownerNote?: string;
  createdAtNpt: string;
}

export interface StorePublicConfig {
  storeName: string;
  esewaNumber: string;
  esewaQrDataUrl: string | null;
  priceOverrides: Record<string, number>;
  unavailableIds: string[];
  storageMode: 'supabase' | 'local';
}

export interface OwnerOrdersSummary {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  approvedRevenueNpr: number;
  totalVolumeNpr: number;
}

export interface SupabaseHealthInfo {
  configured: boolean;
  connected: boolean;
  projectUrlMasked: string | null;
  ordersTableReady: boolean;
  settingsTableReady: boolean;
  message: string;
}
