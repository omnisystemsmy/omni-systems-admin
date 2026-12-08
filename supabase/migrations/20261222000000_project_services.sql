-- The services a portfolio project used (Website group → Portfolio).
--   services   [{ "slug" }] for a service from web_services, or [{ "label" }] for one typed in that is not on the
--              Services page. The website links a slug to its service page and shows a label as plain text.
-- The project's category (division) stays the one main category; this lists every service the work covered.
-- The stack (already text[]) now holds technology slugs from omnisystems.my/technology, like a service's stack;
-- anything else in it is shown as typed, so the names saved before this keep working.

alter table public.web_projects add column if not exists services jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'web_projects_services_array') then
    alter table public.web_projects add constraint web_projects_services_array check (jsonb_typeof(services) = 'array');
  end if;
end $$;
