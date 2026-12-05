-- Newsletter issues: emails written in the admin (Blog → Newsletter) and sent to confirmed subscribers.
--
-- The admin writes an issue (subject, preview text, Markdown body, audience) and saves it here. Sending goes through
-- the Edge Function `newsletter-send` (admins only), which emails every `subscribed` address in the audience through
-- Resend, each with its own unsubscribe link, and records one row per address in `newsletter_deliveries`.
-- The deliveries make sending safe to resume: an address that already got the issue is never emailed twice.

create table if not exists public.newsletter_issues (
  id uuid primary key default gen_random_uuid(),
  subject text not null default '' check (char_length(subject) <= 200),
  preheader text not null default '' check (char_length(preheader) <= 200),
  body text not null default '' check (char_length(body) <= 100000),
  audience text not null default 'en' check (audience in ('en', 'ms', 'all')),
  post_id uuid references public.blog_posts (id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'sending', 'sent')),
  recipients integer not null default 0,
  sent_count integer not null default 0,
  failed_count integer not null default 0,
  last_error text check (char_length(last_error) <= 1000),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists newsletter_issues_updated_idx on public.newsletter_issues (updated_at desc);

drop trigger if exists newsletter_issues_touch on public.newsletter_issues;
create trigger newsletter_issues_touch before update on public.newsletter_issues
  for each row execute function public.touch_updated_at();

alter table public.newsletter_issues enable row level security;

revoke all on public.newsletter_issues from anon, authenticated;
-- Admins write drafts. Status and counts are only changed by the send function (service role).
grant select, delete on public.newsletter_issues to authenticated;
grant insert (subject, preheader, body, audience, post_id) on public.newsletter_issues to authenticated;
grant update (subject, preheader, body, audience, post_id) on public.newsletter_issues to authenticated;

drop policy if exists "Admins read issues" on public.newsletter_issues;
create policy "Admins read issues" on public.newsletter_issues for select to authenticated using ((select private.is_admin()));
drop policy if exists "Admins insert issues" on public.newsletter_issues;
create policy "Admins insert issues" on public.newsletter_issues for insert to authenticated with check ((select private.is_admin()));
-- A sent issue is a record of what went out: it can no longer be edited.
drop policy if exists "Admins update draft issues" on public.newsletter_issues;
create policy "Admins update draft issues" on public.newsletter_issues for update to authenticated
  using ((select private.is_admin()) and status = 'draft') with check ((select private.is_admin()) and status = 'draft');
drop policy if exists "Admins delete issues" on public.newsletter_issues;
create policy "Admins delete issues" on public.newsletter_issues for delete to authenticated using ((select private.is_admin()) and status <> 'sending');

create table if not exists public.newsletter_deliveries (
  issue_id uuid not null references public.newsletter_issues (id) on delete cascade,
  subscriber_id uuid not null references public.newsletter_subscribers (id) on delete cascade,
  status text not null check (status in ('sent', 'failed')),
  provider_id text check (char_length(provider_id) <= 100),
  error text check (char_length(error) <= 500),
  created_at timestamptz not null default now(),
  primary key (issue_id, subscriber_id)
);

create index if not exists newsletter_deliveries_subscriber_idx on public.newsletter_deliveries (subscriber_id);

alter table public.newsletter_deliveries enable row level security;
revoke all on public.newsletter_deliveries from anon, authenticated;
grant select on public.newsletter_deliveries to authenticated;
drop policy if exists "Admins read deliveries" on public.newsletter_deliveries;
create policy "Admins read deliveries" on public.newsletter_deliveries for select to authenticated using ((select private.is_admin()));
