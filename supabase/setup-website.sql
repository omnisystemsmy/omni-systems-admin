-- Website content for the admin's Website group: run once in the SQL Editor of the Omni project.
-- = migrations/20261213000000_website_content.sql + migrations/20261214000000_website_seo.sql + seed-website.sql
-- (generated; edit those, not this file). Safe to run again.

-- The Omni Systems website (omnisystems.my) content, managed from the admin's "Website" group.
--
--   web_divisions   service categories (Website Development, Web Applications…): summary, commercial notes,
--                   add-ons and third-party costs shown on every service page of the category
--   web_services    the service catalogue: code, starting price and range, starting scope, cost factors
--   web_products    the product ecosystem: the platforms and the Omni Apps
--   web_projects    the portfolio: client and Omni projects
--   web_about       the About page, one row per section (hero, what we do, principles, team intro)
--   web_team        the people on /about#team
--
-- Same rules as the hub and portfolio tables: anyone can read published rows, only admins (private.is_admin())
-- can write. The website reads published rows when it builds (scripts/pull-content.mjs there); saving a live
-- item in the admin asks site-deploy to rebuild it. Separate from the hub's services and service_divisions.
-- Start the content from the live site with supabase/seed-website.sql.

create table if not exists public.web_divisions (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  code text not null unique check (code ~ '^[A-Z]{2,5}$'),
  name text not null check (length(name) between 1 and 160),
  tab text not null default '' check (length(tab) <= 40),     -- short name for tabs and crumbs, e.g. "Web Apps"
  hue text not null default 'cyan' check (hue in ('cyan', 'blue', 'yellow', 'red')),   -- one of the logo colours
  summary text not null default '',
  notes text[] not null default '{}',
  addons text[] not null default '{}',
  third_party text[] not null default '{}',
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.web_services (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  code text not null unique check (code ~ '^[A-Z]{2,5}-[0-9]{2,3}$'),
  division text not null references public.web_divisions (slug) on update cascade on delete restrict,
  name text not null check (length(name) between 1 and 200),
  price_from integer not null default 0 check (price_from >= 0),
  price_to integer not null default 0 check (price_to >= 0),
  open_ended boolean not null default false,          -- the range has no ceiling: "RM80,000+"
  basis text not null default '',                     -- empty = per project; e.g. "per integration"
  scope text not null default '',                     -- typical starting scope
  factors text not null default '',                   -- main cost factors, one sentence, comma separated
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.web_products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(name) between 1 and 120),
  product_group text not null default 'Omni Apps',    -- "Omni Apps" or a platform group
  category text not null default '',                  -- Omni Apps only: the functional category
  kind text not null default '',                      -- product type, e.g. "Business Operating System"
  positioning text not null default '',
  stage text not null default 'concept' check (stage in (
    'concept', 'planning', 'design', 'development', 'internal-testing', 'beta', 'live', 'maintenance', 'paused', 'retired')),
  stage_confirmed boolean not null default false,
  url text,
  logo_url text,
  shot_url text,                                      -- browser-framed screenshot, 2400×1588
  has_page boolean not null default false,            -- gets a /products/<slug> page
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.web_projects (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(name) between 1 and 160),
  kind text not null default 'client' check (kind in ('client', 'omni')),
  client text not null default '',                    -- registered name, client projects only
  division text not null references public.web_divisions (slug) on update cascade on delete restrict,
  summary text not null default '',
  highlights text[] not null default '{}',
  stack text[] not null default '{}',
  links jsonb not null default '[]'::jsonb check (jsonb_typeof(links) = 'array'),   -- [{ "href", "label" }]
  image_url text,
  image_alt text not null default '',
  image_width integer check (image_width is null or image_width > 0),
  image_height integer check (image_height is null or image_height > 0),
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- slug says which part of the page the row fills; *words* in a title become the italic accent.
--   hero        title, body (the intro paragraph)
--   what-we-do  eyebrow, title, items [{ "meta": tab, "title", "text", "href" }]
--   principles  eyebrow, title, body, items [{ "title", "text" }]
--   team        eyebrow, title, body (the people themselves are web_team)
create table if not exists public.web_about (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug in ('hero', 'what-we-do', 'principles', 'team')),
  eyebrow text not null default '',
  title text not null check (length(title) between 1 and 200),
  body text not null default '',
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.web_team (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(name) between 1 and 120),   -- public short name only
  initials text not null default '' check (length(initials) <= 3),
  role text not null default '',
  bio text not null default '',
  photo_url text,
  featured boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['web_divisions', 'web_services', 'web_products', 'web_projects', 'web_about', 'web_team'] loop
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

create index if not exists web_services_division_idx on public.web_services (division, sort_order);
create index if not exists web_projects_division_idx on public.web_projects (division);

-- The website rebuilds through site-deploy too (secret WEBSITE_DEPLOY_HOOK).
alter table public.site_deploys drop constraint if exists site_deploys_site_check;
alter table public.site_deploys add constraint site_deploys_site_check check (site in ('hub', 'website'));
insert into public.site_deploys (site) values ('website') on conflict (site) do nothing;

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

-- The Omni Systems website content as it was on the live site (2026-12-05), for the web_* tables.
-- Run once in the SQL Editor after the migrations (setup-omni.sql). Safe to run again: existing rows are kept.
-- Generated from the website's data/catalogue files; edit the content in the admin from now on.

-- Service categories
insert into public.web_divisions (slug, code, name, tab, hue, summary, notes, addons, third_party, status, sort_order) values
  ('web', 'WEB', 'Website Development', 'Website', 'cyan', 'Websites for businesses, organisations, professionals, and campaigns.', array['Prices assume a clearly defined website scope.', 'Large content-entry projects, extensive copywriting and professional photography are separately scoped.', 'Translation services are excluded unless explicitly included in the quotation.', 'Advanced booking, payment, membership and business-management functions are assessed under the relevant Web Application & Systems service.', 'Complex legacy migrations require technical assessment before a fixed quotation can be issued.']::text[], array['Additional website pages', 'Additional languages (translation excluded)', 'Website content entry', 'Additional forms', 'Third-party integrations', 'Data migration']::text[], array['Domain registration and renewal', 'Website hosting', 'Email hosting', 'Routine website maintenance, if agreed']::text[], 'published', 10),
  ('web-apps', 'WAS', 'Web Application & Systems Development', 'Web Apps', 'blue', 'Custom web applications, SaaS platforms, business systems, portals, and workflow solutions.', array['Application development prices are strongly dependent on requirements and architecture.', 'Starting prices assume a limited, agreed scope rather than a complete enterprise platform.', 'Multi-tenant SaaS architecture, complex financial transactions and high-availability requirements may require substantially higher budgets.', 'Third-party API subscriptions, transaction fees, usage charges and cloud infrastructure are excluded unless stated otherwise.', 'Security audits, formal penetration testing and external compliance certification are separately quoted.', 'For complex projects, we may recommend a paid discovery or technical specification phase before committing to the full development price.']::text[], array['Third-party and API integrations', 'Additional application modules', 'Additional dashboards or reports', 'Additional user roles or permission groups', 'Data migration and legacy data cleansing', 'Technical discovery and architecture specification']::text[], array['Hosting or cloud infrastructure', 'Payment gateway fees', 'External API subscriptions', 'SMS and messaging services', 'Application maintenance and support, if agreed']::text[], 'published', 20),
  ('desktop', 'DSK', 'Desktop Software Development', 'Desktop', 'yellow', 'Custom desktop applications, productivity tools, and business software.', array['Prices assume a defined operating-system and device scope.', 'Separate Windows, macOS or Linux compatibility requirements may increase the project price.', 'Cloud infrastructure, third-party licences and commercial software dependencies are excluded unless specified.', 'Hardware drivers, specialised peripherals and legacy-system compatibility require technical assessment.', 'Software signing certificates, distribution fees and external certification costs are billed separately where applicable.']::text[], array['Additional application modules', 'Additional dashboards or reports', 'Data migration and legacy data cleansing', 'Third-party and API integrations', 'On-site technical work', 'Technical discovery and requirements assessment']::text[], array['Commercial software licences', 'Software signing certificates and distribution fees', 'Cloud infrastructure, where the software syncs', 'Application maintenance and support, if agreed']::text[], 'published', 30),
  ('mobile', 'MOB', 'Mobile Application Development', 'Mobile', 'red', 'Progressive web applications, Android applications, iOS applications, and cross-platform mobile solutions.', array['Android and iOS prices represent separate platform-specific development scopes.', 'Cross-platform pricing assumes a shared-codebase approach where technically appropriate.', 'Building two fully native applications independently may require a higher budget.', 'Backend development is included only where explicitly specified.', 'Apple Developer and Google Play developer account fees, paid SDKs, cloud services and third-party subscriptions are excluded unless stated otherwise.', 'App-store approval is subject to the relevant platform''s review policies. We cannot guarantee approval.', 'Significant platform-specific functionality, real-time services, payment systems or complex offline synchronisation may increase the final price.']::text[], array['Third-party and API integrations', 'Additional application modules', 'Additional user roles or permission groups', 'Data migration', 'Additional dashboards or reports', 'Technical discovery and requirements assessment']::text[], array['Apple and Google developer accounts', 'Cloud services and backend hosting', 'Paid SDKs and third-party subscriptions', 'Payment gateway fees', 'Application maintenance and support, if agreed']::text[], 'published', 40)
on conflict (slug) do nothing;

-- Services
insert into public.web_services (slug, code, division, name, price_from, price_to, open_ended, basis, scope, factors, status, sort_order) values
  ('landing-page-development', 'WEB-01', 'web', 'Landing Page Development', 1200, 3500, false, '', 'One responsive landing page with a defined conversion objective and contact or enquiry mechanism.', 'Page complexity, custom design, forms, animations and tracking integrations.', 'published', 10),
  ('business-website-development', 'WEB-02', 'web', 'Business Website Development', 2500, 8000, false, '', 'A small business website with up to approximately five pages.', 'Page count, content preparation, CMS, forms and business requirements.', 'published', 20),
  ('corporate-website-development', 'WEB-03', 'web', 'Corporate Website Development', 6000, 20000, false, '', 'A professional corporate website with a defined sitemap and multiple content pages.', 'Number of sections, custom design, content architecture, CMS and integrations.', 'published', 30),
  ('portfolio-and-personal-website-development', 'WEB-04', 'web', 'Portfolio & Personal Website Development', 1500, 5000, false, '', 'A personal or professional portfolio with project showcases and contact information.', 'Portfolio structure, galleries, animations and content volume.', 'published', 40),
  ('service-catalogue-and-directory-website-development', 'WEB-05', 'web', 'Service Catalogue & Directory Website Development', 3500, 12000, false, '', 'A searchable catalogue or directory with structured listings and category navigation.', 'Listing volume, search and filtering, content structure and administration features.', 'published', 50),
  ('blog-and-content-website-development', 'WEB-06', 'web', 'Blog & Content Website Development', 2500, 8000, false, '', 'A content publishing website with blog categories and article templates.', 'CMS configuration, content migration, search, author profiles and editorial workflows.', 'published', 60),
  ('website-redesign-and-modernisation', 'WEB-07', 'web', 'Website Redesign & Modernisation', 2000, 12000, false, '', 'Redesign of an existing website while retaining or improving its underlying content and functionality.', 'Existing website condition, redesign scope, content restructuring and migration.', 'published', 70),
  ('website-migration-and-reconstruction', 'WEB-08', 'web', 'Website Migration & Reconstruction', 2000, 15000, false, '', 'Migration or reconstruction of a manageable existing website.', 'Legacy platform, data migration, URL preservation, hosting changes and compatibility issues.', 'published', 80),
  ('campaign-and-promotional-website-development', 'WEB-09', 'web', 'Campaign & Promotional Website Development', 1500, 6000, false, '', 'A campaign-focused website or promotional microsite with a defined objective.', 'Campaign duration, landing pages, forms, tracking and custom interactions.', 'published', 90),
  ('multilingual-website-development', 'WEB-10', 'web', 'Multilingual Website Development', 4000, 18000, false, '', 'A website supporting multiple languages with a defined language and page scope.', 'Number of languages, translation requirements, language routing and content duplication.', 'published', 100),
  ('custom-web-application-development', 'WAS-01', 'web-apps', 'Custom Web Application Development', 15000, 80000, true, '', 'A focused custom web application with a defined user journey and core functions.', 'Business logic, roles, database structure, security, testing and integrations.', 'published', 10),
  ('saas-platform-development', 'WAS-02', 'web-apps', 'SaaS Platform Development', 25000, 150000, true, '', 'An initial SaaS product with core application functionality and a controlled feature scope.', 'Multi-tenancy, subscription billing, account management, usage limits and scalability.', 'published', 20),
  ('e-commerce-system-development', 'WAS-03', 'web-apps', 'E-commerce System Development', 8000, 50000, true, '', 'An online store with product management, cart, checkout and agreed payment integration.', 'Product volume, payment methods, shipping rules, promotions and order management.', 'published', 30),
  ('customer-and-client-portal-development', 'WAS-04', 'web-apps', 'Customer & Client Portal Development', 12000, 60000, true, '', 'A secure portal for customers or clients to access relevant information and perform defined tasks.', 'User roles, document access, account features, notifications and external systems.', 'published', 40),
  ('booking-and-appointment-system-development', 'WAS-05', 'web-apps', 'Booking & Appointment System Development', 10000, 45000, true, '', 'A booking application with defined scheduling rules, availability and booking management.', 'Staff calendars, resource allocation, reminders, deposits and payment integrations.', 'published', 50),
  ('crm-and-customer-management-system-development', 'WAS-06', 'web-apps', 'CRM & Customer Management System Development', 15000, 70000, true, '', 'A customer management system with customer records and defined management workflows.', 'Sales pipelines, automation, reporting, data imports and integrations.', 'published', 60),
  ('inventory-and-stock-management-system-development', 'WAS-07', 'web-apps', 'Inventory & Stock Management System Development', 12000, 60000, true, '', 'An inventory system with product records, stock movements and basic stock visibility.', 'Multiple locations, stock transfers, barcode workflows, costing and synchronisation.', 'published', 70),
  ('business-operations-and-management-system-development', 'WAS-08', 'web-apps', 'Business Operations & Management System Development', 20000, 100000, true, '', 'A business operations application covering a defined set of internal processes.', 'Number of modules, departments, approval rules, reports and integration requirements.', 'published', 80),
  ('admin-dashboard-and-management-interface-development', 'WAS-09', 'web-apps', 'Admin Dashboard & Management Interface Development', 8000, 35000, false, '', 'An administrative interface for managing application data and operations.', 'Number of screens, permissions, charts, filtering and existing backend complexity.', 'published', 90),
  ('workflow-and-approval-system-development', 'WAS-10', 'web-apps', 'Workflow & Approval System Development', 12000, 50000, true, '', 'A workflow system supporting defined submission, review and approval processes.', 'Workflow branches, approval levels, escalations, notifications and audit history.', 'published', 100),
  ('reporting-and-data-management-system-development', 'WAS-11', 'web-apps', 'Reporting & Data Management System Development', 10000, 50000, true, '', 'A reporting application with agreed datasets, filters and report outputs.', 'Data sources, transformation logic, report complexity, exports and dashboard requirements.', 'published', 110),
  ('membership-and-subscription-system-development', 'WAS-12', 'web-apps', 'Membership & Subscription System Development', 12000, 55000, true, '', 'A membership system with user registration, membership tiers and agreed subscription features.', 'Recurring billing, access rules, renewal logic, member benefits and payment integration.', 'published', 120),
  ('learning-management-system-development', 'WAS-13', 'web-apps', 'Learning Management System Development', 15000, 80000, true, '', 'An LMS with defined course structures, learner accounts and learning progress tracking.', 'Assessments, certificates, content delivery, instructor roles, payments and reporting.', 'published', 130),
  ('marketplace-platform-development', 'WAS-14', 'web-apps', 'Marketplace Platform Development', 30000, 150000, true, '', 'A marketplace MVP with defined buyer and seller workflows.', 'Vendor onboarding, commissions, payouts, moderation, disputes and multi-party transactions.', 'published', 140),
  ('api-and-third-party-integration-development', 'WAS-15', 'web-apps', 'API & Third-Party Integration Development', 2000, 20000, true, 'per integration', 'A defined API connection or third-party service integration.', 'API quality, authentication, data mapping, error handling, rate limits and documentation.', 'published', 150),
  ('existing-web-system-enhancement-and-modernisation', 'WAS-16', 'web-apps', 'Existing Web System Enhancement & Modernisation', 3000, 50000, true, '', 'Improvements to an existing web system after a technical and functional assessment.', 'Legacy code quality, framework compatibility, database condition and regression testing.', 'published', 160),
  ('custom-desktop-application-development', 'DSK-01', 'desktop', 'Custom Desktop Application Development', 8000, 40000, true, '', 'A desktop application designed for a defined task or user group.', 'Application complexity, UI design, operating-system compatibility and local data handling.', 'published', 10),
  ('business-and-administrative-software-development', 'DSK-02', 'desktop', 'Business & Administrative Software Development', 10000, 50000, true, '', 'Software for a defined administrative or business process.', 'Business rules, user permissions, reporting and data management.', 'published', 20),
  ('productivity-and-utility-software-development', 'DSK-03', 'desktop', 'Productivity & Utility Software Development', 4000, 25000, false, '', 'A focused productivity tool or utility with a limited set of functions.', 'Number of tools, automation logic, user interface and performance requirements.', 'published', 30),
  ('data-management-and-processing-software-development', 'DSK-04', 'desktop', 'Data Management & Processing Software Development', 8000, 40000, true, '', 'Software for importing, processing, validating or organising structured data.', 'Data volume, transformation rules, file formats and processing performance.', 'published', 40),
  ('file-and-document-utility-development', 'DSK-05', 'desktop', 'File & Document Utility Development', 3000, 20000, false, '', 'A file or document utility supporting agreed operations and formats.', 'Supported formats, batch processing, conversion complexity and document generation.', 'published', 50),
  ('offline-first-desktop-software-development', 'DSK-06', 'desktop', 'Offline-First Desktop Software Development', 8000, 45000, true, '', 'A desktop application designed to operate without continuous internet access.', 'Local database, offline workflows, conflict handling and data recovery.', 'published', 60),
  ('desktop-application-with-cloud-synchronisation', 'DSK-07', 'desktop', 'Desktop Application with Cloud Synchronisation', 12000, 60000, true, '', 'A desktop application that synchronises agreed data with a cloud service.', 'Backend development, sync rules, authentication, conflict resolution and infrastructure.', 'published', 70),
  ('desktop-client-for-existing-web-systems', 'DSK-08', 'desktop', 'Desktop Client for Existing Web Systems', 8000, 40000, false, '', 'A desktop interface connected to an existing web-based system.', 'Existing API availability, authentication, local features and system compatibility.', 'published', 80),
  ('desktop-software-enhancement-and-modernisation', 'DSK-09', 'desktop', 'Desktop Software Enhancement & Modernisation', 3000, 30000, true, '', 'Improvements or modernisation of existing desktop software.', 'Source-code condition, dependency upgrades, data migration and regression testing.', 'published', 90),
  ('desktop-software-packaging-and-deployment', 'DSK-10', 'desktop', 'Desktop Software Packaging & Deployment', 1500, 10000, false, '', 'Packaging and deployment of an existing application for agreed target environments.', 'Installer complexity, code signing, automatic updates, dependencies and deployment requirements.', 'published', 100),
  ('progressive-web-app-development', 'MOB-01', 'mobile', 'Progressive Web App Development', 4000, 20000, false, '', 'A responsive web application designed for mobile use, with agreed progressive web app capabilities.', 'Offline support, installation behaviour, caching and device API requirements.', 'published', 10),
  ('android-application-development', 'MOB-02', 'mobile', 'Android Application Development', 15000, 70000, true, '', 'An Android application with a defined set of core features.', 'Native features, device compatibility, backend requirements and release preparation.', 'published', 20),
  ('ios-application-development', 'MOB-03', 'mobile', 'iOS Application Development', 18000, 80000, true, '', 'An iOS application with a defined set of core features.', 'Apple platform requirements, device compatibility, native functionality and backend requirements.', 'published', 30),
  ('cross-platform-mobile-application-development', 'MOB-04', 'mobile', 'Cross-Platform Mobile Application Development', 20000, 100000, true, '', 'A cross-platform application using a shared development approach for agreed platforms.', 'Platform-specific behaviour, feature complexity, backend services and device testing.', 'published', 40),
  ('business-and-internal-operations-app-development', 'MOB-05', 'mobile', 'Business & Internal Operations App Development', 15000, 70000, true, '', 'An internal application for staff operations or business processes.', 'User roles, field workflows, authentication, reporting and integrations.', 'published', 50),
  ('customer-facing-mobile-app-development', 'MOB-06', 'mobile', 'Customer-Facing Mobile App Development', 20000, 100000, true, '', 'A customer-facing application supporting defined user journeys.', 'Account management, notifications, personalisation, analytics and backend services.', 'published', 60),
  ('commerce-and-transactional-mobile-app-development', 'MOB-07', 'mobile', 'Commerce & Transactional Mobile App Development', 25000, 120000, true, '', 'A mobile application supporting product browsing, orders or other commercial transactions.', 'Payments, cart logic, promotions, transaction workflows and order management.', 'published', 70),
  ('booking-and-service-application-development', 'MOB-08', 'mobile', 'Booking & Service Application Development', 18000, 80000, true, '', 'A mobile booking or service-request application.', 'Availability rules, calendars, reminders, payments and staff management.', 'published', 80),
  ('mobile-data-collection-and-field-application-development', 'MOB-09', 'mobile', 'Mobile Data Collection & Field Application Development', 20000, 90000, true, '', 'A field application for collecting, recording and submitting operational data.', 'Offline operation, location features, media uploads, synchronisation and reporting.', 'published', 90),
  ('companion-app-for-existing-systems', 'MOB-10', 'mobile', 'Companion App for Existing Systems', 12000, 60000, true, '', 'A mobile application that connects to an existing web system or business platform.', 'Existing API readiness, authentication, data synchronisation and supported features.', 'published', 100),
  ('mobile-application-enhancement-and-modernisation', 'MOB-11', 'mobile', 'Mobile Application Enhancement & Modernisation', 4000, 40000, true, '', 'Improvements to an existing mobile application.', 'Existing code quality, framework migration, compatibility and regression testing.', 'published', 110),
  ('mobile-application-release-and-deployment', 'MOB-12', 'mobile', 'Mobile Application Release & Deployment', 2000, 12000, false, '', 'Preparation and release of an existing application to agreed distribution channels.', 'Store assets, release configuration, signing, compliance requirements and submission support.', 'published', 120)
on conflict (slug) do nothing;

-- Products (stage = the catalogue status; stage_confirmed = false until the owner confirms it)
insert into public.web_products (slug, name, product_group, category, kind, positioning, stage, stage_confirmed, url, logo_url, shot_url, has_page, status, sort_order) values
  ('kentra', 'Kentra', 'Personal Digital Experience', '', 'Personal Digital Experience Platform', 'A digital platform focused on human growth, identity, and personal experience.', 'live', false, 'https://kentra.app', '/assets/kentra-logo.png', '/showcase/web-kentra.webp', true, 'published', 10),
  ('octomations', 'Octomations', 'Business Operating Systems', '', 'Business Operating System', 'A modular digital operating environment for business operations, coordination, and management.', 'live', false, 'https://octomations.com', '/assets/Octomations-logo.png', '/showcase/web-octomations.webp', true, 'published', 20),
  ('intrafluence', 'Intrafluence', 'Influence Discovery & Collaboration', '', 'Influence Discovery and Collaboration Platform', 'A structured platform for discovering influential individuals and initiating professional collaborations.', 'live', false, 'https://intrafluence.com', '/assets/Intrafluence-logo.png', '/showcase/web-intrafluence.webp', true, 'published', 30),
  ('trueself', 'TrueSelf', 'Personal Identity & Self-Understanding', '', 'Personal Identity and Self-Understanding Platform', 'A platform designed to help individuals understand patterns in their personality, identity, relationships, and personal development.', 'live', false, 'https://mytrueself.app', '/assets/trueself-logo.png', '/showcase/web-trueself.webp', true, 'published', 40),
  ('omni-tools', 'Omni Tools', 'Omni Apps', 'Technical & Data', 'Digital Utilities', 'Perform practical digital utilities and repetitive technical tasks.', 'internal-testing', false, null, '/assets/omni-tools-logo-(official).png', null, true, 'published', 50),
  ('omni-docs', 'Omni Docs', 'Omni Apps', 'Work & Organisation', 'Document Creation & Management', 'Create, edit, organise, and manage professional documents.', 'development', false, null, '/assets/omni docs.png', null, true, 'published', 60),
  ('omni-plan', 'Omni Plan', 'Omni Apps', 'Work & Organisation', 'Planning & Work Management', 'Plan projects, manage tasks, organise schedules, and track progress.', 'development', false, null, '/assets/omni plan.png', null, true, 'published', 70),
  ('omni-create', 'Omni Create', 'Omni Apps', 'Creative Production', 'Creative & Content Production', 'Produce content, marketing materials, and creative assets.', 'concept', false, null, '/assets/omni create.png', null, false, 'published', 80),
  ('omni-social', 'Omni Social', 'Omni Apps', 'Business Management', 'Social & Business Engagement', 'Manage social media workflows, publishing, engagement, and available performance data.', 'concept', false, null, '/assets/omni social.png', null, false, 'published', 90),
  ('omni-people', 'Omni People', 'Omni Apps', 'Business Management', 'People & Relationship Management', 'Organise people, professional relationships, and team information.', 'concept', false, null, '/assets/omni people.png', null, false, 'published', 100),
  ('omni-finance', 'Omni Finance', 'Omni Apps', 'Business Management', 'Financial Management', 'Manage financial records, transactions, budgets, and financial summaries.', 'concept', false, null, '/assets/omni finance.png', null, false, 'published', 110),
  ('omni-notes', 'Omni Notes', 'Omni Apps', 'Work & Organisation', 'Notes & Knowledge Management', 'Capture, organise, retrieve, and connect knowledge.', 'concept', false, null, '/assets/omni notes.png', null, false, 'published', 120),
  ('omni-edit', 'Omni Edit', 'Omni Apps', 'Creative Production', 'Content Editing', 'Edit, refine, and transform existing digital content.', 'concept', false, null, '/assets/omni edit.png', null, false, 'published', 130),
  ('omni-beat', 'Omni Beat', 'Omni Apps', 'Creative Production', 'Audio & Music Production', 'Create, edit, and manage audio content.', 'concept', false, null, '/assets/omni beat.png', null, false, 'published', 140),
  ('omni-health', 'Omni Health', 'Omni Apps', 'Information & Operations', 'Health-Related Business Tools', 'Organise health-related information and workflows within a defined product scope.', 'concept', false, null, '/assets/omni health.png', null, false, 'published', 150),
  ('omni-data', 'Omni Data', 'Omni Apps', 'Technical & Data', 'Data Management & Analytics', 'Process, analyse, visualise, and report on data.', 'concept', false, null, '/assets/omni data.png', null, false, 'published', 160),
  ('omni-code', 'Omni Code', 'Omni Apps', 'Technical & Data', 'Software Development', 'Support software development and technical workflows.', 'concept', false, null, '/assets/omni code.png', null, false, 'published', 170),
  ('omni-route', 'Omni Route', 'Omni Apps', 'Information & Operations', 'Routing & Route Management', 'Plan routes and support route-related operational workflows.', 'concept', false, null, '/assets/omni route.png', null, false, 'published', 180),
  ('omni-vault', 'Omni Vault', 'Omni Apps', 'Information & Operations', 'Storage & Information Management', 'Store, organise, protect, and control access to digital information.', 'concept', false, null, null, null, false, 'published', 190),
  ('omni-ai', 'Omni AI', 'Omni Apps', 'Intelligence Layer', 'Artificial Intelligence', 'Provide AI assistance across supported tasks and applications.', 'concept', false, null, '/assets/omni AI.png', null, false, 'published', 200)
on conflict (slug) do nothing;

-- Portfolio
insert into public.web_projects (slug, name, kind, client, division, summary, highlights, stack, links, image_url, image_alt, image_width, image_height, status, sort_order) values
  ('voyage', 'Voyage System', 'client', 'Voyage Logistic (M) Sdn Bhd', 'web-apps', 'An operational system for a freight forwarder, moving bookings, invoicing and accounts from disconnected spreadsheets into one single-entry ledger. In production since 2026.', array['Booking & Freight Tracking: MAWB/HAWB logging, gross vs. chargeable weight, multi-leg ETD/ETA milestones.', 'Invoicing Engine: air, sea and trucking tariffs, Malaysian SST, Bank Negara FX rates, debit and credit notes.', 'Statement of Accounts: running-balance ledger, payment allocation, AR aging, PDF statements.', 'Sales Reporting & Commissions: revenue, cost and margin per shipment leg, agent commissions, Excel exports.', 'Customer & Agent Directory: billing profiles, TIN, SST categorisation, customs document archive.']::text[], '{}'::text[], '[{"href":"https://voyagemy.com","label":"voyagemy.com"}]'::jsonb, '/showcase/voyage.webp', 'Three Voyage System screens: the sign-in page, the Statement of Accounts and the Sales Report.', 3200, 2240, 'published', 10),
  ('nhako-tools', 'Nhako Tools', 'omni', '', 'web-apps', 'A browser toolchain for media and document work. PDF parsing, video transcoding and formatting run in the tab through WebAssembly, so private files never leave the device.', array['Client-side processing with WebAssembly and ffmpeg.wasm.', 'No commercial API limits and no upload of private documents.']::text[], array['TypeScript', 'React', 'WASM', 'ffmpeg.wasm', 'Vite']::text[], '[{"href":"https://tools.nhako.com","label":"tools.nhako.com"}]'::jsonb, null, '', null, null, 'published', 20),
  ('nhako-bot', 'Nhako Bot', 'omni', '', 'web-apps', 'A self-hosted Telegram assistant running Llama 3.2 through Ollama, with local semantic memory, Whisper transcription and calendar handling, all on owned hardware.', array['Local RAG with pgvector semantic memory.', 'Speech transcription with faster-whisper.', 'No per-token cloud cost.']::text[], array['Python', 'Ollama', 'Postgres', 'pgvector', 'faster-whisper']::text[], '[]'::jsonb, null, '', null, null, 'published', 30),
  ('nhako-search', 'Nhako Search', 'omni', '', 'web-apps', 'A head-to-head, two-player word search game with daily seeded puzzles and real-time WebSocket sync, verified by automated end-to-end tests across 360 levels.', array['Daily seeded puzzle generation.', 'Real-time two-player sync.', 'Playwright end-to-end tests across 360 procedural levels.']::text[], array['TypeScript', 'Next.js', 'Supabase', 'Playwright']::text[], '[{"href":"https://search.nhako.com","label":"search.nhako.com"}]'::jsonb, null, '', null, null, 'published', 40),
  ('self-hosted-homelab', 'Self-Hosted Homelab', 'omni', '', 'web-apps', 'Private infrastructure run in-house: a unified dashboard, local NAS storage, network-wide DNS filtering, a private Git server and uptime monitoring.', array['Pi-hole DNS filtering.', 'Self-hosted Gitea.', 'Remote access over Tailscale.']::text[], array['Docker Compose', 'Tailscale', 'Pi-hole', 'Gitea', 'Nginx']::text[], '[]'::jsonb, null, '', null, null, 'published', 50),
  ('remote-dev-environment', 'Remote Dev Environment', 'omni', '', 'web-apps', 'A containerised VS Code Server with pre-built toolchains for Python, C++, TypeScript and Linux utilities, reachable over an encrypted Tailscale network, so every machine builds the same way.', array['Repeatable dev-container configuration.', 'Identical toolchains across machines.']::text[], array['Docker', 'code-server', 'Tailscale', 'Alpine Linux']::text[], '[]'::jsonb, null, '', null, null, 'published', 60)
on conflict (slug) do nothing;

-- About page
insert into public.web_about (slug, eyebrow, title, body, items, status, sort_order) values
  ('hero', '', 'A software company that *builds to last.*', 'Omni Systems Technology designs, builds and maintains software for Malaysian businesses, and runs its own product ecosystem. Our tagline is the brief we hold ourselves to: build systems, not short-term solutions.', '[]'::jsonb, 'published', 10),
  ('what-we-do', 'What we do', 'One company, *three sides.*', '', '[{"meta":"Services","title":"We build for clients","text":"Websites, web applications, desktop software and mobile apps, scoped and priced in writing before work begins.","href":"/services"},{"meta":"Products","title":"We build for ourselves","text":"Four platforms and the Omni Apps. Running our own products keeps us honest about what it takes to maintain software.","href":"/products"},{"meta":"Portfolio","title":"We show what we ship","text":"Client systems in daily use and the tools we run in-house, each with what was built and where to see it.","href":"/portfolio"}]'::jsonb, 'published', 20),
  ('principles', 'How we work', 'Four *principles.*', 'None of these are slogans. Each one is written into how we quote, build and hand over.', '[{"title":"Structure first","text":"We agree on the data, the roles and the workflow before we design screens. A clear structure is what lets a system grow without being rebuilt."},{"title":"In writing","text":"Scope, timeline and price are fixed in a quotation. Anything outside it is priced and agreed before we do it."},{"title":"Clear handover","text":"Access, deliverables, documentation and source-code terms are set out in the agreement, so you know what you receive."},{"title":"Built to be maintained","text":"Plain, documented technology choices, so the next developer, ours or yours, can pick it up."}]'::jsonb, 'published', 30),
  ('team', 'Team', 'The people *behind it.*', 'A small team in Puchong that designs, writes the code, runs the products and answers the messages.', '[]'::jsonb, 'published', 40)
on conflict (slug) do nothing;

-- Team
insert into public.web_team (slug, name, initials, role, bio, status, sort_order) values
  ('yusuf-aiman', 'Yusuf Aiman', 'YA', 'Founder', 'Leads the company''s strategic direction, technology initiatives, product development and business development, with a focus on practical digital solutions and an integrated ecosystem of products and services.', 'published', 10),
  ('hakim-zamri', 'Hakim Zamri', 'HZ', 'Backend Developer', 'Backend architecture, database systems and infrastructure. Works on Octomations and Intrafluence, with experience in full-stack development, cloud and self-hosted systems, and AI integration. Founder of Nhako.', 'published', 20),
  ('harris-iqmal', 'Harris Iqmal', 'HI', 'Frontend Developer', 'Frontend development: the interfaces of the websites, applications and products we build.', 'published', 30),
  ('nasrul-hafiz', 'Nasrul Hafiz', 'NH', 'Graphic Designer', 'Known as Nas. Four years of visual design experience, supporting the company''s visual communication and business initiatives.', 'published', 40)
on conflict (slug) do nothing;
