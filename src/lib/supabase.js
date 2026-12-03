import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;

// Null when the env vars are missing: the site then runs on the bundled fallback catalog.
export const supabase = url && key ? createClient(url, key) : null;
