-- Blog analytics: how each article performs, from the first view to a lead on the hub.
--
-- site_events gains:
--   - campaign: "<utm_medium>:<utm_campaign>" from the link a visit arrived by, kept for that tab's visit.
--     Product cards in an article link to the hub with utm_medium=blog and utm_campaign=<slug> (English) or ms/<slug>
--     (Malay), so every hub event in that visit carries "blog:<slug>" or "blog:ms/<slug>".
--   - the event article_read: a reader reached the end of an article (and spent at least 10 seconds on it).
--
-- blog_stats(days, post_id) counts it in the database for the admin's blog pages:
--   views → visitors → read to the end → product clicks (portfolio) → hub visits → leads (hub downloads, buy clicks,
--   app opens and WhatsApp enquiries). With post_id it is one article; without, the whole blog.
-- Articles are matched by their current URL, so changing a slug starts its count again.

alter table public.site_events add column if not exists campaign text;

alter table public.site_events drop constraint if exists site_events_campaign_check;
alter table public.site_events add constraint site_events_campaign_check check (char_length(campaign) <= 150);

alter table public.site_events drop constraint if exists site_events_event_check;
alter table public.site_events add constraint site_events_event_check check (event in (
  'page_view', 'download', 'buy_click', 'app_open', 'enquiry_click', 'resume_download', 'contact_submit', 'outbound_click', 'article_read'));

grant insert (campaign) on public.site_events to anon, authenticated;

create index if not exists site_events_campaign_idx on public.site_events (campaign, created_at desc) where campaign is not null;
create index if not exists site_events_site_path_idx on public.site_events (site, path, created_at desc);

-- security invoker: runs with the caller's rights, so RLS applies and only admins see anything.
create or replace function public.blog_stats(days integer default 30, post_id uuid default null)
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
  posts as (
    select
      bp.id,
      case bp.lang when 'ms' then '/ms/blog/' else '/blog/' end || bp.slug as path,
      'blog:' || case bp.lang when 'ms' then 'ms/' else '' end || bp.slug as campaign
    from blog_posts bp
    where blog_stats.post_id is null or bp.id = blog_stats.post_id
  ),
  hits as (
    select ps.id, e.site, e.event, e.session_id, e.referrer, e.item_type, coalesce(e.item_title, e.item_slug) as title,
      e.created_at, e.created_at >= b.start_at as is_cur
    from site_events e
    cross join bounds b
    join posts ps on (e.site = 'portfolio' and e.path = ps.path) or (e.site = 'hub' and e.campaign = ps.campaign)
    where e.created_at >= b.prev_at
  ),
  -- The same six numbers, for any group of hits.
  measured as (
    select id, is_cur,
      count(*) filter (where site = 'portfolio' and event = 'page_view') as views,
      count(distinct session_id) filter (where site = 'portfolio' and event = 'page_view') as visitors,
      count(distinct session_id) filter (where site = 'portfolio' and event = 'article_read') as reads,
      count(*) filter (where site = 'portfolio' and event = 'buy_click') as clicks,
      count(distinct session_id) filter (where site = 'hub') as hub_visits,
      count(*) filter (where site = 'hub' and event in ('download', 'buy_click', 'app_open', 'enquiry_click')) as leads
    from hits
    group by grouping sets ((id, is_cur), (is_cur))
  ),
  totals as (
    select jsonb_build_object(
      'current', coalesce((select to_jsonb(m) - 'id' - 'is_cur' from measured m where m.id is null and m.is_cur), '{}'),
      'previous', coalesce((select to_jsonb(m) - 'id' - 'is_cur' from measured m where m.id is null and not m.is_cur), '{}')
    ) as j
  ),
  per_post as (
    select coalesce(jsonb_object_agg(m.id, (to_jsonb(m) - 'id' - 'is_cur') || jsonb_build_object(
      'views_previous', coalesce((select p.views from measured p where p.id = m.id and not p.is_cur), 0)
    )), '{}') as j
    from measured m where m.id is not null and m.is_cur
  ),
  days_series as (
    select (date_trunc('day', now() at time zone 'Asia/Kuala_Lumpur') - make_interval(days => g))::date as day
    from bounds b, generate_series(0, b.n - 1) g
  ),
  daily as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'day', d.day,
      'views', coalesce(c.views, 0),
      'reads', coalesce(c.reads, 0),
      'clicks', coalesce(c.clicks, 0),
      'leads', coalesce(c.leads, 0)
    ) order by d.day), '[]') as j
    from days_series d
    left join (
      select (created_at at time zone 'Asia/Kuala_Lumpur')::date as day,
        count(*) filter (where site = 'portfolio' and event = 'page_view') as views,
        count(distinct session_id) filter (where site = 'portfolio' and event = 'article_read') as reads,
        count(*) filter (where site = 'portfolio' and event = 'buy_click') as clicks,
        count(*) filter (where site = 'hub' and event in ('download', 'buy_click', 'app_open', 'enquiry_click')) as leads
      from hits where is_cur group by 1
    ) c on c.day = d.day
  ),
  -- One source per visit. The referrer is only recorded on the first page of a visit, so a visit without one came
  -- directly or from another page of the site.
  sources as (
    select coalesce(jsonb_agg(t order by t.visits desc), '[]') as j from (
      select source, count(*) as visits from (
        select coalesce(max(nullif(referrer, '')), 'Direct or the site') as source
        from hits where is_cur and site = 'portfolio' and event = 'page_view'
        group by coalesce(session_id, created_at::text)
      ) v
      group by 1 order by 2 desc limit 7
    ) t
  ),
  products as (
    select coalesce(jsonb_agg(t order by t.count desc), '[]') as j from (
      select item_type, title, count(*) as count
      from hits where is_cur and site = 'portfolio' and event = 'buy_click'
      group by 1, 2 order by 3 desc limit 8
    ) t
  ),
  leads as (
    select coalesce(jsonb_agg(t order by t.count desc), '[]') as j from (
      select event, item_type, title, count(*) as count
      from hits where is_cur and site = 'hub' and event in ('download', 'buy_click', 'app_open', 'enquiry_click')
      group by 1, 2, 3 order by 4 desc limit 8
    ) t
  )
  select jsonb_build_object(
    'days', (select n from bounds),
    'totals', (select j from totals),
    'posts', (select j from per_post),
    'daily', (select j from daily),
    'sources', (select j from sources),
    'products', (select j from products),
    'leads', (select j from leads)
  );
$$;

revoke all on function public.blog_stats(integer, uuid) from public, anon;
grant execute on function public.blog_stats(integer, uuid) to authenticated;
