-- Google Business Profile: the one connected Google account and the location the admin manages.
-- Tokens live here, so both tables have RLS on with no policies: only the Edge Functions (service role) read them.
create table if not exists public.gbp_connection (
  id smallint primary key default 1 check (id = 1),
  email text,
  account text,                         -- accounts/123
  account_name text,
  location text,                        -- locations/456
  location_title text,
  location_meta jsonb not null default '{}'::jsonb,
  refresh_token text not null,
  access_token text,
  expires_at timestamptz,
  scope text,
  status text not null default 'connected' check (status in ('connected', 'pending_access', 'choose_location', 'error')),
  status_detail text,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.gbp_oauth_states (
  state text primary key,
  return_to text not null,
  created_at timestamptz not null default now()
);

alter table public.gbp_connection enable row level security;
alter table public.gbp_oauth_states enable row level security;
revoke all on public.gbp_connection from anon, authenticated;
revoke all on public.gbp_oauth_states from anon, authenticated;
