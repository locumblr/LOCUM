import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { applyPayment, corsHeaders, hmacHex, json, safeEqual, sendTaxDocuments, serviceClient } from "../_shared/razorpay.ts";

const RAZORPAY_KEY_SECRET = Deno.env.get("RAZORPAY_KEY_SECRET");

// Called by the browser after Razorpay Checkout succeeds. The payment only
// counts once Razorpay's signature over "order_id|payment_id" checks out and
// Razorpay confirms the payment is captured for the full fee. The
// razorpay-webhook function records the same payment if the browser never
// gets here; whichever arrives second is a no-op.
serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    if (!RAZORPAY_KEY_SECRET) return json({ error: "Online payments are not set up yet." }, 503);

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = await req.json();
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return json({ error: "Missing payment details." }, 400);
    }

    const expected = await hmacHex(RAZORPAY_KEY_SECRET, `${razorpay_order_id}|${razorpay_payment_id}`);
    if (!safeEqual(expected, razorpay_signature)) {
      return json({ error: "Payment could not be verified. If money was deducted, contact locum.blr@gmail.com." }, 400);
    }

    const pay = await applyPayment(serviceClient(), razorpay_order_id, razorpay_payment_id);
    await sendTaxDocuments();
    if (pay?.status === "void") {
      return json({ error: "This duty was already paid for or has closed, so your payment is being refunded in full (5–7 working days)." }, 409);
    }

    return json({ ok: true, decision_deadline: pay?.decision_deadline });
  } catch (err) {
    console.error("verify-payment", (err as Error).message);
    return json({ error: "We couldn't confirm your payment yet. If money was deducted it will be applied automatically within a few minutes; otherwise contact locum.blr@gmail.com." }, 500);
  }
});
