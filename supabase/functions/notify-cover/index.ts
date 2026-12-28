import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { pushConfigured, sendAlerts } from "../_shared/push.ts";

// Push alert to matching professionals when a booked professional asks for
// cover. Only the professional who made the request may trigger it, once, within
// 15 minutes of asking. (Earlier applicants also get an in-app notice from the
// database.) Area only, never the hospital's name.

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

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    if (!pushConfigured()) return json({ error: "Push is not configured" }, 503);

    const { cover_request_id } = await req.json();
    if (!cover_request_id) return json({ error: "cover_request_id is required" }, 400);

    const asUser = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { data: { user } } = await asUser.auth.getUser();
    if (!user) return json({ error: "Not signed in" }, 401);
    const { data: cr } = await service.from("cover_requests")
      .select("id, duty_id, requesting_doctor_id, status, created_at").eq("id", cover_request_id).single();
    if (!cr || cr.requesting_doctor_id !== user.id) return json({ error: "Not found" }, 404);
    if (cr.status !== "open") return json({ skipped: "not open" });
    if (Date.now() - new Date(cr.created_at).getTime() > 15 * 60 * 1000) return json({ skipped: "too late" });

    const { data: duty } = await service.from("locum_duties")
      .select("date, start_time, end_time, qualification, area").eq("id", cr.duty_id).single();
    const { data: targets, error } = await service.rpc("get_cover_push_targets", { p_cover_request_id: cr.id });
    if (error) throw error;

    const { sent } = await sendAlerts(service, targets || [], {
      title: `🔁 Cover needed: ${duty?.qualification ?? "duty"}`,
      body: `📍 ${duty?.area || "Bangalore"} · ${duty ? formatDate(duty.date) : ""}, ${duty?.start_time ?? ""}–${duty?.end_time ?? ""} · Accept it on your dashboard`,
      url: "/",
      tag: `cover-${cr.id}`,
    }, 43200);
    return json({ sent });
  } catch (err) {
    console.error("notify-cover", (err as Error).message);
    return json({ error: (err as Error).message }, 500);
  }
});
