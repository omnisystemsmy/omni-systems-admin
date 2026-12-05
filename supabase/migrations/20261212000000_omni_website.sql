-- The Omni Systems website (omnisystems.my) as a tracked site.
--
-- The website's app/api/track writes rows with site = 'website':
--   page_view, enquiry_click (WhatsApp, phone, email), contact_submit (the contact form was sent)
--   and outbound_click (links to other sites, such as live demos).
-- The hub and portfolio values stay allowed, so older rows and the blog pages keep working.
-- dashboard_stats() is the same as before plus a 'website' count in each day of `daily`.

alter table public.site_events drop constraint if exists site_events_site_check;
alter table public.site_events add constraint site_events_site_check check (site in ('website', 'hub', 'portfolio'));

alter table public.site_events drop constraint if exists site_events_item_type_check;
alter table public.site_events add constraint site_events_item_type_check check (item_type in (
  'resource', 'course', 'app', 'service', 'project', 'resume', 'page', 'link', 'product'));

-- New visits default to the website, not the hub.
alter table public.site_events alter column site set default 'website';

create or replace function public.dashboard_stats(days integer default 30)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with params as (
    select greatest(1, least(days, 365)) as n
  ),
  bounds as (
    select
      ((date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => p.n - 1)) at time zone 'Asia/Kuala_Lumpur') as start_at,
      ((date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => 2 * p.n - 1)) at time zone 'Asia/Kuala_Lumpur') as prev_at,
      p.n
    from params p
  ),
  cur as (select e.* from site_events e, bounds b where e.created_at >= b.start_at),
  prev as (select e.* from site_events e, bounds b where e.created_at >= b.prev_at and e.created_at < b.start_at),
  totals as (
    select jsonb_build_object(
      'current', (select coalesce(jsonb_object_agg(k, c), '{}') from (select site || ':' || event as k, count(*) as c from cur group by 1) t),
      'previous', (select coalesce(jsonb_object_agg(k, c), '{}') from (select site || ':' || event as k, count(*) as c from prev group by 1) t),
      'visitors', (select coalesce(jsonb_object_agg(site, c), '{}') from (select site, count(distinct session_id) as c from cur where event = 'page_view' group by 1) t),
      'visitors_previous', (select coalesce(jsonb_object_agg(site, c), '{}') from (select site, count(distinct session_id) as c from prev where event = 'page_view' group by 1) t),
      'visitors_all', (select count(distinct session_id) from cur where event = 'page_view'),
      'visitors_all_previous', (select count(distinct session_id) from prev where event = 'page_view')
    ) as j
  ),
  days_series as (
    select (date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => g))::date as day
    from bounds b, generate_series(0, b.n - 1) g
  ),
  daily as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'day', d.day,
      'website', (select count(*) from cur where event = 'page_view' and site = 'website' and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day),
      'hub', (select count(*) from cur where event = 'page_view' and site = 'hub' and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day),
      'portfolio', (select count(*) from cur where event = 'page_view' and site = 'portfolio' and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day),
      'visitors', (select count(distinct session_id) from cur where event = 'page_view' and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day),
      'downloads', (select count(*) from cur where event in ('download', 'resume_download') and (created_at at time zone 'Asia/Kuala_Lumpur')::date = d.day)
    ) order by d.day), '[]') as j
    from days_series d
  ),
  pages as (
    select coalesce(jsonb_agg(t order by t.views desc), '[]') as j from (
      select site, path, count(*) as views, count(distinct session_id) as visitors
      from cur where event = 'page_view' and path is not null
      group by site, path order by count(*) desc limit 10
    ) t
  ),
  sources as (
    select coalesce(jsonb_agg(t order by t.visits desc), '[]') as j from (
      select coalesce(nullif(referrer, ''), 'Direct') as source, count(distinct session_id) as visits
      from cur where event = 'page_view'
      group by 1 order by 2 desc limit 7
    ) t
  ),
  devices as (
    select coalesce(jsonb_object_agg(device, c), '{}') as j from (
      select coalesce(device, 'desktop') as device, count(distinct session_id) as c from cur where event = 'page_view' group by 1
    ) t
  ),
  items as (
    select coalesce(jsonb_agg(t order by t.count desc), '[]') as j from (
      select site, event, item_type, coalesce(item_title, item_slug) as title, count(*) as count
      from cur where event <> 'page_view'
      group by site, event, item_type, coalesce(item_title, item_slug) order by count(*) desc limit 10
    ) t
  ),
  recent as (
    select coalesce(jsonb_agg(t order by t.created_at desc), '[]') as j from (
      select site, event, item_type, coalesce(item_title, item_slug) as title, path, device, referrer, created_at
      from site_events order by created_at desc limit 14
    ) t
  ),
  live as (
    select count(distinct session_id) as j from site_events where event = 'page_view' and created_at > now() - interval '30 minutes'
  )
  select jsonb_build_object(
    'days', (select n from bounds),
    'totals', (select j from totals),
    'daily', (select j from daily),
    'pages', (select j from pages),
    'sources', (select j from sources),
    'devices', (select j from devices),
    'items', (select j from items),
    'recent', (select j from recent),
    'live', (select j from live),
    'all_time', (select count(*) from site_events)
  );
$$;

revoke all on function public.dashboard_stats(integer) from public, anon;
grant execute on function public.dashboard_stats(integer) to authenticated;
