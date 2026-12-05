// Asks the site-deploy Edge Function to rebuild a site after a live item changes (see supabase/functions/site-deploy).
// omnisystems.my pulls its content from Supabase at build time (scripts/pull-content.mjs there).
// Quiet when the deploy hook is not set up yet.
import { supabase } from '../lib/supabase';
import { toast } from './controls';

const NAME = { website: 'The website' };

export async function requestRebuild(site = 'website') {
  const { data, error } = await supabase.functions.invoke('site-deploy', { body: { site } });
  if (error || !data?.ok) { console.warn('site-deploy:', error?.message || data?.error); return; }
  if (data.status === 'started') toast(`${NAME[site] || 'The site'} is rebuilding: live in about 2 minutes.`);
  if (data.status === 'queued') toast(`${NAME[site] || 'The site'} rebuilds in ${data.starts_in}s (once a minute at most).`);
}
