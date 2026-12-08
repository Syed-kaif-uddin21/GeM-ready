/*
 * Browser Supabase client singleton for client-side Auth actions
 * (Email + Password sign-in/sign-up, Google OAuth, sign-out).
 */
import { createBrowserClient } from "@supabase/ssr";

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
  );
}
