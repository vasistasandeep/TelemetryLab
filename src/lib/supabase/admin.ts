import { createClient } from "@supabase/supabase-js";

/**
 * Service-role Supabase client that bypasses Row Level Security.
 * Used exclusively for server-side operations that act on behalf of the system,
 * such as Stripe webhook handlers updating user profiles.
 *
 * NEVER expose this client to the browser or pass it through client components.
 */
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}
