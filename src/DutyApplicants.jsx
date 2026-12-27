import { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";
import { payPlatformFee } from "./payments";

// Shown on each duty card for hospitals and departments. Applicants stay
// anonymous until the platform fee is paid; contact details appear only for the
// professional the hospital selects.

const box = { marginTop: 12, borderRadius: 8, padding: "12px 14px", fontSize: 13 };
const btn = { padding: "9px 16px", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 13, fontWeight: 600 };
const primaryBtn = { ...btn, background: "#1e3a5f", color: "white" };
const softBtn = { ...btn, background: "#e3f2fd", color: "#1565c0" };

const formatDeadline = (ts) =>
  ts ? new Date(ts).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";

// The 12-hour rule: a pick made before (start − 12h) is binding; after that the
// professional may accept or decline.
export const dutyStart = (d) => new Date(`${d.date}T${(d.start_time || "00:00").slice(0, 5)}:00+05:30`);
// End of the duty; an end time at or before the start means it runs past midnight.
export const dutyEnd = (d) => {
  const end = new Date(`${d.date}T${(d.end_time || "23:59").slice(0, 5)}:00+05:30`);
  return end <= dutyStart(d) ? new Date(end.getTime() + 24 * 3600 * 1000) : end;
};
export const pickBy = (d) => new Date(dutyStart(d).getTime() - 12 * 3600 * 1000);
export const timeLeft = (until) => {
  const ms = until - Date.now();
  if (ms <= 0) return null;
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
  return h >= 48 ? `${Math.floor(h / 24)} days` : h > 0 ? `${h}h ${m}m` : `${m}m`;
};

const viewDocument = async (path) => {
  const { data, error } = await supabase.storage.from("documents").createSignedUrl(path, 60);
  if (error) { alert("Could not open the certificate: " + error.message); return; }
  window.open(data.signedUrl, "_blank");
};

function ApplicantRow({ a, actionLabel, onAction, busy }) {
  const unlocked = a.first_name != null;
  const extra = (a.qualifications || []).filter(q => q !== a.qualification);
  return (
    <div style={{ background: "white", border: "1px solid #e3e8ef", borderRadius: 8, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <strong style={{ color: "#1e3a5f" }}>
          {unlocked
            ? `${a.provider_type === "doctor" ? "Dr. " : ""}${a.first_name} ${a.last_name}`
            : `Applicant · ${a.provider_type}`}
        </strong>
        {a.status === "selected" && <span style={{ color: "#2e7d32", fontWeight: 700 }}>✅ Selected</span>}
        {a.status === "offered" && <span style={{ color: "#e67e22", fontWeight: 700 }}>⏳ Request sent — waiting for their answer</span>}
        {a.status === "declined" && <span style={{ color: "#c0392b", fontWeight: 700 }}>❌ Declined your request</span>}
      </div>
      <span>🎓 {a.qualification}{extra.length > 0 ? ` (+ ${extra.join(", ")})` : ""}</span>
      <span style={{ color: "#555" }}>
        {a.experience ?? 0} yrs experience · {a.duties_completed} LOCUM {a.duties_completed === 1 ? "duty" : "duties"}
        {a.duties_completed > 0 ? ` (${a.satisfactory_reviews} rated satisfactory)` : ""}
      </span>
      {a.worked_with_you_before && <span style={{ color: "#1565c0" }}>★ Has worked at your hospital before</span>}
      {a.flagged && <span style={{ color: "#c62828" }}>⚠️ Has a flag from a previous duty</span>}
      {unlocked && <>
        <span>🪪 Reg. no. {a.registration_number || "—"}{a.registration_council ? `, ${a.registration_council}` : ""}</span>
        {a.phone && <span>📞 {a.phone}  ✉️ {a.email}</span>}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
          {(a.certificate_paths || []).map((path, i) => (
            <button key={path} style={softBtn} onClick={() => viewDocument(path)}>📄 Certificate {i + 1}</button>
          ))}
          {a.provider_type === "doctor" && (
            <a href="https://www.nmc.org.in/information-desk/indian-medical-register/" target="_blank" rel="noreferrer"
              style={{ ...softBtn, textDecoration: "none" }}>Check NMC register ↗</a>
          )}
          {onAction && a.status === "applied" && (
            <button style={primaryBtn} disabled={busy} onClick={() => onAction(a)}>{busy ? "…" : actionLabel}</button>
          )}
        </div>
      </>}
    </div>
  );
}

function DutyApplicants({ duty, overview, cover, payer, canPay = true, onChange }) {
  const [applicants, setApplicants] = useState(null);
  const [coverApplicants, setCoverApplicants] = useState(null);
  const [booked, setBooked] = useState(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [credit, setCredit] = useState(0);
  const [claiming, setClaiming] = useState(false);
  const [reasons, setReasons] = useState({});

  const [, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick(x => x + 1), 30000); return () => clearInterval(t); }, []);
  const cutoff = pickBy(duty);
  const binding = Date.now() < cutoff.getTime();
  const cutoffText = formatDeadline(cutoff);
  const left = timeLeft(cutoff);

  const count = overview?.applicants || 0;
  const paid = !!overview?.paid;
  const isOpen = duty.booking_status === "open";
  const isConfirmed = duty.booking_status === "confirmed";
  const isExpired = duty.booking_status === "expired";
  const [expiredApplicants, setExpiredApplicants] = useState(null);

  useEffect(() => {
    if (!isExpired || paid) return;
    supabase.rpc("get_duty_applicants", { p_duty_id: duty.id })
      .then(({ data }) => setExpiredApplicants((data || []).length));
  }, [duty.id, isExpired, paid]);

  const [earlierApplicants, setEarlierApplicants] = useState(null);
  useEffect(() => {
    if (!isConfirmed || !cover) return;
    supabase.rpc("get_duty_applicants", { p_duty_id: duty.id })
      .then(({ data }) => setEarlierApplicants((data || []).filter(a => a.status !== "selected").length));
  }, [duty.id, isConfirmed, cover]);

  useEffect(() => {
    if (isConfirmed) {
      supabase.rpc("get_booked_professional", { p_duty_id: duty.id }).then(({ data }) => setBooked(data?.[0] || null));
    }
  }, [duty.id, isConfirmed]);

  useEffect(() => {
    if (!open) return;
    supabase.rpc("get_duty_applicants", { p_duty_id: duty.id }).then(({ data, error }) => {
      if (error) alert(error.message);
      setApplicants(data || []);
    });
    if (cover) {
      supabase.rpc("get_cover_applicants", { p_cover_request_id: cover.cover_request_id }).then(({ data, error }) => {
        if (error) alert(error.message);
        setCoverApplicants(data || []);
      });
    }
  }, [open, duty.id, paid, cover, overview]);

  useEffect(() => {
    if (canPay && isOpen && !paid && count > 0) {
      supabase.rpc("get_credit_balance").then(({ data }) => setCredit(data || 0));
    }
  }, [canPay, isOpen, paid, count]);

  const fee = Math.round((duty.platform_fee || 0) * 100);

  // Credit smaller than the fee: use all of it and pay the rest (at least Rs.1) online.
  const partialCredit = credit > 0 && credit < fee ? Math.min(credit, fee - 100) : 0;

  const pay = async (useCredit = false) => {
    if (useCredit && !window.confirm(`Use Rs.${(partialCredit / 100).toLocaleString()} of your LOCUM credit and pay the remaining Rs.${((fee - partialCredit) / 100).toLocaleString()} online?`)) return;
    setBusy(true);
    const ok = await payPlatformFee(duty.id, payer, useCredit);
    setBusy(false);
    if (ok) { setOpen(true); onChange(); }
  };

  const payWithCredit = async () => {
    if (!window.confirm(`Use Rs.${(fee / 100).toLocaleString()} of your LOCUM credit to view these applicants?`)) return;
    setBusy(true);
    const { error } = await supabase.rpc("pay_with_credit", { p_duty_id: duty.id });
    setBusy(false);
    if (error) { alert(error.message); return; }
    supabase.functions.invoke("email-tax-documents", { body: {} }); // emails the tax invoice
    setOpen(true);
    onChange();
  };

  const submitClaim = async () => {
    const pending = (applicants || []).filter(a => a.status === "applied" || a.status === "offered");
    if (pending.some(a => (reasons[a.application_id] || "").trim().length < 10)) {
      alert("Give a reason (at least 10 characters) for each applicant.");
      return;
    }
    if (!window.confirm("Reject all applicants and ask LOCUM to review a refund?\n\nThe duty closes. Our team checks your reasons against each applicant's credentials; the fee is refunded only if we find a valid reason.")) return;
    setBusy(true);
    const { error } = await supabase.rpc("submit_refund_claim", { p_duty_id: duty.id, p_reasons: reasons });
    setBusy(false);
    if (error) { alert(error.message); return; }
    alert("Review requested. We'll notify you of the outcome.");
    setClaiming(false);
    onChange();
  };

  const select = async (a) => {
    const who = `${a.provider_type === "doctor" ? "Dr. " : ""}${a.first_name} ${a.last_name}`;
    const question = binding
      ? `Select ${who} for this duty?\n\nThe duty is confirmed and locked, ${who} receives your hospital's details and must attend, and you receive their contact details. Neither side can cancel after this.`
      : `Send ${who} a last-minute request?\n\nThe duty starts in under 12 hours, so ${who} can accept or decline. If they accept, the duty is booked and locked. You can send requests to more than one applicant; the first to accept is booked.`;
    if (!window.confirm(question)) return;
    setBusy(true);
    const { error } = await supabase.rpc("select_applicant", { p_application_id: a.application_id });
    setBusy(false);
    if (error) { alert(error.message); return; }
    // Push + email to the selected professional (the in-app notice is written by the database).
    supabase.functions.invoke("notify-selection", { body: { application_id: a.application_id } })
      .catch((e) => console.error("notify-selection", e));
    onChange();
  };

  const confirmCover = async (a) => {
    const who = `${a.provider_type === "doctor" ? "Dr. " : ""}${a.first_name} ${a.last_name}`;
    if (!window.confirm(`Confirm ${who} as the replacement?\n\nThe original professional is released and ${who} becomes responsible for this duty.`)) return;
    setBusy(true);
    const { error } = await supabase.rpc("confirm_cover", { p_cover_application_id: a.application_id });
    setBusy(false);
    if (error) { alert(error.message); return; }
    onChange();
  };

  // Withdraw an open, unpaid duty. Applicants are told; a payment that arrives
  // afterwards is refunded automatically.
  const cancelDuty = async () => {
    const warn = count > 0
      ? `Cancel this duty?\n\n${count} ${count === 1 ? "professional has" : "professionals have"} applied and will be told the duty was withdrawn. This can't be undone.`
      : "Cancel this duty? It will be removed from LOCUM. This can't be undone.";
    if (!window.confirm(warn)) return;
    setBusy(true);
    const { error } = await supabase.rpc("cancel_duty", { p_duty_id: duty.id });
    setBusy(false);
    if (error) { alert(error.message); return; }
    onChange();
  };
  const cancelButton = (
    <button style={{ ...btn, background: "transparent", color: "#c0392b", border: "1px solid #f1c3bd", marginTop: 10 }}
      disabled={busy} onClick={cancelDuty}>
      🗑 Cancel duty
    </button>
  );

  if (isExpired) {
    const outcome = overview?.outcome;
    const n = expiredApplicants;
    const reason = paid
      ? outcome === "refund_claimed" ? "You asked for a refund review. We'll notify you of the outcome."
      : outcome === "refunded" ? "Refund review approved: the fee has been refunded."
      : outcome === "credited" ? "Refund review approved: the fee was added to your LOCUM credit."
      : "Nobody was booked before the duty started, so the platform fee is non-refundable."
      : n == null ? ""
      : n === 0 ? "No one applied before the duty started. Duties offering a more competitive fee usually attract professionals faster, so consider revisiting the pay next time."
      : `${n} ${n === 1 ? "professional" : "professionals"} applied, but the platform fee wasn't paid before the duty started.`;
    return (
      <div style={{ ...box, background: "#f5f5f5", color: "#666", lineHeight: 1.5 }}>
        <strong style={{ color: "#555" }}>⌛ Expired — closed without a booking.</strong>
        {reason && <div style={{ marginTop: 4 }}>{reason}</div>}
      </div>
    );
  }

  if (isConfirmed) {
    return <>
      {booked && (
        <div style={{ ...box, background: "#e8f5e9" }}>
          <p style={{ fontWeight: 700, color: "#2e7d32", margin: "0 0 6px" }}>{duty.completed ? `✅ Completed by this ${booked.provider_type}` : `✅ Confirmed ${booked.provider_type}`}</p>
          <p style={{ margin: "2px 0" }}>👤 {booked.provider_type === "doctor" ? "Dr. " : ""}{booked.first_name} {booked.last_name}</p>
          <p style={{ margin: "2px 0" }}>🎓 {booked.qualification} · Reg. no. {booked.registration_number || "—"}</p>
          <p style={{ margin: "2px 0" }}>📞 {booked.phone}  ✉️ {booked.email}</p>
        </div>
      )}
      {cover && !duty.completed && (
        <div style={{ ...box, background: "#fff8e1" }}>
          <p style={{ fontWeight: 700, color: "#795500", margin: "0 0 4px" }}>🔁 Cover requested{cover.reason ? `: "${cover.reason}"` : ""}</p>
          <p style={{ margin: "0 0 8px", color: "#795500", lineHeight: 1.6 }}>
            <strong>Status:</strong> {cover.applicants > 0 ? "replacement available, confirm one below" : "waiting for a replacement"}<br />
            {earlierApplicants != null && <>📣 {earlierApplicants} earlier {earlierApplicants === 1 ? "applicant" : "applicants"} notified; all matching {booked?.provider_type || "professional"}s can now see this duty<br /></>}
            ✋ {cover.applicants} {cover.applicants === 1 ? "has" : "have"} accepted so far
          </p>
          {cover.applicants > 0 && !open && <button style={primaryBtn} onClick={() => setOpen(true)}>Review cover applicants</button>}
          {open && coverApplicants && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {coverApplicants.map(a => (
                <ApplicantRow key={a.application_id} a={a} actionLabel="Confirm replacement" onAction={confirmCover} busy={busy} />
              ))}
            </div>
          )}
        </div>
      )}
    </>;
  }

  if (!isOpen) return null;

  // Started without a paid booking: the server closes it within minutes.
  if (!paid && dutyStart(duty) <= new Date()) {
    return (
      <div style={{ ...box, background: "#f5f5f5", color: "#888" }}>
        {count > 0 ? "This duty has started without a confirmed booking and is being closed." : "No one applied before this duty started. It is being closed."}
      </div>
    );
  }

  if (count === 0 && !paid) {
    return (
      <div style={{ ...box, background: "#f5f7fa", color: "#666" }}>
        No applicants yet. We'll notify you when a matching professional applies.
        <div>{cancelButton}</div>
      </div>
    );
  }

  if (!paid) {
    return (
      <div style={{ ...box, background: "#f5f7fa" }}>
        <p style={{ fontWeight: 700, color: "#1e3a5f", margin: "0 0 6px" }}>
          {count} {count === 1 ? "professional has" : "professionals have"} applied
        </p>
        {!open && <button style={{ ...softBtn, marginBottom: 8 }} onClick={() => setOpen(true)}>See anonymous summary</button>}
        {open && applicants && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 10 }}>
            {applicants.map(a => <ApplicantRow key={a.application_id} a={a} />)}
          </div>
        )}
        <p style={{ color: "#555", margin: "0 0 10px", lineHeight: 1.5 }}>
          Pay the platform fee to see names, registration numbers and certificates. Once paid you can't cancel the duty.
          Select one by <strong>{cutoffText}</strong> (12 hours before the duty) and they must attend; after that your pick is only a request they may decline.
          If none is suitable you can ask for a review before the duty starts; the fee is refunded only if our team finds a valid reason.
        </p>
        {canPay ? (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button style={primaryBtn} disabled={busy} onClick={() => pay()}>
              {busy ? "Opening payment..." : `💳 Pay Rs.${(duty.platform_fee || 0).toLocaleString()} (incl. GST) to view applicants`}
            </button>
            {credit >= fee && fee > 0 && (
              <button style={softBtn} disabled={busy} onClick={payWithCredit}>
                Use credit (Rs.{(credit / 100).toLocaleString()} available)
              </button>
            )}
            {partialCredit > 0 && (
              <button style={softBtn} disabled={busy} onClick={() => pay(true)}>
                Use Rs.{(partialCredit / 100).toLocaleString()} credit + pay Rs.{((fee - partialCredit) / 100).toLocaleString()}
              </button>
            )}
          </div>
        ) : (
          <p style={{ color: "#795500", margin: 0, fontWeight: 600 }}>Your hospital's main account pays the platform fee to unlock these applicants. Once paid, you can review and select here.</p>
        )}
        <div>{cancelButton}</div>
      </div>
    );
  }

  return (
    <div style={{ ...box, background: "#f5f7fa" }}>
      <p style={{ fontWeight: 700, color: "#1e3a5f", margin: "0 0 4px" }}>✅ Fee paid — select an applicant</p>
      {binding ? (
        <p style={{ color: "#c62828", margin: "0 0 8px", lineHeight: 1.5 }}>
          ⏱ Pick by <strong>{cutoffText}</strong> ({left} left). Until then the professional you pick must attend.
          After that, your pick becomes a request they may decline.
        </p>
      ) : (
        <p style={{ color: "#c62828", margin: "0 0 8px", lineHeight: 1.5 }}>
          ⏱ Under 12 hours to go: your pick is sent as a request the professional can accept or decline. Send requests to more than one applicant if you like; the first to accept is booked.
          If nobody is booked when the duty starts, it closes and the fee is non-refundable.
        </p>
      )}
      {!open && <button style={primaryBtn} onClick={() => setOpen(true)}>Review {count} {count === 1 ? "applicant" : "applicants"}</button>}
      {open && applicants && !claiming && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {applicants.length === 0 && <p style={{ color: "#888", margin: 0 }}>All applicants have withdrawn. New applicants will appear here.</p>}
          {applicants.map(a => <ApplicantRow key={a.application_id} a={a} actionLabel={binding ? "Select" : "Send request"} onAction={select} busy={busy} />)}
          {canPay && applicants.some(a => a.status === "applied" || a.status === "offered") && (
            <button style={{ ...btn, background: "#fce4ec", color: "#c62828", alignSelf: "flex-start" }} onClick={() => setClaiming(true)}>
              None of these is suitable — request a refund review
            </button>
          )}
        </div>
      )}
      {open && applicants && claiming && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <p style={{ margin: 0, color: "#555", lineHeight: 1.5 }}>
            Tell us why each applicant doesn't meet your requirements. Our team reviews these against their credentials.
            If the reasons hold up, you choose a refund or credit; otherwise the fee is non-refundable.
          </p>
          {applicants.filter(a => a.status === "applied" || a.status === "offered").map(a => (
            <label key={a.application_id} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <strong>{a.provider_type === "doctor" ? "Dr. " : ""}{a.first_name} {a.last_name} — {a.qualification}</strong>
              <textarea rows={2} value={reasons[a.application_id] || ""}
                onChange={e => setReasons({ ...reasons, [a.application_id]: e.target.value })}
                placeholder="e.g. No experience with paediatric cases, which this duty requires"
                style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #ccd", fontFamily: "inherit", fontSize: 13 }} />
            </label>
          ))}
          <div style={{ display: "flex", gap: 8 }}>
            <button style={{ ...btn, background: "#c62828", color: "white" }} disabled={busy} onClick={submitClaim}>{busy ? "…" : "Submit for review"}</button>
            <button style={softBtn} onClick={() => setClaiming(false)}>Back</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default DutyApplicants;
