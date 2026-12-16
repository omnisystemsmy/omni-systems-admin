-- Website copy that named a number or listed the divisions ("Four service divisions, one team.") now says nothing
-- that goes stale when a service or division is added. Only rows still holding the original text are changed;
-- anything edited in the admin is left alone. Also adds the About menu's links to Navigation menus. Safe to run again.
do $$
begin
  if to_regclass('public.web_sections') is null then
    raise notice 'web_sections does not exist yet: run setup-sections.sql, which includes this step.';
    return;
  end if;

  update public.web_sections
  set title = 'Our services, one team.',
      body = 'Every service has a published starting price and a defined starting scope; your final price is fixed in a written quotation.'
  where slug = 'home-services'
    and title = 'Four service divisions, one team.';

  update public.web_sections
  set body = 'Each division has its own services, commercial notes and starting prices.'
  where slug = 'services-divisions'
    and body = 'Four divisions, each with its own services, commercial notes and starting prices.';

  update public.web_sections
  set data = jsonb_set(data, '{services_text}', '"Every service, grouped by division, each with a published starting price."')
  where slug = 'nav-menus'
    and data->>'services_text' = 'Websites, web applications, desktop software and mobile apps, each with a published starting price.';

  update public.web_sections
  set data = '{"about_company_title":"The company","about_help_title":"Help"}'::jsonb || data,
      items = case when jsonb_array_length(coalesce(items, '[]'::jsonb)) = 0 then
        '[{"title":"What we do","href":"/about#what","meta":"company"},{"title":"How we work","href":"/about#how","meta":"company"},{"title":"Our team","href":"/about#team","meta":"company"},{"title":"Company registration","href":"/about#record","meta":"company"},{"title":"Frequently asked questions","href":"/faq","meta":"help"},{"title":"Contact us","href":"/contact","meta":"help"},{"title":"Request a quote","href":"/contact#brief","meta":"help"}]'::jsonb
        else items end
  where slug = 'nav-menus';

  update public.web_sections set title = 'Process steps' where slug = 'process-steps' and title = 'Four steps';
  update public.web_sections set title = 'Process steps, industry pages' where slug = 'process-steps-industry' and title = 'Five steps';
end $$;
