// Qualification picker shared by the hospital and department posting forms:
// choose from a dropdown, press "+ Add", selected ones show as removable chips.
import { useState } from "react";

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

export default function QualificationPicker({ qualifications, selected, onAdd, onRemove }) {
  const [current, setCurrent] = useState("");
  const available = qualifications.filter(q => !selected.includes(q));

  const handleAdd = () => {
    if (current && !selected.includes(current)) {
      onAdd(current);
      setCurrent("");
    }
  };

  return (
    <div style={{ width: "100%" }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", width: "100%" }}>
        <select
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          style={{ ...inputStyle, flex: 1 }}
        >
          <option value="">Select a qualification...</option>
          {available.map(q => <option key={q} value={q}>{q}</option>)}
        </select>
        <button
          type="button"
          onClick={handleAdd}
          disabled={!current}
          style={{ padding: "10px 16px", background: current ? "#1e3a5f" : "#ccc", color: "white", border: "none", borderRadius: 8, cursor: current ? "pointer" : "not-allowed", fontSize: 14, fontWeight: 600, whiteSpace: "nowrap", flexShrink: 0 }}
        >
          + Add
        </button>
      </div>
      {selected.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
          {selected.map(q => (
            <span key={q} style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "#1e3a5f", color: "white", padding: "5px 12px", borderRadius: 20, fontSize: 13, maxWidth: "100%", wordBreak: "break-word" }}>
              {q}
              <button type="button" onClick={() => onRemove(q)} style={{ background: "none", border: "none", color: "white", cursor: "pointer", fontSize: 16, lineHeight: 1, padding: 0, flexShrink: 0 }}>×</button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
