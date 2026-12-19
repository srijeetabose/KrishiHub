/**
 * Supabase client for the web app.
 *
 * Required env vars in apps/web/.env.local:
 *   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
 *   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
 *
 * Both values are in your Supabase project → Settings → API.
 * They are SAFE to expose in the browser (anon key has row-level security).
 *
 * To enable Google OAuth:
 *   Supabase dashboard → Authentication → Providers → Google → Enable
 *   (Supabase provides its own Google credentials for localhost dev — no
 *    Google Cloud setup needed. For production add your own Client ID/Secret.)
 */
import { createClient } from '@supabase/supabase-js';

const url  = process.env.NEXT_PUBLIC_SUPABASE_URL  || '';
const key  = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

// When env vars are missing we return null so callers can fall back gracefully.
export const supabase = url && key ? createClient(url, key) : null;

export const isSupabaseConfigured = () => !!(url && key);
