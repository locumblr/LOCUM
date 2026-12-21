import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../supabaseClient";
import DutyApplicants, { pickBy } from "../DutyApplicants";
import "./HospitalDashboard.css";
import useAutoRefresh from "../useAutoRefresh";
import QualificationPicker from "../QualificationPicker";
import { notifyNewDuty } from "../push";

const formatDate = (dateStr) => {
  if (!dateStr) return "";
  const [year, month, day] = dateStr.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  const monthName = date.toLocaleString("default", { month: "long" });
  const suffix = day === 1 || day === 21 || day === 31 ? "st" : day === 2 || day === 22 ? "nd" : day === 3 || day === 23 ? "rd" : "th";
  return `${monthName} ${day}${suffix}, ${year}`;
};

const allQualifications = [
  "MBBS (Bachelor of Medicine and Bachelor of Surgery)",
  "MD - General Medicine", "MD - Paediatrics", "MD - Psychiatry",
  "MD - Dermatology", "MD - Anaesthesiology", "MD - Radiology",
  "MD - Radiology with PCPNDT Certification", "MD - Pathology",
  "MD - Microbiology", "MD - Biochemistry", "MD - Community Medicine",
  "MS - General Surgery", "MS - Orthopaedics", "MS - Ophthalmology",
  "MS - ENT (Otorhinolaryngology)", "MS - Obstetrics & Gynaecology",
  "MCh - Neurosurgery", "MCh - Cardiothoracic Surgery", "MCh - Plastic Surgery",
  "MCh - Urology", "DM - Cardiology", "DM - Neurology", "DM - Nephrology",
  "DM - Gastroenterology", "DM - Endocrinology", "DM - Oncology",
  "DNB - General Medicine", "DNB - General Surgery", "DNB - Paediatrics",
  "DNB - Obstetrics & Gynaecology", "DNB - Orthopaedics", "DNB - Anaesthesiology",
  "BDS / MDS (Dentistry)", "B.Pharm / M.Pharm (Pharmacy)", "B.Sc Nursing / M.Sc Nursing",
  "Diploma in Anaesthesiology (DA)", "Diploma in Child Health (DCH)",
  "Diploma in Obstetrics & Gynaecology (DGO)", "Diploma in Orthopaedics (D.Ortho)",
  "Diploma in Ophthalmology (DO)", "Diploma in ENT", "Diploma in Radiology (DMRD)",
  "Diploma in Radiology (DMRD) with PCPNDT Certification",
  "PCPNDT Certified Sonologist", "Fellowship in Emergency Medicine (FCEM)", "Other",
];

const NURSING_AREAS = ["Ward", "OT", "ICU", "Dialysis", "ER"];
const OT_SUBTYPES = ["General Surgery", "Orthopaedics", "Neurosurgery", "Obstetrics & Gynaecology"];

function NursingAreaPicker({ selected, onSelect }) {
  const isOT = selected.length > 0 && selected[0].startsWith("OT");
  const showOTSubs = isOT || selected[0] === undefined && false;

  const selectArea = (area) => {
    if (area === "OT") {
      onSelect(["OT"]);
    } else {
      onSelect([area]);
    }
  };

  const selectOTSub = (sub) => {
    onSelect([`OT - ${sub}`]);
  };

  const activeArea = selected[0]?.startsWith("OT") ? "OT" : selected[0];
  const activeOTSub = selected[0]?.startsWith("OT - ") ? selected[0].replace("OT - ", "") : null;

  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
        {NURSING_AREAS.map(area => (
          <button key={area} type="button" onClick={() => selectArea(area)}
            style={{ padding: "9px 18px", borderRadius: 20, border: `2px solid ${activeArea === area ? "#1e3a5f" : "#ddd"}`,
              background: activeArea === area ? "#1e3a5f" : "white", color: activeArea === area ? "white" : "#333",
              fontWeight: activeArea === area ? 700 : 400, cursor: "pointer", fontSize: 14 }}>
            {area}
          </button>
        ))}
      </div>
      {activeArea === "OT" && (
        <div style={{ marginLeft: 8, paddingLeft: 16, borderLeft: "3px solid #1e3a5f", marginTop: 10 }}>
          <p style={{ fontSize: 13, color: "#555", marginBottom: 8, fontWeight: 600 }}>Select OT specialty:</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {OT_SUBTYPES.map(sub => (
              <button key={sub} type="button" onClick={() => selectOTSub(sub)}
                style={{ padding: "7px 14px", borderRadius: 20, border: `2px solid ${activeOTSub === sub ? "#6a0dad" : "#ddd"}`,
                  background: activeOTSub === sub ? "#6a0dad" : "white", color: activeOTSub === sub ? "white" : "#333",
                  fontWeight: activeOTSub === sub ? 700 : 400, cursor: "pointer", fontSize: 13 }}>
                {sub}
              </button>
            ))}
          </div>
        </div>
      )}
      {selected.length > 0 && selected[0] !== "OT" && (
        <p style={{ fontSize: 13, color: "#27ae60", marginTop: 10 }}>✓ {selected[0]}</p>
      )}
    </div>
  );
}

const emptyForm = { date: "", start_time: "", end_time: "", qualifications: [], pay: "", notes: "" };

const isRadiology = (qualifications) =>
  qualifications.some(q => q.toLowerCase().includes("radio") || q.toLowerCase().includes("pcpndt") || q.toLowerCase().includes("sonolog"));

const inputStyle = {
  display: "block",
  width: "100%",
  maxWidth: "100%",
  padding: "10px 12px",
  border: "1px solid #ddd",
  borderRadius: 8,
  fontSize: 16,
  boxSizing: "border-box",
  WebkitAppearance: "none",
  background: "white",
  fontFamily: "inherit",
};

const labelStyle = {
  display: "block",
  fontSize: 13,
  fontWeight: 600,
  color: "#555",
  textTransform: "uppercase",
  letterSpacing: "0.5px",
  marginBottom: 6,
};

const fieldStyle = {
  marginBottom: 16,
  width: "100%",
};

const TECH_CATEGORIES = [
  "Blood Bank", "OT/C-arm", "MRI", "Radiology",
  "Dialysis", "Anaesthesia Tech", "Lab Tech",
];

const CONSULTATION_SPECIALTIES = [
  "Rheumatology", "Haematology", "Medical Oncology", "Surgical Oncology",
  "Nephrology", "Gastroenterology", "Hepatology", "Endocrinology",
  "Neurology", "Pulmonology", "Infectious Disease", "Clinical Immunology",
  "Neonatology", "Paediatric Cardiology", "Geriatrics", "Palliative Care",
  "Psychiatry", "Dermatology", "Allergy & Immunology", "Clinical Genetics",
];

const CONSULT_SLOTS = ["Morning (8am–12pm)", "Afternoon (12pm–5pm)", "Evening (5pm–8pm)"];
const SLOT_TIMES = {
  "Morning (8am–12pm)": { start_time: "08:00", end_time: "12:00" },
  "Afternoon (12pm–5pm)": { start_time: "12:00", end_time: "17:00" },
  "Evening (5pm–8pm)": { start_time: "17:00", end_time: "20:00" },
};

const emptyConsultForm = { qualification: "", date: "", slot: "", pay: "", notes: "" };

function HospitalDashboard() {
  const navigate = useNavigate();
  const [duties, setDuties] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [showForm, setShowForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [hospitalName, setHospitalName] = useState("");
  const [hospitalEmail, setHospitalEmail] = useState("");
  const [hospitalId, setHospitalId] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showMenu, setShowMenu] = useState(false);
  const [overview, setOverview] = useState({});
  const [coverByDuty, setCoverByDuty] = useState({});
  const [showConsultForm, setShowConsultForm] = useState(false);
  const [consultForm, setConsultForm] = useState(emptyConsultForm);
  const [submittingConsult, setSubmittingConsult] = useState(false);
  const [showTechForm, setShowTechForm] = useState(false);
  const [techForm, setTechForm] = useState(emptyForm);
  const [submittingTech, setSubmittingTech] = useState(false);
  const [selectedTechCategory, setSelectedTechCategory] = useState("");
  const [departments, setDepartments] = useState([]);
  const [postDept, setPostDept] = useState("");
  const [deptFilter, setDeptFilter] = useState("all");
  const [bannerMin, setBannerMin] = useState(false);
  const [flashId, setFlashId] = useState(null);

  useEffect(() => { fetchHospitalData(); }, []);
  // New applicants and notifications appear without a reload.
  useAutoRefresh(() => { fetchDuties(hospitalId, true); fetchNotifications(hospitalId); }, { enabled: !!hospitalId });

  const fetchHospitalData = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { navigate("/login"); return; }
    setHospitalId(user.id);
    const { data } = await supabase.from("hospitals").select("hospital_name, status, email").eq("id", user.id).single();
    if (!data || data.status === "frozen" || data.status === "rejected") {
      await supabase.auth.signOut(); navigate("/login"); return;
    }
    setHospitalName(data.hospital_name);
    const { data: depts } = await supabase.from("hospital_departments").select("id, department_name").eq("hospital_id", user.id).order("department_name");
    setDepartments(depts || []);
    setHospitalEmail(data.email);
    fetchDuties(user.id);
    fetchNotifications(user.id);
  };

  const fetchDuties = async (uid, quiet = false) => {
    if (!quiet) setLoading(true);
    const [{ data, error }, { data: ov }, { data: covers }] = await Promise.all([
      supabase.from("locum_duties").select("*")
        .eq("hospital_id", uid).eq("completed", false)
        .or("booking_status.is.null,booking_status.neq.cancelled")
        .order("created_at", { ascending: false }),
      supabase.rpc("get_duty_overview"),
      supabase.rpc("get_hospital_cover_requests"),
    ]);
    if (!error) setDuties((data || []).filter(d => d.booking_status !== "expired"));
    setOverview(Object.fromEntries((ov || []).map(o => [o.duty_id, o])));
    setCoverByDuty(Object.fromEntries((covers || []).map(c => [c.duty_id, c])));
    setLoading(false);
  };

  const fetchNotifications = async (uid) => {
    const { data } = await supabase.from("notifications").select("*").eq("user_id", uid).order("created_at", { ascending: false });
    setNotifications(data || []);
    setUnreadCount((data || []).filter(n => !n.read).length);
  };

  const markAllRead = async () => {
    await supabase.from("notifications").update({ read: true }).eq("user_id", hospitalId);
    fetchNotifications(hospitalId);
  };

  const handle = (e) => setForm({ ...form, [e.target.name]: e.target.value });
  const addQual = (q) => setForm({ ...form, qualifications: [...form.qualifications, q] });
  const removeQual = (q) => setForm({ ...form, qualifications: form.qualifications.filter(x => x !== q) });

  const submit = async () => {
    if (form.qualifications.length === 0) { alert(showForm === "nurse" ? "Please select a duty area." : "Please select at least one qualification."); return; }
    if (showForm === "nurse" && form.qualifications[0] === "OT") { alert("Please select an OT specialty (General Surgery, Orthopaedics, Neurosurgery, or OBG)."); return; }
    if (!form.date || !form.start_time || !form.end_time || !form.pay) { alert("Please fill in all required fields."); return; }
    setSubmitting(true);
    const grossPay = parseFloat(form.pay);
    const platformFee = Math.round(grossPay * 0.2);
    const platformRevenue = Math.round(platformFee / 1.18);
    const gstOnFee = platformFee - platformRevenue;
    const { data: posted, error } = await supabase.from("locum_duties").insert({
      hospital_id: hospitalId,
      department_id: postDept || null,
      date: form.date, start_time: form.start_time, end_time: form.end_time,
      qualification: form.qualifications[0], qualifications: form.qualifications,
      pay: grossPay, gross_pay: grossPay, platform_fee: platformFee,
      gst_on_fee: gstOnFee, notes: form.notes,
      booked: false, completed: false, booking_status: "open", payment_status: "unpaid",
      duty_type: showForm,
    }).select("id").single();
    if (error) {
      alert("Error posting duty: " + error.message);
    } else {
      notifyNewDuty(posted.id);
      alert("Duty posted successfully!");
      setForm(emptyForm); setShowForm(null);
      fetchDuties(hospitalId);
    }
    setSubmitting(false);
  };

  const handleConsult = (e) => setConsultForm({ ...consultForm, [e.target.name]: e.target.value });

  const submitConsult = async () => {
    if (!consultForm.qualification) { alert("Please select a specialty."); return; }
    if (!consultForm.date || !consultForm.slot || !consultForm.pay) { alert("Please fill in all required fields."); return; }
    setSubmittingConsult(true);
    const perConsultPay = parseFloat(consultForm.pay);
    const grossPay = perConsultPay * 3;
    const platformFee = Math.round(grossPay * 0.2);
    const { start_time, end_time } = SLOT_TIMES[consultForm.slot];
    const { data: posted, error } = await supabase.from("locum_duties").insert({
      hospital_id: hospitalId,
      department_id: postDept || null,
      duty_type: "consultation",
      qualification: consultForm.qualification,
      qualifications: [consultForm.qualification],
      date: consultForm.date,
      start_time, end_time,
      pay: perConsultPay,
      gross_pay: grossPay,
      platform_fee: platformFee,
      notes: consultForm.notes,
      booked: false, completed: false, booking_status: "open", payment_status: "unpaid",
    }).select("id").single();
    if (error) {
      alert("Error posting consultation: " + error.message);
    } else {
      notifyNewDuty(posted.id);
      alert("Consultation posted successfully!");
      setConsultForm(emptyConsultForm);
      setShowConsultForm(false);
      fetchDuties(hospitalId);
    }
    setSubmittingConsult(false);
  };

  const handleTech = (e) => setTechForm({ ...techForm, [e.target.name]: e.target.value });

  const submitTech = async () => {
    if (!selectedTechCategory) { alert("Please select a technician category."); return; }
    if (!techForm.date || !techForm.start_time || !techForm.end_time || !techForm.pay) { alert("Please fill in all required fields."); return; }
    setSubmittingTech(true);
    const grossPay = parseFloat(techForm.pay);
    const platformFee = Math.round(grossPay * 0.2);
    const { data: posted, error } = await supabase.from("locum_duties").insert({
      hospital_id: hospitalId,
      department_id: postDept || null,
      duty_type: "technician",
      qualification: selectedTechCategory,
      qualifications: [selectedTechCategory],
      date: techForm.date,
      start_time: techForm.start_time,
      end_time: techForm.end_time,
      pay: grossPay, gross_pay: grossPay, platform_fee: platformFee,
      notes: techForm.notes,
      booked: false, completed: false, booking_status: "open", payment_status: "unpaid",
    }).select("id").single();
    if (error) {
      alert("Error posting duty: " + error.message);
    } else {
      notifyNewDuty(posted.id);
      alert("Technician duty posted!");
      setTechForm(emptyForm);
      setSelectedTechCategory("");
      setShowTechForm(false);
      fetchDuties(hospitalId);
    }
    setSubmittingTech(false);
  };

  const logout = async () => { await supabase.auth.signOut(); navigate("/"); };

  const getStatusLabel = (duty) => {
    if (duty.booking_status === "confirmed") return <span className="status-badge status-confirmed">✅ Confirmed</span>;
    if (duty.booking_status === "expired") return <span className="status-badge" style={{ background: "#f5f5f5", color: "#999" }}>Closed</span>;
    if (overview[duty.id]?.paid) return <span className="status-badge status-pending">Paid — select an applicant</span>;
    return <span className="status-badge status-open">Open</span>;
  };

  // Duties that cannot move forward until the main account acts.
  const dutyStart = (d) => new Date(`${d.date}T${(d.start_time || "00:00").slice(0, 5)}:00+05:30`);
  const now = new Date();
  const needsPay = duties
    .filter(d => d.booking_status === "open" && overview[d.id]?.applicants > 0 && !overview[d.id]?.paid && dutyStart(d) > now)
    .sort((a, b) => dutyStart(a) - dutyStart(b));
  const needsSelect = duties
    .filter(d => d.booking_status === "open" && overview[d.id]?.paid && overview[d.id]?.outcome === "pending")
    .sort((a, b) => dutyStart(a) - dutyStart(b));
  const feeDue = needsPay.reduce((t, d) => t + (Number(d.platform_fee) || 0), 0);
  const deptName = (d) => departments.find(x => x.id === d.department_id)?.department_name;
  const jumpTo = (d) => {
    setDeptFilter("all");
    setFlashId(d.id);
    setTimeout(() => document.getElementById(`duty-${d.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
    setTimeout(() => setFlashId(null), 3000);
  };
  const actionCount = needsPay.length + needsSelect.length;

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: `20px 16px ${actionCount ? 200 : 60}px` }}>
      <style>{`
        @keyframes lc-pulse { 0%,100% { box-shadow: 0 10px 30px rgba(192,57,43,.35); } 50% { box-shadow: 0 10px 40px rgba(192,57,43,.65); } }
        @keyframes lc-flash { 0%,100% { outline-color: transparent; } 50% { outline-color: #e67e22; } }
      `}</style>

      {actionCount > 0 && (bannerMin ? (
        <button onClick={() => setBannerMin(false)} style={{
          position: "fixed", right: 16, bottom: 16, zIndex: 1000, padding: "12px 18px", borderRadius: 30, border: "none",
          background: "#c0392b", color: "white", fontWeight: 700, fontSize: 15, cursor: "pointer", animation: "lc-pulse 2s infinite",
        }}>⚠️ {actionCount} duty{actionCount > 1 ? " needs" : " needs"} action</button>
      ) : (
        <div role="alert" style={{
          position: "fixed", left: "50%", transform: "translateX(-50%)", bottom: 16, zIndex: 1000,
          width: "min(860px, calc(100% - 24px))", boxSizing: "border-box", background: "#fff", borderRadius: 16,
          border: "2px solid #c0392b", padding: "14px 16px", animation: "lc-pulse 2s infinite", maxHeight: "45vh", overflowY: "auto",
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
            <div>
              <div style={{ color: "#c0392b", fontWeight: 800, fontSize: 17 }}>
                ⚠️ {needsPay.length > 0
                  ? `${needsPay.length} dut${needsPay.length > 1 ? "ies are" : "y is"} waiting for payment — Rs.${feeDue.toLocaleString("en-IN")} due`
                  : `${needsSelect.length} paid dut${needsSelect.length > 1 ? "ies need" : "y needs"} an applicant selected`}
              </div>
              <div style={{ color: "#555", fontSize: 13, marginTop: 2 }}>
                Professionals have applied, but nothing moves forward until the main account {needsPay.length > 0 ? "pays the platform fee" : "selects an applicant"}. Departments cannot pay.
              </div>
            </div>
            <button onClick={() => setBannerMin(true)} title="Minimise" style={{ background: "none", border: "none", fontSize: 20, color: "#888", cursor: "pointer", lineHeight: 1 }}>–</button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10 }}>
            {[...needsPay.map(d => [d, "pay"]), ...needsSelect.map(d => [d, "select"])].map(([d, kind]) => (
              <div key={d.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, background: kind === "pay" ? "#fdecea" : "#fff4e5", borderRadius: 10, padding: "8px 12px", flexWrap: "wrap" }}>
                <div style={{ fontSize: 14, color: "#1e3a5f" }}>
                  <strong>{d.qualification}</strong>{deptName(d) ? ` · ${deptName(d)}` : ""} · {formatDate(d.date)}, {d.start_time}
                  <span style={{ color: "#777" }}> · {overview[d.id]?.applicants} applied</span>
                  <span style={{ color: "#c0392b" }}>{pickBy(d) > now
                    ? ` · pick by ${pickBy(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`
                    : " · under 12 hours: picks are requests the professional may decline"}</span>
                </div>
                <button onClick={() => jumpTo(d)} style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: kind === "pay" ? "#c0392b" : "#e67e22", color: "white", fontWeight: 700, cursor: "pointer", fontSize: 13, whiteSpace: "nowrap" }}>
                  {kind === "pay" ? `Pay Rs.${Number(d.platform_fee || 0).toLocaleString("en-IN")} →` : "Select applicant →"}
                </button>
              </div>
            ))}
          </div>
        </div>
      ))}

      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 28, paddingTop: 16, flexWrap: "wrap", gap: 16 }}>
        <div>
          <h1 style={{ color: "#1e3a5f", fontSize: 28, fontWeight: 700, margin: 0 }}>Hospital Dashboard</h1>
          {hospitalName && <p style={{ color: "#888", fontSize: 14, margin: "4px 0 0" }}>{hospitalName}</p>}
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <button onClick={() => navigate("/hospital/locums")} style={{ padding: "10px 0", width: 110, border: "none", borderRadius: 8, background: "#1e3a5f", color: "white", cursor: "pointer", fontSize: 14, fontWeight: 500, textAlign: "center" }}>My Locums</button>
          <button onClick={() => navigate("/hospital/profile")} style={{ padding: "10px 0", width: 110, border: "none", borderRadius: 8, background: "#1e3a5f", color: "white", cursor: "pointer", fontSize: 14, fontWeight: 500, textAlign: "center" }}>Profile</button>
          <div style={{ position: "relative" }}>
            <button onClick={() => setShowMenu(!showMenu)} style={{ position: "relative", padding: "10px 16px", background: "#1e3a5f", color: "white", border: "none", borderRadius: 8, fontSize: 20, cursor: "pointer", lineHeight: 1 }}>
              {unreadCount > 0 && <span style={{ position: "absolute", top: 6, right: 6, width: 8, height: 8, background: "#e74c3c", borderRadius: "50%" }} />}
              ⋮
            </button>
            {showMenu && (
              <div style={{ position: "absolute", top: "calc(100% + 8px)", right: 0, background: "white", borderRadius: 12, boxShadow: "0 8px 24px rgba(0,0,0,0.15)", zIndex: 200, minWidth: 180, overflow: "hidden" }}>
                <button onClick={() => { setShowNotifications(!showNotifications); markAllRead(); setShowMenu(false); }} style={{ width: "100%", padding: "14px 18px", background: "none", border: "none", textAlign: "left", fontSize: 14, color: "#333", cursor: "pointer", borderBottom: "1px solid #f0f0f0" }}>
                  🔔 Notifications {unreadCount > 0 && <span style={{ background: "#e74c3c", color: "white", borderRadius: 20, padding: "2px 7px", fontSize: 11, fontWeight: 700 }}>{unreadCount}</span>}
                </button>
                <button onClick={() => { navigate("/help"); setShowMenu(false); }} style={{ width: "100%", padding: "14px 18px", background: "none", border: "none", textAlign: "left", fontSize: 14, color: "#333", cursor: "pointer", borderBottom: "1px solid #f0f0f0" }}>❓ Help</button>
                <button onClick={logout} style={{ width: "100%", padding: "14px 18px", background: "none", border: "none", textAlign: "left", fontSize: 14, color: "#e74c3c", cursor: "pointer" }}>🚪 Logout</button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Notifications */}
      {showNotifications && (
        <div style={{ background: "white", borderRadius: 12, padding: 20, marginBottom: 24, boxShadow: "0 2px 12px rgba(0,0,0,0.08)" }}>
          <h3 style={{ color: "#1e3a5f", marginBottom: 16, fontSize: 16 }}>🔔 Notifications</h3>
          {notifications.length === 0 ? <p style={{ color: "#888", fontSize: 14 }}>No notifications yet</p> :
            notifications.map(n => (
              <div key={n.id} style={{ padding: "12px 0", borderBottom: "1px solid #f0f0f0", borderLeft: n.read ? "none" : "3px solid #1e3a5f", paddingLeft: n.read ? 0 : 10 }}>
                <p style={{ fontWeight: 600, color: "#1e3a5f", fontSize: 14, marginBottom: 4 }}>{n.title}</p>
                <p style={{ color: "#555", fontSize: 13, marginBottom: 4, lineHeight: 1.5 }}>{n.message}</p>
                <p style={{ color: "#aaa", fontSize: 12 }}>{new Date(n.created_at).toLocaleDateString()}</p>
              </div>
            ))}
        </div>
      )}

      {/* Post Buttons */}
      <div style={{ display: "flex", gap: 12, marginBottom: 32, flexDirection: "column" }}>
        <button onClick={() => { setShowForm(showForm === "doctor" ? null : "doctor"); setForm(emptyForm); setShowConsultForm(false); setShowTechForm(false); }}
          style={{ padding: "16px 20px", background: "#1e3a5f", color: "white", border: "none", borderRadius: 10, fontSize: 15, fontWeight: 600, cursor: "pointer", width: "100%" }}>
          {showForm === "doctor" ? "Cancel" : "+ Post Doctor Locum"}
        </button>
        <button onClick={() => { setShowForm(showForm === "nurse" ? null : "nurse"); setForm(emptyForm); setShowConsultForm(false); setShowTechForm(false); }}
          style={{ padding: "16px 20px", background: "#6a0dad", color: "white", border: "none", borderRadius: 10, fontSize: 15, fontWeight: 600, cursor: "pointer", width: "100%" }}>
          {showForm === "nurse" ? "Cancel" : "+ Post Nurse Locum"}
        </button>
        <button onClick={() => { setShowConsultForm(!showConsultForm); setShowForm(null); setShowTechForm(false); setConsultForm(emptyConsultForm); }}
          style={{ padding: "16px 20px", background: "#1565c0", color: "white", border: "none", borderRadius: 10, fontSize: 15, fontWeight: 600, cursor: "pointer", width: "100%" }}>
          {showConsultForm ? "Cancel" : "+ Post Specialist Consultation"}
        </button>
        <button onClick={() => { setShowTechForm(!showTechForm); setShowForm(null); setShowConsultForm(false); setTechForm(emptyForm); setSelectedTechCategory(""); }}
          style={{ padding: "16px 20px", background: "#00695c", color: "white", border: "none", borderRadius: 10, fontSize: 15, fontWeight: 600, cursor: "pointer", width: "100%" }}>
          {showTechForm ? "Cancel" : "+ Post Technician Locum"}
        </button>
      </div>

      {/* Consultation Form */}
      {showConsultForm && (
        <div style={{ background: "white", borderRadius: 16, padding: "20px 16px", marginBottom: 32, boxShadow: "0 2px 16px rgba(0,0,0,0.08)", width: "100%", boxSizing: "border-box" }}>
          <h2 style={{ color: "#1565c0", marginBottom: 8, fontSize: 20 }}>Post a Specialist Consultation</h2>
          <div style={{ background: "#e3f2fd", border: "1px solid #1565c0", borderRadius: 8, padding: "10px 14px", marginBottom: 16, fontSize: 13, color: "#1565c0" }}>
            🏥 For admitted in-patients needing a specialist opinion. Minimum 3 sessions: initial consult, review with investigations, and discharge advice.
          </div>

          <div style={fieldStyle}>
            <label style={labelStyle}>Specialty Required</label>
            <select name="qualification" value={consultForm.qualification} onChange={handleConsult} style={inputStyle}>
              <option value="">Select a specialty...</option>
              {CONSULTATION_SPECIALTIES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          <div style={fieldStyle}>
            <label style={labelStyle}>Date of First Consultation</label>
            <input name="date" type="date" value={consultForm.date} onChange={handleConsult} style={inputStyle} />
          </div>

          <div style={fieldStyle}>
            <label style={labelStyle}>Preferred Time Slot</label>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              {CONSULT_SLOTS.map(slot => (
                <button key={slot} type="button" onClick={() => setConsultForm({ ...consultForm, slot })}
                  style={{ padding: "10px 18px", borderRadius: 8, border: `2px solid ${consultForm.slot === slot ? "#1565c0" : "#ddd"}`,
                    background: consultForm.slot === slot ? "#1565c0" : "white", color: consultForm.slot === slot ? "white" : "#333",
                    fontWeight: consultForm.slot === slot ? 700 : 400, cursor: "pointer", fontSize: 14 }}>
                  {slot}
                </button>
              ))}
            </div>
          </div>

          <div style={fieldStyle}>
            <label style={labelStyle}>Fee per Consultation (Rs.)</label>
            <input name="pay" type="number" placeholder="e.g. 2000" value={consultForm.pay} onChange={handleConsult} style={inputStyle} />
            {consultForm.pay && parseFloat(consultForm.pay) > 0 && (
              <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ background: "#e8f5e9", color: "#2e7d32", padding: "10px 14px", borderRadius: 8, fontSize: 13, display: "flex", justifyContent: "space-between" }}>
                  <span>👨‍⚕️ Specialist receives (total 3 sessions)</span>
                  <span>Rs.{(parseFloat(consultForm.pay) * 3).toLocaleString()}</span>
                </div>
                <div style={{ background: "#e3f2fd", color: "#1565c0", padding: "10px 14px", borderRadius: 8, fontSize: 13, display: "flex", justifyContent: "space-between" }}>
                  <span>🏢 Platform fee (20%, incl. GST)</span>
                  <span>Rs.{Math.round(parseFloat(consultForm.pay) * 3 * 0.2).toLocaleString()}</span>
                </div>
              </div>
            )}
          </div>

          {departments.length > 0 && (
            <div style={fieldStyle}>
              <label style={labelStyle}>Department</label>
              <select value={postDept} onChange={(e) => setPostDept(e.target.value)} style={inputStyle}>
                <option value="">Whole hospital (no department)</option>
                {departments.map(d => <option key={d.id} value={d.id}>{d.department_name}</option>)}
              </select>
              <p style={{ fontSize: 12, color: "#888", margin: "4px 0 0" }}>The chosen department can see and manage this duty from its own login.</p>
            </div>
          )}

          <div style={fieldStyle}>
            <label style={labelStyle}>Additional Notes (optional)</label>
            <textarea name="notes" placeholder="e.g. Patient has lupus nephritis, admitted for 5 days..." value={consultForm.notes} onChange={handleConsult} rows={3} style={inputStyle} />
          </div>

          <button type="button" onClick={submitConsult} disabled={submittingConsult}
            style={{ width: "100%", padding: 14, background: submittingConsult ? "#aaa" : "#1565c0", color: "white", border: "none", borderRadius: 10, fontSize: 16, fontWeight: 600, cursor: submittingConsult ? "not-allowed" : "pointer", marginTop: 8 }}>
            {submittingConsult ? "Posting..." : "Post Consultation Request"}
          </button>
        </div>
      )}

      {/* Technician Form */}
      {showTechForm && (
        <div style={{ background: "white", borderRadius: 16, padding: "20px 16px", marginBottom: 32, boxShadow: "0 2px 16px rgba(0,0,0,0.08)", width: "100%", boxSizing: "border-box" }}>
          <h2 style={{ color: "#00695c", marginBottom: 8, fontSize: 20 }}>Post a Technician Locum Duty</h2>
          <div style={{ background: "#e0f2f1", border: "1px solid #00695c", borderRadius: 8, padding: "10px 14px", marginBottom: 16, fontSize: 13, color: "#004d40" }}>
            ℹ️ Duty goes live immediately. When a technician accepts, you'll be notified to pay the platform fee (20% of duty pay) within 4 hours.
          </div>

          <div style={fieldStyle}>
            <label style={labelStyle}>Category</label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {TECH_CATEGORIES.map(cat => (
                <button key={cat} type="button" onClick={() => setSelectedTechCategory(cat)}
                  style={{ padding: "9px 16px", borderRadius: 20, border: `2px solid ${selectedTechCategory === cat ? "#00695c" : "#ddd"}`,
                    background: selectedTechCategory === cat ? "#00695c" : "white", color: selectedTechCategory === cat ? "white" : "#333",
                    fontWeight: selectedTechCategory === cat ? 700 : 400, cursor: "pointer", fontSize: 14 }}>
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div style={fieldStyle}>
            <label style={labelStyle}>Date</label>
            <input name="date" type="date" required onChange={handleTech} value={techForm.date} style={inputStyle} />
          </div>
          <div style={fieldStyle}>
            <label style={labelStyle}>Start Time</label>
            <input name="start_time" type="time" required onChange={handleTech} value={techForm.start_time} style={inputStyle} />
          </div>
          <div style={fieldStyle}>
            <label style={labelStyle}>End Time</label>
            <input name="end_time" type="time" required onChange={handleTech} value={techForm.end_time} style={inputStyle} />
          </div>

          <div style={fieldStyle}>
            <label style={labelStyle}>Pay to Technician (Rs.)</label>
            <input name="pay" type="number" placeholder="e.g. 3000" required onChange={handleTech} value={techForm.pay} style={inputStyle} />
            {techForm.pay && parseFloat(techForm.pay) > 0 && (
              <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ background: "#e8f5e9", color: "#2e7d32", padding: "10px 14px", borderRadius: 8, fontSize: 13, display: "flex", justifyContent: "space-between" }}>
                  <span>🔬 Technician receives</span>
                  <span>Rs.{parseFloat(techForm.pay).toLocaleString()}</span>
                </div>
                <div style={{ background: "#e0f2f1", color: "#00695c", padding: "10px 14px", borderRadius: 8, fontSize: 13, display: "flex", justifyContent: "space-between" }}>
                  <span>🏢 Platform fee (20%, incl. GST)</span>
                  <span>Rs.{Math.round(parseFloat(techForm.pay) * 0.2).toLocaleString()}</span>
                </div>
              </div>
            )}
          </div>

          {departments.length > 0 && (
            <div style={fieldStyle}>
              <label style={labelStyle}>Department</label>
              <select value={postDept} onChange={(e) => setPostDept(e.target.value)} style={inputStyle}>
                <option value="">Whole hospital (no department)</option>
                {departments.map(d => <option key={d.id} value={d.id}>{d.department_name}</option>)}
              </select>
              <p style={{ fontSize: 12, color: "#888", margin: "4px 0 0" }}>The chosen department can see and manage this duty from its own login.</p>
            </div>
          )}

          <div style={fieldStyle}>
            <label style={labelStyle}>Additional Notes (optional)</label>
            <textarea name="notes" placeholder="Any special requirements..." onChange={handleTech} value={techForm.notes} rows={3} style={inputStyle} />
          </div>

          <button type="button" onClick={submitTech} disabled={submittingTech}
            style={{ width: "100%", padding: 14, background: submittingTech ? "#aaa" : "#00695c", color: "white", border: "none", borderRadius: 10, fontSize: 16, fontWeight: 600, cursor: submittingTech ? "not-allowed" : "pointer", marginTop: 8 }}>
            {submittingTech ? "Posting..." : "Post Technician Duty"}
          </button>
        </div>
      )}

      {/* Post Form */}
      {showForm && (
        <div style={{ background: "white", borderRadius: 16, padding: "20px 16px", marginBottom: 32, boxShadow: "0 2px 16px rgba(0,0,0,0.08)", width: "100%", boxSizing: "border-box" }}>
          <h2 style={{ color: "#1e3a5f", marginBottom: 20, fontSize: 20 }}>Post a {showForm === "nurse" ? "Nurse" : "Doctor"} Locum Duty</h2>

          {showForm === "nurse" && (
            <div style={{ background: "#f3e5f5", border: "1px solid #6a0dad", borderRadius: 8, padding: "10px 14px", marginBottom: 16, fontSize: 13, color: "#4a0080" }}>
              💜 You are posting a <strong>Nurse Locum</strong> duty
            </div>
          )}

          <div style={{ background: "#e3f2fd", border: "1px solid #1565c0", borderRadius: 8, padding: "10px 14px", marginBottom: 16, fontSize: 13, color: "#1565c0" }}>
            ℹ️ Duty goes live immediately. When a doctor/nurse accepts, you'll be notified to pay the platform fee (20% of duty pay) to confirm. You have 4 hours to pay, after which the duty is cancelled.
          </div>

          <div style={fieldStyle}>
            <label style={labelStyle}>Date</label>
            <input name="date" type="date" required onChange={handle} value={form.date} style={inputStyle} />
          </div>

          <div style={fieldStyle}>
            <label style={labelStyle}>Start Time</label>
            <input name="start_time" type="time" required onChange={handle} value={form.start_time} style={inputStyle} />
          </div>

          <div style={fieldStyle}>
            <label style={labelStyle}>End Time</label>
            <input name="end_time" type="time" required onChange={handle} value={form.end_time} style={inputStyle} />
          </div>

          <div style={fieldStyle}>
            <label style={labelStyle}>
              {showForm === "nurse" ? "Duty Area" : "Required Qualifications"}{" "}
              {showForm !== "nurse" && form.qualifications.length > 0 && <span style={{ color: "#27ae60", fontSize: 13, textTransform: "none" }}>({form.qualifications.length} selected)</span>}
            </label>
            {showForm === "nurse" ? (
              <NursingAreaPicker
                selected={form.qualifications}
                onSelect={(areas) => setForm({ ...form, qualifications: areas })}
              />
            ) : (
              <>
                {isRadiology(form.qualifications) && (
                  <div style={{ background: "#fff8e1", border: "1px solid #ffcc02", borderRadius: 8, padding: "10px 14px", fontSize: 13, color: "#795500", marginBottom: 8 }}>
                    ⚠️ <strong>PCPNDT Notice:</strong> Select <strong>"with PCPNDT Certification"</strong> if this duty involves ultrasound examinations.
                  </div>
                )}
                <QualificationPicker
                  qualifications={allQualifications}
                  selected={form.qualifications}
                  onAdd={addQual}
                  onRemove={removeQual}
                />
              </>
            )}
          </div>

          <div style={fieldStyle}>
            <label style={labelStyle}>Pay to {showForm === "nurse" ? "Nurse" : "Doctor"} (Rs.)</label>
            <input name="pay" type="number" placeholder="e.g. 10000" required onChange={handle} value={form.pay} style={inputStyle} />
            {form.pay && parseFloat(form.pay) > 0 && (
              <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ background: "#e8f5e9", color: "#2e7d32", padding: "10px 14px", borderRadius: 8, fontSize: 13, display: "flex", justifyContent: "space-between" }}>
                  <span>👨‍⚕️ {showForm === "nurse" ? "Nurse" : "Doctor"} receives</span>
                  <span>Rs.{parseFloat(form.pay).toLocaleString()}</span>
                </div>
                <div style={{ background: "#e3f2fd", color: "#1565c0", padding: "10px 14px", borderRadius: 8, fontSize: 13, display: "flex", justifyContent: "space-between" }}>
                  <span>🏢 Platform fee (20%, incl. GST)</span>
                  <span>Rs.{Math.round(parseFloat(form.pay) * 0.2).toLocaleString()}</span>
                </div>
              </div>
            )}
          </div>

          {departments.length > 0 && (
            <div style={fieldStyle}>
              <label style={labelStyle}>Department</label>
              <select value={postDept} onChange={(e) => setPostDept(e.target.value)} style={inputStyle}>
                <option value="">Whole hospital (no department)</option>
                {departments.map(d => <option key={d.id} value={d.id}>{d.department_name}</option>)}
              </select>
              <p style={{ fontSize: 12, color: "#888", margin: "4px 0 0" }}>The chosen department can see and manage this duty from its own login.</p>
            </div>
          )}

          <div style={fieldStyle}>
            <label style={labelStyle}>Additional Notes (optional)</label>
            <textarea name="notes" placeholder="Any special requirements..." onChange={handle} value={form.notes} rows={3} style={inputStyle} />
          </div>

          <button type="button" onClick={submit} disabled={submitting}
            style={{ width: "100%", padding: 14, background: submitting ? "#aaa" : "#1e3a5f", color: "white", border: "none", borderRadius: 10, fontSize: 16, fontWeight: 600, cursor: submitting ? "not-allowed" : "pointer", marginTop: 8 }}>
            {submitting ? "Posting..." : "Post Duty"}
          </button>
        </div>
      )}

      {/* Posted Duties */}
      <h2 style={{ color: "#1e3a5f", fontSize: 22, fontWeight: 700, marginBottom: 16 }}>Posted Duties</h2>
      {departments.length > 0 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
          {[["all", "All"], ["none", "Whole hospital"], ...departments.map(d => [d.id, d.department_name])].map(([key, label]) => {
            const count = key === "all" ? duties.length : duties.filter(d => (key === "none" ? !d.department_id : d.department_id === key)).length;
            const on = deptFilter === key;
            return (
              <button key={key} onClick={() => setDeptFilter(key)} style={{
                padding: "6px 14px", borderRadius: 20, fontSize: 13, fontWeight: 600, cursor: "pointer",
                border: on ? "1px solid #1e3a5f" : "1px solid #d0d7e2", background: on ? "#1e3a5f" : "white", color: on ? "white" : "#1e3a5f",
              }}>{label} ({count})</button>
            );
          })}
        </div>
      )}
      {loading ? <p style={{ color: "#888" }}>Loading...</p> :
        duties.length === 0 ? <p style={{ color: "#888", textAlign: "center", padding: "40px 20px" }}>No duties posted yet.</p> : (
        <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 16 }}>
          {duties.filter(d => deptFilter === "all" || (deptFilter === "none" ? !d.department_id : d.department_id === deptFilter)).map((duty) => {
            const isConfirmed = duty.booking_status === "confirmed";
            const isExpired = duty.booking_status === "expired";
            return (
              <div key={duty.id} id={`duty-${duty.id}`} style={{ outline: flashId === duty.id ? "3px solid #e67e22" : "3px solid transparent", animation: flashId === duty.id ? "lc-flash 0.8s 3" : "none", background: "white", borderRadius: 12, padding: 18, boxShadow: "0 2px 10px rgba(0,0,0,0.07)", opacity: isExpired ? 0.6 : 1, borderLeft: isConfirmed ? "4px solid #27ae60" : overview[duty.id]?.applicants ? "4px solid #f39c12" : "none" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12, gap: 10 }}>
                  <h3 style={{ color: "#1e3a5f", fontSize: 15, fontWeight: 600, flex: 1, lineHeight: 1.4, margin: 0 }}>
                    {duty.qualifications && duty.qualifications.length > 1 ? `${duty.qualifications.length} Qualifications` : duty.qualification}
                  </h3>
                  <span style={{ background: "#e8f5e9", color: "#2e7d32", padding: "4px 10px", borderRadius: 20, fontWeight: 700, fontSize: 13, whiteSpace: "nowrap" }}>
                    Rs.{(duty.gross_pay || duty.pay).toLocaleString()}
                  </span>
                </div>
                <div>
                  <p style={{ color: "#555", fontSize: 14, marginBottom: 6 }}>📅 {formatDate(duty.date)}</p>
                  <p style={{ color: "#555", fontSize: 14, marginBottom: 6 }}>🕐 {duty.start_time} - {duty.end_time}</p>
                  {duty.department_id && departments.find(d => d.id === duty.department_id) && (
                    <p style={{ color: "#555", fontSize: 14, marginBottom: 6 }}>🏷️ {departments.find(d => d.id === duty.department_id).department_name}{duty.posted_by_department ? " · posted by department" : ""}</p>
                  )}
                  {duty.duty_type === "nurse" && (
                    <span style={{ background: "#f3e5f5", color: "#6a0dad", padding: "2px 10px", borderRadius: 20, fontSize: 12, fontWeight: 600 }}>Nurse Duty</span>
                  )}
                  {duty.qualifications && duty.qualifications.length > 1 && (
                    <div style={{ marginTop: 6 }}>
                      {duty.qualifications.map(q => (
                        <span key={q} style={{ display: "inline-block", background: "#e3f2fd", color: "#1565c0", borderRadius: 20, padding: "2px 10px", fontSize: 12, marginRight: 4, marginBottom: 4 }}>{q}</span>
                      ))}
                    </div>
                  )}
                  {duty.notes && <p style={{ color: "#555", fontSize: 14, marginBottom: 6 }}>📝 {duty.notes}</p>}

                  <DutyApplicants
                    duty={duty}
                    overview={overview[duty.id]}
                    cover={coverByDuty[duty.id]}
                    payer={{ name: hospitalName, email: hospitalEmail }}
                    onChange={() => fetchDuties(hospitalId)}
                  />
                </div>
                {getStatusLabel(duty)}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default HospitalDashboard;
