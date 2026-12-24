-- Industry plan prices lowered 20%, 2026-12-24 (owner), each rounded to the nearest RM500.
-- For databases where 20261231001800_industry_plans.sql already ran with the first prices; that file now seeds
-- the new prices, so after it this changes nothing. A plan changes only while it still has its old price, so a
-- price edited in the admin (Website -> Industries -> Plans) is kept. Safe to run more than once.

begin;

with prices(name, old_price, new_price) as (values
  ('Retail Foundation', 17000, 13500),
  ('Multi-Channel Growth', 29500, 23500),
  ('Retail Operations', 41500, 33000),
  ('Outlet Starter', 15000, 12000),
  ('Service & Customer Growth', 26000, 21000),
  ('F&B Operations', 40000, 32000),
  ('Practice Foundation', 18000, 14500),
  ('Client Work Management', 29500, 23500),
  ('Firm Operations', 41500, 33000),
  ('Enrolment Foundation', 15500, 12500),
  ('Class Management', 27500, 22000),
  ('Education Operations', 48000, 38500),
  ('Clinic Admin Foundation', 12500, 10000),
  ('Practice Operations', 19500, 15500),
  ('Logistics Foundation', 19500, 15500),
  ('Warehouse & Delivery Growth', 33500, 27000),
  ('Logistics Operations', 52000, 41500),
  ('Booking Foundation', 11000, 9000),
  ('Customer & Revenue Growth', 23000, 18500),
  ('Beauty Operations', 35500, 28500)
)
update public.web_industries i set plans = (
  select jsonb_agg(case when m.new_price is not null then jsonb_set(e.p, '{from}', to_jsonb(m.new_price)) else e.p end order by e.ord)
  from jsonb_array_elements(i.plans) with ordinality as e(p, ord)
  left join prices m on m.name = e.p->>'name' and m.old_price = (e.p->>'from')::numeric
)
where jsonb_typeof(i.plans) = 'array' and jsonb_array_length(i.plans) > 0;

commit;
