import {createClient} from '@supabase/supabase-js';

// The publishable key is safe inside the app: data is protected by row level security.
export const SUPABASE_URL = 'https://dphuohhqvjfpldvjpxsi.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_3QhB3NNBgj5x_qJ_oLg9_g_HyCKXOdC';
export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {flowType: 'pkce', detectSessionInUrl: true, persistSession: true},
});
