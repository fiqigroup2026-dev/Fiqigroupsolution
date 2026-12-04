/**
 * Fiqi Group — public Supabase configuration.
 *
 * Both values below are PUBLIC by design. The anon key is a browser key: it
 * only ever grants what the Row Level Security policies in supabase/migrations
 * allow (submit a contact message, read approved wells, submit a well for
 * review). It is NOT a secret and is safe to commit and to ship to visitors.
 *
 * Never put the service_role key or the personal access token in this file —
 * those bypass RLS. They belong in CI secrets or your local .env only.
 */
export const SUPABASE_URL = 'https://bqcvittywmifvpbhztnw.supabase.co';
export const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJxY3ZpdHR5d21pZnZwYmh6dG53Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUwNzIxMDksImV4cCI6MjExMDY0ODEwOX0.insnPA9682Vql9xlOeT18TNGUAt44J6XaqiovfeJB_M';

/** The version served from js/vendor (see js/vendor/README.md). */
export const SUPABASE_JS_VERSION = '2.118.0';
