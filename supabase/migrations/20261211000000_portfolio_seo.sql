-- SEO for the rest of the portfolio.
-- 1. Experience and achievements get their own pages (/experience/<slug>, /achievements/<slug>) with the same SEO
--    fields as hub items (20261210000000_item_seo.sql): seo_title, seo_description, focus_keyword, content (the page's
--    main text, Markdown), faqs ([{ "q", "a" }]) and noindex.
-- 2. page_seo: one row per main portfolio page (Home, About, Work tabs, Resume, Contact), edited in the admin's
--    Page SEO screen. Empty fields keep the wording in the portfolio's code. content is a short text shown near the
--    end of the page; faqs are shown on the page and sent to Google as FAQ data.

do $$
declare t text;
begin
  foreach t in array array['experiences', 'achievements'] loop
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

create table if not exists public.page_seo (
  path text primary key check (path in ('/', '/about', '/projects', '/experience', '/skills', '/achievements', '/resume', '/contact')),
  seo_title text not null default '' check (length(seo_title) <= 120),
  seo_description text not null default '' check (length(seo_description) <= 320),
  focus_keyword text not null default '' check (length(focus_keyword) <= 100),
  content text not null default '' check (length(content) <= 100000),
  faqs jsonb not null default '[]'::jsonb check (jsonb_typeof(faqs) = 'array'),
  noindex boolean not null default false,
  updated_at timestamptz not null default now()
);

drop trigger if exists page_seo_touch on public.page_seo;
create trigger page_seo_touch before update on public.page_seo
  for each row execute function public.touch_updated_at();

alter table public.page_seo enable row level security;

grant select on public.page_seo to anon, authenticated;
grant insert, update, delete on public.page_seo to authenticated;

drop policy if exists "Anyone reads page SEO" on public.page_seo;
create policy "Anyone reads page SEO" on public.page_seo for select to anon, authenticated using (true);
drop policy if exists "Admins insert page SEO" on public.page_seo;
create policy "Admins insert page SEO" on public.page_seo for insert to authenticated with check ((select private.is_admin()));
drop policy if exists "Admins update page SEO" on public.page_seo;
create policy "Admins update page SEO" on public.page_seo for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists "Admins delete page SEO" on public.page_seo;
create policy "Admins delete page SEO" on public.page_seo for delete to authenticated using ((select private.is_admin()));
