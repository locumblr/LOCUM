import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, json, refundPayment, sendTaxDocuments, serviceClient } from "../_shared/razorpay.ts";

// Admin only: sends an approved cash refund through Razorpay (or retries one
// that failed). Called by the admin panel right after approving a refund claim.
serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { claim_id } = await req.json();
    if (!claim_id) return json({ error: "claim_id is required" }, 400);

    // Check the caller is an admin, using their own login.
    const asUser = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } }
    );
    const { data: isAdmin, error: adminError } = await asUser.rpc("is_admin");
    if (adminError) throw adminError;
    if (!isAdmin) return json({ error: "Admins only" }, 403);

    const service = serviceClient();
    const { data: claim, error: claimError } = await service
      .from("refund_claims")
      .select("payment_id, status, resolution")
      .eq("id", claim_id)
      .single();
    if (claimError) throw claimError;
    if (claim.status !== "approved" || claim.resolution !== "refund") {
      return json({ error: "This claim is not approved for a cash refund." }, 409);
    }

    const result = await refundPayment(service, claim.payment_id, "Refund review approved");
    if (!result.started) return json({ error: "A refund for this payment is already under way or done." }, 409);
    if (result.status === "failed") return json({ error: `Razorpay refused the refund: ${result.error}` }, 502);
    await sendTaxDocuments();
    return json({ ok: true, refund_id: result.refund_id, status: result.status, amount_paise: result.amount_paise });
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});
