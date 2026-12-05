-- Blog: articles written in the admin, published on the portfolio at /blog.
--
-- content is Markdown. Besides the usual syntax it has two blocks the portfolio renders itself:
--   :::product {type="course" slug="intro-to-flutter"} :::     a card for a hub item (resource, course, app, service)
--   :::callout {type="tip"}                                    a highlighted note (tip, note, warning)
--   …markdown…
--   :::
--
-- A post is public when status = 'published' and published_at has passed, so a future published_at schedules it.
-- lang and translation_of are ready for a Malay edition of a post (phase 2); for now everything is 'en'.

create table if not exists public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 120),
  lang text not null default 'en' check (lang in ('en', 'ms')),
  translation_of uuid references public.blog_posts (id) on delete set null,
  title text not null check (length(title) between 1 and 200),
  excerpt text not null default '' check (length(excerpt) <= 400),
  content text not null default '' check (length(content) <= 300000),
  cover_url text,
  cover_alt text,
  category text not null default 'Guides',
  tags text[] not null default '{}',
  seo_title text check (seo_title is null or length(seo_title) <= 120),
  seo_description text check (seo_description is null or length(seo_description) <= 320),
  focus_keyword text check (focus_keyword is null or length(focus_keyword) <= 100),
  products jsonb not null default '[]'::jsonb check (jsonb_typeof(products) = 'array'),  -- [{ "type": "course", "slug": "…" }] for the closing "Get it" section
  reading_minutes integer not null default 1 check (reading_minutes > 0),
  word_count integer not null default 0 check (word_count >= 0),
  featured boolean not null default false,
  noindex boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (lang, slug),
  check (status = 'draft' or published_at is not null)
);

create index if not exists blog_posts_public_idx on public.blog_posts (lang, status, published_at desc);
create index if not exists blog_posts_category_idx on public.blog_posts (category);
create index if not exists blog_posts_tags_idx on public.blog_posts using gin (tags);

drop trigger if exists blog_posts_touch on public.blog_posts;
create trigger blog_posts_touch before update on public.blog_posts
  for each row execute function public.touch_updated_at();

alter table public.blog_posts enable row level security;

revoke all on public.blog_posts from anon, authenticated;
grant select on public.blog_posts to anon, authenticated;
grant insert, update, delete on public.blog_posts to authenticated;

drop policy if exists "Published posts are public" on public.blog_posts;
create policy "Published posts are public" on public.blog_posts
  for select to anon, authenticated
  using ((status = 'published' and published_at <= now()) or (select private.is_admin()));

drop policy if exists "Admins insert posts" on public.blog_posts;
create policy "Admins insert posts" on public.blog_posts
  for insert to authenticated with check ((select private.is_admin()));

drop policy if exists "Admins update posts" on public.blog_posts;
create policy "Admins update posts" on public.blog_posts
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

drop policy if exists "Admins delete posts" on public.blog_posts;
create policy "Admins delete posts" on public.blog_posts
  for delete to authenticated using ((select private.is_admin()));
