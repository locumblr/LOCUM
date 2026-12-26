import { useEffect, useMemo, useState } from "react";
import { supabase } from "../supabaseClient";
import { downloadTaxInvoice, downloadInvoicesCsv, rupees } from "../taxInvoice";

// All GST invoices and credit notes, filterable by month, with a CSV for GST returns.
export default function AdminTaxInvoices() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));

  useEffect(() => {
    (async () => {
      setLoading(true);
      const { data, error } = await supabase.from("tax_invoices").select("*").order("issued_at", { ascending: false });
      if (error) alert("Could not load invoices: " + error.message);
      setRows(data || []);
      setLoading(false);
    })();
  }, []);

  const istMonth = (ts) => new Date(new Date(ts).getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 7);
  const shown = useMemo(() => (month ? rows.filter((r) => istMonth(r.issued_at) === month) : rows), [rows, month]);
  const totals = useMemo(() => shown.reduce((t, r) => {
    const s = r.kind === "credit_note" ? -1 : 1;
    t.taxable += s * r.taxable_paise; t.gst += s * (r.cgst_paise + r.sgst_paise + r.igst_paise); t.total += s * r.total_paise;
    return t;
  }, { taxable: 0, gst: 0, total: 0 }), [shown]);

  return (
    <div>
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 16 }}>
        <label style={{ fontSize: 14, color: "#555" }}>
          Month&nbsp;
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        </label>
        <button onClick={() => setMonth("")} style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid #ccc", background: "white", color: "#1e3a5f", fontWeight: 600, cursor: "pointer" }}>Show all months</button>
        <button onClick={() => downloadInvoicesCsv(shown, `locum-gst-${month || "all"}.csv`)} disabled={!shown.length}
          style={{ padding: "8px 16px", borderRadius: 8, border: "none", background: "#1e3a5f", color: "white", cursor: "pointer", fontWeight: 600 }}>
          ⬇ Download CSV (GST return)
        </button>
      </div>

      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 20 }}>
        {[["Taxable value", totals.taxable], ["GST collected", totals.gst], ["Total (incl. GST)", totals.total]].map(([k, v]) => (
          <div key={k} style={{ background: "white", borderRadius: 10, padding: "12px 18px", boxShadow: "0 2px 8px rgba(0,0,0,0.06)" }}>
            <div style={{ fontSize: 12, color: "#888" }}>{k}</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: "#1e3a5f" }}>{rupees(v)}</div>
          </div>
        ))}
      </div>

      {loading ? <p>Loading…</p> : shown.length === 0 ? <p style={{ color: "#888" }}>No invoices for this period.</p> : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14, background: "white" }}>
            <thead>
              <tr style={{ background: "#f0f4f8", textAlign: "left" }}>
                {["Number", "Date", "Hospital", "GSTIN", "Taxable", "GST", "Total", ""].map((h) => <th key={h} style={{ padding: 10 }}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const cn = r.kind === "credit_note";
                return (
                  <tr key={r.id} style={{ borderTop: "1px solid #eee" }}>
                    <td style={{ padding: 10, fontWeight: 600, color: cn ? "#e67e22" : "#1e3a5f" }}>
                      {r.invoice_no}{cn && <div style={{ fontSize: 11, fontWeight: 400, color: "#888" }}>against {r.ref_invoice_no}</div>}
                    </td>
                    <td style={{ padding: 10 }}>{new Date(r.issued_at).toLocaleDateString("en-IN")}</td>
                    <td style={{ padding: 10 }}>{r.buyer_name}</td>
                    <td style={{ padding: 10 }}>{r.buyer_gstin || "—"}</td>
                    <td style={{ padding: 10 }}>{cn ? "− " : ""}{rupees(r.taxable_paise)}</td>
                    <td style={{ padding: 10 }}>{cn ? "− " : ""}{rupees(r.cgst_paise + r.sgst_paise + r.igst_paise)}</td>
                    <td style={{ padding: 10, fontWeight: 600 }}>{cn ? "− " : ""}{rupees(r.total_paise)}</td>
                    <td style={{ padding: 10 }}>
                      <button onClick={() => downloadTaxInvoice(r)} style={{ padding: "4px 10px", background: "#e3f2fd", color: "#1565c0", border: "none", borderRadius: 6, cursor: "pointer" }}>PDF</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
