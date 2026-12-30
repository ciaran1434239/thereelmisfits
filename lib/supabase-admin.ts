import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | undefined;
// Called only from protected server routes / trusted server-side rotation.
// During the local transition the current anon client still works; production
// never falls back to it. Do not copy the service key to a NEXT_PUBLIC variable.
export function adminSupabase() {
  if (client) return client;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    (process.env.NODE_ENV === "development"
      ? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      : undefined);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !key)
    throw Error("Server-only Supabase admin credentials are missing.");
  client = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  return client;
}
