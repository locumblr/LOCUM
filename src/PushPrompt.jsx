import { useEffect, useState } from "react";
import { getPushState, enablePush, pushTurnedOff } from "./push";
import "./PushPrompt.css";

// Card on the professionals' dashboards that turns on new-duty alerts. Asks only
// on a tap (required by iPhone) and explains Add to Home Screen on iPhone.
export default function PushPrompt() {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(() => sessionStorage.getItem("push-prompt-hidden") === "1" || pushTurnedOff());

  useEffect(() => { getPushState().then(setState).catch(() => setState("unsupported")); }, []);

  if (hidden || !state || state === "on" || state === "unsupported") return null;

  const hide = () => { sessionStorage.setItem("push-prompt-hidden", "1"); setHidden(true); };
  const turnOn = async () => {
    setBusy(true);
    try { setState(await enablePush()); }
    catch (err) { alert("Couldn't turn on alerts: " + err.message); }
    setBusy(false);
  };

  return (
    <div className="push-prompt" role="status">
      <div className="push-prompt-icon" aria-hidden="true">🔔</div>
      <div className="push-prompt-text">
        {state === "off" && <>
          <strong>Get alerts for new duties</strong>
          <span>We'll notify you the moment a hospital posts a duty that matches your qualifications.</span>
        </>}
        {state === "install-first" && <>
          <strong>Get duty alerts on your iPhone</strong>
          <span>Tap <b>Share</b> <span aria-hidden="true">⬆︎</span> then <b>Add to Home Screen</b>, open LOCUM from your Home Screen, and turn alerts on there.</span>
        </>}
        {state === "denied" && <>
          <strong>Duty alerts are blocked</strong>
          <span>Allow notifications for LOCUM in your phone's Settings → Notifications, then come back here.</span>
        </>}
      </div>
      <div className="push-prompt-actions">
        {state === "off" && <button className="push-prompt-on" disabled={busy} onClick={turnOn}>{busy ? "…" : "Turn on"}</button>}
        <button className="push-prompt-later" onClick={hide}>{state === "off" ? "Not now" : "OK"}</button>
      </div>
    </div>
  );
}
