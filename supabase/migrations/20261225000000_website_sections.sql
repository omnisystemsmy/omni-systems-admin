-- Everything on omnisystems.my that is not yet a catalogue item, so no copy is left hardcoded in the website:
--
--   web_sections    the copy of every page section, one row per slug: the home page (hero, technology strip,
--                   company figures, section headings, quick quote steps), the Services and Industries landing
--                   pages and the process steps. The slugs are the website's (data/sections.ts there).
--   web_industries  the industries: /industries, one page each at /industries/<slug>, the home page cards and
--                   the industry filter on /services. Service codes are checked against web_services at build.
--   web_faq         the FAQ on /faq, the home page and the industry pages.
--   web_settings    one row ("site"): contact details, WhatsApp openers and social profiles.
--
-- Managed under Website → Page sections, Industries, FAQ and Site settings. Same rules as the other web_* tables:
-- anyone can read published rows, only admins can write. The website reads published rows when it builds
-- (scripts/pull-content.mjs there) and keeps its own copy of the text for any row that is missing.
-- Start the content from the live site with supabase/seed-sections.sql (or run setup-sections.sql, both in one).

create table if not exists public.web_sections (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  page text not null default 'home' check (page in ('home', 'services', 'industries', 'shared')),
  eyebrow text not null default '' check (length(eyebrow) <= 60),
  title text not null check (length(title) between 1 and 200),
  body text not null default '' check (length(body) <= 2000),
  image_url text,
  image_alt text not null default '' check (length(image_alt) <= 200),
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),       -- facts, steps, figures…
  tags text[] not null default '{}',                                                    -- technology slugs
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),        -- button labels and links
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.web_industries (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(name) between 1 and 80),
  headline text not null default '' check (length(headline) <= 120),   -- the card's bold line: what we build
  audience text not null default '' check (length(audience) <= 120),   -- "for clinics and polyclinics"
  summary text not null default '' check (length(summary) <= 800),
  sector text not null default 'other',                                -- the contact form's sector, preselected
  caution text not null default '' check (length(caution) <= 800),     -- an honest limit worth saying
  requirements jsonb not null default '[]'::jsonb check (jsonb_typeof(requirements) = 'array'),  -- [{need, today, solution, codes[]}]
  services jsonb not null default '[]'::jsonb check (jsonb_typeof(services) = 'array'),          -- [{code, use}]; first three on the home card
  starting_points text[] not null default '{}',
  questions jsonb not null default '[]'::jsonb check (jsonb_typeof(questions) = 'array'),        -- [{q, a}]
  projects text[] not null default '{}',                               -- portfolio slugs of client work here
  photo_url text,
  photo_alt text not null default '' check (length(photo_alt) <= 200),
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.web_faq (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  question text not null check (length(question) between 1 and 300),
  answer text not null check (length(answer) between 1 and 3000),   -- plain text: shown and sent to Google as is
  source text not null default '' check (length(source) <= 200),   -- where the fact comes from; not shown
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.web_settings (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique default 'site' check (slug = 'site'),
  legal_name text not null default '',
  registration_no text not null default '',
  email text not null default '',
  phone text not null default '',            -- local form, 010-794 5662
  phone_display text not null default '',    -- +60 10-794 5662
  phone_intl text not null default '',       -- digits for wa.me and tel:, 60107945662
  address text not null default '',
  location text not null default '',
  whatsapp_message text not null default '',
  whatsapp_services_message text not null default '',
  socials jsonb not null default '[]'::jsonb check (jsonb_typeof(socials) = 'array'),   -- [{platform, handle, url}]
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['web_sections', 'web_industries', 'web_faq', 'web_settings'] loop
    execute format('drop trigger if exists %1$s_touch on public.%1$s', t);
    execute format('create trigger %1$s_touch before update on public.%1$s for each row execute function public.touch_updated_at()', t);
    execute format('alter table public.%1$s enable row level security', t);
    execute format('grant select on public.%1$s to anon, authenticated', t);
    execute format('grant insert, update, delete on public.%1$s to authenticated', t);
    execute format('drop policy if exists "Published %1$s are public" on public.%1$s', t);
    execute format('create policy "Published %1$s are public" on public.%1$s for select to anon, authenticated using (status = ''published'' or (select private.is_admin()))', t);
    execute format('drop policy if exists "Admins insert %1$s" on public.%1$s', t);
    execute format('create policy "Admins insert %1$s" on public.%1$s for insert to authenticated with check ((select private.is_admin()))', t);
    execute format('drop policy if exists "Admins update %1$s" on public.%1$s', t);
    execute format('create policy "Admins update %1$s" on public.%1$s for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))', t);
    execute format('drop policy if exists "Admins delete %1$s" on public.%1$s', t);
    execute format('create policy "Admins delete %1$s" on public.%1$s for delete to authenticated using ((select private.is_admin()))', t);
    execute format('create index if not exists %1$s_order_idx on public.%1$s (sort_order, created_at)', t);
  end loop;
end $$;
