-- Client reviews on the Omni Systems home page (omnisystems.my), managed under Website → Reviews.
--
-- Only real feedback from real clients. A review can be published only once the client has agreed to it
-- being shown (consent), with their name and, if given, their photo. The home page section stays hidden
-- until at least one review is published.
--
-- Same rules as the other web_* tables: anyone can read published rows, only admins can write. The website
-- reads published rows when it builds (scripts/pull-content.mjs there).

create table if not exists public.web_testimonials (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(name) between 1 and 120),        -- as the client agreed to be named
  role text not null default '' check (length(role) <= 120),         -- e.g. "Owner"
  company text not null default '' check (length(company) <= 160),
  service text not null default '' check (length(service) <= 160),  -- what we built for them
  rating integer not null default 5 check (rating between 1 and 5),
  body text not null default '' check (length(body) <= 1200),
  photo_url text,
  reviewed_on date,
  source text not null default 'direct' check (source in ('direct', 'google')),
  source_url text,                                                   -- the review on Google, when there is one
  consent boolean not null default false,                            -- the client agreed to it being shown
  featured boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint web_testimonials_consent_to_publish check (status = 'draft' or (consent and length(body) > 0))
);

drop trigger if exists web_testimonials_touch on public.web_testimonials;
create trigger web_testimonials_touch before update on public.web_testimonials for each row execute function public.touch_updated_at();
alter table public.web_testimonials enable row level security;
grant select on public.web_testimonials to anon, authenticated;
grant insert, update, delete on public.web_testimonials to authenticated;
drop policy if exists "Published web_testimonials are public" on public.web_testimonials;
create policy "Published web_testimonials are public" on public.web_testimonials for select to anon, authenticated using (status = 'published' or (select private.is_admin()));
drop policy if exists "Admins insert web_testimonials" on public.web_testimonials;
create policy "Admins insert web_testimonials" on public.web_testimonials for insert to authenticated with check ((select private.is_admin()));
drop policy if exists "Admins update web_testimonials" on public.web_testimonials;
create policy "Admins update web_testimonials" on public.web_testimonials for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists "Admins delete web_testimonials" on public.web_testimonials;
create policy "Admins delete web_testimonials" on public.web_testimonials for delete to authenticated using ((select private.is_admin()));
create index if not exists web_testimonials_order_idx on public.web_testimonials (sort_order, created_at);
