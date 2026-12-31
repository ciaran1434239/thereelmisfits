import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | undefined;
// Called only from protected server routes / trusted server-side rotation.
// Review audit metadata and all writes require the server-only role.
// Never fall back to the public anon key or a NEXT_PUBLIC service credential.
export function adminSupabase() {
  if (client) return client;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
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
