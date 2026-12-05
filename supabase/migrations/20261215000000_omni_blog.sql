-- The blog and newsletter move to the Omni Systems website (omnisystems.my/blog and /ms/blog).
--
-- blog_stats(days, post_id) now counts the website's own events (site = 'website'):
--   views, visitors     page_view on the article's URL (/blog/<slug> or /ms/blog/<slug>)
--   reads               article_read: the reader reached the end (and spent at least 10 seconds)
--   clicks              buy_click: a product or service card in the article was clicked
--   hub_visits          visits that went on to a /services or /products page after reading the article
--                       (the key keeps its old name so the admin's Stats screen reads it unchanged)
--   leads               WhatsApp, call or email clicks (enquiry_click) and contact forms sent (contact_submit) in a
--                       visit that opened the article, on the article or after it
-- Articles are matched by their current URL, so changing a slug starts its count again.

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
    select bp.id, case bp.lang when 'ms' then '/ms/blog/' else '/blog/' end || bp.slug as path
    from blog_posts bp
    where blog_stats.post_id is null or bp.id = blog_stats.post_id
  ),
  -- Every visit that opened an article, with the time it first did.
  readers as (
    select ps.id, v.session_id, min(v.created_at) as first_at
    from site_events v
    cross join bounds b
    join posts ps on v.path = ps.path
    where v.site = 'website' and v.event = 'page_view' and v.session_id is not null and v.created_at >= b.prev_at
    group by 1, 2
  ),
  hits as (
    -- Events on the article itself.
    select ps.id, e.event, e.session_id, e.referrer, e.item_type, coalesce(e.item_title, e.item_slug) as title,
      e.created_at, e.created_at >= b.start_at as is_cur, true as on_post
    from site_events e
    cross join bounds b
    join posts ps on e.path = ps.path
    where e.site = 'website' and e.created_at >= b.prev_at
    union all
    -- What the same visit did afterwards elsewhere on the site.
    select r.id, e.event, e.session_id, null, e.item_type, coalesce(e.item_title, e.item_slug), e.created_at,
      e.created_at >= b.start_at, false
    from site_events e
    cross join bounds b
    join readers r on r.session_id = e.session_id and e.created_at > r.first_at
    join posts ps on ps.id = r.id and e.path is distinct from ps.path
    where e.site = 'website' and e.created_at >= b.prev_at
      and (e.event in ('enquiry_click', 'contact_submit')
        or (e.event = 'page_view' and (e.path like '/services%' or e.path like '/products%')))
  ),
  measured as (
    select id, is_cur,
      count(*) filter (where on_post and event = 'page_view') as views,
      count(distinct session_id) filter (where on_post and event = 'page_view') as visitors,
      count(distinct session_id) filter (where on_post and event = 'article_read') as reads,
      count(*) filter (where on_post and event = 'buy_click') as clicks,
      count(distinct session_id) filter (where not on_post and event = 'page_view') as hub_visits,
      count(*) filter (where event in ('enquiry_click', 'contact_submit')) as leads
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
        count(*) filter (where on_post and event = 'page_view') as views,
        count(distinct session_id) filter (where on_post and event = 'article_read') as reads,
        count(*) filter (where on_post and event = 'buy_click') as clicks,
        count(*) filter (where event in ('enquiry_click', 'contact_submit')) as leads
      from hits where is_cur group by 1
    ) c on c.day = d.day
  ),
  -- One source per visit. The referrer is only recorded on the first page of a visit, so a visit without one came
  -- directly or from another page of the site.
  sources as (
    select coalesce(jsonb_agg(t order by t.visits desc), '[]') as j from (
      select source, count(*) as visits from (
        select coalesce(max(nullif(referrer, '')), 'Direct or the site') as source
        from hits where is_cur and on_post and event = 'page_view'
        group by coalesce(session_id, created_at::text)
      ) v
      group by 1 order by 2 desc limit 7
    ) t
  ),
  products as (
    select coalesce(jsonb_agg(t order by t.count desc), '[]') as j from (
      select item_type, title, count(*) as count
      from hits where is_cur and on_post and event = 'buy_click'
      group by 1, 2 order by 3 desc limit 8
    ) t
  ),
  leads as (
    select coalesce(jsonb_agg(t order by t.count desc), '[]') as j from (
      select event, item_type, title, count(*) as count
      from hits where is_cur and event in ('enquiry_click', 'contact_submit')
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

