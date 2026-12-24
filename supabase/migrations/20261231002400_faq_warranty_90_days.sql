-- FAQ warranty answer: the 90-day warranty and 24/7 support group (owner, 2026-12-24).
-- Changes the answer only while it still has the earlier text, so an answer edited in the admin
-- (Website -> FAQ) is kept. Safe to run more than once.

begin;

update public.web_faq
set answer = 'Yes. Every project has a 90-day warranty from go-live for defects that stop approved, in-scope functions from working as specified. It does not cover new features or pages, changed business rules, changes to your content, third-party, hosting or payment-provider failures, extra training or scope changes. Our support group is available 24/7 for questions and issue reports, with response times that follow your plan. Ongoing maintenance and support after that can be arranged under a separate service agreement.'
where slug = 'do-you-provide-a-warranty-and-ongoing-maintenance'
  and answer = 'The defect-correction period and warranty conditions are specified in the quotation or project agreement. Ongoing maintenance and technical support can be arranged under a service agreement that defines the coverage, fees, service hours and exclusions.';

commit;
