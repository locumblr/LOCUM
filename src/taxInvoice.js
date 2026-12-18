// GST tax invoices / credit notes for LOCUM platform fees (rows of public.tax_invoices).
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import logoUrl from "./assets/aktech-logo.jpg";

export const SELLER = {
  name: "A K Tech",
  brand: "LOCUM · bookmylocum.com",
  gstin: "29AYJPJ3605R2ZR",
  address: ["15, 2nd Cross Road, Rustam Bagh", "Bengaluru 560017, Karnataka"],
  stateCode: "29",
  email: "locum.blr@gmail.com",
};

export const GST_STATES = {
  "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand",
  "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim",
  "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya",
  "18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh",
  "24": "Gujarat", "26": "Dadra & Nagar Haveli and Daman & Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa",
  "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman & Nicobar Islands",
  "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
};

export const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const rupees = (paise) =>
  `Rs. ${((paise || 0) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const stateLabel = (code) => `${GST_STATES[code] || "—"} (${code})`;
const fmtDate = (ts) => new Date(ts).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve",
  "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const twoDigits = (n) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? " " + ONES[n % 10] : ""}`);
const threeDigits = (n) => {
  const h = Math.floor(n / 100), r = n % 100;
  return [h ? `${ONES[h]} Hundred` : "", r ? twoDigits(r) : ""].filter(Boolean).join(" ");
};
function numberToWords(n) {
  if (n === 0) return "Zero";
  const parts = [];
  const crore = Math.floor(n / 10000000); n %= 10000000;
  const lakh = Math.floor(n / 100000); n %= 100000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  if (crore) parts.push(`${numberToWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (n) parts.push(threeDigits(n));
  return parts.join(" ");
}
export const amountInWords = (paise) => {
  const r = Math.floor(paise / 100), p = paise % 100;
  return `Rupees ${numberToWords(r)}${p ? ` and ${twoDigits(p)} Paise` : ""} Only`;
};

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
  const isCN = inv.kind === "credit_note";
  const doc = new jsPDF();
  const W = doc.internal.pageSize.getWidth();
  const navy = [10, 27, 58];

  try { doc.addImage(await loadLogo(), "JPEG", 14, 10, 34, 34); } catch { /* logo optional */ }

  doc.setTextColor(...navy);
  doc.setFont("helvetica", "bold"); doc.setFontSize(18);
  doc.text(isCN ? "CREDIT NOTE" : "TAX INVOICE", W - 14, 20, { align: "right" });
  doc.setFont("helvetica", "normal"); doc.setFontSize(10);
  doc.text(isCN ? "(Under Section 34 of the CGST Act)" : "Original for Recipient", W - 14, 26, { align: "right" });
  doc.text(`${isCN ? "Credit Note" : "Invoice"} No: ${inv.invoice_no}`, W - 14, 34, { align: "right" });
  doc.text(`Date: ${fmtDate(inv.issued_at)}`, W - 14, 40, { align: "right" });
  if (isCN && inv.ref_invoice_no) doc.text(`Against Invoice: ${inv.ref_invoice_no}`, W - 14, 46, { align: "right" });

  doc.setDrawColor(...navy); doc.setLineWidth(0.5); doc.line(14, 52, W - 14, 52);

  // Supplier / recipient blocks
  const col2 = W / 2 + 4;
  doc.setFontSize(9); doc.setTextColor(110);
  doc.text("SUPPLIER", 14, 60); doc.text("BILLED TO", col2, 60);
  doc.setTextColor(20); doc.setFontSize(11); doc.setFont("helvetica", "bold");
  doc.text(SELLER.name, 14, 67);
  doc.text(doc.splitTextToSize(inv.buyer_name, W / 2 - 18), col2, 67);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9.5);
  const left = [SELLER.brand, ...SELLER.address, `GSTIN: ${SELLER.gstin}`, `State: ${stateLabel(SELLER.stateCode)}`, SELLER.email];
  left.forEach((t, i) => doc.text(t, 14, 73 + i * 5));
  const addr = inv.buyer_address ? doc.splitTextToSize(inv.buyer_address, W / 2 - 18).slice(0, 3) : [];
  const right = [...addr, `GSTIN: ${inv.buyer_gstin || "Unregistered"}`, `Place of supply: ${stateLabel(inv.place_of_supply)}`];
  right.forEach((t, i) => doc.text(t, col2, 73 + i * 5));

  const intra = inv.igst_paise === 0;
  autoTable(doc, {
    startY: 106,
    head: [["#", "Description", "SAC", "Taxable value"]],
    body: [["1", inv.description, inv.sac, rupees(inv.taxable_paise)]],
    theme: "grid",
    headStyles: { fillColor: navy, textColor: 255 },
    styles: { fontSize: 9.5, cellPadding: 3 },
    columnStyles: { 0: { cellWidth: 10 }, 2: { cellWidth: 22 }, 3: { cellWidth: 38, halign: "right" } },
  });

  const taxRows = intra
    ? [["CGST @ 9%", rupees(inv.cgst_paise)], ["SGST @ 9%", rupees(inv.sgst_paise)]]
    : [["IGST @ 18%", rupees(inv.igst_paise)]];
  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 2,
    body: [["Taxable value", rupees(inv.taxable_paise)], ...taxRows, [isCN ? "Total credited" : "Total (incl. GST)", rupees(inv.total_paise)]],
    theme: "plain",
    margin: { left: W - 14 - 90 },
    tableWidth: 90,
    styles: { fontSize: 10, cellPadding: 2 },
    columnStyles: { 1: { halign: "right" } },
    didParseCell: (c) => { if (c.row.index === taxRows.length + 1) { c.cell.styles.fontStyle = "bold"; c.cell.styles.textColor = navy; } },
  });

  let y = doc.lastAutoTable.finalY + 8;
  doc.setFontSize(9.5); doc.setTextColor(20);
  doc.text(`Amount in words: ${amountInWords(inv.total_paise)}`, 14, y); y += 6;
  if (inv.payment_ref) { doc.text(`Payment reference: ${inv.payment_ref === "credit" ? "Paid from LOCUM credit" : inv.payment_ref}`, 14, y); y += 6; }
  if (isCN && inv.reason) { doc.text(`Reason: ${inv.reason}`, 14, y); y += 6; }
  doc.text("Whether tax is payable on reverse charge: No", 14, y); y += 12;

  doc.setFont("helvetica", "bold"); doc.text(`For ${SELLER.name}`, W - 14, y, { align: "right" });
  doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(110);
  doc.text("Authorised signatory", W - 14, y + 12, { align: "right" });
  doc.text("This is a computer-generated document and does not require a physical signature.", W / 2, 285, { align: "center" });

  doc.save(`${inv.invoice_no.replace(/\//g, "-")}.pdf`);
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
