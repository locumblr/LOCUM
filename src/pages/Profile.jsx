import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../supabaseClient";
import { downloadTaxInvoice, rupees, GST_STATES, GSTIN_PATTERN } from "../taxInvoice";
import { functionErrorMessage } from "../payments";
import PushSettings from "../PushSettings";
import "./Profile.css";
import "./ProProfile.css";

const doctorQualificationsList = [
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
  "BDS / MDS (Dentistry)", "B.Pharm / M.Pharm (Pharmacy)",
  "Diploma in Anaesthesiology (DA)", "Diploma in Child Health (DCH)",
  "Diploma in Obstetrics & Gynaecology (DGO)", "Diploma in Orthopaedics (D.Ortho)",
  "Diploma in Ophthalmology (DO)", "Diploma in ENT", "Diploma in Radiology (DMRD)",
  "Diploma in Radiology (DMRD) with PCPNDT Certification",
  "PCPNDT Certified Sonologist", "Fellowship in Emergency Medicine (FCEM)", "Other",
];

const nursingQualificationsList = [
  "GNM (General Nursing & Midwifery)", "B.Sc Nursing", "Post Basic B.Sc Nursing",
  "M.Sc Nursing", "Critical Care Nursing", "Operation Theatre Nursing",
  "Emergency & Trauma Nursing", "Paediatric Nursing", "Oncology Nursing",
  "Dialysis Nursing", "ICU Nursing", "NICU Nursing", "PICU Nursing",
  "Midwifery", "Community Health Nursing", "Psychiatric Nursing", "Other",
];

function DepartmentCard({ dept, onUpdatePay, onUpdatePassword }) {
  const [editingPay, setEditingPay] = useState(false);
  const [newPay, setNewPay] = useState(dept.fixed_pay || 0);
  const [editingPassword, setEditingPassword] = useState(false);
  const [newPassword, setNewPassword] = useState("");

  return (
    <div style={{ background: "white", borderRadius: 12, padding: 20, boxShadow: "0 2px 8px rgba(0,0,0,0.07)", marginBottom: 12, borderLeft: "4px solid #1e3a5f" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h4 style={{ color: "#1e3a5f", margin: "0 0 4px" }}>{dept.department_name}</h4>
          <p style={{ color: "#888", fontSize: 13, margin: 0 }}>Login Code: <strong style={{ color: "#1e3a5f" }}>{dept.department_code}</strong></p>
        </div>
        <div style={{ textAlign: "right" }}>
          <p style={{ fontSize: 12, color: "#888", margin: "0 0 4px" }}>Fixed Pay</p>
          {editingPay ? (
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input type="number" value={newPay} onChange={(e) => setNewPay(e.target.value)}
                style={{ width: 90, padding: "6px 10px", border: "1px solid #ccc", borderRadius: 6, fontSize: 14 }} />
              <button onClick={() => { onUpdatePay(dept.id, newPay); setEditingPay(false); }}
                style={{ padding: "6px 12px", background: "#27ae60", color: "white", border: "none", borderRadius: 6, cursor: "pointer", fontSize: 13 }}>Save</button>
              <button onClick={() => setEditingPay(false)}
                style={{ padding: "6px 12px", background: "#f0f0f0", color: "#555", border: "none", borderRadius: 6, cursor: "pointer", fontSize: 13 }}>Cancel</button>
            </div>
          ) : (
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <span style={{ fontWeight: 700, color: dept.fixed_pay > 0 ? "#2e7d32" : "#e74c3c", fontSize: 16 }}>
                {dept.fixed_pay > 0 ? `Rs.${parseFloat(dept.fixed_pay).toLocaleString()}` : "Not set"}
              </span>
              <button onClick={() => setEditingPay(true)}
                style={{ padding: "4px 10px", background: "#e3f2fd", color: "#1565c0", border: "none", borderRadius: 6, cursor: "pointer", fontSize: 12 }}>✏️ Edit</button>
            </div>
          )}
        </div>
      </div>
      {editingPassword ? (
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 12, flexWrap: "wrap" }}>
          <input type="text" value={newPassword} onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (min 6 chars)"
            style={{ flex: 1, padding: "8px 12px", border: "1px solid #ccc", borderRadius: 6, fontSize: 14, minWidth: 160 }} />
          <button onClick={() => { onUpdatePassword(dept.id, newPassword); setEditingPassword(false); setNewPassword(""); }}
            style={{ padding: "8px 14px", background: "#1e3a5f", color: "white", border: "none", borderRadius: 6, cursor: "pointer", fontSize: 13 }}>Save</button>
          <button onClick={() => { setEditingPassword(false); setNewPassword(""); }}
            style={{ padding: "8px 14px", background: "#f0f0f0", color: "#555", border: "none", borderRadius: 6, cursor: "pointer", fontSize: 13 }}>Cancel</button>
        </div>
      ) : (
        <button onClick={() => setEditingPassword(true)}
          style={{ marginTop: 10, padding: "6px 14px", background: "#f0f4f8", color: "#1e3a5f", border: "none", borderRadius: 6, cursor: "pointer", fontSize: 13 }}>
          🔑 Change Password
        </button>
      )}
    </div>
  );
}

function Profile() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("personal");
  const [role, setRole] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dutyHistory, setDutyHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [taxInvoices, setTaxInvoices] = useState([]);
  const [hospitalName, setHospitalName] = useState("");
  const [userId, setUserId] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [deptLoading, setDeptLoading] = useState(false);
  const [newDept, setNewDept] = useState({ name: "" });
  const [addingDept, setAddingDept] = useState(false);
  const [additionalQual, setAdditionalQual] = useState({ degree: "", certificate: null });
  const [addingQual, setAddingQual] = useState(false);
  const [additionalQuals, setAdditionalQuals] = useState([]);
  // Admin's credential review of this professional (never affects account access).
  const [review, setReview] = useState({ status: null, note: "" });
  const [documentUrl, setDocumentUrl] = useState(null);
  const [newDocument, setNewDocument] = useState(null);
  const [uploadingDocument, setUploadingDocument] = useState(false);

  const [personal, setPersonal] = useState({
    firstName: "", lastName: "", email: "",
    phone: "", hospitalName: "",
    address: "", registrationNumber: "", contactPerson: "",
  });
  const [qualification, setQualification] = useState({ degree: "", experience: "" });
  const [password, setPassword] = useState({ newPass: "", confirm: "" });

  useEffect(() => { fetchProfile(); }, []);

  const fetchProfile = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { navigate("/login"); return; }
    setUserId(user.id);
    const userRole = user.user_metadata?.role;
    setRole(userRole);
    if (userRole === "doctor") {
      const { data } = await supabase.from("doctors").select("*").eq("id", user.id).single();
      if (data) {
        setPersonal({ firstName: data.first_name || "", lastName: data.last_name || "", email: data.email || "", phone: data.phone || "" });
        setQualification({ degree: data.qualification || "", experience: data.experience || "" });
        setAdditionalQuals(data.additional_qualifications || []);
        setReview({ status: data.credential_review_status, note: data.credential_review_note || "" });
        setDocumentUrl(data.document_url);
      }
    } else if (userRole === "nurse") {
      const { data } = await supabase.from("nurses").select("*").eq("id", user.id).single();
      if (data) {
        setPersonal({ firstName: data.first_name || "", lastName: data.last_name || "", email: data.email || "", phone: data.phone || "" });
        setQualification({ degree: data.qualification || "", experience: data.experience || "" });
        setAdditionalQuals(data.additional_qualifications || []);
        setReview({ status: data.credential_review_status, note: data.credential_review_note || "" });
        setDocumentUrl(data.document_url);
      }
    } else if (userRole === "technician") {
      const { data } = await supabase.from("technicians").select("*").eq("id", user.id).single();
      if (data) {
        setPersonal({ firstName: data.first_name || "", lastName: data.last_name || "", email: data.email || "", phone: data.phone || "" });
        setQualification({ degree: data.qualification || "", experience: data.experience || "" });
        setReview({ status: data.credential_review_status, note: data.credential_review_note || "" });
        setDocumentUrl(data.document_url);
      }
    } else if (userRole === "hospital") {
      const { data } = await supabase.from("hospitals").select("*").eq("id", user.id).single();
      if (data) {
        setHospitalName(data.hospital_name || "");
        setPersonal({
          hospitalName: data.hospital_name || "",
          email: data.email || "",
          phone: data.phone || "",
          address: data.address || "",
          registrationNumber: data.registration_number || "",
          contactPerson: data.contact_person || "",
          gstin: data.gstin || "",
          billingState: data.billing_state_code || "29",
        });
      }
      fetchInvoices(user.id);
    }
    setLoading(false);
  };

  const fetchInvoices = async (uid) => {
    const { data: tax } = await supabase
      .from("tax_invoices").select("*").eq("hospital_id", uid)
      .order("issued_at", { ascending: false });
    setTaxInvoices(tax || []);
  };

  const fetchDepartments = async () => {
    setDeptLoading(true);
    const { data } = await supabase
      .from("hospital_departments").select("*").eq("hospital_id", userId)
      .order("created_at", { ascending: true });
    setDepartments(data || []);
    setDeptLoading(false);
  };

  const updateDeptFixedPay = async (deptId, newPay) => {
    await supabase.from("hospital_departments").update({ fixed_pay: parseFloat(newPay) }).eq("id", deptId);
    fetchDepartments();
  };

  const updateDeptPassword = async (deptId, newPass) => {
    if (!newPass || newPass.length < 6) { alert("Password must be at least 6 characters."); return; }
    const { error } = await supabase.rpc("set_department_password", { p_department_id: deptId, p_new_password: newPass });
    if (error) { alert(error.message); return; }
    alert("Password updated!");
    fetchDepartments();
  };

  const addDepartment = async (e) => {
    e.preventDefault();
    if (!newDept.name.trim()) return;
    setAddingDept(true);
    const { data, error } = await supabase.rpc("add_department", { p_name: newDept.name });
    if (error) { alert("Error: " + error.message); setAddingDept(false); return; }
    alert(`Department added!\nCode: ${data?.[0]?.department_code}\nDefault password: 123456 — ask the department to change it after their first login.`);
    setNewDept({ name: "" });
    fetchDepartments();
    setAddingDept(false);
  };

  const saveAdditionalQual = async (e) => {
    e.preventDefault();
    if (!additionalQual.degree) { alert("Please select a qualification."); return; }
    if (!additionalQual.certificate) { alert("Please upload the certificate for this qualification."); return; }
    setAddingQual(true);
    const { data: { user } } = await supabase.auth.getUser();
    const table = role === "nurse" ? "nurses" : "doctors";
    try {
      const fileExt = additionalQual.certificate.name.split('.').pop();
      const fileName = `${table}/${user.id}/cert_${Date.now()}.${fileExt}`;
      const { error: uploadError } = await supabase.storage.from("documents").upload(fileName, additionalQual.certificate);
      if (uploadError) throw uploadError;
      const newEntry = `${additionalQual.degree}||${fileName}`;
      const updated = [...additionalQuals, newEntry];
      await supabase.from(table).update({ additional_qualifications: updated }).eq("id", user.id);
      setAdditionalQuals(updated);
      alert("Qualification added! You will now also see duties that require it.");
      setAdditionalQual({ degree: "", certificate: null });
    } catch (err) {
      alert("Error: " + err.message);
    }
    setAddingQual(false);
  };

  const fetchHistory = async () => {
    setHistoryLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    if (role === "doctor" || role === "nurse") {
      const [{ data }, { data: bookings }] = await Promise.all([
        supabase.from("locum_duties").select("*").eq("booked_by", user.id).order("date", { ascending: false }),
        supabase.rpc("get_my_bookings"),
      ]);
      const byDuty = Object.fromEntries((bookings || []).map(b => [b.duty_id, b]));
      setDutyHistory((data || []).map(d => ({
        ...d, hospitals: { hospital_name: byDuty[d.id]?.hospital_name, address: byDuty[d.id]?.address },
      })));
    } else if (role === "hospital") {
      const [{ data }, { data: names }] = await Promise.all([
        supabase.from("locum_duties").select("*").eq("hospital_id", user.id).order("date", { ascending: false }),
        supabase.rpc("get_booked_names"),
      ]);
      const nameByDuty = Object.fromEntries((names || []).map(n => [n.duty_id, n.name]));
      setDutyHistory((data || []).map(d => ({ ...d, booked_name: nameByDuty[d.id] })));
    }
    setHistoryLoading(false);
  };

  const savePersonal = async (e) => {
    e.preventDefault();
    const { data: { user } } = await supabase.auth.getUser();
    if (role === "doctor" || role === "nurse") {
      const table = role === "nurse" ? "nurses" : "doctors";
      const { error } = await supabase.from(table).update({ first_name: personal.firstName, last_name: personal.lastName, phone: personal.phone }).eq("id", user.id);
      if (error) { alert("Error: " + error.message); return; }
    } else {
      const gstin = (personal.gstin || "").trim().toUpperCase();
      if (gstin && !GSTIN_PATTERN.test(gstin)) { alert("Please enter a valid 15-character GSTIN, or leave it blank."); return; }
      const { error } = await supabase.from("hospitals").update({
        hospital_name: personal.hospitalName, phone: personal.phone, address: personal.address, contact_person: personal.contactPerson,
        gstin: gstin || null, billing_state_code: gstin ? gstin.slice(0, 2) : personal.billingState,
      }).eq("id", user.id);
      if (error) { alert("Error: " + error.message); return; }
    }
    alert("Details updated successfully!");
  };

  const providerTable = { doctor: "doctors", nurse: "nurses", technician: "technicians" }[role];

  // Replaces the main registration/degree certificate. The database puts the
  // profile back into the admin's review list.
  const uploadNewDocument = async (e) => {
    e.preventDefault();
    if (!newDocument) { alert("Choose the file to upload."); return; }
    setUploadingDocument(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const ext = newDocument.name.split(".").pop();
      const path = `${providerTable}/${user.id}/document_${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from("documents").upload(path, newDocument);
      if (uploadError) throw uploadError;
      const { error } = await supabase.from(providerTable).update({ document_url: path }).eq("id", user.id);
      if (error) throw error;
      setDocumentUrl(path);
      setNewDocument(null);
      setReview({ status: "pending", note: "" });
      alert("Document uploaded. Thank you! LOCUM will review it.");
    } catch (err) {
      alert("Error: " + err.message);
    }
    setUploadingDocument(false);
  };

  const viewMyDocument = async () => {
    const { data, error } = await supabase.storage.from("documents").createSignedUrl(documentUrl, 60);
    if (error) { alert("Could not open the document: " + error.message); return; }
    window.open(data.signedUrl, "_blank");
  };

  const saveQualification = async (e) => {
    e.preventDefault();
    const { data: { user } } = await supabase.auth.getUser();
    const table = providerTable;
    const { error } = await supabase.from(table).update({ qualification: qualification.degree, experience: parseInt(qualification.experience) }).eq("id", user.id);
    if (error) { alert("Error: " + error.message); return; }
    alert("Qualification updated successfully!");
  };

  const savePassword = async (e) => {
    e.preventDefault();
    if (password.newPass !== password.confirm) { alert("Passwords do not match!"); return; }
    const { error } = await supabase.auth.updateUser({ password: password.newPass });
    if (error) { alert("Error: " + error.message); return; }
    alert("Password changed successfully!");
    setPassword({ newPass: "", confirm: "" });
  };

  // Permanently deletes the account (required by the app stores). The server
  // refuses while there are unfinished bookings or payments and says why.
  const [deleting, setDeleting] = useState(false);
  const deleteAccount = async () => {
    const what = role === "hospital"
      ? "Your hospital profile, department logins and documents are erased, open duties without a paid fee are closed, and any unused LOCUM credit lapses."
      : "Your profile, registration details and certificates are erased and any applications you have open are withdrawn.";
    if (!window.confirm(`Delete your LOCUM account permanently?\n\n${what}\n\nThis can't be undone. Tax invoices and an anonymous duty history are kept as the law requires.`)) return;
    if ((window.prompt('Type DELETE to confirm') || "").trim().toUpperCase() !== "DELETE") return;
    setDeleting(true);
    const { error } = await supabase.functions.invoke("delete-account", { body: {} });
    setDeleting(false);
    if (error) { alert(await functionErrorMessage(error)); return; }
    await supabase.auth.signOut();
    alert("Your account has been deleted.");
    navigate("/");
  };

  const logout = async () => {
    await supabase.auth.signOut();
    navigate("/");
  };

  const getDutyStatusBadge = (duty) => {
    if (duty.completed) {
      const labels = { satisfactory: "✅ Satisfactory", unsatisfactory: "⚠️ Unsatisfactory", late: "🕐 Late", absent: "❌ Absent" };
      return <span className="history-badge completed">{labels[duty.review_status] || "✅ Completed"}</span>;
    }
    if (duty.booking_status === "confirmed") return <span className="history-badge confirmed">✅ Confirmed</span>;
    if (duty.booking_status === "reopened") return <span className="history-badge reopened">🔄 Re-opened</span>;
    if (duty.booking_status === "pending_verification") return <span className="history-badge pending">⏳ Pending</span>;
    return <span className="history-badge open">Open</span>;
  };

  const getStaffName = (duty) => duty.booked_name || "—";

  const completedDuties = dutyHistory.filter(d => d.completed);
  const upcomingDuties = dutyHistory.filter(d => !d.completed && d.booking_status === "confirmed");
  const pendingDuties = dutyHistory.filter(d => !d.completed && d.booking_status !== "confirmed");

  if (loading) return <p style={{ textAlign: "center", padding: 40, color: "#888" }}>Loading...</p>;

  return (
    <div className="pro-profile">
      <header className="pf-topbar">
        <button className="pf-icon-btn" onClick={() => navigate(-1)} aria-label="Back">←</button>
        <h1 className="pf-topbar-title">My Profile</h1>
        <button className="pf-icon-btn pf-logout" onClick={logout} aria-label="Log out">⎋</button>
      </header>

      <div className="profile-card">
        <div className="photo-circle">
          <span>{role === "nurse" ? "👩‍⚕️" : role === "doctor" ? "👨‍⚕️" : role === "technician" ? "🧑‍🔬" : "🏥"}</span>
        </div>
        <div className="profile-name">
          <h2>
            {role === "doctor" ? `Dr. ${personal.firstName} ${personal.lastName}` :
             role === "nurse" || role === "technician" ? `${personal.firstName} ${personal.lastName}` :
             personal.hospitalName}
          </h2>
          <p>{providerTable ? qualification.degree : personal.email}</p>
          {role === "nurse" && <span style={{ background: "#f3e5f5", color: "#6a0dad", padding: "2px 10px", borderRadius: 20, fontSize: 12, fontWeight: 600 }}>Nurse</span>}
        </div>
      </div>

      {review.status === "update_requested" && (
        <div style={{ background: "#fff8e1", border: "1px solid #ffe082", borderRadius: 10, padding: "14px 18px", margin: "0 0 16px" }}>
          <strong style={{ color: "#e65100" }}>📄 LOCUM needs an update to your documents</strong>
          <p style={{ margin: "6px 0", color: "#555" }}>{review.note}</p>
          <button className="save-btn" style={{ marginTop: 4 }} onClick={() => setActiveTab("qualification")}>Upload new document</button>
          <p style={{ margin: "6px 0 0", fontSize: 12, color: "#888" }}>Your account stays active in the meantime.</p>
        </div>
      )}

      <nav className="pf-tabs" role="tablist">
        {[
          { key: "personal", icon: "👤", label: "Personal" },
          ...(providerTable ? [{ key: "qualification", icon: "🎓", label: "Qualifications" }] : []),
          { key: "password", icon: "🔒", label: "Account" },
          { key: "history", icon: "🗓️", label: "Duty History", onOpen: fetchHistory },
          ...(role === "hospital" ? [
            { key: "payments", icon: "💳", label: "Payments" },
            { key: "departments", icon: "🏢", label: "Departments", onOpen: fetchDepartments },
          ] : []),
        ].map(t => (
          <button key={t.key} className="pf-tab" role="tab" aria-selected={activeTab === t.key}
            onClick={() => { setActiveTab(t.key); t.onOpen?.(); }}>
            <span className="pf-tab-icon" aria-hidden="true">{t.icon}</span>
            {t.label}
            {t.dot && <span className="pf-dot" aria-label="Payment due" />}
          </button>
        ))}
      </nav>

      {/* ── PERSONAL ── */}
      {activeTab === "personal" && (
        <form onSubmit={savePersonal} className="profile-form">
          {role === "doctor" || role === "nurse" ? (
            <>
              <div className="form-row">
                <div className="form-group">
                  <label>First Name</label>
                  <input value={personal.firstName} onChange={(e) => setPersonal({ ...personal, firstName: e.target.value })} required />
                </div>
                <div className="form-group">
                  <label>Last Name</label>
                  <input value={personal.lastName} onChange={(e) => setPersonal({ ...personal, lastName: e.target.value })} required />
                </div>
              </div>
              <div className="form-group">
                <label>Email Address</label>
                <input type="email" value={personal.email} disabled style={{ background: "#f5f5f5" }} />
              </div>
              <div className="form-group">
                <label>Phone Number</label>
                <input value={personal.phone} onChange={(e) => setPersonal({ ...personal, phone: e.target.value })} />
              </div>
            </>
          ) : (
            <>
              <div className="form-group">
                <label>Hospital Name</label>
                <input value={personal.hospitalName} onChange={(e) => setPersonal({ ...personal, hospitalName: e.target.value })} required />
              </div>
              <div className="form-group">
                <label>Email Address</label>
                <input type="email" value={personal.email} disabled style={{ background: "#f5f5f5" }} />
              </div>
              <div className="form-group">
                <label>Phone Number</label>
                <input value={personal.phone} onChange={(e) => setPersonal({ ...personal, phone: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Address</label>
                <input value={personal.address} onChange={(e) => setPersonal({ ...personal, address: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Contact Person</label>
                <input value={personal.contactPerson} onChange={(e) => setPersonal({ ...personal, contactPerson: e.target.value })} />
              </div>
              <div className="form-group">
                <label>GSTIN (optional, for GST invoices)</label>
                <input value={personal.gstin || ""} maxLength={15} placeholder="e.g. 29ABCDE1234F1Z5"
                  onChange={(e) => setPersonal({ ...personal, gstin: e.target.value.toUpperCase() })} />
              </div>
              <div className="form-group">
                <label>Billing State</label>
                <select value={personal.gstin && personal.gstin.length >= 2 ? personal.gstin.slice(0, 2) : (personal.billingState || "29")}
                  disabled={!!(personal.gstin && personal.gstin.length >= 2)}
                  onChange={(e) => setPersonal({ ...personal, billingState: e.target.value })}>
                  {Object.entries(GST_STATES).sort((a, b) => a[1].localeCompare(b[1])).map(([code, name]) => (
                    <option key={code} value={code}>{name}</option>
                  ))}
                </select>
              </div>
            </>
          )}
          <button type="submit" className="save-btn">Save Changes</button>
        </form>
      )}

      {/* ── QUALIFICATION ── */}
      {activeTab === "qualification" && providerTable && (
        <>
        <form onSubmit={saveQualification} className="profile-form">
          <div className="form-group">
            <label>Primary Qualification</label>
            <input value={qualification.degree} onChange={(e) => setQualification({ ...qualification, degree: e.target.value })} required />
          </div>
          <div className="form-group">
            <label>Years of Experience</label>
            <input type="number" value={qualification.experience} onChange={(e) => setQualification({ ...qualification, experience: e.target.value })} required />
          </div>
          <button type="submit" className="save-btn">Save Changes</button>
        </form>

        <form onSubmit={uploadNewDocument} className="profile-form" style={{ marginTop: 16 }}>
          <div className="form-group">
            <label>Registration / degree certificate</label>
            {documentUrl
              ? <p style={{ margin: "4px 0 8px", fontSize: 13 }}>Current document: <button type="button" onClick={viewMyDocument} style={{ background: "none", border: "none", color: "#1565c0", cursor: "pointer", padding: 0, textDecoration: "underline" }}>view</button></p>
              : <p style={{ margin: "4px 0 8px", fontSize: 13, color: "#c62828" }}>No document uploaded yet.</p>}
            <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setNewDocument(e.target.files[0] || null)} />
          </div>
          <button type="submit" className="save-btn" disabled={uploadingDocument}>{uploadingDocument ? "Uploading..." : "Upload new document"}</button>
        </form>
        </>
      )}

      {/* ── ADDITIONAL QUALIFICATIONS ── */}
      {activeTab === "qualification" && (role === "doctor" || role === "nurse") && (
        <div className="history-section">
          <div style={{ background: "#e8f5e9", borderRadius: 10, padding: "12px 16px", marginBottom: 20, fontSize: 13, color: "#2e7d32", lineHeight: 1.6 }}>
            ✅ Add additional degrees or qualifications here. Each one you add lets you see and apply for duties that require it. Hospitals review your certificates before confirming a booking.
          </div>

          {additionalQuals.length > 0 && (
            <div style={{ marginBottom: 28 }}>
              <h3 style={{ color: "#1e3a5f", marginBottom: 12, fontSize: 16 }}>Your Additional Qualifications</h3>
              {additionalQuals.map((q, i) => {
                const [degree] = q.split("||");
                return (
                  <div key={i} style={{ background: "white", borderRadius: 10, padding: "14px 16px", marginBottom: 10, boxShadow: "0 2px 8px rgba(0,0,0,0.06)", borderLeft: "4px solid #1e3a5f", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <div>
                      <p style={{ margin: 0, fontWeight: 600, color: "#1e3a5f", fontSize: 14 }}>{degree}</p>
                      <p style={{ margin: "4px 0 0", fontSize: 12, color: "#27ae60" }}>✅ Certificate uploaded</p>
                    </div>
                    <span style={{ background: "#e8f5e9", color: "#2e7d32", padding: "4px 12px", borderRadius: 20, fontSize: 12, fontWeight: 600 }}>Submitted</span>
                  </div>
                );
              })}
            </div>
          )}

          <h3 style={{ color: "#1e3a5f", marginBottom: 16, fontSize: 16 }}>Add New Qualification</h3>
          <form onSubmit={saveAdditionalQual} className="profile-form">
            <div className="form-group">
              <label>Select Qualification</label>
              <select
                value={additionalQual.degree}
                onChange={(e) => setAdditionalQual({ ...additionalQual, degree: e.target.value })}
                required
              >
                <option value="" disabled>Select qualification...</option>
                {(role === "nurse" ? nursingQualificationsList : doctorQualificationsList).map(q => (
                  <option key={q} value={q}>{q}</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label>Upload Certificate for this Qualification</label>
              <input
                type="file"
                accept=".pdf,.jpg,.png"
                onChange={(e) => setAdditionalQual({ ...additionalQual, certificate: e.target.files[0] })}
                required
              />
              {additionalQual.certificate && (
                <p style={{ fontSize: 12, color: "#27ae60", marginTop: 4 }}>✅ {additionalQual.certificate.name}</p>
              )}
            </div>
            <button type="submit" className="save-btn" disabled={addingQual}>
              {addingQual ? "Uploading..." : "Add Qualification"}
            </button>
          </form>
        </div>
      )}

      {/* ── PASSWORD ── */}
      {activeTab === "password" && role && role !== "hospital" && <PushSettings />}
      {activeTab === "password" && (
        <form onSubmit={savePassword} className="profile-form">
          <div className="form-group">
            <label>New Password</label>
            <input type="password" value={password.newPass} onChange={(e) => setPassword({ ...password, newPass: e.target.value })} required />
          </div>
          <div className="form-group">
            <label>Confirm New Password</label>
            <input type="password" value={password.confirm} onChange={(e) => setPassword({ ...password, confirm: e.target.value })} required />
          </div>
          <button type="submit" className="save-btn">Change Password</button>
        </form>
      )}
      {activeTab === "password" && (
        <div className="profile-form" style={{ marginTop: 16, border: "1px solid #f5c2c0", background: "#fff6f5" }}>
          <h3 style={{ margin: "0 0 6px", color: "#b3261e" }}>Delete account</h3>
          <p style={{ margin: "0 0 12px", color: "#555", lineHeight: 1.5 }}>
            Permanently delete your LOCUM account and personal details.
            {role === "hospital"
              ? " You can do this once your booked duties are over and no fee or refund is pending."
              : " You can do this once you have no upcoming booked duties."}
          </p>
          <button type="button" onClick={deleteAccount} disabled={deleting}
            style={{ padding: "10px 18px", borderRadius: 8, border: "1px solid #b3261e", background: "white", color: "#b3261e", fontWeight: 600, cursor: "pointer" }}>
            {deleting ? "Deleting..." : "🗑️ Delete my account"}
          </button>
        </div>
      )}

      {/* ── PAYMENTS ── */}
      {activeTab === "payments" && role === "hospital" && (
        <div className="history-section">
          <h3 style={{ color: "#1e3a5f", marginBottom: 6 }}>🧾 GST Tax Invoices</h3>
          <p style={{ color: "#777", fontSize: 13, margin: "0 0 16px" }}>
            A tax invoice is issued for every platform fee you pay, and a credit note for every refund. Add your GSTIN under Personal to have it printed on new invoices.
          </p>
          {taxInvoices.length === 0 ? (
            <p style={{ color: "#888", fontSize: 14, marginBottom: 24 }}>No invoices yet.</p>
          ) : taxInvoices.map(inv => (
            <div key={inv.id} style={{ background: "white", borderRadius: 12, padding: 16, boxShadow: "0 2px 8px rgba(0,0,0,0.06)", marginBottom: 12, borderLeft: `4px solid ${inv.kind === "credit_note" ? "#e67e22" : "#1e3a5f"}` }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                <div>
                  <p style={{ fontWeight: 600, color: "#1e3a5f", fontSize: 15, margin: 0 }}>
                    {inv.kind === "credit_note" ? "Credit note" : "Invoice"} {inv.invoice_no}
                  </p>
                  <p style={{ color: "#888", fontSize: 13, margin: "4px 0 0" }}>
                    {new Date(inv.issued_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })} · {inv.description}
                  </p>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <p style={{ fontWeight: 700, color: inv.kind === "credit_note" ? "#e67e22" : "#2e7d32", fontSize: 17, margin: 0 }}>
                    {inv.kind === "credit_note" ? "− " : ""}{rupees(inv.total_paise)}
                  </p>
                  <button onClick={() => downloadTaxInvoice(inv)} style={{ padding: "6px 14px", background: "#e3f2fd", color: "#1565c0", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 13 }}>
                    📄 PDF
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── DEPARTMENTS ── */}
      {activeTab === "departments" && role === "hospital" && (
        <div className="history-section">
          <div style={{ background: "#e3f2fd", borderRadius: 10, padding: 16, marginBottom: 24, fontSize: 14, color: "#1565c0" }}>
            ℹ️ Department accounts can post locum duties, manage bookings and submit reviews. They cannot see any financial information. New departments start with password <strong>123456</strong>; ask each department to change it after their first login. Login at <strong>/department/login</strong>.
          </div>
          <form onSubmit={addDepartment} style={{ display: "flex", gap: 12, marginBottom: 24, flexWrap: "wrap" }}>
            <input
              value={newDept.name}
              onChange={(e) => setNewDept({ name: e.target.value })}
              placeholder="New department name (e.g. Nephrology)"
              style={{ flex: 1, padding: "10px 14px", border: "1px solid #ccc", borderRadius: 8, fontSize: 14, minWidth: 200 }}
              required
            />
            <button type="submit" disabled={addingDept} style={{ padding: "10px 20px", background: "#1e3a5f", color: "white", border: "none", borderRadius: 8, cursor: "pointer", fontWeight: 600 }}>
              {addingDept ? "Adding..." : "+ Add Department"}
            </button>
          </form>
          {deptLoading ? (
            <p style={{ color: "#888" }}>Loading departments...</p>
          ) : departments.length === 0 ? (
            <p style={{ color: "#888", textAlign: "center", padding: 40 }}>No departments yet. They will be auto-created when your account is approved by admin.</p>
          ) : (
            departments.map(dept => (
              <DepartmentCard key={dept.id} dept={dept} onUpdatePay={updateDeptFixedPay} onUpdatePassword={updateDeptPassword} />
            ))
          )}
        </div>
      )}

      {/* ── HISTORY ── */}
      {activeTab === "history" && (
        <div className="history-section">
          {historyLoading ? (
            <p style={{ color: "#888", textAlign: "center", padding: 40 }}>Loading history...</p>
          ) : dutyHistory.length === 0 ? (
            <p style={{ color: "#888", textAlign: "center", padding: 40 }}>No duty history yet.</p>
          ) : (
            <>
              <div className="history-stats">
                <div className="history-stat"><h3>{completedDuties.length}</h3><p>Completed</p></div>
                <div className="history-stat"><h3>{upcomingDuties.length}</h3><p>Upcoming</p></div>
                <div className="history-stat"><h3>{pendingDuties.length}</h3><p>Pending</p></div>
                {(role === "doctor" || role === "nurse") && (
                  <div className="history-stat green">
                    <h3>Rs.{completedDuties.reduce((sum, d) => sum + (d.doctor_pay || Math.round((d.pay || 0) * 0.8)), 0).toLocaleString()}</h3>
                    <p>Total Earned</p>
                  </div>
                )}
                {role === "hospital" && (
                  <div className="history-stat green"><h3>{dutyHistory.length}</h3><p>Total Posted</p></div>
                )}
              </div>
              {upcomingDuties.length > 0 && (
                <>
                  <h3 className="history-section-title">📅 Upcoming Duties</h3>
                  {upcomingDuties.map(duty => (
                    <div key={duty.id} className="history-card upcoming">
                      <div className="history-card-header">
                        <div>
                          <p className="history-card-title">{role === "doctor" || role === "nurse" ? duty.hospitals?.hospital_name : getStaffName(duty)}</p>
                          <p className="history-card-sub">{role === "doctor" || role === "nurse" ? duty.hospitals?.address : duty.qualification}</p>
                        </div>
                        <div style={{ textAlign: "right" }}>
                          <p className="history-card-pay">Rs.{(role === "doctor" || role === "nurse" ? (duty.doctor_pay || Math.round(duty.pay * 0.8)) : (duty.gross_pay || duty.pay)).toLocaleString()}</p>
                          {getDutyStatusBadge(duty)}
                        </div>
                      </div>
                      <p className="history-card-date">📅 {duty.date} &nbsp; 🕐 {duty.start_time} - {duty.end_time}</p>
                    </div>
                  ))}
                </>
              )}
              {pendingDuties.length > 0 && (
                <>
                  <h3 className="history-section-title">⏳ Pending Duties</h3>
                  {pendingDuties.map(duty => (
                    <div key={duty.id} className="history-card pending-card">
                      <div className="history-card-header">
                        <div>
                          <p className="history-card-title">{role === "doctor" || role === "nurse" ? duty.hospitals?.hospital_name : getStaffName(duty)}</p>
                          <p className="history-card-sub">{role === "doctor" || role === "nurse" ? duty.hospitals?.address : duty.qualification}</p>
                        </div>
                        <div style={{ textAlign: "right" }}>
                          <p className="history-card-pay">Rs.{(role === "doctor" || role === "nurse" ? (duty.doctor_pay || Math.round(duty.pay * 0.8)) : (duty.gross_pay || duty.pay)).toLocaleString()}</p>
                          {getDutyStatusBadge(duty)}
                        </div>
                      </div>
                      <p className="history-card-date">📅 {duty.date} &nbsp; 🕐 {duty.start_time} - {duty.end_time}</p>
                    </div>
                  ))}
                </>
              )}
              {completedDuties.length > 0 && (
                <>
                  <h3 className="history-section-title">✅ Completed Duties</h3>
                  {completedDuties.map(duty => (
                    <div key={duty.id} className="history-card completed-card">
                      <div className="history-card-header">
                        <div>
                          <p className="history-card-title">{role === "doctor" || role === "nurse" ? duty.hospitals?.hospital_name : getStaffName(duty)}</p>
                          <p className="history-card-sub">{role === "doctor" || role === "nurse" ? duty.hospitals?.address : duty.qualification}</p>
                        </div>
                        <div style={{ textAlign: "right" }}>
                          <p className="history-card-pay">Rs.{(role === "doctor" || role === "nurse" ? (duty.doctor_pay || Math.round(duty.pay * 0.8)) : (duty.gross_pay || duty.pay)).toLocaleString()}</p>
                          {getDutyStatusBadge(duty)}
                        </div>
                      </div>
                      <p className="history-card-date">📅 {duty.date} &nbsp; 🕐 {duty.start_time} - {duty.end_time}</p>
                    </div>
                  ))}
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default Profile;