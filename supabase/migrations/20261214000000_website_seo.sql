-- SEO for every page the admin's Website group controls, like the hub items (20261210000000_item_seo.sql):
--   seo_title, seo_description : what Google shows; empty means the website's own default
--   focus_keyword              : the search phrase the page should rank for (the admin scores the page against it)
--   content                    : an "About this page" section in Markdown, written in the article editor
--   faqs                       : [{ "q": "…", "a": "…" }], shown on the page and sent to Google as FAQ data
--   noindex                    : keep the page out of search results and the sitemap
-- web_about: only the hero row's fields are used; they are the About page's SEO.
-- web_team: each person gets a page at /team/<slug>.

do $$
declare t text;
begin
  foreach t in array array['web_divisions', 'web_services', 'web_products', 'web_projects', 'web_about', 'web_team'] loop
    execute format('alter table public.%I add column if not exists seo_title text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists seo_description text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists focus_keyword text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists content text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists faqs jsonb not null default %L::jsonb', t, '[]');
    execute format('alter table public.%I add column if not exists noindex boolean not null default false', t);
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_seo_lengths');
    execute format('alter table public.%I add constraint %I check (length(seo_title) <= 120 and length(seo_description) <= 320 and length(focus_keyword) <= 100 and length(content) <= 100000)', t, t || '_seo_lengths');
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_faqs_is_array');
    execute format('alter table public.%I add constraint %I check (jsonb_typeof(faqs) = %L)', t, t || '_faqs_is_array', 'array');
  end loop;
end $$;
