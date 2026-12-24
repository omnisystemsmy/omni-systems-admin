-- Plan description, 2026-12-24 (owner): "Situation" and "What changes" become one short sentence on each card,
-- saying what the plan joins into one system. Stored in promise; best_for is no longer shown.
-- Changes a plan only while its promise still holds the 002000 text, so an admin edit is kept. Safe to run more than once.

begin;

with copy(name, old_promise, new_promise) as (values
  ('Retail Foundation', 'Sales and stock in one place, not a cash book and a spreadsheet.', 'Counter sales, products and stock in one system you can trust.'),
  ('Multi-Channel Growth', 'One place for products, prices, orders and stock across every channel.', 'Shop, WhatsApp and online orders share one set of products, prices and stock.'),
  ('Retail Operations', 'Compare branches and channels without waiting for each team''s figures.', 'Every branch and channel connected, with one view of stock and sales.'),
  ('Outlet Starter', 'Orders, sales and ingredients reviewed without paper notes or manual totals.', 'Orders, counter sales, the menu and ingredients in one system.'),
  ('Service & Customer Growth', 'One flow from booking or order to delivery and the next visit.', 'Bookings, orders, delivery and regulars connected in one flow.'),
  ('F&B Operations', 'Sales, ingredients and performance together, not collected from each outlet.', 'Every outlet, kitchen and event connected, with one view of sales and ingredients.'),
  ('Practice Foundation', 'Fewer lost enquiries, and billing that is easy to follow.', 'Your website, enquiries, documents and billing working together.'),
  ('Client Work Management', 'Partners see client work, deadlines and fees without chasing updates.', 'Clients, deadlines, team work and fees tracked in one place.'),
  ('Firm Operations', 'Client work and internal delivery run on one system, with clear access.', 'Clients, projects, documents, approvals and fees in one connected system.'),
  ('Enrolment Foundation', 'A clear way to enquire and register, and every enquiry followed up.', 'Enquiries, registrations and fees in one place, with every enquiry followed up.'),
  ('Class Management', 'Registration, classes, attendance and fees run from one system.', 'Registration, classes, attendance and fees run from one system.'),
  ('Education Operations', 'One learner journey, from enrolment to assessment and completion.', 'One connected learner journey, from enrolment to assessment and completion.'),
  ('Clinic Admin Foundation', 'Patients find basic information easily, and staff see supplies and admin clearly.', 'Front-desk information, supplies and admin documents in one place.'),
  ('Practice Operations', 'Review non-clinical operations across locations, with backup and recovery planned.', 'Non-clinical work across locations, with reports and backup in one system.'),
  ('Connected Healthcare Workflow', 'A documented assessment before committing to any patient-related system.', 'A documented assessment of a sensitive workflow before any patient-related system.'),
  ('Logistics Foundation', 'Less retyping, and job and billing details in one place.', 'Shipment documents, jobs and billing in one place, with less retyping.'),
  ('Warehouse & Delivery Growth', 'Office, warehouse and drivers share one job status instead of calls and chats.', 'Office, warehouse and drivers share one job status.'),
  ('Logistics Operations', 'One flow from booking through warehouse, transport, delivery and billing.', 'Booking, warehouse, transport, delivery and billing in one connected flow.'),
  ('Booking Foundation', 'Customers find you and book directly, not only through messages.', 'Your online presence and bookings in one clear place.'),
  ('Customer & Revenue Growth', 'Appointments, regulars, memberships and sales in one clear view.', 'Appointments, regulars, memberships and sales connected in one system.'),
  ('Beauty Operations', 'See bookings, staff, memberships, sales and stock across the business.', 'Staff, outlets, packages and customers in one connected system.')
)
update public.web_industries i set plans = (
  select jsonb_agg(case when c.name is not null then jsonb_set(e.p, '{promise}', to_jsonb(c.new_promise)) else e.p end order by e.ord)
  from jsonb_array_elements(i.plans) with ordinality as e(p, ord)
  left join copy c on c.name = e.p->>'name' and c.old_promise = e.p->>'promise'
)
where jsonb_typeof(i.plans) = 'array' and jsonb_array_length(i.plans) > 0;

commit;
