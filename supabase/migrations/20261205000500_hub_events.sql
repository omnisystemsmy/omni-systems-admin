-- Visitor activity on the hub, for the admin dashboard: downloads, buy clicks, app opens and WhatsApp enquiries.
-- Anyone may record an event (the hub runs with the publishable key); only admins can read them.
-- No personal data is stored: no IP, no user agent, no user id. Just what was clicked, and when.

create table if not exists public.hub_events (
  id bigint generated always as identity primary key,
  event text not null check (event in ('download', 'buy_click', 'app_open', 'enquiry_click')),
  item_type text check (item_type in ('resource', 'course', 'app', 'service')),
  item_slug text check (char_length(item_slug) <= 200),
  item_title text check (char_length(item_title) <= 200),
  path text check (char_length(path) <= 300),
  created_at timestamptz not null default now()
);

create index if not exists hub_events_created_at_idx on public.hub_events (created_at desc);
create index if not exists hub_events_event_created_at_idx on public.hub_events (event, created_at desc);

alter table public.hub_events enable row level security;

-- Visitors can only add rows, never read, change or delete them. created_at is always the server's time.
revoke all on public.hub_events from anon, authenticated;
grant insert (event, item_type, item_slug, item_title, path) on public.hub_events to anon, authenticated;
grant select, delete on public.hub_events to authenticated;

drop policy if exists "Anyone records hub events" on public.hub_events;
create policy "Anyone records hub events" on public.hub_events for insert to anon, authenticated with check (true);

drop policy if exists "Admins read hub events" on public.hub_events;
create policy "Admins read hub events" on public.hub_events for select to authenticated using ((select private.is_admin()));

drop policy if exists "Admins delete hub events" on public.hub_events;
create policy "Admins delete hub events" on public.hub_events for delete to authenticated using ((select private.is_admin()));
