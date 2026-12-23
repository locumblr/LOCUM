import { useState } from "react";

// Apply / Applied ✓ (withdraw) button for a duty or cover request card.
export default function ApplyButton({ status, label = "Apply", confirmText, onApply, onWithdraw, onDone, onAccept, onDecline, acceptText }) {
  const [busy, setBusy] = useState(false);

  const act = async (fn, question) => {
    if (question && !window.confirm(question)) return;
    setBusy(true);
    const ok = await fn();
    setBusy(false);
    if (ok) onDone();
  };

  if (status === "applied") {
    return (
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 12 }}>
        <span style={{ flex: 1, padding: "10px 12px", borderRadius: 8, background: "#e8f5e9", color: "#2e7d32", fontWeight: 600, fontSize: 14, textAlign: "center" }}>
          ✓ Applied — waiting for the hospital
        </span>
        <button className="clear-btn" disabled={busy}
          onClick={() => act(onWithdraw, "Withdraw your application? You can apply again while the duty is open.")}>
          {busy ? "…" : "Withdraw"}
        </button>
      </div>
    );
  }
  if (status === "offered") {
    return (
      <div style={{ marginTop: 12, background: "#e8f5e9", border: "2px solid #27ae60", borderRadius: 12, padding: "12px 14px" }}>
        <div style={{ color: "#1b5e20", fontWeight: 800, fontSize: 15 }}>⏰ Last-minute duty request</div>
        <div style={{ color: "#1b5e20", fontSize: 14, lineHeight: 1.5, margin: "4px 0 10px" }}>
          The hospital has picked you. This duty starts in under 12 hours, so you can accept or decline.
        </div>
        {onAccept ? (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button disabled={busy} onClick={() => act(onAccept, acceptText)} style={{ padding: "9px 18px", borderRadius: 8, border: "none", background: "#27ae60", color: "white", fontWeight: 700, cursor: "pointer" }}>
              {busy ? "…" : "✓ Accept"}
            </button>
            <button disabled={busy} onClick={() => act(onDecline, "Decline this last-minute request? The hospital will pick someone else.")} style={{ padding: "9px 18px", borderRadius: 8, border: "1px solid #c0392b", background: "white", color: "#c0392b", fontWeight: 700, cursor: "pointer" }}>
              ✕ Decline
            </button>
          </div>
        ) : <div style={{ color: "#1b5e20", fontWeight: 700 }}>Accept or decline in My Locums.</div>}
      </div>
    );
  }
  if (status === "declined") {
    return <p style={{ color: "#888", fontSize: 13, marginTop: 12 }}>You declined the hospital's request.</p>;
  }
  if (status === "not_selected") {
    return <p style={{ color: "#888", fontSize: 13, marginTop: 12 }}>The hospital chose another applicant.</p>;
  }
  return (
    <button className="book-btn" disabled={busy} onClick={() => act(onApply, confirmText)}>
      {busy ? "Applying..." : label}
    </button>
  );
}
