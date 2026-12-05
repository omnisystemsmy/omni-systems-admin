// Asks the site-deploy Edge Function to rebuild the hub after a live item changes, so its prerendered pages and
// sitemap catch up (see supabase/functions/site-deploy). Quiet when the deploy hook is not set up yet.
import { supabase } from '../lib/supabase';
import { toast } from './controls';

export async function requestHubRebuild() {
  const { data, error } = await supabase.functions.invoke('site-deploy', { body: { site: 'hub' } });
  if (error || !data?.ok) { console.warn('site-deploy:', error?.message || data?.error); return; }
  if (data.status === 'started') toast('The hub is rebuilding its search pages: live in about 2 minutes.');
  if (data.status === 'queued') toast(`The hub rebuilds its search pages in ${data.starts_in}s (once a minute at most).`);
}
