-- Republish the client reviews (owner, 2026-12-23: "all real clients, put them back").
-- 20261231000000_website_content_revamp.sql set every testimonial to draft (B5).
-- This puts back every review that can be published: the table only allows
-- 'published' with consent recorded and a review text (web_testimonials_consent_to_publish),
-- so a row without consent stays a draft rather than failing the whole update.
-- The website shows the rating line above the home headline and the reviews
-- section as soon as these are live.

update public.web_testimonials
set status = 'published'
where status = 'draft'
  and consent
  and length(trim(body)) > 0;

-- Check: what is live now, and anything left in draft (no consent or no text).
select slug, name, company, rating, reviewed_on, status, consent
from public.web_testimonials
order by sort_order, created_at;
