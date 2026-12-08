-- How a service is delivered (Website group), on service categories and services alike. A service shows its own value,
-- or its category's when it has none, so a whole category can be filled in once.
--   timeline        roughly how long, e.g. "2 to 4 weeks"
--   timeline_note   one line on what the timeline covers
--   deliverables    what the client receives: source code, documents, accounts, training
--   stack           technology slugs from omnisystems.my/technology
--   build_options   [{ "label", "note" }]: the ways it can be built, e.g. custom code, WordPress, PHP

do $$
declare t text;
begin
  foreach t in array array['web_divisions', 'web_services'] loop
    execute format('alter table public.%I add column if not exists timeline text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists timeline_note text not null default %L', t, '');
    execute format('alter table public.%I add column if not exists deliverables text[] not null default %L', t, '{}');
    execute format('alter table public.%I add column if not exists stack text[] not null default %L', t, '{}');
    execute format('alter table public.%I add column if not exists build_options jsonb not null default %L::jsonb', t, '[]');
    if not exists (select 1 from pg_constraint where conname = t || '_build_options_array') then
      execute format('alter table public.%I add constraint %I check (jsonb_typeof(build_options) = %L)', t, t || '_build_options_array', 'array');
    end if;
  end loop;
end $$;
