import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { applyPayment, hmacHex, json, safeEqual, sendTaxDocuments, serviceClient } from "../_shared/razorpay.ts";

// Razorpay calls this directly (no LOCUM login), so it is deployed without JWT
// verification and instead trusts only requests signed with the webhook secret.
//
// Subscribed events:
//   payment.authorized / payment.captured / order.paid → record the duty's fee
//     (covers hospitals whose browser closed before returning from Checkout)
//   refund.processed / refund.failed → track a refund's outcome
const WEBHOOK_SECRET = Deno.env.get("RAZORPAY_WEBHOOK_SECRET");

serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if (!WEBHOOK_SECRET) return json({ error: "Webhook secret not configured" }, 503);

  const raw = await req.text();
  const signature = req.headers.get("x-razorpay-signature") ?? "";
  if (!safeEqual(await hmacHex(WEBHOOK_SECRET, raw), signature)) {
    return json({ error: "Bad signature" }, 401);
  }

  const event = JSON.parse(raw);
  const service = serviceClient();

  try {
    switch (event.event) {
      case "payment.authorized":
      case "payment.captured":
      case "order.paid": {
        const payment = event.payload?.payment?.entity;
        if (!payment?.order_id) return json({ ignored: "no order" });
        try {
          await applyPayment(service, payment.order_id, payment.id);
        } catch (err) {
          // Orders LOCUM didn't create (payment links, QR codes) are not ours to record.
          if ((err as Error).message.startsWith("Unknown order")) return json({ ignored: "not a duty order" });
          throw err;
        }
        await sendTaxDocuments();
        return json({ ok: true });
      }
      case "refund.processed":
      case "refund.failed": {
        const refund = event.payload?.refund?.entity;
        if (!refund?.payment_id) return json({ ignored: "no refund" });
        const { error } = await service.rpc("record_refund_by_razorpay_id", {
          p_razorpay_payment_id: refund.payment_id,
          p_refund_id: refund.id,
          p_status: event.event === "refund.processed" ? "processed" : "failed",
          p_error: event.event === "refund.failed" ? (refund.error_description || "Refund failed at Razorpay") : null,
        });
        if (error) throw error;
        await sendTaxDocuments();
        return json({ ok: true });
      }
      default:
        return json({ ignored: event.event });
    }
  } catch (err) {
    // A 5xx makes Razorpay retry the event later.
    console.error("razorpay-webhook", event.event, (err as Error).message);
    return json({ error: (err as Error).message }, 500);
  }
});
