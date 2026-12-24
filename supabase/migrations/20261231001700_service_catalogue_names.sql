-- Catalogue names, 2026-12-24 (owner): each website service's name in Service Catalogue v2.0,
-- e.g. Customer and Lead Management = Customer Relationship Management (CRM). Shown on the solution page as
-- "Also known as" and editable in the admin (Website -> Services -> Catalogue name).
-- Fills only rows whose catalogue name is empty, matched by code; nothing else changes. Safe to run more than once.
-- From the website's data/catalogue/catalogue-names.ts (built from SERVICE-CATALOGUE/source/master.json).

begin;

alter table public.web_services add column if not exists catalogue_name text not null default '';

update public.web_services s set catalogue_name = v.name
from (values
  ('BW-00', 'Business Website Development'),
  ('COM-01', 'E-Commerce Platform'),
  ('COM-10', 'Booking & Reservation Platform'),
  ('INF-16', 'Information Portal Development'),
  ('EDU-01', 'Learning Management System (LMS)'),
  ('EDU-03', 'Online Examination System'),
  ('ENT-02', 'Customer Relationship Management (CRM)'),
  ('ENT-08', 'Inventory Management System'),
  ('FIN-07', 'Invoice & Billing Application'),
  ('COM-09', 'Point of Sale (POS) System'),
  ('COM-05', 'Payment & Transaction System'),
  ('COM-06', 'Order Management System'),
  ('COM-08', 'Subscription & Billing System'),
  ('COM-12', 'Delivery & Fulfilment Platform'),
  ('COM-14', 'Digital Commerce Management System'),
  ('COM-15', 'Customer Loyalty & Rewards System'),
  ('COM-18', 'Product Catalogue Management System'),
  ('ENT-03', 'Supply Chain Management (SCM)'),
  ('ENT-09', 'Warehouse Management System'),
  ('ENT-11', 'Project Management System'),
  ('ENT-16', 'Workforce Management System'),
  ('SOC-14', 'Customer Communication Platform'),
  ('EDU-09', 'Training Management System'),
  ('EDU-12', 'Course Management System'),
  ('EDU-13', 'Certification Management System'),
  ('SFT-01', 'Custom Software Development'),
  ('SFT-15', 'Software Modernisation & Refactoring'),
  ('EDU-14', 'School Management System'),
  ('EDU-15', 'University Management System'),
  ('SPE-01', 'Healthcare Software Solutions'),
  ('SPE-02', 'Medical Administration Systems'),
  ('SPE-05', 'Logistics Management Systems'),
  ('SPE-06', 'Transportation Management Systems'),
  ('SPE-08', 'Retail Management Systems'),
  ('SPE-11', 'Legal Practice Management Systems'),
  ('SPE-17', 'Food & Beverage Management Software'),
  ('SPE-19', 'Event Management Software'),
  ('SPE-20', 'Professional Services Management Software'),
  ('AUT-18', 'Automated Document Processing'),
  ('AUT-03', 'Workflow Automation System'),
  ('AUT-07', 'Third-Party Software Integration'),
  ('AUT-11', 'Messaging & Notification Automation'),
  ('DAT-12', 'Reporting & Dashboard System'),
  ('DAT-16', 'Data Migration System'),
  ('SEC-02', 'Authentication System'),
  ('CAP-03', 'Cloud Infrastructure & Deployment'),
  ('CAP-10', 'Cybersecurity Implementation'),
  ('CAP-17', 'Backup & Disaster Recovery'),
  ('SEC-05', 'Audit Logging System'),
  ('SEC-09', 'Secure File Management System'),
  ('SEC-14', 'Privacy & Consent Management System'),
  ('IOT-11', 'Device Monitoring System')
) as v(code, name)
where s.code = v.code and s.catalogue_name = '';

commit;
