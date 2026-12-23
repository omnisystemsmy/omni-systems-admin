-- Portfolio, 2026-12-23: problem first, like the industry pages.
-- Owner decision (2026-12-23): publish Voyage, Poliklinik MyMedik, the three Nhako projects,
-- Self-Hosted Homelab and Remote Dev Environment. Klinik Digital and Intrafluence stay draft.
-- Homelab and Remote Dev become "lab" (technical experiments), listed apart on the page (Q4b).
-- Only the problem, kind and status are changed: every other field stays as edited in the admin.
-- Run once, after 20261231000400.

begin;

-- 1. The problem each project solved, in plain words (shown first on /portfolio and the project page).
alter table public.web_projects add column if not exists problem text not null default '';

-- 2. A third kind: technical experiments.
alter table public.web_projects drop constraint if exists web_projects_kind_check;
alter table public.web_projects add constraint web_projects_kind_check check (kind in ('client', 'omni', 'lab'));

update public.web_projects set kind = 'lab' where slug in ('self-hosted-homelab', 'remote-dev-environment');

-- 3. The problems.
update public.web_projects set problem = 'Bookings, invoices and customer accounts were kept in separate spreadsheets, so the same shipment was typed in more than once and it was hard to see who still owed what.' where slug = 'voyage';
update public.web_projects set problem = 'The clinic needed a clear website, so people looking for a clinic nearby could see its services and how to get in touch without having to call first.' where slug = 'poliklinik-mymedik-website';
update public.web_projects set problem = 'Everyday file jobs, like reading a PDF or converting a video, usually mean uploading private files to someone else''s server or paying for an online tool.' where slug = 'nhako-tools';
update public.web_projects set problem = 'A chat assistant on a cloud service charges for every message and sends your notes and voice messages to servers you do not control.' where slug = 'nhako-bot';
update public.web_projects set problem = 'A two-player word game has to stay in sync between both players in real time, and every daily puzzle has to be playable.' where slug = 'nhako-search';
update public.web_projects set problem = 'Files, code and small services were spread across paid accounts, with no single place to see what was running.' where slug = 'self-hosted-homelab';
update public.web_projects set problem = 'Every computer had a slightly different setup, so code that built on one machine could fail on another.' where slug = 'remote-dev-environment';

-- 4. Publish the owner's choice; Klinik Digital and Intrafluence stay draft.
update public.web_projects set status = 'published'
where slug in ('voyage', 'poliklinik-mymedik-website', 'nhako-tools', 'nhako-bot', 'nhako-search', 'self-hosted-homelab', 'remote-dev-environment');

-- 5. The page's intro.
update public.web_sections set body = 'The problems our clients brought us and what we built to fix them, plus the tools we build for ourselves.'
where slug = 'portfolio-hero';

commit;

-- Check: the published projects, their kind and problem.
select slug, kind, status, left(problem, 60) as problem from public.web_projects order by status desc, kind, sort_order;
