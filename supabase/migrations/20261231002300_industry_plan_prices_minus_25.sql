-- Industry plan prices lowered a further 25%, 2026-12-24 (owner), each rounded to the nearest RM500.
-- A plan changes only while it still has the price before this change, so a price edited in the admin
-- (Website -> Industries -> Plans) is kept. Safe to run more than once.

begin;

with prices(name, old_price, new_price) as (values
  ('Retail Foundation', 11500, 8500),
  ('Multi-Channel Growth', 20000, 15000),
  ('Retail Operations', 28000, 21000),
  ('Outlet Starter', 10000, 7500),
  ('Service & Customer Growth', 18000, 13500),
  ('F&B Operations', 27000, 20500),
  ('Practice Foundation', 12500, 9500),
  ('Client Work Management', 20000, 15000),
  ('Firm Operations', 28000, 21000),
  ('Enrolment Foundation', 10500, 8000),
  ('Class Management', 18500, 14000),
  ('Education Operations', 32500, 24500),
  ('Clinic Admin Foundation', 8500, 6500),
  ('Practice Operations', 13000, 10000),
  ('Logistics Foundation', 13000, 10000),
  ('Warehouse & Delivery Growth', 23000, 17500),
  ('Logistics Operations', 35500, 26500),
  ('Booking Foundation', 7500, 5500),
  ('Customer & Revenue Growth', 15500, 11500),
  ('Beauty Operations', 24000, 18000)
)
update public.web_industries i set plans = (
  select jsonb_agg(case when m.new_price is not null then jsonb_set(e.p, '{from}', to_jsonb(m.new_price)) else e.p end order by e.ord)
  from jsonb_array_elements(i.plans) with ordinality as e(p, ord)
  left join prices m on m.name = e.p->>'name' and m.old_price = (e.p->>'from')::numeric
)
where jsonb_typeof(i.plans) = 'array' and jsonb_array_length(i.plans) > 0;

commit;
