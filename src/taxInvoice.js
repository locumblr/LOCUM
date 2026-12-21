// Browser side of GST tax invoices: PDF download and CSV export. The document
// itself is built in supabase/functions/_shared/taxDocument.js (also used to email it).
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import logoUrl from "./assets/aktech-logo.jpg";
import { buildTaxDocumentPdf, taxDocumentFileName, fmtDate, stateLabel } from "../supabase/functions/_shared/taxDocument.js";

export { SELLER, GST_STATES, GSTIN_PATTERN, rupees, amountInWords } from "../supabase/functions/_shared/taxDocument.js";

let logoData = null;
async function loadLogo() {
  if (logoData) return logoData;
  const blob = await (await fetch(logoUrl)).blob();
  logoData = await new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = reject;
    fr.readAsDataURL(blob);
  });
  return logoData;
}

export async function downloadTaxInvoice(inv) {
  let logo = null;
  try { logo = await loadLogo(); } catch { /* logo optional */ }
  buildTaxDocumentPdf(jsPDF, autoTable, inv, logo).save(taxDocumentFileName(inv));
}

// CSV for GST returns (GSTR-1); credit notes carry negative amounts.
export function downloadInvoicesCsv(rows, filename = "locum-tax-invoices.csv") {
  const head = ["Type", "Number", "Date", "Against invoice", "Buyer", "Buyer GSTIN", "Place of supply", "SAC",
    "Taxable value", "CGST", "SGST", "IGST", "Total", "Payment reference"];
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const amt = (p, sign) => ((sign * (p || 0)) / 100).toFixed(2);
  const lines = rows.map((r) => {
    const s = r.kind === "credit_note" ? -1 : 1;
    return [r.kind === "credit_note" ? "Credit note" : "Invoice", r.invoice_no, fmtDate(r.issued_at), r.ref_invoice_no,
      r.buyer_name, r.buyer_gstin, stateLabel(r.place_of_supply), r.sac, amt(r.taxable_paise, s), amt(r.cgst_paise, s),
      amt(r.sgst_paise, s), amt(r.igst_paise, s), amt(r.total_paise, s), r.payment_ref].map(esc).join(",");
  });
  const blob = new Blob([[head.map(esc).join(","), ...lines].join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
