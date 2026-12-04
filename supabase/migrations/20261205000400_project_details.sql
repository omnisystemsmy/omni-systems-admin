-- Every project gets its own page on the portfolio. Everything on that page beyond the card lives in details:
--   { year, organisation, role, type, overview, background, challenges[{title,text}], objectives[], solution,
--     features[{title,text}], stack[{title,meta,text}], architectureSummary, architecture[{title,text}],
--     contributions[], process[{title,text}], insights[{title,challenge,approach,solution,learning}],
--     outcomes[], gallery[{image,title,text}], links[{title,url}] }
-- Paragraph fields separate paragraphs with a blank line. The admin requires the core fields before publishing.
alter table public.projects add column if not exists details jsonb not null default '{}'::jsonb;
alter table public.projects drop constraint if exists projects_details_is_object;
alter table public.projects add constraint projects_details_is_object check (jsonb_typeof(details) = 'object');
