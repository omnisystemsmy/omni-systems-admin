-- SEO for hub items (resources, courses, apps, services) and portfolio projects, like blog articles have.
--   seo_title, seo_description : what Google shows; empty means the item's own title and description.
--   focus_keyword              : the search phrase the page should rank for (the admin scores the page against it).
--   content                    : the long "About" section in Markdown, written in the same editor as articles
--                                (hub items only; projects already have details).
--   faqs                       : [{ "q": "…", "a": "…" }], shown on the page and as FAQ structured data.
--   noindex                    : keep the page out of search results and the sitemap.
-- Plus site_deploys: when the admin saves a live hub item, the Edge Function `site-deploy` rebuilds the hub on
-- Vercel (its HTML is prerendered at build time), at most once a minute.

do $$
declare t text;
begin
  foreach t in array array['products', 'courses', 'apps', 'services', 'projects'] loop
    execute format('alter table public.%I add column if not exists seo_title text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists seo_description text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists focus_keyword text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists faqs jsonb not null default %L::jsonb', t, '[]');
    execute format('alter table public.%I add column if not exists noindex boolean not null default false', t);
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_seo_lengths');
    execute format('alter table public.%I add constraint %I check (length(seo_title) <= 120 and length(seo_description) <= 320 and length(focus_keyword) <= 100)', t, t || '_seo_lengths');
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_faqs_is_array');
    execute format('alter table public.%I add constraint %I check (jsonb_typeof(faqs) = %L)', t, t || '_faqs_is_array', 'array');
  end loop;
  foreach t in array array['products', 'courses', 'apps', 'services'] loop
    execute format('alter table public.%I add column if not exists content text not null default %L', t, '');
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_content_length');
    execute format('alter table public.%I add constraint %I check (length(content) <= 100000)', t, t || '_content_length');
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Rebuild requests (written only by the site-deploy Edge Function with the service role)
-- ---------------------------------------------------------------------------
create table if not exists public.site_deploys (
  site text primary key check (site in ('hub')),
  requested_at timestamptz,
  triggered_at timestamptz,
  last_error text
);

alter table public.site_deploys enable row level security;

drop policy if exists site_deploys_admin_read on public.site_deploys;
create policy site_deploys_admin_read on public.site_deploys for select to authenticated using ((select private.is_admin()));

revoke all on public.site_deploys from anon;
grant select on public.site_deploys to authenticated;

insert into public.site_deploys (site) values ('hub') on conflict (site) do nothing;
