-- Newsletter: readers subscribe from the portfolio blog, with double opt-in.
--
-- 1. The form on yusufaiman.me posts to the portfolio's /api/newsletter, which calls the Edge Function `newsletter`.
-- 2. The function (service role) saves the address as `pending` and emails a confirmation link with the row's token.
-- 3. The link opens yusufaiman.me/newsletter/confirm, which confirms through the function: status becomes `subscribed`.
-- Every email carries an unsubscribe link with the same token (yusufaiman.me/newsletter/unsubscribe).
--
-- The public has no access to this table at all: only the function writes it, and only admins read, change or delete it.
-- Stored per reader: the address, the language they signed up in and the page they were on. No IP, no name.

create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null check (char_length(email) between 3 and 254 and email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  lang text not null default 'en' check (lang in ('en', 'ms')),
  status text not null default 'pending' check (status in ('pending', 'subscribed', 'unsubscribed')),
  source text check (char_length(source) <= 300),
  token uuid not null default gen_random_uuid(),
  confirm_sent_at timestamptz,
  confirmed_at timestamptz,
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (email)
);

create unique index if not exists newsletter_subscribers_token_idx on public.newsletter_subscribers (token);
create index if not exists newsletter_subscribers_status_idx on public.newsletter_subscribers (status, created_at desc);

drop trigger if exists newsletter_subscribers_touch on public.newsletter_subscribers;
create trigger newsletter_subscribers_touch before update on public.newsletter_subscribers
  for each row execute function public.touch_updated_at();

alter table public.newsletter_subscribers enable row level security;

revoke all on public.newsletter_subscribers from anon, authenticated;
grant select, update (status, lang, unsubscribed_at), delete on public.newsletter_subscribers to authenticated;

drop policy if exists "Admins read subscribers" on public.newsletter_subscribers;
create policy "Admins read subscribers" on public.newsletter_subscribers for select to authenticated using ((select private.is_admin()));
drop policy if exists "Admins update subscribers" on public.newsletter_subscribers;
create policy "Admins update subscribers" on public.newsletter_subscribers for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists "Admins delete subscribers" on public.newsletter_subscribers;
create policy "Admins delete subscribers" on public.newsletter_subscribers for delete to authenticated using ((select private.is_admin()));

-- A sign-up is also a site event, so the dashboard can show it (no address is stored there).
alter table public.site_events drop constraint if exists site_events_event_check;
alter table public.site_events add constraint site_events_event_check check (event in (
  'page_view', 'download', 'buy_click', 'app_open', 'enquiry_click', 'resume_download', 'contact_submit', 'outbound_click', 'article_read',
  'newsletter_signup'));
