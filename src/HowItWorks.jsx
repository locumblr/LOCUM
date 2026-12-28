import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "./supabaseClient";

// First-visit guide for doctors, nurses and technicians. Opens by itself until
// the professional ticks "Got it" (remembered on their login, so it doesn't
// return on another device); the "How LOCUM works" link reopens it any time.
// Wording follows Terms.jsx sections 3, 5, 7, 8 and 9.

const STEPS = (type, profilePath) => [
  {
    icon: "📄",
    title: "Keep your certificates up to date",
    body: <>Upload your latest registration and qualification certificates in <a href={profilePath}>Profile → Qualifications</a>. Hospitals check them before choosing you, and outdated or missing documents cost you duties.</>,
  },
  {
    icon: "🎯",
    title: "You see the duties you qualify for",
    body: <>Duties are matched to your qualifications and to what the hospital asked for. The hospital's area is shown first; its name and address are shared once you're booked.</>,
  },
  {
    icon: "✋",
    title: "Apply only if you can attend",
    body: <>
      If a hospital selects you <strong>more than 12 hours before</strong> the duty, you're booked and must attend.
      Closer to the duty, it's a last-minute request you can accept or decline.
      Once booked, a duty <strong>can't be cancelled</strong>. If something comes up, request a cover. It stays your duty until the hospital confirms a replacement.
    </>,
  },
  {
    icon: "🪪",
    title: "Your documents must be genuine",
    body: <>Hospitals verify your credentials before booking you. You are responsible for your registration, your documents and your clinical work. Any dispute over false or invalid certificates is between you and the hospital, not LOCUM.</>,
  },
  {
    icon: "💰",
    title: "You're paid directly by the hospital",
    body: <>The pay shown on a duty is what the hospital pays you, directly, after the duty. LOCUM never charges {type}s anything.</>,
  },
  {
    icon: "⚠️",
    title: "Missed or poor duties have consequences",
    body: <>After each duty the hospital reviews your attendance and work. Missing a booked duty without a confirmed cover, or an unsatisfactory review, is looked into and can get your account <strong>flagged, suspended or blacklisted</strong>.</>,
  },
];

export default function HowItWorks({ type = "doctor", profilePath }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [seenKey, setSeenKey] = useState(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return;
      const key = `seen_how_it_works_${user.id}`;
      setSeenKey(key);
      if (!user.user_metadata?.seen_how_it_works && !localStorage.getItem(key)) setOpen(true);
    });
  }, []);

  const steps = STEPS(type, profilePath);
  const last = step === steps.length - 1;

  const close = () => {
    setOpen(false);
    setStep(0);
    if (seenKey) localStorage.setItem(seenKey, "1");
    supabase.auth.updateUser({ data: { seen_how_it_works: true } });
  };

  const s = steps[step];
  return (
    <>
      <button onClick={() => setOpen(true)}
        style={{ background: "none", border: "none", color: "#1565c0", cursor: "pointer", fontWeight: 600, padding: "4px 0", margin: "0 0 8px" }}>
        ❓ How LOCUM works
      </button>

      {open && (
        <div role="dialog" aria-modal="true" aria-labelledby="hiw-title"
          style={{ position: "fixed", inset: 0, background: "rgba(15,30,50,0.55)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div style={{ background: "white", borderRadius: 14, maxWidth: 460, width: "100%", padding: "22px 22px 18px", boxShadow: "0 10px 40px rgba(0,0,0,0.25)" }}>
            <p style={{ margin: 0, color: "#888", fontSize: 13 }}>How LOCUM works · {step + 1} of {steps.length}</p>
            <div style={{ fontSize: 40, margin: "10px 0 4px" }} aria-hidden="true">{s.icon}</div>
            <h2 id="hiw-title" style={{ margin: "0 0 8px", color: "#1e3a5f", fontSize: 20 }}>{s.title}</h2>
            <p style={{ margin: 0, color: "#333", lineHeight: 1.6, minHeight: 110 }}
              onClick={(e) => { if (e.target.tagName === "A") { e.preventDefault(); close(); navigate(profilePath); } }}>
              {s.body}
            </p>

            <div style={{ display: "flex", gap: 6, justifyContent: "center", margin: "14px 0" }}>
              {steps.map((_, i) => (
                <span key={i} style={{ width: 8, height: 8, borderRadius: 4, background: i === step ? "#1e3a5f" : "#d5dce6" }} />
              ))}
            </div>

            <div style={{ display: "flex", gap: 8, justifyContent: "space-between" }}>
              <button onClick={step === 0 ? close : () => setStep(step - 1)}
                style={{ padding: "10px 16px", borderRadius: 8, border: "1px solid #ccd", background: "white", color: "#555", cursor: "pointer" }}>
                {step === 0 ? "Skip" : "← Back"}
              </button>
              <button onClick={last ? close : () => setStep(step + 1)}
                style={{ padding: "10px 18px", borderRadius: 8, border: "none", background: "#1e3a5f", color: "white", fontWeight: 600, cursor: "pointer" }}>
                {last ? "Got it ✓" : "Next →"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
