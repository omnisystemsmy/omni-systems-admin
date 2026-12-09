-- Portfolio media (Website group → Portfolio): besides the cover image, a project can have
--   video_url   a short preview clip (MP4 or WebM), played on the portfolio card while it is hovered or held
--   gallery     [{ "url", "alt", "width", "height" }]: screenshots of the project's pages, shown in a carousel on the
--               project page; alt is the caption shown under each one
-- Videos go to their own public bucket, "videos" (up to 50 MB each); only admins can write to it.

alter table public.web_projects add column if not exists video_url text;
alter table public.web_projects add column if not exists gallery jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'web_projects_gallery_array') then
    alter table public.web_projects add constraint web_projects_gallery_array check (jsonb_typeof(gallery) = 'array');
  end if;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('videos', 'videos', true, 52428800, array['video/mp4', 'video/webm'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins upload videos" on storage.objects;
create policy "Admins upload videos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'videos' and (select private.is_admin()));

drop policy if exists "Admins update videos" on storage.objects;
create policy "Admins update videos" on storage.objects
  for update to authenticated
  using (bucket_id = 'videos' and (select private.is_admin()))
  with check (bucket_id = 'videos' and (select private.is_admin()));

drop policy if exists "Admins delete videos" on storage.objects;
create policy "Admins delete videos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'videos' and (select private.is_admin()));
