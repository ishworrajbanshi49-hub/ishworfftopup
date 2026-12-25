import {useState} from 'react';
import {CheckCircle2, Clock3, Search, X, XCircle} from 'lucide-react';
import {formatNpr} from '../shared/catalog.ts';
import type {OrderStatus, TrackedOrderPublic} from '../shared/types.ts';

interface TrackOrderModalProps {
  open: boolean;
  onClose: () => void;
  initialQuery?: string;
}

function StatusLabel({status}: {status: OrderStatus}) {
  if (status === 'approved') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4ADE80]">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Completed
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F87171]">
        <XCircle className="w-3.5 h-3.5" />
        Declined
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FBBF24]">
      <Clock3 className="w-3.5 h-3.5" />
      Pending Verification
    </span>
  );
}

export function TrackOrderModal({open, onClose, initialQuery = ''}: TrackOrderModalProps) {
  const [query, setQuery] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [results, setResults] = useState<TrackedOrderPublic[] | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = query.trim();
    if (cleaned.length < 3) {
      setError('Enter your Order ID (e.g. IFF-123456) or email address.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/orders/track?q=${encodeURIComponent(cleaned)}`);
      const data = (await res.json()) as {orders?: TrackedOrderPublic[]; error?: string};
      if (!res.ok) {
        setError(data.error || 'Unable to look up order.');
        setResults(null);
      } else {
        setResults(data.orders || []);
      }
    } catch {
      setError('Network error while checking order status.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Track Order"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#131720] border border-white/10 p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-[#F4F6FA]">Track Your Order</h2>
            <p className="mt-1 text-sm text-[#94A3B8]">
              Search by Order ID or the email address used at checkout.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close track order modal"
            className="p-2 rounded-lg text-[#94A3B8] hover:text-[#F4F6FA] hover:bg-white/5 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 flex gap-2">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="IFF-123456 or your@email.com"
            className="flex-1 min-w-0 rounded-lg bg-[#0B0D12] border border-white/12 px-3.5 py-2.5 text-sm text-[#F4F6FA] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-60 text-[#0B0D12] text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Search className="w-4 h-4" />
            {loading ? 'Checking' : 'Search'}
          </button>
        </form>

        {error && <p className="mt-3 text-sm text-[#F87171]">{error}</p>}

        {results !== null && (
          <div className="mt-5 max-h-80 overflow-y-auto space-y-3 pr-1">
            {results.length === 0 ? (
              <div className="rounded-xl bg-[#0B0D12] border border-white/8 p-5 text-center text-sm text-[#94A3B8]">
                No orders matched that ID or email.
              </div>
            ) : (
              results.map((order) => (
                <div
                  key={order.id}
                  className="rounded-xl bg-[#0B0D12] border border-white/8 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold text-[#F4F6FA] tabular-nums">
                      {order.id}
                    </span>
                    <StatusLabel status={order.status} />
                  </div>
                  <div className="text-sm text-[#E2E8F0]">
                    {order.platformLabel} · {order.packageName} ·{' '}
                    <span className="font-mono tabular-nums text-[#FBBF24]">
                      {formatNpr(order.priceNpr)}
                    </span>
                  </div>
                  <div className="text-xs text-[#94A3B8] flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>ID: {order.accountIdMasked}</span>
                    <span aria-hidden="true">·</span>
                    <span>{order.emailMasked}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{order.createdAtNpt}</span>
                  </div>
                  {order.ownerNote && (
                    <p className="text-xs text-[#CBD5E1] pt-1 border-t border-white/8">
                      Note: {order.ownerNote}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
