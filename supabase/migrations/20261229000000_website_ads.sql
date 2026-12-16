-- Campaigns ("ads") on omnisystems.my, managed under Website → Ads.
--
-- Each one has a title, a short description, an optional picture and one link (a button). It is shown in the
-- pop-up, in the thin bar above the header, or both. Several can be live at once: the bar and the pop-up rotate
-- through them, in sort order. Optional start and end dates (inclusive, Malaysia time) let a campaign run
-- itself: the website checks them again in the visitor's browser, so an ad that ends between builds disappears.
--
-- Same rules as the other web_* tables: anyone can read published rows, only admins can write. The website
-- reads published rows when it builds (scripts/pull-content.mjs there). Run in the SQL Editor of the Omni project.

create table if not exists public.web_ads (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (length(title) between 1 and 120),
  body text not null default '' check (length(body) <= 400),          -- the pop-up's description
  bar_text text not null default '' check (length(bar_text) <= 140),  -- the line after the title in the bar
  image_url text,                                                     -- the pop-up's picture, 16:9
  image_alt text not null default '' check (length(image_alt) <= 200),
  cta_label text not null default 'Learn more' check (length(cta_label) between 1 and 40),
  cta_href text not null check (length(cta_href) between 1 and 500), -- a page (/services) or a full https:// link
  placement text not null default 'both' check (placement in ('both', 'popup', 'bar')),
  starts_on date,
  ends_on date,
  featured boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint web_ads_dates check (starts_on is null or ends_on is null or starts_on <= ends_on)
);

drop trigger if exists web_ads_touch on public.web_ads;
create trigger web_ads_touch before update on public.web_ads for each row execute function public.touch_updated_at();
alter table public.web_ads enable row level security;
grant select on public.web_ads to anon, authenticated;
grant insert, update, delete on public.web_ads to authenticated;
drop policy if exists "Published web_ads are public" on public.web_ads;
create policy "Published web_ads are public" on public.web_ads for select to anon, authenticated using (status = 'published' or (select private.is_admin()));
drop policy if exists "Admins insert web_ads" on public.web_ads;
create policy "Admins insert web_ads" on public.web_ads for insert to authenticated with check ((select private.is_admin()));
drop policy if exists "Admins update web_ads" on public.web_ads;
create policy "Admins update web_ads" on public.web_ads for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists "Admins delete web_ads" on public.web_ads;
create policy "Admins delete web_ads" on public.web_ads for delete to authenticated using ((select private.is_admin()));
create index if not exists web_ads_order_idx on public.web_ads (sort_order, created_at);
