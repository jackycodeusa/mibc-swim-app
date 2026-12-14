/**
 * Connection to the Supabase test project, or null when .env doesn't set one
 * (then the app uses the in-memory sample data instead).
 *
 * The URL and publishable key are safe to ship in the app: Row Level Security
 * in supabase/schema.sql decides what each signed-in account can see and do.
 * Never put the database password or a secret key here.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

import { authStorage } from './remember';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: {
          // Remember me: the sign-in is kept on this device, so reloading the
          // app keeps you signed in. Untick it and it lasts until the app closes.
          storage: authStorage,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
      })
    : null;

if (supabase) {
  // Refresh the sign-in token only while the app is on screen.
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
