import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { encode as base64 } from "https://deno.land/std@0.168.0/encoding/base64.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { jsPDF } from "npm:jspdf@4.2.1";
import { autoTable } from "npm:jspdf-autotable@5.0.7";
import { buildTaxDocumentPdf, taxDocumentFileName, rupees, fmtDate } from "../_shared/taxDocument.js";
import { AKTECH_LOGO } from "../_shared/aktechLogo.js";

// Emails every tax invoice / credit note that hasn't been sent yet to the
// hospital it was issued to, with the PDF attached. Safe to call any number of
// times: each document is claimed (emailed_at set) before sending, so it goes
// out once. Called by verify-payment, razorpay-webhook and issue-refund right
// after a payment or refund is recorded, and by the browser after paying with
// credit or approving a refund review.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { headers: { ...corsHeaders, "Content-Type": "application/json" }, status });

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
const EMAIL_FROM = Deno.env.get("EMAIL_FROM") ?? "LOCUM <noreply@bookmylocum.com>";
const MAX_ATTEMPTS = 5;

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const dutyDate = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, m - 1, day).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "long", year: "numeric" });
};

// deno-lint-ignore no-explicit-any
function emailHtml(inv: any, hospitalName: string, duty: any) {
  const isCN = inv.kind === "credit_note";
  const dutyLine = duty ? `${esc(duty.qualification)} duty on ${esc(dutyDate(duty.date))}` : "your LOCUM duty";
  const intro = isCN
    ? `We've issued a credit note against invoice <strong>${esc(inv.ref_invoice_no)}</strong> for ${dutyLine}${inv.reason ? ` (${esc(inv.reason)})` : ""}.`
    : `Thank you for your payment. Here is the GST tax invoice for the LOCUM platform fee for ${dutyLine}.`;
  return `
  <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1e293b">
    <h2 style="color:#0a1b3a;margin-bottom:4px">${isCN ? "Credit note" : "Tax invoice"} ${esc(inv.invoice_no)}</h2>
    <p>Dear ${esc(hospitalName)},</p>
    <p>${intro}</p>
    <table style="border-collapse:collapse;width:100%;margin:16px 0;font-size:14px">
      <tr><td style="padding:6px 0;color:#64748b">${isCN ? "Credit note" : "Invoice"} no.</td><td style="text-align:right">${esc(inv.invoice_no)}</td></tr>
      <tr><td style="padding:6px 0;color:#64748b">Date</td><td style="text-align:right">${esc(fmtDate(inv.issued_at))}</td></tr>
      <tr><td style="padding:6px 0;color:#64748b">Taxable value</td><td style="text-align:right">${rupees(inv.taxable_paise)}</td></tr>
      <tr><td style="padding:6px 0;color:#64748b">GST</td><td style="text-align:right">${rupees(inv.cgst_paise + inv.sgst_paise + inv.igst_paise)}</td></tr>
      <tr><td style="padding:6px 0;font-weight:bold">${isCN ? "Total credited" : "Total paid"}</td><td style="text-align:right;font-weight:bold">${rupees(inv.total_paise)}</td></tr>
    </table>
    <p>The ${isCN ? "credit note" : "invoice"} is attached as a PDF. You can also download it any time from <a href="https://bookmylocum.com/hospital/profile">Profile → Payments</a> on LOCUM.</p>
    <p style="color:#64748b;font-size:13px">To have your GSTIN on future invoices, add it in Profile before paying. Questions? Reply to this email.</p>
    <p style="color:#94a3b8;font-size:12px">LOCUM · bookmylocum.com · operated by A K Tech</p>
  </div>`;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (!RESEND_API_KEY) return json({ error: "Email is not configured" }, 503);
  const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const { data: pending, error } = await service.from("tax_invoices")
    .select("*").is("emailed_at", null).lt("email_attempts", MAX_ATTEMPTS)
    .order("issued_at").limit(20);
  if (error) return json({ error: error.message }, 500);

  const results: Record<string, string> = {};
  for (const inv of pending || []) {
    // Claim it first so a concurrent call doesn't send it twice.
    const { data: claimed } = await service.from("tax_invoices")
      .update({ emailed_at: new Date().toISOString(), email_attempts: inv.email_attempts + 1 })
      .eq("id", inv.id).is("emailed_at", null).select("id");
    if (!claimed?.length) continue;

    try {
      const { data: hospital } = await service.from("hospitals").select("hospital_name, email").eq("id", inv.hospital_id).single();
      if (!hospital?.email) throw new Error("Hospital has no email address");
      const { data: duty } = inv.duty_id
        ? await service.from("locum_duties").select("qualification, date").eq("id", inv.duty_id).single()
        : { data: null };

      const pdf = buildTaxDocumentPdf(jsPDF, autoTable, inv, AKTECH_LOGO);
      const isCN = inv.kind === "credit_note";
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { "Authorization": `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: EMAIL_FROM,
          to: [hospital.email],
          reply_to: "locum.blr@gmail.com",
          subject: `LOCUM ${isCN ? "credit note" : "tax invoice"} ${inv.invoice_no}`,
          html: emailHtml(inv, hospital.hospital_name || inv.buyer_name, duty),
          attachments: [{ filename: taxDocumentFileName(inv), content: base64(new Uint8Array(pdf.output("arraybuffer"))) }],
        }),
      });
      if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
      await service.from("tax_invoices").update({ email_error: null }).eq("id", inv.id);
      results[inv.invoice_no] = "sent";
    } catch (err) {
      const msg = (err as Error).message;
      console.error("email-tax-documents", inv.invoice_no, msg);
      // Release it so the next call retries (up to MAX_ATTEMPTS).
      await service.from("tax_invoices").update({ emailed_at: null, email_error: msg }).eq("id", inv.id);
      results[inv.invoice_no] = `failed: ${msg}`;
    }
  }
  return json({ ok: true, results });
});
