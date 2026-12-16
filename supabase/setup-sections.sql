-- Page sections, industries, FAQ and site settings for the admin's Website group, and products of any kind:
-- run in the SQL Editor of the Omni project. = migrations/20261225000000_website_sections.sql
-- + migrations/20261226000000_website_product_types.sql + migrations/20261227000000_website_hero_images.sql
-- + migrations/20261228000000_website_no_hardcoded_counts.sql + seed-sections.sql (generated; edit those, not this
-- file). Safe to run again, also if you ran an earlier version: it never overwrites rows edited in the admin.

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

-- Products of any kind, and only the featured ones on the home page.
--
-- web_products.product_group was "Omni Apps" or one of four platform groups, and the website had those two
-- kinds built in. It is now the product's type, in the plural, typed in the admin: "Platforms", "Omni Apps",
-- "Systems", "Ebooks", "Templates"… Each type is a tab on /products; category is the filter there, for every
-- type (it was for Omni Apps only). The home page shows only the products marked Featured.
--
-- This migration:
--   1. moves the four platforms to type "Platforms", keeping their old group as the category;
--   2. marks those four Featured, so the home page keeps showing them until you choose otherwise;
--   3. adds the Products page hero to Website → Page sections and updates the home page products copy
--      (only where it is still the original text: nothing edited in the admin is overwritten).
--
-- Safe to run again. The website reads the old values too, so it does not matter whether it runs before or
-- after the website is deployed.

-- 1. Platform groups become categories of the type "Platforms".
update public.web_products
set category = product_group,
    product_group = 'Platforms'
where product_group in ('Personal Digital Experience', 'Business Operating Systems',
                        'Influence Discovery & Collaboration', 'Personal Identity & Self-Understanding')
  and category = '';

alter table public.web_products alter column product_group set default 'Products';
comment on column public.web_products.product_group is
  'The product''s type, plural: a tab on /products, e.g. Platforms, Omni Apps, Systems, Ebooks.';
comment on column public.web_products.category is
  'Optional: the filter on /products, for every type, e.g. Business Management.';
comment on column public.web_products.kind is
  'One line on what it is, under the name, e.g. CRM system, Ebook.';
comment on column public.web_products.featured is
  'Shown on the home page (eight at most, by sort_order); the rest are counted under them.';

-- 2. The home page showed the four platforms: keep it that way until the admin says otherwise.
update public.web_products
set featured = true
where slug in ('kentra', 'octomations', 'intrafluence', 'trueself')
  and not exists (select 1 from public.web_products where featured);

-- 3. Page sections: a Products page, and the home page products copy without the Omni Apps line.
do $$
begin
  if to_regclass('public.web_sections') is null then
    raise notice 'web_sections does not exist yet: run setup-sections.sql, which includes this step.';
    return;
  end if;

  alter table public.web_sections drop constraint if exists web_sections_page_check;
  alter table public.web_sections add constraint web_sections_page_check
    check (page in ('home', 'products', 'services', 'industries', 'shared'));

  insert into public.web_sections (slug, page, eyebrow, title, body, items, tags, data, status, sort_order) values
    ('products-hero', 'products', '', 'Products we build and run.',
     'Platforms, systems, apps and other products made by Omni Systems. Each one shows the stage it is at, so a listed product is not necessarily a launched one.',
     '[]'::jsonb, '{}'::text[],
     '{"cta_label":"Browse all products","cta_href":"#catalogue","cta2_label":"Ask about a product","cta2_href":"/contact#brief"}'::jsonb,
     'published', 125)
  on conflict (slug) do nothing;

  update public.web_sections
  set body = 'Alongside client work we build and run products of our own. These are the ones we feature.'
  where slug = 'home-products'
    and body = 'Alongside client work we build our own platforms, and a family of focused Omni Apps.';

  update public.web_sections
  set data = (data - 'apps_text' - 'apps_link_label')
             || '{"more_text":"Every product we build, each at its own stage of development.","more_link_label":"See all products"}'::jsonb
  where slug = 'home-products'
    and not (data ? 'more_text');
end $$;

-- 4. Hero pictures for Portfolio, Technology, FAQ and Blog.
-- Website → Page sections: a hero picture (and, for Portfolio, Technology and FAQ, the hero text) for the pages that
-- had none: Portfolio, Technology, FAQ and Blog. The Services, Industries and Products heroes get their picture
-- from the rows they already have. Safe to run again.
do $$
begin
  if to_regclass('public.web_sections') is null then
    raise notice 'web_sections does not exist yet: run setup-sections.sql, which includes this step.';
    return;
  end if;

  alter table public.web_sections drop constraint if exists web_sections_page_check;
  alter table public.web_sections add constraint web_sections_page_check
    check (page in ('home', 'products', 'services', 'industries', 'portfolio', 'technology', 'faq', 'blog', 'shared'));

  insert into public.web_sections (slug, page, eyebrow, title, body, items, tags, data, status, sort_order) values
    ('portfolio-hero', 'portfolio', '', 'Work we built and shipped.',
     'Every project here was designed, built and launched by our team, from client systems to the tools we run ourselves. See what we built, the stack behind it and, where it is public, the live site.',
     '[]'::jsonb, '{}'::text[], '{}'::jsonb, 'published', 126),
    ('technology-hero', 'technology', '', 'Tools we build with.',
     'A small, proven set of tools, chosen so every project is fast, maintainable and easy to hand over. Here is what we use and what we use it for.',
     '[]'::jsonb, '{}'::text[], '{}'::jsonb, 'published', 127),
    ('faq-hero', 'faq', '', 'Questions before a quote, answered plainly.', '', '[]'::jsonb, '{}'::text[], '{}'::jsonb, 'published', 128),
    ('blog-hero', 'blog', '', 'Blog.', '', '[]'::jsonb, '{}'::text[], '{}'::jsonb, 'published', 129)
  on conflict (slug) do nothing;
end $$;

-- 5. Copy without counts, and the About menu links.
-- Website copy that named a number or listed the divisions ("Four service divisions, one team.") now says nothing
-- that goes stale when a service or division is added. Only rows still holding the original text are changed;
-- anything edited in the admin is left alone. Also adds the About menu's links to Navigation menus. Safe to run again.
do $$
begin
  if to_regclass('public.web_sections') is null then
    raise notice 'web_sections does not exist yet: run setup-sections.sql, which includes this step.';
    return;
  end if;

  update public.web_sections
  set title = 'Our services, one team.',
      body = 'Every service has a published starting price and a defined starting scope; your final price is fixed in a written quotation.'
  where slug = 'home-services'
    and title = 'Four service divisions, one team.';

  update public.web_sections
  set body = 'Each division has its own services, commercial notes and starting prices.'
  where slug = 'services-divisions'
    and body = 'Four divisions, each with its own services, commercial notes and starting prices.';

  update public.web_sections
  set data = jsonb_set(data, '{services_text}', '"Every service, grouped by division, each with a published starting price."')
  where slug = 'nav-menus'
    and data->>'services_text' = 'Websites, web applications, desktop software and mobile apps, each with a published starting price.';

  update public.web_sections
  set data = '{"about_company_title":"The company","about_help_title":"Help"}'::jsonb || data,
      items = case when jsonb_array_length(coalesce(items, '[]'::jsonb)) = 0 then
        '[{"title":"What we do","href":"/about#what","meta":"company"},{"title":"How we work","href":"/about#how","meta":"company"},{"title":"Our team","href":"/about#team","meta":"company"},{"title":"Company registration","href":"/about#record","meta":"company"},{"title":"Frequently asked questions","href":"/faq","meta":"help"},{"title":"Contact us","href":"/contact","meta":"help"},{"title":"Request a quote","href":"/contact#brief","meta":"help"}]'::jsonb
        else items end
  where slug = 'nav-menus';

  update public.web_sections set title = 'Process steps' where slug = 'process-steps' and title = 'Four steps';
  update public.web_sections set title = 'Process steps, industry pages' where slug = 'process-steps-industry' and title = 'Five steps';
end $$;

-- Seed for Website → Page sections, Industries, FAQ and Site settings: the text the website shows today.
-- Generated by the website's scripts/seed-sections.mjs from its data/ files; do not edit by hand.
-- Run after migrations/20261225000000_website_sections.sql. Safe to run again: existing rows are kept as edited.

insert into public.web_sections (slug, page, eyebrow, title, body, items, tags, data, status, sort_order) values
  ('home-hero', 'home', '', 'Technology solutions for modern businesses.', 'Omni Systems Technology develops websites, applications and customised software solutions for businesses and organisations.', '[{"title":"SSM registered"},{"title":"Published starting prices"}]'::jsonb, '{}'::text[], '{"cta_label":"Explore our services","cta_href":"/services","cta2_label":"Request a quote","cta2_href":"#quote","rating_label":"five-star client reviews","rating_href":"#reviews"}'::jsonb, 'published', 10),
  ('home-tech', 'home', '', 'Technology we work with', '', '[]'::jsonb, array['nextjs', 'typescript', 'tailwind-css', 'python', 'flutter', 'dart', 'electron', 'supabase', 'postgresql', 'cloudflare', 'vercel', 'figma']::text[], '{"link_label":"See the full stack","link_href":"/technology"}'::jsonb, 'published', 20),
  ('home-company', 'home', 'About Omni Systems', 'A technology company built on experience and accountability.', 'Omni Systems Technology is a Malaysian technology company specialising in digital development services, custom software and technology solutions for businesses and organisations.', '[{"value":"30+","title":"Projects delivered","text":"Accumulated project experience"},{"value":"{services}","title":"Development services","text":"Across {divisions} service divisions"},{"value":"Grant recipient","title":"Business grant","text":"Received by Omni Systems Technology"},{"value":"Multiple industries","title":"Industry experience","text":"Client projects in {client_industries}"}]'::jsonb, '{}'::text[], '{"location":"Puchong, Selangor, Malaysia","link_label":"About the company","link_href":"/about"}'::jsonb, 'published', 30),
  ('home-industries', 'home', '', 'Technology for different industries.', 'We develop digital solutions based on the operational requirements of different industries.', '[]'::jsonb, '{}'::text[], '{"link_label":"All industries"}'::jsonb, 'published', 40),
  ('home-services', 'home', '', 'Our services, one team.', 'Every service has a published starting price and a defined starting scope; your final price is fixed in a written quotation.', '[]'::jsonb, '{}'::text[], '{"link_label":"All services"}'::jsonb, 'published', 50),
  ('home-work', 'home', '', 'Selected client work.', 'Systems and websites we designed, built and launched for our clients. Open a project to see what we built and the technology behind it.', '[]'::jsonb, '{}'::text[], '{"link_label":"Full portfolio"}'::jsonb, 'published', 60),
  ('home-reviews', 'home', '', 'What our clients say.', 'In their own words, from the businesses we built for.', '[]'::jsonb, '{}'::text[], '{}'::jsonb, 'published', 70),
  ('home-products', 'home', '', 'Products developed by Omni Systems.', 'Alongside client work we build and run products of our own. These are the ones we feature.', '[]'::jsonb, '{}'::text[], '{"link_label":"All products"}'::jsonb, 'published', 80),
  ('home-process', 'home', '', 'How we work, from brief to handover.', 'Scope, price and timeline are set out in writing before the build begins.', '[]'::jsonb, '{}'::text[], '{}'::jsonb, 'published', 90),
  ('home-quote', 'home', '', 'Request a quote in two steps.', 'Less than a minute. No meeting needed to get started, and we reply on WhatsApp.', '[{"title":"Pick what you need and a budget","text":"One tap each. Not sure yet is a fine answer."},{"title":"Leave your name and WhatsApp","text":"Email and notes are optional. Your details are used only to reply."},{"title":"We reply with the next step","text":"Within working hours: questions if we need them, then a written quotation with scope and price."}]'::jsonb, '{}'::text[], '{"aside_text":"Have a question instead?","aside_link_label":"Send us a message"}'::jsonb, 'published', 100),
  ('home-faq', 'home', '', 'Frequently asked questions.', 'Cost, quotations, timelines and payment, answered plainly.', '[]'::jsonb, '{}'::text[], '{"link_label":"All questions"}'::jsonb, 'published', 110),
  ('nav-menus', 'shared', '', 'Navigation menus', '', '[{"title":"What we do","href":"/about#what","meta":"company"},{"title":"How we work","href":"/about#how","meta":"company"},{"title":"Our team","href":"/about#team","meta":"company"},{"title":"Company registration","href":"/about#record","meta":"company"},{"title":"Frequently asked questions","href":"/faq","meta":"help"},{"title":"Contact us","href":"/contact","meta":"help"},{"title":"Request a quote","href":"/contact#brief","meta":"help"}]'::jsonb, '{}'::text[], '{"services_text":"Every service, grouped by division, each with a published starting price.","services_link":"All services","industries_text":"What we build for each sector, and where a project could begin.","industries_link":"All industries","products_text":"Products we build and run ourselves, each at its own stage.","products_link":"All products","portfolio_text":"Client systems in daily use and the tools we run in-house.","portfolio_link":"Full portfolio","technology_text":"The languages, frameworks and services we build with, and what each is for.","technology_link":"The full stack","about_text":"Who we are, how we work and how to reach us.","about_link":"About the company","about_company_title":"The company","about_help_title":"Help"}'::jsonb, 'published', 120),
  ('process-steps', 'shared', '', 'Process steps', '', '[{"title":"Brief","text":"Tell us what you need through the form, WhatsApp or email. A short call if it helps."},{"title":"Quotation","text":"Scope, deliverables, price, payment milestones and timeline, set out in writing and valid for 30 days."},{"title":"Build","text":"Design, development, testing and review. Any scope change is assessed and quoted before the work begins."},{"title":"Handover","text":"Your acceptance, then deployment and handover as agreed, with support and maintenance available after."}]'::jsonb, '{}'::text[], '{}'::jsonb, 'published', 130),
  ('process-steps-industry', 'shared', '', 'Process steps, industry pages', '', '[{"title":"Requirements assessment","text":"Your enquiry, then discovery: your objectives, users, current systems and the problem to solve."},{"title":"Solution planning","text":"A proposal and written quotation. Once confirmed, the requirements are planned in detail."},{"title":"Development","text":"Design and development against the approved requirements. Scope changes are quoted before work begins."},{"title":"Testing and deployment","text":"Testing and your review, then acceptance and deployment as agreed."},{"title":"Handover","text":"Handover of the agreed deliverables, with post-delivery support where applicable."}]'::jsonb, '{}'::text[], '{}'::jsonb, 'published', 140),
  ('footer-credentials', 'shared', '', 'Registered and certified', '', '[{"title":"Registered with Suruhanjaya Syarikat Malaysia (SSM)","image":"https://www.omnisystems.my/assets/ssm-logo.png"},{"title":"Google Digital Marketing & E-commerce Certificate","image":"https://www.omnisystems.my/assets/google-digital-marketing-ecommerce-certificate.png"}]'::jsonb, '{}'::text[], '{}'::jsonb, 'published', 150),
  ('portfolio-hero', 'portfolio', '', 'Work we built and shipped.', 'Every project here was designed, built and launched by our team, from client systems to the tools we run ourselves. See what we built, the stack behind it and, where it is public, the live site.', '[]'::jsonb, '{}'::text[], '{}'::jsonb, 'published', 160),
  ('technology-hero', 'technology', '', 'Tools we build with.', 'A small, proven set of tools, chosen so every project is fast, maintainable and easy to hand over. Here is what we use and what we use it for.', '[]'::jsonb, '{}'::text[], '{}'::jsonb, 'published', 170),
  ('faq-hero', 'faq', '', 'Questions before a quote, answered plainly.', '', '[]'::jsonb, '{}'::text[], '{}'::jsonb, 'published', 180),
  ('blog-hero', 'blog', '', 'Blog.', '', '[]'::jsonb, '{}'::text[], '{}'::jsonb, 'published', 190),
  ('products-hero', 'products', '', 'Products we build and run.', 'Platforms, systems, apps and other products made by Omni Systems. Each one shows the stage it is at, so a listed product is not necessarily a launched one.', '[]'::jsonb, '{}'::text[], '{"cta_label":"Browse all products","cta_href":"#catalogue","cta2_label":"Ask about a product","cta2_href":"/contact#brief"}'::jsonb, 'published', 200),
  ('services-hero', 'services', '', 'Explore our development services.', 'From business websites to customised applications and software systems, explore our complete range of digital development services. Each one has an official code, an indicative starting price and a starting scope.', '[]'::jsonb, '{}'::text[], '{"cta_label":"Request a quote","cta_href":"/contact#brief","whatsapp_label":"Ask on WhatsApp","validity":"30 days","validity_label":"Quotation validity"}'::jsonb, 'published', 210),
  ('services-divisions', 'services', '', 'Browse by service division.', 'Each division has its own services, commercial notes and starting prices.', '[]'::jsonb, '{}'::text[], '{}'::jsonb, 'published', 220),
  ('services-industries', 'services', '', 'Browse by industry.', 'Choose your industry to see the services that usually answer its requirements. A service can fit several industries; it is still one service, with one code and one price.', '[]'::jsonb, '{}'::text[], '{}'::jsonb, 'published', 230),
  ('services-catalogue', 'services', '', 'All {services} services.', 'Filter by division, industry or budget. Open a service for its scope, typical range, timeline and what moves the price.', '[]'::jsonb, '{}'::text[], '{"note":"Prices are indicative starting prices in Malaysian Ringgit for the starting scope shown, per project unless stated. They are not fixed prices: the final price depends on your requirements and is confirmed in a written quotation you accept. Payment terms and the project process are in the FAQ.","cta_label":"Get a quotation","cta_href":"/contact#brief"}'::jsonb, 'published', 240),
  ('industries-hero', 'industries', '', 'Digital solutions for different industries.', 'Every industry has different operational requirements. Explore how our development services can support your organisation’s digital needs.', '[]'::jsonb, '{}'::text[], '{"cta_label":"Discuss your project","cta_href":"/contact#brief","cta2_label":"Browse all services","cta2_href":"/services"}'::jsonb, 'published', 250),
  ('industries-directory', 'industries', '', 'Choose your industry.', 'What businesses in each industry usually need, and the services in our catalogue that answer it. Open an industry for the full picture.', '[]'::jsonb, '{}'::text[], '{}'::jsonb, 'published', 260),
  ('industries-approach', 'industries', '', 'How we support different industries.', 'We do not sell an industry package. We assess your requirements, then recommend the services that fit them.', '[{"title":"Your workflow comes first","text":"We start by mapping how the work is done today: which system holds the true figures, what is typed twice and who needs access."},{"title":"What works stays","text":"Where an existing clinic system, POS or booking tool does its job, we integrate with it or work alongside it instead of replacing it."},{"title":"One phase at a time","text":"A project can start with one workflow, one location or one bottleneck, and grows when usage justifies it. Each phase is scoped and quoted in writing."}]'::jsonb, '{}'::text[], '{"aside_text":"Not listed? The same services apply well beyond these industries.","aside_link_label":"Tell us about your business","aside_link_href":"/contact#brief"}'::jsonb, 'published', 270),
  ('industries-work', 'industries', '', 'Client work by industry.', 'Projects delivered for clients, labelled with their industry.', '[]'::jsonb, '{}'::text[], '{"link_label":"Full portfolio"}'::jsonb, 'published', 280),
  ('industries-cta', 'industries', '', 'Have a specific business requirement?', 'Tell us about your organisation and the challenges you want to address. We will assess your requirements and recommend an appropriate development service.', '[]'::jsonb, '{}'::text[], '{"cta_label":"Discuss your project","cta_href":"/contact#brief","whatsapp_label":"Ask on WhatsApp"}'::jsonb, 'published', 290)
on conflict (slug) do nothing;

insert into public.web_industries (slug, name, headline, audience, summary, sector, caution, requirements, services, starting_points, questions, projects, status, sort_order) values
  ('healthcare', 'Healthcare', 'Clinic websites and booking systems', 'for clinics and polyclinics', 'Clinics and polyclinics need patients to find accurate information quickly, and staff to manage appointments without double bookings.', 'healthcare', 'Clinical records and regulated health data need their own privacy, security and compliance assessment. We do not propose medical-record features unless they are explicitly scoped, and we do not suggest replacing a clinical system without a feasibility and compliance review.', '[{"need":"Accurate clinic information online","today":"Patients cannot easily find services, doctors, branches, opening hours or contact details.","solution":"A clinic website with service, practitioner, location and contact pages.","codes":["WEB-02","WEB-03"]},{"need":"One schedule for every booking channel","today":"Appointments arrive by phone, walk-in and WhatsApp, and are confirmed by hand.","solution":"A booking system with availability, booking rules and status, run by the front desk.","codes":["WAS-05","MOB-08"]},{"need":"Customer details entered once","today":"Reception staff type the same details into separate records, so duplicates creep in.","solution":"A customer management system for non-clinical records and follow-up.","codes":["WAS-06"]},{"need":"The same routine at every branch","today":"Each branch runs its administration slightly differently, which is hard to standardise.","solution":"An operations system for agreed internal processes, used the same way at each branch.","codes":["WAS-08","MOB-05"]},{"need":"Reports management can act on","today":"Appointment volume, cancellations, service demand and branch activity are hard to see.","solution":"An admin dashboard and reports on agreed operational data.","codes":["WAS-09","WAS-11"]}]'::jsonb, '[{"code":"WEB-02","use":"Clinic information, services, practitioners, locations and contact paths."},{"code":"WAS-05","use":"Availability, booking rules, status and administration, where the requirements are defined."},{"code":"WAS-06","use":"Non-clinical customer records and follow-up, where appropriate."},{"code":"WEB-03","use":"A fuller site for a clinic group with several branches and services."},{"code":"WAS-08","use":"Standardised administrative processes across branches."},{"code":"WAS-09","use":"An interface for staff to manage agreed operational data."},{"code":"WAS-11","use":"Agreed reports on appointments, cancellations and branch activity."},{"code":"WAS-04","use":"Patient or customer access, only where the information and access model has been assessed."},{"code":"MOB-08","use":"Booking from a phone, if mobile use justifies an app."},{"code":"MOB-05","use":"An app for staff routines, if the work happens away from a desk."}]'::jsonb, array['A review of how appointments are received, confirmed and recorded', 'A clinic website with service, practitioner and branch pages', 'A booking workflow that sits alongside your existing clinic software']::text[], '[{"q":"We already use clinic software. Do we have to replace it?","a":"No. We map your existing system first and work out whether the need is a website, an integration, a separate booking workflow or a genuine gap. Replacing a clinical system is never proposed without a feasibility and compliance review."},{"q":"Can you build a system that stores patient medical records?","a":"Only when it is explicitly scoped. Clinical records and regulated health data need a separate privacy, security and compliance assessment, so a generic customer portal is not assumed to be suitable for them."}]'::jsonb, array['poliklinik-mymedik-website', 'klinik-digital-healthcare-digital-presence-platform']::text[], 'published', 10),
  ('dental', 'Dental', 'Treatment pages, bookings and recalls', 'for dental practices', 'Dental practices run on scheduled treatments and recalls, so bookings and follow-up matter as much as the website itself.', 'dental', 'Often the right answer is a clear website plus a booking workflow, not a full custom app. If you already use a booking tool, we look at integrating with it or complementing it before suggesting a replacement.', '[{"need":"Complete treatment and practitioner information","today":"Patients compare practices online and move on when treatment, practitioner, location or price details are missing.","solution":"A practice website with treatment, practitioner and location pages.","codes":["WEB-02","WEB-03"]},{"need":"A page for each treatment or campaign","today":"New treatments, promotions and launches have no dedicated enquiry path.","solution":"A landing page per treatment or campaign, with its own enquiry form.","codes":["WEB-01"]},{"need":"Bookings across practitioners, chairs and rooms","today":"Requests come in by phone, WhatsApp and social media, and several practitioners and rooms complicate the schedule.","solution":"A booking system with agreed practitioner, slot and room rules.","codes":["WAS-05"]},{"need":"Recalls that do not depend on memory","today":"Reminders and recall routines rely on staff remembering to do them.","solution":"A customer management system for enquiries, follow-up and recalls.","codes":["WAS-06"]},{"need":"Clear numbers on enquiries and bookings","today":"The owner cannot easily see which channels bring enquiries, or how many turn into appointments.","solution":"Reports on agreed booking and enquiry data.","codes":["WAS-11"]}]'::jsonb, '[{"code":"WEB-02","use":"Treatment, practitioner and location information patients can compare."},{"code":"WAS-05","use":"Bookings with agreed practitioner, slot and room rules."},{"code":"WEB-01","use":"A dedicated page for one treatment or campaign."},{"code":"WEB-03","use":"A fuller site for a specialist centre or a group of practices."},{"code":"WAS-06","use":"Enquiry and follow-up workflows, where appropriate."},{"code":"WAS-11","use":"Agreed reports on bookings and enquiries."}]'::jsonb, array['A website and booking workflow review', 'A landing page for one treatment', 'A feasibility review for a booking system']::text[], '[{"q":"Our patients just WhatsApp us. Is a booking system worth it?","a":"It depends on the numbers. We look at how many requests arrive each day, how practitioners and rooms are scheduled and what causes double bookings, then recommend the smallest change that removes the problem."},{"q":"We already have a booking tool. Can you work with it?","a":"Where it allows, yes. We prefer to integrate with or complement an existing system rather than replace it, and we check what it exposes before recommending anything."}]'::jsonb, '{}'::text[], 'published', 20),
  ('education', 'Education & Training', 'Enrolment, classes and learning portals', 'for tuition centres, academies and trainers', 'Tuition centres, academies and trainers need to enrol students, deliver material and follow progress in one place.', 'education', 'We usually recommend a phased approach: your website and registration first, then scheduling, a learner portal or an LMS once usage justifies it.', '[{"need":"Course, schedule and fee information in one place","today":"Parents and learners keep asking about timetables, fees, locations and class availability.","solution":"A website with programme, course, trainer and registration information.","codes":["WEB-02"]},{"need":"Registration and trial classes without spreadsheets","today":"Registrations, class schedules and attendance live in forms, spreadsheets and chat groups.","solution":"Online booking for trial classes, consultations or scheduled sessions.","codes":["WAS-05"]},{"need":"Learning material and progress together","today":"Course material and activities are spread across messaging apps and cloud folders.","solution":"A learning management system with course structures, learner accounts and progress tracking.","codes":["WAS-13"]},{"need":"Packages and renewals tracked for you","today":"Recurring classes, membership packages and renewals are tracked by hand.","solution":"A membership system with tiers and agreed subscription features.","codes":["WAS-12"]},{"need":"Updates parents can check themselves","today":"Staff answer the same progress and schedule questions one message at a time.","solution":"A portal where learners and parents see agreed information.","codes":["WAS-04"]},{"need":"Enrolment and retention you can measure","today":"Management cannot easily see enrolment, attendance, completion or branch performance.","solution":"Enquiry and enrolment records with agreed reports.","codes":["WAS-06","WAS-11"]}]'::jsonb, '[{"code":"WAS-13","use":"Course structures, learner accounts and progress tracking."},{"code":"WAS-12","use":"Recurring packages, membership tiers and renewals."},{"code":"WEB-02","use":"Programme, course, trainer and registration information."},{"code":"WAS-05","use":"Trial classes, consultations and scheduled sessions."},{"code":"WAS-04","use":"Learner and parent access to agreed information."},{"code":"WAS-06","use":"Enquiries, enrolment and retention follow-up."},{"code":"WAS-11","use":"Agreed reports on enrolment, attendance and completion."}]'::jsonb, array['A map of the student journey, from enquiry to renewal', 'A website and registration review', 'An LMS readiness assessment']::text[], '[{"q":"We already use Google Forms and Sheets. Why change?","a":"You may not need to change everything. We show where disconnected tools cost staff time and suggest the next useful step, which is often registration first and a learner portal or LMS later."},{"q":"Will teachers and parents actually use it?","a":"Adoption is part of the scope. We start by asking who needs access, whether courses are live, self-paced or blended, and what parents must see, then keep the first version to those needs."}]'::jsonb, '{}'::text[], 'published', 30),
  ('professional-services', 'Professional Services', 'Company profiles and client portals', 'for law, accounting and consulting firms', 'Law, accounting and consulting firms are judged on credibility before the first meeting, then need an orderly way to share documents and track client work.', 'professional', 'If Microsoft 365 or Google Workspace already does the job, we say so. A portal or workflow is proposed only where there is a defined gap, with permissions, access, retention and integration boundaries documented.', '[{"need":"A profile that earns trust before the first meeting","today":"The website does not make expertise, industries served, team credentials or the enquiry route clear.","solution":"A corporate or professional website with practice, team and portfolio pages.","codes":["WEB-03","WEB-02","WEB-04"]},{"need":"Consistent follow-up on every lead","today":"Enquiries are followed up unevenly and the pipeline is hard to see.","solution":"A CRM for leads, clients and relationships.","codes":["WAS-06"]},{"need":"Documents and status clients can access","today":"Teams resend the same documents and update clients by hand across email and messaging.","solution":"A client portal for agreed documents, requests and status information.","codes":["WAS-04"]},{"need":"Reviews and approvals out of email chains","today":"Approvals depend on email threads and manual reminders.","solution":"A workflow system for defined review and approval steps, with a history.","codes":["WAS-10"]},{"need":"Consultations booked without back-and-forth","today":"Meetings are arranged message by message.","solution":"Online booking for consultations, where scheduling is recurring.","codes":["WAS-05"]}]'::jsonb, '[{"code":"WEB-03","use":"A corporate site with practice areas, team and credentials."},{"code":"WAS-04","use":"Secure access to agreed documents, requests or status information."},{"code":"WAS-10","use":"Defined internal review and approval processes."},{"code":"WEB-02","use":"A smaller firm’s website."},{"code":"WEB-04","use":"A professional site for an independent consultant or practitioner."},{"code":"WAS-06","use":"Lead, client and relationship management."},{"code":"WAS-05","use":"Consultation booking, where scheduling is recurring."},{"code":"WAS-09","use":"An interface for agreed operational information."},{"code":"WAS-15","use":"Connections to your existing tools, where they are technically supported."}]'::jsonb, array['A review of the client journey and enquiry route', 'A discovery workshop for a portal or workflow', 'A review of the firm’s website']::text[], '[{"q":"Client information is confidential. How is access handled?","a":"Permissions, data access, retention and ownership are documented in the scope before anything is built. Your quotation or agreement sets out what is delivered and who owns it."},{"q":"We already use Microsoft 365 or Google Workspace.","a":"Then we start from what those tools already do well. A portal or workflow is proposed only for a defined gap, and connects to existing tools where they technically allow it."}]'::jsonb, '{}'::text[], 'published', 40),
  ('retail', 'Retail & Commerce', 'Online stores and stock systems', 'for shops selling online and in store', 'Shops, wholesalers and distributors that sell through several channels need one view of products, stock and orders.', 'retail', 'A new inventory system is not assumed. We map which system owns your stock figures, what your vendors’ interfaces allow and how stock moves, and can start with one workflow or one location.', '[{"need":"Stock that matches across channels","today":"Quantities are updated by hand across branches, spreadsheets, marketplaces and POS systems.","solution":"An inventory system with product records and stock movements.","codes":["WAS-07"]},{"need":"An online store tied to real stock","today":"The online storefront and internal stock drift apart.","solution":"An online store with product management, cart, checkout and agreed payment integration.","codes":["WAS-03","MOB-07"]},{"need":"Orders from every channel in one place","today":"Orders arrive by phone, WhatsApp, marketplaces and outlets, and are consolidated by hand.","solution":"An operations system for order handling, connected to the systems you keep where they allow it.","codes":["WAS-08","WAS-15"]},{"need":"Customer records for repeat business","today":"Customer details and repeat-purchase follow-up are scattered.","solution":"Customer records and defined sales workflows.","codes":["WAS-06"]},{"need":"Sales and stock reports you can trust","today":"Management has little consolidated view of stock movement, sales and product performance.","solution":"Agreed reports and filters across your data.","codes":["WAS-11"]}]'::jsonb, '[{"code":"WAS-03","use":"Product management, cart, checkout and agreed payment integration."},{"code":"WAS-07","use":"Product records, stock movements and stock visibility."},{"code":"MOB-07","use":"Browsing and ordering from a phone app."},{"code":"WAS-06","use":"Customer records and defined sales workflows."},{"code":"WAS-11","use":"Agreed reports on sales, stock and products."},{"code":"WAS-08","use":"Connecting several internal processes, such as orders and fulfilment."},{"code":"WAS-15","use":"Links to your POS, marketplace, accounting or logistics systems, where they expose usable interfaces."}]'::jsonb, array['An inventory and order-flow assessment', 'A feasibility review for linking your online store to stock']::text[], '[{"q":"Our POS already handles inventory.","a":"Then we may not replace it. We first find out which system holds the true stock figure and what its interface allows, then fill the gap around it."},{"q":"We cannot stop trading while a new system goes in.","a":"Migration constraints are part of the assessment. A project can start with one workflow or one location before it is extended."}]'::jsonb, '{}'::text[], 'published', 50),
  ('food-beverage', 'Food & Beverage', 'Menus, reservations and stock control', 'for restaurants and cafes', 'Restaurants, cafes and caterers need menus customers can browse, reservations that reach the floor, and supplies that do not run out.', 'food', 'A single outlet may only need a website or a landing page. Custom systems make sense once there are several outlets, a central kitchen or a catering operation, and we scope them around one bottleneck at a time.', '[{"need":"Menus, outlets and hours that agree everywhere","today":"Menus, locations, opening hours and promotions differ from channel to channel.","solution":"A website for locations, menus, catering and promotions, plus campaign pages.","codes":["WEB-02","WEB-09"]},{"need":"Reservations and catering enquiries in one place","today":"Reservations, catering enquiries and event orders are coordinated by hand.","solution":"A booking system for reservations or scheduled services, where the rules justify it.","codes":["WAS-05"]},{"need":"Direct orders without a middleman","today":"Customers can only order through third-party platforms.","solution":"An ordering system for direct orders, where it suits the business.","codes":["WAS-03"]},{"need":"Stock visible by outlet","today":"Ingredient and stock levels vary by outlet and are consolidated late.","solution":"Inventory and operations systems for stock, procurement or central-kitchen work.","codes":["WAS-07","WAS-08"]},{"need":"Repeat customers you can recognise","today":"Loyalty and repeat-order information is spread across platforms.","solution":"A customer or membership system for loyalty.","codes":["WAS-06","WAS-12"]}]'::jsonb, '[{"code":"WEB-02","use":"Locations, menus, catering and promotions."},{"code":"WAS-05","use":"Reservations or scheduled services, where the rules justify it."},{"code":"WAS-07","use":"Ingredient and supplier stock by outlet."},{"code":"WEB-09","use":"A page or microsite for a promotion or launch."},{"code":"WAS-03","use":"Direct ordering, where appropriate."},{"code":"WAS-08","use":"Procurement and central-kitchen workflows."},{"code":"WAS-06","use":"Customer relationships and repeat orders."},{"code":"WAS-12","use":"Loyalty membership."},{"code":"WAS-11","use":"Agreed reports on outlet and sales data."}]'::jsonb, array['A website and enquiry-path review', 'A catering booking workflow review', 'A digital operations review for several outlets']::text[], '[{"q":"We already use a POS and delivery apps.","a":"We do not replace them by default. We look at the gaps between those channels and your internal processes, and scope the work around one measurable bottleneck."},{"q":"We are a single cafe. Do we need a system?","a":"Probably not yet. A clear website or landing page is often enough until you add outlets, a central kitchen or catering."}]'::jsonb, '{}'::text[], 'published', 60),
  ('logistics', 'Logistics', 'Booking, billing and field systems', 'for freight forwarders and delivery operators', 'Freight forwarders, delivery operators and field teams juggle bookings, documents, billing and staff on the move across many parties.', 'logistics', 'Field systems are proven on a small scale first: one workflow and one user group, with devices and connectivity tested, and offline behaviour, sync conflicts, roles and data ownership defined before it grows.', '[{"need":"Bookings, jobs and billing in one system","today":"Head office receives updates late and consolidates bookings, records and invoices by hand.","solution":"An operations system for bookings, shipment records, billing and statements.","codes":["WAS-08"]},{"need":"Field data captured once, at the source","today":"Drivers and field staff send job details, photos, forms and signatures by chat and on paper.","solution":"A field app for collecting, recording and submitting operational data.","codes":["MOB-09","MOB-05"]},{"need":"Approvals and handovers on record","today":"Approvals and handovers depend on phone calls and informal messages.","solution":"A workflow system with defined approval steps and an audit history.","codes":["WAS-10"]},{"need":"Agreed information customers can check","today":"Customers ask the office for booking and shipment status.","solution":"A customer portal for agreed records and status.","codes":["WAS-04"]},{"need":"Work that continues without a connection","today":"Connectivity at depots, yards and sites is unreliable.","solution":"Offline-first desktop software, or desktop software that syncs to the cloud.","codes":["DSK-06","DSK-07"]},{"need":"Reports and links between systems","today":"Existing tools do not talk to each other, and reports are assembled by hand.","solution":"Reports on agreed data, and integrations with systems that expose an interface.","codes":["WAS-11","WAS-15"]}]'::jsonb, '[{"code":"WAS-08","use":"Bookings, shipment records, invoicing, statements of account and ledgers."},{"code":"WAS-11","use":"Agreed reports and data management."},{"code":"MOB-09","use":"Field data, photos, forms and signatures, with offline use."},{"code":"WAS-04","use":"Customer access to agreed booking and shipment information."},{"code":"WAS-10","use":"Defined approvals and handovers with an audit history."},{"code":"WAS-15","use":"Connections to systems that expose usable interfaces."},{"code":"MOB-05","use":"An app for staff operations on the move."},{"code":"MOB-10","use":"A mobile app for an existing web system."},{"code":"DSK-06","use":"Computer work that has to continue offline."},{"code":"DSK-07","use":"Local work that syncs with central data."}]'::jsonb, array['A field workflow map and proof-of-concept assessment', 'A feasibility review for mobile data capture']::text[], '[{"q":"There is no internet at some of our sites.","a":"Offline use is designed in from the start: what the app stores locally, how it syncs when a connection returns and how conflicts are resolved are agreed in the scope."},{"q":"We already have an ERP.","a":"Then the work is usually what sits around it. We check which system should receive the final data and what its interface allows before proposing anything new."}]'::jsonb, array['voyage']::text[], 'published', 70)
on conflict (slug) do nothing;

insert into public.web_faq (slug, question, answer, source, status, sort_order) values
  ('what-does-omni-systems-technology-do', 'What does Omni Systems Technology do?', 'Omni Systems Technology provides digital development services to businesses, organisations, professionals and entrepreneurs. We offer 48 services across four divisions: Website Development, Web Application & Systems Development, Desktop Software Development and Mobile Application Development.', 'Customer FAQ 1.1, 1.2', 'published', 10),
  ('i-am-unsure-which-service-i-need-can-you-help', 'I am unsure which service I need. Can you help?', 'Yes. Explain your business objectives, current challenges, intended users and desired outcome. We will assess your requirements and recommend a suitable service or combination of services. Custom projects may need additional discovery and technical assessment before a quotation can be prepared.', 'Customer FAQ 1.4, 1.5', 'published', 20),
  ('what-is-the-difference-between-a-website-and-a-web-application', 'What is the difference between a website and a web application?', 'A website mainly presents information, services or content. A web application provides interactive functionality, such as managing records, processing transactions, handling user accounts or supporting business workflows. Some projects combine both.', 'Customer FAQ 2.1', 'published', 30),
  ('how-much-do-your-services-cost', 'How much do your services cost?', 'Prices depend on the service, project complexity, required functionality, integrations, deliverables and technical requirements. Each service on this site shows an indicative starting price and a typical range. The final price is confirmed through an approved quotation.', 'Customer FAQ 3.1', 'published', 40),
  ('are-the-starting-prices-fixed-prices', 'Are the starting prices fixed prices?', 'No. A starting price applies only to a project that fits that service''s defined starting scope. Projects with additional requirements may cost more.', 'Customer FAQ 3.2', 'published', 50),
  ('how-do-i-get-a-quotation-and-is-it-free', 'How do I get a quotation, and is it free?', 'Contact us with your business name, a description of the project, your main objectives, the functionality you need, your intended users, your preferred timeframe, your budget if you have one, and any existing systems involved. The quotation process and any assessment fees are explained during the initial enquiry. Detailed discovery, technical assessment or architecture work may be charged separately if agreed in advance.', 'Customer FAQ 3.3, 3.4', 'published', 60),
  ('how-long-is-a-quotation-valid', 'How long is a quotation valid?', 'Unless otherwise stated, a standard quotation is valid for 30 calendar days. Each quotation states its own validity period.', 'Customer FAQ 3.5', 'published', 70),
  ('are-hosting-domains-and-third-party-subscriptions-included', 'Are hosting, domains and third-party subscriptions included?', 'Not automatically. They are included only when the quotation says so. Hosting, domain registration, API usage, developer accounts, software licences, payment processing and other external services may involve separate and recurring charges.', 'Customer FAQ 3.7, 6.5', 'published', 80),
  ('what-is-your-project-process', 'What is your project process?', 'Initial enquiry, discovery and assessment, proposal and quotation, project confirmation, planning and requirements, design and development, testing and review, customer acceptance, deployment and handover, then post-delivery support where applicable. The process is adapted to the project''s size and complexity.', 'Customer FAQ 4.1', 'published', 90),
  ('how-long-will-my-project-take', 'How long will my project take?', 'It depends on the project scope, complexity, technical requirements, dependencies and how quickly feedback and materials come back. A specific estimated timeline is provided in the project documents.', 'Customer FAQ 4.2', 'published', 100),
  ('what-are-your-payment-terms', 'What are your payment terms?', 'Payment milestones are defined in the quotation or project agreement. For projects below RM20,000, the standard schedule is 50% on confirmation and commencement, 30% at the agreed progress milestone, and 20% on final acceptance and handover. Different arrangements may apply to projects of RM20,000 or more.', 'Customer FAQ 5.1', 'published', 110),
  ('what-is-the-difference-between-a-revision-and-a-scope-change', 'What is the difference between a revision and a scope change?', 'A revision adjusts an existing deliverable within the approved requirements. A scope change adds a new feature, materially different functionality, an additional integration, or changes previously approved requirements. Scope changes are assessed and quoted, and may need additional fees and time, before the work begins.', 'Customer FAQ 5.2, 5.4', 'published', 120),
  ('will-i-receive-the-source-code-and-who-owns-the-project', 'Will I receive the source code, and who owns the project?', 'Ownership, usage rights and source-code delivery depend on the agreed contractual terms. The quotation or agreement states whether source code is included and sets out the ownership or licensing of the deliverables and any third-party components.', 'Customer FAQ 7.5, 9.1', 'published', 130),
  ('do-you-provide-a-warranty-and-ongoing-maintenance', 'Do you provide a warranty and ongoing maintenance?', 'The defect-correction period and warranty conditions are specified in the quotation or project agreement. Ongoing maintenance and technical support can be arranged under a service agreement that defines the coverage, fees, service hours and exclusions.', 'Customer FAQ 8.1, 8.3', 'published', 140),
  ('where-are-you-based', 'Where are you based?', 'We are at 6B, Jalan PU 7/2, Pusat Bandar Puchong Utama, 47100 Puchong, Selangor, Malaysia. Omni Systems Technology is registered under the Registration of Businesses Act 1956, registration number 202603172822 (MA0349064-H).', 'Customer FAQ 10; data/site.ts', 'published', 150)
on conflict (slug) do nothing;

insert into public.web_settings (slug, legal_name, registration_no, email, phone, phone_display, phone_intl, address, location, whatsapp_message, whatsapp_services_message, socials, status) values
  ('site', 'Omni Systems Technology', '202603172822 (MA0349064-H)', 'omnisystems.root@gmail.com', '010-794 5662', '+60 10-794 5662', '60107945662', '6B, Jalan PU 7/2, Pusat Bandar Puchong Utama, 47100 Puchong, Selangor', 'Malaysia', 'Hi Omni Systems, I''m interested in your services and would like to know more.', 'Hi Omni Systems, I''m interested in your services and would like to know more about how you can help my business.', '[{"platform":"LinkedIn","handle":"omni-systems-technology","url":"https://www.linkedin.com/company/omni-systems-technology/"},{"platform":"Instagram","handle":"@omnisystemsmy","url":"https://www.instagram.com/omnisystemsmy"},{"platform":"TikTok","handle":"@omni.systems","url":"https://www.tiktok.com/@omni.systems"},{"platform":"YouTube","handle":"@omnisystemsmy","url":"https://www.youtube.com/@omnisystemsmy"},{"platform":"Facebook","handle":"Omni Systems","url":"https://www.facebook.com/profile.php?id=61587995228454"},{"platform":"Threads","handle":"@omnisystemsmy","url":"https://www.threads.com/@omnisystemsmy"}]'::jsonb, 'published')
on conflict (slug) do nothing;
