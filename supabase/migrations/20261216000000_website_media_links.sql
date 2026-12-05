-- More for the website's items (Website group):
--   web_divisions, web_services   cover_url, cover_alt: a cover image (16:9) on the card and the page
--   web_products                  privacy_policy, terms: Markdown, published at /products/<slug>/privacy and /terms
--                                 downloads: [{ "platform", "url" }]: Google Play, App Store, Windows, macOS, Linux, web
--   web_team                      links: [{ "platform", "url" }]: LinkedIn, GitHub, Instagram, X, email, website…
-- Portfolio already has image_url (with its width and height).

alter table public.web_divisions add column if not exists cover_url text;
alter table public.web_divisions add column if not exists cover_alt text not null default '';
alter table public.web_services add column if not exists cover_url text;
alter table public.web_services add column if not exists cover_alt text not null default '';

alter table public.web_products add column if not exists privacy_policy text not null default '';
alter table public.web_products add column if not exists terms text not null default '';
alter table public.web_products add column if not exists downloads jsonb not null default '[]'::jsonb;
alter table public.web_team add column if not exists links jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'web_products_downloads_array') then
    alter table public.web_products add constraint web_products_downloads_array check (jsonb_typeof(downloads) = 'array');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'web_team_links_array') then
    alter table public.web_team add constraint web_team_links_array check (jsonb_typeof(links) = 'array');
  end if;
end $$;
