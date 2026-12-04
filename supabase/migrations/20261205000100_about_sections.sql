-- Portfolio: the About page, one row per section, managed from the admin.
-- Same rules as the other portfolio tables: anyone can read published rows, only admins (private.is_admin()) can write.
--
-- kind      what the section shows
--   hero      title, body (one paragraph), items = stats { title: value, meta: label }
--   text      title, body (paragraphs separated by a blank line)
--   facts     title, items { title: label, text: value }
--   timeline  title, items { meta: period, title, subtitle, text }
--   list      title, optional body, items { title, text }
create table if not exists public.about_sections (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),   -- also the #anchor on the page
  kind text not null default 'text' check (kind in ('hero', 'text', 'facts', 'timeline', 'list')),
  eyebrow text not null default '',                                     -- small label, also the section's tab
  title text not null check (length(title) between 1 and 200),         -- *words* become the italic accent
  body text not null default '',
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists about_sections_touch on public.about_sections;
create trigger about_sections_touch before update on public.about_sections for each row execute function public.touch_updated_at();
alter table public.about_sections enable row level security;
grant select on public.about_sections to anon, authenticated;
grant insert, update, delete on public.about_sections to authenticated;

drop policy if exists "Published about_sections are public" on public.about_sections;
create policy "Published about_sections are public" on public.about_sections for select to anon, authenticated
  using (status = 'published' or (select private.is_admin()));
drop policy if exists "Admins insert about_sections" on public.about_sections;
create policy "Admins insert about_sections" on public.about_sections for insert to authenticated with check ((select private.is_admin()));
drop policy if exists "Admins update about_sections" on public.about_sections;
create policy "Admins update about_sections" on public.about_sections for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists "Admins delete about_sections" on public.about_sections;
create policy "Admins delete about_sections" on public.about_sections for delete to authenticated using ((select private.is_admin()));

create index if not exists about_sections_order_idx on public.about_sections (sort_order, created_at);
