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
