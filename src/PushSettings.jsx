import { useEffect, useState } from "react";
import { getPushState, enablePush, disablePush } from "./push";

// Profile → Account: switch new-duty alerts on or off for this phone or browser.
export default function PushSettings() {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { getPushState().then(setState).catch(() => setState("unsupported")); }, []);
  if (!state) return null;

  const toggle = async () => {
    setBusy(true);
    try { setState(state === "on" ? await disablePush() : await enablePush()); }
    catch (err) { alert("Couldn't change alerts: " + err.message); }
    setBusy(false);
  };

  const note = {
    on: "You'll get a notification when a hospital posts a duty that matches your qualifications, and when you're selected.",
    off: "Turn on to get a notification the moment a matching duty is posted.",
    denied: "Notifications for LOCUM are blocked on this device. Allow them in your phone's Settings → Notifications (or your browser's site settings), then come back here.",
    "install-first": "On iPhone, tap Share ⬆︎ then Add to Home Screen, open LOCUM from your Home Screen, and turn alerts on there.",
    unsupported: "This browser can't show notifications. You'll still get emails about your duties.",
  }[state];

  return (
    <div className="profile-form" style={{ marginBottom: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <h3 style={{ margin: 0 }}>🔔 Duty alerts on this device</h3>
        {(state === "on" || state === "off") && (
          <button type="button" onClick={toggle} disabled={busy} role="switch" aria-checked={state === "on"}
            style={{ padding: "8px 16px", borderRadius: 20, fontWeight: 600, cursor: "pointer",
              border: "1px solid " + (state === "on" ? "#1e7d4f" : "#999"),
              background: state === "on" ? "#1e7d4f" : "white", color: state === "on" ? "white" : "#333" }}>
            {busy ? "…" : state === "on" ? "On" : "Off"}
          </button>
        )}
      </div>
      <p style={{ margin: "8px 0 0", color: "#555", lineHeight: 1.5 }}>{note}</p>
    </div>
  );
}
