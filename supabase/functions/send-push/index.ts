import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

// Announces a newly posted duty to every active professional whose credentials
// match it. Only the hospital (or one of its departments) that posted the duty
// may trigger this, each duty is announced once, and the message is written
// here, never taken from the browser.
//
// Messages are signed with LOCUM's VAPID key and encrypted per device, as the
// Web Push standard requires (Apple, Google and Mozilla reject anything else).

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { headers: { ...corsHeaders, "Content-Type": "application/json" }, status });

const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY");
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY");
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") ?? "mailto:locum.blr@gmail.com";

const formatDate = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, m - 1, day).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};
const formatTime = (t: string) => {
  if (!t) return "";
  const [h, min] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(min).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return json({ error: "Push is not configured" }, 503);
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

    const { duty_id } = await req.json();
    if (!duty_id) return json({ error: "duty_id is required" }, 400);

    const asUser = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } }
    );
    const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { data: duty, error: dutyError } = await service
      .from("locum_duties")
      .select("id, hospital_id, date, start_time, end_time, qualification, gross_pay, pay, doctor_pay, area, duty_type, booking_status")
      .eq("id", duty_id)
      .single();
    if (dutyError || !duty) return json({ error: "Duty not found" }, 404);

    // Only the posting hospital or its department may announce the duty.
    const { data: myHospital } = await asUser.rpc("my_hospital_id");
    if (!myHospital || myHospital !== duty.hospital_id) return json({ error: "Not your duty" }, 403);
    if (duty.booking_status !== "open") return json({ skipped: "duty not open" });

    // Announce each duty once.
    const { error: logError } = await service.from("duty_push_log").insert({ duty_id: duty.id });
    if (logError) return json({ skipped: "already announced" });

    const { data: targets, error: targetError } = await service.rpc("get_push_targets", { p_duty_id: duty.id });
    if (targetError) throw targetError;

    // Professionals see their 80% share only, never the posted total.
    const pay = Number(duty.doctor_pay ?? Math.round(Number(duty.gross_pay || duty.pay || 0) * 0.8)).toLocaleString("en-IN");
    const kind = duty.duty_type === "consultation" ? "consultation" : "duty";
    const payload = JSON.stringify({
      title: `New ${duty.qualification} ${kind}`,
      body: `📍 ${duty.area || "Bangalore"} · ${formatDate(duty.date)}, ${formatTime(duty.start_time)}–${formatTime(duty.end_time)} · Rs.${pay}`,
      url: "/",
      tag: `duty-${duty.id}`,
    });

    let sent = 0;
    const gone: string[] = [];
    await Promise.all((targets || []).map(async (t: { endpoint: string; subscription: webpush.PushSubscription }) => {
      try {
        await webpush.sendNotification(t.subscription, payload, { TTL: 86400, urgency: "high" });
        sent++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        // 404/410: the device unsubscribed or the app was removed.
        if (status === 404 || status === 410) gone.push(t.endpoint);
        else console.error("push failed", status, (err as Error).message);
      }
    }));

    if (gone.length) await service.from("web_push_subscriptions").delete().in("endpoint", gone);
    await service.from("duty_push_log").update({ recipients: sent }).eq("duty_id", duty.id);
    return json({ sent, removed: gone.length, targets: (targets || []).length });
  } catch (err) {
    console.error("send-push", (err as Error).message);
    return json({ error: (err as Error).message }, 500);
  }
});
