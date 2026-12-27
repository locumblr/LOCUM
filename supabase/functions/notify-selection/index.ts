import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

// Tells a professional they have been selected for a duty: a push message to
// each of their devices and an email with the hospital's details. Called by the
// hospital's browser straight after select_applicant succeeds. Only the hospital
// that owns the duty may call it, only for an application that is actually
// 'selected', and only within 15 minutes of the selection (so it cannot be
// replayed to spam the professional). The message is written here.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { headers: { ...corsHeaders, "Content-Type": "application/json" }, status });

const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY");
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY");
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") ?? "mailto:locum.blr@gmail.com";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
const EMAIL_FROM = Deno.env.get("EMAIL_FROM") ?? "LOCUM <noreply@bookmylocum.com>";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const formatDate = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, m - 1, day).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "long", year: "numeric" });
};
const formatTime = (t: string) => {
  if (!t) return "";
  const [h, min] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(min).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
};
const PROVIDER_TABLE: Record<string, string> = { doctor: "doctors", nurse: "nurses", technician: "technicians" };

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const { application_id } = await req.json();
    if (!application_id) return json({ error: "application_id is required" }, 400);

    const asUser = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { data: app } = await service.from("duty_applications")
      .select("id, duty_id, provider_id, provider_type, status, updated_at").eq("id", application_id).single();
    if (!app) return json({ error: "Not found" }, 404);
    const { data: duty } = await service.from("locum_duties")
      .select("id, hospital_id, date, start_time, end_time, qualification, gross_pay, pay, doctor_pay, duty_type").eq("id", app.duty_id).single();
    if (!duty) return json({ error: "Not found" }, 404);

    const { data: myHospital } = await asUser.rpc("my_hospital_id");
    if (!myHospital || myHospital !== duty.hospital_id) return json({ error: "Not your duty" }, 403);
    if (app.status !== "selected" && app.status !== "offered") return json({ skipped: "not selected" });
    const offer = app.status === "offered";
    if (Date.now() - new Date(app.updated_at).getTime() > 15 * 60 * 1000) return json({ skipped: "too late" });

    const { data: hospital } = await service.from("hospitals")
      .select("hospital_name, address, area, phone, contact_person").eq("id", duty.hospital_id).single();
    const table = PROVIDER_TABLE[app.provider_type];
    const { data: pro } = await service.from(table).select("first_name, last_name, email").eq("id", app.provider_id).single();
    const locumsPath = `/${app.provider_type}/locums`;
    const when = `${formatDate(duty.date)}, ${formatTime(duty.start_time)}–${formatTime(duty.end_time)}`;
    const result: Record<string, unknown> = {};

    // Push to every device the professional enabled alerts on.
    if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
      webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
      const { data: subs } = await service.from("web_push_subscriptions").select("endpoint, subscription").eq("user_id", app.provider_id);
      const payload = JSON.stringify({
        title: offer ? "⏰ Last-minute duty request — accept or decline" : "✅ You're confirmed for a duty",
        body: `${duty.qualification} · ${hospital?.hospital_name ?? "Hospital"} · ${when}`,
        url: locumsPath,
        tag: `confirmed-${duty.id}`,
      });
      let sent = 0;
      const gone: string[] = [];
      await Promise.all((subs || []).map(async (s: { endpoint: string; subscription: webpush.PushSubscription }) => {
        try { await webpush.sendNotification(s.subscription, payload, { TTL: 86400, urgency: "high" }); sent++; }
        catch (err) {
          const code = (err as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) gone.push(s.endpoint);
          else console.error("push failed", code, (err as Error).message);
        }
      }));
      if (gone.length) await service.from("web_push_subscriptions").delete().in("endpoint", gone);
      result.push_sent = sent;
    }

    // Email with the hospital's details.
    if (RESEND_API_KEY && pro?.email) {
      const salutation = app.provider_type === "doctor" ? `Dr. ${pro.last_name || pro.first_name}` : pro.first_name;
      // Professionals see their 80% share only, never the posted total.
    const pay = Number(duty.doctor_pay ?? Math.round(Number(duty.gross_pay || duty.pay || 0) * 0.8)).toLocaleString("en-IN");
      const row = (k: string, v: unknown) => v ? `<tr><td style="padding:6px 12px 6px 0;color:#777">${k}</td><td style="padding:6px 0;color:#1e3a5f;font-weight:600">${esc(v)}</td></tr>` : "";
      const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:32px">
        <h1 style="color:#1e3a5f;margin:0 0 4px">LOCUM</h1>
        <h2 style="color:${offer ? "#e65100" : "#27ae60"};margin:16px 0">${offer ? "⏰ Last-minute duty request" : "✅ You're confirmed for a duty"}</h2>
        <p>Hi ${esc(salutation)},</p>
        <p>${offer
          ? "The hospital has picked you for the duty below. It starts in under 12 hours, so you're free to accept or decline. Please answer in My Locums as soon as you can; the first applicant to accept is booked."
          : "The hospital has selected you for the following duty. It is now locked in for both sides."}</p>
        <table style="border-collapse:collapse;margin:16px 0">
          ${row("Duty", duty.qualification)}${row("When", when)}${row("Pay", `Rs.${pay}`)}
          ${row("Hospital", hospital?.hospital_name)}${row("Address", hospital?.address || hospital?.area)}
          ${row("Contact person", hospital?.contact_person)}${row("Phone", hospital?.phone)}
        </table>
        ${offer ? "" : "<p>Please be on time. If something comes up, request cover from <strong>My Locums</strong> as early as possible; you remain responsible until a replacement is confirmed.</p>"}
        <p><a href="https://www.bookmylocum.com${locumsPath}" style="display:inline-block;background:#1e3a5f;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">Open My Locums</a></p>
        <p style="color:#999;font-size:12px;margin-top:32px">LOCUM · bookmylocum.com · Questions: locum.blr@gmail.com</p>
      </div>`;
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${RESEND_API_KEY}` },
        body: JSON.stringify({ from: EMAIL_FROM, reply_to: "locum.blr@gmail.com", to: [pro.email],
          subject: `${offer ? "Last-minute request" : "Confirmed"}: ${duty.qualification} duty on ${formatDate(duty.date)}`, html }),
      });
      result.email = res.ok ? "sent" : `failed ${res.status}`;
      if (!res.ok) console.error("email failed", res.status, await res.text());
    }
    return json(result);
  } catch (err) {
    console.error("notify-selection", (err as Error).message);
    return json({ error: (err as Error).message }, 500);
  }
});
