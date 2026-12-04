-- Social posts: private labels (campaign, client, series…) to sort and filter posts in the admin.
-- They are never sent to the platforms; hashtags stay in the text.
alter table public.social_posts
  add column if not exists labels text[] not null default '{}'::text[];

alter table public.social_posts drop constraint if exists social_posts_labels_check;
alter table public.social_posts
  add constraint social_posts_labels_check check (cardinality(labels) <= 20);

create index if not exists social_posts_labels_idx on public.social_posts using gin (labels);
