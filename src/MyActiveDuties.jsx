// "Your upcoming duties" on the doctor / nurse / technician dashboards: every
// duty still in play for this professional, so nothing vanishes from the
// dashboard until it ends or closes. Full details stay in My Locums.
//   ✅ Confirmed (booked on it), with a cover flag if they asked for cover
//   👀 Standby (another professional was booked; they may be called as cover)
// Open duties they applied to already show in the main list with their status.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "./supabaseClient";
import useAutoRefresh from "./useAutoRefresh";
import { dutyStart, dutyEnd } from "./DutyApplicants";

const when = (d) =>
  `${dutyStart(d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}, ${d.start_time}–${d.end_time}`;

export default function MyActiveDuties({ locumsPath }) {
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);

  const load = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const [{ data: bookings }, { data: covers }, { data: apps }] = await Promise.all([
      supabase.rpc("get_my_bookings"),
      supabase.from("cover_requests").select("duty_id").eq("requesting_doctor_id", user.id).eq("status", "open"),
      supabase.rpc("get_my_applications"),
    ]);
    const now = new Date();
    const coverOpen = new Set((covers || []).map(c => c.duty_id));
    const confirmed = (bookings || [])
      .filter(b => b.booking_status === "confirmed" && !b.completed && dutyEnd(b) > now)
      .map(b => ({ key: b.duty_id, kind: coverOpen.has(b.duty_id) ? "cover" : "confirmed", d: b, title: b.hospital_name }));
    const standby = (apps || [])
      .filter(a => a.status === "not_selected" && a.duty_status === "confirmed" && dutyStart(a) > now)
      .map(a => ({ key: a.application_id, kind: a.cover_open ? "cover_needed" : "standby", d: a, title: a.area || "Bangalore" }));
    setRows([...confirmed, ...standby].sort((x, y) => dutyStart(x.d) - dutyStart(y.d)));
  };
  useEffect(() => { load(); }, []);
  useAutoRefresh(load);

  if (rows.length === 0) return null;

  const badge = {
    confirmed: ["✅ Confirmed — you must attend", "#e8f5e9", "#2e7d32"],
    cover: ["⚠️ Cover requested — you are still responsible", "#fff8e1", "#b35900"],
    standby: ["👀 Another professional was booked — stay alert for cover", "#eef4fb", "#1e3a5f"],
    cover_needed: ["🔁 Cover needed — accept it below", "#fff3e0", "#e65100"],
  };

  return (
    <div style={{ margin: "0 0 20px" }}>
      <h2 style={{ fontSize: 18, color: "#1e3a5f", margin: "0 0 10px" }}>📋 Your upcoming duties</h2>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {rows.map(({ key, kind, d, title }) => {
          const [label, bg, fg] = badge[kind];
          return (
            <div key={key} style={{ background: "white", border: "1px solid #e3e8ef", borderLeft: `4px solid ${fg}`, borderRadius: 12, padding: "12px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, color: "#1e3a5f", fontSize: 15 }}>{title}</div>
                <div style={{ color: "#555", fontSize: 14, marginTop: 2 }}>📅 {when(d)} · 🎓 {d.qualification}</div>
                <span style={{ display: "inline-block", marginTop: 6, background: bg, color: fg, borderRadius: 20, padding: "3px 10px", fontSize: 12.5, fontWeight: 700 }}>{label}</span>
              </div>
              <button onClick={() => navigate(locumsPath)} style={{ padding: "8px 14px", borderRadius: 8, border: "none", background: "#1e3a5f", color: "white", fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
                Details →
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
