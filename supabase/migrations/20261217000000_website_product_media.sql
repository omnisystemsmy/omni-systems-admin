-- Product images (Website group, web_products):
--   cover_url, cover_alt   a cover image (16:9) for the product's card, with its logo on top
--   screenshots            [{ "url", "alt", "width", "height" }]: the app's interface, shown on its product page
-- logo_url and shot_url stay as they are (shot_url: the browser-framed screenshot platforms already use).

alter table public.web_products add column if not exists cover_url text;
alter table public.web_products add column if not exists cover_alt text not null default '';
alter table public.web_products add column if not exists screenshots jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'web_products_screenshots_array') then
    alter table public.web_products add constraint web_products_screenshots_array check (jsonb_typeof(screenshots) = 'array');
  end if;
end $$;
