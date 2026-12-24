-- Industry plans: clearer names for report and record items, no "Basic" (owner, 2026-12-24).
-- Changes the included list only while a plan still has the previous list, so a plan edited in the admin
-- (Website -> Industries -> Plans) is kept. Safe to run more than once.

begin;

with lists(name, old_included, included) as (values
  ('Retail Foundation', '["COM-09","ENT-08","COM-18","Basic sales and stock reports","COM-06","COM-05","FIN-07","ENT-02"]'::jsonb, '["COM-09","ENT-08","COM-18","Sales and stock reports","COM-06","COM-05","FIN-07","ENT-02"]'::jsonb),
  ('Outlet Starter', '["SPE-17","COM-09","Ingredient stock control","Basic sales and stock reports","COM-05","FIN-07","AUT-18"]'::jsonb, '["SPE-17","COM-09","Ingredient stock control","Sales and ingredient reports","COM-05","FIN-07","AUT-18"]'::jsonb),
  ('Enrolment Foundation', '["BW-00","ENT-02","EDU-12","COM-05","Basic reports","FIN-07","AUT-18","AUT-11","Follow-up message sequences"]'::jsonb, '["BW-00","ENT-02","EDU-12","COM-05","Enrolment and payment reports","FIN-07","AUT-18","AUT-11","Follow-up message sequences"]'::jsonb),
  ('Education Operations', '["One of: EDU-14, EDU-15 or EDU-09","EDU-01","EDU-03","EDU-13","COM-05","DAT-12","Learner progress insights","Role permissions","FIN-07","CAP-17"]'::jsonb, '["School, university or training management","EDU-01","EDU-03","EDU-13","COM-05","DAT-12","Learner progress insights","Role permissions","FIN-07","CAP-17"]'::jsonb),
  ('Clinic Admin Foundation', '["BW-00","ENT-08","AUT-18","Basic operational reports","Asset register","Approval workflow","Staff notices","Document control"]'::jsonb, '["BW-00","ENT-08","AUT-18","Operations and stock reports","Asset register","Approval workflow","Staff notices","Document control"]'::jsonb),
  ('Logistics Foundation', '["SPE-05","AUT-18","FIN-07","Basic reports","COM-05","SOC-14","AUT-11","Payment reconciliation"]'::jsonb, '["SPE-05","AUT-18","FIN-07","Job and billing reports","COM-05","SOC-14","AUT-11","Payment reconciliation"]'::jsonb),
  ('Booking Foundation', '["BW-00","COM-10","Basic customer records","COM-05","AUT-11","SOC-14","FIN-07"]'::jsonb, '["BW-00","COM-10","Customer records","COM-05","AUT-11","SOC-14","FIN-07"]'::jsonb)
)
update public.web_industries i set plans = (
  select jsonb_agg(case when l.name is not null then e.p || jsonb_build_object('included', l.included) else e.p end order by e.ord)
  from jsonb_array_elements(i.plans) with ordinality as e(p, ord)
  left join lists l on l.name = e.p->>'name' and l.old_included = e.p->'included'
)
where jsonb_typeof(i.plans) = 'array' and jsonb_array_length(i.plans) > 0;

commit;
