import { createClient } from "https://esm.sh/@supabase/supabase-js@2.121.0";
import { withCors } from "../_shared/common.ts";
import { createHandler } from "./handler.ts";

Deno.serve(withCors(createHandler({
  env: Deno.env,
  createSupabaseClient: (authHeader: string) =>
    createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
      global: { headers: { Authorization: authHeader } },
    }),
  groqFetch: (input, init) => fetch(input, init),
})));