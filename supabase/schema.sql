-- =====================================================================
-- Ishwor FF Topup — Complete Supabase PostgreSQL Schema (Idempotent)
-- Paste and run this entire script inside:
-- Supabase Dashboard -> SQL Editor -> New Query -> Run
-- =====================================================================

-- 1. Orders table (stores every top-up order, exact Nepal timestamp, eSewa screenshot & status)
create table if not exists public.orders (
  id text primary key,
  platform text not null check (platform in ('freefire', 'pubg', 'tiktok', 'facebook')),
  platform_label text not null,
  package_id text not null,
  package_name text not null,
  amount_label text not null,
  price_npr integer not null check (price_npr > 0),
  account_id text not null,
  account_label text not null,
  email text not null,
  in_game_name text,
  esewa_number text not null default '9820507871',
  screenshot_data_url text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  owner_note text,
  created_at timestamptz not null default now(),
  created_at_npt text not null,
  updated_at timestamptz not null default now()
);

-- Indexes for fast Owner Panel search, filtering, and Track Order lookup
create index if not exists idx_orders_created_at on public.orders (created_at desc);
create index if not exists idx_orders_status on public.orders (status);
create index if not exists idx_orders_platform on public.orders (platform);
create index if not exists idx_orders_email on public.orders (lower(email));

-- 2. Store Settings table (stores custom eSewa QR, eSewa number, price overrides & stock toggles)
create table if not exists public.store_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- Seed default store_config row if not present (does not overwrite existing settings)
insert into public.store_settings (key, value)
values (
  'store_config',
  '{"esewaNumber":"9820507871","esewaQrDataUrl":null,"priceOverrides":{},"unavailableIds":[]}'::jsonb
)
on conflict (key) do nothing;

-- 3. Auto-update updated_at timestamp on row edits
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at
  before update on public.orders
  for each row
  execute function public.set_updated_at();

drop trigger if exists trg_store_settings_updated_at on public.store_settings;
create trigger trg_store_settings_updated_at
  before update on public.store_settings
  for each row
  execute function public.set_updated_at();

-- 4. Enable Row Level Security (locks direct public access; Express backend uses Secret key)
alter table public.orders enable row level security;
alter table public.store_settings enable row level security;

drop policy if exists "deny_public_orders" on public.orders;
create policy "deny_public_orders"
  on public.orders
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "deny_public_settings" on public.store_settings;
create policy "deny_public_settings"
  on public.store_settings
  for all
  to anon, authenticated
  using (false)
  with check (false);

-- 5. Clean summary view for quick inspection inside Supabase SQL Editor / Dashboard
create or replace view public.orders_overview
with (security_invoker = true) as
select
  id,
  created_at_npt,
  platform_label,
  package_name,
  price_npr,
  account_id,
  email,
  esewa_number,
  status,
  owner_note
from public.orders
order by created_at desc;
