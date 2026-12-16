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
