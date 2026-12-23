import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../supabaseClient";
import { withdrawApplication } from "../applications";
import "./DoctorLocums.css";
import useAutoRefresh from "../useAutoRefresh";
import { timeLeft } from "../DutyApplicants";

const fmtWhen = (ts) => new Date(ts).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

const formatDate = (dateStr) => {
  if (!dateStr) return "";
  const [year, month, day] = dateStr.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  const monthName = date.toLocaleString("default", { month: "long" });
  const suffix = day === 1 || day === 21 || day === 31 ? "st" : day === 2 || day === 22 ? "nd" : day === 3 || day === 23 ? "rd" : "th";
  return `${monthName} ${day}${suffix}, ${year}`;
};

const DUTY_COLUMNS = "id, date, start_time, end_time, qualification, pay, gross_pay, notes, area, duty_type, booking_status, completed, review_status, review_comment";

// "My Locums" for doctors, nurses and technicians: applications waiting on a
// hospital, confirmed bookings (hospital revealed, cover requests), and history.
function ProfessionalLocums({ role }) {
  const navigate = useNavigate();
  const [applied, setApplied] = useState([]);
  const [booked, setBooked] = useState([]);
  const [hospitalByDuty, setHospitalByDuty] = useState({});
  const [coverByDuty, setCoverByDuty] = useState({});
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("confirmed");
  const [requestingCover, setRequestingCover] = useState(null);
  const [coverReason, setCoverReason] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => { fetchAll(); }, []);
  useAutoRefresh(() => fetchAll());

  const fetchAll = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { navigate("/login"); return; }

    const [{ data: apps }, { data: duties }, { data: bookings }, { data: covers }] = await Promise.all([
      supabase.rpc("get_my_applications"),
      supabase.from("locum_duties").select(DUTY_COLUMNS)
        .eq("booked_by", user.id).eq("booking_status", "confirmed")
        .order("date", { ascending: false }),
      supabase.rpc("get_my_bookings"),
      supabase.from("cover_requests").select("id, duty_id, status, reason")
        .eq("requesting_doctor_id", user.id).eq("status", "open"),
    ]);

    setApplied(apps || []);
    if ((apps || []).some(a => a.status === "offered")) setActiveTab("applied");
    setBooked(duties || []);
    setHospitalByDuty(Object.fromEntries((bookings || []).map(b => [b.duty_id, b])));
    setCoverByDuty(Object.fromEntries((covers || []).map(c => [c.duty_id, c])));
    setLoading(false);
  };

  const submitCoverRequest = async () => {
    setSaving(true);
    const { data: cr, error } = await supabase.rpc("request_cover", { p_duty_id: requestingCover.id, p_reason: coverReason });
    setSaving(false);
    if (error) { alert(error.message); return; }
    if (cr?.id) supabase.functions.invoke("notify-cover", { body: { cover_request_id: cr.id } }).catch(() => {});
    alert("Cover request sent. The hospital has been notified. You remain responsible for this duty until they confirm a replacement.");
    setRequestingCover(null);
    setCoverReason("");
    fetchAll();
  };

  const cancelCoverRequest = async (cover) => {
    if (!window.confirm("Cancel your cover request? You will attend this duty yourself.")) return;
    const { error } = await supabase.rpc("cancel_cover_request", { p_cover_request_id: cover.id });
    if (error) { alert(error.message); return; }
    fetchAll();
  };

  const respond = async (a, accept) => {
    const q = accept
      ? `Accept the ${a.qualification} duty on ${formatDate(a.date)}, ${a.start_time}–${a.end_time}?\n\nYou will be booked and must attend. The hospital's details appear under Confirmed.`
      : "Decline this last-minute request? The hospital will pick someone else.";
    if (!window.confirm(q)) return;
    const { error } = await supabase.rpc("respond_to_offer", { p_duty_id: a.duty_id, p_accept: accept });
    if (error) { alert(error.message); fetchAll(); return; }
    if (accept) setActiveTab("confirmed");
    fetchAll();
  };

  const withdraw = async (dutyId) => {
    if (!window.confirm("Withdraw your application? You can apply again while the duty is open.")) return;
    if (await withdrawApplication(dutyId)) fetchAll();
  };

  const logout = async () => { await supabase.auth.signOut(); navigate("/"); };

  const getReviewBadge = (duty) => {
    const labels = {
      satisfactory: { text: "✅ Satisfactory", style: "review-satisfactory" },
      unsatisfactory: { text: "⚠️ Unsatisfactory", style: "review-unsatisfactory" },
      late: { text: "🕐 Late to Duty", style: "review-late" },
      absent: { text: "❌ Absent", style: "review-absent" },
    };
    const review = labels[duty.review_status];
    if (!review) return <div className="status-badge review-satisfactory">✅ Completed</div>;
    return <div className={`status-badge ${review.style}`}>{review.text}</div>;
  };

  const confirmed = booked.filter(d => !d.completed);
  const completed = booked.filter(d => d.completed);
  // Applied tab shows only live applications: the duty hasn't started and is
  // either still open (waiting / last-minute request) or booked by someone else
  // (the "stay alert for cover" message). Closed, declined and past ones drop off.
  const isLive = (a) => new Date(a.starts_at) > new Date() && (
    ((a.status === "applied" || a.status === "offered") && a.duty_status === "open") ||
    (a.status === "not_selected" && a.duty_status === "confirmed"));
  const liveApplied = applied.filter(isLive).sort((x, y) =>
    (y.status === "offered") - (x.status === "offered") || new Date(x.starts_at) - new Date(y.starts_at));
  const waiting = liveApplied.filter(a => a.status === "applied" || a.status === "offered");

  const tabs = [
    { key: "applied", label: "⏳ Applied", count: waiting.length },
    { key: "confirmed", label: "📋 Confirmed", count: confirmed.length },
    { key: "completed", label: "✅ Completed", count: completed.length },
  ];

  const hospitalDetails = (duty) => {
    const h = hospitalByDuty[duty.id];
    return (
      <>
        <p>📍 {h?.address || duty.area || "—"}</p>
        {h?.department_name && <p>🏥 {h.department_name}</p>}
        {h?.contact_person && <p>👤 {h.contact_person}</p>}
        {h?.hospital_phone && <p>📞 {h.hospital_phone}</p>}
      </>
    );
  };

  return (
    <div className="locums-container">
      <div className="locums-header">
        <h1>My Locum Duties</h1>
        <div className="header-buttons">
          <button onClick={() => navigate(`/${role}/dashboard`)}>Dashboard</button>
          <button onClick={() => navigate(`/${role}/profile`)}>Profile</button>
          <button className="logout" onClick={logout}>Logout</button>
        </div>
      </div>

      <div className="duty-type-tabs">
        {tabs.map(t => (
          <button key={t.key} className={activeTab === t.key ? "active" : ""} onClick={() => setActiveTab(t.key)}>
            {t.label}
            {t.count > 0 && <span className="tab-count">{t.count}</span>}
          </button>
        ))}
      </div>

      {loading ? <p style={{ color: "#888" }}>Loading...</p> : <>

        {activeTab === "applied" && (
          liveApplied.length === 0 ? (
            <div className="empty-state">
              <p>No live applications. Duties you apply for appear here until they're booked or start.</p>
              <button onClick={() => navigate(`/${role}/dashboard`)}>Browse Available Duties</button>
            </div>
          ) : (
            <div className="duties-grid" style={{ gridTemplateColumns: "1fr" }}>
              {liveApplied.map((a) => {
                const left = timeLeft(new Date(a.pick_by));
                const started = new Date(a.starts_at) <= new Date();
                const offered = a.status === "offered";
                const btnBase = { flex: 1, padding: "10px 12px", borderRadius: 8, border: "none", fontWeight: 700, fontSize: 14 };
                return (
                  <div key={a.application_id} className="duty-card pending-card" style={offered ? { border: "2px solid #e67e22" } : undefined}>
                    <div className="duty-header">
                      <h3>📍 {a.area || "Bangalore"}</h3>
                      <span className="pay">Rs.{Number(a.pay || 0).toLocaleString()}</span>
                    </div>
                    <div className="duty-details">
                      <p>📅 {formatDate(a.date)}</p>
                      <p>🕐 {a.start_time} - {a.end_time}</p>
                      <p>🎓 {a.qualification}</p>
                      <p style={{ fontSize: 12, color: "#aaa", marginTop: 4 }}>Hospital name shared after confirmation</p>
                    </div>

                    {(a.status === "applied" || offered) && a.duty_status === "open" && !started && <>
                      {offered ? (
                        <div className="status-badge" style={{ background: "#fff3e0", color: "#e65100" }}>
                          ⏰ The hospital picked you at the last minute — accept or decline
                        </div>
                      ) : left ? (
                        <div className="status-badge pending">
                          ⏱ Hospital must confirm by {fmtWhen(a.pick_by)} ({left} left). If they pick you before then, you must attend.
                        </div>
                      ) : (
                        <div className="status-badge pending">
                          ⏱ Under 12 hours to go. If the hospital picks you now, you can accept or decline.
                        </div>
                      )}
                      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                        <button disabled={!offered} onClick={() => respond(a, true)}
                          style={{ ...btnBase, background: offered ? "#27ae60" : "#e0e0e0", color: offered ? "white" : "#999", cursor: offered ? "pointer" : "not-allowed" }}>
                          ✓ Accept
                        </button>
                        <button disabled={!offered} onClick={() => respond(a, false)}
                          style={{ ...btnBase, background: offered ? "#c0392b" : "#e0e0e0", color: offered ? "white" : "#999", cursor: offered ? "pointer" : "not-allowed" }}>
                          ✕ Decline
                        </button>
                      </div>
                      {!offered && (
                        <p style={{ fontSize: 12, color: "#999", margin: "6px 0 0" }}>Accept / Decline open only if the hospital picks you within 12 hours of the duty.</p>
                      )}
                      {a.status === "applied" && <button className="cover-btn" onClick={() => withdraw(a.duty_id)}>Withdraw Application</button>}
                    </>}

                    {a.status === "not_selected" && a.duty_status === "confirmed" && (
                      <div className="status-badge" style={{ background: "#eef4fb", color: "#1e3a5f", lineHeight: 1.5, textAlign: "left" }}>
                        Thank you for applying. The hospital has selected a professional from the applicants.
                        Stay alert: if they can't complete the duty and ask for cover, you'll be notified and can step in.
                        {a.cover_open && <strong style={{ display: "block", marginTop: 6, color: "#e65100" }}>🔁 Cover is needed now — accept it on your dashboard.</strong>}
                      </div>
                    )}

                  </div>
                );
              })}
            </div>
          )
        )}

        {activeTab === "confirmed" && (
          confirmed.length === 0 ? (
            <div className="empty-state">
              <p>No confirmed duties yet. When a hospital confirms you, the duty and its full details appear here.</p>
              <button onClick={() => navigate(`/${role}/dashboard`)}>Browse Available Duties</button>
            </div>
          ) : (
            <div className="duties-grid" style={{ gridTemplateColumns: "1fr" }}>
              {confirmed.map((duty) => {
                const cover = coverByDuty[duty.id];
                return (
                  <div key={duty.id} className="duty-card confirmed">
                    <div className="duty-header">
                      <h3>{hospitalByDuty[duty.id]?.hospital_name || "Hospital"}</h3>
                      <span className="pay">Rs.{(duty.gross_pay || duty.pay || 0).toLocaleString()}</span>
                    </div>
                    <div className="duty-details">
                      {hospitalDetails(duty)}
                      <p>📅 {formatDate(duty.date)}</p>
                      <p>🕐 {duty.start_time} - {duty.end_time}</p>
                      <p>🎓 {duty.qualification}</p>
                      {duty.notes && <p>📝 {duty.notes}</p>}
                    </div>
                    {cover ? <>
                      <div style={{ background: "#fff8e1", border: "2px solid #f39c12", borderRadius: 12, padding: "12px 14px", margin: "12px 0" }}>
                        <div style={{ color: "#b35900", fontWeight: 800, fontSize: 16 }}>⚠️ You are still responsible for this duty</div>
                        <div style={{ color: "#5d4037", fontSize: 14, lineHeight: 1.5, marginTop: 4 }}>
                          Cover requested{cover.reason ? ` (${cover.reason})` : ""}. Attend unless the hospital confirms a replacement.
                          <strong> Missing the duty without a confirmed cover can get you blacklisted.</strong>
                        </div>
                      </div>
                      <button className="cover-btn" onClick={() => cancelCoverRequest(cover)}>Cancel Cover Request</button>
                    </> : <>
                      <div className="status-badge confirmed">✅ Confirmed</div>
                      <button className="cover-btn" onClick={() => { setRequestingCover(duty); setCoverReason(""); }}>
                        🔄 Request Cover
                      </button>
                    </>}
                  </div>
                );
              })}
            </div>
          )
        )}

        {activeTab === "completed" && (
          completed.length === 0 ? (
            <div className="empty-state"><p>No completed duties yet.</p></div>
          ) : (
            <div className="duties-grid" style={{ gridTemplateColumns: "1fr" }}>
              {completed.map((duty) => (
                <div key={duty.id} className="duty-card completed-card">
                  <div className="duty-header">
                    <h3>{hospitalByDuty[duty.id]?.hospital_name || "Hospital"}</h3>
                    <span className="pay">Rs.{(duty.gross_pay || duty.pay || 0).toLocaleString()}</span>
                  </div>
                  <div className="duty-details">
                    <p>📍 {hospitalByDuty[duty.id]?.address || duty.area || "—"}</p>
                    <p>📅 {formatDate(duty.date)}</p>
                    <p>🕐 {duty.start_time} - {duty.end_time}</p>
                    <p>🎓 {duty.qualification}</p>
                  </div>
                  {getReviewBadge(duty)}
                  {duty.review_comment && <div className="review-note"><p>💬 {duty.review_comment}</p></div>}
                </div>
              ))}
            </div>
          )
        )}
      </>}

      {requestingCover && (
        <div className="modal-overlay" onClick={() => setRequestingCover(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h2>Request Cover</h2>
            <p style={{ color: "#888", marginBottom: 8 }}>{hospitalByDuty[requestingCover.id]?.hospital_name} — {formatDate(requestingCover.date)}</p>
            <p style={{ color: "#e65100", fontSize: 14, marginBottom: 20 }}>
              ⚠️ The hospital will be notified and the duty opens to other professionals. You remain responsible for attending until the hospital confirms a replacement.
            </p>
            <label style={{ display: "block", marginBottom: 8, fontWeight: 600, color: "#333" }}>Reason (shared with the hospital)</label>
            <textarea
              className="cover-reason-input"
              placeholder="e.g. Family emergency"
              value={coverReason}
              onChange={(e) => setCoverReason(e.target.value)}
              rows={4}
            />
            <div className="modal-actions">
              <button className="verify-btn" disabled={saving} onClick={submitCoverRequest}>{saving ? "Sending..." : "Send Request"}</button>
              <button className="reject-btn" onClick={() => setRequestingCover(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default ProfessionalLocums;
