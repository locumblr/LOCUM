import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../supabaseClient";
import { sendEmail } from "../sendEmail";
import AdminRefundReviews from "./AdminRefundReviews";
import AdminCredentialReviews from "./AdminCredentialReviews";
import AdminTaxInvoices from "./AdminTaxInvoices";
import "./AdminPanel.css";

function AdminPanel() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("doctors");
  const [doctors, setDoctors] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  const [nurses, setNurses] = useState([]);
  const [technicians, setTechnicians] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    checkAdmin();
    fetchData();
  }, []);

  const checkAdmin = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { navigate("/admin/login"); return; }
    const { data } = await supabase.from("admins").select("id").eq("id", user.id).single();
    if (!data) { navigate("/"); return; }
  };

  // quiet: refresh in place without the loading screen (keeps sub-tab state).
  const fetchData = async (quiet = false) => {
    if (!quiet) setLoading(true);
    const { data: doc } = await supabase.from("doctors").select("*").order("created_at", { ascending: false });
    const { data: hosp } = await supabase.from("hospitals").select("*").order("created_at", { ascending: false });
    const { data: nur } = await supabase.from("nurses").select("*").order("created_at", { ascending: false });
    const { data: tech } = await supabase.from("technicians").select("*").order("created_at", { ascending: false });
    setDoctors(doc || []);
    setHospitals(hosp || []);
    setNurses(nur || []);
    setTechnicians(tech || []);
    setLoading(false);
  };

  const updateStatus = async (table, id, status) => {
    const { error } = await supabase.from(table).update({ status }).eq("id", id);
    if (error) { alert("Error: " + error.message); return; }

    // Approval emails for doctors, nurses, and technicians
    if ((table === "doctors" || table === "nurses" || table === "technicians") && status === "active") {
      const professional = table === "doctors"
        ? doctors.find(d => d.id === id)
        : table === "nurses"
        ? nurses.find(n => n.id === id)
        : technicians.find(t => t.id === id);
      if (professional?.email) {
        const isDoctor = table === "doctors";
        const roleLabel = isDoctor ? "doctor" : table === "nurses" ? "nurse" : "technician";
        await sendEmail({
          to: professional.email,
          subject: "Your LOCUM Account Has Been Approved!",
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 40px;">
              <h1 style="color: #1e3a5f;">LOCUM</h1>
              <h2 style="color: #27ae60;">🎉 Account Approved!</h2>
              <p>Congratulations, ${isDoctor ? "Dr. " : ""}${professional.first_name} ${professional.last_name}!</p>
              <p>Your ${roleLabel} account has been <strong>verified and approved</strong>. You can now log in and start booking locum duties.</p>
              <a href="https://bookmylocum.com/login" style="display: inline-block; padding: 14px 28px; background: #1e3a5f; color: white; text-decoration: none; border-radius: 8px; margin-top: 20px;">Login Now</a>
              <p style="margin-top: 24px; color: #888; font-size: 13px;">If you have any questions, contact us at <a href="mailto:locum.blr@gmail.com">locum.blr@gmail.com</a></p>
              <p style="color: #888; font-size: 13px;">— Team LOCUM | <a href="https://bookmylocum.com">bookmylocum.com</a></p>
            </div>
          `,
        });
      }
    }

    // Approval email for hospitals
    if (table === "hospitals" && status === "active") {
      const hospital = hospitals.find(h => h.id === id);
      if (hospital) {
        // Auto-create default departments
        await supabase.rpc("create_default_departments", {
          hosp_id: hospital.id,
          hosp_name: hospital.hospital_name,
        });
        if (hospital.email) {
          await sendEmail({
            to: hospital.email,
            subject: "Your LOCUM Hospital Account Has Been Approved!",
            html: `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 40px;">
                <h1 style="color: #1e3a5f;">LOCUM</h1>
                <h2 style="color: #27ae60;">🎉 Hospital Account Approved!</h2>
                <p>Congratulations, ${hospital.hospital_name}!</p>
                <p>Your hospital account has been <strong>verified and approved</strong>.</p>
                <p>Your department accounts have been automatically created. Log in to view your department codes and set fixed pay rates.</p>
                <a href="https://bookmylocum.com/login" style="display: inline-block; padding: 14px 28px; background: #1e3a5f; color: white; text-decoration: none; border-radius: 8px; margin-top: 20px;">Login Now</a>
                <p style="margin-top: 24px; color: #888; font-size: 13px;">If you have any questions, contact us at <a href="mailto:locum.blr@gmail.com">locum.blr@gmail.com</a></p>
                <p style="color: #888; font-size: 13px;">— Team LOCUM | <a href="https://bookmylocum.com">bookmylocum.com</a></p>
              </div>
            `,
          });
        }
      }
    }

    const label = status === "active" ? "approved" : status === "frozen" ? "frozen" : status === "rejected" ? "rejected" : "updated";
    alert(`Account ${label}!`);
    setSelected(null);
    fetchData();
  };

  const clearFlag = async (id, table = "doctors") => {
    await supabase.from(table).update({ flagged: false, flag_reason: null, flagged_by: null }).eq("id", id);
    fetchData();
  };

  const deleteAccount = async (table, id) => {
    const confirmed = window.confirm("Are you sure you want to permanently delete this account?");
    if (!confirmed) return;
    if (table === "hospitals") {
      await supabase.from("locum_duties").delete().eq("hospital_id", id).eq("completed", false);
    }
    if (table === "doctors" || table === "nurses" || table === "technicians") {
      await supabase.from("locum_duties").update({ booked: false, booked_by: null, booking_status: "open" }).eq("booked_by", id).eq("completed", false);
    }
    const { error } = await supabase.from(table).delete().eq("id", id);
    if (error) { alert("Error deleting: " + error.message); return; }
    await supabase.rpc("delete_user_account", { user_id: id });
    alert("Account deleted successfully!");
    setSelected(null);
    fetchData();
  };

  const viewDocument = async (documentUrl) => {
    if (!documentUrl) { alert("No document uploaded."); return; }
    const { data, error } = await supabase.storage.from("documents").createSignedUrl(documentUrl, 60);
    if (error) { alert("Error: " + error.message); return; }
    window.open(data.signedUrl, "_blank");
  };

  const logout = async () => {
    await supabase.auth.signOut();
    navigate("/");
  };

  const flaggedDoctors = doctors.filter(d => d.flagged);
  const flaggedNurses = nurses.filter(n => n.flagged);
  const flaggedTechnicians = technicians.filter(t => t.flagged);
  const pendingHospitals = hospitals.filter(h => h.status === "pending");
  const credentialsToReview = [...doctors, ...nurses, ...technicians]
    .filter(p => (p.credential_review_status || "pending") === "pending").length;

  return (
    <div className="admin-container">
      <div className="admin-header">
        <h1>LOCUM Admin Panel</h1>
        <div style={{ display: "flex", gap: 12 }}>
          <button style={{ padding: "10px 20px", background: "#1e3a5f", color: "white", border: "none", borderRadius: 8, cursor: "pointer" }} onClick={() => navigate("/admin/records")}>
            Records
          </button>
          <button className="logout-btn" onClick={logout}>Logout</button>
        </div>
      </div>

      <div className="stats-row">
        <div className="stat-card"><h3>{doctors.filter(d => d.status === "active").length}</h3><p>Active Doctors</p></div>
                <div className="stat-card" style={{ borderTop: "3px solid #6a0dad" }}><h3 style={{ color: "#6a0dad" }}>{nurses.filter(n => n.status === "active").length}</h3><p>Active Nurses</p></div>
        <div className="stat-card" style={{ borderTop: "3px solid #1565c0" }}><h3 style={{ color: "#1565c0" }}>{technicians.filter(t => t.status === "active").length}</h3><p>Active Technicians</p></div>
        <div className="stat-card green"><h3>{hospitals.filter(h => h.status === "active").length}</h3><p>Active Hospitals</p></div>
        <div className="stat-card orange"><h3>{pendingHospitals.length}</h3><p>Pending Hospitals</p></div>
      </div>

      <div className="tabs">
        <button className={activeTab === "doctors" ? "active" : ""} onClick={() => setActiveTab("doctors")}>Doctors</button>
        <button className={activeTab === "nurses" ? "active" : ""} onClick={() => setActiveTab("nurses")}>Nurses</button>
        <button className={activeTab === "technicians" ? "active" : ""} onClick={() => setActiveTab("technicians")}>
          Technicians {technicians.filter(t => t.status === "pending").length > 0 && <span className="badge" style={{ background: "#1565c0" }}>{technicians.filter(t => t.status === "pending").length}</span>}
        </button>
        <button className={activeTab === "hospitals" ? "active" : ""} onClick={() => setActiveTab("hospitals")}>
          Hospitals {pendingHospitals.length > 0 && <span className="badge">{pendingHospitals.length}</span>}
        </button>
        <button className={activeTab === "flagged" ? "active" : ""} onClick={() => setActiveTab("flagged")}>
          Flagged {(flaggedDoctors.length + flaggedNurses.length) > 0 && <span className="badge" style={{ background: "#e74c3c" }}>{flaggedDoctors.length + flaggedNurses.length}</span>}
        </button>
        <button className={activeTab === "credentials" ? "active" : ""} onClick={() => setActiveTab("credentials")}>
          Credential Reviews {credentialsToReview > 0 && <span className="badge" style={{ background: "#1565c0" }}>{credentialsToReview}</span>}
        </button>
        <button className={activeTab === "refunds" ? "active" : ""} onClick={() => setActiveTab("refunds")}>Refund Reviews</button>
        <button className={activeTab === "taxinvoices" ? "active" : ""} onClick={() => setActiveTab("taxinvoices")}>🧾 Tax Invoices</button>
      </div>

      {loading ? <p className="loading">Loading...</p> : (
        <div className="table-container">

          {activeTab === "doctors" && (
            <table className="admin-table">
              <thead>
                <tr><th>Name</th><th>Email</th><th>Phone</th><th>Qualification</th><th>Experience</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {doctors.length === 0 ? (
                  <tr><td colSpan="7" className="empty">No doctors registered yet</td></tr>
                ) : doctors.map(doc => (
                  <tr key={doc.id}>
                    <td>{doc.first_name} {doc.last_name} {doc.flagged && <span style={{ color: "#e74c3c", fontSize: 11 }}>⚑ Flagged</span>}</td>
                    <td>{doc.email}</td>
                    <td>{doc.phone}</td>
                    <td>{doc.qualification}</td>
                    <td>{doc.experience} yrs</td>
                    <td><span className={`status-pill ${doc.status}`}>{doc.status}</span></td>
                    <td>
                      <button className="view-btn" onClick={() => setSelected({ ...doc, type: "doctor" })}>View</button>
                      {doc.status === "pending" && <>
                        <button className="approve-btn" onClick={() => updateStatus("doctors", doc.id, "active")}>Approve</button>
                        <button className="reject-btn" onClick={() => updateStatus("doctors", doc.id, "rejected")}>Reject</button>
                      </>}
                      {doc.status === "active" && <button className="freeze-btn" onClick={() => updateStatus("doctors", doc.id, "frozen")}>Freeze</button>}
                      {doc.status === "frozen" && <button className="unfreeze-btn" onClick={() => updateStatus("doctors", doc.id, "active")}>Unfreeze</button>}
                      <button className="delete-btn" onClick={() => deleteAccount("doctors", doc.id)}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === "nurses" && (
            <table className="admin-table">
              <thead>
                <tr><th>Name</th><th>Email</th><th>Phone</th><th>Qualification</th><th>Experience</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {nurses.length === 0 ? (
                  <tr><td colSpan="7" className="empty">No nurses registered yet</td></tr>
                ) : nurses.map(nur => (
                  <tr key={nur.id}>
                    <td>{nur.first_name} {nur.last_name} {nur.flagged && <span style={{ color: "#e74c3c", fontSize: 11 }}>⚑ Flagged</span>}</td>
                    <td>{nur.email}</td>
                    <td>{nur.phone}</td>
                    <td>{nur.qualification}</td>
                    <td>{nur.experience} yrs</td>
                    <td><span className={`status-pill ${nur.status}`}>{nur.status}</span></td>
                    <td>
                      <button className="view-btn" onClick={() => setSelected({ ...nur, type: "nurse" })}>View</button>
                      {nur.status === "pending" && <>
                        <button className="approve-btn" onClick={() => updateStatus("nurses", nur.id, "active")}>Approve</button>
                        <button className="reject-btn" onClick={() => updateStatus("nurses", nur.id, "rejected")}>Reject</button>
                      </>}
                      {nur.status === "active" && <button className="freeze-btn" onClick={() => updateStatus("nurses", nur.id, "frozen")}>Freeze</button>}
                      {nur.status === "frozen" && <button className="unfreeze-btn" onClick={() => updateStatus("nurses", nur.id, "active")}>Unfreeze</button>}
                      <button className="delete-btn" onClick={() => deleteAccount("nurses", nur.id)}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === "technicians" && (
            <table className="admin-table">
              <thead>
                <tr><th>Name</th><th>Email</th><th>Phone</th><th>Specialty</th><th>Experience</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {technicians.length === 0 ? (
                  <tr><td colSpan="7" className="empty">No technicians registered yet</td></tr>
                ) : technicians.map(tech => (
                  <tr key={tech.id}>
                    <td>{tech.first_name} {tech.last_name} {tech.flagged && <span style={{ color: "#e74c3c", fontSize: 11 }}>⚑ Flagged</span>}</td>
                    <td>{tech.email}</td>
                    <td>{tech.phone}</td>
                    <td>{tech.qualification}</td>
                    <td>{tech.experience} yrs</td>
                    <td><span className={`status-pill ${tech.status}`}>{tech.status}</span></td>
                    <td>
                      <button className="view-btn" onClick={() => setSelected({ ...tech, type: "technician" })}>View</button>
                      {tech.status === "pending" && <>
                        <button className="approve-btn" onClick={() => updateStatus("technicians", tech.id, "active")}>Approve</button>
                        <button className="reject-btn" onClick={() => updateStatus("technicians", tech.id, "rejected")}>Reject</button>
                      </>}
                      {tech.status === "active" && <button className="freeze-btn" onClick={() => updateStatus("technicians", tech.id, "frozen")}>Freeze</button>}
                      {tech.status === "frozen" && <button className="unfreeze-btn" onClick={() => updateStatus("technicians", tech.id, "active")}>Unfreeze</button>}
                      <button className="delete-btn" onClick={() => deleteAccount("technicians", tech.id)}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === "hospitals" && (
            <table className="admin-table">
              <thead>
                <tr><th>Hospital</th><th>Email</th><th>Phone</th><th>Contact Person</th><th>Reg. No.</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {hospitals.length === 0 ? (
                  <tr><td colSpan="7" className="empty">No hospitals registered yet</td></tr>
                ) : hospitals.map(hosp => (
                  <tr key={hosp.id} style={{ background: hosp.status === "pending" ? "#fffbf0" : "white" }}>
                    <td>{hosp.hospital_name}</td>
                    <td>{hosp.email}</td>
                    <td>{hosp.phone}</td>
                    <td>{hosp.contact_person}</td>
                    <td>{hosp.registration_number}</td>
                    <td><span className={`status-pill ${hosp.status}`}>{hosp.status}</span></td>
                    <td>
                      <button className="view-btn" onClick={() => setSelected({ ...hosp, type: "hospital" })}>View</button>
                      {hosp.status === "pending" && <>
                        <button className="approve-btn" onClick={() => updateStatus("hospitals", hosp.id, "active")}>Approve</button>
                        <button className="reject-btn" onClick={() => updateStatus("hospitals", hosp.id, "rejected")}>Reject</button>
                      </>}
                      {hosp.status === "active" && <button className="freeze-btn" onClick={() => updateStatus("hospitals", hosp.id, "frozen")}>Freeze</button>}
                      {hosp.status === "frozen" && <button className="unfreeze-btn" onClick={() => updateStatus("hospitals", hosp.id, "active")}>Unfreeze</button>}
                      <button className="delete-btn" onClick={() => deleteAccount("hospitals", hosp.id)}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === "flagged" && (
            <>
              {flaggedDoctors.length > 0 && (
                <>
                  <h3 style={{ color: "#1e3a5f", margin: "0 0 12px" }}>Flagged Doctors</h3>
                  <table className="admin-table" style={{ marginBottom: 24 }}>
                    <thead>
                      <tr><th>Name</th><th>Email</th><th>Phone</th><th>Qualification</th><th>Flagged By</th><th>Reason</th><th>Actions</th></tr>
                    </thead>
                    <tbody>
                      {flaggedDoctors.map(doc => (
                        <tr key={doc.id} style={{ background: "#fff8f8" }}>
                          <td>{doc.first_name} {doc.last_name}</td>
                          <td>{doc.email}</td>
                          <td>{doc.phone}</td>
                          <td>{doc.qualification}</td>
                          <td>{doc.flagged_by || "—"}</td>
                          <td>{doc.flag_reason || "—"}</td>
                          <td>
                            <button className="view-btn" onClick={() => setSelected({ ...doc, type: "doctor" })}>View</button>
                            <button className="approve-btn" onClick={() => clearFlag(doc.id, "doctors")}>Clear Flag</button>
                            <button className="freeze-btn" onClick={() => updateStatus("doctors", doc.id, "frozen")}>Freeze</button>
                            <button className="delete-btn" onClick={() => deleteAccount("doctors", doc.id)}>Delete</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
              {flaggedNurses.length > 0 && (
                <>
                  <h3 style={{ color: "#6a0dad", margin: "0 0 12px" }}>Flagged Nurses</h3>
                  <table className="admin-table">
                    <thead>
                      <tr><th>Name</th><th>Email</th><th>Phone</th><th>Qualification</th><th>Flagged By</th><th>Reason</th><th>Actions</th></tr>
                    </thead>
                    <tbody>
                      {flaggedNurses.map(nur => (
                        <tr key={nur.id} style={{ background: "#fff8f8" }}>
                          <td>{nur.first_name} {nur.last_name}</td>
                          <td>{nur.email}</td>
                          <td>{nur.phone}</td>
                          <td>{nur.qualification}</td>
                          <td>{nur.flagged_by || "—"}</td>
                          <td>{nur.flag_reason || "—"}</td>
                          <td>
                            <button className="view-btn" onClick={() => setSelected({ ...nur, type: "nurse" })}>View</button>
                            <button className="approve-btn" onClick={() => clearFlag(nur.id, "nurses")}>Clear Flag</button>
                            <button className="freeze-btn" onClick={() => updateStatus("nurses", nur.id, "frozen")}>Freeze</button>
                            <button className="delete-btn" onClick={() => deleteAccount("nurses", nur.id)}>Delete</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
              {flaggedDoctors.length === 0 && flaggedNurses.length === 0 && (
                <p className="empty">No flagged accounts</p>
              )}
            </>
          )}

          {activeTab === "refunds" && <AdminRefundReviews />}
          {activeTab === "taxinvoices" && <AdminTaxInvoices />}
          {activeTab === "credentials" && (
            <AdminCredentialReviews doctors={doctors} nurses={nurses} technicians={technicians} onChanged={() => fetchData(true)} />
          )}
        </div>
      )}

      {selected && (
        <div className="modal-overlay" onClick={() => setSelected(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h2>Account Details</h2>
            <div className="detail-grid">
              {selected.type === "doctor" || selected.type === "nurse" ? <>
                <div><label>Name</label><p>{selected.type === "nurse" ? "" : "Dr."} {selected.first_name} {selected.last_name}</p></div>
                <div><label>Email</label><p>{selected.email}</p></div>
                <div><label>Phone</label><p>{selected.phone}</p></div>
                <div><label>Qualification</label><p>{selected.qualification}</p></div>
                <div><label>Experience</label><p>{selected.experience} years</p></div>
                {selected.nmc_registration_number && (
                  <div>
                    <label>NMC Registration No.</label>
                    <p style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      {selected.nmc_registration_number}
                      <a
                        href="https://www.nmc.org.in/information-desk/indian-medical-register/"
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ fontSize: 12, background: "#e3f2fd", color: "#1565c0", padding: "3px 10px", borderRadius: 6, textDecoration: "none" }}
                      >
                        🔍 Verify on NMC
                      </a>
                    </p>
                  </div>
                )}
                {selected.state_medical_council && (
                  <div><label>State Medical Council</label><p>{selected.state_medical_council}</p></div>
                )}
                {selected.registration_number && (
                  <div><label>Nursing Council Reg. No.</label><p>{selected.registration_number}</p></div>
                )}
                {selected.state_nursing_council && (
                  <div><label>State Nursing Council</label><p>{selected.state_nursing_council}</p></div>
                )}
                <div><label>Status</label><p>{selected.status}</p></div>
                <div><label>Type</label><p style={{ textTransform: "capitalize" }}>{selected.type}</p></div>
                {selected.flagged && <>
                  <div><label>Flagged By</label><p>{selected.flagged_by}</p></div>
                  <div><label>Flag Reason</label><p>{selected.flag_reason}</p></div>
                </>}
              </> : <>
                <div><label>Hospital</label><p>{selected.hospital_name}</p></div>
                <div><label>Email</label><p>{selected.email}</p></div>
                <div><label>Phone</label><p>{selected.phone}</p></div>
                <div><label>Address</label><p>{selected.address}</p></div>
                <div><label>Reg. No.</label><p>{selected.registration_number}</p></div>
                <div><label>Contact Person</label><p>{selected.contact_person}</p></div>
                <div><label>Status</label><p>{selected.status}</p></div>
              </>}
              <div><label>Registered On</label><p>{new Date(selected.created_at).toLocaleDateString()}</p></div>
              {selected.document_url && (
                <div style={{ gridColumn: "1 / -1" }}>
                  <label>Document</label>
                  <button onClick={() => viewDocument(selected.document_url)} style={{ padding: "8px 16px", background: "#1e3a5f", color: "white", border: "none", borderRadius: 8, cursor: "pointer", marginTop: 6 }}>
                    📄 View Document
                  </button>
                </div>
              )}
            </div>
            {selected.status === "pending" && selected.type === "hospital" && (
              <div className="modal-actions">
                <button className="approve-btn" onClick={() => updateStatus("hospitals", selected.id, "active")}>Approve</button>
                <button className="reject-btn" onClick={() => updateStatus("hospitals", selected.id, "rejected")}>Reject</button>
                <button className="delete-btn" onClick={() => deleteAccount("hospitals", selected.id)}>Delete</button>
              </div>
            )}
            {selected.status === "active" && (
              <div className="modal-actions">
                <button className="freeze-btn" onClick={() => updateStatus(selected.type === "doctor" ? "doctors" : selected.type === "nurse" ? "nurses" : "hospitals", selected.id, "frozen")}>Freeze Account</button>
                <button className="delete-btn" onClick={() => deleteAccount(selected.type === "doctor" ? "doctors" : selected.type === "nurse" ? "nurses" : "hospitals", selected.id)}>Delete Account</button>
              </div>
            )}
            {selected.status === "frozen" && (
              <div className="modal-actions">
                <button className="unfreeze-btn" onClick={() => updateStatus(selected.type === "doctor" ? "doctors" : selected.type === "nurse" ? "nurses" : "hospitals", selected.id, "active")}>Unfreeze Account</button>
                <button className="delete-btn" onClick={() => deleteAccount(selected.type === "doctor" ? "doctors" : selected.type === "nurse" ? "nurses" : "hospitals", selected.id)}>Delete Account</button>
              </div>
            )}
            {selected.flagged && (
              <div className="modal-actions">
                <button className="approve-btn" onClick={() => clearFlag(selected.id, selected.type === "nurse" ? "nurses" : "doctors")}>Clear Flag</button>
              </div>
            )}
            <button className="close-btn" onClick={() => setSelected(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminPanel;
