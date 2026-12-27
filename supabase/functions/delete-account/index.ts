import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, json, serviceClient } from "../_shared/razorpay.ts";

// Deletes the signed-in user's account (Profile → Account → Delete my account).
// The database refuses while the user has unfinished bookings or payments,
// anonymises their records and lists what else to remove; here we delete their
// documents from storage and permanently disable the login (and, for a
// hospital, its department logins). Safe to retry.
serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const asUser = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } },
    );
    const { data: { user }, error: userError } = await asUser.auth.getUser();
    if (userError || !user) return json({ error: "Please log in again." }, 401);

    const service = serviceClient();
    const { data: plan, error: planError } = await service.rpc("prepare_account_deletion", { p_user: user.id });
    if (planError) return json({ error: planError.message }, 409);

    // Documents: the listed certificate paths plus anything in the user's folder.
    const paths = new Set<string>((plan.storage_paths || []).filter(Boolean));
    const folder = `${plan.kind}s/${user.id}`;
    const { data: files } = await service.storage.from("documents").list(folder, { limit: 1000 });
    for (const f of files || []) paths.add(`${folder}/${f.name}`);
    if (paths.size) {
      const { error: removeError } = await service.storage.from("documents").remove([...paths]);
      if (removeError) console.error("delete-account storage", removeError.message);
    }

    for (const id of plan.auth_user_ids as string[]) {
      const { error } = await service.auth.admin.updateUserById(id, {
        email: `deleted-${id}@deleted.invalid`,
        email_confirm: true,
        password: crypto.randomUUID() + crypto.randomUUID(),
        user_metadata: { deleted: true, role: null },
        ban_duration: "876000h",
      });
      if (error) throw new Error(`Could not disable login ${id}: ${error.message}`);
    }

    return json({ ok: true });
  } catch (err) {
    console.error("delete-account", (err as Error).message);
    return json({ error: "Something went wrong while deleting your account. Please try again or contact locum.blr@gmail.com." }, 500);
  }
});
