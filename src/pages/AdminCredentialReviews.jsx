import { useState } from "react";
import { supabase } from "../supabaseClient";
import { sendEmail } from "../sendEmail";

// Admin screening of professionals' certificates, at the admin's own pace.
// Has no effect on whether an account is active. Anyone who changes a degree,
// registration detail or certificate is moved back to "To review" by the database.

const LISTS = [
  { key: "pending", label: "To review" },
  { key: "update_requested", label: "Update requested" },
  { key: "reviewed", label: "Reviewed" },
];

const TYPE_LABEL = { doctor: "Doctor", nurse: "Nurse", technician: "Technician" };

const viewDocument = async (path) => {
  const { data, error } = await supabase.storage.from("documents").createSignedUrl(path, 60);
  if (error) { alert("Could not open the document: " + error.message); return; }
  window.open(data.signedUrl, "_blank");
};

const formatDate = (iso) => iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";

// [{label, path}] for the main registration document and each added degree.
const documentsOf = (p) => [
  ...(p.document_url ? [{ label: `${p.qualification || "Main qualification"} (registration document)`, path: p.document_url }] : []),
  ...(p.additional_qualifications || []).map((entry) => {
    const [degree, path] = entry.split("||");
    return { label: degree, path };
  }).filter((d) => d.path),
];

function AdminCredentialReviews({ doctors, nurses, technicians, onChanged }) {
  const [list, setList] = useState("pending");
  const [replyFor, setReplyFor] = useState(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(null);

  const everyone = [
    ...doctors.map((p) => ({ ...p, type: "doctor", regNo: p.nmc_registration_number, council: p.state_medical_council })),
    ...nurses.map((p) => ({ ...p, type: "nurse", regNo: p.registration_number, council: p.state_nursing_council })),
    ...technicians.map((p) => ({ ...p, type: "technician", regNo: p.registration_number, council: null })),
  ];
  const count = (key) => everyone.filter((p) => (p.credential_review_status || "pending") === key).length;
  const shown = everyone
    .filter((p) => (p.credential_review_status || "pending") === list)
    .sort((a, b) => list === "reviewed"
      ? new Date(b.credential_reviewed_at || 0) - new Date(a.credential_reviewed_at || 0)
      : new Date(b.credentials_updated_at || b.created_at || 0) - new Date(a.credentials_updated_at || a.created_at || 0));

  const act = async (p, action, note = null) => {
    setBusy(p.id);
    const { error } = await supabase.rpc("set_credential_review", {
      p_type: p.type, p_id: p.id, p_action: action, p_note: note,
    });
    setBusy(null);
    if (error) { alert(error.message); return false; }
    await onChanged();
    return true;
  };

  const sendReply = async (p) => {
    const note = reply.trim();
    if (note.length < 5) { alert("Write a message saying what needs updating."); return; }
    if (!(await act(p, "update_requested", note))) return;
    if (p.email) {
      await sendEmail({
        to: p.email,
        subject: "Please update your documents | LOCUM",
        html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;">
          <h2 style="color:#1e3a5f;">Document update needed</h2>
          <p>Hello ${p.type === "doctor" ? "Dr. " : ""}${p.first_name || ""},</p>
          <p>We reviewed the credentials on your LOCUM profile and need an update:</p>
          <p style="background:#fff8e1;padding:12px 16px;border-radius:8px;">${note.replace(/</g, "&lt;")}</p>
          <p>Please sign in at <a href="https://bookmylocum.com/login">bookmylocum.com</a> and upload the new document from <strong>My Profile → Qualification</strong>.</p>
          <p>Your account stays active in the meantime.</p>
          <p style="color:#888;font-size:12px;">LOCUM · bookmylocum.com · locum.blr@gmail.com</p>
        </div>`,
      });
    }
    setReplyFor(null);
    setReply("");
  };

  const pill = (active) => ({
    padding: "6px 14px", borderRadius: 20, border: "1px solid #ccd", cursor: "pointer",
    background: active ? "#1e3a5f" : "white", color: active ? "white" : "#555",
  });
  const smallBtn = { padding: "4px 10px", borderRadius: 6, border: "none", background: "#e3f2fd", color: "#1565c0", cursor: "pointer", fontSize: 12 };

  return (
    <div>
      <p style={{ color: "#666", fontSize: 13, margin: "0 0 12px" }}>
        Review certificates at your own pace. This doesn't affect whether an account is active.
        Anyone who changes a degree or uploads a new document comes back to "To review".
      </p>
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {LISTS.map((l) => (
          <button key={l.key} onClick={() => setList(l.key)} style={pill(list === l.key)}>
            {l.label} ({count(l.key)})
          </button>
        ))}
      </div>

      {shown.length === 0 ? <p style={{ color: "#888" }}>Nobody here.</p> : shown.map((p) => {
        const docs = documentsOf(p);
        const updatedSinceReview = list === "pending" && p.credential_reviewed_at;
        return (
          <div key={`${p.type}-${p.id}`} style={{ background: "white", borderRadius: 10, padding: 16, marginBottom: 12, boxShadow: "0 2px 8px rgba(0,0,0,0.06)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <div>
                <strong style={{ color: "#1e3a5f" }}>{p.type === "doctor" ? "Dr. " : ""}{p.first_name} {p.last_name}</strong>
                <span style={{ marginLeft: 8, fontSize: 12, background: "#eef2f7", padding: "2px 8px", borderRadius: 10 }}>{TYPE_LABEL[p.type]}</span>
                {p.flagged && <span style={{ marginLeft: 8, fontSize: 12, color: "#c62828" }}>⚑ Flagged</span>}
                {updatedSinceReview && <span style={{ marginLeft: 8, fontSize: 12, background: "#fff3e0", color: "#e65100", padding: "2px 8px", borderRadius: 10 }}>Updated since last review</span>}
              </div>
              <span style={{ fontSize: 12, color: "#888" }}>
                {list === "reviewed" ? `Reviewed ${formatDate(p.credential_reviewed_at)}` : `Documents updated ${formatDate(p.credentials_updated_at || p.created_at)}`}
              </span>
            </div>
            <p style={{ margin: "6px 0", fontSize: 13, color: "#555" }}>
              {p.email} · {p.phone} · {p.experience ?? 0} yrs
            </p>
            <p style={{ margin: "4px 0", fontSize: 13 }}>
              🪪 {p.regNo || "No registration number"}{p.council ? `, ${p.council}` : ""}
              {p.type === "doctor" && (
                <a href="https://www.nmc.org.in/information-desk/indian-medical-register/" target="_blank" rel="noreferrer" style={{ marginLeft: 8, fontSize: 12 }}>Check NMC register ↗</a>
              )}
            </p>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "8px 0" }}>
              {docs.length === 0 ? <span style={{ fontSize: 12, color: "#c62828" }}>No documents uploaded</span> :
                docs.map((d) => <button key={d.path} style={smallBtn} onClick={() => viewDocument(d.path)}>📄 {d.label}</button>)}
            </div>

            {list === "update_requested" && p.credential_review_note && (
              <p style={{ margin: "6px 0", fontSize: 13, background: "#fff8e1", padding: "6px 10px", borderRadius: 6 }}>
                <strong>You asked ({formatDate(p.credential_reviewed_at)}):</strong> {p.credential_review_note}
              </p>
            )}

            {replyFor === p.id ? (
              <div style={{ marginTop: 8 }}>
                <textarea rows={3} autoFocus value={reply} onChange={(e) => setReply(e.target.value)}
                  placeholder="What needs updating? e.g. The degree certificate is blurry; please upload a clear scan."
                  style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #ccd", fontFamily: "inherit" }} />
                <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                  <button className="reject-btn" disabled={busy === p.id} onClick={() => sendReply(p)}>Send request</button>
                  <button className="view-btn" onClick={() => { setReplyFor(null); setReply(""); }}>Cancel</button>
                </div>
                <p style={{ fontSize: 12, color: "#888", margin: "4px 0 0" }}>They get this by email and in the app.</p>
              </div>
            ) : (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                {list !== "reviewed" && (
                  <button className="approve-btn" disabled={busy === p.id} onClick={() => act(p, "reviewed")}>Mark reviewed</button>
                )}
                <button className="reject-btn" disabled={busy === p.id} onClick={() => { setReplyFor(p.id); setReply(""); }}>
                  {list === "update_requested" ? "Send another request" : "Request update"}
                </button>
                {list !== "pending" && (
                  <button className="view-btn" disabled={busy === p.id} onClick={() => act(p, "pending")}>Move back to review</button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default AdminCredentialReviews;
