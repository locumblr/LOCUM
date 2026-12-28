import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../supabaseClient";
import {
  fetchMyApplications, fetchOpenCoverRequests, applyToDuty, withdrawApplication, respondToOffer, proPay,
  applyForCover, withdrawCoverApplication, declineCover,
} from "../applications";
import ApplyButton from "../ApplyButton";
import ProNotifications from "../ProNotifications";
import PushPrompt from "../PushPrompt";
import MyActiveDuties from "../MyActiveDuties";
import HowItWorks from "../HowItWorks";
import useAutoRefresh from "../useAutoRefresh";
import "./DoctorDashboard.css";
import "./ProDashboard.css";

const formatDate = (dateStr) => {
  if (!dateStr) return "";
  const [year, month, day] = dateStr.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  const monthName = date.toLocaleString("default", { month: "long" });
  const suffix = day === 1 || day === 21 || day === 31 ? "st" : day === 2 || day === 22 ? "nd" : day === 3 || day === 23 ? "rd" : "th";
  return `${monthName} ${day}${suffix}, ${year}`;
};

// Every qualification a doctor holds: the main one plus any added on their profile
// (stored as "degree||certificatePath").
const allQualifications = (doctor) => [
  doctor.qualification,
  ...(doctor.additional_qualifications || []).map(q => q.split("||")[0]),
].filter(Boolean);

// PostgREST filter matching duties that accept any of the given qualifications.
// Values are quoted because qualification names contain brackets and commas,
// which otherwise break the filter and silently return no duties.
const qualificationFilter = (qualifications) => {
  const list = qualifications.map(q => `"${q.replace(/"/g, '\\"')}"`).join(",");
  return `qualification.in.(${list}),qualifications.ov.{${list}}`;
};

function DoctorDashboard() {
  const navigate = useNavigate();
  const [duties, setDuties] = useState([]);
  const [coverRequests, setCoverRequests] = useState([]);
  const [applications, setApplications] = useState({});
  const [loading, setLoading] = useState(true);
  const [doctorName, setDoctorName] = useState("");
  const [doctorQualifications, setDoctorQualifications] = useState([]);
  const [searchDate, setSearchDate] = useState("");
  const [searchLocation, setSearchLocation] = useState("");
  const [showMenu, setShowMenu] = useState(false);
  const [activeTab, setActiveTab] = useState("locum");
  const [consultations, setConsultations] = useState([]);
  const [consultLoading, setConsultLoading] = useState(false);

  useEffect(() => { fetchDoctorData(); }, []);
  // New duties appear without reopening the app.
  useAutoRefresh(() => refresh(doctorQualifications, true), { enabled: doctorQualifications.length > 0 });

  const fetchDoctorData = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { navigate("/login"); return; }
    const { data: doctor } = await supabase
      .from("doctors")
      .select("first_name, last_name, qualification, additional_qualifications, status")
      .eq("id", user.id)
      .single();
    if (!doctor || doctor.status !== "active") { navigate("/login"); return; }
    setDoctorName(`${doctor.first_name} ${doctor.last_name}`);
    const qualifications = allQualifications(doctor);
    setDoctorQualifications(qualifications);
    refresh(qualifications);
  };

  // quiet: background refresh without the loading spinner.
  const refresh = (qualifications = doctorQualifications, quiet = false) => {
    fetchDuties(qualifications, quiet);
    fetchConsultations(qualifications, quiet);
    fetchMyApplications().then(setApplications);
    fetchOpenCoverRequests().then(setCoverRequests);
  };

  // Open duties only carry the area; the hospital is revealed once a booking is confirmed.
  const DUTY_COLUMNS = "id, date, start_time, end_time, qualification, qualifications, doctor_pay, notes, area, duty_type";

  const fetchDuties = async (qualifications, quiet = false) => {
    if (!quiet) setLoading(true);
    const { data, error } = await supabase
      .from("locum_duties")
      .select(DUTY_COLUMNS)
      .or(qualificationFilter(qualifications))
      .neq("duty_type", "consultation")
      .eq("booking_status", "open")
      .gte("date", new Date().toISOString().split("T")[0])
      .order("date", { ascending: true });
    if (!error) setDuties(data || []);
    setLoading(false);
  };

  const fetchConsultations = async (qualifications, quiet = false) => {
    if (!quiet) setConsultLoading(true);
    const { data, error } = await supabase
      .from("locum_duties")
      .select(DUTY_COLUMNS)
      .eq("duty_type", "consultation")
      .or(qualificationFilter(qualifications))
      .eq("booking_status", "open")
      .gte("date", new Date().toISOString().split("T")[0])
      .order("date", { ascending: true });
    if (!error) setConsultations(data || []);
    setConsultLoading(false);
  };

  const getSlotLabel = (startTime) => {
    if (!startTime) return "";
    if (startTime < "12:00") return "Morning (8am–12pm)";
    if (startTime < "17:00") return "Afternoon (12pm–5pm)";
    return "Evening (5pm–8pm)";
  };

  const logout = async () => { await supabase.auth.signOut(); navigate("/"); };

  const filteredDuties = duties.filter(duty => {
    if (applications[duty.id] === "offered") return true;
    const matchesDate = searchDate ? duty.date === searchDate : true;
    const matchesLocation = searchLocation
      ? duty.area?.toLowerCase().includes(searchLocation.toLowerCase())
      : true;
    return matchesDate && matchesLocation;
  });

  const appliedCount = Object.values(applications).filter(s => s === "applied").length;

  return (
    <div className="pro-dash">
      <header className="pd-header">
        <p className="pd-eyebrow">Doctor Dashboard</p>
        <h1 className="pd-title">{doctorName ? `Dr. ${doctorName}` : "\u00a0"}</h1>
      </header>

      <nav className="pd-actions" aria-label="Main">
        <button className="pd-action" onClick={() => navigate("/doctor/locums")}>
          <span className="pd-action-icon" aria-hidden="true">📋</span>My Locums
        </button>
        <button className="pd-action" onClick={() => navigate("/doctor/profile")}>
          <span className="pd-action-icon" aria-hidden="true">👤</span>Profile
        </button>
        <div className="pd-menu-wrap">
          <button className="pd-action" aria-haspopup="menu" aria-expanded={showMenu} onClick={() => setShowMenu(!showMenu)}>
            <span className="pd-action-icon" aria-hidden="true">⋯</span>More
          </button>
          {showMenu && (
            <div className="pd-menu" role="menu">
              <button role="menuitem" onClick={() => { navigate("/help"); setShowMenu(false); }}>❓ Help</button>
              <button role="menuitem" onClick={logout}>🚪 Log out</button>
            </div>
          )}
        </div>
      </nav>

      <ProNotifications locumsPath="/doctor/locums" />
      <PushPrompt />
      <HowItWorks type="doctor" profilePath="/doctor/profile" />
      <MyActiveDuties locumsPath="/doctor/locums" />

      {appliedCount > 0 && (
        <div className="pd-notice">
          You have applied for <strong>{appliedCount}</strong> {appliedCount === 1 ? "duty" : "duties"}. We'll notify you when a hospital confirms you; confirmed duties appear in My Locums.
        </div>
      )}

      {coverRequests.length > 0 && (
        <div className="cover-requests-section">
          <h2>🔄 Cover Needed</h2>
          <p className="subtitle">A booked colleague can't make it. Apply to cover — the hospital confirms the replacement.</p>
          <div className="duties-grid" style={{ gridTemplateColumns: "1fr" }}>
            {coverRequests.map((cr) => (
              <div key={cr.cover_request_id} className="duty-card cover-request-card">
                <div className="cover-badge">Cover Needed</div>
                <div className="duty-header">
                  <h3>📍 {cr.area || "Bangalore"}</h3>
                  <span className="pay">Rs.{(cr.pay || 0).toLocaleString()}</span>
                </div>
                <div className="duty-details">
                  <p>📅 {formatDate(cr.date)}</p>
                  <p>🕐 {cr.start_time} - {cr.end_time}</p>
                  <p>🎓 {cr.qualification}</p>
                  {cr.notes && <p>📝 {cr.notes}</p>}
                  <p style={{ fontSize: 12, color: "#aaa", marginTop: 6 }}>Hospital name shared after confirmation</p>
                </div>
                <ApplyButton
                  status={cr.my_application_status}
                  label="✓ Accept cover request"
                  confirmText={`Accept the cover request for the ${cr.qualification} duty in ${cr.area || "Bangalore"} on ${formatDate(cr.date)}?\n\nThe hospital reviews cover applicants and confirms one. If you're confirmed, you are responsible for attending.`}
                  onApply={() => applyForCover(cr.cover_request_id)}
                  onWithdraw={() => withdrawCoverApplication(cr.cover_request_id)}
                  onDone={() => refresh()}
                />
                {cr.my_application_status !== "applied" && (
                  <button className="clear-btn" style={{ width: "100%", marginTop: 8 }}
                    onClick={() => { declineCover(cr.cover_request_id); setCoverRequests(list => list.filter(x => x.cover_request_id !== cr.cover_request_id)); }}>
                    ✕ Decline
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="pd-tabs" role="tablist">
        <button className="pd-tab" role="tab" aria-selected={activeTab === "locum"} onClick={() => setActiveTab("locum")}>
          Locum Duties {duties.length > 0 && <span className="pd-count">{duties.length}</span>}
        </button>
        <button className="pd-tab" role="tab" aria-selected={activeTab === "consultation"} onClick={() => setActiveTab("consultation")}>
          Consultations {consultations.length > 0 && <span className="pd-count">{consultations.length}</span>}
        </button>
      </div>

      {activeTab === "locum" && <>
      <div className="pd-filters">
        <label className="pd-field">
          <span className="pd-label">📅 Date</span>
          <input type="date" className="pd-input" value={searchDate} onChange={(e) => setSearchDate(e.target.value)} />
        </label>
        <label className="pd-field">
          <span className="pd-label">📍 Area</span>
          <input type="text" className="pd-input" value={searchLocation} onChange={(e) => setSearchLocation(e.target.value)} placeholder="e.g. Whitefield" />
        </label>
        {(searchDate || searchLocation) && (
          <button className="pd-clear" onClick={() => { setSearchDate(""); setSearchLocation(""); }}>✕ Clear filters</button>
        )}
      </div>

      {loading ? <div className="pd-empty"><p>Loading duties…</p></div> :
        duties.length === 0 ? (
          <div className="pd-empty">
            <div className="pd-empty-icon" aria-hidden="true">🩺</div>
            <p className="pd-empty-title">No duties right now</p>
            <p>New duties that match your qualifications will appear here automatically.</p>
          </div>
        ) :
        filteredDuties.length === 0 ? (
          <div className="pd-empty">
            <p className="pd-empty-title">No duties match your filters</p>
            <button onClick={() => { setSearchDate(""); setSearchLocation(""); }}>Clear filters</button>
          </div>
        ) : (
          <div className="duties-grid" style={{ gridTemplateColumns: "1fr" }}>
            {[...filteredDuties].sort((a, b) => (applications[b.id] === "offered") - (applications[a.id] === "offered")).map((duty) => (
              <div key={duty.id} className="duty-card">
                <div className="duty-header">
                  <h3>📍 {duty.area || "Bangalore"}</h3>
                  <span className="pay">Rs.{proPay(duty).toLocaleString()}</span>
                </div>
                <div className="duty-details">
                  <p>📅 {formatDate(duty.date)}</p>
                  <p>🕐 {duty.start_time} - {duty.end_time}</p>
                  <p>🎓 {duty.qualification}</p>
                  {duty.notes && <p>📝 {duty.notes}</p>}
                  <p style={{ fontSize: 12, color: "#aaa", marginTop: 6 }}>Hospital name shared after confirmation</p>
                </div>
                <ApplyButton
                  status={applications[duty.id]}
                  onAccept={async () => { const ok = await respondToOffer(duty.id, true); if (ok) alert("You\'re booked. The hospital\'s name, address and contact are in My Locums → Confirmed."); return ok; }}
                  onDecline={() => respondToOffer(duty.id, false)}
                  acceptText={`Accept this duty on ${formatDate(duty.date)}, ${duty.start_time}–${duty.end_time}?\n\nYou will be booked and must attend.`}
                  confirmText={`Apply for this duty in ${duty.area || "Bangalore"} on ${formatDate(duty.date)}?\n\nThe hospital reviews applicants and confirms one. You'll be notified if you're selected. Once confirmed, you are responsible for attending.`}
                  onApply={() => applyToDuty(duty.id)}
                  onWithdraw={() => withdrawApplication(duty.id)}
                  onDone={() => refresh()}
                />
              </div>
            ))}
          </div>
        )
      }
      </>}

      {activeTab === "consultation" && <>
        <p className="pd-tab-note">In-patient consultations for your specialty · 3 sessions per booking</p>
        {consultLoading ? <div className="pd-empty"><p>Loading consultations…</p></div> :
          consultations.length === 0 ? (
            <div className="pd-empty">
              <div className="pd-empty-icon" aria-hidden="true">🏥</div>
              <p className="pd-empty-title">No consultation requests</p>
              <p>Requests for your specialty will appear here automatically.</p>
            </div>
          ) : (
          <div className="duties-grid" style={{ gridTemplateColumns: "1fr" }}>
            {consultations.map((duty) => (
              <div key={duty.id} className="duty-card" style={{ borderLeft: "4px solid #1565c0" }}>
                <div style={{ display: "inline-block", background: "#e3f2fd", color: "#1565c0", fontSize: 11, fontWeight: 700, padding: "3px 10px", borderRadius: 20, marginBottom: 8, textTransform: "uppercase", letterSpacing: 0.5 }}>
                  In-Patient Consultation
                </div>
                <div className="duty-header">
                  <h3>📍 {duty.area || "Bangalore"}</h3>
                  <div style={{ textAlign: "right" }}>
                    <div className="pay" style={{ fontSize: 15 }}>Rs.{proPay(duty).toLocaleString()}</div>
                    <div style={{ fontSize: 11, color: "#888" }}>Rs.{Math.round(proPay(duty) / 3).toLocaleString()} × 3 sessions</div>
                  </div>
                </div>
                <div className="duty-details">
                  <p>📅 First consult: {formatDate(duty.date)}</p>
                  <p>🕐 Preferred slot: {getSlotLabel(duty.start_time)}</p>
                  <p>🎓 {duty.qualification}</p>
                  <p style={{ fontSize: 12, color: "#1565c0", marginTop: 6 }}>3 sessions: Initial · Review · Discharge</p>
                  {duty.notes && <p>📝 {duty.notes}</p>}
                  <p style={{ fontSize: 12, color: "#aaa", marginTop: 4 }}>Hospital name shared after confirmation</p>
                </div>
                <ApplyButton
                  status={applications[duty.id]}
                  onAccept={async () => { const ok = await respondToOffer(duty.id, true); if (ok) alert("You\'re booked. The hospital\'s name, address and contact are in My Locums → Confirmed."); return ok; }}
                  onDecline={() => respondToOffer(duty.id, false)}
                  acceptText={`Accept this duty on ${formatDate(duty.date)}, ${duty.start_time}–${duty.end_time}?\n\nYou will be booked and must attend.`}
                  confirmText={`Apply for this ${duty.qualification} consultation in ${duty.area || "Bangalore"} on ${formatDate(duty.date)}?\n\nThis covers 3 sessions: initial consult, review with investigations, and discharge advice. The hospital reviews applicants and confirms one.`}
                  onApply={() => applyToDuty(duty.id)}
                  onWithdraw={() => withdrawApplication(duty.id)}
                  onDone={() => refresh()}
                />
              </div>
            ))}
          </div>
        )}
      </>}
    </div>
  );
}

export default DoctorDashboard;
