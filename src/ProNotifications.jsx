// In-app notifications for doctors, nurses and technicians: a green banner for
// unread "Duty confirmed" messages (with a link to My Locums) and a collapsible
// list of everything else. Refreshes on its own like the duty lists.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "./supabaseClient";
import useAutoRefresh from "./useAutoRefresh";

const when = (ts) => new Date(ts).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default function ProNotifications({ locumsPath }) {
  const navigate = useNavigate();
  const [uid, setUid] = useState(null);
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);

  const load = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    setUid(user.id);
    const { data } = await supabase.from("notifications")
      .select("id, title, message, read, created_at")
      .eq("user_id", user.id).order("created_at", { ascending: false }).limit(30);
    setItems(data || []);
  };
  useEffect(() => { load(); }, []);
  useAutoRefresh(load, { enabled: !!uid });

  const markRead = async (ids) => {
    if (!ids.length) return;
    setItems(items.map(n => (ids.includes(n.id) ? { ...n, read: true } : n)));
    await supabase.from("notifications").update({ read: true }).in("id", ids);
  };

  const unread = items.filter(n => !n.read);
  const confirmations = unread.filter(n => /Duty confirmed|Last-minute duty request|Cover needed/.test(n.title || ""));

  return (
    <div style={{ margin: "0 0 20px" }}>
      {confirmations.map(n => (
        <div key={n.id} role="alert" style={{
          background: "#e8f5e9", border: "2px solid #27ae60", borderRadius: 14, padding: "14px 16px", marginBottom: 12,
          display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap",
        }}>
          <div style={{ color: "#1b5e20", fontSize: 14, lineHeight: 1.5 }}>
            <div style={{ fontWeight: 800, fontSize: 16 }}>{n.title}</div>
            {n.message}
          </div>
          <button onClick={() => { markRead([n.id]); if (/Cover/.test(n.title)) window.scrollTo({ top: 0, behavior: "smooth" }); else navigate(locumsPath); }} style={{
            padding: "10px 16px", borderRadius: 10, border: "none", background: "#27ae60", color: "white", fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap",
          }}>{/Last-minute/.test(n.title) ? "Accept or decline →" : /Cover/.test(n.title) ? "See cover request →" : "View hospital details →"}</button>
        </div>
      ))}

      <button onClick={() => { setOpen(!open); if (!open) markRead(unread.filter(n => !confirmations.includes(n)).map(n => n.id)); }} style={{
        width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 16px",
        borderRadius: 14, border: "1px solid #e3e8ef", background: "white", cursor: "pointer", fontSize: 15, color: "#1e3a5f", fontWeight: 600,
      }}>
        <span>🔔 Notifications{unread.length > 0 && (
          <span style={{ marginLeft: 8, background: "#c0392b", color: "white", borderRadius: 20, padding: "1px 9px", fontSize: 12 }}>{unread.length} new</span>
        )}</span>
        <span style={{ color: "#888" }}>{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div style={{ background: "white", border: "1px solid #e3e8ef", borderTop: "none", borderRadius: "0 0 14px 14px", marginTop: -8, paddingTop: 8, maxHeight: 360, overflowY: "auto" }}>
          {items.length === 0 ? (
            <p style={{ color: "#888", fontSize: 14, padding: "12px 16px", margin: 0 }}>No notifications yet.</p>
          ) : items.map(n => (
            <div key={n.id} style={{ padding: "10px 16px", borderTop: "1px solid #f0f3f7", background: n.read ? "white" : "#f5f9ff" }}>
              <div style={{ fontWeight: 700, color: "#1e3a5f", fontSize: 14 }}>{n.title}</div>
              <div style={{ color: "#555", fontSize: 13, marginTop: 2 }}>{n.message}</div>
              <div style={{ color: "#999", fontSize: 11, marginTop: 4 }}>{when(n.created_at)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
