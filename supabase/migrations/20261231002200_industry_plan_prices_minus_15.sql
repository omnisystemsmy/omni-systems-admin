-- Industry plan prices lowered a further 15%, 2026-12-24 (owner), each rounded to the nearest RM500.
-- A plan changes only while it still has the price before this change, so a price edited in the admin
-- (Website -> Industries -> Plans) is kept. Safe to run more than once.

begin;

with prices(name, old_price, new_price) as (values
  ('Retail Foundation', 13500, 11500),
  ('Multi-Channel Growth', 23500, 20000),
  ('Retail Operations', 33000, 28000),
  ('Outlet Starter', 12000, 10000),
  ('Service & Customer Growth', 21000, 18000),
  ('F&B Operations', 32000, 27000),
  ('Practice Foundation', 14500, 12500),
  ('Client Work Management', 23500, 20000),
  ('Firm Operations', 33000, 28000),
  ('Enrolment Foundation', 12500, 10500),
  ('Class Management', 22000, 18500),
  ('Education Operations', 38500, 32500),
  ('Clinic Admin Foundation', 10000, 8500),
  ('Practice Operations', 15500, 13000),
  ('Logistics Foundation', 15500, 13000),
  ('Warehouse & Delivery Growth', 27000, 23000),
  ('Logistics Operations', 41500, 35500),
  ('Booking Foundation', 9000, 7500),
  ('Customer & Revenue Growth', 18500, 15500),
  ('Beauty Operations', 28500, 24000)
)
update public.web_industries i set plans = (
  select jsonb_agg(case when m.new_price is not null then jsonb_set(e.p, '{from}', to_jsonb(m.new_price)) else e.p end order by e.ord)
  from jsonb_array_elements(i.plans) with ordinality as e(p, ord)
  left join prices m on m.name = e.p->>'name' and m.old_price = (e.p->>'from')::numeric
)
where jsonb_typeof(i.plans) = 'array' and jsonb_array_length(i.plans) > 0;

commit;
