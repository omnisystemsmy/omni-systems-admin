-- Social media: compose once in the admin, schedule, and let Supabase post to
-- Facebook Pages, Instagram, Threads, LinkedIn (profile and Company Page), YouTube and TikTok.
--
--   social_accounts       connected accounts (admins read and remove; only Edge Functions add them)
--   social_tokens         OAuth tokens. No grants for anon / authenticated: only the Edge Functions
--                         (service_role) can read them. Never shown in the admin.
--   social_oauth_states   one-time state values for the OAuth round trip (Edge Functions only)
--   social_posts          one post: text, media, when to publish
--   social_post_targets   one row per account a post goes to, with its own result
--
-- Publishing: pg_cron checks every minute; when something is due it calls the social-publish
-- Edge Function with a secret kept in Vault (name: social_cron_secret). The secret is never in git:
-- see docs/social-setup.md.

-- ---------------------------------------------------------------------------
-- Accounts and tokens
-- ---------------------------------------------------------------------------
create table if not exists public.social_accounts (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('facebook', 'instagram', 'threads', 'linkedin', 'linkedin_org', 'youtube', 'tiktok')),
  external_id text not null,
  name text not null default '',
  handle text,
  avatar_url text,
  profile_url text,
  status text not null default 'connected' check (status in ('connected', 'expired', 'error')),
  status_detail text,
  token_expires_at timestamptz,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (platform, external_id)
);

create table if not exists public.social_tokens (
  account_id uuid primary key references public.social_accounts (id) on delete cascade,
  access_token text not null,
  refresh_token text,
  expires_at timestamptz,
  refresh_expires_at timestamptz,
  scope text,
  updated_at timestamptz not null default now()
);

create table if not exists public.social_oauth_states (
  state text primary key,
  provider text not null,
  verifier text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Posts
-- ---------------------------------------------------------------------------
create table if not exists public.social_posts (
  id uuid primary key default gen_random_uuid(),
  body text not null default '' check (char_length(body) <= 65000),
  media jsonb not null default '[]'::jsonb check (jsonb_typeof(media) = 'array'),
  status text not null default 'draft' check (status in ('draft', 'scheduled')),
  scheduled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status = 'draft' or scheduled_at is not null)
);

create table if not exists public.social_post_targets (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.social_posts (id) on delete cascade,
  account_id uuid references public.social_accounts (id) on delete set null,
  platform text not null,
  body text,                                   -- per-platform text; null = the post's text
  options jsonb not null default '{}'::jsonb,  -- e.g. YouTube title and privacy, TikTok privacy
  status text not null default 'pending' check (status in ('pending', 'running', 'published', 'failed')),
  state jsonb not null default '{}'::jsonb,    -- progress of multi-step uploads (containers, upload ids)
  attempts integer not null default 0,
  next_attempt_at timestamptz,
  locked_until timestamptz,
  external_id text,
  external_url text,
  error text,
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (post_id, account_id)
);

create index if not exists social_posts_scheduled_idx on public.social_posts (status, scheduled_at);
create index if not exists social_post_targets_post_idx on public.social_post_targets (post_id);
create index if not exists social_post_targets_due_idx on public.social_post_targets (status, next_attempt_at);

-- updated_at
create or replace function private.social_touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists social_accounts_touch on public.social_accounts;
create trigger social_accounts_touch before update on public.social_accounts for each row execute function private.social_touch();
drop trigger if exists social_posts_touch on public.social_posts;
create trigger social_posts_touch before update on public.social_posts for each row execute function private.social_touch();
drop trigger if exists social_post_targets_touch on public.social_post_targets;
create trigger social_post_targets_touch before update on public.social_post_targets for each row execute function private.social_touch();

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
alter table public.social_accounts enable row level security;
alter table public.social_tokens enable row level security;
alter table public.social_oauth_states enable row level security;
alter table public.social_posts enable row level security;
alter table public.social_post_targets enable row level security;

-- Tokens and OAuth states: nobody but service_role (which bypasses RLS) may touch them.
revoke all on public.social_tokens from anon, authenticated;
revoke all on public.social_oauth_states from anon, authenticated;

revoke all on public.social_accounts from anon, authenticated;
grant select, delete on public.social_accounts to authenticated;
grant update (name) on public.social_accounts to authenticated;

revoke all on public.social_posts from anon, authenticated;
grant select, insert, update, delete on public.social_posts to authenticated;

revoke all on public.social_post_targets from anon, authenticated;
grant select, insert, update, delete on public.social_post_targets to authenticated;

drop policy if exists "Admins read social accounts" on public.social_accounts;
drop policy if exists "Admins rename social accounts" on public.social_accounts;
drop policy if exists "Admins remove social accounts" on public.social_accounts;
create policy "Admins read social accounts" on public.social_accounts for select to authenticated using ((select private.is_admin()));
create policy "Admins rename social accounts" on public.social_accounts for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Admins remove social accounts" on public.social_accounts for delete to authenticated using ((select private.is_admin()));

drop policy if exists "Admins manage social posts" on public.social_posts;
create policy "Admins manage social posts" on public.social_posts for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

drop policy if exists "Admins manage social targets" on public.social_post_targets;
create policy "Admins manage social targets" on public.social_post_targets for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- ---------------------------------------------------------------------------
-- Work queue: social-publish claims due targets. skip locked lets two runs work side by side.
-- A target left 'running' past locked_until (a crashed run) is picked up again.
-- ---------------------------------------------------------------------------
create or replace function public.social_claim_targets(max_rows integer default 4, only_post uuid default null)
returns setof public.social_post_targets
language sql
volatile
security invoker
set search_path = public
as $$
  update social_post_targets t
  set status = 'running', locked_until = now() + interval '4 minutes'
  where t.id in (
    select t2.id
    from social_post_targets t2
    join social_posts p on p.id = t2.post_id
    where p.status = 'scheduled'
      and p.scheduled_at <= now()
      and (only_post is null or p.id = only_post)
      and (
        (t2.status = 'pending' and (t2.next_attempt_at is null or t2.next_attempt_at <= now()))
        or (t2.status = 'running' and t2.locked_until < now())
      )
    order by p.scheduled_at, t2.id
    limit greatest(1, least(max_rows, 20))
    for update of t2 skip locked
  )
  returning t.*;
$$;

revoke all on function public.social_claim_targets(integer, uuid) from public, anon, authenticated;
grant execute on function public.social_claim_targets(integer, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Media: public bucket (the platforms fetch files by URL), admin-only writes. 50 MB is the free-plan cap.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('social', 'social', true, 52428800, array['image/jpeg', 'image/png', 'video/mp4', 'video/quicktime'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins upload social media" on storage.objects;
drop policy if exists "Admins update social media" on storage.objects;
drop policy if exists "Admins delete social media" on storage.objects;
create policy "Admins upload social media" on storage.objects for insert to authenticated
  with check (bucket_id = 'social' and (select private.is_admin()));
create policy "Admins update social media" on storage.objects for update to authenticated
  using (bucket_id = 'social' and (select private.is_admin())) with check (bucket_id = 'social' and (select private.is_admin()));
create policy "Admins delete social media" on storage.objects for delete to authenticated
  using (bucket_id = 'social' and (select private.is_admin()));

-- ---------------------------------------------------------------------------
-- Schedule: every minute, only when something is due (or mid-upload), call social-publish.
-- Daily at 03:00 Malaysia time (19:00 UTC), refresh tokens that expire soon.
-- Until the Vault secret exists, the header is empty and the function refuses the call.
-- ---------------------------------------------------------------------------
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create or replace function private.social_call(task text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare secret text;
begin
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'social_cron_secret' limit 1;
  if secret is null then return; end if;
  perform net.http_post(
    url := 'https://vxumpkyafpeazqqextka.supabase.co/functions/v1/social-publish',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', secret),
    body := jsonb_build_object('task', task),
    timeout_milliseconds := 5000
  );
end $$;

revoke all on function private.social_call(text) from public, anon, authenticated;

create or replace function private.social_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.social_post_targets t
    join public.social_posts p on p.id = t.post_id
    where p.status = 'scheduled' and p.scheduled_at <= now()
      and ((t.status = 'pending' and (t.next_attempt_at is null or t.next_attempt_at <= now()))
        or (t.status = 'running' and t.locked_until < now()))
  ) then
    perform private.social_call('publish');
  end if;
  delete from public.social_oauth_states where created_at < now() - interval '1 hour';
end $$;

revoke all on function private.social_tick() from public, anon, authenticated;

select cron.schedule('social-publish', '* * * * *', 'select private.social_tick()');
select cron.schedule('social-refresh', '0 19 * * *', $$select private.social_call('refresh')$$);
