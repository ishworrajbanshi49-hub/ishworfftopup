import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Prefer IPv4 DNS resolution to prevent slow IPv6 fallback timeouts in containers
dns.setDefaultResultOrder('ipv4first');
import dotenv from 'dotenv';
import express from 'express';
import type {NextFunction, Request, Response} from 'express';
import {createClient} from '@supabase/supabase-js';
import type {SupabaseClient} from '@supabase/supabase-js';
import {
  BASE_PACKAGES,
  DEFAULT_ESEWA_NUMBER,
  PLATFORM_MAP,
  STORE_NAME,
} from './src/shared/catalog.ts';
import type {
  OrderRecord,
  OrderStatus,
  OwnerOrdersSummary,
  PlatformId,
  StorePublicConfig,
  SupabaseHealthInfo,
  TrackedOrderPublic,
} from './src/shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env.local first, then .env (existing process.env values from Secrets always take priority)
dotenv.config({path: path.resolve(__dirname, '.env.local')});
dotenv.config({path: path.resolve(__dirname, '.env')});

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const DATA_DIR = path.resolve(__dirname, 'data');
const DATA_FILE = path.resolve(DATA_DIR, 'store.json');

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 8;

const DEFAULT_OWNER_SALT = 'ishwor-ff-owner-2026';
const DEFAULT_OWNER_EMAIL_SHA256 =
  'c89e90dbd35383443595b48310424e2694265517fd05b8aa01331355289b5785';
const DEFAULT_OWNER_PIN_SCRYPT =
  'f44b22838e2f0402d1217970e40eb8c31666b9e91186e278d9172f5eaa5b3dff';

const ALLOWED_PLATFORMS = new Set<string>(['freefire', 'pubg', 'tiktok', 'facebook']);
const ALLOWED_STATUSES = new Set<string>(['pending', 'approved', 'rejected']);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SAFE_DATA_IMAGE_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_SCREENSHOT_CHARS = 3_500_000;
const MAX_QR_CHARS = 2_000_000;

interface PersistedSettings {
  esewaNumber: string;
  esewaQrDataUrl: string | null;
  priceOverrides: Record<string, number>;
  unavailableIds: string[];
}

interface LocalStoreState {
  orders: OrderRecord[];
  settings: PersistedSettings;
}

interface SupabaseOrderRow {
  id: string;
  platform: PlatformId;
  platform_label: string;
  package_id: string;
  package_name: string;
  amount_label: string;
  price_npr: number;
  account_id: string;
  account_label: string;
  email: string;
  in_game_name: string | null;
  esewa_number: string;
  screenshot_data_url: string | null;
  status: OrderStatus;
  owner_note: string | null;
  created_at: string;
  created_at_npt: string;
  updated_at: string;
}

interface SessionEntry {
  email: string;
  expiresAt: number;
}

interface LoginAttemptEntry {
  count: number;
  resetAt: number;
}

const sessions = new Map<string, SessionEntry>();
const loginAttempts = new Map<string, LoginAttemptEntry>();

function cleanEnvValue(raw: string | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim();
}

function normalizeSupabaseUrl(raw: string): string {
  const cleaned = cleanEnvValue(raw).replace(/\/+$/, '');
  if (!cleaned) return '';

  // Guard against mistakenly pasting a Supabase API key into SUPABASE_URL
  if (/^(sb_secret_|sb_publishable_|eyJ)/i.test(cleaned)) {
    console.error(
      '[supabase] SUPABASE_URL appears to contain an API key instead of a project URL. Expected format: https://<project-ref>.supabase.co',
    );
    return '';
  }

  // Bare Supabase project ref
  if (/^[a-z0-9]{16,32}$/i.test(cleaned)) {
    return `https://${cleaned.toLowerCase()}.supabase.co`;
  }

  // Supabase Dashboard URL (e.g. https://supabase.com/dashboard/project/<ref>)
  const dashboardMatch = cleaned.match(/supabase\.com\/dashboard\/project\/([a-z0-9]{16,32})/i);
  if (dashboardMatch) {
    return `https://${dashboardMatch[1].toLowerCase()}.supabase.co`;
  }

  // Host without protocol
  const withProtocol = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  try {
    const parsed = new URL(withProtocol);
    // Missing .supabase.co suffix
    if (!parsed.hostname.includes('.') && /^[a-z0-9]{16,32}$/i.test(parsed.hostname)) {
      return `https://${parsed.hostname.toLowerCase()}.supabase.co`;
    }
    // Strip any extra path like /rest/v1 or /auth/v1
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return withProtocol;
  }
}

function cleanSupabaseKey(raw: string | undefined): string {
  const cleaned = cleanEnvValue(raw);
  return cleaned.replace(/^Bearer\s+/i, '').trim();
}

function maskSupabaseHost(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.hostname;
  } catch {
    return null;
  }
}

function initSupabaseClient(): {
  client: SupabaseClient | null;
  url: string;
  keySource: string | null;
  urlSource: string | null;
  isPublishableKeyOnly: boolean;
} {
  const urlCandidates: Array<[string, string | undefined]> = [
    ['SUPABASE_URL', process.env.SUPABASE_URL],
    ['SUPABASE_PROJECT_URL', process.env.SUPABASE_PROJECT_URL],
    ['VITE_SUPABASE_URL', process.env.VITE_SUPABASE_URL],
    ['NEXT_PUBLIC_SUPABASE_URL', process.env.NEXT_PUBLIC_SUPABASE_URL],
  ];
  const matchedUrl = urlCandidates.find(([, val]) => Boolean(val && cleanEnvValue(val)));
  const url = normalizeSupabaseUrl(matchedUrl?.[1] || '');

  const keyCandidates: Array<[string, string | undefined]> = [
    ['SUPABASE_SECRET_KEY', process.env.SUPABASE_SECRET_KEY],
    ['SUPABASE_SERVICE_ROLE_KEY', process.env.SUPABASE_SERVICE_ROLE_KEY],
    ['SUPABASE_SERVICE_KEY', process.env.SUPABASE_SERVICE_KEY],
    ['SUPABASE_KEY', process.env.SUPABASE_KEY],
    ['SUPABASE_ANON_KEY', process.env.SUPABASE_ANON_KEY],
    ['SUPABASE_PUBLISHABLE_KEY', process.env.SUPABASE_PUBLISHABLE_KEY],
  ];
  const matchedKey = keyCandidates.find(([, val]) => Boolean(val && cleanSupabaseKey(val)));
  const key = cleanSupabaseKey(matchedKey?.[1]);
  const isPublishableKeyOnly =
    Boolean(matchedKey) &&
    (matchedKey?.[0] === 'SUPABASE_ANON_KEY' ||
      matchedKey?.[0] === 'SUPABASE_PUBLISHABLE_KEY' ||
      key.startsWith('sb_publishable_'));

  if (!url || !key) {
    return {
      client: null,
      url: '',
      keySource: matchedKey?.[0] || null,
      urlSource: matchedUrl?.[0] || null,
      isPublishableKeyOnly: false,
    };
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        client: null,
        url: '',
        keySource: matchedKey?.[0] || null,
        urlSource: matchedUrl?.[0] || null,
        isPublishableKeyOnly,
      };
    }
    const client = createClient(url, key, {
      auth: {persistSession: false, autoRefreshToken: false},
      global: {
        fetch: async (input, init) => {
          try {
            return await fetch(input, init);
          } catch (err) {
            const cause =
              err instanceof Error && 'cause' in err
                ? (err as {cause?: {code?: string; message?: string}}).cause
                : undefined;
            const detail = cause ? ` (${cause.code || ''} ${cause.message || ''})` : '';
            console.error(
              `[supabase] fetch failed for host=${parsed.hostname}: ${err instanceof Error ? err.message : String(err)}${detail}`,
            );
            throw err;
          }
        },
      },
    });
    return {
      client,
      url,
      keySource: matchedKey?.[0] || null,
      urlSource: matchedUrl?.[0] || null,
      isPublishableKeyOnly,
    };
  } catch {
    return {
      client: null,
      url: '',
      keySource: matchedKey?.[0] || null,
      urlSource: matchedUrl?.[0] || null,
      isPublishableKeyOnly,
    };
  }
}

const supabaseBundle = initSupabaseClient();
const supabase = supabaseBundle.client;
const SUPABASE_URL_RESOLVED = supabaseBundle.url;
const STORAGE_MODE: 'supabase' | 'local' = supabase ? 'supabase' : 'local';

async function checkSupabaseHealth(): Promise<SupabaseHealthInfo> {
  if (!supabase) {
    const missing: string[] = [];
    if (!supabaseBundle.urlSource) missing.push('SUPABASE_URL');
    if (!supabaseBundle.keySource) missing.push('SUPABASE_SECRET_KEY');
    return {
      configured: false,
      connected: false,
      projectUrlMasked: null,
      ordersTableReady: false,
      settingsTableReady: false,
      message: `Missing server environment variable(s): ${missing.join(', ')}. Add them in Settings -> Secrets and restart.`,
    };
  }

  let ordersTableReady = false;
  let settingsTableReady = false;
  const errors: string[] = [];

  try {
    const {error} = await supabase
      .schema('public')
      .from('orders')
      .select('id', {head: true, count: 'exact'});
    if (!error) {
      ordersTableReady = true;
    } else {
      errors.push(`orders: ${error.message}`);
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : 'orders query failed');
  }

  try {
    const {error} = await supabase
      .schema('public')
      .from('store_settings')
      .select('key', {head: true, count: 'exact'});
    if (!error) {
      settingsTableReady = true;
    } else {
      errors.push(`store_settings: ${error.message}`);
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : 'store_settings query failed');
  }

  const connected = ordersTableReady && settingsTableReady;
  return {
    configured: true,
    connected,
    projectUrlMasked: maskSupabaseHost(SUPABASE_URL_RESOLVED),
    ordersTableReady,
    settingsTableReady,
    message: connected
      ? 'Connected live to Supabase PostgreSQL. Every order and screenshot syncs directly.'
      : `Connected to Supabase, but database tables need setup: ${errors.join(' · ')}. Run supabase/schema.sql in Supabase SQL Editor.`,
  };
}

function defaultSettings(): PersistedSettings {
  return {
    esewaNumber: (process.env.ESEWA_NUMBER || DEFAULT_ESEWA_NUMBER).trim(),
    esewaQrDataUrl: null,
    priceOverrides: {},
    unavailableIds: [],
  };
}

function ensureLocalStore(): LocalStoreState {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, {recursive: true});
  }
  if (!fs.existsSync(DATA_FILE)) {
    const initial: LocalStoreState = {
      orders: [],
      settings: defaultSettings(),
    };
    fs.writeFileSync(DATA_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalStoreState>;
    const defaults = defaultSettings();
    return {
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      settings: {
        esewaNumber:
          typeof parsed.settings?.esewaNumber === 'string' &&
          parsed.settings.esewaNumber.trim()
            ? parsed.settings.esewaNumber.trim()
            : defaults.esewaNumber,
        esewaQrDataUrl:
          typeof parsed.settings?.esewaQrDataUrl === 'string' &&
          SAFE_DATA_IMAGE_REGEX.test(parsed.settings.esewaQrDataUrl)
            ? parsed.settings.esewaQrDataUrl
            : null,
        priceOverrides:
          parsed.settings?.priceOverrides &&
          typeof parsed.settings.priceOverrides === 'object'
            ? parsed.settings.priceOverrides
            : {},
        unavailableIds: Array.isArray(parsed.settings?.unavailableIds)
          ? parsed.settings.unavailableIds.filter((v): v is string => typeof v === 'string')
          : [],
      },
    };
  } catch {
    return {orders: [], settings: defaultSettings()};
  }
}

function saveLocalStore(state: LocalStoreState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, {recursive: true});
  }
  const tmpFile = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, DATA_FILE);
}

function rowToOrder(row: SupabaseOrderRow): OrderRecord {
  return {
    id: row.id,
    platform: row.platform,
    platformLabel: row.platform_label,
    packageId: row.package_id,
    packageName: row.package_name,
    amountLabel: row.amount_label,
    priceNpr: row.price_npr,
    accountId: row.account_id,
    accountLabel: row.account_label,
    email: row.email,
    inGameName: row.in_game_name ?? undefined,
    esewaNumber: row.esewa_number,
    screenshotDataUrl: row.screenshot_data_url ?? '',
    status: row.status,
    ownerNote: row.owner_note ?? undefined,
    createdAt: row.created_at,
    createdAtNpt: row.created_at_npt,
    updatedAt: row.updated_at,
  };
}

function orderToRow(order: OrderRecord): SupabaseOrderRow {
  return {
    id: order.id,
    platform: order.platform,
    platform_label: order.platformLabel,
    package_id: order.packageId,
    package_name: order.packageName,
    amount_label: order.amountLabel,
    price_npr: order.priceNpr,
    account_id: order.accountId,
    account_label: order.accountLabel,
    email: order.email,
    in_game_name: order.inGameName ?? null,
    esewa_number: order.esewaNumber,
    screenshot_data_url: order.screenshotDataUrl || null,
    status: order.status,
    owner_note: order.ownerNote ?? null,
    created_at: order.createdAt,
    created_at_npt: order.createdAtNpt,
    updated_at: order.updatedAt,
  };
}

async function getSettings(): Promise<PersistedSettings> {
  if (supabase) {
    const {data, error} = await supabase
      .schema('public')
      .from('store_settings')
      .select('value')
      .eq('key', 'store_config')
      .maybeSingle();
    if (!error && data && data.value && typeof data.value === 'object') {
      const val = data.value as Partial<PersistedSettings>;
      const defaults = defaultSettings();
      return {
        esewaNumber:
          typeof val.esewaNumber === 'string' && val.esewaNumber.trim()
            ? val.esewaNumber.trim()
            : defaults.esewaNumber,
        esewaQrDataUrl:
          typeof val.esewaQrDataUrl === 'string' &&
          SAFE_DATA_IMAGE_REGEX.test(val.esewaQrDataUrl)
            ? val.esewaQrDataUrl
            : null,
        priceOverrides:
          val.priceOverrides && typeof val.priceOverrides === 'object'
            ? val.priceOverrides
            : {},
        unavailableIds: Array.isArray(val.unavailableIds)
          ? val.unavailableIds.filter((v): v is string => typeof v === 'string')
          : [],
      };
    }
    return defaultSettings();
  }
  return ensureLocalStore().settings;
}

async function saveSettings(settings: PersistedSettings): Promise<void> {
  if (supabase) {
    const {error} = await supabase
      .schema('public')
      .from('store_settings')
      .upsert({
        key: 'store_config',
        value: settings,
        updated_at: new Date().toISOString(),
      });
    if (error) {
      throw new Error(`Supabase settings update failed: ${error.message}`);
    }
    return;
  }
  const state = ensureLocalStore();
  state.settings = settings;
  saveLocalStore(state);
}

async function listOrders(): Promise<OrderRecord[]> {
  if (supabase) {
    const {data, error} = await supabase
      .schema('public')
      .from('orders')
      .select('*')
      .order('created_at', {ascending: false});
    if (error) {
      throw new Error(`Supabase order read failed: ${error.message}`);
    }
    return (data as SupabaseOrderRow[]).map(rowToOrder);
  }
  const state = ensureLocalStore();
  return [...state.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

async function insertOrder(order: OrderRecord): Promise<OrderRecord> {
  if (supabase) {
    let candidate = order;
    for (let attempt = 0; attempt < 3; attempt++) {
      const {data, error} = await supabase
        .schema('public')
        .from('orders')
        .insert(orderToRow(candidate))
        .select('*')
        .single();
      if (!error && data) {
        console.log(`[orders] Saved ${candidate.id} to Supabase public.orders`);
        return rowToOrder(data as SupabaseOrderRow);
      }
      // Retry with a fresh Order ID if a rare primary key collision occurs
      if (error?.code === '23505' && attempt < 2) {
        candidate = {...candidate, id: generateOrderId()};
        continue;
      }
      console.error('[orders] Supabase public.orders insert failed:', error?.code, error?.message);
      throw new Error(
        `Supabase public.orders insert failed: ${error?.message || 'Unknown error'}`,
      );
    }
    throw new Error('Could not generate a unique order ID.');
  }
  const state = ensureLocalStore();
  state.orders.unshift(order);
  saveLocalStore(state);
  console.log(
    `[orders] Saved ${order.id} to local data/store.json (Supabase env vars not configured)`,
  );
  return order;
}

async function updateOrderStatus(
  id: string,
  status: OrderStatus,
  ownerNote?: string,
): Promise<OrderRecord | null> {
  const updatedAt = new Date().toISOString();
  if (supabase) {
    const {data, error} = await supabase
      .schema('public')
      .from('orders')
      .update({
        status,
        owner_note: ownerNote ?? null,
        updated_at: updatedAt,
      })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) {
      throw new Error(`Supabase order update failed: ${error.message}`);
    }
    return data ? rowToOrder(data as SupabaseOrderRow) : null;
  }
  const state = ensureLocalStore();
  const target = state.orders.find((o) => o.id === id);
  if (!target) return null;
  target.status = status;
  target.ownerNote = ownerNote || undefined;
  target.updatedAt = updatedAt;
  saveLocalStore(state);
  return target;
}

async function deleteOrderById(id: string): Promise<boolean> {
  if (supabase) {
    const {error, count} = await supabase
      .schema('public')
      .from('orders')
      .delete({count: 'exact'})
      .eq('id', id);
    if (error) {
      throw new Error(`Supabase order delete failed: ${error.message}`);
    }
    return (count ?? 0) > 0;
  }
  const state = ensureLocalStore();
  const before = state.orders.length;
  state.orders = state.orders.filter((o) => o.id !== id);
  if (state.orders.length === before) return false;
  saveLocalStore(state);
  return true;
}

function formatNepalTimestamp(date: Date): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kathmandu',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(date) + ' NPT';
  } catch {
    return date.toISOString();
  }
}

function generateOrderId(): string {
  const num = crypto.randomInt(100000, 999999);
  return `IFF-${num}`;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

function maskAccountId(accountId: string): string {
  if (accountId.length <= 4) return '****';
  return `${accountId.slice(0, 2)}***${accountId.slice(-2)}`;
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function safeEqualText(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function verifyOwnerCredentials(emailInput: string, pinInput: string): boolean {
  const email = emailInput.trim().toLowerCase();
  const pin = pinInput.trim();
  if (!email || !pin) return false;

  const envEmail = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
  const envPin = (process.env.OWNER_PIN || '').trim();

  if (envEmail && envPin) {
    return safeEqualText(email, envEmail) && safeEqualText(pin, envPin);
  }

  const emailHash = crypto.createHash('sha256').update(email).digest('hex');
  const pinHash = crypto
    .scryptSync(pin, DEFAULT_OWNER_SALT, 32)
    .toString('hex');

  return (
    safeEqualHex(emailHash, DEFAULT_OWNER_EMAIL_SHA256) &&
    safeEqualHex(pinHash, DEFAULT_OWNER_PIN_SCRYPT)
  );
}

function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token.length > 0 ? token : null;
}

function requireOwnerAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({error: 'Owner authentication required.'});
    return;
  }
  const session = sessions.get(token);
  if (!session || session.expiresAt < Date.now()) {
    sessions.delete(token);
    res.status(401).json({error: 'Session expired. Please sign in again.'});
    return;
  }
  next();
}

function computeSummary(orders: OrderRecord[]): OwnerOrdersSummary {
  const summary: OwnerOrdersSummary = {
    total: orders.length,
    pending: 0,
    approved: 0,
    rejected: 0,
    approvedRevenueNpr: 0,
    totalVolumeNpr: 0,
  };
  for (const order of orders) {
    summary.totalVolumeNpr += order.priceNpr;
    if (order.status === 'pending') summary.pending += 1;
    if (order.status === 'approved') {
      summary.approved += 1;
      summary.approvedRevenueNpr += order.priceNpr;
    }
    if (order.status === 'rejected') summary.rejected += 1;
  }
  return summary;
}

function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmed = str.replace(/\r?\n/g, ' ');
  const safe = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${safe.replace(/"/g, '""')}"`;
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({limit: '6mb'}));

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Hosting health check (no secrets or PII exposed)
  app.get('/api/health', (_req, res) => {
    res.json({ok: true, storageMode: STORAGE_MODE});
  });

  // Public store config
  app.get('/api/store', async (_req, res) => {
    try {
      const settings = await getSettings();
      const payload: StorePublicConfig = {
        storeName: STORE_NAME,
        esewaNumber: settings.esewaNumber,
        esewaQrDataUrl: settings.esewaQrDataUrl,
        priceOverrides: settings.priceOverrides,
        unavailableIds: settings.unavailableIds,
        storageMode: STORAGE_MODE,
      };
      res.json(payload);
    } catch {
      res.status(500).json({error: 'Unable to load store configuration.'});
    }
  });

  // Create customer top-up order
  app.post('/api/orders', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const platform = typeof body.platform === 'string' ? body.platform.trim() : '';
      const packageId = typeof body.packageId === 'string' ? body.packageId.trim() : '';
      const accountId = typeof body.accountId === 'string' ? body.accountId.trim() : '';
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const inGameName =
        typeof body.inGameName === 'string' ? body.inGameName.trim().slice(0, 60) : '';
      const screenshotDataUrl =
        typeof body.screenshotDataUrl === 'string' ? body.screenshotDataUrl.trim() : '';

      if (!ALLOWED_PLATFORMS.has(platform)) {
        res.status(400).json({error: 'Please select a valid platform.'});
        return;
      }

      const pkg = BASE_PACKAGES.find(
        (item) => item.id === packageId && item.platform === platform,
      );
      if (!pkg) {
        res.status(400).json({error: 'Selected package is not available.'});
        return;
      }

      const settings = await getSettings();
      if (settings.unavailableIds.includes(pkg.id)) {
        res.status(400).json({error: 'This package is temporarily out of stock.'});
        return;
      }

      if (accountId.length < 3 || accountId.length > 160) {
        res.status(400).json({error: 'Please enter a valid Player ID, username, or profile link.'});
        return;
      }

      if (!EMAIL_REGEX.test(email) || email.length > 160) {
        res.status(400).json({error: 'Please enter a valid email address.'});
        return;
      }

      if (!screenshotDataUrl || !SAFE_DATA_IMAGE_REGEX.test(screenshotDataUrl)) {
        res.status(400).json({
          error: 'Please upload your eSewa payment screenshot (PNG, JPG, or WebP).',
        });
        return;
      }

      if (screenshotDataUrl.length > MAX_SCREENSHOT_CHARS) {
        res.status(400).json({
          error: 'Screenshot file is too large. Please upload a smaller image.',
        });
        return;
      }

      const authoritativePrice =
        typeof settings.priceOverrides[pkg.id] === 'number' &&
        settings.priceOverrides[pkg.id] > 0
          ? Math.round(settings.priceOverrides[pkg.id])
          : pkg.priceNpr;

      const platformConfig = PLATFORM_MAP[platform as PlatformId];
      const now = new Date();
      const order: OrderRecord = {
        id: generateOrderId(),
        platform: platform as PlatformId,
        platformLabel: platformConfig.name,
        packageId: pkg.id,
        packageName: pkg.name,
        amountLabel: pkg.amountLabel,
        priceNpr: authoritativePrice,
        accountId,
        accountLabel: platformConfig.accountFieldLabel,
        email,
        inGameName: inGameName || undefined,
        esewaNumber: settings.esewaNumber,
        screenshotDataUrl,
        status: 'pending',
        createdAt: now.toISOString(),
        createdAtNpt: formatNepalTimestamp(now),
        updatedAt: now.toISOString(),
      };

      const saved = await insertOrder(order);
      const tracked: TrackedOrderPublic = {
        id: saved.id,
        platform: saved.platform,
        platformLabel: saved.platformLabel,
        packageName: saved.packageName,
        amountLabel: saved.amountLabel,
        priceNpr: saved.priceNpr,
        accountLabel: saved.accountLabel,
        accountIdMasked: maskAccountId(saved.accountId),
        emailMasked: maskEmail(saved.email),
        status: saved.status,
        createdAtNpt: saved.createdAtNpt,
      };
      res.status(201).json({order: tracked, storageMode: STORAGE_MODE});
    } catch (err) {
      console.error('Order submission error:', err instanceof Error ? err.message : err);
      const isSupabaseError =
        err instanceof Error && err.message.includes('Supabase');
      res.status(500).json({
        error: isSupabaseError
          ? 'Could not save order to Supabase. Please verify SUPABASE_URL, SUPABASE_SECRET_KEY, and run supabase/schema.sql.'
          : 'Could not submit your order right now. Please try again.',
      });
    }
  });

  // Public safe order tracker (by Order ID or Email)
  app.get('/api/orders/track', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim().toLowerCase();
      if (q.length < 3) {
        res.status(400).json({error: 'Enter your Order ID (e.g. IFF-123456) or email address.'});
        return;
      }
      const orders = await listOrders();
      const matches = orders
        .filter((o) => o.id.toLowerCase() === q || o.email.toLowerCase() === q)
        .slice(0, 10)
        .map<TrackedOrderPublic>((o) => ({
          id: o.id,
          platform: o.platform,
          platformLabel: o.platformLabel,
          packageName: o.packageName,
          amountLabel: o.amountLabel,
          priceNpr: o.priceNpr,
          accountLabel: o.accountLabel,
          accountIdMasked: maskAccountId(o.accountId),
          emailMasked: maskEmail(o.email),
          status: o.status,
          ownerNote: o.ownerNote,
          createdAtNpt: o.createdAtNpt,
        }));
      res.json({orders: matches});
    } catch {
      res.status(500).json({error: 'Unable to check order status.'});
    }
  });

  // Owner Panel Login
  app.post('/api/owner/login', (req, res) => {
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const record = loginAttempts.get(ip);
    if (record && record.resetAt > now && record.count >= MAX_LOGIN_ATTEMPTS) {
      res.status(429).json({error: 'Too many failed attempts. Please wait a few minutes.'});
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email : '';
    const pin = typeof body.pin === 'string' ? body.pin : '';

    if (!verifyOwnerCredentials(email, pin)) {
      const nextCount = record && record.resetAt > now ? record.count + 1 : 1;
      loginAttempts.set(ip, {count: nextCount, resetAt: now + LOGIN_WINDOW_MS});
      res.status(401).json({error: 'Invalid owner email or PIN.'});
      return;
    }

    loginAttempts.delete(ip);
    const token = crypto.randomBytes(32).toString('hex');
    const normalizedEmail = email.trim().toLowerCase();
    sessions.set(token, {email: normalizedEmail, expiresAt: now + SESSION_TTL_MS});
    res.json({token, email: normalizedEmail, storageMode: STORAGE_MODE});
  });

  app.get('/api/owner/session', requireOwnerAuth, (req, res) => {
    const token = extractBearerToken(req);
    const session = token ? sessions.get(token) : undefined;
    res.json({
      authenticated: true,
      email: session?.email || '',
      storageMode: STORAGE_MODE,
    });
  });

  app.post('/api/owner/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) sessions.delete(token);
    res.json({ok: true});
  });

  // Owner: check live Supabase database health
  app.get('/api/owner/supabase-status', requireOwnerAuth, async (_req, res) => {
    try {
      const health = await checkSupabaseHealth();
      res.json(health);
    } catch {
      res.status(500).json({error: 'Unable to check Supabase status.'});
    }
  });

  // Owner: list all orders with full details & screenshots
  app.get('/api/owner/orders', requireOwnerAuth, async (_req, res) => {
    try {
      const orders = await listOrders();
      res.json({
        orders,
        summary: computeSummary(orders),
        storageMode: STORAGE_MODE,
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.message.includes('Supabase')
          ? `${err.message} (Run supabase/schema.sql in Supabase SQL Editor)`
          : 'Unable to load orders.';
      res.status(500).json({error: msg});
    }
  });

  // Owner: update order status
  app.patch('/api/owner/orders/:id', requireOwnerAuth, async (req, res) => {
    try {
      const orderId = String(req.params.id || '').trim();
      const body = (req.body ?? {}) as Record<string, unknown>;
      const status = typeof body.status === 'string' ? body.status.trim() : '';
      const ownerNote =
        typeof body.ownerNote === 'string' ? body.ownerNote.trim().slice(0, 240) : undefined;

      if (!ALLOWED_STATUSES.has(status)) {
        res.status(400).json({error: 'Invalid status value.'});
        return;
      }

      const updated = await updateOrderStatus(orderId, status as OrderStatus, ownerNote);
      if (!updated) {
        res.status(404).json({error: 'Order not found.'});
        return;
      }
      res.json({order: updated});
    } catch {
      res.status(500).json({error: 'Unable to update order.'});
    }
  });

  // Owner: delete order
  app.delete('/api/owner/orders/:id', requireOwnerAuth, async (req, res) => {
    try {
      const orderId = String(req.params.id || '').trim();
      const deleted = await deleteOrderById(orderId);
      if (!deleted) {
        res.status(404).json({error: 'Order not found.'});
        return;
      }
      res.json({ok: true});
    } catch {
      res.status(500).json({error: 'Unable to delete order.'});
    }
  });

  // Owner: export orders CSV
  app.get('/api/owner/orders/export', requireOwnerAuth, async (_req, res) => {
    try {
      const orders = await listOrders();
      const header = [
        'Order ID',
        'Date & Time (NPT)',
        'Platform',
        'Package',
        'Amount',
        'Price (NPR)',
        'Player ID / Username',
        'In-Game Name',
        'Email',
        'eSewa Number',
        'Status',
        'Owner Note',
      ].join(',');

      const lines = orders.map((o) =>
        [
          o.id,
          o.createdAtNpt,
          o.platformLabel,
          o.packageName,
          o.amountLabel,
          o.priceNpr,
          o.accountId,
          o.inGameName || '',
          o.email,
          o.esewaNumber,
          o.status,
          o.ownerNote || '',
        ]
          .map(sanitizeCsvCell)
          .join(','),
      );

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="ishwor-ff-topup-orders.csv"',
      );
      res.send([header, ...lines].join('\n'));
    } catch {
      res.status(500).json({error: 'Unable to export orders.'});
    }
  });

  // Owner: update store settings (eSewa number, custom QR image, price overrides, availability)
  app.put('/api/owner/settings', requireOwnerAuth, async (req, res) => {
    try {
      const current = await getSettings();
      const body = (req.body ?? {}) as Record<string, unknown>;

      let esewaNumber = current.esewaNumber;
      if (typeof body.esewaNumber === 'string') {
        const cleaned = body.esewaNumber.replace(/[^\d+]/g, '').slice(0, 15);
        if (cleaned.length >= 7) {
          esewaNumber = cleaned;
        }
      }

      let esewaQrDataUrl = current.esewaQrDataUrl;
      if (body.esewaQrDataUrl === null) {
        esewaQrDataUrl = null;
      } else if (typeof body.esewaQrDataUrl === 'string' && body.esewaQrDataUrl.trim()) {
        const qr = body.esewaQrDataUrl.trim();
        if (!SAFE_DATA_IMAGE_REGEX.test(qr) || qr.length > MAX_QR_CHARS) {
          res.status(400).json({error: 'Invalid QR image. Please upload PNG, JPG, or WebP.'});
          return;
        }
        esewaQrDataUrl = qr;
      }

      const priceOverrides: Record<string, number> = {...current.priceOverrides};
      if (body.priceOverrides && typeof body.priceOverrides === 'object') {
        const validIds = new Set(BASE_PACKAGES.map((p) => p.id));
        for (const [k, v] of Object.entries(body.priceOverrides as Record<string, unknown>)) {
          if (!validIds.has(k)) continue;
          const num = Number(v);
          if (Number.isFinite(num) && num >= 10 && num <= 500000) {
            priceOverrides[k] = Math.round(num);
          }
        }
      }

      let unavailableIds = current.unavailableIds;
      if (Array.isArray(body.unavailableIds)) {
        const validIds = new Set(BASE_PACKAGES.map((p) => p.id));
        unavailableIds = body.unavailableIds.filter(
          (id): id is string => typeof id === 'string' && validIds.has(id),
        );
      }

      const next: PersistedSettings = {
        esewaNumber,
        esewaQrDataUrl,
        priceOverrides,
        unavailableIds,
      };
      await saveSettings(next);

      const publicConfig: StorePublicConfig = {
        storeName: STORE_NAME,
        esewaNumber: next.esewaNumber,
        esewaQrDataUrl: next.esewaQrDataUrl,
        priceOverrides: next.priceOverrides,
        unavailableIds: next.unavailableIds,
        storageMode: STORAGE_MODE,
      };
      res.json(publicConfig);
    } catch {
      res.status(500).json({error: 'Unable to save store settings.'});
    }
  });

  if (!IS_PROD) {
    process.env.DISABLE_HMR = 'true';
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true, hmr: false, ws: false, watch: null},
      appType: 'spa',
    });

    // Vite 8 still attempts a WebSocket connection to port 24678 from /@vite/client
    // even when hmr/ws are false in middleware mode. Serve a clean WebSocket-free
    // client shim that preserves CSS injection and all Vite client exports.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (typeof url !== 'string' || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const {search, hash} = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + hash;
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `${STORE_NAME} server listening on http://localhost:${PORT} (storage: ${STORAGE_MODE}, host: ${maskSupabaseHost(SUPABASE_URL_RESOLVED) || 'local'}, urlVar: ${supabaseBundle.urlSource || 'missing'}, keyVar: ${supabaseBundle.keySource || 'missing'})`,
    );
    if (supabaseBundle.isPublishableKeyOnly) {
      console.warn(
        '[supabase] Publishable/anon key detected. With RLS enabled on public.orders, set SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) in Secrets so server inserts succeed.',
      );
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
