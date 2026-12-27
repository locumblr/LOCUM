import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
    status,
  });

export const serviceClient = () =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

export const hmacHex = async (secret: string, message: string) => {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
};

// Constant-time comparison so a signature can't be guessed byte by byte.
export const safeEqual = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

export const razorpay = async (path: string, body?: unknown) => {
  const keyId = Deno.env.get("RAZORPAY_KEY_ID");
  const keySecret = Deno.env.get("RAZORPAY_KEY_SECRET");
  if (!keyId || !keySecret) throw new Error("Razorpay keys are not configured.");
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Basic " + btoa(`${keyId}:${keySecret}`),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.description || `Razorpay error ${res.status}`);
  return data;
};

type PaymentRow = { id: string; duty_id: string; amount_paise: number; credit_paise: number; razorpay_payment_id: string };

// Refunds the Razorpay part of one duty_payments row (any part paid from LOCUM
// credit is returned as credit by the database) through Razorpay, if it is due
// one and nobody else is already doing it. Never throws: failures are recorded
// on the row (and admins notified) so they can be retried.
export const refundPayment = async (service: SupabaseClient, paymentRowId: string, reason: string) => {
  const { data: claimed, error } = await service.rpc("begin_refund", { p_payment_id: paymentRowId });
  if (error) throw error;
  const pay = (claimed as PaymentRow[] | null)?.[0];
  if (!pay) return { started: false };

  const amount = pay.amount_paise - (pay.credit_paise || 0);
  try {
    const refund = await razorpay(`/payments/${pay.razorpay_payment_id}/refund`, {
      amount,
      speed: "normal",
      notes: { duty_id: pay.duty_id, reason: reason.slice(0, 250) },
      receipt: `refund_${pay.id}`.slice(0, 40),
    });
    const status = refund.status === "processed" ? "processed" : refund.status === "failed" ? "failed" : "requested";
    await service.rpc("record_refund", { p_payment_id: pay.id, p_refund_id: refund.id, p_status: status, p_error: null });
    return { started: true, refund_id: refund.id, status, amount_paise: amount };
  } catch (err) {
    const message = (err as Error).message;
    await service.rpc("record_refund", { p_payment_id: pay.id, p_refund_id: null, p_status: "failed", p_error: message });
    return { started: true, status: "failed", error: message };
  }
};

// Applies a captured Razorpay payment to its order. Shared by verify-payment
// (browser returns from Checkout) and razorpay-webhook (Razorpay tells us directly).
// Before recording, confirm with Razorpay that the payment belongs to this order,
// is for the full amount, and is captured (capturing it if it is only authorized,
// since Razorpay returns uncaptured payments to the customer after a few days).
export const applyPayment = async (service: SupabaseClient, orderId: string, paymentId: string) => {
  const { data: order, error: orderError } = await service
    .from("duty_payments")
    .select("amount_paise, credit_paise")
    .eq("razorpay_order_id", orderId)
    .maybeSingle();
  if (orderError) throw orderError;
  if (!order) throw new Error(`Unknown order ${orderId}`);

  let payment = await razorpay(`/payments/${paymentId}`);
  if (payment.order_id !== orderId) throw new Error("Payment does not belong to this order.");
  if (payment.amount !== order.amount_paise - (order.credit_paise || 0) || payment.currency !== "INR") {
    throw new Error("Payment amount does not match the platform fee.");
  }
  if (payment.status === "authorized") {
    payment = await razorpay(`/payments/${paymentId}/capture`, { amount: payment.amount, currency: "INR" });
  }
  if (payment.status !== "captured" && payment.status !== "refunded") {
    throw new Error(`Payment is ${payment.status}, not captured.`);
  }

  const { data: pay, error } = await service.rpc("record_duty_payment", {
    p_order_id: orderId,
    p_payment_id: paymentId,
  });
  if (error) throw error;
  if (pay?.status === "void") {
    await refundPayment(service, pay.id, "Duty already paid for or closed");
  }
  return pay;
};

// Emails any newly issued tax invoice / credit note (see email-tax-documents).
// Never throws: a failed email must not fail the payment, and the next call retries it.
export const sendTaxDocuments = async () => {
  try {
    await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/email-tax-documents`, {
      method: "POST",
      headers: { Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`, "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    console.error("sendTaxDocuments", (err as Error).message);
  }
};
