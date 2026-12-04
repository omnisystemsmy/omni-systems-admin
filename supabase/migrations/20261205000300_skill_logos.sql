-- Skills can carry an uploaded logo (Storage bucket "covers", folder skills/<slug>).
-- When set, the portfolio shows it instead of the built-in brand icon for the skill's icon key.
alter table public.skills add column if not exists logo_url text;
