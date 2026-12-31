import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { pushConfigured, sendAlerts } from "../_shared/push.ts";

// Announces a newly posted duty to every active professional whose credentials
// match it. The database calls this when a duty is inserted (trigger
// announce_new_duty); the poster's browser also asks, as a fallback. Either
// way only a duty posted in the last hour is announced, each duty only once,
// and the message is written here from the database, never taken from the caller.
//
// Browsers get Web Push (signed with LOCUM's VAPID key); the LOCUM app gets
// Firebase Cloud Messaging. See _shared/push.ts.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { headers: { ...corsHeaders, "Content-Type": "application/json" }, status });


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
    if (!pushConfigured()) return json({ error: "Push is not configured" }, 503);

    const { duty_id } = await req.json();
    if (!duty_id) return json({ error: "duty_id is required" }, 400);

    const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { data: duty, error: dutyError } = await service
      .from("locum_duties")
      .select("id, hospital_id, date, start_time, end_time, qualification, gross_pay, pay, doctor_pay, area, duty_type, booking_status, created_at")
      .eq("id", duty_id)
      .single();
    if (dutyError || !duty) return json({ error: "Duty not found" }, 404);

    if (duty.booking_status !== "open") return json({ skipped: "duty not open" });
    // created_at is stored without a time zone, in UTC.
    if (Date.now() - new Date(String(duty.created_at).replace(" ", "T") + "Z").getTime() > 60 * 60 * 1000) {
      return json({ skipped: "not a new duty" });
    }

    // Announce each duty once.
    const { error: logError } = await service.from("duty_push_log").insert({ duty_id: duty.id });
    if (logError) return json({ skipped: "already announced" });

    const { data: targets, error: targetError } = await service.rpc("get_push_targets", { p_duty_id: duty.id });
    if (targetError) throw targetError;

    // Professionals see their 80% share only, never the posted total.
    const pay = Number(duty.doctor_pay ?? Math.round(Number(duty.gross_pay || duty.pay || 0) * 0.8)).toLocaleString("en-IN");
    const kind = duty.duty_type === "consultation" ? "consultation" : "duty";
    const { sent, removed } = await sendAlerts(service, targets || [], {
      title: `New ${duty.qualification} ${kind}`,
      body: `📍 ${duty.area || "Bangalore"} · ${formatDate(duty.date)}, ${formatTime(duty.start_time)}–${formatTime(duty.end_time)} · Rs.${pay}`,
      url: "/",
      tag: `duty-${duty.id}`,
    });

    await service.from("duty_push_log").update({ recipients: sent }).eq("duty_id", duty.id);
    return json({ sent, removed, targets: (targets || []).length });
  } catch (err) {
    console.error("send-push", (err as Error).message);
    return json({ error: (err as Error).message }, 500);
  }
});
