import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  CheckCircle2,
  Clock3,
  Download,
  ImageUp,
  Lock,
  LogOut,
  RefreshCw,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {compressImageFile} from '../lib/media.ts';
import {BASE_PACKAGES, PLATFORMS, formatNpr} from '../shared/catalog.ts';
import type {
  OrderRecord,
  OrderStatus,
  OwnerOrdersSummary,
  StorePublicConfig,
  SupabaseHealthInfo,
} from '../shared/types.ts';

interface OwnerPanelModalProps {
  open: boolean;
  onClose: () => void;
  storeConfig: StorePublicConfig;
  onConfigUpdated: (next: StorePublicConfig) => void;
}

type OwnerTab = 'orders' | 'settings';

export function OwnerPanelModal({
  open,
  onClose,
  storeConfig,
  onConfigUpdated,
}: OwnerPanelModalProps) {
  const qrInputRef = useRef<HTMLInputElement | null>(null);

  // Token lives strictly in JS memory — never stored in localStorage/sessionStorage
  const [token, setToken] = useState<string | null>(null);
  const [ownerEmail, setOwnerEmail] = useState('');

  // Login state
  const [emailInput, setEmailInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Dashboard state
  const [tab, setTab] = useState<OwnerTab>('orders');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [summary, setSummary] = useState<OwnerOrdersSummary>({
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    approvedRevenueNpr: 0,
    totalVolumeNpr: 0,
  });
  const [storageMode, setStorageMode] = useState<'supabase' | 'local'>(storeConfig.storageMode);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [actionError, setActionError] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [zoomScreenshot, setZoomScreenshot] = useState<OrderRecord | null>(null);
  const [ownerNotes, setOwnerNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // Settings editor state
  const [esewaDraft, setEsewaDraft] = useState(storeConfig.esewaNumber);
  const [qrDraft, setQrDraft] = useState<string | null>(storeConfig.esewaQrDataUrl);
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [unavailableDraft, setUnavailableDraft] = useState<Set<string>>(new Set());
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState('');
  const [supabaseHealth, setSupabaseHealth] = useState<SupabaseHealthInfo | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  useEffect(() => {
    if (!open) return;
    setEsewaDraft(storeConfig.esewaNumber);
    setQrDraft(storeConfig.esewaQrDataUrl);
    const map: Record<string, string> = {};
    for (const pkg of BASE_PACKAGES) {
      map[pkg.id] = String(storeConfig.priceOverrides[pkg.id] ?? pkg.priceNpr);
    }
    setPriceDrafts(map);
    setUnavailableDraft(new Set(storeConfig.unavailableIds));
  }, [open, storeConfig]);

  const fetchOrders = useCallback(async (activeToken: string) => {
    setLoadingOrders(true);
    setActionError('');
    try {
      const res = await fetch('/api/owner/orders', {
        headers: {Authorization: `Bearer ${activeToken}`},
      });
      if (res.status === 401) {
        setToken(null);
        setLoginError('Session expired. Please sign in again.');
        return;
      }
      const data = (await res.json()) as {
        orders?: OrderRecord[];
        summary?: OwnerOrdersSummary;
        storageMode?: 'supabase' | 'local';
        error?: string;
      };
      if (!res.ok) {
        setActionError(data.error || 'Unable to load orders.');
        return;
      }
      setOrders(data.orders || []);
      if (data.summary) setSummary(data.summary);
      if (data.storageMode) setStorageMode(data.storageMode);
    } catch {
      setActionError('Network error while loading orders.');
    } finally {
      setLoadingOrders(false);
    }
  }, []);

  const fetchSupabaseHealth = useCallback(async (activeToken: string) => {
    setCheckingHealth(true);
    try {
      const res = await fetch('/api/owner/supabase-status', {
        headers: {Authorization: `Bearer ${activeToken}`},
      });
      if (res.ok) {
        const data = (await res.json()) as SupabaseHealthInfo;
        setSupabaseHealth(data);
      }
    } catch {
      // Keep last known status
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    if (open && token) {
      void fetchOrders(token);
      void fetchSupabaseHealth(token);
    }
  }, [open, token, fetchOrders, fetchSupabaseHealth]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== 'all' && order.status !== statusFilter) return false;
      if (!q) return true;
      return (
        order.id.toLowerCase().includes(q) ||
        order.accountId.toLowerCase().includes(q) ||
        order.email.toLowerCase().includes(q) ||
        order.platformLabel.toLowerCase().includes(q) ||
        order.packageName.toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, searchQuery]);

  if (!open) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError('');
    try {
      const res = await fetch('/api/owner/login', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          email: emailInput.trim(),
          pin: pinInput.trim(),
        }),
      });
      const data = (await res.json()) as {
        token?: string;
        email?: string;
        storageMode?: 'supabase' | 'local';
        error?: string;
      };
      if (!res.ok || !data.token) {
        setLoginError(data.error || 'Invalid email or PIN.');
        return;
      }
      setToken(data.token);
      setOwnerEmail(data.email || emailInput.trim());
      if (data.storageMode) setStorageMode(data.storageMode);
      setPinInput('');
    } catch {
      setLoginError('Unable to reach server. Please try again.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    if (token) {
      try {
        await fetch('/api/owner/logout', {
          method: 'POST',
          headers: {Authorization: `Bearer ${token}`},
        });
      } catch {
        // Ignore network errors on logout
      }
    }
    setToken(null);
    setOrders([]);
    setOwnerEmail('');
    setEmailInput('');
    setPinInput('');
  };

  const handleUpdateStatus = async (orderId: string, status: OrderStatus) => {
    if (!token) return;
    setBusyId(orderId);
    setActionError('');
    try {
      const res = await fetch(`/api/owner/orders/${encodeURIComponent(orderId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          status,
          ownerNote: ownerNotes[orderId] ?? undefined,
        }),
      });
      if (!res.ok) {
        const data = (await res.json()) as {error?: string};
        setActionError(data.error || 'Could not update order.');
        return;
      }
      await fetchOrders(token);
    } catch {
      setActionError('Network error while updating order.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    if (!token) return;
    setBusyId(orderId);
    setActionError('');
    try {
      const res = await fetch(`/api/owner/orders/${encodeURIComponent(orderId)}`, {
        method: 'DELETE',
        headers: {Authorization: `Bearer ${token}`},
      });
      if (!res.ok) {
        const data = (await res.json()) as {error?: string};
        setActionError(data.error || 'Could not delete order.');
        return;
      }
      await fetchOrders(token);
    } catch {
      setActionError('Network error while deleting order.');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/owner/orders/export', {
        headers: {Authorization: `Bearer ${token}`},
      });
      if (!res.ok) {
        setActionError('Unable to export CSV right now.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ishwor-ff-topup-orders.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setActionError('Could not download CSV.');
    }
  };

  const handleQrFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSettingsMessage('');
    try {
      const compressed = await compressImageFile(file, 720, 0.88);
      setQrDraft(compressed);
    } catch (err) {
      setSettingsMessage(err instanceof Error ? err.message : 'Invalid QR image.');
    } finally {
      if (qrInputRef.current) qrInputRef.current.value = '';
    }
  };

  const handleSaveSettings = async () => {
    if (!token) return;
    setSavingSettings(true);
    setSettingsMessage('');
    const overrides: Record<string, number> = {};
    for (const pkg of BASE_PACKAGES) {
      const num = Number(priceDrafts[pkg.id]);
      if (Number.isFinite(num) && num >= 10) {
        overrides[pkg.id] = Math.round(num);
      }
    }
    try {
      const res = await fetch('/api/owner/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          esewaNumber: esewaDraft.trim(),
          esewaQrDataUrl: qrDraft,
          priceOverrides: overrides,
          unavailableIds: Array.from(unavailableDraft),
        }),
      });
      const data = (await res.json()) as StorePublicConfig & {error?: string};
      if (!res.ok) {
        setSettingsMessage(data.error || 'Could not save settings.');
        return;
      }
      onConfigUpdated(data);
      setSettingsMessage('Store settings saved successfully.');
    } catch {
      setSettingsMessage('Network error while saving settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const togglePackageAvailability = (id: string) => {
    setUnavailableDraft((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Unauthenticated view: clean Owner login screen
  if (!token) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Owner Panel Login"
      >
        <div className="w-full max-w-md rounded-2xl bg-[#131720] border border-white/10 p-6 shadow-2xl">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#F59E0B]/15 text-[#F59E0B] flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-semibold text-[#F4F6FA]">Owner Panel</h2>
                <p className="text-xs text-[#94A3B8]">Sign in with your owner email and PIN</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close owner login"
              className="p-2 rounded-lg text-[#94A3B8] hover:text-[#F4F6FA] hover:bg-white/5"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="owner-email"
                className="block text-xs font-medium text-[#CBD5E1] mb-1.5"
              >
                Owner Email
              </label>
              <input
                id="owner-email"
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="owner@example.com"
                autoComplete="username"
                className="w-full rounded-lg bg-[#0B0D12] border border-white/12 px-3.5 py-2.5 text-sm text-[#F4F6FA] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
            </div>

            <div>
              <label
                htmlFor="owner-pin"
                className="block text-xs font-medium text-[#CBD5E1] mb-1.5"
              >
                4-Digit Security PIN
              </label>
              <input
                id="owner-pin"
                type="password"
                inputMode="numeric"
                required
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="••••"
                autoComplete="current-password"
                className="w-full rounded-lg bg-[#0B0D12] border border-white/12 px-3.5 py-2.5 text-sm font-mono tracking-[0.25em] text-[#F4F6FA] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
            </div>

            {loginError && <p className="text-xs text-[#F87171]">{loginError}</p>}

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full py-2.5 px-4 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-60 text-[#0B0D12] text-sm font-bold transition-colors"
            >
              {loginLoading ? 'Verifying...' : 'Open Owner Dashboard'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-2 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Owner Panel Dashboard"
    >
      <div className="w-full max-w-6xl max-h-[92vh] rounded-2xl bg-[#0F131B] border border-white/10 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-white/8 bg-[#131720]">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[#F4F6FA]">Owner Dashboard</h2>
            <p className="text-xs text-[#94A3B8] truncate">
              {ownerEmail} · Storage: {storageMode === 'supabase' ? 'Supabase Connected' : 'Local Server Store (Supabase Ready)'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0D12] border border-white/8">
              <button
                type="button"
                onClick={() => setTab('orders')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === 'orders'
                    ? 'bg-[#F59E0B] text-[#0B0D12]'
                    : 'text-[#94A3B8] hover:text-[#F4F6FA]'
                }`}
              >
                Orders
              </button>
              <button
                type="button"
                onClick={() => setTab('settings')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === 'settings'
                    ? 'bg-[#F59E0B] text-[#0B0D12]'
                    : 'text-[#94A3B8] hover:text-[#F4F6FA]'
                }`}
              >
                eSewa QR & Prices
              </button>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#CBD5E1] hover:text-[#F4F6FA] hover:bg-white/8 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close owner dashboard"
              className="p-2 rounded-lg text-[#94A3B8] hover:text-[#F4F6FA] hover:bg-white/5"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {tab === 'orders' ? (
            <>
              {/* KPI row */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl bg-[#131720] border border-white/8 p-4">
                  <p className="text-xs text-[#94A3B8]">Total Orders</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-[#F4F6FA] tabular-nums">
                    {summary.total}
                  </p>
                </div>
                <div className="rounded-xl bg-[#131720] border border-white/8 p-4">
                  <p className="text-xs text-[#94A3B8]">Pending Verification</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-[#FBBF24] tabular-nums">
                    {summary.pending}
                  </p>
                </div>
                <div className="rounded-xl bg-[#131720] border border-white/8 p-4">
                  <p className="text-xs text-[#94A3B8]">Approved Orders</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-[#4ADE80] tabular-nums">
                    {summary.approved}
                  </p>
                </div>
                <div className="rounded-xl bg-[#131720] border border-white/8 p-4">
                  <p className="text-xs text-[#94A3B8]">Approved Revenue</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-[#F4F6FA] tabular-nums">
                    {formatNpr(summary.approvedRevenueNpr)}
                  </p>
                </div>
              </div>

              {/* Filter Toolbar */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search Order ID, UID, email..."
                      className="w-60 sm:w-64 rounded-lg bg-[#131720] border border-white/10 pl-9 pr-3 py-2 text-xs text-[#F4F6FA] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                    />
                  </div>
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-[#131720] border border-white/8">
                    {(['all', 'pending', 'approved', 'rejected'] as const).map((status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => setStatusFilter(status)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                          statusFilter === status
                            ? 'bg-white/12 text-[#F4F6FA]'
                            : 'text-[#94A3B8] hover:text-[#F4F6FA]'
                        }`}
                      >
                        {status}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void fetchOrders(token)}
                    disabled={loadingOrders}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#131720] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#E2E8F0] transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingOrders ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#131720] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#E2E8F0] transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export CSV
                  </button>
                </div>
              </div>

              {actionError && (
                <p className="text-xs text-[#F87171] rounded-lg bg-[#7F1D1D]/20 border border-[#F87171]/30 px-3 py-2">
                  {actionError}
                </p>
              )}

              {/* Orders Table */}
              {filteredOrders.length === 0 ? (
                <div className="rounded-xl bg-[#131720] border border-white/8 p-10 text-center">
                  <p className="text-sm font-medium text-[#E2E8F0]">No orders found</p>
                  <p className="mt-1 text-xs text-[#94A3B8]">
                    Customer orders with eSewa payment screenshots and timestamps will appear here.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredOrders.map((order) => (
                    <div
                      key={order.id}
                      className="rounded-xl bg-[#131720] border border-white/8 p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start"
                    >
                      {/* Meta & Timestamp */}
                      <div className="lg:col-span-3 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-bold text-[#FBBF24] tabular-nums">
                            {order.id}
                          </span>
                          <span aria-hidden="true" className="text-[#475569]">·</span>
                          {order.status === 'approved' && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#4ADE80]">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Approved
                            </span>
                          )}
                          {order.status === 'rejected' && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#F87171]">
                              <XCircle className="w-3.5 h-3.5" />
                              Rejected
                            </span>
                          )}
                          {order.status === 'pending' && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#FBBF24]">
                              <Clock3 className="w-3.5 h-3.5" />
                              Pending
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
                          {order.createdAtNpt}
                        </p>
                        <p className="text-sm font-medium text-[#F4F6FA] pt-1">
                          {order.platformLabel} · {order.packageName}
                        </p>
                        <p className="font-mono text-xs text-[#CBD5E1] tabular-nums">
                          {formatNpr(order.priceNpr)} · eSewa {order.esewaNumber}
                        </p>
                      </div>

                      {/* Account & Contact */}
                      <div className="lg:col-span-4 space-y-1 text-xs">
                        <p className="text-[#94A3B8]">{order.accountLabel}</p>
                        <p className="font-mono text-sm text-[#F4F6FA] break-all">
                          {order.accountId}
                        </p>
                        {order.inGameName && (
                          <p className="text-[#CBD5E1]">IGN: {order.inGameName}</p>
                        )}
                        <p className="text-[#94A3B8] break-all">Email: {order.email}</p>
                        <input
                          type="text"
                          value={ownerNotes[order.id] ?? order.ownerNote ?? ''}
                          onChange={(e) =>
                            setOwnerNotes((prev) => ({...prev, [order.id]: e.target.value}))
                          }
                          placeholder="Optional note shown in Track Order..."
                          className="mt-2 w-full rounded-lg bg-[#0B0D12] border border-white/10 px-2.5 py-1.5 text-xs text-[#F4F6FA] placeholder:text-[#64748B] focus:outline-none focus:ring-1 focus:ring-[#F59E0B]"
                        />
                      </div>

                      {/* Screenshot Thumbnail */}
                      <div className="lg:col-span-2">
                        {order.screenshotDataUrl ? (
                          <button
                            type="button"
                            onClick={() => setZoomScreenshot(order)}
                            className="group relative block w-28 h-24 rounded-lg overflow-hidden border border-white/12 bg-[#0B0D12]"
                          >
                            <img
                              src={order.screenshotDataUrl}
                              alt={`Screenshot for ${order.id}`}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                            <span className="absolute inset-x-0 bottom-0 bg-black/75 text-[10px] text-[#F4F6FA] py-0.5 text-center">
                              View full
                            </span>
                          </button>
                        ) : (
                          <span className="text-xs text-[#64748B]">No image</span>
                        )}
                      </div>

                      {/* Actions */}
                      <div className="lg:col-span-3 flex flex-wrap lg:justify-end gap-2">
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => void handleUpdateStatus(order.id, 'approved')}
                          className="px-3 py-1.5 rounded-lg bg-[#16A34A]/20 hover:bg-[#16A34A]/35 text-[#86EFAC] text-xs font-semibold transition-colors disabled:opacity-50"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => void handleUpdateStatus(order.id, 'rejected')}
                          className="px-3 py-1.5 rounded-lg bg-[#DC2626]/20 hover:bg-[#DC2626]/35 text-[#FCA5A5] text-xs font-semibold transition-colors disabled:opacity-50"
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => void handleDeleteOrder(order.id)}
                          aria-label={`Delete order ${order.id}`}
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-[#DC2626]/25 text-[#94A3B8] hover:text-[#FCA5A5] transition-colors disabled:opacity-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-6">
              {/* Supabase Backend Status (no key inputs — configured strictly via server Secrets) */}
              <div className="rounded-xl bg-[#131720] border border-white/8 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-[#F4F6FA]">
                      Supabase Backend Sync
                    </h3>
                    <span aria-hidden="true" className="text-[#475569]">·</span>
                    <span
                      className={`text-xs font-medium ${
                        supabaseHealth?.connected
                          ? 'text-[#4ADE80]'
                          : supabaseHealth?.configured
                          ? 'text-[#FBBF24]'
                          : 'text-[#94A3B8]'
                      }`}
                    >
                      {supabaseHealth?.connected
                        ? 'Connected'
                        : supabaseHealth?.configured
                        ? 'SQL Schema Required'
                        : 'Waiting for Secrets'}
                    </span>
                  </div>
                  <p className="text-xs text-[#94A3B8] leading-relaxed max-w-2xl">
                    {supabaseHealth?.message ||
                      'Checks whether SUPABASE_URL and SUPABASE_SECRET_KEY are active on the server and tables are ready.'}
                  </p>
                  {supabaseHealth?.projectUrlMasked && (
                    <p className="text-[11px] font-mono text-[#CBD5E1]">
                      Host: {supabaseHealth.projectUrlMasked} · orders:{' '}
                      {supabaseHealth.ordersTableReady ? 'ready' : 'missing'} · store_settings:{' '}
                      {supabaseHealth.settingsTableReady ? 'ready' : 'missing'}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={checkingHealth}
                  onClick={() => token && void fetchSupabaseHealth(token)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/8 hover:bg-white/12 text-xs font-medium text-[#F4F6FA] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingHealth ? 'animate-spin' : ''}`} />
                  Check Connection
                </button>
              </div>

              {/* eSewa Settings */}
              <div className="rounded-xl bg-[#131720] border border-white/8 p-5 space-y-4">
                <div>
                  <h3 className="text-base font-semibold text-[#F4F6FA]">
                    eSewa Payment Details
                  </h3>
                  <p className="text-xs text-[#94A3B8] mt-0.5">
                    Update your eSewa number or upload your real eSewa QR code image.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
                  <div>
                    <label
                      htmlFor="settings-esewa-number"
                      className="block text-xs font-medium text-[#CBD5E1] mb-1.5"
                    >
                      eSewa ID / Phone Number
                    </label>
                    <input
                      id="settings-esewa-number"
                      type="text"
                      value={esewaDraft}
                      onChange={(e) => setEsewaDraft(e.target.value)}
                      className="w-full rounded-lg bg-[#0B0D12] border border-white/12 px-3.5 py-2.5 text-sm font-mono text-[#F4F6FA] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                    />
                  </div>

                  <div>
                    <p className="text-xs font-medium text-[#CBD5E1] mb-1.5">
                      eSewa QR Code Image
                    </p>
                    <input
                      ref={qrInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/*"
                      onChange={handleQrFileChange}
                      className="hidden"
                    />
                    <div className="flex items-center gap-3">
                      {qrDraft && (
                        <img
                          src={qrDraft}
                          alt="Custom eSewa QR preview"
                          className="w-16 h-16 rounded-lg bg-white object-contain p-1 shrink-0"
                        />
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => qrInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/8 hover:bg-white/12 text-xs font-medium text-[#F4F6FA]"
                        >
                          <ImageUp className="w-4 h-4" />
                          {qrDraft ? 'Replace QR' : 'Upload Real QR'}
                        </button>
                        {qrDraft && (
                          <button
                            type="button"
                            onClick={() => setQrDraft(null)}
                            className="px-3 py-2 rounded-lg bg-[#DC2626]/20 text-xs font-medium text-[#FCA5A5]"
                          >
                            Remove QR
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Package Price Editor */}
              <div className="rounded-xl bg-[#131720] border border-white/8 p-5 space-y-5">
                <div>
                  <h3 className="text-base font-semibold text-[#F4F6FA]">
                    Package Market Prices (NPR)
                  </h3>
                  <p className="text-xs text-[#94A3B8] mt-0.5">
                    Adjust rates or toggle package availability anytime. Changes apply live to checkout.
                  </p>
                </div>

                {PLATFORMS.map((platform) => (
                  <div key={platform.id} className="space-y-2">
                    <h4 className="text-sm font-semibold text-[#FBBF24]">{platform.name}</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {BASE_PACKAGES.filter((p) => p.platform === platform.id).map((pkg) => {
                        const isUnavailable = unavailableDraft.has(pkg.id);
                        return (
                          <div
                            key={pkg.id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-[#0B0D12] border border-white/8 p-2.5"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-[#F4F6FA] truncate">
                                {pkg.name}
                              </p>
                              <button
                                type="button"
                                onClick={() => togglePackageAvailability(pkg.id)}
                                className={`text-[11px] ${
                                  isUnavailable ? 'text-[#F87171]' : 'text-[#4ADE80]'
                                }`}
                              >
                                {isUnavailable ? 'Out of stock' : 'Available'}
                              </button>
                            </div>
                            <input
                              type="number"
                              min={10}
                              value={priceDrafts[pkg.id] ?? String(pkg.priceNpr)}
                              onChange={(e) =>
                                setPriceDrafts((prev) => ({
                                  ...prev,
                                  [pkg.id]: e.target.value,
                                }))
                              }
                              aria-label={`${pkg.name} price in NPR`}
                              className="w-24 rounded-md bg-[#131720] border border-white/12 px-2 py-1.5 text-right font-mono text-xs text-[#F4F6FA] tabular-nums focus:outline-none focus:ring-1 focus:ring-[#F59E0B]"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-xs text-[#86EFAC]">{settingsMessage}</p>
                <button
                  type="button"
                  disabled={savingSettings}
                  onClick={() => void handleSaveSettings()}
                  className="px-5 py-2.5 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-60 text-[#0B0D12] text-sm font-bold transition-colors"
                >
                  {savingSettings ? 'Saving...' : 'Save Store Settings'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Full Screenshot Lightbox */}
      {zoomScreenshot && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-4"
          onClick={() => setZoomScreenshot(null)}
        >
          <div
            className="max-w-2xl w-full rounded-2xl bg-[#131720] border border-white/15 p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm">
                <span className="font-mono font-semibold text-[#FBBF24]">{zoomScreenshot.id}</span>
                <span className="text-[#94A3B8] ml-2">
                  {zoomScreenshot.platformLabel} · {formatNpr(zoomScreenshot.priceNpr)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setZoomScreenshot(null)}
                aria-label="Close screenshot preview"
                className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F4F6FA] hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={zoomScreenshot.screenshotDataUrl}
              alt={`Full payment screenshot for ${zoomScreenshot.id}`}
              className="w-full max-h-[75vh] object-contain rounded-xl bg-[#0B0D12]"
            />
          </div>
        </div>
      )}
    </div>
  );
}
